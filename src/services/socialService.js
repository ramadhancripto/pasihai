// ══════════════════════════════════════════════════════════════
// PASIHAI — SOCIAL SERVICE
//
// Huduma za uhusiano: omba urafiki, fuata, unganika.
// Inatumia Supabase tables: follows, friendships, notifications.
//
// Kila social action inatengeneza notification kwa target user.
// ══════════════════════════════════════════════════════════════

import { supabase, isSupabaseLive } from '../lib/supabaseClient.js'

async function requireUser(context) {
  if (!isSupabaseLive || !supabase) throw new Error('Supabase haijaunganishwa')
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) throw new Error(`Hitilafu ya uthibitisho: ${context}`)
  return user
}

/**
 * Tengeneza notification kwa target user.
 *
 * SECURITY (audit P1-C1): the `notifications` table is no longer directly
 * writable by API roles. All writes go through the `notify_user()` RPC, which
 *   - derives actor_id from auth.uid() (a caller can no longer forge an actor),
 *   - refuses self-notification,
 *   - refuses targets that blocked the caller (and vice versa),
 *   - whitelists the notification type and rate-limits to 40/hour per actor.
 *
 * The `actorId` argument is kept for call-site compatibility but is NOT sent:
 * the server decides who the actor is.
 */
async function createNotification(targetUserId, type, actorId, postId, title, body) {
  if (!targetUserId || !type || !title) return
  try {
    const { error } = await supabase.rpc('notify_user', {
      p_target_user: targetUserId,
      p_type: type,
      p_title: title,
      p_body: body || null,
      p_post_id: postId || null,
    })
    if (error) throw error
  } catch (err) {
    // Notification failure haiwezi kuzuia social action
    console.warn('[socialService] Notification imeshindikana:', err.message)
  }
}

/**
 * Pata jina la mtumiaji (kwa notification text).
 */
async function getActorName(userId) {
  try {
    const { data } = await supabase
      .from('profiles')
      .select('display_name, username')
      .eq('user_id', userId)
      .single()
    return data?.display_name || data?.username || 'Mtumiaji'
  } catch {
    return 'Mtumiaji'
  }
}

/**
 * Tuma ombi la urafiki kwa mtu mwingine.
 * Imeandikwa kwenye jedwali la friendships.
 * Notification inatengenezwa kwa mpokeaji.
 */
export async function sendFriendRequest(targetUserId) {
  const user = await requireUser('Omba urafiki')
  // Angalia kama tayari kuna ombi au urafiki
  const { data: existing } = await supabase
    .from('friendships')
    .select('id, status')
    .or(`and(requester_id.eq.${user.id},addressee_id.eq.${targetUserId}),and(requester_id.eq.${targetUserId},addressee_id.eq.${user.id})`)
    .maybeSingle()

  if (existing) {
    if (existing.status === 'accepted') throw new Error('Tayari ni marafiki')
    if (existing.status === 'pending') throw new Error('Ombi tayari limetumwa')
  }

  const { error } = await supabase
    .from('friendships')
    .insert({ requester_id: user.id, addressee_id: targetUserId, status: 'pending' })
  if (error) throw new Error(`Ombi halikufanikiwa: ${error.message}`)

  // Tengeneza notification kwa mpokeaji
  const actorName = await getActorName(user.id)
  await createNotification(
    targetUserId,
    'friend_request',
    user.id,
    null,
    `${actorName} ametuma ombi la urafiki`,
    `${actorName} anataka kuwa rafiki yako`
  )

  return { sent: true }
}

/**
 * Fuata mtu/channel (follow).
 * Imeandikwa kwenye jedwali la follows.
 * Notification inatengenezwa kwa anayefuatwa.
 */
export async function followUser(targetUserId) {
  const user = await requireUser('Kufuata')
  const { error } = await supabase
    .from('follows')
    .insert({ follower_id: user.id, followee_id: targetUserId })
  if (error && error.code !== '23505') {
    throw new Error(`Kufuata kulishindikana: ${error.message}`)
  }

  // 069: notification ('follow' au 'follow_request') inaundwa na trigger ya server.
  // Hali halisi inasomwa kutoka DB: akaunti binafsi → ombi linasubiri, si "following".
  const { data: row } = await supabase
    .from('follows').select('status').eq('follower_id', user.id).eq('followee_id', targetUserId).maybeSingle()
  const state = row?.status === 'accepted' ? 'following' : row?.status === 'pending' ? 'requested' : 'error'
  return { following: state === 'following', state }
}

/**
 * Acha kufuata mtu (unfollow).
 */
export async function unfollowUser(targetUserId) {
  const user = await requireUser('Acha kufuata')
  const { error } = await supabase
    .from('follows')
    .delete()
    .eq('follower_id', user.id)
    .eq('followee_id', targetUserId)
  if (error) throw new Error(`Kuacha kufuata kulishindikana: ${error.message}`)
  return { following: false }
}

/**
 * Tuma ombi la kuunganishwa (connect).
 * Hii ni sawa na friend request — tumia friendships table.
 */
export async function connectUser(targetUserId) {
  return sendFriendRequest(targetUserId)
}

/**
 * Kubali ombi la urafiki.
 * Notification inatengenezwa kwa mtumaji wa ombi.
 */
export async function acceptFriendRequest(friendshipId, requesterId) {
  const user = await requireUser('Kubali urafiki')
  const { error } = await supabase
    .from('friendships')
    .update({ status: 'accepted' })
    .eq('id', friendshipId)
    .eq('addressee_id', user.id)
  if (error) throw new Error(`Kubali kulishindikana: ${error.message}`)

  // Notification kwa mtumaji wa ombi.
  // NB: the notifications.type CHECK constraint allows 'friend_accept',
  // NOT 'friend_accepted' — the old value violated the constraint and this
  // notification never actually persisted. Corrected here.
  const actorName = await getActorName(user.id)
  await createNotification(
    requesterId,
    'friend_accept',
    user.id,
    null,
    `${actorName} amekubali ombi lako la urafiki`,
    null
  )

  return { accepted: true }
}