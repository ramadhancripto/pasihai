// ══════════════════════════════════════════════════════════════
// PASIHAI — REPOSITORY: SPACES (Hub · Jumuiya · Channel)
//
// KANUNI YA MSINGI (§0/§2/§3/§43):
//   1. Hakuna "Private Space" object. Rangi ya ufikivu ni HALI:
//      'public' · 'listed' · 'hidden' (§5/§15/§29).
//   2. Hub na Jumuiya ni FAMILIA MOJA (kukutana/kushiriki);
//      Channel ni TAWI la kuchapisha (creator → content → hadhira).
//   3. Vikundi = Chat pekee. Hapa ni KIUNGO tu (conversation ipo Chat).
//   4. Hakuna engine ya pili: content/maoni/hifadhi/posts zinapita
//      contentRepository; uanachama/kujiunga zinapita gunduaRepository;
//      watu wanatoka identityRepository; vikundi vinatoka chatRepository.
//
// Repository hii ni MUKTADHA (context) pekee: kusudi · kanuni · timu ·
// ufikivu · vikundi vinavyohusiana. Haisomi mock kwa content au chat.
//
// IMPLEMENTATION YA SASA : Mock (mock.js) + hali ya kikao (kumbukumbu)
// IMPLEMENTATION ZA BAADAYE: FirebaseSpacesRepository | LocalSpacesRepository
// ══════════════════════════════════════════════════════════════

import {
  gunduaPrivateEntities,
  spacesMeta,
  spacesMembers,
  spacesMine,
  spacesGroupLinks,
  users,
  me,
} from '../mock.js'
// Repositories hizi zinasajiliwa na index.js baada ya kuundwa (bila mzunguko wa imports).
import { lazyRepo } from './lazyRepo.js'
import { storage } from '../../utils/storage.js'
import {
  assertInteract,
  assertManage,
  channelOf,
  decideBlock,
  decideUnblock,
  assertPublish,
  canRead,
  changeRole,
  createInvite,
  decideRequest,
  ensurePrivateState,
  getSessionActor,
  publicDirectoryCard,
  readChannel,
  removeMember,
  requestJoin as requestPrivateJoinState,
  requireSessionActor,
  revokeInvite,
  updateConfig,
  hashToken,
} from '../privateChannelRuntime.js'
import { normalizePrivateConfig } from '../../config/privateChannelPolicy.js'

const identityRepository = lazyRepo('identityRepository')
const contentRepository = lazyRepo('contentRepository')
const systemRepository = lazyRepo('systemRepository')
const gunduaRepository = lazyRepo('gunduaRepository')

/* ── Hali ya kikao (haipotei hadi app ifungwe — prototype) ───
   Hii ni hali ya MTUMIAJI MWENYEWE pekee: maombi niliyotuma,
   spaces nilizounda, matukio ninayohudhuria. */
const session = {
  /* Ruhusa za Admin (workspace): override kwenye RECORD ya timu ile ile.
     `${spaceId}:${userId}` → array ya permissions (whitelist). */
  perms: {},
  requests: {},     // { spaceId: true } — maombi ya kujiunga niliyotuma
  created: [],      // spaces nilizounda kwenye kikao hiki
  attending: {},    // { eventId: true } — matukio ninayohudhuria
  leaving: {},      // { spaceId: true } — nimetoka (hub/jumuiya)
  /* Community platform (additive): maombi ya kujiunga YALIYOPOKEWA
     (owner view) · overrides za communityConfig (features/settings) ·
     groups zilizoteuliwa (featured). Hakuna data ya kubuni — maombi
     yanatoka requestJoin halisi. */
  incoming: {},     // { spaceId: [{ userId, name, at, status }] }
  config: {},       // { spaceId: partial communityConfig }
  featuredGroups: {}, // { spaceId: [groupId] }
  featuredPosts: {},  // { spaceId: [postId] }
  /* Vizuizi vya channel (workspace C3): { spaceId: [ { id, name, handle, at } ] }.
     Rekodi hii ni ya channel TU (si chat) — hakuna auto-unfollow. */
  channelBlocks: {},
  /* Control System (20 modules): audit · migogoro · dharura ·
     uhamisho wa umiliki · tarehe za kujiunga. Session pekee. */
  auditLog: {},      // { spaceId: [{ at, actor, action, detail }] }
  disputes: {},      // { spaceId: [{ id, by, target, reason, status, at, note }] }
  joinedAt: {},      // { spaceId: { userId: ts } }
  transferred: {},   // { spaceId: newOwnerId } — umiliki umehamishwa
  teamOverrides: {}, // { spaceId: [team entries] } — hifadhi ya mabadiliko ya timu
  rulesOverrides: {},// { spaceId: [rules strings] }
}

/* Kumbukumbu za vitendo vya usimamizi (audit) — mmiliki pekee hutoa
   maamuzi; kila kitendo kinaandikwa hapa (module: Kumbukumbu). */
function audit(spaceId, action, detail = '') {
  const list = session.auditLog[spaceId] || (session.auditLog[spaceId] = [])
  list.unshift({ at: Date.now(), actor: 'me', action, detail })
  if (list.length > 120) list.length = 120
}

/* Private Channel (Page8): channel iliyoundwa hifadhiwa kwenye localStorage
   (PC_CREATED_KEY kwenye privateChannelDraft.js — key moja; import la draft
   hapa limepungwa ili kuepuka mzunguko wa module). Mock session hii ni
   in-memory pekee: bila kurudisha hapa, reload baada ya kuunda huacha
   ChannelPage kwenye "Inapakia channel…" milele na kitufe la
   "Open channel & members" hakiwezi kufungua channel. */
try {
  const savedPub = storage.get('publicChannelCreated')
  if (
    savedPub &&
    typeof savedPub === 'object' &&
    savedPub.id &&
    !session.created.some((s) => s.id === savedPub.id)
  ) {
    session.created.push(savedPub)
  }
} catch {
  /* memory only — hakuna hifadhi, hakuna kurudisha */
}

try {
  const saved = storage.get('privateChannelCreated')
  if (
    saved &&
    typeof saved === 'object' &&
    saved.id &&
    saved.type &&
    !session.created.some((s) => s.id === saved.id)
  ) {
    session.created.push(saved)
  }
} catch {
  /* memory only — hakuna hifadhi, hakuna kurudisha */
}

/* Aina za Space: hub · community (familia moja) | channel (tawi) */
const SPACE_TYPES = ['community', 'channel'] /* Hatua: Hubs kuondolewa — Community = Social Space kuu */

/* ── Mchanganyiko: metadata + entity iliyopo ─────────────────
   getEntity inatoka gunduaRepository (chanzo kimoja cha wasifu),
   meta inatoka mock (muktadha wa Spaces). */
/* Ruhusa zilizorekebishwa (Owner Alicheza Admin Team) juu ya team record */
function withPerms(spaceId, team = []) {
  if (!Array.isArray(team)) return team
  return team.map((t) => {
    const key = `${spaceId}:${t.userId}`
    return Object.prototype.hasOwnProperty.call(session.perms, key)
      ? { ...t, perms: session.perms[key] }
      : t
  })
}

