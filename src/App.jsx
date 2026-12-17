// PASIHAI — MAIN APPLICATION ENTRY POINT
// Initializes the complete offline relay engine

import { Component, Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react'

import Header from './components/Header.jsx'
import useChromeHide from './hooks/useChromeHide.js'
import { useOnlineStatus } from './hooks/useOnlineStatus.js'
import BottomNav, { NAV_ITEMS } from './components/BottomNav.jsx'
import Sheet from './components/Sheet.jsx'
import Home from './pages/Home.jsx'
import { useTheme } from './hooks/useTheme.js'
import { isSupabaseLive } from './lib/supabaseClient.js'

const Business = lazy(() => import('./pages/Business.jsx'))
const Chat = lazy(() => import('./pages/Chat.jsx'))
const Contacts = lazy(() => import('./pages/Contacts.jsx'))
const Gundua = lazy(() => import('./pages/Gundua.jsx'))
const Spaces = lazy(() => import('./pages/Spaces.jsx'))
const StyleGuide = lazy(() => import('./pages/StyleGuide.jsx'))
const CreatorStudio = lazy(() => import('./pages/CreatorStudio.jsx'))
const lazyNamed = (loadModule, name) => lazy(() => loadModule().then((module) => ({ default: module[name] })))
const NotificationsPanel = lazyNamed(() => import('./components/panels.jsx'), 'NotificationsPanel')
const ProfilePanel = lazyNamed(() => import('./components/panels.jsx'), 'ProfilePanel')
const CreatePanel = lazyNamed(() => import('./components/panels.jsx'), 'CreatePanel')
const ComposerPanel = lazyNamed(() => import('./components/panels.jsx'), 'ComposerPanel')
const MorePanel = lazyNamed(() => import('./components/panels.jsx'), 'MorePanel')
const ViewModePanel = lazyNamed(() => import('./components/panels.jsx'), 'ViewModePanel')
const FeedPrefsPanel = lazyNamed(() => import('./components/panels.jsx'), 'FeedPrefsPanel')
const ContentPrefsPanel = lazyNamed(() => import('./components/panels.jsx'), 'ContentPrefsPanel')
const SavedPanel = lazyNamed(() => import('./components/panels.jsx'), 'SavedPanel')
const CommentsPanel = lazyNamed(() => import('./components/feed/FeedPanels.jsx'), 'CommentsPanel')
const SharePanel = lazyNamed(() => import('./components/feed/FeedPanels.jsx'), 'SharePanel')
const PostMenuPanel = lazyNamed(() => import('./components/feed/FeedPanels.jsx'), 'PostMenuPanel')
const LivePanel = lazyNamed(() => import('./components/feed/FeedPanels.jsx'), 'LivePanel')
const StatusComposerPanel = lazyNamed(() => import('./components/feed/FeedPanels.jsx'), 'StatusComposerPanel')
const StatusAllPanel = lazyNamed(() => import('./components/feed/FeedPanels.jsx'), 'StatusAllPanel')
const StatusViewerPanel = lazyNamed(() => import('./components/feed/FeedPanels.jsx'), 'StatusViewerPanel')
const SpaceWizard = lazy(() => import('./components/spaces/SpaceWizard.jsx'))
const PrivateChannelWizard = lazy(() => import('./components/privateChannel/PrivateChannelWizard.jsx'))
const SelectChannelType = lazy(() => import('./components/spaces/SelectChannelType.jsx'))
const GroupWizard = lazy(() => import('./components/chat/GroupWizard.jsx'))
const DisputePanel = lazy(() => import('./components/spaces/DisputePanel.jsx'))
const GroupInfoBody = lazyNamed(() => import('./components/chat/GroupScreens.jsx'), 'GroupInfoBody')
const PostStudio = lazy(() => import('./components/studio/PostStudio.jsx'))
const DataSavedPanel = lazyNamed(() => import('./components/system/SystemPanels.jsx'), 'DataSavedPanel')
const SystemPanel = lazyNamed(() => import('./components/system/SystemPanels.jsx'), 'SystemPanel')
const RelayPanel = lazyNamed(() => import('./components/system/SystemPanels.jsx'), 'RelayPanel')
const NearbyPanel = lazyNamed(() => import('./components/system/SystemPanels.jsx'), 'NearbyPanel')
const SyncPanel = lazyNamed(() => import('./components/system/SystemPanels.jsx'), 'SyncPanel')
const SaveOfflinePanel = lazyNamed(() => import('./components/system/SystemPanels.jsx'), 'SaveOfflinePanel')
const ShareNearbyPanel = lazyNamed(() => import('./components/system/SystemPanels.jsx'), 'ShareNearbyPanel')
const SystemActivityPanel = lazyNamed(() => import('./components/system/SystemPanels.jsx'), 'SystemActivityPanel')

// 'studio' ni Creator Studio: inafikiwa kutoka kwenye CreatePanel (kiingilio kimoja) na hash #/studio.
// 'contacts' haina kitufe kwenye BottomNav: inafikiwa kutoka Chat (New Chat) na
// Gundua (Ongeza Rafiki) kwa sababu ni safu ya watu, si sehemu ya kusogeza kila siku.
const NAV_ROUTE_IDS = new Set([...NAV_ITEMS.map(({ id }) => id), 'studio', 'contacts'])

function routeFromHash(hash = '') {
  const segment = String(hash).replace(/^#\/?/, '').split(/[/?#]/, 1)[0]
  return NAV_ROUTE_IDS.has(segment) ? segment : 'home'
}

class ChunkLoadBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidUpdate(prevProps) {
    if (this.state.failed && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ failed: false })
    }
  }

  render() {
    if (this.state.failed) {
      return (
        <section role="alert" className="psh-lazy-error">
          <p>Sehemu hii haikupakiwa. Angalia muunganisho kisha ujaribu tena.</p>
          <button
            type="button"
            onClick={() => {
              this.setState({ failed: false })
              window.location.reload()
            }}
          >
            Jaribu tena
          </button>
        </section>
      )
    }
    return this.props.children
  }
}

