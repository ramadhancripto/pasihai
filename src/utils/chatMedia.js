// ══════════════════════════════════════════════════════════════
// PASIHAI — Chat attachment validation (Phase 4)
//
// Reuses the reasoning from post media (src/utils/postMedia.js) but keeps a
// separate allowlist because chat accepts audio and documents, which posts
// do not.
//
// The rules here must stay in step with the bucket definition in migration
// 046. If they drift, the client would offer a file the bucket then rejects
// with an opaque storage error instead of a clear message.
// ══════════════════════════════════════════════════════════════

export const CHAT_MEDIA_BUCKET = 'pasihai-chat-media'

export const MAX_CHAT_MEDIA_BYTES = 52428800 // 50 MB — matches the bucket

/**
 * MIME -> (media_type, extension).
 * `media_type` must satisfy chat_messages_media_type_check
 * ('image' | 'video' | 'audio' | 'file').
 */
const CHAT_MEDIA_BY_MIME = {
  'image/jpeg': { mediaType: 'image', extension: 'jpg' },
  'image/png': { mediaType: 'image', extension: 'png' },
  'image/webp': { mediaType: 'image', extension: 'webp' },
  'image/gif': { mediaType: 'image', extension: 'gif' },

  'video/mp4': { mediaType: 'video', extension: 'mp4' },
  'video/webm': { mediaType: 'video', extension: 'webm' },
  'video/quicktime': { mediaType: 'video', extension: 'mov' },

  'audio/mpeg': { mediaType: 'audio', extension: 'mp3' },
  'audio/mp4': { mediaType: 'audio', extension: 'm4a' },
  'audio/ogg': { mediaType: 'audio', extension: 'ogg' },
  'audio/webm': { mediaType: 'audio', extension: 'weba' },

  'application/pdf': { mediaType: 'file', extension: 'pdf' },
}

export const CHAT_MEDIA_MIME_TYPES = Object.keys(CHAT_MEDIA_BY_MIME)

export class ChatMediaValidationError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ChatMediaValidationError'
    this.code = 'VALIDATION_ERROR'
  }
}

/**
 * Validate a File before it is uploaded.
 *
 * Deliberately strict: the bucket also enforces MIME and size, but a client
 * that uploads a 90 MB file to be told "too large" has already spent the
 * user's data. Fail here, cheaply.
 *
 * @param {File|{type?: string, size?: number, name?: string}} file
 * @returns {{ mediaType: string, mimeType: string, extension: string, size: number }}
 */
export function validateChatMediaFile(file) {
  if (!file || typeof file !== 'object') {
    throw new ChatMediaValidationError('Chagua faili la kushirikisha.')
  }

  const rawMime = typeof file.type === 'string' ? file.type.split(';')[0].trim().toLowerCase() : ''
  const mimeType = rawMime
  const spec = CHAT_MEDIA_BY_MIME[mimeType]
  if (!spec) {
    throw new ChatMediaValidationError(
      'Aina ya faili haikubaliki. Tumia picha, video, sauti au PDF.',
    )
  }

  if (!Number.isFinite(file.size) || file.size <= 0) {
    throw new ChatMediaValidationError('Faili halina data ya kusomeka.')
  }
  if (file.size > MAX_CHAT_MEDIA_BYTES) {
    throw new ChatMediaValidationError('Faili limezidi kikomo cha 50 MB.')
  }

  // A name that ends in a path separator (or contains one) would let a
  // caller influence the storage path. The path is generated with a
  // random UUID, so the name is never used — but rejecting traversal
  // attempts outright keeps the intent explicit.
  if (typeof file.name === 'string' && /[/\\]/.test(file.name)) {
    throw new ChatMediaValidationError('Jina la faili si sahihi.')
  }

  return { mediaType: spec.mediaType, mimeType, extension: spec.extension, size: file.size }
}

/** Human-readable label for a media_type. */
export function chatMediaLabel(mediaType) {
  switch (mediaType) {
    case 'image': return 'Picha'
    case 'video': return 'Video'
    case 'audio': return 'Sauti'
    case 'file': return 'Faili'
    default: return 'Kiambatisho'
  }
}
