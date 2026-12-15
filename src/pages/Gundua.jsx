// ══════════════════════════════════════════════════════════════
// PASIHAI — GUNDUA (Discover)
// Safu ya UGUNDUZI pekee: kugundua biashara, watu, vikundi, jumuiya,
// jumuiya, channels, friends, live — bila engine ya pili.
//
// Muundo (§2): HEADER (title + search + vichujio)
//   ↓ MAIN DISCOVERY BUTTONS ↓ CATEGORIES ↓ LOCAL/RELEVANT ↓ RESULTS
// ══════════════════════════════════════════════════════════════

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import Sheet from '../components/Sheet.jsx'
import { gunduaService } from '../services/gunduaService.js'
import { feedService } from '../services/feedService.js'
import { chatService } from '../services/chatService.js'
import {
  ArticleCard,
  BusinessCard,
  CAT_ICON,
  ChannelCard,
  FilterBar,
  GroupCard,
  LiveCard,
  OfferCard,
  PersonCard,
  Rail,
  RequestsCard,
  SectionHead,
  SpaceCard,
  VideoCard,
} from '../components/gundua/GunduaBits.jsx'
import { AddFriendPanel, EntityBody, FiltersPanel, PostBody, QuickActionsBody } from '../components/gundua/GunduaPanels.jsx'
import {
  IconArrowRight,
  IconGlobe,
  IconGroup,
  IconGundua,
  IconInfo,
  IconLive,
  IconMegaphone,
  IconPeople,
  IconPlay,
  IconSearchSmall,
  IconShield,
  IconSliders,
  IconStorefront,
  IconTag,
} from '../components/icons.jsx'
import { formatCount } from '../utils/format.js'
import { followOutcome } from '../utils/followResult.js'

/* Alama za sehemu za dashboard (rangi = utambulisho wa aina) */
const SEC_ICON = {
  people: IconPeople,
  groups: IconGroup,
  channels: IconMegaphone,
  communities: IconGlobe,
  businesses: IconStorefront,
  live: IconLive,
  media: IconPlay,
}

/* ══════════════════════════════════════════════════════════════
   Ukurasa
   ══════════════════════════════════════════════════════════════ */

