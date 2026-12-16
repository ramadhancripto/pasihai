// ══════════════════════════════════════════════════════════════
// PASIHAI — HOME
// Hierarchy (Phase 2A):
//   Header → Status/Stories → Tabs → Create → Mstari wa hali → MKONDO (feed)
//
// Feed inatoka kwa feedService (si mock.js moja kwa moja) — seam ya Phase 1
// inaendelea kufuatwa.
// ══════════════════════════════════════════════════════════════

import { useEffect, useState } from 'react'
import { getCurrentSession } from '../lib/supabaseClient.js'
import { outboxManager, STATUS } from '../utils/outboxManager.js'
import StatusRow from '../components/home/StatusRow.jsx'
import HomeTabs from '../components/home/HomeTabs.jsx'
import CreateArea from '../components/home/CreateArea.jsx'
import FeedList from '../components/feed/FeedList.jsx'
import { Chip } from '../components/ui.jsx'
import { homeService } from '../services/homeService.js'
import { settingsService } from '../services/settingsService.js'
import { spacesService } from '../services/spacesService.js'
import useAsyncData from '../hooks/useAsyncData.js'
import { IconSearchSmall } from '../components/icons.jsx'

/* Jumuiya Zangu (My Communities) — row nyepesi kwenye Home. */
function MyCommunitiesRow() {
  const mine = useAsyncData(async () => {
    const list = await spacesService.listSpaces()
    /* listSpaces hurudisha { places, mine, ... } (si orodha moja) */
    const arr = Array.isArray(list) ? list : list?.mine || []
    return arr.filter((s) => s.type === 'community' && (s.membership?.mine || s.owned || s.joined))
  }, [])
  if (!mine?.length) return null
  return (
    <section className="psh-homemy" aria-label="Jumuiya zangu">
      <div className="psh-homemy__head">
        <h2 className="psh-homemy__title">Jumuiya Zangu</h2>
        <a className="psh-homemy__all" href="#/spaces">Zote →</a>
      </div>
      <div className="psh-homemy__row">
        {mine.slice(0, 6).map((s) => (
          <a key={s.id} className="psh-homemy__chip" href={`#/spaces/${s.id}`}>
            <span className="psh-homemy__dot" data-tone={s.tone || 'green'} aria-hidden="true" />
            <span className="psh-homemy__name">{s.name}</span>
            <span className="psh-homemy__rel">{s.relationship || (s.membership?.role || 'Mwanachama')}</span>
          </a>
        ))}
      </div>
    </section>
  )
}

function PendingPosts({ version, onSynced }) {
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    const update = (event) => {
      setRevision((n) => n + 1)
      if (event.type === 'online' || event.detail?.status === STATUS.SENT_TO_SERVER) onSynced?.()
    }
    window.addEventListener('online', update)
    window.addEventListener('pasihai-outbox-updated', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('pasihai-outbox-updated', update)
    }
  }, [onSynced])
  const queued = useAsyncData(async () => {
    const ownerId = (await getCurrentSession())?.user?.id
    if (!ownerId) return []
    const actions = await outboxManager.getQueue({ ownerId, type: 'addPost' })
    return actions.filter((a) => [STATUS.PENDING, STATUS.SENDING, STATUS.FAILED].includes(a.status))
  }, [version, revision])
  if (!queued?.length) return null
  return (
    <section className="psh-homemy" aria-label="Machapisho kwenye foleni">
      <h2 className="psh-homemy__title">Machapisho kwenye foleni</h2>
      <ul>
        {queued.map((a) => (
          <li key={a.id}>
            <strong>{a.status === STATUS.FAILED ? 'Haijasawazishwa' : 'Inasubiri kusawazishwa'}</strong>
            <p>{a.payload.draft.text}</p>
            {a.status === STATUS.FAILED && a.lastError && <small>{a.lastError}</small>}
            {a.status === STATUS.FAILED && (
              <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                <button
                  type="button"
                  className="psh-btn psh-btn--sm"
                  onClick={async () => {
                    try {
                      await outboxManager.retryAction(a.id)
                      const { syncEngine } = await import('../utils/syncEngine.js')
                      await syncEngine.processQueue()
                      setRevision((n) => n + 1)
                    } catch {
                      setRevision((n) => n + 1)
                    }
                  }}
                >
                  Jaribu tena
                </button>
                <button
                  type="button"
                  className="psh-btn psh-btn--sm"
                  onClick={async () => {
                    await outboxManager.remove?.(a.id).catch(() => outboxManager.markCancelled?.(a.id))
                    setRevision((n) => n + 1)
                  }}
                >
                  Ondoa
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

export default function Home({
  homeTab,
  setHomeTab,
  filter,
  setFilter,
  viewMode,
  onCreate,
  onOpenStatus,
  onOpenAllStatus,
  onOpenProfile,
  onToast,
  onOpenPanel,
  onRefreshFeed,
  onOpenChat,
  feedVersion = 0,
  onOpenViewMode,
  onOpenMore,
  onSearch,
}) {
  const [searchValue, setSearchValue] = useState('')
  // Data za skrini (tabs/filters/view modes) zinatoka kwa services.
  const nav = useAsyncData(() => homeService.getNavigation(), [])
  const modes = useAsyncData(() => settingsService.getViewModes(), [])

  const activeTab = nav?.tabs.find((t) => t.id === homeTab) || nav?.tabs[0]
  const activeFilter = nav?.filters.find((t) => t.id === filter) || nav?.filters[0]
  const activeMode = modes?.find((m) => m.id === viewMode) || modes?.[0]
  const submitSearch = (event) => {
    event.preventDefault()
    const query = searchValue.trim()
    if (query) onSearch?.(query)
  }
  return (
    <div className="psh-col psh-col--home">
      <StatusRow
        onOpenStatus={onOpenStatus}
        onOpenAll={onOpenAllStatus}
        version={feedVersion}
      />

      <form className="psh-homesearch" role="search" onSubmit={submitSearch}>
        <IconSearchSmall size={16} aria-hidden="true" />
        <input
          type="search"
          className="psh-homesearch__input"
          placeholder="Tafuta watu, machapisho au jumuiya…"
          aria-label="Tafuta PasiHai"
          value={searchValue}
          onChange={(event) => setSearchValue(event.target.value)}
        />
        <button
          type="submit"
          className="psh-btn psh-btn--sm psh-btn--primary"
          disabled={!onSearch || !searchValue.trim()}
        >
          Tafuta
        </button>
      </form>

      <HomeTabs
        active={homeTab}
        onChange={setHomeTab}
        filter={filter}
        onFilter={setFilter}
        onOpenViewMode={onOpenViewMode}
        modeLabel={activeMode?.label}
      />

      <CreateArea
        onCreate={onCreate}
        prompt={activeTab?.prompt}
        onPosted={() => onRefreshFeed?.()}
        onToast={onToast}
      />

      {/* §12: Jumuiya Zangu HAPA (Home) — ugunduzi wa umma uko
          Spaces/Gundua PEKEE. Uanachama ≠ kufuatilia (G11). */}
      <PendingPosts version={feedVersion} onSynced={onRefreshFeed} />
      <MyCommunitiesRow />

      <FeedList
        tab={homeTab}
        filter={filter}
        filterLabel={activeFilter?.label}
        onOpenProfile={onOpenProfile}
        onToast={onToast}
        onOpenPanel={onOpenPanel}
        onRefreshFeed={onRefreshFeed}
        onOpenChat={onOpenChat}
        feedVersion={feedVersion}
        feedMode={viewMode || 'large-post-feed'}
      />
    </div>
  )
}
