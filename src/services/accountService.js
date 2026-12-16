// ══════════════════════════════════════════════════════════════
// PASIHAI — APPLICATION SERVICE: ACCOUNT / IDENTITY
//
//   getCurrentUser()  → Entity            mtumiaji wa kifaa hiki
//   getProfile(id)    → Entity|null       wasifu wa umma wa entity
//   listDirectory()   → Entity[]          wote wanaojulikana
//   getEntityVocabulary() → {roles, actions}  ROLE ≠ RELATIONSHIP ≠ ACTION
//
// HALI YA DOMAIN: hii ni seam ya KUSOMA identity pekee. Haianzishi
// model mpya ya Identity/Entity/Relationship/Role/Visibility/Permission —
// hiyo inasubiri maamuzi ya ADW-02.
// ══════════════════════════════════════════════════════════════

import { identityRepository, catalogRepository, spacesRepository } from '../data/repositories/index.js'
import { feedService } from './feedService.js'

/* ── CHANNEL USERNAME RULES (Private Channel · Page1) ────────
   Chanzo KIMOA cha kanuni za username: normalize · validate ·
   uniqueness (identityRepository.findUserByUsername). UI haitegemei
   kanuni zake za pekee. */
export function normalizeChannelUsername(raw) {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/\s+/g, '')
}

export function validateChannelUsername(username) {
  if (!username) return { ok: false, reason: 'required' }
  if (username.length < 3 || username.length > 24) return { ok: false, reason: 'length' }
  if (!/^[a-z0-9._]+$/.test(username)) return { ok: false, reason: 'chars' }
  if (/^[._]|[._]$/.test(username)) return { ok: false, reason: 'edges' }
  return { ok: true }
}

export const accountService = {
  normalizeChannelUsername,
  validateChannelUsername,
  /* Ukaguzi wa uniqueness — NI PEKEE ndio nzuri "available":
     error ya mtandau hurushwa (catch hapa na juu) ili UI ionyeshe
     hali ya error, si upatikanaji uliothibitishwa. */
  async checkUsernameAvailable(raw) {
    const username = normalizeChannelUsername(raw)
    const valid = validateChannelUsername(username)
    if (!valid.ok) return { ok: false, reason: valid.reason }
    const user = await identityRepository.findUserByUsername(username)
    return { ok: true, available: !user, username }
  },

  /* Public Channel · Page1: uniqueness ya @handle — watu (users
     ikiwemo channel entities) NA channel/priv handles zilizopo
     (session.created + gunduaPrivateEntities + spaces.slug live).
     Hakuna duplicate handle kwenye system moja. */
  async checkChannelHandleAvailable(raw) {
    const base = await this.checkUsernameAvailable(raw)
    if (!base.ok || !base.available) return base
    const taken = await spacesRepository.isHandleTaken(base.username)
    if (taken) return { ok: true, available: false, username: base.username }
    return base
  },

  async getCurrentUser() {
    return identityRepository.getCurrentUser()
  },

  async getProfile(userId) {
    if (!userId || userId === 'me') return identityRepository.getCurrentUser()
    return identityRepository.getUser(userId)
  },

  async listDirectory() {
    return identityRepository.listUsers()
  },

  /* Utafutaji wa watu (Page4 — admin/mod selection) kupitia
     repository ILIYOPO — hakuna identity system mpya. */
  async searchUsers(query, limit = 8) {
    return identityRepository.searchUsers(query, limit)
  },

  /** Sasisha wasifu wangu (jina · bio · eneo) — hali ya kikao. */
  async updateMyProfile(patch) {
    return identityRepository.updateProfile(patch)
  },

  async uploadAvatar(file) {
    if (!identityRepository.uploadAvatar) {
      throw new Error('Upakiaji wa picha ya wasifu haupatikani kwenye hali hii.')
    }
    return identityRepository.uploadAvatar(file)
  },

  async uploadCover(file) {
    if (!identityRepository.uploadCover) {
      throw new Error('Upakiaji wa picha ya nyuma haupatikani kwenye hali hii.')
    }
    return identityRepository.uploadCover(file)
  },

  /** Content yangu kwa tab ya wasifu: machapisho · kupenda · zilizohifadhiwa. */
  async getMyContent(kind = 'posts') {
    if (kind === 'liked') return feedService.listLikedItems()
    if (kind === 'saved') return feedService.listSaved()
    return feedService.listMine()
  },

  /** Vocabulary ya ROLE (huyu ni nani) na ACTION (nifanye nini). */
  async getEntityVocabulary() {
    return catalogRepository.getEntityVocabulary()
  },
}