export default function Gundua({ onToast, onOpenChat, onOpenContacts, onOpenSpace, onOpenFeed, searchRequest = null }) {
  const initialQuery = searchRequest?.id ? String(searchRequest.query || '').trim() : ''
  const [mode, setMode] = useState('mchanganyiko')
  const [joinedLive, setJoinedLive] = useState([])
  const [joinedLiveState, setJoinedLiveState] = useState('loading')
  const [joinedLiveError, setJoinedLiveError] = useState(null)
  const [query, setQuery] = useState(initialQuery)
  const [q, setQ] = useState(initialQuery)
  const [filters, setFilters] = useState(gunduaService.EMPTY)
  const [page, setPage] = useState(null)
  const [pageLoading, setPageLoading] = useState(true)
  const [pageError, setPageError] = useState(null)
  const [local, setLocal] = useState(null)
  const [tick, setTick] = useState(0)
  const [stack, setStack] = useState([])

  const top = stack[stack.length - 1] || null
  const push = useCallback((p) => setStack((s) => [...s, p]), [])
  const pop = useCallback(() => setStack((s) => s.slice(0, -1)), [])
  const closeAll = useCallback(() => setStack([]), [])
  const reload = useCallback(() => setTick((t) => t + 1), [])
  const resultsRef = useRef(null)

  useEffect(() => {
    if (!searchRequest?.id) return
    const term = String(searchRequest.query || '').trim()
    setMode('mchanganyiko')
    setFilters(gunduaService.EMPTY)
    setQuery(term)
    setQ(term)
    setStack([])
  }, [searchRequest?.id])

  /* ── Data: safu ya huduma (hakuna import ya mock kwenye UI) ── */
  useEffect(() => {
    let live = true
    setPageLoading(true)
    setPageError(null)
    Promise.resolve()
      .then(() => gunduaService.getPage({ mode, filters, query }))
      .then((result) => { if (live) setPage(result) })
      .catch((error) => { if (live) setPageError(error); if (live) setPage(null) })
      .finally(() => { if (live) setPageLoading(false) })
    return () => { live = false }
  }, [mode, filters, query, tick])

  useEffect(() => {
    let live = true
    if (mode !== 'mchanganyiko' || query) { setLocal(null); return () => { live = false } }
    ;(async () => {
      const l = await gunduaService.getLocal(filters)
      if (live) setLocal(l)
    })()
    return () => { live = false }
  }, [mode, query, filters])

  /* ── Vitendo ─────────────────────────────────────────────── */
  const act = useMemo(
    () => ({
      open: (kind, id, extra) => {
        /* Jumuiya · Channel → UKURASA KAMILI wa Spaces (si paneli ya nusu) */
        if (onOpenSpace && (kind === 'channel' || kind === 'community')) {
          onOpenSpace({ type: kind, id })
          return
        }
        /* Video · Makala → paneli ya maelezo (feed iliyopo) */
        if (kind === 'post') {
          push({ key: 'post', payload: { id, ...(extra || {}) } })
          return
        }
        push({ key: 'entity', payload: { kind, id } })
      },
      /** Cheza video: njia ya sasa ya matangazo = Feed ya PASIHAI */
      playMedia: (item) => {
        if (onOpenFeed) onOpenFeed()
        else onToast?.(`Video: ${item?.title || ''} — inapatikana kwenye Feed ya PASIHAI`)
      },
      more: (item) => push({ key: 'quick', payload: item }),
      add: async (person) => {
        try {
          const res = await gunduaService.addFriend(person.id)
          onToast?.(res?.changed === false ? res.hint || 'Hakuna mabadiliko' : `Ombi limetumwa`)
        } catch (err) {
          onToast?.(err?.message || 'Ombi halikutumwa. Jaribu tena.')
        }
        reload()
      },
      accept: async (person) => {
        try {
          const result = await gunduaService.respondFriend(person.id, 'accept')
          if (!result?.changed) {
            onToast?.(result?.hint || 'Ombi halikuweza kukubaliwa; pakia upya hali ya urafiki.')
            return
          }
          onToast?.(`${person.name || 'Mtumiaji'} amekubaliwa — mazungumzo yapo Chat`)
        } catch (error) {
          onToast?.(error?.message || 'Ombi halikukubaliwa. Jaribu tena.')
        } finally {
          reload()
        }
      },
      decline: async (person) => {
        try {
          const result = await gunduaService.respondFriend(person.id, 'decline')
          if (!result?.changed) {
            onToast?.(result?.hint || 'Ombi halikuweza kukataliwa; pakia upya hali ya urafiki.')
            return
          }
          onToast?.('Ombi la urafiki limekataliwa')
        } catch (error) {
          onToast?.(error?.message || 'Ombi halikukataliwa. Jaribu tena.')
        } finally {
          reload()
        }
      },
      chat: async (item) => {
        try {
          const convo = await gunduaService.openChat(item.id)
          if (!convo?.conversation) {
            onToast?.('Mazungumzo halikuweza kuanzishwa — angalia connection')
            return
          }
          onToast?.(`Mazungumzo yameandaliwa (${convo.conversation.title || item.name || 'Chat'})`)
          if (onOpenChat) onOpenChat()
        } catch (err) {
          onToast?.(`Hitilafu: ${err?.message || 'Mazungumzo hayukuweza kuanzishwa'}`)
        }
      },
      invite: async (person) => {
        const text = chatService.inviteText(person)
        try {
          await navigator.clipboard?.writeText(text)
          onToast?.(`Mwaliko kwa ${person?.name || 'mwalikwa'} umenakiliwa — tuma kwa SMS au WhatsApp`)
        } catch {
          onToast?.(`Mwaliko: ${text}`)
        }
      },
      /** Kiungo/QR: halisi (clipboard). Kuscan kunahitaji kamera — nakili badala yake. */
      copyLink: async (link, mode) => {
        const text = `https://${link?.link || 'pasihai.app/jiunge'} · ${link?.code || ''}`.trim()
        try {
          await navigator.clipboard?.writeText(text)
          onToast?.(
            mode === 'scan'
              ? 'Kuscan QR kunahitaji kamera — kiungo chako kimenakiliwa badala yake'
              : 'Kiungo chako kimenakiliwa',
          )
        } catch {
          onToast?.(text)
        }
      },
      /** Ramani: inaonyesha eneo la biashara kwenye muonekano wa Gundua */
      openMap: (entity) => {
        setMode('businesses')
        onToast?.(`Ramani: ${entity?.name || 'biashara'} — eneo linapatikana Gundua › Biashara`)
      },
      /** Hifadhi kwa baadaye: hali ya kikao (inaonekana Zilizohifadhiwa) */
      save: async (item) => {
        await feedService.saveEntity(item, true)
        onToast?.(`${item?.name || item?.title || 'Kimehifadhiwa'} — kipo kwenye “Zilizohifadhiwa”`)
      },
      /** Ficha kutoka Gundua: hali yako pekee, hakuna taarifa kwa upande wa pili */
      hide: async (item) => {
        await gunduaService.hideEntity(item.id, true)
        onToast?.('Imefichwa kutoka Gundua — hutaiona tena')
        reload()
      },
      /** Jiunge na kikao/sikiliza: hali inabaki (joinLive) */
      joinLive: async (item) => {
        try {
          const result = await feedService.joinLive(item.id)
          if (!result?.joined) throw new Error('Kujiunga na kikao hakukuthibitishwa na server.')
          onToast?.(
            item.kind === 'room'
              ? `Umeingia kwenye chumba cha sauti “${item.room || item.title}”`
              : `Umejiunga na kikao “${item.title}”`,
          )
          reload()
        } catch (error) {
          onToast?.(error?.message || 'Kujiunga na kikao hakupatikani. Jaribu tena.')
        }
      },
      follow: async (item, on) => {
        try {
          const res = await gunduaService.toggleFollow(item.id, on)
          onToast?.(followOutcome(res, item.name).message)
          reload()
        } catch (error) {
          onToast?.(error?.message || 'Kufuata hakukukamilika. Jaribu tena.')
        }
      },
      join: async (item, kind) => {
        const res = await gunduaService.join(kind, item.id)
        onToast?.(res?.chatNote || res?.note || `Umejiunga na ${item.name}`)
        reload()
      },
      goChat: () => (onOpenChat ? onOpenChat() : onToast?.('Mazungumzo yapo kwenye Chat')),
    }),
    [push, onToast, onOpenChat, onOpenSpace, reload],
  )

  /* Vikao nilivyojiunga (hali ya kikao — inabaki) */
  const loadJoined = useCallback(async () => {
    setJoinedLiveState('loading')
    setJoinedLiveError(null)
    try {
      const ids = await feedService.listJoinedLive()
      if (!Array.isArray(ids)) throw new Error('Server haikurudisha orodha halali ya vikao ulivyojiunga.')
      setJoinedLive(ids)
      setJoinedLiveState('ready')
    } catch (error) {
      setJoinedLive([])
      setJoinedLiveError(error)
      setJoinedLiveState(error?.code === 'LIVE_NOT_IMPLEMENTED' ? 'unavailable' : 'error')
    }
  }, [])

  useEffect(() => {
    loadJoined()
  }, [loadJoined, page])

  const applyFilters = (f) => { setFilters(f); setStack([]); reload() }
  const clearFilters = () => { setFilters(gunduaService.EMPTY); reload() }

  const submitSearch = (e) => {
    e.preventDefault()
    const v = q.trim()
    setQuery(v)
    setMode(v ? 'mchanganyiko' : mode)
    window.setTimeout(() => resultsRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 30)
  }

  /** Chagua moduli/kategoria → nenda kwenye matokeo (mpangilio wa ukurasa unabaki) */
  const pick = useCallback((m) => {
    setMode(m)
    setStack([])
    window.setTimeout(() => resultsRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60)
  }, [])

  const searchActive = !!query
  const modes = page?.modules || []

  /* ── Kadi kwa aina ───────────────────────────────────────── */
  const cardFor = useCallback((item) => {
    switch (item.kind) {
      case 'business': return <BusinessCard key={item.id} b={item} onOpen={() => act.open('business', item.id)} onMore={() => act.more(item)} onChat={() => act.chat(item)} />
      case 'channel': return <ChannelCard key={item.id} c={item} onOpen={() => act.open('channel', item.id)} onMore={() => act.more(item)} onFollow={(it, on) => act.follow(it, on)} />
      case 'community': return <SpaceCard key={item.id} s={item} variant={item.kind} onOpen={() => act.open(item.kind, item.id)} onMore={() => act.more(item)} onJoin={() => act.join(item, item.kind)} />
      case 'group': return <GroupCard key={item.id} g={item} onOpen={() => act.open('group', item.id)} onMore={() => act.more(item)} onJoin={() => act.join(item, 'group')} />
      case 'live': case 'room': return <LiveCard key={item.id} l={item} onOpen={() => act.open(item.kind, item.id)} onMore={() => act.more(item)} />
      case 'offer': return <OfferCard key={item.id} o={item} onOpen={() => act.open('business', item.business?.id || item.businessId || item.id)} onMore={() => act.more(item)} />
      case 'video': return <VideoCard key={item.id} v={item} onOpen={() => act.open('post', item.id, item)} onPlay={act.playMedia} />
      case 'article': return <ArticleCard key={item.id} a={item} onOpen={() => act.open('post', item.id, item)} />
      default: return <PersonCard key={item.id} p={item} onOpen={() => act.open('person', item.id)} onMore={() => act.more(item)} onAdd={act.add} onAccept={act.accept} onDecline={act.decline} onChat={act.chat} onInvite={act.invite} onFollow={(it, on) => act.follow(it, on)} />
    }
  }, [act])


  /* ── Panel ya sasa (Sheet ileile ya app) ─────────────────── */
  const panel = useMemo(() => {
    if (!top) return null
    switch (top.key) {
      case 'filters':
        return {
          title: 'Vichujio',
          subtitle: `${page?.activeCount || 0} vimewashwa · ${page?.scope?.place || ''}`,
          back: true,
          body: (
            <FiltersPanel
              groups={page?.filterSchema || []}
              value={filters}
              onChange={setFilters}
              onApply={applyFilters}
              onClearAll={clearFilters}
              onBack={pop}
            />
          ),
        }
      case 'entity':
        return {
          title: 'Maelezo',
          subtitle: 'Taarifa za umma pekee',
          back: true,
          body: (
            <EntityPanelBody
              kind={top.payload.kind}
              id={top.payload.id}
              act={act}
              onToast={onToast}
              joinedLive={joinedLive}
              joinedLiveState={joinedLiveState}
              joinedLiveError={joinedLiveError}
            />
          ),
        }
      case 'addfriend':
        return {
          title: 'Ongeza Rafiki',
          subtitle: 'Urafiki wa makusudi — ombi, kisha kibali',
          back: true,
          body: (
            <AddFriendPanel
              onAdd={act.add}
              onChat={act.chat}
              onAccept={act.accept}
              onDecline={act.decline}
              onInvite={act.invite}
              onCopyLink={act.copyLink}
              onToast={onToast}
              onOpenContacts={onOpenContacts}
            />
          ),
        }
      case 'cat':
        return {
          title: top.payload.label,
          subtitle: 'Matokeo ya ugunduzi · umma pekee',
          back: true,
          body: <CategoryPanelBody catId={top.payload.id} act={act} cardFor={cardFor} />,
        }
      case 'post':
        return {
          title: top.payload.kind === 'video' ? 'Video' : 'Makala',
          subtitle: 'Kutoka feed ya PASIHAI · umma pekee',
          back: true,
          body: <PostPanelBody id={top.payload.id} onPlay={act.playMedia} />,
        }
      case 'quick':
        return {
          title: 'Vitendo',
          subtitle: 'Vya muktadha pekee',
          back: true,
          body: (
            <QuickActionsBody
              item={top.payload}
              onPrimary={() => { const it = top.payload; setStack([{ key: 'entity', payload: { kind: it.kind, id: it.id } }]) }}
              onShare={async (it) => {
                const text = `https://pasihai.app/${it.kind || 'gundua'}/${it.id}`
                try {
                  await navigator.clipboard?.writeText(text)
                  onToast?.('Kiungo kimenakiliwa — unaweza kukitumа kwenye Chat au SMS')
                } catch {
                  onToast?.(text)
                }
              }}
              onSave={act.save}
              onHide={act.hide}
              onToast={onToast}
            />
          ),
        }
      default:
        return null
    }
  }, [top, page, filters, applyFilters, clearFilters, pop, act, onToast, cardFor])

  const results = page?.results || []

  return pageLoading || !page ? (
    <div className="psh-gu">
      <p className="psh-gu-empty" role="status" aria-busy="true">Inapakia Gundua…</p>
    </div>
  ) : pageError ? (
    <div className="psh-gu">
      <p className="psh-gu-empty" role="alert">
        {pageError.message || 'Gundua haikuweza kupakiwa.'}
        <button type="button" className="psh-gu-linkbtn" onClick={reload}>Jaribu tena</button>
      </p>
    </div>
  ) : (
    <div className="psh-gu">
      {/* ── Kichwa cha ukurasa ─────────────────────────────── */}
      <header className="psh-gu-head">
        <span className="psh-gu-head__logo" aria-hidden="true">
          <IconGundua size={22} />
        </span>
        <div className="psh-gu-head__text">
          <h1 className="psh-gu-head__title">Gundua</h1>
          <p className="psh-gu-head__sub">Gundua watu, shughuli, biashara na vitu vipya ndani ya SokoHai.</p>
        </div>
      </header>

      <form className="psh-gu-search" onSubmit={submitSearch} role="search">
        <span className="psh-gu-search__ic" aria-hidden="true"><IconSearchSmall size={18} /></span>
        <input
          className="psh-gu-search__input"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Unatafuta watu, biashara, channels au vitu gani?"
          aria-label="Unatafuta nini"
        />
        {q ? (
          <button type="button" className="psh-gu-search__x" onClick={() => { setQ(''); setQuery('') }} aria-label="Safisha utafutaji">
            ✕
          </button>
        ) : null}
        <button
          type="button"
          className={`psh-gu-search__filter ${page?.activeCount ? 'is-on' : ''}`}
          onClick={() => push({ key: 'filters' })}
          aria-label="Fungua vichujio"
        >
          <IconSliders size={18} />
          <span className="psh-gu-search__filterlabel">Vichujio</span>
          {page?.activeCount ? <span className="psh-gu-search__badge">{page.activeCount}</span> : null}
        </button>
      </form>

      {/* Vichujio vilivyowekwa — mstari mmoja tu, na huonekani kama hakuna */}
      {page?.activeCount ? (
        <FilterBar count={page.activeCount} items={page?.activeFilters || []} onOpen={() => push({ key: 'filters' })} onClear={clearFilters} />
      ) : null}

      {/* ── Chips za kategoria (scroll ya mlalo — Zote msingi) ─ */}
      <nav className="psh-gu-chips" aria-label="Kategoria za ugunduzi">
        {(page?.categories || []).map((c) => {
          const Icon = CAT_ICON[c.icon] || IconPlay
          const active = mode === c.mode && !query
          return (
            <button
              key={c.id}
              type="button"
              className={`psh-gu-chip ${active ? 'is-active' : ''}`}
              aria-pressed={active}
              onClick={() => {
                setQ('')
                setQuery('')
                pick(c.mode)
              }}
            >
              <Icon size={15} />
              {c.label}
            </button>
          )
        })}
      </nav>

      {/* ── Matokeo / Ugunduzi wa karibu ───────────────────── */}
      <div ref={resultsRef} className="psh-gu-results" tabIndex={-1}>
        {searchActive ? (
          <SearchResults query={query} page={page} cardFor={cardFor} onClear={() => { setQ(''); setQuery('') }} />
        ) : mode === 'friends' ? (
          <FriendsView view={page?.friendsView || {}} cardFor={cardFor} onAddFriend={() => push({ key: 'addfriend' })} />
        ) : mode === 'mchanganyiko' ? (
          <>
            {/* ── Live Activity hero (live halisi pekee) ─────── */}
            {page?.hero?.length ? (
              <LiveHero heroes={page.hero} onOpen={(h) => act.open(h.kind, h.id)} />
            ) : null}

            {/* ── Dashboard: kila sehemu = kipengele kimoja ─── */}
            <div className="psh-gu-dash">
              {(page?.highlights || []).map((h) => (
                <section key={h.id} className="psh-gu-sec" data-sec={h.id}>
                  <SectionHead
                    title={h.title}
                    hint={h.hint}
                    icon={SEC_ICON[h.id] || IconPlay}
                    actionLabel={h.id === 'people' ? 'Ona Wote' : 'Ona Zote'}
                    onAction={h.mode ? () => pick(h.mode) : undefined}
                  />
                  <Rail name={h.title}>
                    {h.id === 'people' && page?.requestsIn ? (
                      <RequestsCard count={page.requestsIn} onOpen={() => pick('friends')} />
                    ) : null}
                    {h.items.map((it) => cardFor(it))}
                  </Rail>
                </section>
              ))}
            </div>
          </>
        ) : (
          <section className="psh-gu-sec">
            <SectionHead
              title={labelForMode(mode, modes, page?.categories || [])}
              hint={`${results.length} matokeo · umma pekee`}
              actionLabel="Vichujio"
              onAction={() => push({ key: 'filters' })}
            />
            {results.length ? (
              <div className={`psh-gu-grid psh-gu-grid--${mode}`}>{results.map((it) => cardFor(it))}</div>
            ) : (
              <p className="psh-gu-empty">
                <IconInfo size={16} /> Hakuna kinacholingana na vichujio hivi. <button type="button" className="psh-gu-linkbtn" onClick={clearFilters}>Safisha vichujio</button>
              </p>
            )}
            {mode === 'businesses' && page?.offers?.length ? (
              <section className="psh-gu-sec">
                <SectionHead title="Ofa za wazi" icon={IconTag} hint="Kutoka biashara zilizo karibu" />
                <div className="psh-gu-grid">{page.offers.map((o) => cardFor({ ...o, kind: 'offer' }))}</div>
              </section>
            ) : null}
            {mode === 'businesses' && page?.offersState === 'unavailable' ? (
              <p className="psh-gu-empty" role="status">
                Ofa hazipatikani: schema ya server haina hifadhi ya offers kwa sasa.
              </p>
            ) : null}
          </section>
        )}
      </div>

      <p className="psh-gu-foot">
        <IconShield size={14} /> Gundua ni ugunduzi pekee — usimamizi wa Community na Business unabaki Spaces.
        {mode === 'friends' ? ' Friends haitumii model ya mitandao ya kijamii: hakuna "watu unaoweza kuwafahamu".' : ''}
      </p>

      {/* ── Panels — Sheet ileile ya app ───────────────────── */}
      <Sheet
        open={!!panel}
        onClose={closeAll}
        onBack={stack.length > 1 || panel?.back ? pop : undefined}
        title={panel?.title}
        subtitle={panel?.subtitle}
        size="md"
      >
        {panel?.body}
      </Sheet>
    </div>
  )
}

