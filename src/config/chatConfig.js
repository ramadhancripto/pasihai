// ══════════════════════════════════════════════════════════════
// PASIHAI — Static Chat UI configuration (shared by live & mock)
//
// Extracted from mock.js so live repositories never import mock data.
// Contains only static UI filter labels and settings metadata (no users,
// no conversations, no messages, no fabricated counts).
// ══════════════════════════════════════════════════════════════

export const chatFilters = [
  { id: 'zote', label: 'Zote' },
  { id: 'direct', label: 'Direct' },
  { id: 'vikundi', label: 'Vikundi' },
  { id: 'haijasomwa', label: 'Haijasomwa' },
]

export const chatSettings = {
  /* Mwonekano: karatasi ni chaguo. Default = imezimwa (kawaida). */
  appearance: [{ id: 'paperView', label: 'Mwonekano wa karatasi', on: false }],
  privacy: ['Nani anaweza kutuma ombi la mazungumzo', 'Nani anaona namba yangu', 'Uthibitishaji wa marafiki wa pamoja'],
  notifications: [
    { id: 'n1', label: 'Sauti ya ujumbe', on: true },
    { id: 'n2', label: 'Kimya wakati wa usiku', on: false },
    { id: 'n3', label: 'Onyesho la kikundi', on: true },
  ],
  storage: [
    { id: 's1', label: 'Kupakua media kiotomatiki', on: false },
    { id: 's2', label: 'Hifadhi kwa matumizi bila mtandao', on: true },
  ],
  legacy: [
    { id: 'l1', label: 'Imehifadhiwa (Kifaa & Wingu)', hint: '', icon: 'cloud' },
    { id: 'l2', label: 'Sogeza kwa machaguo', hint: 'Arrange with swipe', icon: 'shuffle' },
  ],
  e2e: 'Ujumbe wako unalindwa na mifumo ya PASIHAI — mwanzo hadi mwisho.',
  localFirst:
    'Mawasiliano yanahifadhiwa kwenye kumbukumbu ya simu yako kwanza kabla ya kutumwa. Hakuna data inayopotea hata ukikishiwa na mtandao ghafla.',
}
