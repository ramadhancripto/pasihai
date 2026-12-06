// ══════════════════════════════════════════════════════════════
// PASIHAI — PUBLIC CHANNEL DRAFT (Kurasa 1–7 + created)
//
//   PUB_STEPS               — Kurasa 7 za Public Channel Creation
//   defaultPublicChannelDraft() — Page1 (utambulisho) + Pages2–6
//                            (config kutoka pubDefaults())
//   load/save/clear…Draft() — persistence kupitia storage util
//                            (pasihai_) — DRAFT HAIUNDI channel
//   validatePage1()         — lazima kabla ya Continue
//   suggestHandle()         — handle inayopendekezwa kutoka jina
//
// KANUNI:
//   · Hakuna channel inayoUNDWA kwenye draft — Page7 pekee
//     (mtutengenezaji mmoja, idempotent guard).
//   · Session-only field (blob: objectURLs) hazihifadhiwi.
//   · Defaults = mapendekezo YALIYOTHIBITISHWA (brief) — haibadilishi
//     uchaguzi uliokuwepo unaporejea (load haifunyi saved values).
//   · Quick Setup na Advanced zishiriki DRAFT MOJA (flow key).
// ══════════════════════════════════════════════════════════════

import { storage } from '../../utils/storage.js'
import { validateChannelUsername } from '../../services/accountService.js'
import { pubDefaults } from './publicOptions.js'

export const PUB_STEPS = [
  { id: 'identity', label: 'Channel Identity' },
  { id: 'access', label: 'Privacy & Access' },
  { id: 'team', label: 'Owner & Admin Team' },
  { id: 'publishing', label: 'Publishing & Content' },
  { id: 'engagement', label: 'Engagement' },
  { id: 'safety', label: 'Safety & Moderation' },
  { id: 'review', label: 'Review & Create' },
]

export const PUB_STORAGE_KEY = 'publicChannelDraft'
export const PUB_CREATED_KEY = 'publicChannelCreated'

/* Vipimo vya utambulisho (Page1 — brief) */
export const PUB_NAME_MIN = 3
export const PUB_NAME_MAX = 60
export const PUB_DESC_MAX = 300

/* Kategoria za brief (metadata tu — SI aina za channel) */
export const PUB_CATEGORIES = [
  { id: 'Sports', label: 'Sports' },
  { id: 'Education', label: 'Education' },
  { id: 'Business', label: 'Business' },
  { id: 'News & Information', label: 'News & Information' },
  { id: 'Entertainment', label: 'Entertainment' },
  { id: 'Technology', label: 'Technology' },
  { id: 'Lifestyle', label: 'Lifestyle' },
  { id: 'Other', label: 'Other' },
]

/* Reference data (si defaults ya kila mtumiaji) */
export const PUB_REFERENCE = {
  name: 'PasiHai Football Updates',
  username: 'pasihaifootball',
  description: 'Habari za mpira, uchambuzi, matokeo na taarifa mbalimbali za soka.',
  category: 'Sports',
}

const SESSION_KEYS = ['profileLocalUrl']

export function defaultPublicChannelDraft() {
  return {
    step: 1,
    flow: 'quick', // 'quick' | 'advanced' — DRAFT MOJA kwa flows zote
    createdId: '',
    // ── Page 1 · Identity ──
    name: '',
    username: '',
    usernameStatus: 'idle', // idle|checking|available|taken|error|invalid|required
    usernameEdited: false,  // ukweli: mmiliki amehariri (si mapendekezo)
    description: '',        // OPTIONAL (polish)
    category: '',           // REQUIRED selection
    profileUrl: '',
    profileLocalUrl: '',    // session-only
    // ── Pages 2–6 (config — chanzo: pubDefaults()) ──
    ...pubDefaults(),
  }
}

function normalizeForStorage(draft) {
  const clean = { ...draft }
  for (const key of SESSION_KEYS) clean[key] = ''
  if (clean.usernameStatus === 'checking') clean.usernameStatus = 'idle'
  clean.step = Number.isInteger(clean.step)
    ? Math.min(Math.max(clean.step, 1), PUB_STEPS.length)
    : 1
  clean.flow = clean.flow === 'advanced' ? 'advanced' : 'quick'
  return clean
}

export function loadPublicChannelDraft() {
  const base = defaultPublicChannelDraft()
  try {
    const saved = storage.get(PUB_STORAGE_KEY)
    if (saved && typeof saved === 'object') {
      // Saved values WINS — defaults haifunyi uchaguzi uliokuwepo
      const merged = { ...base, ...normalizeForStorage(saved) }
      merged.formats = { ...base.formats, ...(saved.formats || {}) }
      merged.pendingInvites = Array.isArray(saved.pendingInvites) ? saved.pendingInvites : []
      return merged
    }
  } catch {
    /* storage isipatikana — draft mpya */
  }
  return base
}

export function savePublicChannelDraft(draft) {
  try {
    storage.set(PUB_STORAGE_KEY, normalizeForStorage(draft))
  } catch {
    /* quota/privacy mode — draft inabaki kwenye memory */
  }
}

export function clearPublicChannelDraft() {
  try {
    storage.remove(PUB_STORAGE_KEY)
  } catch {
    /* hakuna kitu */
  }
}

/* Channel iliyOUNDWA (Page7) — Page8 inaisoma hapa */
export function saveCreatedPublicChannel(channel) {
  try {
    storage.set(PUB_CREATED_KEY, channel)
  } catch {
    /* memory only */
  }
}

export function loadCreatedPublicChannel() {
  try {
    const c = storage.get(PUB_CREATED_KEY)
    return c && typeof c === 'object' && c.id ? c : null
  } catch {
    return null
  }
}

export function clearCreatedPublicChannel() {
  try {
    storage.remove(PUB_CREATED_KEY)
  } catch {
    /* noop */
  }
}

/** Handle inayopendekezwa kutoka jina (normalizing ya accountService). */
export function suggestHandle(name) {
  const raw = String(name || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 24)
  return raw.length >= 3 ? raw : ''
}

/** Ukaguzi wa lazima kabla ya "Continue" (Page1).
 *  Description NI optional (polish §3) — hakuna descRequired. */
export function validatePage1(draft) {
  const errors = {}

  const name = String(draft?.name || '').trim()
  if (!name) errors.name = 'Channel name is required.'
  else if (name.length < PUB_NAME_MIN) {
    errors.name = `Channel name must be at least ${PUB_NAME_MIN} characters.`
  } else if (name.length > PUB_NAME_MAX) {
    errors.name = `Channel name must be ${PUB_NAME_MAX} characters or fewer.`
  }

  const usernameCheck = validateChannelUsername(draft?.username || '')
  if (!usernameCheck.ok) {
    errors.username =
      usernameCheck.reason === 'required'
        ? 'Channel handle is required.'
        : usernameCheck.reason === 'length'
          ? 'Handle must be 3–24 characters.'
          : 'Use only lowercase letters, numbers, dots and underscores.'
  }

  const description = String(draft?.description || '').trim()
  if (description.length > PUB_DESC_MAX) {
    errors.description = `Keep the description under ${PUB_DESC_MAX} characters.`
  }

  if (!draft?.category || !PUB_CATEGORIES.some((c) => c.id === draft.category)) {
    errors.category = 'Choose a category (required).'
  }

  return { ok: Object.keys(errors).length === 0, errors }
}
