// ══════════════════════════════════════════════════════════════
// PASIHAI — APPLICATION SERVICE: CHAT
//
// MFUMO MMOJA wa mawasiliano:
//   Direct Conversation · Group Conversation
//   (+ parentContext: community/hub = metadata ya kikundi)
//
// Hali za mtandao ZINATOKA kwa safu ya mfumo iliyopo (systemService):
//   ONLINE · LOCAL · WAITING_SYNC · SYNCED · OFFLINE
// Media inaheshimu sera ya Internet Relay: HAIBEBI faili —
// hatubadili kwenda internet kimya kimya (hakuna silent fallback).
// ══════════════════════════════════════════════════════════════

import { chatRepository, identityRepository, systemRepository, spacesRepository, REPOSITORY_MODE } from '../data/repositories/index.js'
import { systemService } from './systemService.js'
import { contactsService } from './contactsService.js'
import {
  GROUP_ANNOUNCEMENT_SENDERS,
  GROUP_DESCRIPTION_MAX,
  GROUP_JOIN_LABELS,
  GROUP_JOIN_METHODS,
  GROUP_LOCATION_VISIBILITY,
  GROUP_NAME_MAX,
  GROUP_PRIVACY,
  GROUP_RULES_MAX,
  GROUP_SLOW_MODE,
  GROUP_TEXT_MAX,
  GROUP_WHO_CAN_ADD,
  GROUP_WHO_CAN_REPLY,
  GROUP_WHO_CAN_REACT,
  groupMemberLimit,
  isGroupType,
} from '../config/groupLimits.js'
import { normalizeDraftSettings } from '../data/repositories/groupSettingsShape.js'
import { initMemberNotifPrefs, readMemberNotifPrefs, writeMemberNotifPrefs } from '../data/groupMemberPrefs.js'
import { GROUP_GRANTABLE_ACTIONS, groupRoleMax } from '../config/groupPermissions.js'
import { evaluateContentPost, evaluateGroupPermission, evaluateSensitiveContent, normalizeGovernance } from '../config/groupGovernance.js'
import { groupGovernanceService } from './groupGovernanceService.js'
import { getCurrentSession } from '../lib/supabaseClient.js'

/* ── Ufafanuzi wa hali za ujumbe (state vocabulary) ───────── */

/* Kila hali: label (kamili) · short (chip) · tone (rangi) · tick (alama).
   MUHIMU — dhana mbili TOFAUTI zinazoheshimiwa kila wakati:
     (1) HALI ya uwasilishaji  : queued/sent/delivered/read/failed…
     (2) NJIA ya usafirishaji  : internet/relay/mesh/local (angalia ROUTES)
   `synced` na `relayed` ni hali za safu/njia ZENYEWE — HAZIMAANISHI
   kuwa mpokeaji amepokea. Risiti (`delivered`/`read`) zinatoka kwa
   mpokeaji; hazipo kwenye mfumo halisi bado (tazama audit ya delivery). */
const MESSAGE_STATES = {
  sending: { label: 'Inatuma…', short: 'Inatuma', tone: 'quiet', tick: 'pending' },
  sent: { label: 'Imetumwa (imekubaliwa na mfumo wangu)', short: 'Imetumwa', tone: 'quiet', tick: 'sent' },
  synced: { label: 'Imesawazishwa (safu ya mfumo — si risiti ya mpokeaji)', short: 'Imesawazishwa', tone: 'ok', tick: 'sent' },
  relayed: { label: 'Imepitishwa kwa Internet Relay (maandishi mafupi pekee)', short: 'Relay', tone: 'ok', tick: 'sent' },
  delivered: { label: 'Imefika kwa kifaa cha mpokeaji', short: 'Imefika', tone: 'ok', tick: 'delivered' },
  read: { label: 'Imesomwa na mpokeaji', short: 'Imesomwa', tone: 'blue', tick: 'read' },
  waiting: { label: 'Waiting for sync (upo kwenye foleni ya kutuma)', short: 'Foleni', tone: 'gold', tick: 'pending' },
  local: { label: 'Local Mesh (kupitia ukaribu)', short: 'Mesh', tone: 'blue', tick: 'pending' },
  vault: { label: 'Imehifadhiwa (Offline Vault)', short: 'Vault', tone: 'quiet', tick: 'pending' },
  'blocked-media': { label: 'Inasubiri Wi-Fi au Data Kamili', short: 'Inasubiri Wi-Fi', tone: 'gold', tick: 'pending' },
  'waiting-wifi': { label: 'Inasubiri Wi-Fi · imehifadhiwa', short: 'Inasubiri Wi-Fi', tone: 'gold', tick: 'pending' },
  'waiting-data': { label: 'Inatumwa kwa Data yako', short: 'Data yako', tone: 'blue', tick: 'pending' },
  retrying: { label: 'Inajaribu tena', short: 'Inajaribu', tone: 'gold', tick: 'retry' },
  failed: { label: 'Imeshindwa kutumwa', short: 'Imeshindwa', tone: 'red', tick: 'failed' },
  expired: { label: 'Imeisha muda kwenye foleni (TTL)', short: 'Imeisha muda', tone: 'quiet', tick: 'expired' },
}

/* ── Kikundi halisi (identity join) ─────────────────────────── */

const DEMO_MEMBERS = [
  { id: 'kelvin', name: 'Dr. Kelvin', role: 'Msimamizi', tone: 'blue' },
  { id: 'sarah', name: 'Sarah', role: 'Mwanafunzi', tone: 'green' },
  { id: 'juma', name: 'Juma Rashid', role: 'Kiongozi', tone: 'clay' },
  { id: 'asha', name: 'Asha Mussa', role: 'Rafiki', tone: 'gold' },
]

