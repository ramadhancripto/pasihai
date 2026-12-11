// ══════════════════════════════════════════════════════════════
// PASIHAI — SPACES (ukurasa wa 4 wa nav — haubadiliki)
//
// MUUNDO MPYA (Design: "PasiHai Spaces UI Mockup" + "Discovery Page"):
//   HEADER (brand) → kichwa kikubwa → search → chips → KADI 3
//   (Communities · Channels) → Nafasi Zangu → sehemu kwa aina
//   zenye "See All" → UKURASA WA DISCOVERY (subbar + hero + chips + grid).
//
// · Kadi 3 na "See All" zinafungua view ya aina (view state) — si route
//   mpya; kurudi = kitufe cha "Spaces" kwenye subbar.
// · Space moja bado inafunguliwa kama SEHEMU (ChannelPage/SpacePage).
// · Vichujio (Zote/Nafasi Zangu/Karibu/Nipya) na search vinaendelea
//   kutumia spacesService.getPage — hakuna logic mbili.
// · Hakuna data ya kubuni: kadi zinatoka list halisi; hero ni tone za
//   brand (hakuna picha za nje).
//
// Kanuni: vikundi ni vya Chat; ufikivu ni hali; eneo ni umuhimu.
// ══════════════════════════════════════════════════════════════

import { useCallback, useEffect, useMemo, useState } from 'react'

import Sheet from '../components/Sheet.jsx'
import useAsyncResult from '../hooks/useAsyncResult.js'
import { spacesService } from '../services/spacesService.js'
import SpacePage from '../components/spaces/SpacePage.jsx'
import ChannelPage from '../components/spaces/ChannelPage.jsx'
import SpaceWizard from '../components/spaces/SpaceWizard.jsx'
import SelectChannelType from '../components/spaces/SelectChannelType.jsx'
import PrivateChannelWizard from '../components/privateChannel/PrivateChannelWizard.jsx'
import {
  ChannelCard,
  Rail,
  SpaceCard,
  SpaceEmpty,
} from '../components/spaces/SpacesBits.jsx'
import {
  IconArrowRight,
  IconChat,
  IconChevronLeft,
  IconGlobe,
  IconMapPin,
  IconMegaphone,
  IconPeople,
  IconPlus,
  IconSearchSmall,
  IconSliders,
  IconStar,
} from '../components/icons.jsx'

const FILTER_ICON = { all: IconGlobe, mine: IconStar, nearby: IconMapPin, new: IconChat }

/* Aina kubwa za Spaces (Discovery landing) — Hubs = Community (consolidated) */
const CATEGORIES = [
  {
    id: 'communities',
    type: 'community',
    title: 'Communities',
    hint: 'Find people and communities that share your interests.',
    img: '/spaces/cat-communities.jpg',
    Icon: IconPeople,
    tone: 'blue',
  },
  {
    id: 'channels',
    type: 'channel',
    title: 'Channels',
    hint: 'Discover channels and follow content that matters.',
    img: '/spaces/cat-channels.jpg',
    Icon: IconMegaphone,
    tone: 'teal',
  },
]

/* Kichwa cha sehemu (title + icon + See All) — ndani ya ukurasa huu tu */
function SpacesSectionHead({ title, hint, Icon, onSeeAll, seeAllLabel }) {
  return (
    <header className="psh-spaces__secHead">
      <div className="psh-spaces__secText">
        <span className="psh-spaces__secIc" aria-hidden="true">
          <Icon size={18} />
        </span>
        <div>
          <h2 className="psh-spaces__secTitle">{title}</h2>
          {hint ? <p className="psh-spaces__secHint">{hint}</p> : null}
        </div>
      </div>
      {onSeeAll ? (
        <button type="button" className="psh-spaces__seeAll" onClick={onSeeAll}>
          {seeAllLabel || 'See All'}
          <IconArrowRight size={15} />
        </button>
      ) : null}
    </header>
  )
}

