const DEFAULT_SHOW = Object.freeze({
  'reels-in-feed': true,
  'channels-in-feed': true,
  'business-in-feed': true,
  'live-in-feed': true,
})

function age(item) {
  return Number.isFinite(item?.ageMinutes) ? item.ageMinutes : Number.MAX_SAFE_INTEGER
}

function idOrder(a, b) {
  return String(a?.id || '').localeCompare(String(b?.id || ''))
}

function interestScore(item, interests) {
  if (!interests.length) return 0
  const labels = new Set((item?.filters || []).map((value) => String(value).toLowerCase()))
  for (const value of [item?.category, item?.entity?.category, item?.entity?.type]) {
    if (value) labels.add(String(value).toLowerCase())
  }
  return interests.reduce((score, value) => score + (labels.has(String(value).toLowerCase()) ? 1 : 0), 0)
}

/** Apply saved presentation preferences without changing authorization/visibility. */
export function applyFeedPreferences(items, prefs = {}, tab = 'mchanganyiko', fallbackOrder = (rows) => rows) {
  const show = { ...DEFAULT_SHOW, ...(prefs?.feedShow || {}) }
  const interests = Array.isArray(prefs?.contentInterests) ? prefs.contentInterests : []
  const visible = (items || []).filter((item) => {
    if (show['reels-in-feed'] === false && (item.source === 'reel' || item.kind === 'reel')) return false
    if (show['channels-in-feed'] === false && item.entity?.type === 'channel') return false
    if (show['business-in-feed'] === false && item.entity?.type === 'business') return false
    if (show['live-in-feed'] === false && (item.source === 'liveSession' || item.kind === 'liveActivity')) return false
    return true
  })

  if (tab === 'live') return fallbackOrder(visible)
  const sort = prefs?.feedSort || 'relevant'
  if (sort === 'latest') return [...visible].sort((a, b) => age(a) - age(b) || idOrder(a, b))
  if (sort === 'friends-first') {
    return [...visible].sort((a, b) => {
      const friendA = a.entity?.relationship === 'friend' ? 1 : 0
      const friendB = b.entity?.relationship === 'friend' ? 1 : 0
      return friendB - friendA || age(a) - age(b) || idOrder(a, b)
    })
  }
  if (interests.length) {
    const baselineRank = new Map(fallbackOrder(visible).map((item, index) => [item.id, index]))
    return [...visible].sort((a, b) =>
      interestScore(b, interests) - interestScore(a, interests)
      || (baselineRank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (baselineRank.get(b.id) ?? Number.MAX_SAFE_INTEGER),
    )
  }
  return fallbackOrder(visible)
}