async function withMembers(item) {
  if (item.type !== 'group') {
    const account = REPOSITORY_MODE === 'supabase'
      ? item.participants?.find((participant) => participant.id === item.accountId) || null
      : item.accountId ? await identityRepository.getUser(item.accountId).catch(() => null) : null
    return {
      ...item,
      account,
      title: account?.name || item.title || 'Mazungumzo',
      avatarTone: account?.avatarTone || 'green',
    }
  }
  // Group: use real participant data if available, otherwise demo fallback
  const members = item.participants || []
  const count = item.members > 40 ? 4 : 3
  if (members.length > 0) {
    const memberPreview = members.slice(0, count).map(p => ({
      id: p.id,
      name: p.name,
      role: p.id === item.createdBy ? 'Admin' : 'Member',
      tone: p.avatarTone || 'green',
    }))
    return { ...item, memberPreview }
  }
  return { ...item, memberPreview: REPOSITORY_MODE === 'supabase' ? [] : DEMO_MEMBERS.slice(0, count) }
}

async function requireChatOwner() {
  const ownerId = (await getCurrentSession())?.user?.id
  if (!ownerId) throw new Error('Ingia tena ili kutumia Chat.')
  return ownerId
}

function pendingMessage(row) {
  const state = row.status === 'failed' ? 'failed' : row.status === 'sending' ? 'sending' : 'waiting'
  return {
    id: `pending-${row.idempotencyKey}`,
    clientId: row.idempotencyKey,
    from: 'me',
    kind: 'text',
    text: row.payload.text,
    replyToId: row.payload.replyToId || null,
    createdAt: row.createdAt,
    state,
    route: 'local',
    stateInfo: MESSAGE_STATES[state],
    queued: true,
    lastError: row.lastError || null,
  }
}

async function mergePendingMessages(messages, ownerId, convId) {
  if (!ownerId) return messages
  const { outboxManager, STATUS } = await import('../utils/outboxManager.js')
  const confirmed = new Set(messages.filter((m) => m.from === 'me' && m.clientId).map((m) => m.clientId))
  const rows = await outboxManager.getQueue({ type: 'sendChatMessage', ownerId }).catch(() => [])
  const pending = rows.filter((row) => row.ownerId === ownerId && row.payload?.convId === convId &&
    row.idempotencyKey && !confirmed.has(row.idempotencyKey) &&
    [STATUS.PENDING, STATUS.SENDING, STATUS.FAILED].includes(row.status))
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
    .map(pendingMessage)
  return [...messages, ...pending]
}

async function readLiveChat(ownerId, scope, load) {
  const key = `chat:${ownerId}:${scope}`
  const { metadata } = await import('../utils/localDatabase.js')
  let value
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw Object.assign(new Error('Hakuna mtandao.'), { code: 'NETWORK' })
    }
    value = await load()
  } catch (err) {
    if (err?.code !== 'NETWORK') throw err
    const cached = await metadata.get(key).catch(() => null)
    if (!cached) throw err
    return cached.value
  }
  if (await requireChatOwner() !== ownerId) throw new Error('Akaunti imebadilika. Fungua Chat tena.')
  if (value == null) await metadata.delete(key).catch(() => {})
  else await metadata.put({ key, value }).catch(() => {})
  return value
}

/* ── Service ────────────────────────────────────────────────── */

/* ── Validation ya uundaji wa kikundi (§5) ─────────────────────
   Kanuni zinalingana na CHECK constraints za migration 033 — UI na
   backend (mock|live|DB trigger) zinasimama kwenye kanuni ILEILE. */
function validateGroupDraftImpl(draft = {}) {
  const errors = {}
  const name = String(draft.name || '').trim()
  if (!name) errors.name = 'Jina la kikundi linahitajika.'
  else if (name.length > GROUP_NAME_MAX) errors.name = `Jina lisiwe zaidi ya herufi ${GROUP_NAME_MAX}.`

  const type = draft.type || 'normal'
  if (!isGroupType(type)) errors.type = 'Aina ya kikundi si sahihi.'
  if (!GROUP_PRIVACY.includes(draft.privacy || 'private')) errors.privacy = 'Chagua Public au Private.'
  if (!GROUP_JOIN_METHODS.includes(draft.joinMethod || 'request')) errors.joinMethod = 'Chagua njia ya kujiunga.'
  if (!GROUP_WHO_CAN_ADD.includes(draft.whoCanAdd || 'owner_admins')) errors.whoCanAdd = 'Chagua nani anaweza kuongeza wanachama.'
  if (!GROUP_WHO_CAN_REPLY.includes(draft.whoCanReply || 'all')) errors.whoCanReply = 'Chagua nani anaweza kujibu.'
  if (!GROUP_WHO_CAN_REACT.includes(draft.whoCanReact || 'all')) errors.whoCanReact = 'Chagua nani anaweza kutumia reactions.'
  if (!GROUP_ANNOUNCEMENT_SENDERS.includes(draft.announcementSenders || 'owner_admins')) {
    errors.announcementSenders = 'Chagua nani anatuma matangazo.'
  }
  if (!GROUP_LOCATION_VISIBILITY.includes(draft.locationVisibility || 'hidden')) {
    errors.locationVisibility = 'Chagua kiwango cha mahali kinachoonekana.'
  }
  const slow = Number(draft.slowModeSeconds ?? 0)
  if (!GROUP_SLOW_MODE.includes(slow)) errors.slowModeSeconds = 'Kipindi cha slow mode si sahihi.'

  const desc = String(draft.description || '').trim()
  if (desc.length > GROUP_DESCRIPTION_MAX) errors.description = `Maelezo mafupi yasizidi herufi ${GROUP_DESCRIPTION_MAX}.`
  for (const [field, label] of [
    ['purpose', 'Madhumuni'],
    ['goals', 'Malengo'],
    ['procedures', 'Taratibu'],
    ['warnings', 'Maonyo'],
    ['consequences', 'Matokeo ya ukiukaji'],
  ]) {
    if (String(draft[field] || '').trim().length > GROUP_TEXT_MAX) errors[field] = `${label} yasizidi herufi ${GROUP_TEXT_MAX}.`
  }
  if (String(draft.rules || '').trim().length > GROUP_RULES_MAX) errors.rules = `Sheria zisizidi herufi ${GROUP_RULES_MAX}.`

  const members = Array.isArray(draft.members) ? draft.members : []
  if (members.length === 0) errors.members = 'Chagua angalau contact mmoja.'
  const limit = groupMemberLimit(type)
  if (members.length + 1 > limit) errors.members = `Kikomo cha wanachama kwa aina hii ni ${limit} (wewe unahesabiwa).`

  return { ok: Object.keys(errors).length === 0, errors }
}

