// ══════════════════════════════════════════════════════════════
// PASIHAI — Edge Function: cloudinary-sign
//
// Returns a short-lived Cloudinary upload signature for the SIGNED-IN user.
// The API secret stays on the server (Supabase secret CLOUDINARY_API_SECRET).
//
// Request:  POST { purpose: 'post'|'status'|'channel'|'avatar', resourceType: 'image'|'video' }
//           Authorization: Bearer <user access token>   (verify_jwt = true)
// Response: { cloudName, apiKey, timestamp, signature, folder, allowedFormats, resourceType }
//
// Secrets to set (never in the client or in git):
//   supabase secrets set CLOUDINARY_CLOUD_NAME=… CLOUDINARY_API_KEY=… CLOUDINARY_API_SECRET=…
// After this is deployed and the client uses VITE_CLOUDINARY_SIGNING=edge, delete the
// unsigned upload preset in the Cloudinary console — otherwise anyone can still upload.
// ══════════════════════════════════════════════════════════════
import { createClient } from 'npm:@supabase/supabase-js@2'
import { buildUploadParams, signParams } from '../_shared/cloudinarySign.js'

const CORS = {
  'Access-Control-Allow-Origin': Deno.env.get('PASIHAI_ALLOWED_ORIGIN') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

async function sha1Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  const cloudName = Deno.env.get('CLOUDINARY_CLOUD_NAME')
  const apiKey = Deno.env.get('CLOUDINARY_API_KEY')
  const apiSecret = Deno.env.get('CLOUDINARY_API_SECRET')
  if (!cloudName || !apiKey || !apiSecret) return json(500, { error: 'signing_not_configured' })

  // Identify the caller from their own access token (no service role needed).
  const authHeader = req.headers.get('Authorization') ?? ''
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  })
  // Token is passed explicitly: do not depend on header forwarding inside supabase-js.
  const jwt = authHeader.replace(/^Bearer\s+/i, '').trim()
  if (!jwt) return json(401, { error: 'not_authenticated' })
  const { data: { user }, error: userError } = await supabase.auth.getUser(jwt)
  if (userError || !user) return json(401, { error: 'not_authenticated' })

  let body: { purpose?: string; resourceType?: string } = {}
  try { body = await req.json() } catch { return json(400, { error: 'invalid_json' }) }

  const built = buildUploadParams({
    userId: user.id,
    purpose: String(body.purpose ?? ''),
    resourceType: String(body.resourceType ?? ''),
    nowSeconds: Math.floor(Date.now() / 1000),
  })
  if (!built.ok) return json(built.status, { error: built.error })

  const signature = await signParams(built.params, apiSecret, sha1Hex)
  return json(200, {
    cloudName,
    apiKey,
    timestamp: built.params.timestamp,
    signature,
    folder: built.params.folder,
    allowedFormats: built.params.allowed_formats,
    resourceType: built.resourceType,
  })
})
