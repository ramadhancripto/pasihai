// ══════════════════════════════════════════════════════════════
// PASIHAI — CLOUDINARY MEDIA (picha/video za Posts na Status)
//
// Kanuni:
//   - Frontend inatumia cloud name na upload preset TU. API secret
//     HAIPO hapa, wala kwenye VITE_* variables, wala kwenye GitHub.
//   - Upload hii ni UNSIGNED (preset). Vikwazo halisi (folder, aina za
//     faili, ukubwa) lazima viwekwe kwenye preset kwenye Cloudinary
//     dashboard; code hii inakagua pia, lakini haiwezi kuzuia upload
//     ya moja kwa moja kwa API bila preset.
//   - URL inayohifadhiwa ni `secure_url` iliyorudishwa na Cloudinary
//     pekee. Mteja haruhusiwi kuingiza URL yake mwenyewe.
//   - Upload moja kwa wakati mmoja kwa kila tab (kizuizi cha msingi).
//
// Moduli hii ni safi kwa majaribio: fetch inaweza kubadilishwa.
// ══════════════════════════════════════════════════════════════

import { NetworkError, RateLimitError, ValidationError } from './errors.js'
import { normalizeMimeType } from './postMedia.js'

export const CLOUDINARY_FOLDER = 'pasihai'
export const CLOUDINARY_HOST = 'res.cloudinary.com'
const CLOUDINARY_API = 'https://api.cloudinary.com/v1_1'
const DEFAULT_TIMEOUT_MS = 120_000

// Aina zinazokubalika (sawa na postMedia.js / statusMedia.js). Hii ni ukaguzi wa ziada.
export const CLOUDINARY_ALLOWED_MIME = {
  image: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
  video: ['video/mp4', 'video/webm', 'video/quicktime'],
}

/**
 * Inasoma mipangilio kutoka env. Hali:
 *   'off'    → hakuna usanidi; mfumo wa zamani (Supabase Storage) unatumika
 *   'on'     → cloud name na preset zipo zote
 *   'broken' → moja tu imewekwa; upload inakataliwa (hakuna kurudi kimya)
 */
export function readCloudinaryConfig(source = {}) {
  const cloudName = String(source.VITE_CLOUDINARY_CLOUD_NAME ?? '').trim()
  const uploadPreset = String(source.VITE_CLOUDINARY_UPLOAD_PRESET ?? '').trim()
  const signing = String(source.VITE_CLOUDINARY_SIGNING ?? '').trim().toLowerCase()
  const hasName = Boolean(cloudName)
  const hasPreset = Boolean(uploadPreset)
  // 'signed': saini inatolewa na Edge Function `cloudinary-sign` (API secret iko server tu).
  const signed = hasName && signing === 'edge'
  const mode = signed ? 'signed' : hasName && hasPreset ? 'on' : hasName || hasPreset ? 'broken' : 'off'
  const nameValid = !hasName || /^[a-z0-9_-]+$/i.test(cloudName)
  return {
    mode: (mode === 'on' || mode === 'signed') && !nameValid ? 'broken' : mode,
    // Unsigned preset ni ya umma: yeyote anaweza kupakia kwenye account. Tunaiweka wazi.
    insecure: mode === 'on',
    cloudName,
    uploadPreset: signed ? '' : uploadPreset,
    folder: CLOUDINARY_FOLDER,
    problem: mode === 'broken'
      ? 'Cloudinary imesanidiwa nusu: weka VITE_CLOUDINARY_CLOUD_NAME NA VITE_CLOUDINARY_UPLOAD_PRESET zote mbili.'
      : (mode === 'on' || mode === 'signed') && !nameValid
        ? 'VITE_CLOUDINARY_CLOUD_NAME ina herufi batili.'
        : null,
  }
}

const runtimeEnv = (typeof import.meta !== 'undefined' && import.meta.env) || {}
export const cloudinaryConfig = readCloudinaryConfig(runtimeEnv)

/** Je, `url` ni URL ya asset ya cloud yetu (https, host sahihi, path ya upload)? */
export function isOwnCloudinaryUrl(url, cloudName = cloudinaryConfig.cloudName) {
  if (typeof url !== 'string' || !cloudName) return false
  try {
    const u = new URL(url)
    return (
      u.protocol === 'https:'
      && u.hostname === CLOUDINARY_HOST
      && u.pathname.startsWith(`/${cloudName}/`)
      && /\/(image|video)\/upload\//.test(u.pathname)
      && !u.search
      && !u.hash
    )
  } catch {
    return false
  }
}

/** Ujumbe salama wa kosa: hauna URL wala siri, na unakatwa kwa urefu. */
function safeCloudinaryMessage(message) {
  return String(message || '').replace(/https?:\/\/\S+/g, '').slice(0, 160).trim()
}

let inFlight = null

/** Saini kutoka Edge Function `cloudinary-sign` (mtumiaji lazima awe ameingia). */
async function defaultGetSignature({ purpose, resourceType }) {
  const { supabase } = await import('../lib/supabaseClient.js')
  const { data, error } = await supabase.functions.invoke('cloudinary-sign', { body: { purpose, resourceType } })
  if (error || !data?.signature) {
    throw new NetworkError('Haikuwezekana kupata ruhusa ya kupakia media. Jaribu tena.')
  }
  return data
}

/**
 * Pakia picha au video Cloudinary kwa unsigned preset.
 * @returns {Promise<{url, publicId, resourceType, format, bytes, width, height, duration}>}
 */