async function compose(id) {
  const created = session.created.find((s) => s.id === id) || null
  const meta = spacesMeta[id] || null
  /* Space iliyoundwa kwenye kikao hiki haipo kwenye mock — inatoka session */
  if (!meta && !created) return null
  const type = created?.type || typeOf(id)
  /* Nafasi za faragha zina utambulisho wake (jina · aina) hata kama
     hazipo kwenye orodha ya umma — 'listed' ni utambulisho pekee (§5). */
  const priv = gunduaPrivateEntities.find((p) => p.id === id) || null
  const entity = created ? null : await gunduaRepository.getEntity(type, id)
  /* Fallback huchukua HALI zaidi za priv (handle · tone · idadi) ili
     kadi za faragha zionekane vizuri — bila kuwekwa kwenye `users`
     (hazipatikani kwa utafutaji — §5). */
  const base =
    entity ||
    created ||
    (priv
      ? {
          id: priv.id,
          type: priv.type,
          name: priv.name,
          bio: priv.reason,
          handle: priv.handle,
          avatarTone: priv.avatarTone,
          subtitle: priv.subtitle,
          category: priv.category,
          followers: priv.followers,
          members: priv.members,
          verified: priv.verified,
          online: priv.online,
          place: priv.place,
        }
      : null)
  if (!base) return null
  const visibility = created ? created.visibility : meta.visibility
  /* Channel: kufuata kunatoka identityRepository (chanzo kimoja).
     Hub/Jumuiya: uanachama unatoka orodha ya kikao. */
  const joined = await joinedState(id, type)
  return {
    id,
    type,
    kind: type,
    visibility,
    joinMode: created ? created.joinMode : meta.joinMode,
    /* Community config (Stages 2–9) — lazima ipite hadi kwenye
       getCommunityConfig (base = record, si override pekee). */
    communityConfig: (created ? created.communityConfig : null) ?? null,
    isPrivateChannel: !!created?.isPrivateChannel,
    privateConfig: created?.privateConfig ? normalizePrivateConfig(created.privateConfig) : null,
    purpose: created ? created.purpose : meta.purpose,
    founded: created ? created.founded : meta.founded,
    rules: session.rulesOverrides[id] || (created ? created.rules : meta.rules),
    team: withPerms(id, session.teamOverrides[id] || (created ? created.team : meta.team)),
    /* Private Channel? (created flag AU ufikivu si public) — workspace
       entry ni kwa private pekee; public channels hazibadiliki. */
    privateChannel: !!(created?.isPrivateChannel) || visibility !== 'public',
    /* Public Channel config (C1–C4): additive — si mabadiliko ya private */
    isPublicChannel: !!created?.isPublicChannel,
    publicConfig: created?.publicConfig || null,
    /* Engagement za channel (Hatua 4): defaults ZOTE ON — channel isiyo na
       rekodi = kama ilivyo kwa umma (public haibadiliki). */
    engagement: { reactions: true, comments: true, replies: true, sharing: true, ...(meta?.engagement || created?.engagement || {}) },
    relatedGroups: created ? created.relatedGroups : (spacesGroupLinks[id] || []),
    relatedChannels: created ? created.relatedChannels : (meta.relatedChannels || []),
    resources: created ? created.resources : meta.resources,
    cover: created ? created.cover : meta.cover,
    img: base.img,
    name: base.name,
    handle: base.handle || `@${id}`,
    bio: base.bio || base.purpose || '',
    category: base.category || '',
    tone: base.tone || base.avatarTone || 'green',
    verified: !!base.verified,
    place: base.place || null,
    members: base.members ?? base.followers ?? 0,
    followers: base.followers ?? 0,
    online: !!base.online,
    owned: ownedState(id),
    joined,
    requested: !!session.requests[id],
  }
}

/* Aina ya space inatoka identity (chanzo kimoja cha aina za entity) */
function typeOf(id) {
  const created = session.created.find((s) => s.id === id)
  if (created) return created.type
  const u = users[id]
  if (u && SPACE_TYPES.includes(u.type)) return u.type
  const priv = gunduaPrivateEntities.find((p) => p.id === id)
  if (priv && SPACE_TYPES.includes(priv.type)) return priv.type
  return 'community'
}

/* Uanachama: chanzo kimoja.
   · channel  → identityRepository.isFollowing (kufuata)
   · hub/jumuiya → gunduaRepository.isJoined (kujiunga halisi)
   · baseline → relationship ya identity data ('Umejiunga')
   · spaces nilizounda → umiliki wangu                                     */
async function joinedState(id, type) {
  if (session.leaving[id]) return false
  if (session.created.some((s) => s.id === id)) return true
  if (type === 'channel') return identityRepository.isFollowing(id)
  if (await gunduaRepository.isJoined(type, id)) return true
  return users[id]?.relationship === 'Umejiunga'
}

function ownedState(id) {
  /* Uhamisho wa umiliki: baada ya kuhamishwa, 'me' si mmiliki tena
     (hata nafasi iliyoundwa na mimi). */
  if (session.transferred[id]) return session.transferred[id] === 'me'
  return spacesMine.owned.includes(id) || session.created.some((s) => s.id === id)
}

/* Space inaonekana kwenye orodha? 'hidden' ni kwa mwaliko/kiungo pekee.
   Hii ni kanuni ya UFIKIVU — hapa kwenye data layer, si UI (§38). */
function listed(item, { includeHidden = false } = {}) {
  if (item.visibility !== 'hidden') return true
  if (includeHidden) return true
  return item.joined || item.owned
}

/* ── Ukurasa wa Spaces: hubs/jumuiya (familia moja) + channels ── */

async function allSpaces() {
  const ids = [...Object.keys(spacesMeta), ...session.created.map((s) => s.id)]
  const items = await Promise.all(ids.map((id) => compose(id)))
  return items.filter(Boolean)
}

/* ── Mchanganyiko: ramani kamili ya Space (bila content) ────── */

/* Muunganishaji rahisi wa config (nested key moja kwa moja) — usedwa
   na publishCommunityConfig; hauharibu funguo zisizo za patch. */
function mergeConfigLike(base, patch) {
  const out = { ...(base || {}), ...patch }
  for (const key of ['discover', 'membership', 'publishing', 'features', 'groups', 'moderation', 'home']) {
    if (patch && typeof patch[key] === 'object' && patch[key] !== null) {
      out[key] = { ...(base?.[key] || {}), ...patch[key] }
      if (key === 'home') {
        out[key] = {
          ...(base?.[key] || {}),
          ...patch[key],
          sections: { ...(base?.[key]?.sections || {}), ...(patch[key].sections || {}) },
        }
      }
    }
  }
  return out
}