/* ── Ruhusa ya kuongeza wanachama (§2·§4) ───────────────────────
   Chanzo KILEKILE cha watu kinachotumiwa na picker (getPhoneBook /
   getNewChat): kikundi hakiwezi kuongezewa mtu ambaye hayupo kwenye
   orodha hiyo. Hapa ni ulinzi wa service layer; ulinzi wa DB/RLS kwa
   ruhusa za kila kitendo ni M2 (unahitaji idhini — haujagusa policies). */
async function assertMembersAllowedImpl(memberIds = []) {
  const ids = [...new Set(memberIds.filter(Boolean))]
  if (!ids.length) return
  const book = await chatRepository.getPhoneBook()
  /* Kontakti inaweza kuwasilishwa kwa `accountId` (weka live) au `id` ya
     orodha (mock/demo) — zote ni watu WALEWALE wa chanzo kimoja. Watu
     wasio na akaunti (accountId null) hawawezi kuwa wanachama. */
  const allowed = new Set()
  for (const c of book || []) {
    if (!c.accountId) continue
    allowed.add(c.accountId)
    if (c.id) allowed.add(c.id)
  }
  const notAllowed = ids.filter((id) => !allowed.has(id))
  if (notAllowed.length) {
    const e = new Error(
      notAllowed.length === 1
        ? 'Mtu uliyemchagua hayupo kwenye contacts zako — hawezi kuongezwa kwenye kikundi.'
        : `Watu ${notAllowed.length} uliowachagua hawapo kwenye contacts zako — hawawezi kuongezwa.`,
    )
    e.code = 'member_not_allowed'
    e.notAllowed = notAllowed
    throw e
  }
}

/* ── Kuzuia double submission (§2) ──────────────────────────────
   Ombi LILELILE linalorudiwa wakati mmoja linarudisha ahadi ILEILE —
   kikundi kimoja, si mawili. Baada ya kumaliza, kikundi kingine cha
   jina lilelile bado kinaweza kuundwa kwa kawaida. */
let inflightGroupCreate = null
const completedGroupCreates = new Map()

function groupCreateKey(payload = {}) {
  const members = [...(payload.members || [])].map(String).sort().join(',')
  return JSON.stringify({
    n: String(payload.name || '').trim(),
    t: payload.type || 'normal',
    m: members,
    dp: !!payload.files?.dp,
    cv: !!payload.files?.cover,
  })
}


async function assertParentCommunity(spaceId) {
  const space = await spacesRepository.getSpace('community', spaceId)
  if (!space) {
    const e = new Error('Jumuiya ya mzazi haipatikani.')
    e.code = 'invalid_parent'
    throw e
  }
  const team = space.team || space.people?.team || []
  const role = team.find((t) => t.userId === 'me' || t.id === 'me')?.role
  /* Mwanachama aliyejiunga, Owner, au Admin — si mgeni.
     Hii inalingana na metadata ya parent iliyokuwepo (smoke N19)
     na bado inakataa ID isiyo halali au jumuiya usiyo mwanachama. */
  const allowed =
    space.owned === true ||
    space.joined === true ||
    space.membership?.owned === true ||
    space.membership?.joined === true ||
    space.canManage === true ||
    role === 'Owner' ||
    role === 'Admin'
  if (!allowed) {
    const e = new Error('Huna ruhusa ya kuunda kikundi katika jumuiya hii.')
    e.code = 'forbidden'
    throw e
  }
}