export default function Spaces({
  onToast,
  onOpenPanel,
  onOpenProfile,
  onOpenChat,
  onRefreshFeed,
  feedVersion = 0,
  initialSpace = null,
  onClearInitial,
  resetToken = 0,
}) {
  const [filter, setFilter] = useState('all')
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  const [version, setVersion] = useState(0)
  const [open, setOpen] = useState(null)
  const [view, setView] = useState(null) // null (landingu) | 'communities' | 'channels'
  const [stack, setStack] = useState([])
  const [busyId, setBusyId] = useState(null)

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  const push = useCallback((p) => setStack((s) => [...s, p]), [])
  const pop = useCallback(() => setStack((s) => s.slice(0, -1)), [])
  const closeAll = useCallback(() => setStack([]), [])
  const top = stack[stack.length - 1] || null

  /* Maombi mawili: jumuiya na channels — matokeo ya aina */
  const placesResult = useAsyncResult(
    () => spacesService.getPage({ tab: 'places', filter, query }),
    [filter, query, version],
  )
  const channelsResult = useAsyncResult(
    () => spacesService.getPage({ tab: 'channels', filter, query }),
    [filter, query, version],
  )
  const placesPage = placesResult.data
  const channelsPage = channelsResult.data
  const listingError = placesResult.error || channelsResult.error

  /* Nav "Spaces" tena → landingu */
  useEffect(() => {
    if (!resetToken) return
    setOpen(null)
    setView(null)
    setQuery('')
    setQ('')
  }, [resetToken])

  /* Space iliyoundwa kwenye mahali pengine (Home → Unda) inafunguliwa hapa */
  useEffect(() => {
    if (initialSpace) {
      setOpen(initialSpace)
      onClearInitial?.()
    }
  }, [initialSpace, onClearInitial])

  const openSpace = useCallback((item) => setOpen({ type: item.type, id: item.id }), [])

  const act = async (item, fn) => {
    if (busyId) return
    setBusyId(item.id)
    try {
      await fn()
    } catch (error) {
      onToast?.(error?.message || 'Kitendo hakikufanikiwa. Jaribu tena.')
    } finally {
      setBusyId(null)
    }
  }

  const join = (item) =>
    act(item, async () => {
      const res = await spacesService.join(item.type, item.id)
      onToast?.(res.note || 'Imejiunga')
      reload()
    })

  const submitSearch = (e) => {
    e.preventDefault()
    setQuery(q.trim())
  }

  const goCategory = (id) => {
    setView(id)
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'auto' })
  }

  const backToLanding = () => {
    setView(null)
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'auto' })
  }

  const filters = placesPage?.filters || []

  /* Vipengele kwa aina: matokeo ya service + (Zote pekee) nafasi zangu,
     bila kurudia — kanuni zote za kichujio zisimamiwe na service. */
  const familyItems = (pageData, type) => {
    const out = []
    const seen = new Set()
    const push = (it) => {
      if (it.type !== type) return
      if (seen.has(it.id)) return
      seen.add(it.id)
      out.push(it)
    }
    if (filter === 'all') (pageData?.mine || []).forEach(push)
    const results = pageData?.sections?.find((s) => s.id === 'results')?.items || []
    results.forEach(push)
    return out
  }

  const communities = familyItems(placesPage, 'community')
  const channels = familyItems(channelsPage, 'channel')
  const mineSection = filter === 'all' ? placesPage?.sections?.find((s) => s.id === 'mine') : null
  const loaded = !!placesPage && !!channelsPage
  const nothing = loaded && !communities.length && !channels.length && !mineSection

  const renderCard = (item) =>
    item.type === 'channel' ? (
      <ChannelCard key={item.id} c={item} onOpen={openSpace} onFollow={join} busy={busyId === item.id} />
    ) : (
      <SpaceCard key={item.id} s={item} onOpen={openSpace} onJoin={join} busy={busyId === item.id} />
    )

  const activeCat = CATEGORIES.find((c) => c.id === view) || null
  const catItems = view === 'communities' ? communities : view === 'channels' ? channels : []

  const panel = useMemo(() => {
    if (!top) return null
    if (top.key === 'create-channel-type') {
      return {
        title: 'Create a Channel',
        back: stack.length > 1,
        body: (
          <SelectChannelType
            onToast={onToast}
            onClose={closeAll}
            onPrivate={() => push({ key: 'create-private-channel' })}
            onCreated={(space) => {
              closeAll()
              setOpen({ type: space.type, id: space.id })
              reload()
            }}
          />
        ),
      }
    }
    if (top.key === 'create-private-channel') {
      return {
        title: 'Private Channel',
        back: stack.length > 1,
        body: (
          <PrivateChannelWizard
            onToast={onToast}
            onClose={closeAll}
            onOpenChannel={(target) => {
              closeAll()
              setOpen({ type: target.type, id: target.id })
              reload()
            }}
          />
        ),
      }
    }
    if (top.key === 'create') {
      return {
        title: 'Create a Space',
        back: stack.length > 1,
        body: (
          <SpaceWizard
            spaceType={top.payload?.type || null}
            onToast={onToast}
            onClose={closeAll}
            onCreated={() => reload()}
            onOpen={(space) => setOpen({ type: space.type, id: space.id })}
            onChannelType={() => push({ key: 'create-channel-type' })}
          />
        ),
      }
    }
    return null
  }, [top, stack.length, onToast, closeAll, reload])

  const searchForm = (
    <form className="psh-spaces__search" onSubmit={submitSearch} role="search">
      <IconSearchSmall size={18} />
      <input
        className="psh-spaces__input"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Tafuta…"
        aria-label="Tafuta Spaces"
      />
    </form>
  )

  const chipsRow = (
    <div className="psh-spaces__filters" role="group" aria-label="Vichujio vya Spaces">
      <IconSliders size={16} />
      {filters.map((f) => {
        const on = f.id === filter
        const count = f.id === 'all' ? placesPage?.allCount : f.id === 'mine' ? placesPage?.counts?.mine : null
        return (
          <button
            key={f.id}
            type="button"
            className={`psh-spaces__chip ${on ? 'is-active' : ''}`}
            aria-pressed={on}
            onClick={() => setFilter(f.id)}
          >
            {(() => {
              const FI = FILTER_ICON[f.id] || IconGlobe
              return <FI size={14} />
            })()}
            {f.label}
            {count != null ? <span className="psh-spaces__chipCount">{count}</span> : null}
          </button>
        )
      })}
    </div>
  )

  /* ── Space moja (Jumuiya · Channel) ────────────────────────── */
  if (open) {
    if (open.type === 'channel') {
      return (
        <ChannelPage
          id={open.id}
          onBack={() => {
            setOpen(null)
            reload()
          }}
          onToast={onToast}
          onOpenPanel={onOpenPanel}
          onOpenProfile={onOpenProfile}
          onOpenChat={onOpenChat}
          onRefreshFeed={onRefreshFeed}
          feedVersion={feedVersion}
        />
      )
    }
    return (
      <SpacePage
        type={open.type}
        id={open.id}
        onBack={() => {
          setOpen(null)
          reload()
        }}
        onToast={onToast}
        onOpenPanel={onOpenPanel}
        onOpenProfile={onOpenProfile}
        onOpenChat={onOpenChat}
        onRefreshFeed={onRefreshFeed}
        feedVersion={feedVersion}
      />
    )
  }

  const loadingBlock = (
    <div className="psh-spaces__loading" aria-busy="true">
      {[0, 1].map((i) => (
        <div className="psh-skel" key={i}>
          <div className="psh-skel__block" />
        </div>
      ))}
    </div>
  )

  const emptyBlock = (
    <SpaceEmpty
      onAction={() => push({ key: 'create' })}
    />
  )

  /* ── Ukurasa wa discovery (aina moja) ─────────────────────── */
  if (view && activeCat) {
    const CatIcon = activeCat.Icon
    return (
      <div className="psh-spaces" data-view={activeCat.id}>
        <div className="psh-spaces__subbar">
          <button type="button" className="psh-spaces__back" onClick={backToLanding}>
            <IconChevronLeft size={20} />
            <span>Spaces</span>
          </button>
          <h1 className="psh-spaces__subTitle">{activeCat.title}</h1>
          <span className="psh-spaces__subSpacer" aria-hidden="true" />
        </div>

        <div className="psh-spaces__hero" data-tone={activeCat.tone}>
          {activeCat.img ? <img className="psh-spaces__heroImg" src={activeCat.img} alt="" aria-hidden="true" /> : null}
          <span className="psh-spaces__heroIc" aria-hidden="true">
            <CatIcon size={44} />
          </span>
          <div className="psh-spaces__heroText">
            <h2 className="psh-spaces__heroTitle">{activeCat.title}</h2>
            <p className="psh-spaces__heroHint">{activeCat.hint}</p>
          </div>
        </div>

        {searchForm}
        {chipsRow}

        {listingError ? (
          <div className="psh-note" role="alert">{listingError.message || 'Orodha ya Spaces haikuweza kupakiwa.'} <button type="button" onClick={() => { placesResult.reload(); channelsResult.reload() }}>Jaribu tena</button></div>
        ) : !loaded ? (
          loadingBlock
        ) : catItems.length === 0 ? (
          emptyBlock
        ) : (
          <div className="psh-spaces__grid">{catItems.map(renderCard)}</div>
        )}

        {placesPage?.note ? <p className="psh-spaces__note">{placesPage.note}</p> : null}

        <Sheet
          open={!!panel}
          onClose={closeAll}
          onBack={stack.length > 1 ? pop : undefined}
          title={panel?.title}
          subtitle={panel?.subtitle}
        >
          {panel?.body}
        </Sheet>
      </div>
    )
  }

  /* ── Landingu mkuu ────────────────────────────────────────── */
  return (
    <div className="psh-spaces" data-view="landing">
      <header className="psh-spaces__titleRow">
        <span className="psh-spaces__titleIc" aria-hidden="true">
          <IconPeople size={26} />
        </span>
        <div className="psh-spaces__titleText">
          <h1 className="psh-pagehead__title">Spaces</h1>
          <p className="psh-spaces__sub">Discover Communities and Channels.</p>
        </div>
        <button
          type="button"
          className="psh-btn psh-btn--sm psh-btn--primary psh-spaces__create"
          aria-label="Unda Space"
          onClick={() => push({ key: 'create' })}
        >
          <IconPlus size={15} />
        </button>
      </header>

      {searchForm}
      {chipsRow}

      {listingError ? (
        <div className="psh-note" role="alert">{listingError.message || 'Orodha ya Spaces haikuweza kupakiwa.'} <button type="button" onClick={() => { placesResult.reload(); channelsResult.reload() }}>Jaribu tena</button></div>
      ) : !loaded ? (
        loadingBlock
      ) : nothing ? (
        emptyBlock
      ) : (
        <>
          {/* Kadi tatu kubwa za aina (Discovery landing) */}
          {/* Kadi 3 = tabs za aina (zinaonyesha paneli ya discovery) */}
          <div className="psh-spaces__cats" role="tablist" aria-label="Aina za Spaces">
            {CATEGORIES.map((c) => {
              const CatIcon = c.Icon
              return (
                <button
                  key={c.id}
                  type="button"
                  role="tab"
                  aria-selected={view === c.id}
                  className="psh-spaces__cat"
                  onClick={() => goCategory(c.id)}
                  aria-label={`Fungua ${c.title}`}
                >
                  <span className="psh-spaces__catImg" data-tone={c.tone} aria-hidden="true">
                    {c.img ? <img className="psh-spaces__catPhoto" src={c.img} alt="" onError={(e) => { e.currentTarget.style.display = 'none' }} /> : null}
                    <CatIcon size={34} />
                  </span>
                  <span className="psh-spaces__catName">{c.title}</span>
                  <span className="psh-spaces__catDesc">{c.hint}</span>
                  <span className="psh-spaces__catAct">
                    Explore {c.title}
                    <IconArrowRight size={14} />
                  </span>
                </button>
              )
            })}
          </div>

          {mineSection && mineSection.items.length ? (
            <section className="psh-spaces__section" aria-label={mineSection.title}>
              <SpacesSectionHead
                title={mineSection.title}
                hint={mineSection.hint}
                Icon={IconStar}
                onSeeAll={mineSection.items.length > 4 ? () => setFilter('mine') : undefined}
                seeAllLabel="Zote"
              />
              <Rail name={mineSection.title}>{mineSection.items.map(renderCard)}</Rail>
            </section>
          ) : null}

          {[
            { cat: CATEGORIES[0], items: communities },
            { cat: CATEGORIES[1], items: channels },
          ].map(({ cat, items }) =>
            items.length ? (
              <section key={cat.id} className="psh-spaces__section" aria-label={cat.title}>
                <SpacesSectionHead
                  title={cat.title}
                  hint={cat.hint}
                  Icon={cat.Icon}
                  onSeeAll={() => goCategory(cat.id)}
                />
                <div className="psh-spaces__grid">{items.map(renderCard)}</div>
              </section>
            ) : null,
          )}
        </>
      )}

      {placesPage?.note ? <p className="psh-spaces__note">{placesPage.note}</p> : null}

      <Sheet
        open={!!panel}
        onClose={closeAll}
        onBack={stack.length > 1 ? pop : undefined}
        title={panel?.title}
        subtitle={panel?.subtitle}
      >
        {panel?.body}
      </Sheet>
    </div>
  )
}