const repository = {
  /* Orodha ya msingi: jumuiya · channels (Hubs = Community baada ya consolidation) */
  async listSpaces({ includeHidden = false } = {}) {
    const items = (await allSpaces()).filter((i) => listed(i, { includeHidden }))
    const by = (t) => items.filter((i) => i.type === t).sort(byRelevance)
    const communities = by('community')
    const channels = by('channel')
    return {
      communities,
      channels,
      /* Familia moja: Jumuiya pekee (Hubs zimeondolewa kama bidhaa) */
      places: [...communities].sort(byRelevance),
      counts: {
        communities: communities.length,
        places: communities.length,
        channels: channels.length,
      },
      /* Nafasi zangu: umiliki na uanachama (object moja — §39) */
      mine: items.filter((i) => i.joined || i.owned).sort(byRelevance),
      followed: channels.filter((i) => i.joined),
    }
  },

  /* Space moja: muktadha kamili */
  async getSpace(type, id) {
    const item = await compose(id)
    if (!item) return null
    const [people, activity, relatedGroups] = await Promise.all([
      this.getPeople(id),
      contentRepository.listSpacePosts(id),
      this.getRelatedGroups(id),
    ])
    return { ...item, people, activity, relatedGroups, canManage: item.owned }
  },

  /* Watu: timu (roles) + wanachama (§9/§21/§34) */
  async getPeople(id) {
    const item = await compose(id)
    if (!item) return { team: [], members: [], lead: null }
    /* Watu: wanachama wa mock + timu (spaces zilizoundwa zina timu = mimi).
       Hidden: orodha ya WANACHAMA ni faragha (haisomeki hapa); TIMU
       (Owner/Admin) inaonekana kwa yeyote anayeweza kufungua nafasi
       hii tayari (joined/owned — ulinzi uko kwenye listed()). */
    const team = item.team || []
    const memberIds = item.visibility === 'hidden' ? [] : spacesMembers[id] || []
    const ids = [...new Set([...memberIds, ...team.map((t) => t.userId)])]
    const users = await Promise.all(ids.map((uid) => identityRepository.getUser(uid)))
    const teamIds = new Set(team.map((t) => t.userId || t.id))
    const members = users.filter(Boolean).map((u) => ({
      id: u.id,
      name: u.name,
      handle: u.handle,
      tone: u.avatarTone || 'green',
      verified: !!u.verified,
      role: (team.find((t) => (t.userId || t.id) === u.id) || {}).role || 'Mwanachama',
      isTeam: teamIds.has(u.id),
      /* G12: presence (mock user record) + tarehe ya kujiunga (session) */
      online: u.online === true,
      joinedAt: session.joinedAt[id]?.[u.id] || null,
    }))
    const ownerId = (team[0] || {}).userId || (team[0] || {}).id
    const lead = ownerId ? members.find((m) => m.id === ownerId) || null : null
    return {
      lead,
      team: members.filter((m) => m.isTeam),
      members: members.filter((m) => !m.isTeam),
      memberRoles: [...new Set(members.map((m) => m.role))],
    }
  },

  /* Content ya Space: inapita kwenye contentRepository ileile */
  async getActivity(id, { kind = 'all' } = {}) {
    const items = await contentRepository.listSpacePosts(id)
    if (kind === 'event') return items.filter((i) => i.sourceKind === 'event')
    if (kind === 'media') return items.filter((i) => ['image', 'video', 'reel', 'audio'].includes(i.kind))
    return items
  },

  /* Hatua 2: futa chapisho la workspace (haki = spacesService/manage:posts) */
  async deleteSpacePost(id, postId) {
    return contentRepository.removeSpacePost(id, postId)
  },

  /* Hatua 4: badilisha engagement za channel — haki = manage:settings
     (Owner; ADMIN_DEFAULT haionyeshi — si mirithi ya Admin). */
  async setEngagement(id, patch, userId = null) {
    const access = await this.getAccess(id, userId)
    if (access.state !== 'ok') return { changed: false, reason: access.state }
    const perms = access.role === 'Owner'
      ? ['manage:settings']
      : Array.isArray(access.teamEntry?.perms) ? access.teamEntry.perms : []
    if (!perms.includes('manage:settings')) return { changed: false, reason: 'no-permission' }
    const target = spacesMeta[id] || session.created.find((s) => s.id === id)
    if (!target) return { changed: false, reason: 'missing' }
    const cur = { reactions: true, comments: true, replies: true, sharing: true, ...(target.engagement || {}) }
    const next = { ...cur }
    for (const k of ['reactions', 'comments', 'replies', 'sharing']) {
      if (typeof patch?.[k] === 'boolean') next[k] = patch[k]
    }
    target.engagement = next
    return { changed: true, engagement: next }
  },

  /* Hatua 4: mafunzo halisi (warsha/replays za kategoria Mafunzo/Elimu) */
  async getLearning() {
    return contentRepository.listLearning()
  },

  /* Hatua 5: utambulisho (session — chaguo la mtumiaji) */
  async getIdentityMode(spaceId) {
    return contentRepository.getIdentityMode(spaceId)
  },
  async setIdentityMode(spaceId, mode) {
    return contentRepository.setIdentityMode(spaceId, mode)
  },

  /* Matukio: content ya kind 'event' (hakuna engine ya pili — §10/§24) */
  async getEvents(id) {
    const items = await this.getActivity(id, { kind: 'event' })
    return items.map((i) => ({
      ...i,
      attending: !!session.attending[i.id],
    }))
  },

  async attendEvent(eventId, on = true) {
    if (on) session.attending[eventId] = true
    else delete session.attending[eventId]
    return { id: eventId, attending: !!on }
  },

  /* Rasilimali: vitu vinavyoweza kuhifadhiwa bila mtandao (§11/§25).
     Chanzo ni systemRepository (Save Offline) — hakuna vault ya pili. */
  async getResources(id) {
    const item = await compose(id)
    if (!item || !item.resources?.length) return { items: [], available: false }
    const offlineables = await systemRepository.getOfflineables()
    const byId = new Map(offlineables.map((o) => [o.id, o]))
    const items = item.resources
      .map((r) => {
        const live = byId.get(r.id)
        return live ? { ...live, label: r.label || live.label, meta: r.meta || live.meta } : { ...r, saved: false }
      })
      .filter(Boolean)
    return { items, available: items.length > 0 }
  },

  /** Hifadhi rasilimali bila mtandao — njia ileile ya Save Offline */
  async saveResource(id) {
    return systemRepository.saveOffline(id)
  },

  /* Vikundi vinavyohusiana: Chat ni mfumo mmoja (§12/§22/§43) */
  async getRelatedGroups(id) {
    const links = spacesGroupLinks[id] || []
    if (!links.length) return []
    const groups = await Promise.all(links.map((gid) => gunduaRepository.getEntity('group', gid)))
    return (
      await Promise.all(
        groups.filter(Boolean).map(async (g) => ({
          id: g.id,
          name: g.name,
          members: g.members,
          tone: g.tone,
          joined: g.joined,
          conversationId: await gunduaRepository.getJoinedConversation(g.id),
        })),
      )
    )
  },

  /* ── Uanachama: njia zote zinapita gunduaRepository (§5/§15) ── */

  async join(type, id) {
    const item = await compose(id)
    if (!item) return { id, joined: false, blocked: true }
    /* Dharura (emergency): lockdown inazuia kujiunga KWA WOTE
       (hata mmiliki — yeye tayari ni mwanachama). */
    const cfgNow = session.config[id] || item.communityConfig || null
    if (cfgNow?.emergency?.lockdown) {
      return {
        id,
        type,
        joined: false,
        blocked: true,
        reason: 'lockdown',
        note: 'Hali ya dharura imezimwa kwa sasa — usajili umepause.',
      }
    }
    /* Stage 2 (additive): Invitation-Only community — mwaliko pekee,
       hakuna ombi wala kujiunga moja kwa moja. */
    if (type === 'community' && item.joinMode === 'invite' && !item.joined) {
      return {
        id,
        type,
        joined: false,
        needsInvite: true,
        note: `Jumuiya hii ni ya mwaliko pekee — inahitaji mwaliko halali.`,
      }
    }
    const createdPc = session.created.find((s) => s.id === id && s.isPrivateChannel && s.privateConfig)
    if (createdPc) {
      try {
        const res = requestPrivateJoinState(createdPc, getSessionActor(), {})
        return {
          id,
          type,
          joined: res.status === 'active',
          requested: res.status === 'pending',
          status: res.status,
          note: res.status === 'pending' ? 'Ombi limehifadhiwa. Huna ruhusa za mwanachama bado.' : (res.welcome || 'Umejiunga.'),
        }
      } catch (err) {
        return { id, type, joined: false, blocked: true, needsInvite: err.code === 'invite_required' || err.code === 'link_required', reason: err.code, note: err.message }
      }
    }
    /* Private-Listed → ombi; Private-Hidden → kiungo/mwaliko pekee */
    if (item.visibility === 'listed') return this.requestJoin(type, id)
    if (item.visibility === 'hidden' && !item.joined) {
      return { id, type, joined: false, needsInvite: true, note: 'Nafasi hii ni ya mwaliko — inahitaji kiungo au mwaliko wa mwanachama.' }
    }
    if (type === 'channel') {
      const res = await gunduaRepository.followChannel(id)
      return { id, type, joined: res.following, note: `Unafuata ${item.name}` }
    }
    const res = await gunduaRepository.join(type, id)
    /* G12: tarehe ya kujiunga (haijaandikwa mara mbili) */
    if (res?.joined) {
      session.joinedAt[id] = { ...(session.joinedAt[id] || {}), [me.id]: session.joinedAt[id]?.[me.id] || Date.now() }
    }
    return { ...res, note: `Umejiunga na ${item.name}` }
  },

  /** Ombi la kujiunga (private-listed) — halisi kama hali ya kikao */
  async requestJoin(type, id) {
    const item = await compose(id)
    if (!item) return { id, requested: false }
    session.requests[id] = true
    /* Pia kwenye daftari la mmiliki (additive) — approval workflow */
    await this.requestJoinIncoming(type, id)
    return { id, type, requested: true, joined: false, note: `Ombi limekutumwa — litathibitishwa na wasimamizi wa ${item.name}` }
  },

  /** Kutoka kwenye Space (hub/jumuiya) — hali ya kikao */
  async leave(type, id) {
    if (type === 'channel') {
      const res = await gunduaRepository.unfollowChannel(id)
      return { id, joined: res.following, note: 'Umekoma kufuata' }
    }
    /* Ownership protection: mmiliki wa pekee hawezi kuondoka bila
       uhamisho wa umiliki (transfer workflow = Phase 2 dependency). */
    const item = await compose(id)
    if (item?.owned && type !== 'channel') {
      return {
        id,
        joined: true,
        blocked: true,
        reason: 'last-owner',
        note: 'Wewe ni Mmiliki pekee — kuondoka kunahitaji uhamisho wa umiliki kwanza.',
      }
    }
    session.leaving[id] = true
    session.requests[id] = false
    return { id, joined: false, note: 'Umetoka kwenye nafasi hii — unaweza kujiunga tena' }
  },

  /* Handle uniqueness: watu (users + channel entities) na channel
     handles zilizopo (session · priv entities · live slug). */
  async isHandleTaken(username) {
    const bare = String(username || '')
      .replace(/^@+/, '')
      .toLowerCase()
    if (!bare) return false
    const same = (h) => String(h || '').replace(/^@+/, '').toLowerCase() === bare
    for (const sp of session.created) {
      if (same(sp.handle) || same(sp.username)) return true
    }
    for (const priv of gunduaPrivateEntities) {
      if (same(priv.handle)) return true
    }
    try {
      const user = await identityRepository.findUserByUsername(bare)
      if (user) return true
    } catch {
      /* identity haipatikani — acha ukaguzi mwingine */
    }
    return false
  },

  /* ── Uundaji (Create Space) — hatua 3 (§40) ────────────────── */

  async createSpace(draft) {
    const type = SPACE_TYPES.includes(draft?.type) ? draft.type : 'community'
    const id = `my-${type}-${session.created.length + 1}`
    const author = await identityRepository.getCurrentUser()
    /* Handle: username (Private/Public Page7 — tayari validated) au
       jina (generic flow). Uniqueness = watu + channel — duplicate
       handle hukataliwa (hakuna slug collision). */
    const handle = draft?.username
      ? `@${String(draft.username).toLowerCase().replace(/[^a-z0-9._]+/g, '')}`.slice(0, 25)
      : `@${(draft?.name || 'nafasi').toLowerCase().replace(/[^a-z0-9]+/g, '')}`.slice(0, 24)
    if (handle.length >= 4) {
      const dupUser = await identityRepository.findUserByUsername(handle.slice(1))
      const dupHandle = await this.isHandleTaken(handle.slice(1))
      if (dupUser || dupHandle) {
        throw new Error('That channel handle is already taken.')
      }
    }
    const space = {
      id,
      type,
      name: draft?.name?.trim() || (type === 'channel' ? 'Channel yangu' : type === 'community' ? 'Jumuiya yangu' : 'Hub yangu'),
      handle,
      bio: draft?.purpose || '',
      purpose: draft?.purpose || '',
      category: draft?.category || 'Jumla',
      place: draft?.place ? { mji: draft.place, mkoa: draft.place, nchi: 'Tanzania' } : null,
      visibility: ['public', 'listed', 'hidden'].includes(draft?.visibility) ? draft.visibility : 'public',
      joinMode: draft?.isPrivateChannel
        ? draft?.joinMode === 'invite' ? 'invite' : 'request'
        : type === 'channel' ? 'follow' : draft?.visibility === 'listed' ? 'request' : 'open',
      founded: '2026',
      rules: draft?.rules?.length ? draft.rules : ['Kuwa mwenyewe katika kuchapisha.'],
      team: [{ userId: me.id, role: 'Owner' }],
      relatedGroups: [],
      relatedChannels: [],
      resources: [],
      cover: draft?.cover || 'green',
      tone: draft?.cover || 'green',
      avatarTone: draft?.cover || 'green',
      verified: false,
      ownedBy: author?.id || me.id,
      /* Private Channel fields (additive — haziathiri public flow) */
      ...(draft?.isPrivateChannel
        ? {
            isPrivateChannel: true,
            privateConfig: normalizePrivateConfig(draft?.privateConfig || {}),
            profileUrl: draft?.profileUrl || '',
            coverUrl: draft?.coverUrl || '',
            members: 1,
            visibility: 'hidden',
          }
        : {}),
      /* Public Channel (Page7): config ya umma — additive, si
         mabadiliko ya private flow. */
      ...(draft?.isPublicChannel
        ? {
            isPublicChannel: true,
            publicConfig: draft?.publicConfig || null,
            profileUrl: draft?.profileUrl || '',
            members: 1,
          }
        : {}),
      /* Community Creation · Stage 1 (additive): utambulisho wa
         jumuiya — picha (Cloudinary urls) · tagline · show_category.
         Hakuna kitu kilichotelekezwa; channel/private flows havizitumii. */
      ...(type === 'community'
        ? {
            profileUrl: draft?.profileUrl || '',
            coverUrl: draft?.coverUrl || '',
            tagline: draft?.tagline || '',
            showCategory: draft?.showCategory !== false,
            /* Stages 2–9 (G1 fix): communityConfig huhifadhiwa hapa —
               setup iliyokamilika inabaki na baada ya kuunda.
               joinMode hutoka Stage 2 joinPolicy (open→open ·
               request/approval→request · invite→invite). */
            communityConfig: draft?.communityConfig ? { ...draft.communityConfig } : null,
          }
        : {}),
    }
    if (type === 'community') {
      const jp = draft?.communityConfig?.joinPolicy
      if (jp === 'invite') space.joinMode = 'invite'
      else if (jp === 'request' || jp === 'approval') space.joinMode = 'request'
      else if (jp === 'open') space.joinMode = 'open'
    }
    if (space.isPrivateChannel) {
      const ownerId = getSessionActor()
      if (!ownerId) {
        const e = new Error('Ingia kwanza.')
        e.code = 'unauthenticated'
        throw e
      }
      ensurePrivateState(space, ownerId)
      const cfg = space.privateConfig
      for (const userId of cfg.adminIds || []) {
        if (!space.privateMembers.some((m) => m.userId === userId)) {
          space.privateMembers.push({ userId, role: 'admin', status: 'pending', expiresAt: null, joinedAt: null })
        }
      }
      for (const userId of cfg.modIds || []) {
        if (!space.privateMembers.some((m) => m.userId === userId)) {
          space.privateMembers.push({ userId, role: 'moderator', status: 'pending', expiresAt: null, joinedAt: null })
        }
      }
      space.joinMode = cfg.accessPolicy === 'request' ? 'request' : 'invite'
      space.visibility = 'hidden'
    }
    session.created.push(space)
    /* G12: tarehe ya kujiunga (halisi — muda wa kuunda) */
    session.joinedAt[space.id] = { ...(session.joinedAt[space.id] || {}), [me.id]: Date.now() }
    audit(space.id, 'unda', `Jumuiya imeundwa: ${space.name}`)
    return { ...space, owned: true, joined: true }
  },

  /** Spaces nilizounda kwenye kikao hiki (vinapotea ukifunga app) */
  async listCreated() {
    return session.created.map((s) => ({ ...s }))
  },

  /* ── Ufikivu: hali tatu (data, si UI) ──────────────────────── */
  async getVisibilityModel() {
    return [
      {
        id: 'public',
        label: 'Wazi (Public)',
        hint: 'Inaonekana kwenye Gundua na Spaces. Kujiunga ni papo hapo.',
        joinLabel: 'Jiunge',
      },
      {
        id: 'listed',
        label: 'Binafsi — Iliyoorodheshwa',
        hint: 'Utambulisho unaonekana; content haipatikani hadi ujiunge kwa ombi.',
        joinLabel: 'Omba kujiunga',
      },
      {
        id: 'hidden',
        label: 'Binafsi — Fichwa',
        hint: 'Haipatikani kwa kutafuta — mwaliko au kiungo pekee.',
        joinLabel: 'Mwaliko pekee',
      },
    ]
  },

  /* ── Takwimu: halisi pekee (hakuna views/mapato ya kubuni) ── */
  async getStats(id) {
    const item = await compose(id)
    if (!item) return null
    const items = await contentRepository.listSpacePosts(id)
    const events = items.filter((i) => i.sourceKind === 'event').length
    const reactions = items.reduce((n, i) => n + (i.stats?.reactions || 0), 0)
    const comments = items.reduce((n, i) => n + (i.stats?.comments || 0), 0)
    const shares = items.reduce((n, i) => n + (i.stats?.shares || 0), 0)
    return {
      followers: item.followers,
      members: item.members,
      /* Machapisho YALIYOTAPISHWA pekee (rasimu/zilizopangwa hazihesabiwi) */
      posts: items.filter((i) => (i.status || 'published') === 'published').length,
      events,
      reactions,
      comments,
      shares,
      /* Tahadhari ya ukweli: hakuna views/wachunguzi wa kubuni */
      note: 'Takwimu hizi ni za kikao hiki cha prototype — ni content na mwingiliano uliopo.',
    }
  },

  /* ── Workspace ya Private Channel (Owner & Admin) ────────────
     Chanzo: RECORD ya timu ile ile (team) + umiliki. Hakuna mfumo
     mpya wa roles: hii ni view/derivation tu. */

  async getAccess(id, userId = null) {
    const uid = userId || me.id
    const item = await compose(id)
    if (!item) return { state: 'missing', role: null, teamEntry: null, isPrivateLike: false, type: null }
    if (item.type !== 'channel') return { state: 'denied', role: null, teamEntry: null, isPrivateLike: false, type: item.type }
    const entry = (item.team || []).find((t) => t.userId === uid) || null
    const ownedByMe = uid === me.id && item.owned
    const role = entry?.role || (ownedByMe ? 'Owner' : null)
    const isPrivateLike = !!item.privateChannel
    if (!role || !['Owner', 'Admin'].includes(role)) {
      return { state: 'denied', role, teamEntry: entry, isPrivateLike, type: item.type, channelName: item.name }
    }
    return { state: 'ok', role, teamEntry: entry, isPrivateLike, type: item.type, channelName: item.name, handle: item.handle }
  },

  /* Mabadiliko ya ruhusa za Admin — Owner pekee; kwenye record ile ile */
  async setTeamPermissions(id, userId, perms, actorId = null) {
    const item = await compose(id)
    if (!item) return { changed: false, reason: 'missing' }
    const actor = actorId || me.id
    const isOwner = (actor === me.id && item.owned) || (item.team || []).some((t) => t.userId === actor && t.role === 'Owner')
    if (!isOwner) return { changed: false, reason: 'owner-only' }
    const target = (item.team || []).find((t) => (t.userId || t.id) === userId)
    if (!target || !['Admin', 'Moderator'].includes(target.role)) {
      return { changed: false, reason: 'admin-only' }
    }
    if (!Array.isArray(perms)) return { changed: false, reason: 'invalid' }
    session.perms[`${id}:${userId}`] = perms
    const updated = withPerms(id, item.team).find((t) => (t.userId || t.id) === userId)
    audit(id, 'ruhusa', `Ruhusa za ${userId} (${target.role}) zimebadilishwa`)
    return { changed: true, id, userId, role: updated.role, perms: [...perms] }
  },

  isAttending(eventId) {
    return !!session.attending[eventId]
  },

  listMyRequests() {
    return Object.keys(session.requests).filter((k) => session.requests[k])
  },

  /* ══ Community platform (additive — hakuna jedwali mipya) ═══ */

  /** Ombi la kujiunga linaingia pia kwenye daftari la mmiliki
      (single-user mock: mwombaji ni 'me'; hii ndiyo njia halisi
      ya kupima approval workflow bila data iliyobuniwa). */
  async requestJoinIncoming(type, id, user = null) {
    const item = await compose(id)
    if (!item) return { requested: false }
    const uid = user?.id || 'me'
    /* Mmiliki hawezi kuomba nafasi yake — lakini maombi ya WENGINE
       kwenye nafasi yake YANAPOKEWA (approval workflow). */
    if (item.owned && uid === 'me') return { requested: false, reason: 'owner' }
    const list = session.incoming[id] || (session.incoming[id] = [])
    if (list.some((r) => r.userId === uid && r.status === 'pending')) {
      return { requested: true, already: true }
    }
    list.unshift({
      userId: uid,
      name: user?.name || 'Wewe',
      at: 'sasa',
      status: 'pending',
    })
    return { requested: true }
  },

  /** Maombi yaliyopokelewa kwenye nafasi hii (Owner/Admin view) */
  listJoinRequests(spaceId) {
    return (session.incoming[spaceId] || []).map((r) => ({ ...r }))
  },

  /** Kukubali/kataa ombi la kujiunga — Owner/Admin pekee (hapa:
      mmiliki wa nafasi; service huthibitisha role). */
  async reviewJoinRequest(spaceId, userId, decision, actorId = null) {
    const item = await compose(spaceId)
    if (!item) return { changed: false, reason: 'missing' }
    const actor = actorId || 'me'
    const isOwner = item.owned && actor === 'me'
    if (!isOwner) return { changed: false, reason: 'owner-only' }
    const list = session.incoming[spaceId] || []
    const row = list.find((r) => r.userId === userId && r.status === 'pending')
    if (!row) return { changed: false, reason: 'not-found' }
    if (decision !== 'approved' && decision !== 'rejected') {
      return { changed: false, reason: 'invalid' }
    }
    row.status = decision
    if (decision === 'approved') {
      await gunduaRepository.join(item.type === 'channel' ? 'channel' : 'community', spaceId)
      session.requests[spaceId] = false
      /* G12: tarehe ya kujiunga baada ya idhini */
      session.joinedAt[spaceId] = {
        ...(session.joinedAt[spaceId] || {}),
        [userId]: session.joinedAt[spaceId]?.[userId] || Date.now(),
        me: session.joinedAt[spaceId]?.me || Date.now(),
      }
    }
    audit(spaceId, 'ombi', `${decision === 'approved' ? 'Kubali' : 'Kataa'} ombi la ${userId}`)
    return { changed: true, userId, status: decision }
  },

  /** Community config (Stage 5/6/7/9) — defaults + record + overrides.
      Owner pekee huandika; kusoma = hadi mtu yeyote anayeweza kuona
      nafasi (hakuna siri kwenye vipengele vya kuonyeshwa). */
  async getCommunityConfig(spaceId) {
    const item = await compose(spaceId)
    if (!item) return null
    const base = item.communityConfig || {}
    const override = session.config[spaceId] || {}
    return { ...base, ...override }
  },

  async setCommunityConfig(spaceId, patch, actorId = null) {
    const item = await compose(spaceId)
    if (!item) return { changed: false, reason: 'missing' }
    const actor = actorId || 'me'
    if (!(item.owned && actor === 'me')) return { changed: false, reason: 'owner-only' }
    if (!patch || typeof patch !== 'object') return { changed: false, reason: 'invalid' }
    const prev = session.config[spaceId] || {}
    session.config[spaceId] = { ...prev, ...patch }
    audit(spaceId, 'config', `Usanidi umebadilishwa: ${Object.keys(patch).join(', ')}`)
    return { changed: true, config: await this.getCommunityConfig(spaceId) }
  },

  /** Featured groups (Community presentation — si mamlaka ya kikundi) */
  listFeaturedGroups(spaceId) {
    return [...(session.featuredGroups[spaceId] || [])]
  },

  /** Featured POSTS (Home ▸ Vilivyoteuliwa) — presentation only,
      hakuna nakili ya chapisho, hakuna mamlaka mapya. */
  listFeaturedPosts(spaceId) {
    return [...(session.featuredPosts?.[spaceId] || [])]
  },

  async setFeaturedPost(spaceId, postId, on, actorId = null) {
    const item = await compose(spaceId)
    if (!item) return { changed: false, reason: 'missing' }
    const actor = actorId || 'me'
    if (!(item.owned && actor === 'me')) return { changed: false, reason: 'owner-only' }
    audit(spaceId, 'teua', `Chapisho ${postId}: ${on ? 'kimebandikwa' : 'kimeondolewa'}`)
    session.featuredPosts = session.featuredPosts || {}
    const cur = new Set(session.featuredPosts[spaceId] || [])
    if (on) cur.add(postId)
    else cur.delete(postId)
    session.featuredPosts[spaceId] = [...cur]
    return { changed: true, featured: [...cur] }
  },

  /** Hariri utambulisho wa Jumuiya (Owner pekee) — mock record. */
  /* ── M01: rasimu/preview/chapisha/uleo la usanidi wa Nyumbani ── */
  getCommunityDraft(spaceId) {
    /* session = module-level */
    return session.communityDrafts?.[spaceId] || null
  },
  saveCommunityDraft(spaceId, draft) {
    if (!draft || typeof draft !== 'object') return { saved: false }
    /* session = module-level */
    session.communityDrafts = {
      ...(session.communityDrafts || {}),
      [spaceId]: { ...draft, savedAt: Date.now() },
    }
    return { saved: true }
  },
  clearCommunityDraft(spaceId) {
    /* session = module-level */
    if (session.communityDrafts) delete session.communityDrafts[spaceId]
    return { cleared: true }
  },
  /* Chapisha: rasimu → config hai + snapshot kwenye uleolifu (toleo). */
  async publishCommunityConfig(spaceId, draft) {
    if (!draft || typeof draft !== 'object') return { changed: false, reason: 'invalid-draft' }
    const item = await compose(spaceId)
    if (!item) return { changed: false, reason: 'missing' }
    const actor = 'me'
    if (!(item.owned && actor === 'me')) return { changed: false, reason: 'owner-only' }
    /* session = module-level */
    const merged = mergeConfigLike(session.config?.[spaceId], draft)
    session.config = { ...(session.config || {}), [spaceId]: merged }
    const versions = session.communityVersions?.[spaceId] || []
    const entry = { at: Date.now(), by: 'me', snapshot: { ...merged }, n: versions.length + 1 }
    session.communityVersions = {
      ...(session.communityVersions || {}),
      [spaceId]: [...versions, entry].slice(-20),
    }
    if (session.communityDrafts) delete session.communityDrafts[spaceId]
    audit(spaceId, 'toleo', `Rasimu imechapishwa kama toleo ${entry.n}`)
    return { changed: true, version: entry.n }
  },
  listCommunityVersions(spaceId) {
    /* session = module-level */
    return (session.communityVersions?.[spaceId] || []).map((v) => ({ at: v.at, by: v.by, n: v.n }))
  },
  async restoreCommunityVersion(spaceId, n) {
    const item = await compose(spaceId)
    if (!item) return { changed: false, reason: 'missing' }
    const actor = 'me'
    if (!(item.owned && actor === 'me')) return { changed: false, reason: 'owner-only' }
    /* session = module-level */
    const versions = session.communityVersions?.[spaceId] || []
    const snap = versions.find((v) => v.n === n)?.snapshot
    if (!snap) return { changed: false, reason: 'version-not-found' }
    session.config = { ...(session.config || {}), [spaceId]: { ...snap } }
    const entry = { at: Date.now(), by: 'me', snapshot: { ...snap }, n: versions.length + 1 }
    session.communityVersions = {
      ...(session.communityVersions || {}),
      [spaceId]: [...versions, entry].slice(-20),
    }
    audit(spaceId, 'toleo', `Toleo ${n} limerudishwa (toleo jipya ${entry.n})`)
    return { changed: true, restored: n, version: entry.n }
  },
  /* Delegation: badilisha nafasi kwenye timu (Admin ↔ Member) —
     Owner pekee; role hii inaonekana kwenye permsFor() upande wa service. */
  async setTeamRole(spaceId, userId, role, actorId = null) {
    if (!['Admin', 'Moderator', 'Member'].includes(role)) return { changed: false, reason: 'invalid-role' }
    const item = await compose(spaceId)
    if (!item) return { changed: false, reason: 'missing' }
    const actor = actorId || 'me'
    if (!(item.owned && actor === 'me')) return { changed: false, reason: 'owner-only' }
    /* Kumbukumbu timu kwenye override ya kikao (persist ya mabadiliko) */
    if (!session.teamOverrides[spaceId]) {
      session.teamOverrides[spaceId] = (item.team || []).map((t) => ({ ...t }))
    }
    const entry = session.teamOverrides[spaceId].find((t) => (t.userId || t.id) === userId)
    if (!entry) return { changed: false, reason: 'not-on-team' }
    if (entry.role === 'Owner') return { changed: false, reason: 'owner-immutable' }
    entry.role = role
    if (role !== 'Admin') delete entry.perms
    else if (!Array.isArray(entry.perms) || entry.perms.length === 0) delete entry.perms
    audit(spaceId, 'timu', `Nafasi ya ${userId} → ${role}`)
    return { changed: true, role }
  },
  /* ── Control System: Kumbukumbu (audit) ─────────────────── */
  logAudit(spaceId, action, detail = '') {
    audit(spaceId, action, detail)
    return { logged: true }
  },
  listAudit(spaceId) {
    return [...(session.auditLog[spaceId] || [])]
  },

  /* ── Control System: Uhamisho wa umiliki ────────────────── */
  async transferOwnership(spaceId, newOwnerId, actorId = null) {
    const item = await compose(spaceId)
    if (!item) return { changed: false, reason: 'missing' }
    const actor = actorId || 'me'
    if (!(item.owned && actor === 'me')) return { changed: false, reason: 'owner-only' }
    if (!newOwnerId || newOwnerId === 'me') return { changed: false, reason: 'invalid-target' }
    /* Lengo lazima liwe mwanachama wa nafasi hii (timu au orodha) */
    const onTeam = (item.team || []).find((t) => (t.userId || t.id) === newOwnerId)
    const inMembers = (spacesMembers[spaceId] || []).includes(newOwnerId)
    const knownUser = !!users[newOwnerId]
    if (!onTeam && !inMembers && !knownUser) return { changed: false, reason: 'target-not-member' }
    /* Hifadhi timu kwenye override (persist) */
    if (!session.teamOverrides[spaceId]) {
      session.teamOverrides[spaceId] = (item.team || []).map((t) => ({ ...t }))
    }
    const team = session.teamOverrides[spaceId]
    for (const t of team) {
      const uid = t.userId || t.id
      if (uid === newOwnerId) {
        t.role = 'Owner'
        delete t.perms
      } else if (uid === 'me' || uid === actor) {
        t.role = 'Admin'
      }
    }
    if (!team.some((t) => (t.userId || t.id) === newOwnerId)) {
      team.push({ userId: newOwnerId, role: 'Owner' })
    }
    session.transferred[spaceId] = newOwnerId
    audit(spaceId, 'umiliki', `Umiliki umehamishwa → ${newOwnerId} (wewe sasa Admin)`)
    return {
      changed: true,
      newOwner: newOwnerId,
      note: `Umiliki umehamishwa kwa ${newOwnerId} — wewe sasa Admin.`,
    }
  },

  /* ── Control System: Dharura (emergency) ────────────────── */
  async setEmergency(spaceId, patch, actorId = null) {
    const item = await compose(spaceId)
    if (!item) return { changed: false, reason: 'missing' }
    const actor = actorId || 'me'
    if (!(item.owned && actor === 'me')) return { changed: false, reason: 'owner-only' }
    if (!patch || typeof patch !== 'object') return { changed: false, reason: 'invalid' }
    const prevCfg = session.config[spaceId] || {}
    const prevEm = prevCfg.emergency || {}
    const nextEm = {
      lockdown: false,
      postingPaused: false,
      announcement: '',
      ...prevEm,
      ...patch,
      at: Date.now(),
    }
    session.config[spaceId] = { ...prevCfg, emergency: nextEm }
    const flags = [
      nextEm.lockdown ? 'lockdown' : null,
      nextEm.postingPaused ? 'posting-simamishwa' : null,
    ].filter(Boolean)
    audit(spaceId, 'dharura', flags.length ? `Hali ya dharura: ${flags.join(', ')}` : 'Hali ya dharura imeondolewa')
    return { changed: true, emergency: nextEm }
  },

  /* ── Control System: Migogoro (disputes) ────────────────── */
  async fileDispute(spaceId, { target = '', reason = '' } = {}, actorId = null) {
    const item = await compose(spaceId)
    if (!item) return { filed: false, reason: 'missing' }
    if (!String(reason || '').trim()) return { filed: false, reason: 'reason-required' }
    const actor = actorId || 'me'
    const list = session.disputes[spaceId] || (session.disputes[spaceId] = [])
    const id = `dp-${spaceId}-${list.length + 1}-${Date.now().toString(36)}`
    list.unshift({
      id,
      by: actor,
      target: String(target || item.name).slice(0, 120),
      reason: String(reason).slice(0, 500),
      status: 'open',
      at: Date.now(),
      note: '',
    })
    audit(spaceId, 'mgogoro', `Mgogoro umewasilishwa: ${String(target || item.name).slice(0, 60)}`)
    return { filed: true, id }
  },

  listDisputes(spaceId) {
    return [...(session.disputes[spaceId] || [])].map((d) => ({ ...d }))
  },

  async resolveDispute(spaceId, disputeId, status, note = '', actorId = null) {
    if (!['resolved', 'dismissed'].includes(status)) return { changed: false, reason: 'invalid-status' }
    const item = await compose(spaceId)
    if (!item) return { changed: false, reason: 'missing' }
    const actor = actorId || 'me'
    if (!(item.owned && actor === 'me')) return { changed: false, reason: 'owner-only' }
    const row = (session.disputes[spaceId] || []).find((d) => d.id === disputeId)
    if (!row) return { changed: false, reason: 'not-found' }
    if (row.status !== 'open') return { changed: false, reason: 'already-closed' }
    row.status = status
    row.note = String(note || '').slice(0, 300)
    row.closedAt = Date.now()
    audit(spaceId, 'mgogoro', `Mgogoro ${disputeId} → ${status === 'resolved' ? 'umetatuliwa' : 'umeondolewa'}`)
    return { changed: true, status }
  },

  /* ── Control System: Kanuni za Jumuiya ──────────────────── */
  async setSpaceRules(spaceId, rules, actorId = null) {
    const item = await compose(spaceId)
    if (!item) return { changed: false, reason: 'missing' }
    const actor = actorId || 'me'
    if (!(item.owned && actor === 'me')) return { changed: false, reason: 'owner-only' }
    if (!Array.isArray(rules)) return { changed: false, reason: 'invalid' }
    session.rulesOverrides[spaceId] = rules.map((r) => String(r).slice(0, 200)).filter(Boolean).slice(0, 12)
    audit(spaceId, 'kanuni', `Kanuni zimebadilishwa (${session.rulesOverrides[spaceId].length} orodha)`)
    return { changed: true, rules: [...session.rulesOverrides[spaceId]] }
  },

  async updateCommunityIdentity(spaceId, patch, actorId = null) {
    const item = await compose(spaceId)
    if (!item) return { changed: false, reason: 'missing' }
    const actor = actorId || 'me'
    if (!(item.owned && actor === 'me')) return { changed: false, reason: 'owner-only' }
    const allowed = ['name', 'tagline', 'category', 'purpose', 'bio']
    let changed = false
    for (const key of allowed) {
      if (typeof patch?.[key] === 'string') {
        item[key] = patch[key]
        changed = true
      }
    }
    if (changed) audit(spaceId, 'utambulisho', `Utambulisho umebadilishwa: ${Object.keys(patch).join(', ')}`)
    return { changed, space: { name: item.name, tagline: item.tagline, category: item.category } }
  },

  async setFeaturedGroup(spaceId, groupId, on, actorId = null) {
    const item = await compose(spaceId)
    if (!item) return { changed: false, reason: 'missing' }
    const actor = actorId || 'me'
    if (!(item.owned && actor === 'me')) return { changed: false, reason: 'owner-only' }
    audit(spaceId, 'teua', `Kikundi ${groupId}: ${on ? 'kimeongezwa' : 'kimeondolewa'} kwenye vilivyoteuliwa`)
    const cur = new Set(session.featuredGroups[spaceId] || [])
    if (on) cur.add(groupId)
    else cur.delete(groupId)
    session.featuredGroups[spaceId] = [...cur]
    return { changed: true, featured: [...cur] }
  },
}