export const chatService = {
  /* ── Inbox: orodha + hali ya mfumo ───────────────────────── */
  async getInbox(filter = 'zote') {
    const live = REPOSITORY_MODE === 'supabase'
    const ownerId = live ? await requireChatOwner() : null
    const loadConversations = () => Promise.all([chatRepository.listConversations(), chatRepository.listArchived()])
    const [[conversations, archived], filters, connection, brief] = await Promise.all([
      live ? readLiveChat(ownerId, 'inbox', loadConversations) : loadConversations(),
      chatRepository.getFilters(),
      systemRepository.getConnection(),
      systemService.getDataSavedBrief(),
    ])

    /* Archived: haziondoki kwenye orodha kuu (zinapatikana kupitia panel ya Archived).
       Hazifutwi, na kuziweka archived hakutoki kwenye kikundi. */
    const archivedIds = new Set(archived.map((c) => c.id))
    const list = await Promise.all(conversations.filter((c) => !archivedIds.has(c.id)).map(withMembers))
    if (live && await requireChatOwner() !== ownerId) throw new Error('Akaunti imebadilika. Fungua Chat tena.')
    const filtered =
      filter === 'direct'
        ? list.filter((c) => c.type === 'direct')
        : filter === 'vikundi'
          ? list.filter((c) => c.type === 'group')
          : filter === 'haijasomwa'
            ? list.filter((c) => c.unread > 0)
            : list

    return {
      filters,
      activeFilter: filter,
      conversations: filtered,
      counts: {
        zote: list.length,
        direct: list.filter((c) => c.type === 'direct').length,
        vikundi: list.filter((c) => c.type === 'group').length,
        haijasomwa: list.filter((c) => c.unread > 0).length,
        unreadTotal: list.reduce((n, c) => n + (c.unread || 0), 0),
      },
      system: {
        state: connection.state,
        label: connection.label,
        detail: connection.detail,
        transport: connection.transport,
        dataSaved: brief.total,
      },
    }
  },

  /* ── Thread: conversation + messages + hali ─────────────── */
  async getThread(convId) {
    const live = REPOSITORY_MODE === 'supabase'
    const ownerId = live ? await requireChatOwner() : null
    const [conversation, mockMessages, connection, relay, transports] = await Promise.all([
      live
        ? readLiveChat(ownerId, `thread:${convId}`, () => chatRepository.getConversation(convId))
        : chatRepository.getConversation(convId),
      live ? undefined : chatRepository.listMessages(convId),
      systemRepository.getConnection(),
      systemRepository.getInternetRelay(),
      systemRepository.getTransports(),
    ])
    if (!conversation) return null

    const messages = await mergePendingMessages(live ? conversation.messages || [] : mockMessages, ownerId, convId)
    const decoratedConversation = await withMembers(live ? { ...conversation, messages } : conversation)
    if (live && await requireChatOwner() !== ownerId) throw new Error('Akaunti imebadilika. Fungua mazungumzo tena.')
    const localMeshUp = transports.some((t) => t.scope === 'local' && t.available)

    return {
      conversation: decoratedConversation,
      messages: messages.map((m) => {
        const info = MESSAGE_STATES[m.state] || MESSAGE_STATES.sent
        /* Risiti (kama ipo): inaonyesha kile kinachojulikana kwa hakika.
           `receipt.simulated = true` = risiti ya MAJARIBIO (mock) — UI
           inaitangaza waziwazi, haijafichwa kama data halisi. */
        return {
          ...m,
          stateInfo: info,
          tick: info.tick,
          receipt: m.receipt || null,
        }
      }),
      system: {
        state: connection.state,
        label: connection.label,
        detail: connection.detail,
        localMeshUp,
        relayEnabled: relay.enabled,
        relayReached: relay.reached,
        relayDetail: relay.detail,
      },
      /* Nota ya sera — inaonekana kwenye thread pale inapohitajika */
      policyNote: !localMeshUp && !relay.enabled ? 'Internet Relay imezimwa · Local Mesh haipo karibu' : '',
    }
  },

  /* ── Tuma ujumbe: hali inatoka kwa safu ya mfumo ────────── */
  async sendMessage(convId, payload = {}) {
    const live = REPOSITORY_MODE === 'supabase'
    const ownerId = live ? await requireChatOwner() : null
    const text = String(payload.text ?? '').trim()
    const kind = payload.kind || 'text'
    let settings = null
    try { settings = await chatRepository.getGroupSettings?.(convId) } catch { settings = null }
    let actorRole = 'member'
    try {
      const members = await chatRepository.getGroupMembers?.(convId)
      actorRole = (members || []).find((m) => m.isMe)?.role || 'member'
    } catch { actorRole = 'member' }
    const content = evaluateContentPost({ role: actorRole, settings, kind })
    if (content.decision === 'DENIED') {
      const e = new Error('Aina hii ya ujumbe haijaruhusiwa kwenye kikundi hiki.')
      e.code = 'content_policy'
      throw e
    }
    const safety = evaluateSensitiveContent({
      text,
      kind,
      policy: {
        ...(settings?.stageConfig?.governance?.sensitive || {}),
        requireScanForMedia: settings?.stageConfig?.governance?.policies?.requireScanForMedia === true,
        scanned: !!payload.scanned,
      },
    })
    if (safety.decision === 'BLOCKED' || safety.decision === 'QUARANTINED' || safety.decision === 'REVIEW_REQUIRED') {
      const e = new Error(
        safety.support
          ? 'Ujumbe umezuiwa. Ikiwa uko hatarini, wasiliana na mtu unayemwamini au huduma ya dharura ya eneo lako.'
          : 'Ujumbe haujawekwa. Sera ya usalama ya jukwaa imezuia maudhui haya.',
      )
      e.code = safety.decision === 'REVIEW_REQUIRED' ? 'content_review' : 'content_blocked'
      e.safety = { decision: safety.decision, category: safety.category }
      throw e
    }
    if (live) {
      if (!convId) throw new Error('Mazungumzo hayajachaguliwa.')
      if (kind === 'text' && !text) throw new Error('Ujumbe ni tupu.')
      const clientId = payload.clientId || globalThis.crypto.randomUUID()
      const replyId = payload.replyToId || payload.replyTo?.id
      const replyToId = replyId && !String(replyId).startsWith('pending-') ? replyId : null
      const textOnly = !payload.mediaUrl && !payload.file && kind === 'text'
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false
      const queuedPayload = { convId, text, replyToId }

      try {
        if (offline && textOnly) throw Object.assign(new Error('Hakuna mtandao.'), { code: 'NETWORK' })
        const message = await chatRepository.sendMessage(convId, { ...payload, text, clientId, replyTo: undefined, replyToId, expectedUserId: ownerId })
        if (!message) throw new Error('Ujumbe haujathibitishwa na seva.')
        return { message: { ...message, stateInfo: MESSAGE_STATES[message.state] || MESSAGE_STATES.sent }, conversation: null }
      } catch (err) {
        if (!['NETWORK', 'NETWORK_ERROR', 'TIMEOUT_ERROR'].includes(err?.code) || !textOnly) throw err
        const { outboxManager } = await import('../utils/outboxManager.js')
        if (await requireChatOwner() !== ownerId) throw new Error('Akaunti imebadilika. Tuma ujumbe tena.')
        const action = await outboxManager.enqueue({ type: 'sendChatMessage', ownerId, payload: queuedPayload, idempotencyKey: clientId, priority: 1 })
        return { message: pendingMessage(action), conversation: null }
      }
    }

    // Mock: the selected scenario drives the demo, not the device's real network.
    const connection = await systemRepository.getConnection()
    const { message, conversation } = await chatRepository.sendMessage(convId, payload)
    if (!message) throw new Error('Ujumbe haujahifadhiwa.')
    // Text ndogo pekee inaweza kupita Internet Relay; media haipiti kabisa.
    const eligible = (message.text || '').length <= 480 && (payload.kind || 'text') === 'text'
    const NOTES = {
      vault: 'Imehifadhiwa (Offline Vault) · itasafiri mtandao ukirudi',
      local: 'Local Mesh · kupitia ukaribu (bila data)',
      relayed: 'Imepitishwa kwa Internet Relay (ujumbe mfupi pekee)',
      waiting: 'Kwenye foleni · itasafiri mtandao ukirudi',
      synced: '',
    }
    let state = 'sent'
    let route = 'internet'

    if (connection.state === 'OFFLINE') {
      state = 'vault'
      route = 'local'
      // Ujumbe uningia kwenye foleni ILEILE ya mfumo (System → Sync)
      await systemRepository.enqueue({
        kind: 'message',
        label: `Ujumbe kwa ${conversation?.title || 'mazungumzo'}`,
        detail: 'Chat · maandishi',
      })
    } else if (connection.state === 'LOCAL') {
      state = 'local'
      route = 'mesh'
    } else if (connection.state === 'LIMITED' || connection.state === 'WAITING_SYNC') {
      state = eligible ? 'relayed' : 'waiting'
      route = eligible ? 'relay' : 'local'
    } else {
      state = 'synced'
    }

    const updated = await chatRepository.setMessageState(convId, message.id, {
      state,
      route,
      note: NOTES[state] || '',
    })

    /* ── Kuiga risiti za mpokeaji (MOCK PEKEE) ──────────────────
       Mfumo halisi (Supabase) bado hauna risiti — hizi ni za majaribio
       ili hali zote zionekane kwenye kifaa hiki. Kila risiti inabeba
       `simulated: true` na UI inaandika "majaribio".
         ONLINE  → delivered (1.4s) → read (3.2s)
         LIMITED → delivered kwa relay (2.0s)
         LOCAL/OFFLINE → HAKUNA kuendelea: ujumbe unabaki kwenye foleni
                         (hakuna kubuni uwasilishaji usiofanyika) */
    const demoSteps =
      connection.state === 'ONLINE'
        ? [
            { state: 'delivered', afterMs: 1400, receipt: { deliveredAt: 'sasa hivi', transport: 'internet' } },
            { state: 'read', afterMs: 3200, receipt: { readAt: 'sasa hivi' } },
          ]
        : connection.state === 'LIMITED' || connection.state === 'WAITING_SYNC'
          ? [{ state: 'delivered', afterMs: 2000, route: 'relay', receipt: { deliveredAt: 'sasa hivi', transport: 'relay' } }]
          : []
    chatRepository.demoDelivery?.(convId, message.id, demoSteps)

    const fresh = updated.find((m) => m.id === message.id) || message
    return {
      message: { ...fresh, route, stateInfo: MESSAGE_STATES[fresh.state] || MESSAGE_STATES.sent },
      conversation,
    }
  },

  /* ── Kufuatilia mabadiliko ya thread ─────────────────────────
     Mock: notify ya ndani. Live: Supabase Realtime, na polling ya
     akiba Realtime isipopatikana (src/lib/liveUpdates.js). */
  subscribeThread(convId, onUpdate) {
    if (typeof chatRepository.subscribe !== 'function') return () => {}
    const off = chatRepository.subscribe((changedConvId) => {
      if (!changedConvId || changedConvId === convId) onUpdate?.()
    })
    const browser = REPOSITORY_MODE === 'supabase' && typeof window !== 'undefined' ? window : null
    const refresh = () => onUpdate?.()
    browser?.addEventListener('pasihai-outbox-updated', refresh)
    browser?.addEventListener('online', refresh)
    return () => {
      if (typeof off === 'function') off()
      browser?.removeEventListener('pasihai-outbox-updated', refresh)
      browser?.removeEventListener('online', refresh)
    }
  },

  /** Mabadiliko yoyote ya mazungumzo yangu (orodha + thread). */
  subscribeAll(onUpdate) {
    if (typeof chatRepository.subscribe !== 'function') return () => {}
    const off = chatRepository.subscribe(() => onUpdate?.())
    return typeof off === 'function' ? off : () => {}
  },

  async reactToMessage(convId, msgId, reaction = 'heart') {
    return chatRepository.reactToMessage(convId, msgId, reaction)
  },

  /* ── Media: sera ya relay inatumika (hakuna silent fallback) ── */
  async attachMedia(convId, media = {}) {
    const [guard, relay, transports, message] = await Promise.all([
      chatRepository.attachMedia(convId),
      systemRepository.getInternetRelay(),
      systemRepository.getTransports(),
      chatRepository.createMediaMessage(convId, media),
    ])
    const mesh = transports.find((t) => t.id === 'wifiDirect' && t.available)
    return {
      ...guard,
      media: message.media,
      message,
      meshAvailable: !!mesh,
      relayNote: relay.enabled
        ? 'Internet Relay inapitisha maandishi pekee — media haipiti.'
        : 'Internet Relay imezimwa. Hata ikiwashwa hupitisha maandishi pekee — media haipiti.',
    }
  },

  /** Live: tuma faili halisi (picha/video/sauti/PDF) kwenye mazungumzo. Inatupa kosa la kweli likishindikana. */
  async sendAttachment(convId, file, { text = '', replyToId = null } = {}) {
    return chatRepository.attachMedia(convId, { file, text, replyToId })
  },

  async resolveMedia(convId, msgId, choice) {
    const messages = await chatRepository.resolveMedia(convId, msgId, choice)
    return messages
  },

  /* ── New Chat: tabaka tatu za identity ──────────────────── */
  async getNewChat() {
    const [phoneBook, requests, directory] = await Promise.all([
      chatRepository.getPhoneBook(),
      chatRepository.getRequests(),
      identityRepository.listUsers(),
    ])
    return {
      savedFriends: phoneBook.filter((c) => c.saved),
      pasihaiFriends: phoneBook.filter((c) => c.friend && !c.saved),
      accounts: phoneBook.filter((c) => c.accountId && !c.friend),
      invite: phoneBook.filter((c) => !c.accountId),
      directoryCount: directory.length,
      pending: requests.filter((r) => r.state === 'pending' && r.type === 'received').length,
      note: 'Simu (phone contacts) ni chanzo cha kifaa; PASIHAI Friend na Saved Friend ni mahusiano ya jukwaa.',
    }
  },

  /**
   * Utafutaji wa namba ya simu — njia MOJA (contactsService):
   *   · ubadilishaji wa E.164 kwa parser (si kubadilisha string)
   *   · ulinganishaji kamili kwa hash (server-side kwenye live) — si jina
   *   · hali ya urafiki kwa RLS ya mtumiaji mwenyewe
   * Hafichui namba ya mtu mwingine; hurudisha akaunti au "hajajiunga".
   */
  async lookupNumber(number, country) {
    const res = await contactsService.lookupNumber(number, country)
    if (res.invalid) {
      return { number, invalid: true, e164: null, cases: [] }
    }
    if (!res.found) {
      return {
        number,
        invalid: false,
        e164: res.e164,
        cases: [{
          id: 'none',
          match: res.e164,
          name: null,
          phone: contactsService.maskPhone(res.e164),
          accountId: null,
          friend: false,
          saved: false,
          friendState: 'unknown',
          note: 'Namba hii haijasajiliwa ChatHai bado. Unaweza kumwalika ajiunge.',
        }],
      }
    }
    return {
      number,
      invalid: false,
      e164: res.e164,
      cases: [{
        id: res.accountId,
        match: res.e164,
        name: res.account?.name || null,
        handle: res.account?.handle || null,
        phone: contactsService.maskPhone(res.e164),
        accountId: res.accountId,
        friend: res.friendState === 'friend',
        saved: res.alreadySaved,
        friendState: res.friendState,
        verified: Boolean(res.account?.verified),
        note: res.alreadySaved
          ? 'Akaunti ipo kwenye contacts zako. Unaweza kuendelea na mazungumzo.'
          : res.friendState === 'friend'
            ? 'Rafiki wa ChatHai. Unaweza kuanza mazungumzo au kumhifadhi kwenye contacts.'
            : res.friendState === 'blocked'
              ? 'Umekataza mtu huyu. Fungua kwanza ili kuweza kuwasiliana.'
              : 'Akaunti ipo ChatHai (si rafiki). Unaweza kutuma ombi la urafiki au kuanza mazungumzo.',
      }],
    }
  },

  /* ── Requests ───────────────────────────────────────────── */
  async getRequests() {
    const all = await chatRepository.getRequests()
    return {
      received: all.filter((r) => r.type === 'received'),
      sent: all.filter((r) => r.type === 'sent'),
    }
  },

  async respondRequest(id, action) {
    return chatRepository.respondRequest(id, action)
  },

  /* ── Anzisha / unda ─────────────────────────────────────── */
  async startDirect(accountId) {
    return chatRepository.startDirect(accountId)
  },

  /** Validation MOJA ya uundaji wa kikundi — inatumiwa na wizard na service. */
  validateGroupDraft(draft) {
    return validateGroupDraftImpl(draft)
  },

  /**
   * Uundaji wa kikundi — njia MOJA:
   *   1. validation (§2: jina · wanachama · kikomo)
   *   2. ruhusa ya wanachama (chanzo kilekile cha picker)
   *   3. kuzuia double submission (ombi lilelile linarudisha kikundi kimoja)
   *   4. model mmoja wa settings (groupSettingsShape.js)
   *   5. repository (mock | live); live ina trigger ya DB kwa kikomo na
   *      uhakiki wa wanachama kabla ya kufanikiwa
   * Owner = muundaji (chat_conversations.created_by + role='owner' ya 033).
   *
   * opts.memberPolicy:
   *   'contacts' (default) — wanachama lazima wawe kwenye orodha ya picker
   *   'system'             — njia za ndani (mfano kujiunga kupitia Gundua)
   */
  async createGroup(payload = {}, opts = {}) {
    const { ok, errors } = validateGroupDraftImpl(payload)
    if (!ok) {
      const e = new Error(Object.values(errors)[0] || 'Taarifa za kikundi hazijakamilika.')
      e.code = 'validation'
      e.errors = errors
      throw e
    }
    if ((opts.memberPolicy || 'contacts') !== 'system') {
      await assertMembersAllowedImpl(payload.members || [])
    }
    const key = payload.creationRequestId || groupCreateKey(payload)
    if (payload.creationRequestId && completedGroupCreates.has(payload.creationRequestId)) {
      return completedGroupCreates.get(payload.creationRequestId)
    }
    if (inflightGroupCreate && inflightGroupCreate.key === key) {
      return inflightGroupCreate.promise
    }
    const run = (async () => {
      const type = payload.type || 'normal'
      const limit = groupMemberLimit(type)
      const parent = payload.parentContext || null
      if (parent?.spaceId) await assertParentCommunity(parent.spaceId)
      const stageConfig = {
        ...(payload.stageConfig || {}),
        governance: normalizeGovernance({
          ...(payload.stageConfig?.governance || {}),
          policies: {
            ...(payload.stageConfig?.governance?.policies || {}),
            strictDelegation: true,
            ownershipProtected: true,
          },
        }),
        parent: parent?.spaceId
          ? {
              type: 'community',
              spaceId: parent.spaceId,
              label: parent.label || '',
              visibility: parent.visibility || '',
            }
          : payload.stageConfig?.parent || null,
      }
      const settings = normalizeDraftSettings({ ...payload, stageConfig }, { type, memberLimit: limit })
      const created = await chatRepository.createGroup({
        name: payload.name,
        members: payload.members,
        tone: payload.tone || settings.tone,
        files: payload.files || null,
        settings,
        parentContext: parent,
      })
      const convId = created?.id
      if (convId) {
        const notif = settings.stageConfig?.notifications
        initMemberNotifPrefs(convId, 'me', notif)
        for (const mid of payload.members || []) initMemberNotifPrefs(convId, mid, notif)
      }
      if (payload.creationRequestId) completedGroupCreates.set(payload.creationRequestId, created)
      return created
    })()
    inflightGroupCreate = { key, promise: run }
    run
      .finally(() => {
        if (inflightGroupCreate && inflightGroupCreate.promise === run) inflightGroupCreate = null
      })
      .catch(() => {})
    return run
  },

  /* ── Settings za kikundi (chanzo kimoja — M1) ─────────────── */
  async getGroupSettings(convId) {
    return chatRepository.getGroupSettings(convId)
  },

  /** Mapendeleo binafsi — hayajaandikwa kwenye settings za kikundi. */
  getMyGroupNotifPrefs(convId) {
    return readMemberNotifPrefs(convId, 'me')
  },

  setMyGroupNotifPrefs(convId, patch = {}) {
    const cur = readMemberNotifPrefs(convId, 'me') || { initialized: true, level: 'all', quietHours: {} }
    const next = {
      ...cur,
      ...patch,
      initialized: true,
      quietHours: { ...(cur.quietHours || {}), ...(patch.quietHours || {}) },
    }
    return writeMemberNotifPrefs(convId, 'me', next)
  },

  async updateGroupSettings(convId, patch) {
    if (!patch || typeof patch !== 'object' || Object.keys(patch).length === 0) {
      const e = new Error('Hakuna mabadiliko yaliyotolewa.')
      e.code = 'validation'
      throw e
    }
    if (patch.stageConfig) {
      const current = await chatRepository.getGroupSettings(convId)
      const prev = current?.stageConfig || {}
      const incoming = patch.stageConfig
      if (incoming.governance && JSON.stringify(incoming.governance) !== JSON.stringify(prev.governance || null)) {
        const members = await chatRepository.getGroupMembers(convId)
        const me = (members || []).find((m) => m.isMe)
        const res = evaluateGroupPermission({
          role: me?.role || null,
          status: me?.status || 'active',
          userId: me?.userId || 'me',
          settings: current,
          permissions: me?.permissions ?? null,
          action: 'group.governance.delegate',
        })
        if (res.decision !== 'ALLOWED') {
          const e = new Error('Mabadiliko ya utawala yanahitaji Owner au mgao halali.')
          e.code = 'governance_denied'
          throw e
        }
      }
      patch = {
        ...patch,
        stageConfig: {
          ...prev,
          ...incoming,
          governance: incoming.governance !== undefined ? incoming.governance : prev.governance,
        },
      }
    }
    return chatRepository.updateGroupSettings(convId, patch)
  },

  /* ── Wanachama, roles na ruhusa (M2) ────────────────────────
     DB (RPC/RLS) ndiyo mamlaka ya mwisho; JS (`groupPermissions.js`) ni
     mirror ya UI. Hizi ni njia MOJA kwa mock na live. */
  async getGroupMembers(convId) {
    return chatRepository.getGroupMembers(convId)
  },

  async groupCan(convId, action) {
    return chatRepository.groupCan(convId, action)
  },

  async groupAddMember(convId, accountId) {
    return chatRepository.groupAddMember(convId, accountId)
  },

  async groupSetMember(convId, accountId, patch) {
    if (patch?.role && patch.role !== 'member') {
      const [members, settings] = await Promise.all([
        chatRepository.getGroupMembers(convId),
        chatRepository.getGroupSettings(convId),
      ])
      const me = (members || []).find((m) => m.isMe)
      const strict = settings?.stageConfig?.governance?.policies?.strictDelegation === true
      if (strict && me && me.role !== 'owner') {
        const action = patch.role === 'moderator' ? 'group.moderators.manage' : 'group.admins.appoint'
        const res = evaluateGroupPermission({
          role: me.role,
          status: me.status || 'active',
          userId: me.userId,
          settings,
          permissions: me.permissions ?? null,
          action,
        })
        if (res.decision !== 'ALLOWED') {
          const e = new Error('Mgao wa utawala haukuruhusu kubadilisha role hii.')
          e.code = 'governance_denied'
          throw e
        }
      }
    }
    return chatRepository.groupSetMember(convId, accountId, patch)
  },

  async groupJoin(convId) {
    return chatRepository.groupJoin(convId)
  },

  async groupLeave(convId) {
    return chatRepository.groupLeave(convId)
  },

  async groupTransferOwnership(convId, newOwnerId) {
    const created = await chatRepository.groupTransferOwnership(convId, newOwnerId)
    try {
      const settings = await chatRepository.getGroupSettings(convId)
      const gov = normalizeGovernance(settings?.stageConfig?.governance)
      gov.adminLead = gov.adminLead === newOwnerId ? null : gov.adminLead
      gov.audit = [...(gov.audit || []), {
        id: `ga-own-${Date.now().toString(36)}`,
        at: new Date().toISOString(),
        type: 'ownership.transferred',
        actor: 'me',
        target: newOwnerId,
        outcome: 'ok',
      }].slice(-80)
      await chatRepository.updateGroupSettings(convId, {
        stageConfig: { ...(settings?.stageConfig || {}), governance: gov },
      })
    } catch {
      /* umiliki umeshahamishwa; kumbukumbu ikishindwa haiwezi kurudisha hatua */
    }
    return created
  },

  governance: groupGovernanceService,

  /** Ruhusa za msingi za role (kwa "weka upya/defaults") — mirror ya DB maxcaps. */
  groupRoleDefaults(role) {
    return GROUP_GRANTABLE_ACTIONS.filter((a) => groupRoleMax(role, a))
  },

  /* ── Search · More · Settings ───────────────────────────── */
  async search(query) {
    const result = await chatRepository.search(query)
    const messages = []
    for (const row of result.messages || []) {
      const safety = evaluateSensitiveContent({ text: row.text || '', kind: 'text' })
      if (safety.decision === 'BLOCKED' || safety.decision === 'QUARANTINED' || safety.decision === 'REVIEW_REQUIRED') continue
      messages.push(row)
    }
    return { ...result, messages }
  },

  async getMore() {
    const [menu, settings, requests, archived, blocked] = await Promise.all([
      chatRepository.getMoreMenu(),
      chatRepository.getSettings(),
      chatRepository.getRequests(),
      chatRepository.listArchived(),
      chatRepository.listBlocked(),
    ])
    const pending = requests.filter((r) => r.state === 'pending').length
    /* Hints ni hesabu halisi kutoka kwenye data — si namba zilizoandikwa kwa mkono */
    const hints = {
      archived: archived.length ? String(archived.length) : '',
      blocked: blocked.length ? String(blocked.length) : '',
      requests: pending ? `${pending} mpya` : '',
    }
    return {
      menu: menu.map((m) => (m.id in hints ? { ...m, hint: hints[m.id] } : m)),
      settings,
      pending,
    }
  },

  async markAllRead() {
    return chatRepository.markAllRead()
  },

  MESSAGE_STATES,
  async saveFriend(accountId, on = true) {
    return chatRepository.saveFriend(accountId, on)
  },

  async listSavedFriends() {
    return chatRepository.listSavedFriends()
  },

  async sendRequest(accountId) {
    return chatRepository.sendRequest(accountId)
  },

  async listSentRequests() {
    return chatRepository.listSentRequests()
  },

  async blockContact(accountId) {
    return chatRepository.blockContact(accountId)
  },

  async unblockContact(accountId) {
    return chatRepository.unblockContact(accountId)
  },

  async listBlocked() {
    return chatRepository.listBlocked()
  },

  async updateSettings(patch) {
    return chatRepository.setSettings(patch)
  },

  async setConversationTone(convId, tone) {
    return chatRepository.setConversationTone(convId, tone)
  },

  async clearMedia() {
    return chatRepository.clearMedia()
  },

  async archiveConversation(convId, on) {
    return chatRepository.archiveConversation(convId, on)
  },

  async listArchived() {
    return chatRepository.listArchived()
  },

  async saveMessageOffline(convId, msgId) {
    return chatRepository.saveMessageOffline(convId, msgId)
  },

  async deleteMessage(convId, msgId) {
    return chatRepository.deleteMessage(convId, msgId)
  },

  /** Maandishi ya mwaliko — halisi: yanakiliwa, mtumiaji anayatuma kwa SMS. */
  inviteText(contact) {
    const phone = contact?.phone ? ` (${contact.phone})` : ''
    return `Niko PASIHAI${phone ? '' : ''}. Njoo tuunganishe: pasihai.app/jiunge`
  },

  /* Mwaliko wa kikundi — MAANDISHI pekee (hakuna token/kiungo: mfumo wa viungo
     vya mwaliko haupo bado; kujiunga hufanywa kwa kuongezwa na mwanachama).
     Mtumiaji hunakili na kutuma mwenyewe (SMS/WhatsApp) — kama ilivyo kwa
     mwaliko wa mtu mmoja hapo juu. */
  groupInviteText(conv, settings) {
    const name = conv?.title || 'kikundi'
    const join = GROUP_JOIN_LABELS[settings?.joinMethod] || 'Ombi + idhini'
    return `Karibu kwenye kikundi “${name}” kwenye PASIHAI Chat. Njia ya kujiunga: ${join}. Niambie nikiongeze kwenye kikundi.`
  },
}