export async function uploadMediaToCloudinary(file, {
  mediaType,
  config = cloudinaryConfig,
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxBytes,
  purpose = 'post',
  getSignature = defaultGetSignature,
} = {}) {
  if (config.mode === 'broken') throw new ValidationError(config.problem)
  if (config.mode !== 'on' && config.mode !== 'signed') {
    throw new ValidationError('Cloudinary haijasanidiwa (VITE_CLOUDINARY_CLOUD_NAME na VITE_CLOUDINARY_UPLOAD_PRESET).')
  }
  if (mediaType !== 'image' && mediaType !== 'video') {
    throw new ValidationError('Aina ya media haikubaliki kwa Cloudinary.')
  }
  if (!file || typeof file.size !== 'number' || file.size <= 0) {
    throw new ValidationError('Faili la media ni tupu au si sahihi.')
  }
  const mime = normalizeMimeType(file.type)
  if (!CLOUDINARY_ALLOWED_MIME[mediaType].includes(mime)) {
    throw new ValidationError('Aina ya faili haikubaliki.')
  }
  if (maxBytes && file.size > maxBytes) {
    throw new ValidationError('Faili ni kubwa kuliko kikomo kinachokubalika.')
  }
  if (inFlight) {
    throw new RateLimitError('Upload nyingine inaendelea. Subiri ikamilike kisha ujaribu tena.')
  }

  const body = new FormData()
  body.append('file', file)
  let expectedFolder = config.folder
  if (config.mode === 'signed') {
    let sig
    try {
      sig = await getSignature({ purpose, resourceType: mediaType })
    } catch (err) {
      throw err instanceof NetworkError ? err : new NetworkError('Haikuwezekana kupata ruhusa ya kupakia media. Jaribu tena.')
    }
    if (!sig || sig.cloudName !== config.cloudName || typeof sig.folder !== 'string'
      || !sig.folder.startsWith(`${config.folder}/`) || !sig.signature || !sig.apiKey || !sig.timestamp) {
      throw new NetworkError('Saini ya upload si sahihi. Upload haijatumwa.')
    }
    if (sig.allowedFormats) {
      const allowed = String(sig.allowedFormats)
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
      const mimeToExt = {
        'image/jpeg': ['jpg', 'jpeg'],
        'image/png': ['png'],
        'image/webp': ['webp'],
        'image/gif': ['gif'],
        'video/mp4': ['mp4'],
        'video/webm': ['webm'],
        'video/quicktime': ['mov'],
      }
      const exts = mimeToExt[mime] || []
      if (allowed.length && exts.length && !exts.some((ext) => allowed.includes(ext))) {
        throw new ValidationError('Aina ya faili hairuhusiwi kwa lengo hili la upload.')
      }
      body.append('allowed_formats', sig.allowedFormats)
    }
    body.append('api_key', sig.apiKey)
    body.append('timestamp', String(sig.timestamp))
    body.append('signature', sig.signature)
    body.append('folder', sig.folder)
    expectedFolder = sig.folder
  } else {
    body.append('upload_preset', config.uploadPreset)
    body.append('folder', config.folder)
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const run = (async () => {
    let res
    try {
      res = await fetchImpl(`${CLOUDINARY_API}/${config.cloudName}/${mediaType}/upload`, {
        method: 'POST',
        body,
        signal: controller.signal,
      })
    } catch (err) {
      if (err?.name === 'AbortError') {
        throw new NetworkError('Upload ya media imechukua muda mrefu. Jaribu tena.')
      }
      throw new NetworkError('Mtandao umeshindwa wakati wa kupakia media. Jaribu tena.')
    }

    let json = null
    try {
      json = await res.json()
    } catch {
      json = null
    }

    if (res.status === 429) {
      throw new RateLimitError('Umepakia mara nyingi sana. Subiri kidogo kisha ujaribu tena.')
    }
    if (!res.ok || !json || json.error) {
      const detail = safeCloudinaryMessage(json?.error?.message)
      throw new NetworkError(
        `Cloudinary imekataa upload (${res.status})${detail ? `: ${detail}` : ''}.`,
      )
    }

    // Thibitisha jibu kabla ya kulihifadhi.
    const url = json.secure_url
    if (!isOwnCloudinaryUrl(url, config.cloudName)) {
      throw new NetworkError('Cloudinary ilirudisha URL isiyotarajiwa. Upload haijakubaliwa.')
    }
    if (typeof json.public_id !== 'string' || !json.public_id.startsWith(`${expectedFolder}/`)) {
      throw new NetworkError('Cloudinary ilirudisha public_id nje ya folder ya PASIHAI.')
    }
    if (json.resource_type !== mediaType) {
      throw new NetworkError('Aina ya asset iliyorudishwa hailingani na aina iliyotumwa.')
    }

    return {
      url,
      publicId: json.public_id,
      resourceType: json.resource_type,
      format: typeof json.format === 'string' ? json.format : null,
      bytes: Number.isFinite(json.bytes) ? json.bytes : file.size,
      width: Number.isFinite(json.width) ? json.width : null,
      height: Number.isFinite(json.height) ? json.height : null,
      duration: Number.isFinite(json.duration) ? json.duration : null,
    }
  })()

  inFlight = run
  try {
    return await run
  } finally {
    clearTimeout(timer)
    if (inFlight === run) inFlight = null
  }
}

/** Metadata ya kuhifadhi kwenye posts.media_meta (bila URL ya pili). */
export function cloudinaryMediaMeta(result) {
  return {
    provider: 'cloudinary',
    publicId: result.publicId,
    resourceType: result.resourceType,
    format: result.format,
    bytes: result.bytes,
    width: result.width,
    height: result.height,
    duration: result.duration,
  }
}