/* ══════════════════════════════════════════════════════════════
   Sehemu za matokeo
   ══════════════════════════════════════════════════════════════ */

function labelForMode(mode, modes, categories = []) {
  const m = modes.find((x) => (x.mode || x.id) === mode) || categories.find((x) => x.mode === mode)
  return m?.label || 'Matokeo'
}

function SearchResults({ query, page, cardFor, onClear }) {
  const view = page?.searchView || {}
  const sections = (view.sections || []).filter((s) => s.items?.length)
  const total = view.total || 0

  if (!total) {
    return (
      <section className="psh-gu-sec">
        <SectionHead title={`Matokeo: "${query}"`} hint="Hakuna kilicholingana" showHint onAction={onClear} actionLabel="Safisha" />
        <div className="psh-gu-empties">
          <p className="psh-gu-empty"><IconInfo size={16} /> Hakuna kitu cha umma kinacholingana na "{query}".</p>
          <p className="psh-gu-hintline">Jaribu: {(page?.ideas || []).slice(0, 4).map((i) => i.label || i).join(' · ')}</p>
        </div>
      </section>
    )
  }

  return (
    <>
      <section className="psh-gu-sec">
        <SectionHead title={`Matokeo: "${query}"`} hint={`${total} vitu vya umma`} onAction={onClear} actionLabel="Safisha" />
      </section>
      {sections.map((s) => (
        <section key={s.id} className="psh-gu-sec">
          <SectionHead title={`${s.title} · ${s.items.length}`} hint="Umma pekee" />
          <div className="psh-gu-grid">{s.items.map((it) => cardFor(it))}</div>
        </section>
      ))}
    </>
  )
}

