// ══════════════════════════════════════════════════════════════
// PASIHAI — COMMUNITY HOME DASHBOARD (Module 01)
//
// Home MOJA kwa Owner · Admin · Member — vitendo vinabadilika
// kulingana na ruhusa HALISI (role + publishing + feature config).
// Hakuna Owner-Home / Admin-Home / Member-Home tofauti.
//
// SEHEMU (spec §3): Header actions · Membership · Statistics ·
// Quick actions · Featured · Announcements · Recent posts ·
// Groups preview · Upcoming events · Activity summary.
//
// REUSE: SpaceHeader/StatGrid/MiniRow/EventRow/GroupLinkRow/
// SpaceEmpty (SpacesBits) · spacesService (config/groups/featured/
// requests) · compose/share/comments panels (App stack). Hakuna
// feed mpya, hakuna jedwali jipya, hakuna stats za kubuni.
// ══════════════════════════════════════════════════════════════

import useAsyncData from '../../hooks/useAsyncData.js'
import useAsyncResult from '../../hooks/useAsyncResult.js'
import { spacesService } from '../../services/spacesService.js'
import { EventRow, GroupLinkRow, MiniRow, SpaceEmpty, StatGrid } from './SpacesBits.jsx'
import {
  IconInfo,
  IconLink,
  IconMegaphone,
  IconPeople,
  IconPlus,
  IconShare,
  IconShield,
  IconStar,
} from '../icons.jsx'

/* Hariri kwa haribu (hakuna HTML ghafi — text pekee) */
function preview(text, n = 140) {
  const t = String(text || '').trim()
  return t.length > n ? `${t.slice(0, n)}…` : t
}

function authorLabel(item) {
  if (!item) return '—'
  if (item.userId === 'me' || item.author === 'Wewe') return 'Wewe'
  return item.author || item.userId || item.publisher || 'Mwanachama'
}