/* Mpangilio: zangu mbele, kisha ukubwa wa wanachama */
function byRelevance(a, b) {
  return (
    Number(b.owned) - Number(a.owned) ||
    Number(b.joined) - Number(a.joined) ||
    (b.members ?? 0) - (a.members ?? 0) ||
    String(a.name).localeCompare(String(b.name))
  )
}

/* ── Vizuizi vya channel (C3 Audience) — session, si chat ─── */
const CHANNEL_BLOCK_METHODS = {
  listChannelBlocks(spaceId) {
    return (session.channelBlocks[spaceId] || []).map((b) => ({ ...b }))
  },
  blockChannelUser(spaceId, person) {
    if (!spaceId || !person?.id) return { changed: false, reason: 'invalid' }
    const blockedSpace = channelOf(spaceId) || session.created.find((row) => row.id === spaceId && row.privateConfig)
    if (blockedSpace?.privateConfig) {
      let actorId = null
      try { actorId = requireSessionActor() }
      catch (err) { return { changed: false, reason: err.code } }
      const decision = decideBlock(blockedSpace, actorId, person.id)
      if (!decision.ok) return { changed: false, reason: decision.code }
      blockedSpace.channelBlocks = blockedSpace.channelBlocks || []
      if (!blockedSpace.channelBlocks.some((row) => row.blockerId === actorId && row.blockedId === person.id)) {
        blockedSpace.channelBlocks.push({ blockerId: actorId, blockedId: person.id })
      }
      blockedSpace.blockedIds = blockedSpace.blockedIds || []
      if (!blockedSpace.blockedIds.includes(person.id)) blockedSpace.blockedIds.push(person.id)
    }
    const list = session.channelBlocks[spaceId] || (session.channelBlocks[spaceId] = [])
    if (list.some((b) => b.id === person.id)) return { changed: blockedSpace?.privateConfig ? true : false, reason: blockedSpace?.privateConfig ? undefined : 'already', id: person.id }
    list.unshift({
      id: person.id,
      name: person.name || 'Mwanachama',
      handle: person.handle || '',
      at: Date.now(),
    })
    return { changed: true, id: person.id }
  },
  unblockChannelUser(spaceId, userId) {
    const channel = channelOf(spaceId)
    if (channel?.privateConfig) {
      let actorId = null
      try { actorId = requireSessionActor() }
      catch (err) { return { changed: false, reason: err.code } }
      const decision = decideUnblock(channel, actorId, userId)
      if (!decision.ok) return { changed: false, reason: decision.code }
      if (decision.scope === 'own') {
        channel.channelBlocks = (channel.channelBlocks || []).filter((row) => !(row.blockerId === actorId && row.blockedId === userId))
      } else {
        channel.channelBlocks = (channel.channelBlocks || []).filter((row) => row.blockedId !== userId)
      }
      if (!(channel.channelBlocks || []).some((row) => row.blockedId === userId)) {
        channel.blockedIds = (channel.blockedIds || []).filter((id) => id !== userId)
      }
    }
    const list = session.channelBlocks[spaceId] || []
    const next = list.filter((b) => b.id !== userId)
    if (next.length === list.length && !channel?.privateConfig) return { changed: false, reason: 'not-found' }
    session.channelBlocks[spaceId] = next
    return { changed: true, id: userId, /* HAKUNA auto-follow: unabaki hivyo alivyo */ }
  },
}
Object.assign(repository, CHANNEL_BLOCK_METHODS)

