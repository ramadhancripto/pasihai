// ══════════════════════════════════════════════════════════════
// PASIHAI — APPLICATION SERVICE: NOTIFICATIONS (Taarifa)
//
//   list({ scope }) → Notification[] (na `user`)   scope: 'zote' | 'mpya'
//   countUnread()   → number
//
// Kazi ya application layer: kuchuja (filter) na kuunganisha (join)
// na identity — component haijui map ya users.
// ══════════════════════════════════════════════════════════════

import { activityRepository, identityRepository } from '../data/repositories/index.js'

export const notificationService = {
  async list({ scope = 'zote' } = {}) {
    const items = await activityRepository.listNotifications(scope)

    return Promise.all(
      items.map(async (n) => ({
        ...n,
        user: n.actor !== undefined ? n.actor : n.userId ? await identityRepository.getUser(n.userId) : null,
      })),
    )
  },

  async countUnread() {
    return activityRepository.countUnread()
  },
  /** cb() inaitwa notification mpya inapoingia (live). Mock: hakuna chanzo → no-op. */
  subscribe(cb) {
    if (typeof activityRepository.subscribeNotifications !== 'function') return () => {}
    const off = activityRepository.subscribeNotifications(cb)
    return typeof off === 'function' ? off : () => {}
  },

  async markRead(id) {
    return activityRepository.markRead(id)
  },

  async markAllRead() {
    return activityRepository.markAllRead()
  },
}