const FRIEND_SECTIONS = [
  ['myFriends', 'Marafiki Zangu', 'Urafiki wa makusudi — uliokubaliwa'],
  ['requests', 'Maombi ya Urafiki', 'Yanahitaji uamuzi wako'],
  ['sent', 'Yaliyotumwa', 'Yanasubiri kibali'],
  ['discover', 'Watu wa Kugundua', 'Sababu MOJA ya muktadha kila mmoja'],
  ['fromContacts', 'Kutoka Orodha ya Simu', 'Chanzo: orodha yako, si mtandao wa kijamii'],
  ['fromSpaces', 'Kutoka Sehemu za Umma', 'Community, channel au kikundi cha wazi'],
  ['nearby', 'Karibu Nawe', 'Kwa eneo — si ruhusa'],
  ['blocked', 'Umezuiwa', 'Faragha imelindwa'],
]

function FriendsView({ view, cardFor, onAddFriend }) {
  const has = FRIEND_SECTIONS.some(([k]) => (view[k] || []).length)
  return (
    <>
      <section className="psh-gu-sec">
        <SectionHead title="Friends" hint="Urafiki wa PASIHAI: ombi → kibali → rafiki" />
        <div className="psh-gu-friendbar">
          <button type="button" className="psh-gu-btn psh-gu-btn--primary" onClick={onAddFriend}>Ongeza Rafiki</button>
          <span className="psh-gu-hintline">
            <IconShield size={13} /> Hakuna "watu unaoweza kuwafahamu", hakuna takwimu za mtandao, hakuna namba za urafiki.
          </span>
        </div>
      </section>

      {has ? (
        FRIEND_SECTIONS.map(([key, title, hint]) =>
          (view[key] || []).length ? (
            <section key={key} className="psh-gu-sec">
              <SectionHead title={`${title} · ${view[key].length}`} hint={hint} />
              <div className="psh-gu-grid">{view[key].map((p) => cardFor(p))}</div>
            </section>
          ) : null,
        )
      ) : (
        <section className="psh-gu-sec">
          <p className="psh-gu-empty"><IconInfo size={16} /> Hakuna matokeo kwa vichujio hivi vya mahusiano.</p>
        </section>
      )}
    </>
  )
}