export default function CommunityHome({
  space,
  onTab,
  onOpenPanel,
  onToast,
  onRefresh,
  busy = false,
  onAct,
  refreshKey = 0,
}) {
  const spaceId = space?.id
  const cfg = useAsyncData(
    () => (spaceId ? spacesService.getCommunityConfig(spaceId) : Promise.resolve(null)),
    [spaceId, refreshKey],
  )
  const groupsData = useAsyncData(
    () => (spaceId ? spacesService.getCommunityGroups(spaceId) : Promise.resolve(null)),
    [spaceId],
  )
  const featured = useAsyncData(
    () => (spaceId ? spacesService.getFeaturedPosts(spaceId) : Promise.resolve(null)),
    [spaceId],
  )
  const requestsResult = useAsyncResult(
    () =>
      spaceId && space?.canManage
        ? spacesService.listJoinRequests(spaceId)
        : Promise.resolve(null),
    [spaceId, space?.canManage, refreshKey],
  )
  const requests = requestsResult.data

  const config = cfg?.config || null
  const features = config?.features || {}
  const owned = !!space?.membership?.owned
  const teamRole = (space?.team || []).find((t) => t.userId === 'me')?.role
  const isStaff = owned || teamRole === 'Owner' || teamRole === 'Admin'
  const joined = !!space?.membership?.joined || owned
  const canSeeContent = joined || space?.visibility === 'public'
  /* M01: sehumu za Nyumbani zinazojitokeza (config.home.sections) */
  const sec = config?.home?.sections || {}
  const on = (k) => sec[k] !== false

  /* Uchapishaji (Stage 5): nani anaweza kuchapisha */
  const publishMode = config?.publishing?.whoCanPublish || 'all'
  const canCompose =
    joined && (publishMode === 'all' || publishMode === 'approval' || isStaff)

  const activity = (space?.activity || []).filter((a) => (a.status || 'published') === 'published')
  const announcements = activity.filter((a) => a.kind === 'announcement')
  const recentPosts = activity.filter((a) => a.kind !== 'announcement' && a.sourceKind !== 'event')
  const events = space?.events || []
  const groupItems = groupsData?.items || []
  const pendingRequests = (Array.isArray(requests?.items) ? requests.items : []).filter((r) => r.status === 'pending')

  const openPost = (item) =>
    onOpenPanel?.({ type: 'comments', payload: { ...item, spaceId } })

  const share = () =>
    onOpenPanel?.({ type: 'share', payload: { id: spaceId, name: space.name, kind: 'space' } })

  const copyLink = async () => {
    try {
      const url = `${window.location.origin}${window.location.pathname}#/spaces/${spaceId}`
      await navigator.clipboard.writeText(url)
      onToast?.('Kiungo cha Jumuiya kimenakiliwa')
    } catch {
      onToast?.('Kiungo: hakuna ruhusa ya clipboard kwenye kivinjari hiki')
    }
  }

  const report = async () => {
    try {
      const { contentRepository } = await import('../../data/repositories/index.js')
      await contentRepository.reportItem(spaceId, 'community')
      onToast?.('Ripoti imewasilishwa — watafiti watapitia')
    } catch {
      onToast?.('Ripoti haiwezi kuwasilishwa sasa')
    }
  }

  const createGroup = () =>
    onOpenPanel?.({
      type: 'create-group',
      payload: {
        parent: {
          type: 'community',
          label: space.name,
          spaceId: space.id,
          visibility: space.visibility,
        },
      },
    })

  const invite = () => share()

  /* ── Uanachama (Module 02): Jiunge · Ombi · Mwaliko ────── */
  const joinNow = async () => {
    if (busy) return
    const mode = space.joinMode || 'open'
    try {
      if (mode === 'invite') {
        onToast?.('Jumuiya hii ni ya mwaliko pekee — inahitaji kiungo halali.')
        return
      }
      if (mode === 'request') {
        const r = await spacesService.requestJoin('community', spaceId)
        onToast?.(r?.note || (r?.requested ? 'Ombi lako limetumwa' : 'Ombi halikuweza kutumwa'))
        onRefresh?.()
        return
      }
      const r = await spacesService.join('community', spaceId)
      onToast?.(r?.note || (r?.joined ? 'Umejiunga na Jumuiya' : r?.needsInvite ? 'Inahitaji mwaliko' : 'Kujiunga kunashindwa'))
      onRefresh?.()
    } catch (e) {
      onToast?.(`Kujiunga kunashindwa: ${e?.message || 'hitilafu'}`)
    }
  }

  /* ── Quick action: Chapisha ──────────────────────────────── */
  const compose = (kind = 'text') =>
    onOpenPanel?.({ type: 'compose', payload: { kind, spaceId, spaceName: space.name } })

  /* ══ Header actions (spec A — nafasi tu zinazoruhusiwa) ══ */
  const headerActions = (
    <div className="psh-shome__acts" aria-label="Vitendo vya Jumuiya">
      <button type="button" className="psh-btn psh-btn--sm psh-btn--ghost" onClick={() => onTab('kuhusu')}>
        <IconInfo size={14} /> Habari
      </button>
      <button type="button" className="psh-btn psh-btn--sm psh-btn--ghost" onClick={share} aria-label="Shiriki Jumuiya">
        <IconShare size={14} /> Shiriki
      </button>
      <button type="button" className="psh-btn psh-btn--sm psh-btn--ghost" onClick={copyLink} aria-label="Nakili kiungo">
        <IconLink size={14} /> Nakili
      </button>
      {!owned ? (
        <button type="button" className="psh-btn psh-btn--sm psh-btn--ghost" onClick={report} aria-label="Ripoti Jumuiya">
          <IconShield size={14} /> Ripoti
        </button>
      ) : null}
      {!owned ? (
        <button
          type="button"
          className="psh-btn psh-btn--sm psh-btn--ghost"
          onClick={() =>
            onOpenPanel?.({ type: 'dispute', payload: { spaceId, spaceName: space.name } })
          }
          aria-label="Wasilisha mgogoro"
        >
          Mgogoro
        </button>
      ) : null}
      {owned ? (
        <button
          type="button"
          className="psh-btn psh-btn--sm psh-btn--ghost"
          onClick={() => onTab('mipangilio')}
          aria-label="Hariri utambulisho"
        >
          <IconStar size={14} /> Hariri
        </button>
      ) : null}
    </div>
  )

  /* ══ Membership extras (spec B) ═════════════════════════ */
  const membershipRow = (
    <div className="psh-shome__member" aria-label="Hali ya uanachama">
      <span className="psh-shome__rel">
        {owned ? 'Mmiliki' : space.membership?.relation || (joined ? 'Mwanachama' : 'Mgeni')}
      </span>
      {isStaff ? (
        <button type="button" className="psh-btn psh-btn--sm psh-btn--ghost" onClick={invite} aria-label="Alika wanachama">
          <IconPlus size={14} /> Alika wanachama
        </button>
      ) : null}
      {isStaff && requestsResult.error ? (
        <p className="psh-note" role="alert">
          {requestsResult.error.message || 'Maombi hayakuweza kupakiwa.'}
          <button type="button" onClick={requestsResult.reload}>Jaribu tena</button>
        </p>
      ) : null}
      {isStaff && pendingRequests.length > 0 ? (
        <button
          type="button"
          className="psh-btn psh-btn--sm psh-btn--primary"
          onClick={() => onTab('mipangilio')}
          aria-label={`Maombi ya kujiunga: ${pendingRequests.length}`}
        >
          <IconShield size={14} /> Maombi {pendingRequests.length}
        </button>
      ) : null}
      {space.membership?.requested ? (
        <span className="psh-shome__pending">Ombi lako linaangaliwa</span>
      ) : null}
      {!joined && !owned ? (
        space.joinMode === 'invite' ? (
          <button type="button" className="psh-btn psh-btn--sm psh-btn--ghost" onClick={joinNow} aria-label="Mwaliko unahitajika">
            Mwaliko unahitajika
          </button>
        ) : (
          <button type="button" className="psh-btn psh-btn--sm psh-btn--primary" onClick={joinNow} disabled={busy} aria-label={space.joinMode === 'request' ? 'Omba kujiunga' : 'Jiunge'}>
            <IconPlus size={14} /> {space.joinMode === 'request' ? 'Omba kujiunga' : 'Jiunge'}
          </button>
        )
      ) : null}
    </div>
  )

  /* ══ Quick actions (spec D) ═════════════════════════════ */
  const quickActions = canCompose || isStaff ? (
    <section className="psh-sp__card psh-shome__quick" aria-label="Vitendo vya haraka">
      <h2 className="psh-sp__h">Vitendo vya haraka</h2>
      <div className="psh-shome__qgrid">
        {canCompose ? (
          <button type="button" className="psh-shome__qbtn" onClick={() => compose('text')} aria-label="Chapisha">
            <IconPlus size={18} />
            <span>Chapisha</span>
          </button>
        ) : null}
        {isStaff && config?.groups?.choice !== 'none' ? (
          <button type="button" className="psh-shome__qbtn" onClick={createGroup} aria-label="Tengeneza Kikundi">
            <IconPeople size={18} />
            <span>Kikundi kipya</span>
          </button>
        ) : null}
        {isStaff ? (
          <button type="button" className="psh-shome__qbtn" onClick={invite} aria-label="Alika wanachama">
            <IconShare size={18} />
            <span>Alika</span>
          </button>
        ) : null}
        {isStaff ? (
          <button type="button" className="psh-shome__qbtn" onClick={() => onTab('mipangilio')} aria-label="Simamia Jumuiya">
            <IconShield size={18} />
            <span>Simamia</span>
          </button>
        ) : null}
      </div>
      {publishMode === 'approval' && canCompose ? (
        <p className="psh-sp__text">Chapisho hukaguliwa na wasimamizi kabla ya kuonekana.</p>
      ) : null}
      {publishMode === 'admins' && !isStaff && joined ? (
        <p className="psh-sp__text">Kuchapisha kunaruhusiwa kwa wasimamizi pekee.</p>
      ) : null}
    </section>
  ) : null

  /* ══ Featured (spec E) ══════════════════════════════════ */
  const featuredSection = features.featFeatured !== false && canSeeContent ? (
    <section className="psh-sp__card" aria-label="Vilivyoteuliwa">
      <h2 className="psh-sp__h">
        <IconStar size={15} aria-hidden="true" /> Vilivyoteuliwa
      </h2>
      {featured?.items?.length ? (
        featured.items.map((p) => (
          <article key={p.id} className="psh-shome__post">
            <span className="psh-shome__badge">
              <IconStar size={11} /> Kilichoteuliwa
            </span>
            <p className="psh-shome__ptext">{preview(p.text)}</p>
            <div className="psh-shome__pmeta">
              <span>{authorLabel(p)}</span>
              {p.at ? <span>· {p.at}</span> : null}
              <span>· {p.stats?.reactions ?? 0} likes · {p.stats?.comments ?? 0} maoni</span>
            </div>
            <button type="button" className="psh-btn psh-btn--sm psh-btn--ghost" onClick={() => openPost(p)}>
              Fungua chapisho
            </button>
          </article>
        ))
      ) : isStaff ? (
        <div className="psh-shome__empty">
          <p className="psh-sp__text">Hakuna kilichoteuliwa bado.</p>
          <button type="button" className="psh-btn psh-btn--sm psh-btn--ghost" onClick={() => onTab('mipangilio')}>
            Teua kutoka kwenye Simamia
          </button>
        </div>
      ) : null}
    </section>
  ) : null

  /* ══ Announcements (spec F) ═════════════════════════════ */
  const announcementsSection =
    features.featAnnouncements !== false && canSeeContent && announcements.length ? (
      <section className="psh-sp__card" aria-label="Tangazo">
        <h2 className="psh-sp__h">
          <IconMegaphone size={15} aria-hidden="true" /> Tangazo
        </h2>
        {announcements.slice(0, 2).map((a) => (
          <MiniRow
            key={a.id}
            icon="globe"
            title={a.label || 'Tangazo rasmi'}
            text={preview(a.text, 120)}
            actionLabel="Fungua"
            onAction={() => openPost(a)}
          />
        ))}
        {announcements.length > 2 ? (
          <button type="button" className="psh-btn psh-btn--sm psh-btn--ghost" onClick={() => onTab('shughuli')}>
            Yote ({announcements.length})
          </button>
        ) : null}
      </section>
    ) : null

  /* ══ Recent posts (spec G) ══════════════════════════════ */
  const recentSection = canSeeContent ? (
    <section className="psh-sp__card" aria-label="Machapisho ya hivi karibuni">
      <div className="psh-shome__secHead">
        <h2 className="psh-sp__h">Machapisho mapya</h2>
        <button type="button" className="psh-btn psh-btn--sm psh-btn--ghost" onClick={() => onTab('shughuli')} aria-label="Ona yote — Shughuli">
          Ona yote
        </button>
      </div>
      {recentPosts.length ? (
        recentPosts.slice(0, 3).map((p) => (
          <article key={p.id} className="psh-shome__post">
            <p className="psh-shome__ptext">{preview(p.text, 150)}</p>
            <div className="psh-shome__pmeta">
              <span>{authorLabel(p)}</span>
              {p.at ? <span>· {p.at}</span> : null}
              <span>· ❤ {p.stats?.reactions ?? 0} · 💬 {p.stats?.comments ?? 0}</span>
            </div>
            <div className="psh-shome__pacts">
              <button type="button" className="psh-btn psh-btn--sm psh-btn--ghost" onClick={() => openPost(p)}>
                Maoni
              </button>
            </div>
          </article>
        ))
      ) : (
        <p className="psh-sp__text">Hakuna chapisho bado — kuanza ni hatua moja.</p>
      )}
    </section>
  ) : (
    <SpaceEmpty
      title="Machapisho ni ya wanachama"
      text="Jiunge ili kuona na kuchapisha ndani ya Jumuiya hii."
      onAction={space.membership?.requested ? undefined : undefined}
      actionLabel={space.joinLabel}
    />
  )

  /* ══ Groups preview (spec H) ════════════════════════════ */
  const groupsSection = groupItems.length ? (
    <section className="psh-sp__card" aria-label="Vikundi">
      <div className="psh-shome__secHead">
        <h2 className="psh-sp__h">Vikundi</h2>
        <button type="button" className="psh-btn psh-btn--sm psh-btn--ghost" onClick={() => onTab('vikundi')} aria-label="Ona vikundi vyote">
          Ona yote
        </button>
      </div>
      {[...groupItems]
        .sort((a, b) => Number(b.featured) - Number(a.featured))
        .slice(0, 3)
        .map((g) => (
          <GroupLinkRow key={g.id} g={g} onOpen={() => onTab('vikundi')} busy={busy} />
        ))}
    </section>
  ) : null

  /* ══ Upcoming events (spec I) — featEvents OFF → hayupo ═ */
  const eventsSection = features.featEvents !== false && canSeeContent && events.length ? (
    <section className="psh-sp__card" aria-label="Tukio lijalo">
      <div className="psh-shome__secHead">
        <h2 className="psh-sp__h">Tukio lijalo</h2>
        <button type="button" className="psh-btn psh-btn--sm psh-btn--ghost" onClick={() => onTab('matukio')} aria-label="Matukio yote">
          Yote
        </button>
      </div>
      <EventRow
        e={events[0]}
        busy={busy}
        onAttend={(ev) => onAct?.('attend', ev)}
        onOpen={(it) => openPost(it)}
      />
    </section>
  ) : null

  /* ══ Activity summary (spec J) — namba halisi pekee ═════ */
  const summary = (
    <section className="psh-shome__summary" aria-label="Muhtasari wa shughuli">
      <div className="psh-shome__sumItem">
        <strong>{space.membersLabel || '—'}</strong>
        <span>Wanachama</span>
      </div>
      <div className="psh-shome__sumItem">
        <strong>{space.activityCount ?? 0}</strong>
        <span>Machapisho</span>
      </div>
      <div className="psh-shome__sumItem">
        <strong>{events.length}</strong>
        <span>Matukio</span>
      </div>
      <div className="psh-shome__sumItem">
        <strong>{groupItems.length}</strong>
        <span>Vikundi</span>
      </div>
    </section>
  )

  if (!space) return null

  /* Dharura: banner ya juu (halisi kutoka config.emergency) */
  const emergency = config?.emergency || null
  const emergencyOn = !!(emergency && (emergency.lockdown || emergency.postingPaused))
  const emergencyBanner = emergencyOn ? (
    <div className="psh-shome__banner" role="alert" aria-label="Hali ya dharura">
      <IconShield size={14} aria-hidden="true" />
      <span>
        <strong>Hali ya dharura:</strong>{' '}
        {emergency.announcement ||
          [
            emergency.lockdown ? 'Usajili umesimamishwa' : null,
            emergency.postingPaused ? 'Machapisho yamesimamishwa' : null,
          ]
            .filter(Boolean)
            .join(' · ')}
      </span>
    </div>
  ) : null

  /* G12: kikomo halisi cha uanachama (capacity) */
  const cap = config?.membership?.capacity
  const capacityRow =
    cap?.mode === 'limited' && cap?.value ? (
      <div className="psh-shome__member" aria-label="Kikomo cha wanachama">
        <span className="psh-shome__rel">
          Wanachama {space.members ?? 0}/{cap.value}
        </span>
      </div>
    ) : null

  return (
    <div className="psh-shome" data-community-home={spaceId}>
      {emergencyBanner}
      {on('header') ? headerActions : null}
      {on('membership') ? membershipRow : null}
      {on('membership') ? capacityRow : null}

      {on('stats') ? (
        <StatGrid stats={space.stats} type={space.type === 'community' ? 'community' : 'place'} />
      ) : null}
      {on('summary') ? summary : null}
      {on('quickActions') ? quickActions : null}

      {/* Overview mihtasari (ilivyokuwepo — event/resource fupi) */}
      {on('events') && space.overview?.nextEvent && features.featEvents !== false ? (
        <MiniRow
          icon="event"
          title={space.overview.nextEvent.media?.caption || 'Tukio lijalo'}
          text={space.overview.nextEvent.text}
          actionLabel="Matukio"
          onAction={() => onTab('matukio')}
        />
      ) : null}

      {on('featured') ? featuredSection : null}
      {on('announcements') ? announcementsSection : null}
      {on('recent') ? recentSection : null}
      {on('groups') ? groupsSection : null}
      {on('events') ? eventsSection : null}
    </div>
  )
}
