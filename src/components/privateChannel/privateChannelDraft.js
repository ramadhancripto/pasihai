// ══════════════════════════════════════════════════════════════
// PASIHAI — PRIVATE CHANNEL DRAFT (kifurushi cha hatua 1–8)
//
//   PC_STEPS              — hatua8 za Private Channel Creation
//   default…Draft()       — Page1 (utambulisho) + Pages2–6 (config)
//                           kutoka pcOptions.pcDefaults()
//   load/save…Draft()     — persistence kupitia storage util (pasihai_)
//   validatePage1()       — ukaguzi wa lazima kabla ya "Continue"
//
// KANUNI:
//   · Hakuna channel inayoUNDWA kwenye draft hii — ni hali ya UI
//     pekee (Page7 pekee ndio inaunda, kupitia spacesService).
//   · Session-only field (blob: objectURLs) hazihifadhiwi.
//   · Kategoria: taxonomy ILIYPO (spacesService.getCreateModel).
//   · Username rules zipo kwenye accountService (chanzo kimoja).
//   · Quick Setup na Advanced zishiriki DRAFT MOJA (flow key).
// ══════════════════════════════════════════════════════════════

import { storage } from '../../utils/storage.js'
import { validateChannelUsername } from '../../services/accountService.js'
import { pcDefaults } from './pcOptions.js'

export const PC_STEPS = [
  { id: 'identity', label: 'Channel Identity' },
  { id: 'privacy', label: 'Privacy & Access' },
  { id: 'membership', label: 'Membership Configuration' },
  { id: 'team', label: 'Owner & Admin Team' },
  { id: 'publishing', label: 'Publishing' },
  { id: 'engagement', label: 'Engagement & Safety' },
  { id: 'review', label: 'Final Review & Create' },
  { id: 'created', label: 'Created Channel Preview' },
]

export const PC_STORAGE_KEY = 'privateChannelDraft'
export const PC_CREATED_KEY = 'privateChannelCreated'

/* Kikomo cha utambulisho (sensible limits — Page1) */
export const PC_NAME_MIN = 3
export const PC_NAME_MAX = 60
export const PC_DESC_MIN = 10
export const PC_DESC_MAX = 300

/* Chaguo za Page1 — G (lugha) na H (kusudi) */
export const PC_LANGUAGES = [
  { id: 'sw', label: 'Swahili' },
  { id: 'en', label: 'English' },
  { id: 'both', label: 'Both' },
]

export const PC_PURPOSES = [
  { id: 'discussion', label: 'Discussion & Community' },
  { id: 'announcements', label: 'Announcements' },
  { id: 'learning', label: 'Learning & Knowledge' },
  { id: 'mixed', label: 'Mixed Community' },
]

/* Keys za session-only — blob: URLs hazitabaki baada ya reload */
const SESSION_KEYS = ['profileLocalUrl', 'coverLocalUrl']

export function defaultPrivateChannelDraft() {
  return {
    step: 1,
    flow: 'quick', // 'quick' | 'advanced' — state MOJA kwa flows zote
    quickDefaultsApplied: false,
    createdId: '', // imejazwa na Page7 baada ya mafanikio pekee
    // A. Utambulisho (Page1)
    name: '',
    username: '',
    usernameStatus: 'idle', // idle | checking | available | taken | error | invalid | required
    description: '',
    category: 'Jumla',
    language: 'sw',
    purpose: 'discussion',
    profileUrl: '',
    coverUrl: '',
    // session-only (huhifadhiwi):
    profileLocalUrl: '',
    coverLocalUrl: '',
    // Pages 2–6 (config — chanzo: pcOptions.pcDefaults())
    ...pcDefaults(),
  }
}

function normalizeForStorage(draft) {
  const clean = { ...draft }
  for (const key of SESSION_KEYS) clean[key] = ''
  if (clean.usernameStatus === 'checking') clean.usernameStatus = 'idle'
  clean.step = Number.isInteger(clean.step)
    ? Math.min(Math.max(clean.step, 1), PC_STEPS.length)
    : 1
  clean.flow = clean.flow === 'advanced' ? 'advanced' : 'quick'
  return clean
}

export function loadPrivateChannelDraft() {
  const base = defaultPrivateChannelDraft()
  try {
    const saved = storage.get(PC_STORAGE_KEY)
    if (saved && typeof saved === 'object') {
      const merged = { ...base, ...normalizeForStorage(saved) }
      // Nested config objects: hifadhi keys mpya za baadaye
      merged.permissions = { ...base.permissions, ...(saved.permissions || {}) }
      merged.contentTypes = { ...base.contentTypes, ...(saved.contentTypes || {}) }
      merged.adminIds = Array.isArray(saved.adminIds) ? saved.adminIds : []
      merged.modIds = Array.isArray(saved.modIds) ? saved.modIds : []
      return merged
    }
  } catch {
    /* storage isipatikana — draft mpya */
  }
  return base
}

export function savePrivateChannelDraft(draft) {
  try {
    storage.set(PC_STORAGE_KEY, normalizeForStorage(draft))
  } catch {
    /* quota/privacy mode — draft inabaki kwenye memory */
  }
}

export function clearPrivateChannelDraft() {
  try {
    storage.remove(PC_STORAGE_KEY)
  } catch {
    /* hakuna kitu */
  }
}

/* Channel iliyoUNDWA (Page7) — Page8 inaisoma hapa */
export function saveCreatedChannel(channel) {
  try {
    storage.set(PC_CREATED_KEY, channel)
  } catch {
    /* memory only */
  }
}

export function loadCreatedChannel() {
  try {
    const c = storage.get(PC_CREATED_KEY)
    return c && typeof c === 'object' && c.id ? c : null
  } catch {
    return null
  }
}

export function clearCreatedChannel() {
  try {
    storage.remove(PC_CREATED_KEY)
  } catch {
    /* noop */
  }
}

/** Ukaguzi wa lazima kabla ya "Continue" (Page1).
 *  descRequired=false kwa Quick Setup (maelezo ni si lazima huko). */
export function validatePage1(draft, { descRequired = true } = {}) {
  const errors = {}

  const name = String(draft?.name || '').trim()
  if (!name) errors.name = 'Channel name is required.'
  else if (name.length < PC_NAME_MIN) {
    errors.name = `Channel name must be at least ${PC_NAME_MIN} characters.`
  } else if (name.length > PC_NAME_MAX) {
    errors.name = `Channel name must be ${PC_NAME_MAX} characters or fewer.`
  }

  const usernameCheck = validateChannelUsername(draft?.username || '')
  if (!usernameCheck.ok) {
    errors.username =
      usernameCheck.reason === 'required'
        ? 'Channel username is required.'
        : usernameCheck.reason === 'length'
          ? 'Username must be 3–24 characters.'
          : 'Use only lowercase letters, numbers, dots and underscores.'
  }

  const description = String(draft?.description || '').trim()
  if (descRequired) {
    if (!description) errors.description = 'Channel description is required.'
    else if (description.length < PC_DESC_MIN) {
      errors.description = `Write at least ${PC_DESC_MIN} characters describing the community.`
    } else if (description.length > PC_DESC_MAX) {
      errors.description = `Keep the description under ${PC_DESC_MAX} characters.`
    }
  } else if (description && description.length < PC_DESC_MIN) {
    errors.description = `Description must be empty or at least ${PC_DESC_MIN} characters.`
  } else if (description.length > PC_DESC_MAX) {
    errors.description = `Keep the description under ${PC_DESC_MAX} characters.`
  }

  return { ok: Object.keys(errors).length === 0, errors }
}