/* ══════════════════════════════════════════════════════════════
   Kusoma taarifa za kitu kimoja (umma pekee)
   ══════════════════════════════════════════════════════════════ */

function EntityPanelBody({ kind, id, act, onToast, joinedLive, joinedLiveState, joinedLiveError }) {
  const [data, setData] = useState(null)
  useEffect(() => {
    let live = true
    ;(async () => {
      const d = await gunduaService.getEntity(kind, id)
      if (live) setData(d)
    })()
    return () => { live = false }
  }, [kind, id])

  if (!data) return <p className="psh-gu-empty"><IconInfo size={16} /> Inapakia…</p>

  return (
    <EntityBody
      data={data}
      kind={data.kind || kind}
      joined={!!data.joined}
      following={!!data.following}
      onAdd={act.add}
      onAccept={act.accept}
      onDecline={act.decline}
      onChat={act.chat}
      onFollow={(item, on) => act.follow(item, on)}
      onJoin={(item, k) => act.join(item, k)}
      onOpenProfile={() => act.open(kind === 'person' ? 'person' : kind, data.id)}
      onOpenMap={act.openMap}
      onJoinLive={act.joinLive}
      joinedLive={joinedLive?.includes(data.id)}
      joinedLiveState={joinedLiveState}
      joinedLiveError={joinedLiveError}
      onGoChat={act.goChat}
      onToast={onToast}
    />
  )
}

