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
 *
 * Return value: { success: boolean, error?: string }
 * The social action proceeds regardless, but the caller can check whether
 * the notification was persisted. This separates social-action success from
 * notification-delivery status as required.
 */
async function createNotification(targetUserId, type, actorId, postId, title, body) {
  if (!targetUserId || !type || !title) return { success: false, error: 'Missing parameters' }
  try {
    const { error } = await supabase.rpc('notify_user', {
      p_target_user: targetUserId,
      p_type: type,
      p_title: title,
      p_body: body || null,
      p_post_id: postId || null,
    })
    if (error) {
      // Return the error information — caller can decide whether to retry,
      // surface to user, or proceed regardless.
      return { success: false, error: error.message || error.code || 'unknown' }
    }
    return { success: true }
  } catch (err) {
    // Network or schema error — surface but don't block the social action
    return { success: false, error: err.message || 'RPC call failed' }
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
  const { data: existing, error: readError } = await supabase
    .from('friendships')
    .select('id, status')
    .or(`and(requester_id.eq.${user.id},addressee_id.eq.${targetUserId}),and(requester_id.eq.${targetUserId},addressee_id.eq.${user.id})`)
    .maybeSingle()
  if (readError) throw new Error(`Ombi halikuweza kuhakikiwa: ${readError.message}`)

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
  const notifResult = await createNotification(
    targetUserId,
    'friend_request',
    user.id,
    null,
    `${actorName} ametuma ombi la urafiki`,
    `${actorName} anataka kuwa rafiki yako`
  )
  // Relationship success is distinct from notification delivery; return both
  // outcomes so the caller can report the partial failure accurately.
  return { sent: true, notification: notifResult }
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
  if (error) {
    // 23505: ombi lililotumwa kwa tab/kifaa kingine muda mfupi — si "has already followed"
    // inategemea kama status hai 'pending' sasa; inatumia kuzihisi kwenye DB.
    if (error.code === '23505') {
      // Kiusisha halisi: ingisia kwenye DB kuweka status
      const { data: existing } = await supabase
        .from('follows')
        .select('status')
        .eq('follower_id', user.id)
        .eq('followee_id', targetUserId)
        .maybeSingle()
      if (existing && existing.status === 'accepted') {
        return { following: true, state: 'friend' }
      }
      if (existing && existing.status === 'pending') {
        return { following: false, state: 'requested' }
      }
      // Hali ya kawaida: ombi lilitumwa, rudisha tuku tena
      return { following: false, state: 'error' }
    }
    throw new Error(`Kufuata kulishindikana: ${error.message}`)
  }

  // 069: notification ('follow' au 'follow_request') inaundwa na trigger ya server.
  // Hali halisi inasomwa kutoka DB: akaunti binafsi → ombi linasubiri, si "following".
  const { data: row, error: readError } = await supabase
    .from('follows').select('status').eq('follower_id', user.id).eq('followee_id', targetUserId).maybeSingle()
  if (readError) throw new Error(`Ufuatiliaji uliandikwa lakini hali haikuthibitishwa: ${readError.message}`)
  if (!row) throw new Error('Ufuatiliaji uliandikwa lakini server haikurudisha hali yake.')
  const state = row.status === 'accepted' ? 'following' : row.status === 'pending' ? 'requested' : 'error'
  if (state === 'error') throw new Error('Server haikuthibitisha hali ya ufuatiliaji.')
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
  if (error) {
    // 23505: hayo hazifikana — linatumika kuwa haipo urafiki
    if (error.code === '23505') return { following: false, state: 'not_friend' }
    throw new Error(`Kuacha kufuata kulishindikana: ${error.message}`)
  }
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
  const { data: changed, error } = await supabase
    .from('friendships')
    .update({ status: 'accepted' })
    .eq('id', friendshipId)
    .eq('addressee_id', user.id)
    .eq('status', 'pending')
    .select('id')
    .maybeSingle()
  if (error) throw new Error(`Kubali kulishindikana: ${error.message}`)
  if (!changed) throw new Error('Ombi halipo au limeshughulikiwa tayari.')

  // Notification kwa mtumaji wa ombi.
  // NB: the notifications.type CHECK constraint allows 'friend_accept',
  // NOT 'friend_accepted' — the old value violated the constraint and this
  // notification never actually persisted. Corrected here.
  const actorName = await getActorName(user.id)
  const notifResult = await createNotification(
    requesterId,
    'friend_accept',
    user.id,
    null,
    `${actorName} amekubali ombi lako la urafiki`,
    null
  )
  // Relationship success is distinct from notification delivery; return both
  // outcomes so callers do not claim the notification was delivered.
  return { accepted: true, notification: notifResult }
}