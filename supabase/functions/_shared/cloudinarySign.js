// ══════════════════════════════════════════════════════════════
// PASIHAI — Cloudinary upload signing (pure logic, no I/O)
// Shared by the Edge Function `cloudinary-sign` (Deno) and the Node tests.
//
// Cloudinary rule (docs: authentication_signatures): sign every upload
// parameter except file, cloud_name, resource_type and api_key; sort by
// name, join as name=value with '&', append the API secret, hash (SHA-1 by
// default). A signature is accepted for one hour after `timestamp`.
// ══════════════════════════════════════════════════════════════

export const SIGN_PURPOSES = {
  post: { image: ['jpg', 'jpeg', 'png', 'webp', 'gif'], video: ['mp4', 'webm', 'mov'] },
  status: { image: ['jpg', 'jpeg', 'png', 'webp', 'gif'], video: ['mp4', 'webm', 'mov'] },
  channel: { image: ['jpg', 'jpeg', 'png', 'webp'] },
  avatar: { image: ['jpg', 'jpeg', 'png', 'webp'] },
  business: { image: ['jpg', 'jpeg', 'png', 'webp'] },
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The exact string Cloudinary hashes (without the secret). */
export function stringToSign(params) {
  return Object.keys(params)
    .filter((k) => !['file', 'cloud_name', 'resource_type', 'api_key'].includes(k))
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .sort()
    .map((k) => `${k}=${Array.isArray(params[k]) ? params[k].join(',') : params[k]}`)
    .join('&')
}

/**
 * Validate a signing request and build the parameters to sign.
 * The folder is derived from the authenticated user id — the client never chooses it.
 * @returns {{ok:true, params:object, resourceType:string} | {ok:false, status:number, error:string}}
 */
export function buildUploadParams({ userId, purpose, resourceType, nowSeconds, baseFolder = 'pasihai' }) {
  if (!userId || !UUID.test(String(userId))) return { ok: false, status: 401, error: 'not_authenticated' }
  const rules = SIGN_PURPOSES[purpose]
  if (!rules) return { ok: false, status: 400, error: 'invalid_purpose' }
  const formats = rules[resourceType]
  if (!formats) return { ok: false, status: 400, error: 'invalid_resource_type' }
  if (!Number.isInteger(nowSeconds) || nowSeconds <= 0) return { ok: false, status: 500, error: 'clock' }
  return {
    ok: true,
    resourceType,
    params: {
      timestamp: nowSeconds,
      folder: `${baseFolder}/${purpose}/${userId}`,
      allowed_formats: formats.join(','),
    },
  }
}

/** Hex digest of the string-to-sign + secret. `digest` is injected (Web Crypto in Deno, node:crypto in tests). */
export async function signParams(params, apiSecret, digest) {
  if (!apiSecret) throw new Error('missing_secret')
  return digest(stringToSign(params) + apiSecret)
}
