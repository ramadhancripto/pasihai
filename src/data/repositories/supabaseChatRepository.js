// ══════════════════════════════════════════════════════════════
// PASIHAI — SUPABASE CHAT REPOSITORY
//
// Implementation ya chatRepository inayotumia Supabase.
// Inalingana na contract ya mockChatRepository.
//
// SUPABASE TABLES:
//   chat_conversations: id, type, title, created_by, created_at, updated_at
//   chat_participants: conversation_id, user_id, joined_at, last_read_at
//   chat_messages: id, conversation_id, sender_id, text, media_url, etc.
//
// MAPPING:
//   chat_conversations.type → conversation.type (direct, group)
//   chat_participants → conversation.participants
//   chat_messages → messages array
// ══════════════════════════════════════════════════════════════

import { supabase, isSupabaseLive } from '../../lib/supabaseClient.js'
import { getLiveUpdates } from '../../lib/liveUpdates.js'
import { parseSupabaseError, ValidationError } from '../../utils/errors.js'
import { chatFilters, chatSettings } from '../../config/chatConfig.js'
import { groupMemberLimit } from '../../config/groupLimits.js'
import { normalizeDraftSettings, rowToSettings, settingsToRow } from './groupSettingsShape.js'
import { supabaseFriendshipRepository } from './supabaseFriendshipRepository.js'
import { sanitizeOrFilterTerm } from './postgrestFilter.js'
import { messages as localMessages, metadata as localMeta } from '../../utils/localDatabase.js'

/* ── Hakuna implementation ya live bado → kosa la wazi (si success ya uongo) ── */
function notImplemented(name, message) {
  const err = new Error(message || `${name}: bado haijaunganishwa na server (live).`)
  err.code = 'LIVE_NOT_IMPLEMENTED'
  err.operation = name
  return err
}

/* ── Mapendeleo ya KIFAA (IndexedDB metadata) ──────────────────
   Hali isiyo na jedwali la server (archive, saved friends, kuficha ujumbe,
   mipangilio ya chat) inahifadhiwa kwenye kifaa hiki pekee, kwa kila akaunti.
   Inarudishwa na scope:'device' ili UI isidai kuwa imesawazishwa kwenye wingu. */
const devKey = (uid, name) => `chat:${uid}:${name}`

async function devicePref(uid, name, fallback) {
  try {
    const row = await localMeta.get(devKey(uid, name))
    return row?.value ?? fallback
  } catch {
    return fallback
  }
}

async function setDevicePref(uid, name, value) {
  try {
    await localMeta.put({ key: devKey(uid, name), value, updatedAt: new Date().toISOString() })
  } catch (cause) {
    const err = new Error('Hifadhi ya kifaa (IndexedDB) haipatikani — mabadiliko hayakuhifadhiwa.')
    err.code = 'DEVICE_STORAGE_UNAVAILABLE'
    err.cause = cause
    throw err
  }
  return value
}

/* Ujumbe uliofichwa (futa kwangu) huondolewa; uliohifadhiwa kifaani unaonyeshwa. */
async function applyDeviceMessageState(uid, msgs) {
  const hidden = new Set(await devicePref(uid, 'hiddenMessages', []))
  const visible = msgs.filter((m) => !hidden.has(m.id))
  let saved = new Set()
  try {
    const all = await Promise.all(visible.map((m) => localMessages.get(m.id)))
    saved = new Set(all.filter((r) => r?.savedOffline).map((r) => r.id))
  } catch { /* IndexedDB haipo (mf. node) — hakuna alama ya offline */ }
  return visible.map((m) => (saved.has(m.id) ? { ...m, savedOffline: true } : m))
}

/* ── Error handling helper ────────────────────────────────── */
function handleError(error, context) {
  console.error(`[SupabaseChatRepository] ${context}:`, error)
  return null
}

/* ── ChatHai Groups: media ya kikundi (bucket moja ya migration 033) ── */
const GROUP_MEDIA_BUCKET = 'group-media'

function groupImageExt(file) {
  const fromName = (file?.name || '').split('.').pop()?.toLowerCase()
  if (fromName && /^[a-z0-9]{2,5}$/.test(fromName)) return fromName
  const map = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }
  return map[file?.type] || 'jpg'
}

async function uploadGroupImage(conversationId, file, kind) {
  const path = `${conversationId}/${kind}-${Date.now()}.${groupImageExt(file)}`
  const { error } = await supabase.storage
    .from(GROUP_MEDIA_BUCKET)
    .upload(path, file, { upsert: true, contentType: file.type })
  if (error) throw error
  return path
}