function LazyLoadingState({ label = 'Inapakia sehemu…' }) {
  return <div role="status" className="psh-lazy-loading">{label}</div>
}

function App() {
  /* ── Offline detection ─────────────────────────────────── */
  const isOnline = useOnlineStatus()

  /* ── Kurasa na hali za Home ───────────────────────────── */
  const [guide, setGuide] = useState(
    () => new URLSearchParams(window.location.search).has('guide'),
  )
  const [route, setRoute] = useState(() => routeFromHash(window.location.hash))
  const [gunduaSearchRequest, setGunduaSearchRequest] = useState({ id: 0, query: '' })
  const [visitedRoutes, setVisitedRoutes] = useState(
    () => new Set([routeFromHash(window.location.hash)]),
  )
  /* Kuweka kurasa zilizowahi kutembelewa mounted huhifadhi hali ya local. */
  /* Space inayofunguliwa kwenye ukurasa wa Spaces (kutoka Home · Wasifu) */
  const [openSpace, setOpenSpace] = useState(null)
  const [homeTab, setHomeTab] = useState('mchanganyiko')
  const [filter, setFilter] = useState('all')
  const [viewMode, setViewModeState] = useState(() => {
    try {
      return localStorage.getItem('pasihai:viewMode') || 'auto'
    } catch {
      return 'auto'
    }
  })
  const [dataSaver, setDataSaverState] = useState(() => {
    try {
      const saved = localStorage.getItem('pasihai:dataSaver')
      return saved === null ? true : saved === 'true'
    } catch {
      return true
    }
  })
  const setViewMode = useCallback((next) => {
    setViewModeState((prev) => {
      const value = typeof next === 'function' ? next(prev) : next
      try { localStorage.setItem('pasihai:viewMode', String(value)) } catch {}
      return value
    })
  }, [])
  const setDataSaver = useCallback((next) => {
    setDataSaverState((prev) => {
      const value = typeof next === 'function' ? next(prev) : Boolean(next)
      try { localStorage.setItem('pasihai:dataSaver', String(value)) } catch {}
      return value
    })
  }, [])
  const [unreadNotifications, setUnreadNotifications] = useState(0)
  const { isDark, toggle: toggleTheme } = useTheme()
  // Kila kitendo halisi (chapisha · penda · hifadhi · fuata) kinasasisha skrini.
  const [feedVersion, setFeedVersion] = useState(0)
  const refreshFeed = useCallback(() => setFeedVersion((v) => v + 1), [])

  /* ── Panels (stack) na taarifa za muda ────────────────── */
  const [stack, setStack] = useState([])
  const [toast, setToast] = useState(null)

  const top = stack[stack.length - 1] || null

  const toastIt = useCallback((msg) => setToast(msg), [])
  const push = useCallback((panel) => setStack((s) => [...s, panel]), [])
  const pop = useCallback(() => setStack((s) => s.slice(0, -1)), [])
  const closeAll = useCallback(() => setStack([]), [])
  const openTop = useCallback((panel) => setStack([panel]), [])

  /* Kuanza kikao cha Live: kinaundwa kwenye hali ya kikao, kisha kinaonekana. */
  const startLive = useCallback(
    async (mode = 'Video') => {
      try {
        const { feedService } = await import('./services/feedService.js')
        const item = await feedService.startLive(mode)
        if (!item?.id) throw new Error('Server haikuthibitisha kuanza kwa kikao.')
        toastIt(`Kikao cha moja kwa moja kimeanza (${mode}) — kinaonekana kwenye tab ya Live`)
        refreshFeed()
        return item
      } catch (error) {
        toastIt(error?.message || 'Kikao cha Live hakikuanza.')
        return null
      }
    },
    [refreshFeed, toastIt],
  )

  /* StatusAllPanel inasoma service yenyewe ili ionyeshe loading/error/empty state. */
  const openStatusAll = useCallback(() => openTop({ type: 'statusall' }), [openTop])

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 2600)
    return () => window.clearTimeout(t)
  }, [toast])

  // Hash ndiyo state ya navigation: deep links na Back/Forward husawazishwa.
  useEffect(() => {
    const safeDecode = (seg) => {
      try { return decodeURIComponent(seg) } catch { return seg }
    }
    const syncRouteFromLocation = () => {
      let rawHash = window.location.hash
      if (typeof window.__pasihaiPendingHash === 'string' && window.__pasihaiPendingHash.startsWith('#/')) {
        rawHash = window.__pasihaiPendingHash
        delete window.__pasihaiPendingHash
      }
      const nextRoute = routeFromHash(rawHash)
      setRoute(nextRoute)
      setVisitedRoutes((current) => {
        if (current.has(nextRoute)) return current
        const next = new Set(current)
        next.add(nextRoute)
        return next
      })

      /* Deep links: #/spaces/{id|slug}, #/chat/{id}, #/u/{username}, #/profile/{id}, #/post/{id} */
      const deepSpace = rawHash.match(/^#\/spaces\/([^/?#]+)/)
      const deepChat = rawHash.match(/^#\/chat\/([^/?#]+)/)
      const deepProfile = rawHash.match(/^#\/(?:u|profile)\/([^/?#]+)/)
      const deepPost = rawHash.match(/^#\/post\/([^/?#]+)/)

      if (deepSpace && nextRoute === 'spaces') {
        const key = safeDecode(deepSpace[1])
        ;(async () => {
          try {
            const { spacesService } = await import('./services/spacesService.js')
            const list = await spacesService.listSpaces()
            const arr = Array.isArray(list)
              ? list
              : [...(list?.places || []), ...(list?.mine || [])]
            const found = arr.find((x) => x.id === key || x.slug === key)
            if (found) setOpenSpace({ type: found.type, id: found.id })
          } catch {
            /* deep link ni nyongeza — ukurasa wa orodha bado unafanya kazi */
          }
        })()
      } else if (deepChat && nextRoute === 'chat') {
        const convId = safeDecode(deepChat[1])
        try { sessionStorage.setItem('pasihai_open_group', convId) } catch {}
        window.dispatchEvent(new CustomEvent('pasihai-open-group', { detail: { id: convId } }))
      } else if (deepProfile) {
        const key = safeDecode(deepProfile[1])
        openTop({ type: 'profile', payload: key })
      } else if (deepPost) {
        const postId = safeDecode(deepPost[1])
        ;(async () => {
          try {
            const { feedService } = await import('./services/feedService.js')
            const feed = await feedService.getFeed({ tab: 'mchanganyiko', filter: 'all' })
            const found = (feed?.items || []).find((item) => String(item.id) === postId)
            if (found) openTop({ type: 'comments', payload: found })
          } catch {
            /* deep link falls back to Home feed */
          }
        })()
      }

      // Hash za zamani/zosizojulikana zirudi kwenye route salama bila entry mpya.
      const canonicalHash = `#/${nextRoute}`
      if (window.location.hash && window.location.hash !== canonicalHash) {
        const url = new URL(window.location.href)
        url.hash = `/${nextRoute}`
        window.history.replaceState(window.history.state, '', url)
      }
    }

    window.addEventListener('hashchange', syncRouteFromLocation)
    window.addEventListener('popstate', syncRouteFromLocation)
    syncRouteFromLocation()
    return () => {
      window.removeEventListener('hashchange', syncRouteFromLocation)
      window.removeEventListener('popstate', syncRouteFromLocation)
    }
  }, [openTop])

  // Android native back button (dispatched by MainActivity.java OnBackPressedCallback
  // and Capacitor-compatible 'backbutton' event): close Sheet stack before navigating home.
  useEffect(() => {
    const onNativeBack = (event) => {
      if (stack.length > 0) {
        event.preventDefault()
        pop()
        return
      }
      if (route !== 'home') {
        event.preventDefault()
        window.location.hash = '#/home'
      }
    }
    window.addEventListener('pasihai-back', onNativeBack)
    return () => window.removeEventListener('pasihai-back', onNativeBack)
  }, [stack.length, route, pop])

  // Unread notifications badge count (Header bell — live mode only, never fabricated in mock mode).
  useEffect(() => {
    if (!isSupabaseLive) return undefined
    let active = true
    let unsubscribe = () => {}
    const loadCount = async () => {
      try {
        const { notificationService } = await import('./services/notificationService.js')
        const count = await notificationService.countUnread()
        if (active) setUnreadNotifications(Number.isFinite(count) ? count : 0)
      } catch {
        /* keep previous badge count if offline/unauthenticated */
      }
    }
    import('./services/notificationService.js')
      .then(({ notificationService }) => {
        if (!active) return
        unsubscribe = notificationService.subscribe(() => { loadCount() })
        loadCount()
      })
      .catch(() => {})
    window.addEventListener('online', loadCount)
    window.addEventListener('pasihai-notifications-updated', loadCount)
    return () => {
      active = false
      unsubscribe()
      window.removeEventListener('online', loadCount)
      window.removeEventListener('pasihai-notifications-updated', loadCount)
    }
  }, [])

  // Hifadhi tab ya sasa kama inavyofanya kazi sasa: anza route mpya juu.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [route])

  useEffect(() => {
    // In live mode AuthContext owns the auth-scoped syncEngine start/stop lifecycle.
    if (isSupabaseLive) return undefined
    let active = true
    let engine = null
    import('./utils/syncEngine.js')
      .then((module) => {
        if (!active) return undefined
        engine = module.syncEngine
        return engine.start()
      })
      .catch((error) => console.warn('[PasiHai] Sync engine haikuanza:', error))
    return () => {
      active = false
      engine?.stop()
    }
  }, [])

  const goGuide = (on) => {
    const url = new URL(window.location.href)
    if (on) url.searchParams.set('guide', '1')
    else url.searchParams.delete('guide')
    window.history.replaceState({}, '', url)
    setGuide(on)
  }

  const navigateTo = useCallback((destination) => {
    const nextRoute = NAV_ROUTE_IDS.has(destination) ? destination : 'home'
    setRoute(nextRoute)
    setVisitedRoutes((current) => {
      if (current.has(nextRoute)) return current
      const next = new Set(current)
      next.add(nextRoute)
      return next
    })

    const nextHash = `#/${nextRoute}`
    if (window.location.hash !== nextHash) window.location.hash = nextHash
  }, [])

  /* ── Maudhui ya kila panel ────────────────────────────── */
  const panelDef = useMemo(() => {
    if (!top) return null

    switch (top.type) {
      case 'notifications':
        return {
          title: 'Taarifa',
          subtitle: 'Kila kitu kinachokuhusu, mahali pamoja',
          body: (
            <NotificationsPanel
              onToast={toastIt}
              onOpenProfile={(id) => push({ type: 'profile', payload: id })}
            />
          ),
        }
      case 'profile': {
        const userId = top.payload || 'me'
        return {
          title: userId === 'me' ? 'Akaunti yangu' : 'Wasifu',
          subtitle: userId === 'me' ? 'Muonekano wako' : 'Muonekano wa umma',
          body: (
            <ProfilePanel
              userId={userId}
              onToast={toastIt}
              onInteract={() => refreshFeed()}
              onOpenChat={(convId) => {
                closeAll()
                if (convId) {
                  try { sessionStorage.setItem('pasihai_open_group', convId) } catch {}
                  window.dispatchEvent(new CustomEvent('pasihai-open-group', { detail: { id: convId } }))
                }
                navigateTo('chat')
              }}
              onOpenItem={(item) => push({ type: 'comments', payload: item })}
              onOpenSpace={(space) => {
                closeAll()
                setOpenSpace({ type: space.type, id: space.id })
                navigateTo('spaces')
              }}
            />
          ),
        }
      }
      case 'create':
        return {
          title: 'Unda',
          subtitle: 'Chagua kile unataka kuunda',
          body: (
            <CreatePanel
              onToast={toastIt}
              onCreateSpace={(type) =>
                push(
                  type === 'channel'
                    ? { type: 'create-channel-type' }
                    : { type: 'create-space', payload: { type } },
                )
              }
              onCreatePrivateChannel={() => push({ type: 'create-private-channel' })}
              onCompose={(kind) => push({ type: 'compose', payload: { kind } })}
              onStudio={() => {
                closeAll()
                navigateTo('studio')
              }}
              onStatus={() => push({ type: 'status' })}
              onLive={async () => {
                const item = await startLive('Video')
                if (item) push({ type: 'live', payload: item })
              }}
            />
          ),
        }
      case 'studio':
        return {
          title: 'Post Studio',
          subtitle: 'Aina → template → maudhui → muundo → preview',
          body: (
            <PostStudio
              payload={top.payload}
              onToast={toastIt}
              onClose={closeAll}
              onPosted={refreshFeed}
            />
          ),
        }
      case 'create-channel-type':
        return {
          title: 'Create a Channel',
          subtitle: null,
          body: (
            <SelectChannelType
              onToast={toastIt}
              onClose={closeAll}
              onPrivate={() => {
                closeAll()
                push({ type: 'create-private-channel' })
              }}
              onCreated={(space) => {
                closeAll()
                setOpenSpace({ type: space.type, id: space.id })
                navigateTo('spaces')
              }}
            />
          ),
        }
      case 'create-space':
        return {
          title:
            top.payload?.type === 'community'
              ? 'Create a Community'
              : top.payload?.type === 'channel'
                ? 'Create a Channel'
                : top.payload?.type === 'group'
                  ? 'Create a Group'
                  : 'Create a Space',
          subtitle: null,
          body: (
            <SpaceWizard
              spaceType={top.payload?.type || null}
              onToast={toastIt}
              onClose={closeAll}
              onChannelType={() => {
                closeAll()
                push({ type: 'create-channel-type' })
              }}
              onOpen={(space) => {
                closeAll()
                setOpenSpace({ type: space.type, id: space.id })
                navigateTo('spaces')
              }}
              onExplore={() => {
                closeAll()
                navigateTo('spaces')
              }}
            />
          ),
        }
      case 'create-private-channel':
        return {
          title: 'Create Private Channel',
          subtitle: 'Private community · Page 1 of 8 — Channel Identity',
          body: (
            <PrivateChannelWizard
              onToast={toastIt}
              onClose={closeAll}
              onOpenChannel={(target) => {
                closeAll()
                setOpenSpace({ type: target.type, id: target.id })
                navigateTo('spaces')
              }}
            />
          ),
        }
      case 'more':
        return {
          title: '⋮',
          subtitle: null,
          body: (
            <MorePanel
              viewMode={viewMode}
              onOpenPanel={(p) => push({ type: p })}
              onViewMode={setViewMode}
              onToast={toastIt}
              dataSaver={dataSaver}
              setDataSaver={setDataSaver}
              onRefresh={() => {
                refreshFeed()
                closeAll()
                window.scrollTo({ top: 0, behavior: 'smooth' })
              }}
              isDark={isDark}
              onToggleTheme={toggleTheme}
            />
          ),
        }
      case 'viewmode':
        return {
          title: 'Muonekano',
          subtitle: 'Automatic · Vertical · Horizontal / Full Scroll',
          back: true,
          body: <ViewModePanel value={viewMode} onChange={setViewMode} onToast={toastIt} />,
        }
      case 'feedprefs':
        return {
          title: 'Mapendeleo ya mkondo',
          subtitle: 'Jinsi mkondo unavyopangwa',
          back: true,
          body: <FeedPrefsPanel onToast={toastIt} onChanged={refreshFeed} />,
        }
      case 'contentprefs':
        return {
          title: 'Mapendeleo ya maudhui',
          subtitle: 'Maslahi unayopenda kuona',
          back: true,
          body: <ContentPrefsPanel onToast={toastIt} onChanged={refreshFeed} />,
        }
      case 'saved':
        return {
          title: 'Zilizohifadhiwa',
          subtitle: 'Vitu ulivyoweka kando',
          back: true,
          body: (
            <SavedPanel
              onToast={toastIt}
              onOpenPlace={(p) => push({ type: 'profile', payload: p.id })}
              onOpenItem={(item) => push({ type: 'comments', payload: item })}
              onGoReels={() => {
                closeAll()
                navigateTo('home')
                setHomeTab('reels')
              }}
            />
          ),
        }
      case 'datasaved':
        return {
          title: 'Data Saving',
          subtitle: 'Data ya internet iliyoepushwa — si salio, si cache pekee',
          body: <DataSavedPanel onToast={toastIt} />,
        }
      case 'system':
        return {
          title: 'System',
          subtitle: 'Hali ya kifaa na vitendo vinavyofaa sasa',
          body: (
            <SystemPanel
              onOpen={(id) => push({ type: id })}
              onToast={toastIt}
            />
          ),
        }
      case 'relay':
        return {
          title: 'Relay',
          subtitle: 'Internet Relay = ujumbe mfupi pekee (≤5 MB/siku) · Local Mesh = content ya karibu',
          back: true,
          body: <RelayPanel onToast={toastIt} />,
        }
      case 'nearby':
        return {
          title: 'Nearby',
          subtitle: 'Kile kifaa kinachokiona karibu sasa — Gundua hubaki ugunduzi mkuu',
          back: true,
          body: <NearbyPanel onToast={toastIt} />,
        }
      case 'sync':
        return {
          title: 'Sync',
          subtitle: 'Vitendo vinavyosubiri kupelekwa',
          back: true,
          body: <SyncPanel onToast={toastIt} />,
        }
      case 'saveoffline':
        return {
          title: 'Save Offline',
          subtitle: 'Hifadhi kwa matumizi bila mtandao',
          back: true,
          body: <SaveOfflinePanel onToast={toastIt} />,
        }
      case 'sharenearby':
        return {
          title: 'Share Nearby',
          subtitle: 'Kupeana faili kifaa kwa kifaa — si mtandao wa kijamii',
          back: true,
          body: <ShareNearbyPanel onToast={toastIt} />,
        }
      case 'activity':
        return {
          title: 'System Activity',
          subtitle: 'Shughuli za usafirishaji — si taarifa za kijamii',
          back: true,
          body: <SystemActivityPanel onToast={toastIt} />,
        }
      /* ── Panels za chapisho (Gundua/Hatua ya 2) ──────────── */
      case 'comments':
        return {
          title: `Maoni${top.payload?.stats?.comments ? ` (${top.payload.stats.comments})` : ''}`,
          subtitle: top.payload?.author?.name
            ? `Kuhusu chapisho la ${top.payload.author.name}`
            : 'Maoni ya chapisho hili',
          back: true,
          body: (
            <CommentsPanel
              item={top.payload}
              onToast={toastIt}
              onCommentAdded={refreshFeed}
            />
          ),
        }
      case 'share':
        return {
          title: 'Shiriki',
          subtitle: 'Kiungo pekee — hakuna faili inayopita Internet Relay',
          back: true,
          body: (
            <SharePanel
              item={top.payload}
              onToast={toastIt}
              onOpenChat={() => {
                closeAll()
                navigateTo('chat')
              }}
            />
          ),
        }
      case 'postmenu':
        return {
          title: 'Vitendo vya chapisho',
          subtitle: 'Ficha · hifadhi · ripoti — ni vya chapisho hiki pekee',
          back: true,
          body: (
            <PostMenuPanel
              item={top.payload}
              onToast={toastIt}
              onChanged={refreshFeed}
              onOpenProfile={(id) => push({ type: 'profile', payload: id })}
            />
          ),
        }
      case 'live':
        return {
          title: top.payload?.live?.title || 'Kikao cha moja kwa moja',
          subtitle: 'Kikao (Live) — si Live Activity',
          back: true,
          body: (
            <LivePanel
              item={top.payload}
              onToast={toastIt}
              onChanged={refreshFeed}
              onOpenProfile={(id) => push({ type: 'profile', payload: id })}
            />
          ),
        }
      case 'status':
        return {
          /* Kichwa kinaonyeshwa na composer yenyewe (kichwa kimoja, si mawili) */
          title: null,
          subtitle: null,
          back: true,
          body: (
            <StatusComposerPanel onToast={toastIt} onClose={closeAll} onCreated={refreshFeed} />
          ),
        }
      case 'statusall':
        return {
          title: 'Status zote',
          subtitle: 'Zinaisha saa 24 baada ya kuchapishwa',
          back: true,
          body: (
            <StatusAllPanel
              onOpenStatus={(group) => push({ type: 'statusviewer', payload: group })}
              onOpenMine={() => push({ type: 'status' })}
            />
          ),
        }
      case 'statusviewer':
        return {
          title: null,
          subtitle: null,
          back: true,
          body: (
            <StatusViewerPanel
              group={top.payload}
              onToast={toastIt}
              onChanged={refreshFeed}
              onClose={pop}
              onAdd={() => push({ type: 'status' })}
            />
          ),
        }
      case 'compose':
        return {
          title: 'Chapisho jipya',
          subtitle: 'Post moja — uwasilishaji ni metadata',
          body: (
            <ComposerPanel
              kind={top.payload?.kind || 'text'}
              spaceId={top.payload?.spaceId || null}
              scheduleIntent={!!top.payload?.scheduleIntent}
              onToast={toastIt}
              onClose={closeAll}
              onPosted={(p) => {
                refreshFeed()
                top.payload?.onPosted?.(p)
              }}
            />
          ),
        }
      case 'dispute':
        return {
          title: 'Mgogoro',
          subtitle: top.payload?.spaceName || '',
          back: true,
          body: (
            <DisputePanel
              spaceId={top.payload?.spaceId}
              spaceName={top.payload?.spaceName}
              onToast={toastIt}
              onClose={closeAll}
            />
          ),
        }
      case 'group-info':
        /* GroupInfoBody ILIYOSHA (Chat) — hakuna group engine mpya */
        return {
          title: 'Taarifa za kikundi',
          back: true,
          body: (
            <GroupInfoBody
              conv={{ id: top.payload?.groupId, title: top.payload?.name, kind: 'group' }}
              convId={top.payload?.groupId}
              onOpen={(id) => {
                const targetId = id || top.payload?.groupId
                closeAll()
                if (targetId) {
                  try { sessionStorage.setItem('pasihai_open_group', targetId) } catch {}
                  navigateTo('chat')
                  window.dispatchEvent(new CustomEvent('pasihai-open-group', { detail: { id: targetId } }))
                }
              }}
              onToast={toastIt}
              onRefresh={refreshFeed}
              onLeft={() => {
                closeAll()
                refreshFeed()
              }}
            />
          ),
        }
      case 'create-group': {
        /* GroupWizard ILIYOSHA (chanzo kimoja) + parentContext wa
           Jumuiya — hakuna Group engine mpya, standalone haibadiliki. */
        return {
          title: 'Kikundi Kipya',
          back: true,
          body: (
            <GroupWizard
              initialParent={top.payload?.parent || null}
              onCreate={async (payload) => {
                /* files ndani ya payload (si opts) — dp/cover hupakiwa */
                const { chatService } = await import('./services/chatService.js')
                const created = await chatService.createGroup(payload || {})
                toastIt(`Kikundi “${created?.title || payload?.name}” kimeundwa`)
                return created
              }}
              onOpenGroup={(c) => {
                /* Open Group Home = ikurudiwa Chat na kufungua kikundi kilichoundwa */
                closeAll()
                if (c?.id) {
                  try {
                    sessionStorage.setItem('pasihai_open_group', c.id)
                  } catch {}
                  navigateTo('chat')
                  window.dispatchEvent(new CustomEvent('pasihai-open-group', { detail: { id: c.id } }))
                }
              }}
              onClose={closeAll}
              onToast={toastIt}
            />
          ),
        }
      }
      default:
        return null
    }
  }, [
    top,
    viewMode,
    dataSaver,
    isDark,
    toggleTheme,
    setViewMode,
    setDataSaver,
    push,
    pop,
    toastIt,
    closeAll,
    openTop,
    refreshFeed,
    startLive,
    openStatusAll,
    navigateTo,
  ])

  /* ── Style guide (?guide=1) ───────────────────────────── */
  // Chat ina header yake fupi (mazungumzo ni skrini nzima) — hook haitumiki hapo
  useChromeHide(route !== 'chat' && !guide, `${route}:${homeTab}`)

  if (guide) {
    return (
      <ChunkLoadBoundary resetKey="guide">
        <Suspense fallback={<LazyLoadingState label="Inapakia mwongozo…" />}>
          <StyleGuide onHome={() => goGuide(false)} />
        </Suspense>
      </ChunkLoadBoundary>
    )
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === route) ?? (route === 'studio' ? { label: 'Creator Studio' } : null)

  return (
    <div className="psh-app">
      {/* Offline banner — inaonyesha wakati app ipo offline */}
      {!isOnline && (
        <div
          role="alert"
          aria-live="assertive"
          style={{
            background: '#FEF3C7',
            color: '#92400E',
            padding: '8px 16px',
            fontSize: '13px',
            fontWeight: 500,
            textAlign: 'center',
            borderBottom: '1px solid #F59E0B',
            position: 'sticky',
            top: 0,
            zIndex: 1000,
          }}
        >
          ⚠️ Haupo mtandaoni — vitendo vipya vitasubiri hadi upate mtandao
        </div>
      )}

      {route === 'home' || route === 'spaces' ? (
        <Header
          notificationCount={unreadNotifications}
          onNotifications={() => openTop({ type: 'notifications' })}
          onAccount={() => openTop({ type: 'profile', payload: 'me' })}
          onSystem={() => openTop({ type: 'system' })}
          onMore={() => openTop({ type: 'more' })}
        />
      ) : null}

      <main className={`psh-main ${route === 'chat' ? 'psh-main--wide' : ''} ${route !== 'home' && route !== 'spaces' ? 'psh-main--nohead' : ''}`} id="main">
        <ChunkLoadBoundary resetKey={route}>
          <Suspense fallback={<LazyLoadingState label="Inapakia ukurasa…" />}>
        {visitedRoutes.has('home') ? (
          <div className="psh-route" data-route="home" hidden={route !== 'home'}>
            <Home
              homeTab={homeTab}
              setHomeTab={setHomeTab}
              filter={filter}
              setFilter={setFilter}
              viewMode={viewMode}
              onCreate={async (what, payload) => {
                // Post ni moja: prompt → composer (uwasilishaji ni metadata).
                if (what === 'menu') return openTop({ type: 'create' })
                if (what === 'studio') return openTop({ type: 'studio', payload: payload || {} })
                if (what === 'live') {
                  const item = await startLive('Video')
                  if (item) return openTop({ type: 'live', payload: item })
                  return
                }
                return openTop({ type: 'compose', payload: { kind: what } })
              }}
              onOpenStatus={(item) =>
                item === 'me'
                  ? openTop({ type: 'status' })
                  : openTop({ type: 'statusviewer', payload: item })
              }
              onOpenAllStatus={openStatusAll}
              onOpenProfile={(id) => openTop({ type: 'profile', payload: id })}
              onToast={toastIt}
              onOpenPanel={push}
              onRefreshFeed={refreshFeed}
              onOpenChat={() => navigateTo('chat')}
              feedVersion={feedVersion}
              onOpenViewMode={() => openTop({ type: 'viewmode' })}
              onOpenMore={() => openTop({ type: 'more' })}
              onSearch={(query) => {
                setGunduaSearchRequest((current) => ({ id: current.id + 1, query }))
                navigateTo('gundua')
              }}
            />
          </div>
        ) : null}

        {visitedRoutes.has('chat') ? (
          <div className="psh-route" data-route="chat" hidden={route !== 'chat'}>
            <Chat onToast={toastIt} onOpenContacts={() => navigateTo('contacts')} />
          </div>
        ) : null}

        {visitedRoutes.has('contacts') ? (
          <div className="psh-route" data-route="contacts" hidden={route !== 'contacts'}>
            <Contacts onToast={toastIt} onOpenChat={() => navigateTo('chat')} />
          </div>
        ) : null}

        {visitedRoutes.has('gundua') ? (
          <div className="psh-route" data-route="gundua" hidden={route !== 'gundua'}>
            <Gundua
              searchRequest={gunduaSearchRequest}
              onToast={toastIt}
              onOpenChat={() => navigateTo('chat')}
              onOpenContacts={() => navigateTo('contacts')}
              onOpenFeed={() => navigateTo('home')}
              onOpenSpace={(target) => {
                setOpenSpace({ type: target.type, id: target.id })
                navigateTo('spaces')
              }}
            />
          </div>
        ) : null}

        {visitedRoutes.has('spaces') ? (
          <div className="psh-route" data-route="spaces" hidden={route !== 'spaces'}>
            <Spaces
              onToast={toastIt}
              onOpenPanel={push}
              onOpenProfile={(id) => openTop({ type: 'profile', payload: id })}
              onOpenChat={() => navigateTo('chat')}
              onRefreshFeed={refreshFeed}
              feedVersion={feedVersion}
              initialSpace={openSpace}
              onClearInitial={() => setOpenSpace(null)}
            />
          </div>
        ) : null}

        {visitedRoutes.has('studio') ? (
          <div className="psh-route" data-route="studio" hidden={route !== 'studio'}>
            <CreatorStudio
              feedVersion={feedVersion}
              online={isOnline}
              onOpenPostStudio={(payload) => openTop({ type: 'studio', payload: payload || {} })}
              onOpenStatus={() => openTop({ type: 'status' })}
              onOpenLive={async () => {
                try {
                  const item = await startLive('Video')
                  if (item) openTop({ type: 'live', payload: item })
                } catch (err) {
                  toastIt(err?.message || 'Live haijaanza. Jaribu tena.')
                }
              }}
              onOpenPanel={push}
              onOpenProfile={(id) => openTop({ type: 'profile', payload: id })}
              onOpenNotifications={() => openTop({ type: 'notifications' })}
            />
          </div>
        ) : null}

        {visitedRoutes.has('business') ? (
          <div className="psh-route" data-route="business" hidden={route !== 'business'}>
            <Business
              onToast={toastIt}
              onOpenSpaces={() => navigateTo('spaces')}
              onCreateChannel={() => openTop({ type: 'create-channel-type' })}
            />
          </div>
        ) : null}
          </Suspense>
        </ChunkLoadBoundary>
      </main>

      <BottomNav active={route} onChange={navigateTo} />

      <Sheet
        open={!!panelDef}
        onClose={closeAll}
        onBack={stack.length > 1 ? pop : undefined}
        title={panelDef?.title}
        subtitle={panelDef?.subtitle}
        size={top?.type === 'statusviewer' || top?.type === 'statuspreview' ? 'full' : 'md'}
      >
        <ChunkLoadBoundary resetKey={`${top?.type || 'none'}:${stack.length}`}>
          <Suspense fallback={<LazyLoadingState label="Inapakia paneli…" />}>
            {panelDef?.body}
          </Suspense>
        </ChunkLoadBoundary>
      </Sheet>

      {toast ? (
        <div className="psh-toast" role="status" aria-live="polite">
          {toast}
        </div>
      ) : null}

      <span className="u-sr" aria-live="polite">
        Ukurasa wa sasa: {activeNav?.label}
      </span>
    </div>
  )
}

export default App