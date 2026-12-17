// PasiHai — relay-quota Edge Function
//
// Inaidhinisha ujumbe mmoja wa Internet Relay dhidi ya quota ya kila siku ya
// mtumiaji (default 3 MB, kikomo 5 MB, ujumbe ≤ 20 KB).
//
// Mabadiliko (2026-12):
// * Inatumia RPC za migration 078 (check_and_update_relay_quota,
//   get_relay_quota_status, set_relay_consent) kwa JWT ya mtumiaji mwenyewe,
//   hivyo auth.uid() na ulinzi wa SECURITY DEFINER vinafanya kazi. Service-role
//   key HAIHITAJIKI tena hapa.
// * Hapo awali function ilisoma jedwali lisilokuwepo (`relay_quotas`), ilitafuta
//   profiles kwa `id` (safu sahihi ni `user_id`) na ilirudisha `allowed: true`
//   hata pale kurekodi kulipofeli. Sasa kosa lolote la DB linarudishwa kama kosa.
//
// Routes:
//   GET  → hali ya quota ya leo
//   POST { device_id, message_id, message_type, message_size, recipient_id?, encrypted? }
//        → { allowed, remaining_bytes, message, relay_id? }
//   POST { action: 'consent', enabled: boolean, daily_limit_mb?: number }
//        → hali ya quota baada ya kubadilisha ridhaa

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const corsHeaders = {
  'Access-Control-Allow-Origin': Deno.env.get('PASIHAI_ALLOWED_ORIGIN') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
}

const MESSAGE_SIZE_LIMIT = 20 * 1024 // 20 KB per message

const ELIGIBLE_MESSAGE_TYPES = [
  'text',
  'delivery_ack',
  'notification',
  'system',
  'emergency',
]

interface RelayRequest {
  action?: string
  device_id?: string
  message_type?: string
  message_size?: number
  message_id?: string
  recipient_id?: string
  encrypted?: boolean
  enabled?: boolean
  daily_limit_mb?: number
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
    if (!supabaseUrl || !anonKey) {
      return json({ allowed: false, message: 'Relay quota service is not configured' }, 500)
    }

    const authHeader = req.headers.get('Authorization')
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return json({ allowed: false, message: 'Missing authorization' }, 401)
    }

    // Client inayobeba JWT ya mtumiaji — RLS na auth.uid() vinatumika.
    const supabase = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    })

    const { data: { user }, error: authError } = await supabase.auth.getUser(
      authHeader.slice('Bearer '.length),
    )
    if (authError || !user) {
      return json({ allowed: false, message: 'Invalid token' }, 401)
    }

    if (req.method === 'GET') {
      return await handleQuotaQuery(supabase, user.id)
    }
    if (req.method === 'POST') {
      let body: RelayRequest
      try {
        body = await req.json()
      } catch {
        return json({ allowed: false, message: 'Invalid JSON body' }, 400)
      }
      if (body.action === 'consent') {
        return await handleConsent(supabase, body)
      }
      return await handleRelayRequest(supabase, user.id, body)
    }

    return json({ allowed: false, message: 'Method not allowed' }, 405)
  } catch (error) {
    console.error('Relay quota error:', error)
    return json({ allowed: false, message: 'Internal server error' }, 500)
  }
})

// deno-lint-ignore no-explicit-any
async function handleRelayRequest(supabase: any, userId: string, body: RelayRequest): Promise<Response> {
  const size = Number(body.message_size)
  if (!body.device_id || !body.message_type || !body.message_id || !Number.isFinite(size) || size <= 0) {
    return json({ allowed: false, message: 'Missing required fields' }, 400)
  }
  if (!ELIGIBLE_MESSAGE_TYPES.includes(body.message_type)) {
    return json({ allowed: false, message: 'Message type not eligible for relay' }, 403)
  }
  if (size > MESSAGE_SIZE_LIMIT) {
    return json({ allowed: false, message: `Message too large (max ${MESSAGE_SIZE_LIMIT} bytes)` }, 413)
  }

  const { data, error } = await supabase.rpc('check_and_update_relay_quota', {
    p_user_id: userId,
    p_device_id: String(body.device_id).slice(0, 200),
    p_message_id: String(body.message_id).slice(0, 200),
    p_message_type: body.message_type,
    p_message_size: Math.floor(size),
    p_recipient_id: body.recipient_id ? String(body.recipient_id).slice(0, 200) : null,
    p_encrypted: body.encrypted === true,
  })

  if (error) {
    // Hakuna "allowed: true" ikiwa kurekodi kumefeli.
    console.error('check_and_update_relay_quota failed:', error)
    return json({ allowed: false, message: 'Relay quota check failed', code: error.code ?? null }, 502)
  }
  if (!data || data.allowed !== true) {
    const msg = data?.message || 'Relay not allowed'
    const status = /quota|limit/i.test(msg) ? 429 : 403
    return json({ allowed: false, remaining_bytes: data?.remaining_bytes ?? 0, message: msg }, status)
  }

  return json({
    allowed: true,
    remaining_bytes: data.remaining_bytes,
    message: data.message || 'Relay authorized',
    relay_id: data.relay_id,
  })
}

// deno-lint-ignore no-explicit-any
async function handleQuotaQuery(supabase: any, userId: string): Promise<Response> {
  const { data, error } = await supabase.rpc('get_relay_quota_status', { p_user_id: userId })
  if (error) {
    console.error('get_relay_quota_status failed:', error)
    return json({ error: 'Relay quota status unavailable', code: error.code ?? null }, 502)
  }
  if (!data || data.error) {
    return json({ error: data?.error || 'User not found' }, 404)
  }
  return json(data)
}

// deno-lint-ignore no-explicit-any
async function handleConsent(supabase: any, body: RelayRequest): Promise<Response> {
  if (typeof body.enabled !== 'boolean') {
    return json({ error: '`enabled` must be a boolean' }, 400)
  }
  const { data, error } = await supabase.rpc('set_relay_consent', {
    p_enabled: body.enabled,
    p_daily_limit_mb: Number.isFinite(Number(body.daily_limit_mb)) ? Number(body.daily_limit_mb) : 3,
  })
  if (error) {
    console.error('set_relay_consent failed:', error)
    return json({ error: 'Could not record relay consent', code: error.code ?? null }, 502)
  }
  return json(data)
}
