// ══════════════════════════════════════════════════════════════
// PASIHAI — REPOSITORY: IDENTITY
//
// CONTRACT (haitegemei provider yoyote — si Firebase-specific):
//   getCurrentUser()  → Promise<Entity>        mtumiaji wa kifaa hiki
//   getUser(id)       → Promise<Entity|null>   entity kwa id
//   listUsers()       → Promise<Entity[]>      wote wanaojulikana
//   listChannelSuggestions() → Promise<Entity[]>  channels za kupendekeza
//
// MAHUSIANO YA MTUMIAJI (chanzo kimoja cha ukweli — subscriptions):
//   isFollowing(id) · toggleFollow(id) · listFollowed()
//   Chanzo kimoja: Home (Channels), Gundua (Channels) na wasifu wote
//   wanasoma hali ileile — hakuna store ya pili ya "kufuata".
//
// IMPLEMENTATION YA SASA : Mock (inasoma src/data/mock.js)
// IMPLEMENTATION ZA BAADAYE: FirebaseIdentityRepository | LocalIdentityRepository
// ══════════════════════════════════════════════════════════════

import { users, me, channelSuggestions } from '../mock.js'

/* ── Hali ya kikao: ninayefuata (chanzo kimoja) ─────────────
   Inaanza kutoka data ya mock (relationship: 'Unafuatilia'),
   kisha inabadilika kwa vitendo vya mtumiaji. */
const follows = {}

/** Kufuata kunahusu entities zinazofuatika PEKEE (channel · business ·
    creator). Mahusiano mengine (Rafiki · Hub) hayaandikwi hapa. */
const FOLLOWABLE = new Set(['Unafuatilia', 'Hujafuatilia'])

function initFollows() {
  if (Object.keys(follows).length) return
  for (const u of Object.values(users)) {
    if (FOLLOWABLE.has(u.relationship)) follows[u.id] = u.relationship === 'Unafuatilia'
  }
}
initFollows()

/** Rangi ya uhusiano kwa entity (inatumika UI: "Unafuatilia" / "Hujafuatilia") */
function withRelationship(entity) {
  if (!entity) return entity
  if (!(entity.id in follows)) return entity
  return { ...entity, relationship: follows[entity.id] ? 'Unafuatilia' : 'Hujafuatilia' }
}

/* Wasifu wangu: mabadiliko ya kikao (halisi — bila backend) */
const profilePatch = {}

export const mockIdentityRepository = {
  async getCurrentUser() {
    return { ...me, ...profilePatch }
  },

  async getUser(id) {
    if (!id) return null
    if (id === me.id) return me
    return withRelationship(users[id] ?? null)
  },

  async listUsers() {
    return Object.values(users).map(withRelationship)
  },

  /* Ukaguzi wa uniqueness wa channel username (Private Channel · Page1).
     Mock data ni ya kudumu hapa — exact match kwenye handle/username. */
  async findUserByUsername(username) {
    const u = String(username || '')
      .toLowerCase()
      .replace(/^@+/, '')
    if (!u) return null
    const hit = Object.values(users).find((x) => {
      const h = (x.handle || '').toLowerCase().replace(/^@+/, '')
      const un = String(x.username || '').toLowerCase()
      return h === u || (un && un === u)
    })
    if (!hit) return null
    return { id: hit.id, name: hit.name || '', handle: hit.handle || '' }
  },

  async searchUsers(query, limit = 8) {
    const q = (query || '').toLowerCase()
    if (!q) return []
    return Object.values(users)
      .filter((u) =>
        (u.name || '').toLowerCase().includes(q) ||
        (u.handle || '').toLowerCase().includes(q)
      )
      .slice(0, limit)
      .map((u) => ({
        id: u.id,
        name: u.name,
        handle: u.handle || '',
        avatarUrl: u.avatar || null,
        type: u.type || 'person',
      }))
  },

  async listChannelSuggestions() {
    return channelSuggestions.map((id) => users[id]).filter(Boolean).map(withRelationship)
  },

  /** Sasisha wasifu wangu (jina · bio · eneo) — hali ya kikao */
  async updateProfile(patch) {
    Object.assign(profilePatch, patch)
    return { ...me, ...profilePatch }
  },

  async uploadAvatar(file) {
    if (!file) throw new Error('Chagua picha ya wasifu kwanza.')
    if (file.size > 5 * 1024 * 1024) throw new Error('Picha ni kubwa sana (max 5MB)')
    const url = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(file)
      : ''
    if (!url) throw new Error('Kivinjari hakiwezi kusoma picha hii.')
    Object.assign(profilePatch, { avatarUrl: url })
    return { url }
  },

  async uploadCover(file) {
    if (!file) throw new Error('Chagua cover kwanza.')
    if (file.size > 5 * 1024 * 1024) throw new Error('Picha ni kubwa sana (max 5MB)')
    const url = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(file)
      : ''
    if (!url) throw new Error('Kivinjari hakiwezi kusoma picha hii.')
    Object.assign(profilePatch, { coverUrl: url })
    return { url }
  },

  /* ── Kufuata (subscriptions) ────────────────────────────── */

  async listFollowed() {
    return Object.keys(follows).filter((id) => follows[id])
  },

  async isFollowing(id) {
    return !!follows[id]
  },

  async toggleFollow(id, on) {
    follows[id] = typeof on === 'boolean' ? on : !follows[id]
    return { id, following: follows[id] }
  },
}