/* Bucket ni PRIVATE — tunaunda signed URL kwa wanachama pekee (RLS ya storage). */
async function groupMediaUrl(path) {
  if (!path) return null
  if (String(path).startsWith('demo:')) return null
  if (/^https?:\/\//.test(path)) return path
  const { data, error } = await supabase.storage
    .from(GROUP_MEDIA_BUCKET)
    .createSignedUrl(path, 60 * 60)
  if (error || !data?.signedUrl) return null
  return data.signedUrl
}

/* Hitilafu za DB → hitilafu zenye code inayoeleweka kwa UI (hakuna 'success' ya uongo). */
function mapGroupError(err, fallback = 'Kitendo hakikufanikiwa. Jaribu tena.') {
  const msg = String(err?.message || '')
  if (msg.includes('chat_group_member_limit')) {
    const e = new Error('Kikomo cha wanachama kimefikiwa.')
    e.code = 'member_limit'
    return e
  }
  if (msg.includes('chat_group_membership_verify')) {
    const e = new Error('Wanachama hawakuhifadhiwa kikamilifu. Jaribu tena.')
    e.code = 'verify'
    return e
  }
  if (err?.code === '42501' || /row-level security|permission denied/i.test(msg)) {
    const e = new Error('Hauna ruhusa kwa kitendo hiki.')
    e.code = 'permission'
    return e
  }
  const e = new Error(fallback)
  e.code = 'unknown'
  e.cause = err
  return e
}

/* ── Ramani ya errors za RPC/guards za kikundi (§4: si "permission denied" ghafi) ── */
const GROUP_ERROR_MESSAGES = {
  chat_group_owner_must_transfer: 'Hamisha umiliki kwa mwanachama mwingine kwanza.',
  chat_group_owner_immutable: 'Mmiliki hawezi kuondolewa au kubadilishwa kwa njia hii.',
  chat_group_owner_only: 'Ni mmiliki pekee anayeweza kutekeleza kitendo hiki.',
  chat_group_transfer_self: 'Hauwezi kuhamisha umiliki kwako mwenyewe.',
  chat_group_transfer_invalid_target: 'Mwanachama huyo hayupo kikamilifu kwenye kikundi.',
  chat_group_self_role_change_forbidden: 'Hauwezi kubadilisha role au hali yako mwenyewe.',
  chat_group_self_edit_forbidden: 'Hauwezi kubadilisha role yako mwenyewe.',
  chat_group_insufficient_rank: 'Cheo hiki ni cha juu/kulingana nawe — huwezi kuibadilisha.',
  chat_group_cannot_grant_equal_or_higher: 'Huwezi kumpa mtu cheo cha juu/kulingana nawe.',
  chat_group_invite_required: 'Kikundi hiki kinahitaji mwaliko ili kujiunga.',
  chat_group_join_restricted: 'Kikundi hiki ni cha faragha — ombi la kujiunga linahitajika.',
  chat_group_already_member: 'Tayari u mwanachama wa kikundi hiki.',
  chat_group_banned: 'Hauwezi kujiunga — umezuiliwa kwenye kikundi hiki.',
  chat_group_not_member: 'Wewe si mwanachama wa kikundi hiki.',
  chat_group_member_not_found: 'Mwanachama huyo hakupatikana kwenye kikundi.',
  chat_group_roles_direct_forbidden: 'Roles hazitumiki kwenye mazungumzo ya moja kwa moja.',
  chat_group_leave_direct_unsupported: 'Kuondoka kunahusu vikundi pekee.',
  chat_group_invalid_permissions: 'Ruhusa ulizochagua hazihalali kwa role hii.',
  chat_group_participant_keys_immutable: 'Muundo wa mwanachama haubadiliki.',
  chat_group_conversation_not_found: 'Kikundi hakipatikani.',
  chat_group_not_found: 'Kikundi hakipatikani.',
  chat_group_no_permission_add: 'Hauna ruhusa kuongeza wanachama.',
  chat_group_no_permission_roles: 'Hauna ruhusa kubadilisha roles au ruhusa.',
  chat_group_no_permission_members: 'Hauna ruhusa kusimamia wanachama.',
  chat_group_no_permission_moderate: 'Hauna ruhusa kudhibiti ujumbe.',
  chat_group_no_permission_edit_info: 'Hauna ruhusa kubadilisha taarifa za kikundi.',
  chat_group_no_permission: 'Hauna ruhusa kwa kitendo hiki.',
}

/* ── Helpers za ujumbe ──────────────────────────────────── */
/* RPC moja ya kikundi → errors za Swahili (mapGroupError). */
async function callGroupRpc(name, params, fallback) {
  const { data, error } = await supabase.rpc(name, params)
  if (error) {
    handleError(error, name)
    const msg = String(error?.message || '')
    for (const [key, swahili] of Object.entries(GROUP_ERROR_MESSAGES)) {
      if (msg.includes(key)) { const e = new Error(swahili); e.code = key; throw e }
    }
    throw mapGroupError(error, fallback)
  }
  return data
}

async function requireUser(action) {
  if (!isSupabaseLive || !supabase) {
    throw new Error(`${action}: Supabase live haijawezeshwa.`)
  }
  const { data, error } = await supabase.auth.getUser()
  if (error && error.name !== 'AuthSessionMissingError') throw parseSupabaseError(error, action)
  if (!data?.user) throw new Error(`${action}: hujaingia. Ingia tena.`)
  return { user: data.user }
}

function toUiMessage(row, myId) {
  const at = row.created_at
    ? new Date(row.created_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    : ''
  return {
    id: row.id,
    clientId: row.client_id || null,
    route: 'internet',
    from: row.sender_id === myId ? 'me' : 'them',
    kind: row.media_url ? (row.media_type || 'media') : 'text',
    text: row.text || '',
    at,
    createdAt: row.created_at,
    state: 'synced',
    replyToId: row.reply_to_id || null,
    mediaUrl: row.media_url || null,
  }
}

/* ── Supabase conversation row → conversation object ──────── */
/* 070: last_read_at haisomeki tena moja kwa moja (risiti za kusoma ni faragha).
   Mtumiaji anasoma pointer YAKE kupitia RPC; za wengine kupitia chat_read_receipts. */
async function myReadStates() {
  const { data, error } = await supabase.rpc('chat_my_read_states')
  if (error) throw error
  return new Map((data || []).map((r) => [r.conversation_id, r.last_read_at]))
}

function mapConversation(row, participants = [], lastMessage = null, currentUserId = null) {
  if (!row) return null

  const mappedParticipants = participants.map(p => ({
    id: p.user_id,
    name: p.profiles?.display_name || p.profiles?.username || 'Unknown',
    handle: `@${p.profiles?.username || 'unknown'}`,
    avatarTone: p.profiles?.avatar_tone || 'green',
    joinedAt: p.joined_at,
    lastReadAt: p.last_read_at,
  }))

  // For direct conversations, derive title and tone from the other participant
  let title = row.title
  let accountId = null
  let tone = 'green'
  if (row.type === 'direct' && currentUserId) {
    const other = participants.find(p => p.user_id !== currentUserId)
    if (other) {
      title = other.profiles?.display_name || other.profiles?.username || 'Mazungumzo'
      accountId = other.user_id
      tone = other.profiles?.avatar_tone || 'green'
    }
  }
  if (row.type === 'group') {
    tone = row.tone || 'blue'
  }

  // Compute unread count: messages after last_read_at from other senders
  let unread = 0
  if (currentUserId && lastMessage) {
    const myParticipant = participants.find(p => p.user_id === currentUserId)
    const lastRead = myParticipant?.last_read_at
    if (!lastRead || new Date(lastMessage.created_at) > new Date(lastRead)) {
      if (lastMessage.sender_id !== currentUserId) {
        unread = 1 // Simplified: at least 1 unread
      }
    }
  }

  // Format last message time
  const lastAt = lastMessage?.created_at
    ? new Date(lastMessage.created_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    : ''

  // Format updatedAt
  const updatedAtFormatted = row.updated_at
    ? new Date(row.updated_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    : ''

  return {
    id: row.id,
    type: row.type || 'direct',
    title: title || 'Mazungumzo',
    tone,
    accountId,
    participants: mappedParticipants,
    members: mappedParticipants.length,
    unread,
    // UI uses c.last?.text and c.last?.at — not c.lastMessage
    last: lastMessage ? {
      id: lastMessage.id,
      text: lastMessage.text || '',
      senderId: lastMessage.sender_id,
      at: lastAt,
    } : null,
    // Also keep lastMessage for backward compat
    lastMessage: lastMessage ? {
      id: lastMessage.id,
      text: lastMessage.text || '',
      senderId: lastMessage.sender_id,
      createdAt: lastMessage.created_at,
      at: lastAt,
    } : null,
    createdAt: row.created_at,
    updatedAt: updatedAtFormatted,
    relationship: 'none',
  }
}

/* ── Supabase Chat Repository ─────────────────────────────── */
export const supabaseChatRepository = {

  /* Mabadiliko ya live (Realtime, au polling kama Realtime haipo). cb(conversationId|null) */
  subscribe(cb) {
    let off = null
    let cancelled = false
    getLiveUpdates().then((lu) => { if (!cancelled) off = lu.subscribeChat(cb) }).catch(() => {})
    return () => { cancelled = true; if (off) off() }
  },
  /* ── READ: List conversations ───────────────────────────── */
  async listConversations() {
    if (!isSupabaseLive || !supabase) return []

    const { user } = await requireUser('Kupakia mazungumzo')
    if (!user) return []

    // Get conversations where user is participant
    const { data: participations, error } = await supabase
      .from('chat_participants')
      .select(`
        conversation_id,
        chat_conversations (
          id,
          type,
          title,
          created_by,
          created_at,
          updated_at
        )
      `)
      .eq('user_id', user.id)
      .order('chat_conversations(updated_at)', { ascending: false })

    if (error) throw error
    if (!participations) return []
    const reads = await myReadStates()
    for (const p of participations) p.last_read_at = reads.get(p.conversation_id) ?? null

    // For each conversation, get participants, last message, and unread count
    const conversations = await Promise.all(
      participations.map(async (p) => {
        const conv = p.chat_conversations
        if (!conv) return null

        // Get participants
        const { data: participants, error: participantsError } = await supabase
          .from('chat_participants')
          .select('user_id, joined_at, profiles(user_id, username, display_name, avatar_tone)')
          .eq('conversation_id', conv.id)
        if (participantsError) throw participantsError

        // Get last message
        const { data: lastMessage, error: lastMessageError } = await supabase
          .from('chat_messages')
          .select('id, text, sender_id, created_at')
          .eq('conversation_id', conv.id)
          .is('deleted_at', null)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()

        if (lastMessageError) throw lastMessageError

        // Get unread count (messages after last_read_at from others)
        let unreadCount = 0
        const myLastRead = p.last_read_at
        if (myLastRead) {
          const { count, error: countError } = await supabase
            .from('chat_messages')
            .select('*', { count: 'exact', head: true })
            .eq('conversation_id', conv.id)
            .neq('sender_id', user.id)
            .is('deleted_at', null)
            .gt('created_at', myLastRead)
          if (countError) throw countError
          unreadCount = count || 0
        } else {
          // Never read: count all messages from others
          const { count, error: countError } = await supabase
            .from('chat_messages')
            .select('*', { count: 'exact', head: true })
            .eq('conversation_id', conv.id)
            .neq('sender_id', user.id)
            .is('deleted_at', null)
          if (countError) throw countError
          unreadCount = count || 0
        }

        const mapped = mapConversation(conv, participants || [], lastMessage, user.id)
        if (mapped) mapped.unread = unreadCount
        return mapped
      })
    )

    return conversations.filter(Boolean)

  },

  /* ── READ: Get conversation with messages ───────────────── */
  async getConversation(conversationId) {
    if (!conversationId || !isSupabaseLive || !supabase) return null

    const { user } = await requireUser('Kupakia mazungumzo')
    if (!user) return null

    // Verify user is participant
    const { data: participation, error: participationError } = await supabase
      .from('chat_participants')
      .select('user_id')
      .eq('conversation_id', conversationId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (participationError) throw participationError
    if (!participation) return null // Not a participant

    // Get conversation
    const { data: conv, error } = await supabase
      .from('chat_conversations')
      .select('*')
      .eq('id', conversationId)
      .single()

    if (error) throw error
    if (!conv) return null

    // Get participants
    const { data: participants, error: participantsError } = await supabase
      .from('chat_participants')
      .select('user_id, joined_at, profiles(user_id, username, display_name, avatar_tone)')
      .eq('conversation_id', conversationId)

    // Get messages (last 50)
    const { data: messages, error: messagesError } = await supabase
      .from('chat_messages')
      .select('id, text, sender_id, media_url, media_type, reply_to_id, created_at, client_id')
      .eq('conversation_id', conversationId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(50)

    if (participantsError) throw participantsError
    if (messagesError) throw messagesError

    // Update last_read_at
    if (messages?.[0]?.created_at) await supabase
      .from('chat_participants')
      .update({ last_read_at: messages[0].created_at })
      .eq('conversation_id', conversationId)
      .eq('user_id', user.id)

    const conversation = mapConversation(conv, participants || [], null, user.id)
    conversation.messages = await applyDeviceMessageState(user.id,
      await this.withResolvedMedia((messages || []).reverse().map(m => toUiMessage(m, user.id))))
    // 070: risiti za kusoma kutoka server (NULL ikiwa upande wowote umezizima).
    if (conv.type === 'direct') {
      const receipts = await this.readReceipts(conversationId)
      const readUpTo = receipts.map((r) => r.lastReadAt).filter(Boolean).sort().pop() || null
      for (const m of conversation.messages) {
        if (m.from === 'me' && readUpTo && m.createdAt && new Date(m.createdAt) <= new Date(readUpTo)) m.state = 'read'
      }
    }

    return conversation

  },

  /* ── WRITE: Send message ────────────────────────────────── */
  /* Labels za vichujio vya UI (sio data ya mtumiaji). */
  async getFilters() {
    return chatFilters.map((f) => ({ ...f }))
  },

  /* Ujumbe wa mazungumzo, umbo la UI: from 'me' | 'them'. Makosa yanatupwa, si null. */
  async listMessages(conversationId) {
    const { user } = await requireUser('Kusoma ujumbe')
    const { data, error } = await supabase
      .from('chat_messages')
      .select('id, text, sender_id, media_url, media_type, reply_to_id, created_at, client_id')
      .eq('conversation_id', conversationId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(50)
    if (error) throw parseSupabaseError(error, 'listMessages')
    return applyDeviceMessageState(user.id,
      await this.withResolvedMedia((data || []).reverse().map((m) => toUiMessage(m, user.id))))
  },

  /* Inakubali (convId, { text }) au (convId, text). Inatupa kosa kama ujumbe haujahifadhiwa.
     Inarudisha ujumbe kwa umbo la UI; state 'synced' inamaanisha INSERT ilirudisha safu. */
  async sendMessage(conversationId, input = {}, mediaUrl = null, mediaType = null, replyToId = null) {
    const payload = typeof input === 'string' ? { text: input } : (input || {})
    if (payload.kind && payload.kind !== 'text') {
      throw new Error('Aina hii ya ujumbe bado haijaunganishwa na live. Tuma maandishi pekee.')
    }
    const text = String(payload.text ?? '').trim()
    if (!conversationId) throw new Error('Mazungumzo hayajachaguliwa.')
    if (!text) throw new Error('Ujumbe ni tupu.')
    const { user } = await requireUser('Kutuma ujumbe')
    if (payload.expectedUserId && user.id !== payload.expectedUserId) throw new Error('Akaunti ya ujumbe imebadilika.')

    const { data: participation, error: pErr } = await supabase
      .from('chat_participants')
      .select('user_id')
      .eq('conversation_id', conversationId)
      .eq('user_id', user.id)
      .maybeSingle()
    if (pErr) throw parseSupabaseError(pErr, 'sendMessage.membership')
    if (!participation) throw new Error('Huna ruhusa ya kutuma kwenye mazungumzo haya.')

    // 071: keep the same key and payload for a replay after a lost response.
    const clientId = payload.clientId || null
    const replyId = payload.replyToId || payload.replyTo?.id || replyToId || null
    const cols = 'id, text, sender_id, media_url, media_type, reply_to_id, created_at, client_id'
    const { data: message, error } = await supabase
      .from('chat_messages')
      .insert({
        conversation_id: conversationId,
        sender_id: user.id,
        text,
        media_url: mediaUrl,
        media_type: mediaType,
        reply_to_id: replyId,
        client_id: clientId,
      })
      .select(cols)
      .single()
    if (error?.code === '23505' && clientId) {
      // Jaribio la pili la ujumbe ule ule: rudisha safu iliyopo, usiunde nakala.
      const { data: existing, error: readErr } = await supabase
        .from('chat_messages').select(cols).eq('conversation_id', conversationId).eq('sender_id', user.id).eq('client_id', clientId).maybeSingle()
      if (readErr) throw parseSupabaseError(readErr, 'sendMessage.replay')
      if (!existing || existing.text !== text || (existing.reply_to_id ?? null) !== replyId
        || (existing.media_url ?? null) !== mediaUrl || (existing.media_type ?? null) !== mediaType) {
        throw new ValidationError('Kitambulisho hiki tayari kimetumika kwa ujumbe tofauti.')
      }
      return { ...toUiMessage(existing, user.id), deduplicated: true }
    }
    if (error) throw parseSupabaseError(error, 'sendMessage')
    if (!message?.id || message.sender_id !== user.id) throw new Error('Server haikuthibitisha ujumbe wako.')
    return toUiMessage(message, user.id)
  },

  // PORT 2026-11-28: kutoka fix/pasihai-phase1-security-integrity (RPC ya migration 059)
  /* ── WRITE: Start direct conversation ───────────────────── */
  /*
   * Atomicity (audit P1-H4). The previous flow did SELECT-all → N+1 SELECTs
   * → INSERT conversation → INSERT participants from the browser. That could
   * (a) leave an orphan conversation with no participants if step 4 failed,
   * (b) create DUPLICATE DMs when both users tapped "Message" at once,
   * (c) cost ~200 queries for a user with 200 DMs, and
   * (d) ignore blocks entirely.
   *
   * Now a single SECURITY DEFINER RPC (migration 041) performs lock → reuse →
   * create in ONE transaction, serialized per participant pair, and refuses
   * blocked pairs.
   */
  async startDirect(otherUserId) {
    if (!otherUserId || !isSupabaseLive || !supabase) return null

    try {
      await requireUser('startDirect')
      const { data, error } = await supabase.rpc('create_direct_conversation', {
        p_other_user: otherUserId,
      })
      if (error) throw error

      const row = Array.isArray(data) ? data[0] : data
      if (!row?.conversation_id) throw new Error('Mazungumzo hayakuundwa')

      return {
        conversationId: row.conversation_id,
        conversation: {
          id: row.conversation_id,
          title: row.title || 'Mazungumzo',
        },
      }
    } catch (err) {
      const message = String(err?.message || '')
      let friendly = 'Mazungumzo hayakuweza kuanzishwa. Jaribu tena.'
      if (err?.code === 'PGRST202') friendly = 'Mazungumzo hayapatikani: server haina RPC create_direct_conversation (migration 059).'
      else if (message.includes('blocked')) friendly = 'Huwezi kuanza mazungumzo na mtumiaji aliyekuzuia.'
      else if (message.includes('self_not_allowed')) friendly = 'Huwezi kuanza mazungumzo na wewe mwenyewe.'
      else if (message.includes('not_found')) friendly = 'Mtumiaji huyu hakupatikana.'
      const failure = new Error(friendly, { cause: err })
      failure.code = err?.code || 'DIRECT_CONVERSATION_FAILED'
      failure.operation = 'create_direct_conversation'
      throw failure
    }
  },

  /* ── WRITE: Futa kwangu (contract: deleteMessage(convId, msgId)) ──
     "Futa kwangu" HAIFUTI ujumbe kwa washiriki wengine — inaficha kwenye
     kifaa hiki pekee (scope:'device'), kama ilivyo kwenye mock. */
  async deleteMessage(convId, msgId) {
    if (!msgId) throw new ValidationError('Ujumbe haujachaguliwa.')
    const { user } = await requireUser('Kufuta ujumbe')
    const hidden = new Set(await devicePref(user.id, 'hiddenMessages', []))
    hidden.add(msgId)
    await setDevicePref(user.id, 'hiddenMessages', [...hidden])
    try { await localMessages.delete(msgId) } catch { /* hakuna nakala ya kifaa */ }
    return { convId, msgId, deleted: true, scope: 'device' }
  },

  /* ── READ: Unread count ─────────────────────────────────── */
  async getUnreadCount() {
    if (!isSupabaseLive || !supabase) return 0

    try {
      const { user } = await requireUser('getUnreadCount')

      // Count conversations with unread messages
      const { data: participations, error: participationError } = await supabase
        .from('chat_participants')
        .select('conversation_id')
        .eq('user_id', user.id)
      if (participationError) throw parseSupabaseError(participationError, 'getUnreadCount.participations')

      if (!participations) return 0
      const reads = await myReadStates()
      for (const p of participations) p.last_read_at = reads.get(p.conversation_id) ?? null

      let unreadCount = 0
      for (const p of participations) {
        const { count, error: messageError } = await supabase
          .from('chat_messages')
          .select('*', { count: 'exact', head: true })
          .eq('conversation_id', p.conversation_id)
          .is('deleted_at', null)
          .gt('created_at', p.last_read_at)
          .neq('sender_id', user.id)
        if (messageError) throw parseSupabaseError(messageError, 'getUnreadCount.messages')

        unreadCount += count || 0
      }

      return unreadCount
    } catch (err) {
      throw parseSupabaseError(err, 'getUnreadCount')
    }
  },

  /* ── READ: Phone book (friends/contacts for new chat) ────── */
  async getPhoneBook() {
    if (!isSupabaseLive || !supabase) return []
    try {
      const { user } = await requireUser('getPhoneBook')

      // Get people the current user follows (mutual = friends)
      const { data: following, error: followingError } = await supabase
        .from('follows')
        .select('followee_id')
        .eq('follower_id', user.id)
      if (followingError) throw parseSupabaseError(followingError, 'getPhoneBook.follows')

      const followeeIds = (following || []).map(f => f.followee_id)
      if (followeeIds.length === 0) return []

      const { data: profiles, error: profileError } = await supabase
        .from('profiles')
        .select('user_id, username, display_name, entity_type, avatar_tone, verified')
        .in('user_id', followeeIds)
        .is('deleted_at', null)
      if (profileError) throw parseSupabaseError(profileError, 'getPhoneBook.profiles')

      return (profiles || []).map(p => ({
        accountId: p.user_id,
        name: p.display_name || p.username,
        handle: `@${p.username}`,
        type: p.entity_type || 'person',
        avatarTone: p.avatar_tone || 'green',
        verified: p.verified || false,
      }))
    } catch (err) {
      throw parseSupabaseError(err, 'getPhoneBook')
    }
  },

  /* ── READ: More menu items ────────────────────────────────── */
  async getMoreMenu() {
    return [
      { id: 'archived', label: 'Zilizohifadhiwa', icon: 'archive' },
      { id: 'settings', label: 'Mipangilio', icon: 'settings' },
      { id: 'blocked', label: 'Waliokatazwa', icon: 'block' },
    ]
  },

  /* ── READ: Archived conversations (hali ya KIFAA — hakuna safu ya server) ── */
  async listArchived() {
    const { user } = await requireUser('Kusoma zilizohifadhiwa')
    const ids = new Set(await devicePref(user.id, 'archived', []))
    if (!ids.size) return []
    const conversations = await this.listConversations()
    return conversations.filter((c) => ids.has(c.id)).map((c) => ({ ...c, archived: true, scope: 'device' }))
  },

  /* ── READ: Maombi = maombi ya urafiki ya PASIHAI (friendships, chanzo kimoja) ──
     Umbo linalingana na mock: { id, accountId, from, handle, tone, state, type, text, via, at } */
  async getRequests() {
    await requireUser('Kusoma maombi')
    const [received, friends] = await Promise.all([
      supabaseFriendshipRepository.getFriendRequests(),
      supabaseFriendshipRepository.getFriends(),
    ])
    const toRequest = (person, type, at) => ({
      id: person.id,
      accountId: person.id,
      from: person.name,
      handle: person.handle,
      tone: person.avatarTone || person.tone || 'green',
      state: 'pending',
      type,
      text: '',
      via: 'Ombi la urafiki wa PASIHAI',
      at,
    })
    return [
      ...(received || []).map((r) => toRequest(r.person, 'received', r.at)),
      ...((friends?.sent) || []).map((p) => toRequest(p, 'sent', p.at || null)),
    ]
  },

  /* ── WRITE: Jibu ombi — accept/decline kupitia friendships, block kupitia blocks ── */
  async respondRequest(id, action) {
    if (!id) throw new ValidationError('Ombi halijachaguliwa.')
    let conversation = null
    if (action === 'accept' || action === 'decline') {
      const res = await supabaseFriendshipRepository.respondFriend(id, action)
      if (action === 'accept' && res?.state !== 'friend') {
        throw new Error('Ombi halikukubaliwa — huenda limeondolewa au tayari limejibiwa.')
      }
      if (action === 'accept') {
        const res = await this.startDirect(id)
        if (!res?.conversationId) throw new Error(res?.error || 'Ombi limekubaliwa, lakini mazungumzo hayakufunguliwa.')
        conversation = res.conversation
      }
    } else if (action === 'block') {
      await this.blockContact(id)
    } else {
      throw new ValidationError(`Kitendo kisichojulikana: ${action}`)
    }
    return { requests: await this.getRequests(), conversation }
  },

  /* ── READ: Search conversations/messages/people ───────────── */
  async search(query = '') {
    const q = sanitizeOrFilterTerm(query).toLowerCase()
    if (!q || !isSupabaseLive || !supabase) return { conversations: [], messages: [], people: [] }
    if (q.length < 2) return { conversations: [], messages: [], people: [] }

    try {
      const { user } = await requireUser('search')
      const { data: people, error: peopleError } = await supabase
        .from('profiles')
        .select('user_id, username, display_name, avatar_tone')
        .or(`display_name.ilike.%${q}%,username.ilike.%${q}%`)
        .is('deleted_at', null)
        .limit(6)
      if (peopleError) throw parseSupabaseError(peopleError, 'search.people')

      const { data: memberships, error: membershipError } = await supabase
        .from('chat_participants')
        .select('conversation_id')
        .eq('user_id', user.id)
        .eq('status', 'active')
      if (membershipError) throw parseSupabaseError(membershipError, 'search.memberships')
      const conversationIds = [...new Set((memberships || []).map((row) => row.conversation_id).filter(Boolean))]
      if (!conversationIds.length) {
        return {
          conversations: [],
          messages: [],
          people: (people || []).map((person) => ({
            accountId: person.user_id,
            name: person.display_name || person.username,
            handle: `@${person.username}`,
            avatarTone: person.avatar_tone || 'green',
          })),
        }
      }

      const [conversationResult, messageResult] = await Promise.all([
        supabase.from('chat_conversations')
          .select('id, type, title, created_at, updated_at')
          .in('id', conversationIds)
          .order('updated_at', { ascending: false })
          .limit(100),
        supabase.from('chat_messages')
          .select('id, conversation_id, text, created_at, sender_id')
          .in('conversation_id', conversationIds)
          .is('deleted_at', null)
          .ilike('text', `%${q}%`)
          .order('created_at', { ascending: false })
          .limit(20),
      ])
      if (conversationResult.error) throw parseSupabaseError(conversationResult.error, 'search.conversations')
      if (messageResult.error) throw parseSupabaseError(messageResult.error, 'search.messages')

      const conversationsById = new Map((conversationResult.data || []).map((conversation) => [conversation.id, conversation]))
      return {
        conversations: [...conversationsById.values()]
          .filter((conversation) => String(conversation.title || '').toLowerCase().includes(q))
          .map((conversation) => ({
            id: conversation.id,
            type: conversation.type,
            title: conversation.title || 'Mazungumzo',
          })),
        messages: (messageResult.data || []).map((message) => ({
          id: message.id,
          convId: message.conversation_id,
          title: conversationsById.get(message.conversation_id)?.title || 'Mazungumzo',
          text: message.text || '',
          at: message.created_at ? new Date(message.created_at).toLocaleString('sw-TZ') : '',
        })),
        people: (people || []).map((person) => ({
          accountId: person.user_id,
          name: person.display_name || person.username,
          handle: `@${person.username}`,
          avatarTone: person.avatar_tone || 'green',
        })),
      }
    } catch (error) {
      throw parseSupabaseError(error, 'search')
    }
  },

  /* ── READ: risiti za kusoma (070) — [{ userId, lastReadAt|null }] ── */
  async readReceipts(conversationId) {
    if (!isSupabaseLive || !supabase) return []
    const { data, error } = await supabase.rpc('chat_read_receipts', { p_conversation: conversationId })
    if (error) throw error
    return (data || []).map((r) => ({ userId: r.user_id, lastReadAt: r.last_read_at }))
  },

  /* ── WRITE: Mark all conversations as read ────────────────── */
  async markAllRead() {
    const { user } = await requireUser('Kusoma zote')
    const { error } = await supabase
      .from('chat_participants')
      .update({ last_read_at: new Date().toISOString() })
      .eq('user_id', user.id)
    if (error) throw parseSupabaseError(error, 'markAllRead')
    return this.listConversations()
  },

  /* ── READ: Chat settings ──────────────────────────────────────
     Hakuna jedwali la mipangilio ya chat kwenye server bado → mipangilio
     inahifadhiwa kwenye KIFAA hiki (scope:'device'). Maandishi ya usalama
     yanaeleza ukweli: hakuna E2E bado. */
  async getSettings() {
    const { user } = await requireUser('Kusoma mipangilio')
    const overrides = await devicePref(user.id, 'settings', {})
    return {
      ...chatSettings,
      legacy: chatSettings.legacy.map((l) => ({ ...l, hint: '' })),
      e2e: 'Bado hakuna usimbaji wa mwanzo-hadi-mwisho (E2E). Ujumbe unalindwa njiani kwa TLS na kwenye server kwa sheria za RLS.',
      localFirst:
        'Ujumbe hutumwa moja kwa moja kwa server. Ujumbe unaouhifadhi "bila mtandao" huwekwa kwenye kifaa hiki pekee.',
      overrides,
      scope: 'device',
    }
  },

  /* ── WRITE: Chat settings (kifaa hiki) ────────────────────── */
  async setSettings(patch = {}) {
    const { user } = await requireUser('Kuhifadhi mipangilio')
    const current = await devicePref(user.id, 'settings', {})
    return setDevicePref(user.id, 'settings', { ...current, ...patch })
  },

  /* ── WRITE: Save/unsave friend (alama ya kifaa) ───────────── */
  async saveFriend(accountId, on = true) {
    if (!accountId) throw new ValidationError('Akaunti haijulikani.', { accountId })
    const { user } = await requireUser('Kuhifadhi rafiki')
    const current = await devicePref(user.id, 'savedFriends', {})
    await setDevicePref(user.id, 'savedFriends', { ...current, [accountId]: !!on })
    return { accountId, saved: !!on, scope: 'device' }
  },

  /* ── READ: Saved friends list ─────────────────────────────── */
  async listSavedFriends() {
    const { user } = await requireUser('Kusoma marafiki waliohifadhiwa')
    const map = await devicePref(user.id, 'savedFriends', {})
    return Object.entries(map).filter(([, on]) => on).map(([id]) => id)
  },

  /* ── WRITE: Send chat request = ombi halisi la urafiki ───── */
  async sendRequest(accountId) {
    if (!accountId) throw new ValidationError('Akaunti haijulikani.', { accountId })
    await requireUser('Kutuma ombi')
    const res = await supabaseFriendshipRepository.addFriend(accountId)
    if (res?.state === 'self') throw new ValidationError('Huwezi kujitumia ombi.', { accountId })
    if (res?.state === 'blocked') throw new Error('Ombi haliwezi kutumwa — kuna kizuizi kati yenu.')
    return { id: accountId, accountId, name: '', at: new Date().toISOString(), state: res?.state || 'sent' }
  },

  /* ── READ: Sent requests (kutoka friendships) ─────────────── */
  async listSentRequests() {
    await requireUser('Kusoma maombi yaliyotumwa')
    const { sent = [] } = await supabaseFriendshipRepository.getFriends()
    return sent.map((p) => ({ id: p.id, accountId: p.id, name: p.name, handle: p.handle, tone: p.tone, at: null, state: 'sent' }))
  },

  /* ── WRITE: Block contact ─────────────────────────────────── */
  async blockContact(accountId) {
    if (!accountId) throw new ValidationError('Akaunti haijulikani.', { accountId })
    const { user } = await requireUser('Kuzuia')
    const { error } = await supabase
      .from('blocks')
      .insert({ blocker_id: user.id, blocked_id: accountId })
    // 23505 = tayari amezuiwa → si kosa
    if (error && error.code !== '23505') throw parseSupabaseError(error, 'blockContact')
    return { blocked: (await this.listBlocked()).map((b) => b.accountId) }
  },

  /* ── WRITE: Unblock contact ───────────────────────────────── */
  async unblockContact(accountId) {
    if (!accountId) throw new ValidationError('Akaunti haijulikani.', { accountId })
    const { user } = await requireUser('Kufungua')
    const { error } = await supabase
      .from('blocks')
      .delete()
      .eq('blocker_id', user.id)
      .eq('blocked_id', accountId)
    if (error) throw parseSupabaseError(error, 'unblockContact')
    return { blocked: (await this.listBlocked()).map((b) => b.accountId) }
  },

  /* ── READ: Blocked contacts ───────────────────────────────── */
  async listBlocked() {
    const { user } = await requireUser('Kusoma waliozuiwa')
    const { data, error } = await supabase
      .from('blocks')
      .select('blocked_id, profiles!blocks_blocked_id_fkey(username, display_name, avatar_tone)')
      .eq('blocker_id', user.id)
    if (error) throw parseSupabaseError(error, 'listBlocked')
    return (data || []).map((b) => ({
      id: b.blocked_id,
      accountId: b.blocked_id,
      name: b.profiles?.display_name || b.profiles?.username || 'Mtumiaji',
      tone: b.profiles?.avatar_tone || 'slate',
    }))
  },

  /* ── WRITE: Set conversation tone (mapendeleo ya kifaa) ───── */
  async setConversationTone(convId, tone) {
    if (!convId || !tone) throw new ValidationError('Mazungumzo au rangi haijulikani.', { convId, tone })
    const { user } = await requireUser('Kubadilisha rangi')
    const { data: participation, error } = await supabase
      .from('chat_participants')
      .select('user_id')
      .eq('conversation_id', convId)
      .eq('user_id', user.id)
      .maybeSingle()
    if (error) throw parseSupabaseError(error, 'setConversationTone')
    if (!participation) {
      const err = new Error('Huna ruhusa ya kubadilisha mazungumzo haya.')
      err.code = 'permission_denied'
      throw err
    }
    const tones = await devicePref(user.id, 'tones', {})
    await setDevicePref(user.id, 'tones', { ...tones, [convId]: tone })
    return { id: convId, tone, scope: 'device' }
  },

  /* ── WRITE: Clear media — hakuna cache ya media ya kusafisha bado ── */
  async clearMedia() {
    throw notImplemented(
      'clearMedia',
      'Kusafisha media bado hakupatikana: media inasomwa moja kwa moja kutoka server, hakuna cache ya kifaa ya kufuta.',
    )
  },

  /* ── WRITE: Archive conversation (kifaa hiki) ─────────────── */
  async archiveConversation(convId, on = true) {
    if (!convId) throw new ValidationError('Mazungumzo hayajachaguliwa.', { convId })
    const { user } = await requireUser('Kuhifadhi mazungumzo')
    const ids = new Set(await devicePref(user.id, 'archived', []))
    if (on) ids.add(convId)
    else ids.delete(convId)
    await setDevicePref(user.id, 'archived', [...ids])
    return { convId, archived: !!on, scope: 'device' }
  },

  /* ── WRITE: Create group conversation (ChatHai Groups — M1) ──
     Hatua: (1) conversation (2) DP/cover → bucket private (3) settings
     (4) wanachama — muundaji = owner. Kikomo cha wanachama kinahakikiwa
     hapa NA kwenye trigger ya DB (backbuild §7: UI pekee haitoshi).
     Kama hatua yoyote inashindwa, conversation inafutwa — hatuachi
     kikundi nusu (owner wa conversation ndiye anayeweza kufuta). */
  async createGroup({ name, members = [], tone = 'green', files = null, settings = null, parentContext = null }) {
    const { user } = await requireUser('createGroup')
    const type = settings?.type || 'normal'
    const limit = groupMemberLimit(type)
    const title = String(name || '').trim()
    const allMembers = [...new Set([user.id, ...members])]

    if (!title) { const e = new Error('Jina la kikundi linahitajika.'); e.code = 'validation'; throw e }
    if (title.length > 100) { const e = new Error('Jina la kikundi liwe herufi 100 kwa juu.'); e.code = 'validation'; throw e }
    if (members.length === 0) { const e = new Error('Chagua angalau contact mmoja.'); e.code = 'validation'; throw e }
    if (allMembers.length > limit) {
      const e = new Error(`Kikomo cha wanachama kwa aina hii ni ${limit}.`)
      e.code = 'member_limit'
      throw e
    }

    let createdId = null
    const warnings = []
    try {
      /* 1. Conversation */
      const { data: conv, error } = await supabase
        .from('chat_conversations')
        .insert({ type: 'group', title, created_by: user.id })
        .select('id, type, title, created_at')
        .single()
      if (error) throw error
      createdId = conv.id

      /* 2. Wanachama KABLA ya upload/settings (F10 ya audit ya M2):
         storage policy ya 'group-media' inahitaji row ya owner
         (`is_chat_group_owner`) — ikiwa haipo bado, upload inashindwa kwenye
         prod. Mpangilio sahihi: conversation → participants → settings →
         uploads → settings (paths). */
      const participantRows = allMembers.map((userId) => ({
        conversation_id: conv.id,
        user_id: userId,
        role: userId === user.id ? 'owner' : 'member',
        status: 'active',
      }))
      const { error: pError } = await supabase.from('chat_participants').insert(participantRows)
      if (pError) throw pError

      /* 3. Uhakiki: wanachama WOTE wamehifadhiwa kweli kabla ya "mafanikio" (§2.9) */
      const { data: savedRows, error: vErr } = await supabase
        .from('chat_participants')
        .select('user_id')
        .eq('conversation_id', conv.id)
      if (vErr) throw vErr
      if ((savedRows?.length || 0) < allMembers.length) {
        throw new Error(`chat_group_membership_verify: ${savedRows?.length || 0}/${allMembers.length}`)
      }

      /* 4. Settings — chanzo kimoja cha taarifa za kikundi (dp/cover baadaye) */
      const model = normalizeDraftSettings(settings || {}, { type, memberLimit: limit })
      const settingsRow = {
        conversation_id: conv.id,
        ...settingsToRow(model),
        tone,
        member_limit: limit,
      }
      const { error: sErr } = await supabase.from('chat_group_settings').insert(settingsRow)
      if (sErr) throw sErr

      /* 5. DP/cover (hiari) — sasa owner row ipo, storage policy inaruhusu.
         Picha ni HIARI: kama upload inashindwa, kikundi KINAUNDWA na onyo
         linarudishwa — hatuonyeshi "picha imehifadhiwa" kwa uongo. */
      let dpPath = null
      let coverPath = null
      if (files?.dp) {
        try { dpPath = await uploadGroupImage(conv.id, files.dp, 'dp') }
        catch (e) { handleError(e, 'createGroup:dp'); warnings.push('picha ya kikundi haikuhifadhiwa') }
      }
      if (files?.cover) {
        try { coverPath = await uploadGroupImage(conv.id, files.cover, 'cover') }
        catch (e) { handleError(e, 'createGroup:cover'); warnings.push('cover haikuhifadhiwa') }
      }
      if (dpPath || coverPath) {
        const { error: pathErr } = await supabase
          .from('chat_group_settings')
          .update({ dp_path: dpPath, cover_path: coverPath })
          .eq('conversation_id', conv.id)
        if (pathErr) { handleError(pathErr, 'createGroup:paths'); warnings.push('picha haikuhusishwa na kikundi') }
      }

      return {
        id: conv.id,
        type: 'group',
        title: conv.title,
        tone,
        groupIcon: 'group',
        members: allMembers.length,
        memberIds: allMembers,
        ownerId: user.id,
        unread: 0,
        updatedAt: conv.created_at,
        dpUrl: await groupMediaUrl(dpPath),
        coverUrl: await groupMediaUrl(coverPath),
        settings: { ...model, conversationId: conv.id, dpPath, coverPath },
        warnings,
      }
    } catch (err) {
      handleError(err, 'createGroup')
      if (createdId) {
        const { error: cErr } = await supabase.from('chat_conversations').delete().eq('id', createdId)
        if (cErr) handleError(cErr, 'createGroup:cleanup')
      }
      throw mapGroupError(err, 'Kikundi hakikuweza kuundwa. Jaribu tena.')
    }
  },

  /* ── Settings za kikundi (chanzo kimoja — M1) ─────────────── */
  async getGroupSettings(convId) {
    if (!isSupabaseLive || !supabase) return null
    const { data, error } = await supabase
      .from('chat_group_settings')
      .select('*')
      .eq('conversation_id', convId)
      .maybeSingle()
    if (error) { handleError(error, 'getGroupSettings'); return null }
    if (!data) return null
    const model = rowToSettings(data)
    return {
      ...model,
      dpPath: data.dp_path,
      coverPath: data.cover_path,
      dpUrl: await groupMediaUrl(data.dp_path),
      coverUrl: await groupMediaUrl(data.cover_path),
    }
  },

  async updateGroupSettings(convId, patch = {}) {
    await requireUser('updateGroupSettings')
    const row = settingsToRow(patch)
    if (Object.keys(row).length === 0) {
      const e = new Error('Hakuna mabadiliko yaliyotolewa.')
      e.code = 'validation'
      throw e
    }
    try {
      const { data, error } = await supabase
        .from('chat_group_settings')
        .update(row)
        .eq('conversation_id', convId)
        .select('*')
        .single()
      if (error) throw error
      const model = rowToSettings(data)
      return {
        ...model,
        dpPath: data.dp_path,
        coverPath: data.cover_path,
        dpUrl: await groupMediaUrl(data.dp_path),
        coverUrl: await groupMediaUrl(data.cover_path),
      }
    } catch (err) {
      handleError(err, 'updateGroupSettings')
      throw mapGroupError(err, 'Mabadiliko hayakuhifadhiwa. Jaribu tena.')
    }
  },

  /* ── Wanachama, roles na ruhusa (M2) — DB ndiyo mamlaka ya mwisho ──
     UI hutumia mirror ya JS (`src/config/groupPermissions.js`) kuficha/kuzima
     visivyoruhusiwa; kila kitendo halisi kinapita RPC/RLS. */
  async getGroupMembers(convId) {
    if (!isSupabaseLive || !supabase) return []
    const { user } = await requireUser('getGroupMembers')
    const { data, error } = await supabase
      .from('chat_participants')
      .select('user_id, role, status, permissions, joined_at')
      .eq('conversation_id', convId)
      .order('joined_at', { ascending: true })
    if (error) throw parseSupabaseError(error, 'getGroupMembers')
    const ids = [...new Set((data || []).map((r) => r.user_id))]
    let names = {}
    if (ids.length) {
      const { data: rows, error: profileErr } = await supabase
        .from('profiles')
        .select('user_id, username, display_name')
        .in('user_id', ids)
      if (profileErr) throw parseSupabaseError(profileErr, 'getGroupMembers.profiles')
      names = Object.fromEntries((rows || []).map((pr) => [pr.user_id, pr.display_name || pr.username || null]))
    }
    return (data || []).map((r) => ({
      userId: r.user_id,
      name: names[r.user_id] || null,
      role: r.role || 'member',
      status: r.status || 'active',
      permissions: Array.isArray(r.permissions) ? r.permissions : null,
      joinedAt: r.joined_at,
      isMe: r.user_id === user.id,
    }))
  },

  /** Ukaguzi wa ruhusa dhidi ya DB (mamlaka ya mwisho). */
  async groupCan(convId, action) {
    if (!isSupabaseLive || !supabase) return false
    const { user } = await requireUser('groupCan')
    const { data, error } = await supabase.rpc('chat_group_can', {
      p_conversation_id: convId,
      p_user_id: user.id,
      p_action: action,
    })
    if (error) { handleError(error, 'groupCan'); return false }
    return data === true
  },

  async groupAddMember(convId, userId) {
    await requireUser('groupAddMember')
    return callGroupRpc('chat_group_add_member', { p_conversation_id: convId, p_user_id: userId }, 'Mwanachama hakuongezwa. Jaribu tena.')
  },

  /** patch = { role?, status?, permissions? } — `permissions` array = grants;
      kuacha `permissions` bila kutaja = hakuna mabadiliko ya grants. */
  async groupSetMember(convId, userId, patch = {}) {
    await requireUser('groupSetMember')
    const params = {
      p_conversation_id: convId,
      p_user_id: userId,
      p_role: patch.role ?? null,
      p_status: patch.status ?? null,
    }
    if (Array.isArray(patch.permissions)) params.p_permissions = patch.permissions
    return callGroupRpc('chat_group_set_member', params, 'Mabadiliko hayakuhifadhiwa. Jaribu tena.')
  },

  async groupJoin(convId) {
    await requireUser('groupJoin')
    return callGroupRpc('chat_group_join', { p_conversation_id: convId }, 'Kujiunga hakukufanikiwa. Jaribu tena.')
  },

  async groupLeave(convId) {
    await requireUser('groupLeave')
    return callGroupRpc('chat_group_leave', { p_conversation_id: convId }, 'Kuondoka hakukufanikiwa. Jaribu tena.')
  },

  async groupTransferOwnership(convId, newOwnerId) {
    await requireUser('groupTransferOwnership')
    return callGroupRpc(
      'chat_group_transfer_ownership',
      { p_conversation_id: convId, p_new_owner_id: newOwnerId },
      'Kuhamisha umiliki hakukufanikiwa. Jaribu tena.',
    )
  },

  // PORT 2026-11-28: kutoka fix branch — inatumia message_reactions (migration 062)
  /* ── WRITE: React to a message (Phase 4) ──────────────────────
     Real implementation against message_reactions (migration 045).
     Was previously a hard NOT_IMPLEMENTED throw in live mode; only the
     mock "worked", so reactions were never functional for a real user.

     Reactions are returned as counts plus the caller's own choice, which
     is what a pill UI needs. Nothing is optimistically invented: the
     returned numbers come from the rows the database just gave us.
     ───────────────────────────────────────────────────────────── */
  async reactToMessage(conversationId, messageId, reaction = 'heart') {
    const { user } = await requireUser('Kuguswa ujumbe')
    if (!conversationId) throw new Error('Mazungumzo hayajachaguliwa.')
    if (!messageId) throw new Error('Ujumbe haujulikani.')

    const ALLOWED = ['like', 'heart', 'clap', 'fire', 'laugh', 'sad']
    if (!ALLOWED.includes(reaction)) {
      throw new Error(`Hisia "${reaction}" haijulikani.`)
    }

    // Confirm the message is in this conversation, so a caller cannot react
    // across conversations by passing a foreign message id. RLS also refuses
    // it, but the error is clearer here.
    const { data: message, error: msgErr } = await supabase
      .from('chat_messages')
      .select('id, conversation_id')
      .eq('id', messageId)
      .maybeSingle()
    if (msgErr) throw new Error(`Ujumbe haujapakiwa: ${msgErr.message}`)
    if (!message || message.conversation_id !== conversationId) {
      throw new Error('Ujumbe huu haupo kwenye mazungumzo haya.')
    }

    // Toggle: reacting with the same emoji again removes the reaction.
    // Reacting with a different emoji replaces it (the primary key is
    // (message_id, user_id), so there is exactly one row per user).
    const { data: existing, error: readErr } = await supabase
      .from('message_reactions')
      .select('emoji')
      .eq('message_id', messageId)
      .eq('user_id', user.id)
      .maybeSingle()
    if (readErr) throw new Error(`Hisia hazijapakiwa: ${readErr.message}`)

    if (existing && existing.emoji === reaction) {
      const { error } = await supabase
        .from('message_reactions')
        .delete()
        .eq('message_id', messageId)
        .eq('user_id', user.id)
      if (error) throw new Error(`Hisia haikubadilishwa: ${error.message}`)
    } else if (existing) {
      const { error } = await supabase
        .from('message_reactions')
        .update({ emoji: reaction })
        .eq('message_id', messageId)
        .eq('user_id', user.id)
      if (error) throw new Error(`Hisia haikubadilishwa: ${error.message}`)
    } else {
      const { error } = await supabase
        .from('message_reactions')
        .insert({ message_id: messageId, user_id: user.id, emoji: reaction })
      if (error) throw new Error(`Hisia haikuwekwa: ${error.message}`)
    }

    return this.listMessageReactions(messageId)
  },

  /* ── READ: reactions for one message ───────────────────────── */
  async listMessageReactions(messageId) {
    const { user } = await requireUser('Kusoma hisia')
    const { data, error } = await supabase
      .from('message_reactions')
      .select('emoji, user_id')
      .eq('message_id', messageId)
    if (error) throw new Error(`Hisia hazijapakiwa: ${error.message}`)

    const counts = {}
    let mine = null
    for (const row of data || []) {
      counts[row.emoji] = (counts[row.emoji] || 0) + 1
      if (row.user_id === user.id) mine = row.emoji
    }
    return { messageId, counts, mine }
  },

  /* ── READ: reactions for a whole thread (one query) ───────────
     Avoids an N+1 of one reaction query per message.
     ───────────────────────────────────────────────────────────── */
  async listThreadReactions(conversationId) {
    const { user } = await requireUser('Kusoma hisia')
    const { data: msgs, error: mErr } = await supabase
      .from('chat_messages')
      .select('id')
      .eq('conversation_id', conversationId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(50)
    if (mErr) throw new Error(`Ujumbe haujapakiwa: ${mErr.message}`)

    const ids = (msgs || []).map((m) => m.id)
    if (ids.length === 0) return {}

    const { data, error } = await supabase
      .from('message_reactions')
      .select('message_id, emoji, user_id')
      .in('message_id', ids)
    if (error) throw new Error(`Hisia hazijapakiwa: ${error.message}`)

    const byMessage = {}
    for (const row of data || []) {
      const entry = byMessage[row.message_id] || { counts: {}, mine: null }
      entry.counts[row.emoji] = (entry.counts[row.emoji] || 0) + 1
      if (row.user_id === user.id) entry.mine = row.emoji
      byMessage[row.message_id] = entry
    }
    return byMessage
  },

  /* ── WRITE: Resolve media ───────────────────────────────────
     Uchaguzi wa njia ya media (data sasa / subiri Wi-Fi / mesh) unahitaji
     foleni ya upakiaji ya kifaa — bado haijaunganishwa kwenye live. Kosa
     la wazi badala ya "resolved:true" ya uongo. */
  async resolveMedia(convId, msgId, choice) {
    throw notImplemented(
      'resolveMedia',
      'Kuchagua njia ya kutuma media bado hakupatikana kwenye live. Ujumbe wa media hutumwa moja kwa moja kupitia mtandao.',
    )
  },

  /* ── Hali ya kutuma (route/state) ──────────────────────────
     Hii ni hali ya UPANDE WA MTUMAJI (njia iliyotumika: internet/relay/mesh),
     inayohesabiwa na chatService baada ya ujumbe KUHIFADHIWA kwenye DB.
     Haidai "delivered/read" ya mpokeaji — risiti za mpokeaji hazijatekelezwa
     kwenye live (persisted:false inaonyesha hilo wazi). */
  async setMessageState(convId, msgId, patch = {}) {
    return { msgId, ...patch, persisted: false }
  },

  /* ── WRITE: Create media message ──────────────────────────── */
  async createMediaMessage(convId, media = {}) {
    if (media?.file) {
      return this.attachMedia(convId, { file: media.file, text: media.caption || media.text || '' })
    }
    const allowedTypes = new Set(['image', 'video', 'audio', 'file'])
    const mediaType = media?.type || media?.mediaType || 'image'
    const mediaUrl = typeof media?.url === 'string' ? media.url.trim() : ''
    if (!convId) throw new ValidationError('Mazungumzo hayajachaguliwa.')
    if (!allowedTypes.has(mediaType)) throw new ValidationError('Aina ya media haikubaliki.')
    if (!mediaUrl) throw new ValidationError('URL ya media au faili inahitajika.')
    const { user } = await requireUser('Kutuma media')
    const { data: participation, error: pErr } = await supabase
      .from('chat_participants')
      .select('user_id')
      .eq('conversation_id', convId)
      .eq('user_id', user.id)
      .eq('status', 'active')
      .maybeSingle()
    if (pErr) throw parseSupabaseError(pErr, 'createMediaMessage.membership')
    if (!participation) throw new Error('Huna ruhusa ya kutuma kwenye mazungumzo haya.')
    const caption = String(media.caption ?? media.text ?? '').trim()
    const { data: message, error } = await supabase
      .from('chat_messages')
      .insert({
        conversation_id: convId,
        sender_id: user.id,
        text: caption || null,
        media_url: mediaUrl,
        media_type: mediaType,
      })
      .select('id, text, sender_id, media_url, media_type, reply_to_id, created_at, client_id')
      .single()
    if (error) throw parseSupabaseError(error, 'createMediaMessage')
    if (!message?.id) throw new Error('Server haikuthibitisha ujumbe wa media.')
    const ui = toUiMessage(message, user.id)
    return { ...ui, mediaPath: mediaUrl, mediaUrl: await this.resolveMediaUrl(mediaUrl) }
  },

  /* ── WRITE: Attach media ──────────────────────────────────── */
  /* Kuambatisha faili HALISI (live): thibitisha → pakia kwenye bucket ya
     PRIVATE '<conv>/<uuid>.<ext>' → hifadhi ujumbe → rudisha ujumbe na
     signed URL. Ukaguzi unatangulia upload ili faili lisilokubalika lisitumie
     data ya mtumiaji. Ujumbe ukishindwa kuhifadhiwa, faili linaondolewa.
     (Imehamishwa kutoka fix branch 046; path inakubaliwa na CHECK ya 066.) */
  async attachMedia(convId, media = {}) {
    const file = media.file || null
    if (!convId) throw new Error('Mazungumzo hayajachaguliwa.')
    if (!file) throw new Error('Chagua faili la kushirikisha.')
    if (!isSupabaseLive || !supabase) throw new Error('Supabase haijaunganishwa — faili halikutumwa.')
    const { validateChatMediaFile, CHAT_MEDIA_BUCKET } = await import('../../utils/chatMedia.js')
    const details = validateChatMediaFile(file)
    const { user } = await requireUser('Kutuma faili')

    const { data: participation, error: pErr } = await supabase
      .from('chat_participants')
      .select('user_id')
      .eq('conversation_id', convId)
      .eq('user_id', user.id)
      .eq('status', 'active')
      .maybeSingle()
    if (pErr) throw new Error(`Ruhusa ya mazungumzo haijathibitishwa: ${pErr.message}`)
    if (!participation) throw new Error('Huna ruhusa ya kutuma kwenye mazungumzo haya.')

    const uuid = typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : (await import('../../utils/transmissionProtocol.js')).generateUUID()
    const path = `${convId}/${uuid}.${details.extension}`
    const { error: upErr } = await supabase.storage
      .from(CHAT_MEDIA_BUCKET)
      .upload(path, file, { contentType: details.mimeType, upsert: false })
    if (upErr) throw new Error(`Faili halikupakiwa: ${upErr.message}`)

    const caption = media.text ? String(media.text).trim() : ''
    const { data: message, error } = await supabase
      .from('chat_messages')
      .insert({
        conversation_id: convId,
        sender_id: user.id,
        text: caption || null,
        media_url: path,
        media_type: details.mediaType,
        reply_to_id: media.replyToId || null,
      })
      .select('id, text, sender_id, media_url, media_type, reply_to_id, created_at')
      .single()
    if (error) {
      try { await supabase.storage.from(CHAT_MEDIA_BUCKET).remove([path]) } catch { /* orphan; logged below */ }
      throw new Error(`Ujumbe haukuhifadhiwa: ${error.message}`)
    }
    const ui = toUiMessage(message, user.id)
    return { ...ui, mediaPath: message.media_url, mediaUrl: await this.resolveMediaUrl(message.media_url) }
  },

  /* Path ya bucket ya PRIVATE → signed URL ya muda mfupi (null kama hairuhusiwi/haipo). */
  async resolveMediaUrl(path, expiresIn = 3600) {
    if (!path || !isSupabaseLive || !supabase) return null
    if (/^https?:\/\//.test(path)) return path
    const { CHAT_MEDIA_BUCKET } = await import('../../utils/chatMedia.js')
    const { data, error } = await supabase.storage.from(CHAT_MEDIA_BUCKET).createSignedUrl(path, expiresIn)
    if (error) return null
    return data?.signedUrl || null
  },

  /* Ongeza signed URL kwa ujumbe wenye media pekee (ujumbe wa maandishi haugharimu kitu). */
  async withResolvedMedia(messages) {
    if (!Array.isArray(messages) || !messages.length) return messages || []
    return Promise.all(messages.map(async (m) => {
      if (!m.mediaUrl) return m
      return { ...m, mediaPath: m.mediaUrl, mediaUrl: await this.resolveMediaUrl(m.mediaUrl) }
    }))
  },


  /* ── READ: Lookup phone number ────────────────────────────── */
  async lookupNumber(number = '') {
    const digits = String(number).replace(/\D/g, '')
    if (!digits || !isSupabaseLive || !supabase) return []
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('user_id, username, display_name, avatar_tone')
        .or(`username.ilike.%${digits}%,display_name.ilike.%${digits}%`)
        .is('deleted_at', null)
        .limit(5)
      if (error) throw error

      return (data || []).map(p => ({
        accountId: p.user_id,
        name: p.display_name || p.username,
        handle: `@${p.username}`,
        avatarTone: p.avatar_tone || 'green',
      }))
    } catch (err) {
      throw parseSupabaseError(err, 'lookupNumber')
    }
  },

  /* ── Missing methods from live method coverage ───────────────── */

  async listGroupsForParent() {
    if (!isSupabaseLive || !supabase) return []
    throw notImplemented(
      'listGroupsForParent',
      'Kikundi cha jumuiya hakiwezi kuunganishwa: schema ya spaces haina aina ya group au uhusiano uliodumu wa parent.',
    )
  },

  /* ── WRITE: Ripoti akaunti → jedwali la reports (RLS: reporter = mimi) ── */
  async reportAccount(accountId, reason = 'other', details = '') {
    if (!accountId) throw new ValidationError('Akaunti haijulikani.', { accountId })
    const { user } = await requireUser('Kuripoti')
    const REASONS = ['spam', 'harassment', 'hate_speech', 'violence', 'misinformation', 'inappropriate', 'other']
    const safeReason = REASONS.includes(reason) ? reason : 'other'
    const note = String(details || (safeReason !== reason && reason ? reason : '')).slice(0, 1000) || null
    const { error } = await supabase
      .from('reports')
      .insert({
        reporter_id: user.id,
        target_type: 'profile',
        target_id: accountId,
        reason: safeReason,
        details: note,
      })
    if (error) throw parseSupabaseError(error, 'reportAccount')
    return { ok: true, accountId, reason: safeReason }
  },

  /* ── WRITE: Hifadhi ujumbe kwenye kifaa (IndexedDB) ─────────
     Nakala halisi ya ujumbe inaandikwa kwenye hifadhi ya kifaa ili isomeke
     bila mtandao. Haibadilishi chochote kwenye server. */
  async saveMessageOffline(convId, msgId) {
    if (!convId || !msgId) throw new ValidationError('Ujumbe haujulikani.', { convId, msgId })
    const { user } = await requireUser('Kuhifadhi ujumbe')
    const { data: row, error } = await supabase
      .from('chat_messages')
      .select('*')
      .eq('id', msgId)
      .eq('conversation_id', convId)
      .maybeSingle()
    if (error) throw parseSupabaseError(error, 'saveMessageOffline')
    if (!row) throw new Error('Ujumbe haukupatikana au huna ruhusa ya kuusoma.')
    try {
      await localMessages.put({
        ...toUiMessage(row, user.id),
        id: row.id,
        conversationId: convId,
        createdAt: row.created_at,
        savedOffline: true,
        savedAt: new Date().toISOString(),
      })
    } catch (cause) {
      const err = new Error('Hifadhi ya kifaa (IndexedDB) haipatikani — ujumbe haukuhifadhiwa.')
      err.code = 'DEVICE_STORAGE_UNAVAILABLE'
      err.cause = cause
      throw err
    }
    return { convId, msgId, savedOffline: true, scope: 'device' }
  },
}
