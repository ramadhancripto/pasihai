// ══════════════════════════════════════════════════════════════
// PASIHAI — SPACE PAGE (Hub · Jumuiya — familia MOJA)
//
// Muundo (§6/§16): Header → Tabs → [Muhtasari · Shughuli · Watu ·
//   Matukio · Rasilimali · Kuhusu]
//
// Hii ni SEHEMU ya ukurasa wa Spaces (si route mpya — nav inabaki 5).
// Kila tab inatumia mifumo iliyopo:
//   · Shughuli  → FeedList (mkondo ule ule, spaceId pekee)
//   · Watu      → identity (roles: Owner · Admin · Editor · Moderator)
//   · Matukio   → content ya kind 'event'
//   · Rasilimali→ Save Offline ileile
//   · Vikundi   → Chat iliyopo (conversation, si engine ya pili)
// ══════════════════════════════════════════════════════════════

import { useCallback, useState } from 'react'

import FeedList from '../feed/FeedList.jsx'
import useAsyncData from '../../hooks/useAsyncData.js'
import useAsyncResult from '../../hooks/useAsyncResult.js'
import { spacesService } from '../../services/spacesService.js'
import { downloadStoredResource } from '../../utils/downloadStoredResource.js'
import { gunduaService } from '../../services/gunduaService.js'
import {
  EventRow,
  GroupLinkRow,
  MembersBlock,
  MiniRow,
  ResourceRow,
  SpaceEmpty,
  SpaceHeader,
  SpaceTabs,
  StatGrid,
} from './SpacesBits.jsx'
import CommunityHome from './CommunityHome.jsx'
import CommunityGroupsTab from './CommunityGroupsTab.jsx'
import CommunityManage from './CommunityManage.jsx'
import { IconImage, IconPlus, IconShield } from '../icons.jsx'

