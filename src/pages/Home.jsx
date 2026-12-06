// ══════════════════════════════════════════════════════════════
// PASIHAI — HOME
// Hierarchy (Phase 2A):
//   Header → Status/Stories → Tabs → Create → Mstari wa hali → MKONDO (feed)
//
// Feed inatoka kwa feedService (si mock.js moja kwa moja) — seam ya Phase 1
// inaendelea kufuatwa.
// ══════════════════════════════════════════════════════════════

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
}) {
  // Data za skrini (tabs/filters/view modes) zinatoka kwa services.
  const nav = useAsyncData(() => homeService.getNavigation(), [])
  const modes = useAsyncData(() => settingsService.getViewModes(), [])

  const activeTab = nav?.tabs.find((t) => t.id === homeTab) || nav?.tabs[0]
  const activeFilter = nav?.filters.find((f) => f.id === filter) || nav?.filters[0]
  const activeMode = modes?.find((m) => m.id === viewMode) || modes?.[0]
  return (
    <div className="psh-col psh-col--home">
      <StatusRow
        onOpenStatus={onOpenStatus}
        onOpenAll={onOpenAllStatus}
        version={feedVersion}
      />

      <div className="psh-homesearch">
        <IconSearchSmall size={16} />
        <input
          type="search"
          className="psh-homesearch__input"
          placeholder="Tafuta…"
          aria-label="Tafuta"
        />
      </div>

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
