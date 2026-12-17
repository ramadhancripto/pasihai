// ══════════════════════════════════════════════════════════════
// PASIHAI — SUPABASE ACTIVITY REPOSITORY
//
// Implementation ya activityRepository inayotumia Supabase.
// Inalingana na contract ya mockActivityRepository.
//
// SUPABASE TABLES:
//   notifications: id, user_id, type, actor_id, post_id, title, body, read_at
//
// MAPPING:
//   notifications.type → notification.type
//   notifications.actor_id → actor entity
//   notifications.post_id → linked post
// ══════════════════════════════════════════════════════════════

import { supabase, isSupabaseLive, requireCurrentSession } from '../../lib/supabaseClient.js'
import { parseSupabaseError } from '../../utils/errors.js'
import { getLiveUpdates } from '../../lib/liveUpdates.js'

/* ── Error handling helper ────────────────────────────────── */
function handleError(error, context) {
  console.error(`[SupabaseActivityRepository] ${context}:`, error)
  return null
}

/* ── Supabase notification row → notification object ──────── */
function mapNotification(row) {
  if (!row) return null

  const actor = row.actor_profile ? {
    id: row.actor_profile.user_id,
    name: row.actor_profile.display_name || row.actor_profile.username,
    handle: `@${row.actor_profile.username}`,
    avatarTone: row.actor_profile.avatar_tone || 'green',
    avatarUrl: row.actor_profile.avatar_url || null,
    type: row.actor_profile.entity_type || 'person',
  } : null

  return {
    id: row.id,
    type: row.type,
    actor,
    postId: row.post_id,
    title: row.title,
    text: [row.title, row.body].filter(Boolean).join(' · '),
    time: row.created_at ? new Date(row.created_at).toLocaleString('sw-TZ') : '',
    body: row.body || '',
    read: row.read_at !== null,
    // Contract ya notificationService (sawa na mock): `unread` na `userId`.
    // Bila haya, kichujio "mpya", hesabu ya unread na kufungua profile ya
    // mtendaji havikufanya kazi kwenye live mode.
    unread: row.read_at === null,
    userId: row.actor_id ?? row.actor_profile?.user_id ?? null,
    createdAt: row.created_at,
    ageMinutes: Math.max(0, Math.floor((Date.now() - new Date(row.created_at).getTime()) / 60000)),
  }
}

/* ── Supabase Activity Repository ────────────────────────── */
export const supabaseActivityRepository = {
  /* Notification mpya (Realtime, au polling kama Realtime haipo). */
  subscribeNotifications(cb) {
    let off = null
    let cancelled = false
    getLiveUpdates().then((lu) => { if (!cancelled) off = lu.subscribeNotifications(cb) }).catch(() => {})
    return () => { cancelled = true; if (off) off() }
  },
  /* ── READ: List notifications ───────────────────────────── */
  async listNotifications(scope = 'zote') {
    if (!isSupabaseLive || !supabase) return []
    const { user } = await requireCurrentSession('listNotifications')
    let query = supabase.from('notifications').select(`
      *, actor_profile:profiles!actor_id(user_id, username, display_name, avatar_tone, avatar_url, entity_type)
    `).eq('user_id', user.id).order('created_at', { ascending: false }).limit(50)
    if (scope === 'mpya' || scope === 'unread') query = query.is('read_at', null)
    const { data, error } = await query
    if (error) throw parseSupabaseError(error, 'listNotifications')
    return (data || []).map(mapNotification).filter(Boolean)
  },

  /* Count all unread rows, not just those on the latest page. */
  async getUnreadCount() {
    if (!isSupabaseLive || !supabase) return 0
    const { user } = await requireCurrentSession('getUnreadCount')
    const { count, error } = await supabase.from('notifications').select('id', { count: 'exact', head: true })
      .eq('user_id', user.id).is('read_at', null)
    if (error) throw parseSupabaseError(error, 'getUnreadCount')
    return count ?? 0
  },

  /* ── WRITE: Mark as read ────────────────────────────────── */
  async markAsRead(notificationId) {
    if (!notificationId || !isSupabaseLive || !supabase) return false

    try {
      const { user } = await requireCurrentSession('markAsRead')
      const { data, error } = await supabase
        .from('notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('id', notificationId)
        .eq('user_id', user.id)
        .select('id')
        .maybeSingle()

      if (error) throw parseSupabaseError(error, 'markAsRead')
      if (!data) throw new Error('Taarifa haikupatikana au haikuwekwa kama imesomwa.')
      return true
    } catch (err) {
      throw parseSupabaseError(err, 'markAsRead')
    }
  },

  /* ── WRITE: Mark all as read ────────────────────────────── */
  async markAllAsRead() {
    if (!isSupabaseLive || !supabase) return false

    try {
      const { user } = await requireCurrentSession('markAllAsRead')
      const { error } = await supabase
        .from('notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('user_id', user.id)
        .is('read_at', null)

      if (error) throw parseSupabaseError(error, 'markAllAsRead')
      return true
    } catch (err) {
      throw parseSupabaseError(err, 'markAllAsRead')
    }
  },

  /* ── WRITE: Delete notification ─────────────────────────── */
  async deleteNotification(notificationId) {
    if (!notificationId || !isSupabaseLive || !supabase) return false

    try {
      const { user } = await requireCurrentSession('deleteNotification')
      const { data, error } = await supabase
        .from('notifications')
        .delete()
        .eq('id', notificationId)
        .eq('user_id', user.id)
        .select('id')
        .maybeSingle()

      if (error) throw parseSupabaseError(error, 'deleteNotification')
      if (!data) throw new Error('Taarifa haikupatikana kwa ajili ya kufuta.')
      return true
    } catch (err) {
      throw parseSupabaseError(err, 'deleteNotification')
    }
  },

  /* ── WRITE: Create notification (system/internal use) ──── */
  async createNotification(userId, type, actorId, postId, title, body) {
    if (!userId || !type || !isSupabaseLive || !supabase) return null
    // Usalama: table ya notifications haiandikiki moja kwa moja tena (migration 057).
    // notify_user() inaamua mtendaji kutoka session, inahitaji tukio halisi
    // (k.m. ombi la urafiki lipo), na inaunda kichwa yenyewe. `actorId`/`title`
    // vinabaki kwa ulinganifu wa signature lakini HAVITUMWI.
    try {
      const { data, error } = await supabase.rpc('notify_user', {
        p_target_user: userId,
        p_type: type,
        p_title: title || type,
        p_body: body || null,
        p_post_id: postId || null,
      })
      if (error) throw error
      return { id: data }
    } catch (err) {
      throw parseSupabaseError(err, 'createNotification')
    }
  },


  /* ── Majina ya contract ya mock (notificationService huyaita) ──
     Repository Proxy ilikuwa ikiyageuza kuwa LIVE_NOT_IMPLEMENTED kwa sababu
     live ilitumia markAsRead/markAllAsRead/getUnreadCount pekee. Kosa
     linarushwa (si `false` kimya) ili UI ionyeshe kushindwa kwa kweli. */
  async markRead(notificationId) {
    const ok = await this.markAsRead(notificationId)
    if (!ok) throw new Error('Taarifa haikuwekwa kama imesomwa. Jaribu tena.')
    return true
  },

  async markAllRead() {
    const ok = await this.markAllAsRead()
    if (!ok) throw new Error('Taarifa hazikuwekwa kama zimesomwa. Jaribu tena.')
    return true
  },

  async countUnread() {
    return this.getUnreadCount()
  },
}