export default function SpacePage({
  type,
  id,
  onBack,
  onToast,
  onOpenPanel,
  onOpenProfile,
  onOpenChat,
  onRefreshFeed,
  feedVersion = 0,
}) {
  const [tab, setTab] = useState('muhtasari')
  const [version, setVersion] = useState(0)
  const [busy, setBusy] = useState(false)
  const [postFilter, setPostFilter] = useState('all')
  const [memberQuery, setMemberQuery] = useState('')
  const [memberChip, setMemberChip] = useState('all')
  const spaceResult = useAsyncResult(() => spacesService.getSpace(type, id), [type, id, version])
  const space = spaceResult.data
  /* Community platform: config (Stages 2–9 defaults) + haki za
     kuchapisha — zote kutoka service zilizopo (hakuna request mpya). */
  const cfg = useAsyncData(
    () => (type === 'community' ? spacesService.getCommunityConfig(id) : Promise.resolve(null)),
    [type, id, version],
  )
  const rights = useAsyncData(
    () => (type === 'community' ? spacesService.getPostingRights(id) : Promise.resolve(null)),
    [type, id, version],
  )
  const postState = useAsyncData(
    () => (type === 'community' && tab === 'shughuli' ? spacesService.getCommunityPosts(id) : Promise.resolve(null)),
    [type, id, version, tab],
  )
  const features = cfg?.config?.features || null
  const formats = cfg?.config?.publishing?.formats || null
  /* Pinned (featPinned): vilivyoteuliwa vyaonyeshwa juu ya feed —
     ni presentation (hakuna engine mpya ya pinned). */
  const pinned = useAsyncData(
    () => (type === 'community' && tab === 'shughuli' ? spacesService.getFeaturedPosts(id) : Promise.resolve(null)),
    [type, id, version, tab],
  )

  const reload = useCallback(() => setVersion((v) => v + 1), [])

  const act = async (fn) => {
    if (busy) return
    setBusy(true)
    try {
      await fn()
    } catch (err) {
      // Kosa halisi linaonyeshwa — hakuna toast ya mafanikio.
      onToast?.(err?.message || 'Kitendo hakikufanikiwa. Jaribu tena.')
    } finally {
      setBusy(false)
    }
  }

  /* ── Vitendo halisi (hali ya kikao) ──────────────────────── */
  const join = () =>
    act(async () => {
      const res = await spacesService.join(type, id)
      onToast?.(res?.note || 'Umejiunga')
      reload()
    })

  const leave = () =>
    act(async () => {
      const res = await spacesService.leave(type, id)
      onToast?.(res?.note || 'Umetoka')
      reload()
    })

  const attend = (e) =>
    act(async () => {
      const res = await spacesService.attendEvent(e.id, !e.attending)
      onToast?.(res.note)
      reload()
    })

  const saveResource = (r) =>
    act(async () => {
      await spacesService.saveResource(r)
      onToast?.(`${r.label} — faili limepakuliwa na kuhifadhiwa kwenye kifaa hiki.`)
      reload()
    })
  const removeOfflineResource = (r) =>
    act(async () => {
      await spacesService.removeOfflineResource(r.id)
      onToast?.(`${r.label} limeondolewa kwenye kifaa hiki.`)
      reload()
    })
  const retrieveOfflineResource = (r) =>
    act(async () => {
      const stored = await spacesService.getOfflineResource(r.id)
      if (!stored) throw new Error('Faili halipo tena kwenye kifaa hiki.')
      downloadStoredResource(stored)
      onToast?.(`${r.label} limetolewa kutoka hifadhi ya kifaa.`)
    })

  /* Kikundi → Chat iliyopo: kujiunga kinaunda conversation ileile (§43) */
  const openGroup = (g) =>
    act(async () => {
      if (g.joined) {
        onToast?.(`Kikundi “${g.name}” kipo kwenye Chat`)
        return onOpenChat?.()
      }
      /* Kikundi = conversation ya Chat iliyopo (hakuna engine ya pili) */
      const res = await gunduaService.join('group', g.id)
      onToast?.(res?.chatNote || res?.note || (res?.joined ? `Kikundi “${g.name}” kimeongezwa kwenye Chat` : 'Ombi la kujiunga halikukamilika.'))
      reload()
      if (res?.joined) onOpenChat?.()
    })

  if (!space && spaceResult.error) {
    return (
      <div className="psh-sp" role="alert">
        <p className="psh-sp__loading">{spaceResult.error.message || 'Nafasi haikuweza kupakiwa.'}</p>
        <button type="button" className="psh-btn psh-btn--sm" onClick={spaceResult.reload}>Jaribu tena</button>
        <button type="button" className="psh-btn psh-btn--sm psh-btn--ghost" onClick={onBack}>Rudi</button>
      </div>
    )
  }
  if (!space) {
    return (
      <div className="psh-sp">
        <p className="psh-sp__loading" role="status" aria-busy="true">
          Inapakia nafasi…
        </p>
      </div>
    )
  }

  /* ── Nav ya Jumuiya (spec §4): feature-based visibility ──
     Hakuna vipengele vilivyozimwa kama "limefungwa" — huondolewa
     kabisa. Channel/nav nyingine hazibadiliki. */
  const baseTabs =
    type === 'community'
      ? [
          { id: 'muhtasari', label: 'Nyumbani' },
          { id: 'shughuli', label: 'Machapisho' },
          { id: 'vikundi', label: 'Vikundi' },
          ...(features?.featMembers !== false ? [{ id: 'watu', label: 'Watu' }] : []),
          ...(features?.featMedia !== false ? [{ id: 'media', label: 'Media' }] : []),
          ...(features?.featEvents !== false ? [{ id: 'matukio', label: 'Matukio' }] : []),
          { id: 'rasilimali', label: 'Rasilimali' },
          { id: 'kuhusu', label: 'Kuhusu' },
        ]
      : space.tabs
  /* Staff gate: Owner/Admin kwenye timu wanaona Mipangilio hata baada
     ya uhamisho wa umiliki (lifecycle). Mmiliki pekee = canManage. */
  const staffRole = (space.team || []).find((t) => (t.userId || t.id) === 'me')?.role
  const canOpenManage =
    type === 'community' && (space.canManage || staffRole === 'Owner' || staffRole === 'Admin')
  const visibleTabs = canOpenManage
    ? [...baseTabs, { id: 'mipangilio', label: 'Mipangilio' }]
    : baseTabs

  const compose = () =>
    onOpenPanel?.({ type: 'compose', payload: { kind: 'text', spaceId: id, spaceName: space.name } })

  return (
    <div className="psh-sp psh-sp--detail" data-space={id} data-type={type}>
      <SpaceHeader s={space} onBack={onBack} onJoin={join} onLeave={leave} busy={busy} />

      <SpaceTabs
        tabs={visibleTabs}
        active={tab}
        onChange={setTab}
        label={`Sehemu za ${space.name}`}
      />

      {/* ── Nyumbani (Community Home — Module 01) ──────────── */}
      {tab === 'muhtasari' ? (
        <div className="psh-sp__pane">
          <CommunityHome
            space={space}
            refreshKey={version}
            onTab={setTab}
            onOpenPanel={onOpenPanel}
            onToast={onToast}
            onRefresh={reload}
            busy={busy}
            onAct={(kind, payload) => {
              if (kind === 'attend') attend(payload)
            }}
          />
        </div>
      ) : null}

      {/* ── Shughuli: mkondo ule ule (spaceId pekee) ───────── */}
      {tab === 'shughuli' ? (
        <div className="psh-sp__pane">
          {space.membership.joined || space.visibility === 'public' ? (
            <>
              <div className="psh-sp__bar">
                <p className="psh-sp__barlabel">
                  Machapisho ya {space.name} — {space.activityCount}
                </p>
                {/* Kuchapisha: haki halisi (Stage 5 publishing mode) */}
                {type !== 'community' || rights?.canPublish ? (
                  <button type="button" className="psh-btn psh-btn--sm psh-btn--primary" onClick={compose}>
                    <IconPlus size={15} />
                    Chapisha
                  </button>
                ) : (
                  <span className="psh-sp__barlabel">
                    {rights?.needsApproval ? 'Kuchapisha hukaguliwa' : 'Kuchapisha ni kwa wasimamizi'}
                  </span>
                )}
              </div>

              {/* Kukaguliwa (Admin Approval): maombi yanayoonekana kwa
                  watumiaji pekee baada ya idhini — ukaguzi uko Simamia */}
              {type === 'community' && postState?.canReview && postState.pendingCount > 0 ? (
                <div className="psh-shome__banner" role="status">
                  <IconShield size={14} aria-hidden="true" />
                  <span>Chapisho {postState.pendingCount} linasubiri kaguzi.</span>
                  <button
                    type="button"
                    className="psh-btn psh-btn--sm psh-btn--ghost"
                    onClick={() => setTab('mipangilio')}
                  >
                    Fungua ukaguzi
                  </button>
                </div>
              ) : null}
              {type === 'community' && postState && !postState.canReview && postState.items.some((i) => i.status === 'pending') ? (
                <div className="psh-shome__banner" role="status">
                  <span>Chapisho chako kiko kwenye kaguzi — kitaonekana baada ya idhini.</span>
                </div>
              ) : null}

              {/* Vichujio vya muundo — vyenye uwazi tu (format OFF →
                  hakuna chip; hakuna udhibiti usio na maana) */}
              {type === 'community' && (formats || features) ? (
                <div className="psh-shome__filters" role="tablist" aria-label="Vichujio vya machapisho">
                  {[{ id: 'all', label: 'Zote' },
                    ...(features?.featAnnouncements !== false ? [{ id: 'announcements', label: 'Tangazo' }] : []),
                    ...(formats?.photos !== false ? [{ id: 'picha', label: 'Picha' }] : []),
                    ...(formats?.videos !== false ? [{ id: 'video', label: 'Video' }] : []),
                    ...(formats?.polls !== false ? [{ id: 'polls', label: 'Kura' }] : []),
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      role="tab"
                      aria-selected={postFilter === f.id}
                      className={`psh-spth__tab ${postFilter === f.id ? 'is-active' : ''}`}
                      onClick={() => setPostFilter(f.id)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              ) : null}
              {/* Pinned (featPinned) — juu ya feed, badge wazi */}
              {type === 'community' && features?.featPinned !== false && pinned?.items?.length ? (
                <div className="psh-shome__pinned" aria-label="Yaliyobandikwa">
                  {pinned.items.slice(0, 3).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="psh-shome__pinrow"
                      onClick={() => onOpenPanel?.({ type: 'comments', payload: { ...p, spaceId: id } })}
                    >
                      <span className="psh-shome__badge">📌 Imebandikwa</span>
                      <span className="psh-shome__ptext">{String(p.text || '').slice(0, 90)}</span>
                    </button>
                  ))}
                </div>
              ) : null}
              <FeedList
                spaceId={id}
                spaceLabel={space.name}
                filter={type === 'community' ? postFilter : 'all'}
                onOpenProfile={onOpenProfile}
                onToast={onToast}
                onOpenPanel={onOpenPanel}
                onRefreshFeed={() => {
                  reload()
                  onRefreshFeed?.()
                }}
                onOpenChat={onOpenChat}
                feedVersion={feedVersion + version}
              />
            </>
          ) : (
            <SpaceEmpty
              title="Shughuli zinaonekana kwa wanachama"
              text={
                space.visibility === 'listed'
                  ? 'Nafasi hii ni ya kibinafsi — ombi lako likikubaliwa, shughuli zitafunguka.'
                  : 'Jiunge na nafasi hii ili kuona na kuchapisha.'
              }
              onAction={space.membership.requested ? undefined : join}
              actionLabel={space.joinLabel}
            />
          )}
        </div>
      ) : null}

      {/* ── Watu ──────────────────────────────────────────── */}
      {tab === 'watu' ? (
        <div className="psh-sp__pane">
          <div className="psh-sp__bar">
            <p className="psh-sp__barlabel">
              Watu {space.peopleCount} — timu {space.team.length}
            </p>
          </div>
          {/* Directory: utafutaji + vichujio (data halisi — hakuna
              uwepo/online uliobuniwa; hakuna tarehe za kujiunga) */}
          <div className="psh-shome__filters" role="tablist" aria-label="Vichujio vya watu">
            {[{ id: 'all', label: 'Wote' }, { id: 'team', label: 'Wenyeji' }, { id: 'members', label: 'Wanachama' }].map((c) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={memberChip === c.id}
                className={`psh-spth__tab ${memberChip === c.id ? 'is-active' : ''}`}
                onClick={() => setMemberChip(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>
          <label className="psh-shome__search">
            <span className="psh-visually-hidden">Tafuta mwanachama</span>
            <input
              className="psh-swz__input"
              type="search"
              placeholder="Tafuta kwa jina…"
              value={memberQuery}
              onChange={(e) => setMemberQuery(e.target.value)}
              aria-label="Tafuta mwanachama"
            />
          </label>
          <MembersBlock
            team={memberChip === 'members' ? [] : space.team.filter((m) => !memberQuery || (m.name || m.userId || '').toLowerCase().includes(memberQuery.toLowerCase()))}
            members={memberChip === 'team' ? [] : space.members.filter((m) => !memberQuery || (m.name || '').toLowerCase().includes(memberQuery.toLowerCase()))}
            lead={space.lead}
            onOpenProfile={onOpenProfile}
            title={`Watu wa ${space.name}`}
          />
        </div>
      ) : null}

      {/* ── Vikundi (Groups directory — module yake) ───────── */}
      {tab === 'vikundi' && type === 'community' ? (
        <CommunityGroupsTab
          space={space}
          onToast={onToast}
          onOpenChat={onOpenChat}
          onRefresh={reload}
          onOpenPanel={onOpenPanel}
          onCreateGroup={(parent) => onOpenPanel?.({ type: 'create-group', payload: { parent } })}
        />
      ) : null}

      {/* ── Media Library (featMedia — media ya machapisho) ── */}
      {tab === 'media' && type === 'community' ? (
        <div className="psh-sp__pane">
          <div className="psh-sp__bar">
            <p className="psh-sp__barlabel">
              Media ya {space.name} — {(space.activity || []).filter((a) => ['image', 'video', 'reel', 'audio'].includes(a.kind)).length}
            </p>
          </div>
          {(() => {
            const media = (space.activity || []).filter((a) => ['image', 'video', 'reel', 'audio'].includes(a.kind))
            if (!media.length) {
              return (
                <SpaceEmpty
                  title="Hakuna media bado"
                  text="Picha, video na sauti zitakapoongezwa kwenye machapisho zitaonekana hapa."
                />
              )
            }
            return (
              <div className="psh-shome__media" aria-label="Media ya Jumuiya">
                {media.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className="psh-shome__mediaCell"
                    data-tone={m.media?.tone || 'green'}
                    onClick={() => onOpenPanel?.({ type: 'comments', payload: { ...m, spaceId: id } })}
                    aria-label={`Fungua media: ${(m.text || m.label || 'Media').slice(0, 40)}`}
                  >
                    <IconImage size={18} aria-hidden="true" />
                    <span>{(m.label || m.kind || 'Media')}</span>
                  </button>
                ))}
              </div>
            )
          })()}
        </div>
      ) : null}

      {/* ── Matukio (content ya kind 'event') ─────────────── */}
      {tab === 'matukio' ? (
        <div className="psh-sp__pane">
          <div className="psh-sp__bar">
            <p className="psh-sp__barlabel">Matukio {space.eventCount}</p>
          </div>
          {space.events.length ? (
            space.events.map((e) => (
              <EventRow
                key={e.id}
                e={e}
                busy={busy}
                onAttend={attend}
                onOpen={(it) => onOpenPanel?.({ type: 'comments', payload: it })}
              />
            ))
          ) : (
            <SpaceEmpty title="Hakuna tukio bado" text="Matukio yanachapishwa kama content ya nafasi hii." />
          )}
        </div>
      ) : null}

      {/* ── Rasilimali (Save Offline ileile) ──────────────── */}
      {tab === 'rasilimali' ? (
        <div className="psh-sp__pane">
          <div className="psh-sp__bar">
            <p className="psh-sp__barlabel">Rasilimali {space.resources.length}</p>
            <button
              type="button"
              className="psh-btn psh-btn--sm psh-btn--ghost"
              onClick={() => onOpenPanel?.({ type: 'saveoffline' })}
            >
              Save Offline
            </button>
          </div>
          {space.resources.length ? (
            space.resources.map((r) => <ResourceRow key={r.id} r={r} onSave={saveResource} onRemove={removeOfflineResource} onRetrieve={retrieveOfflineResource} busy={busy} />)
          ) : space.resourcesState === 'unavailable' ? (
            <p className="psh-sp__text" role="status">Orodha ya rasilimali haipatikani kwenye seva kwa sasa.</p>
          ) : (
            <SpaceEmpty
              title="Hakuna rasilimali bado"
              text="Rasilimali ni hati, video au sauti ambazo zinaweza kuhifadhiwa bila mtandao."
            />
          )}
        </div>
      ) : null}

      {/* ── Kuhusu ────────────────────────────────────────── */}
      {tab === 'kuhusu' ? (
        <div className="psh-sp__pane">
          <section className="psh-sp__card" aria-label="Kuhusu nafasi">
            <h2 className="psh-sp__h">Kuhusu</h2>
            <dl className="psh-sp__dl">
              <div>
                <dt>Aina</dt>
                <dd>{space.family === 'channel' ? 'Channel' : space.type === 'community' ? 'Jumuiya' : 'Hub'}</dd>
              </div>
              <div>
                <dt>Kuanzishwa</dt>
                <dd>{space.founded}</dd>
              </div>
              <div>
                <dt>Kategoria</dt>
                <dd>{space.category || '—'}</dd>
              </div>
              <div>
                <dt>Eneo</dt>
                <dd>{space.place?.mji ? `${space.place.mji}, ${space.place.nchi}` : 'Mtandaoni'}</dd>
              </div>
              <div>
                <dt>Ufikivu</dt>
                <dd>{space.visibilityLabel}</dd>
              </div>
              <div>
                <dt>Uhusiano wangu</dt>
                <dd>{space.membership.relation}</dd>
              </div>
            </dl>
          </section>

          <section className="psh-sp__card" aria-label="Kanuni">
            <h2 className="psh-sp__h">Kanuni</h2>
            <ul className="psh-sp__rules">
              {(space.rules || []).map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </section>

          <MembersBlock
            team={space.team}
            members={space.members.slice(0, 4)}
            lead={space.lead}
            onOpenProfile={onOpenProfile}
            title="Wasimamizi"
          />
        </div>
      ) : null}

      {/* ── Mipangilio (mmiliki/wenyeji — Jumuiya pekee) ────── */}
      {tab === 'mipangilio' ? (
        <CommunityManage space={space} onToast={onToast} onChanged={reload} />
      ) : null}
    </div>
  )
}