/* Wafuatiliaji wa channel: chanzo kimoja = gunduaRepository (follow actions) */
repository.listChannelFollowers = (id) => gunduaRepository.listChannelFollowers(id)

function channelRecord(id) {
  const space = session.created.find((s) => s.id === id && s.isPrivateChannel)
  if (!space) {
    const e = new Error('Channel binafsi haipo.')
    e.code = 'not_found'
    throw e
  }
  return ensurePrivateState(space, getSessionActor())
}

Object.assign(repository, {
  async getPrivateConfig(id) {
    requireSessionActor()
    const space = channelRecord(id)
    const actorId = getSessionActor()
    const { actorRole } = await import('../privateChannelRuntime.js')
    const actor = actorRole(space, actorId)
    if (!actor.active) {
      const e = new Error('Haipatikani.')
      e.code = 'unavailable'
      throw e
    }
    const owner = actor.role === 'owner'
    return {
      config: space.privateConfig,
      role: actor.role,
      canEdit: owner,
      members: owner ? space.privateMembers : [],
      requests: owner ? space.privateRequests.filter((r) => r.status === 'pending') : [],
    }
  },
  async updatePrivateConfig(id, patch) {
    const space = channelRecord(id)
    return updateConfig(space, undefined, patch)
  },
  async requestPrivateJoin(id, userId, opts = {}) {
    const space = channelRecord(id)
    return requestPrivateJoinState(space, userId, opts)
  },
  async acceptPrivateInvite(id, token, userId) {
    const space = channelRecord(id)
    const tokenHash = await hashToken(token)
    return requestPrivateJoinState(space, userId, { tokenHash })
  },
  async createPrivateInvite(id, opts = {}) {
    const space = channelRecord(id)
    return createInvite(space, undefined, opts)
  },
  async revokePrivateInvite(id, inviteId) {
    const space = channelRecord(id)
    return revokeInvite(space, undefined, inviteId)
  },
  async approvePrivateRequest(id, userId, approve = true) {
    const space = channelRecord(id)
    return decideRequest(space, undefined, userId, approve)
  },
  async assertPrivatePublish(id, payload, userId) {
    const space = session.created.find((s) => s.id === id && s.privateConfig)
    if (!space) return { ok: true, skipped: true }
    return assertPublish(ensurePrivateState(space), userId, payload)
  },
  async assertPrivateInteract(id, action, userId) {
    const space = session.created.find((s) => s.id === id && s.privateConfig)
    if (!space) return { ok: true, skipped: true }
    return assertInteract(ensurePrivateState(space), userId, action)
  },
  listPrivateDirectory() {
    return session.created.map(publicDirectoryCard).filter(Boolean)
  },
  async managePrivatePost(id, postId, action, userId) {
    const space = session.created.find((row) => row.id === id && row.privateConfig)
    if (!space) return { skipped: true }
    const actorId = requireSessionActor(userId)
    const known = [...(space.privatePosts || []), ...(space._rememberedPosts || [])]
    const post = known.find((item) => item.id === postId)
    return assertManage(space, actorId, action, { isAuthor: post?.authorId === actorId })
  },
  async readPrivatePost(id, postId, userId) {
    const actorId = requireSessionActor(userId)
    const space = session.created.find((row) => row.id === id && row.privateConfig)
    if (!space || !canRead(space, actorId)) return { state: 'unavailable' }
    const listed = await contentRepository.listSpacePosts(id, actorId)
    const post = (listed || []).find((item) => item.id === postId)
    if (!post) return { state: 'unavailable' }
    return {
      state: 'ok',
      post: {
        id: post.id,
        kind: post.kind,
        status: post.status,
        text: post.text,
        authorId: post.authorId || post.userId,
        spaceId: id,
        access: 'restricted',
      },
    }
  },
  async readPrivateChannel(id, userId) {
    const actorId = requireSessionActor(userId)
    const space = session.created.find((row) => row.id === id && row.privateConfig)
    if (!space) return { state: 'unavailable' }
    return readChannel(space, actorId)
  },
  async removePrivateMember(id, targetId, userId) {
    const space = channelRecord(id)
    return removeMember(space, userId, targetId)
  },
  async changePrivateRole(id, targetId, role, userId) {
    const space = channelRecord(id)
    return changeRole(space, userId, targetId, role)
  },
})

export const mockSpacesRepository = repository

/* Jina lifupi kwa matumizi ya ndani ya repository (compose haipo nje) */
export const SPACES_TYPES = SPACE_TYPES