function CategoryPanelBody({ catId, act, cardFor }) {
  const [items, setItems] = useState(null)
  useEffect(() => {
    let live = true
    ;(async () => {
      const p = await gunduaService.getPage({ mode: catId })
      if (live) setItems(p.results || [])
    })()
    return () => { live = false }
  }, [catId])

  if (!items) return <p className="psh-gu-empty"><IconInfo size={16} /> Inapakia…</p>
  if (!items.length) return <p className="psh-gu-empty"><IconInfo size={16} /> Hakuna vitu vya umma kwenye kategoria hii.</p>
  return <div className="psh-gu-grid psh-gu-grid--sheet">{items.map((it) => cardFor(it))}</div>
}

/* ══════════════════════════════════════════════════════════════
   Live Activity hero — viongozi halisi pekee (liveNow kwa watazamaji)
   ══════════════════════════════════════════════════════════════ */

function LiveHero({ heroes, onOpen }) {
  const [idx, setIdx] = useState(0)
  if (!heroes?.length) return null
  const h = heroes[Math.min(idx, heroes.length - 1)]
  const isRoom = h.kind === 'room'
  const count = isRoom ? h.listeners : h.viewers
  const when = h.whenLabel || h.since || ''
  return (
    <section className="psh-gu-hero" aria-label="Live Activity">
      <button
        type="button"
        className={`psh-gu-hero__thumb psh-gu-hero__thumb--${h.tone || 'green'}`}
        onClick={() => onOpen(h)}
        aria-label={`${h.title} — fungua live`}
      >
        <span className="psh-gu-livebadge">
          <i className="psh-gu-livedot" aria-hidden="true" /> LIVE
        </span>
        <IconPlay size={26} />
      </button>
      <div className="psh-gu-hero__body">
        <span className="psh-gu-hero__eyebrow">
          <i className="psh-gu-hero__eyedot" aria-hidden="true" /> Live Activity
        </span>
        <button type="button" className="psh-gu-hero__title" onClick={() => onOpen(h)}>
          {h.title}
        </button>
        <p className="psh-gu-hero__sub">{h.host}{h.category ? ` · ${h.category}` : ''}</p>
        <p className="psh-gu-hero__stats">
          <span>{formatCount(count || 0)} {isRoom ? 'wanasikiliza' : 'wanaoshiriki'}</span>
          {when ? <span>{when}</span> : null}
        </p>
      </div>
      <button type="button" className="psh-gu-btn psh-gu-btn--primary psh-gu-hero__cta" onClick={() => onOpen(h)}>
        Jiunge Sasa <IconArrowRight size={15} />
      </button>
      {heroes.length > 1 ? (
        <div className="psh-gu-hero__dots" role="tablist" aria-label="Live zilizo hai">
          {heroes.map((x, i) => (
            <button
              key={x.id}
              type="button"
              role="tab"
              aria-selected={i === idx}
              aria-label={`Live ${i + 1}: ${x.title}`}
              className={i === idx ? 'is-on' : ''}
              onClick={() => setIdx(i)}
            />
          ))}
        </div>
      ) : null}
    </section>
  )
}

/* Paneli ya Video/Makala — inasoma kutoka service moja ya Gundua */

function PostPanelBody({ id, onPlay }) {
  const [data, setData] = useState(null)
  useEffect(() => {
    let live = true
    ;(async () => {
      const d = await gunduaService.getEntity('post', id)
      if (live) setData(d)
    })()
    return () => { live = false }
  }, [id])
  if (!data) return <p className="psh-gu-empty"><IconInfo size={16} /> Inapakia…</p>
  return <PostBody data={data} onPlay={onPlay} />
}
