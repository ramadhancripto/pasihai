import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
}

const DAILY_LIMIT_DEFAULT = 3 * 1024 * 1024 // 3 MB
const DAILY_LIMIT_MAX = 5 * 1024 * 1024 // 5 MB
const MESSAGE_SIZE_LIMIT = 20 * 1024 // 20 KB per message

const ELIGIBLE_MESSAGE_TYPES = [
  'text',
  'delivery_ack',
  'notification',
  'system',
  'emergency'
]

interface RelayRequest {
  device_id: string
  message_type: string
  message_size: number
  message_id: string
  recipient_id?: string
  encrypted?: boolean
}

interface RelayResponse {
  allowed: boolean
  remaining_bytes: number
  message: string
  relay_id?: string
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabase = createClient(supabaseUrl, supabaseKey)

    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(
        JSON.stringify({ allowed: false, message: 'Missing authorization' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const { data: { user }, error: authError } = await supabase.auth.getUser(
      authHeader.replace('Bearer ', '')
    )

    if (authError || !user) {
      return new Response(
        JSON.stringify({ allowed: false, message: 'Invalid token' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (req.method === 'POST') {
      return await handleRelayRequest(req, supabase, user.id)
    } else if (req.method === 'GET') {
      return await handleQuotaQuery(supabase, user.id)
    }

    return new Response(
      JSON.stringify({ allowed: false, message: 'Method not allowed' }),
      { status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error) {
    console.error('Relay quota error:', error)
    return new Response(
      JSON.stringify({ allowed: false, message: 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})

async function handleRelayRequest(req: Request, supabase: any, userId: string): Promise<Response> {
  const body: RelayRequest = await req.json()

  // Validate request
  if (!body.device_id || !body.message_type || !body.message_size || !body.message_id) {
    return new Response(
      JSON.stringify({ allowed: false, message: 'Missing required fields' }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }

  // Check message type eligibility
  if (!ELIGIBLE_MESSAGE_TYPES.includes(body.message_type)) {
    return new Response(
      JSON.stringify({ allowed: false, message: 'Message type not eligible for relay' }),
      { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }

  // Check message size limit
  if (body.message_size > MESSAGE_SIZE_LIMIT) {
    return new Response(
      JSON.stringify({ allowed: false, message: `Message too large (max ${MESSAGE_SIZE_LIMIT} bytes)` }),
      { status: 413, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }

  // Get user's relay settings and quota
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('relay_enabled, relay_daily_limit_mb, relay_opted_in_at')
    .eq('id', userId)
    .single()

  if (profileError || !profile) {
    return new Response(
      JSON.stringify({ allowed: false, message: 'User profile not found' }),
      { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }

  // Check if user has opted in
  if (!profile.relay_enabled || !profile.relay_opted_in_at) {
    return new Response(
      JSON.stringify({ allowed: false, message: 'Internet Relay not enabled. Please opt in first.' }),
      { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }

  // Get or create today's quota record
  const today = new Date().toISOString().split('T')[0]
  const { data: quota, error: quotaError } = await supabase
    .from('relay_quotas')
    .select('*')
    .eq('user_id', userId)
    .eq('date', today)
    .single()

  const dailyLimitBytes = (profile.relay_daily_limit_mb || 3) * 1024 * 1024
  const hardMaxBytes = DAILY_LIMIT_MAX

  if (dailyLimitBytes > hardMaxBytes) {
    return new Response(
      JSON.stringify({ allowed: false, message: 'Daily limit exceeds maximum allowed' }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }

  const usedBytes = quota?.bytes_used || 0
  const remainingBytes = Math.max(0, dailyLimitBytes - usedBytes)

  // Check if request would exceed quota
  if (usedBytes + body.message_size > dailyLimitBytes) {
    return new Response(
      JSON.stringify({
        allowed: false,
        message: `Daily quota exceeded (${Math.round(usedBytes / 1024 / 1024)} MB / ${Math.round(dailyLimitBytes / 1024 / 1024)} MB used)`,
        remaining_bytes: 0
      }),
      { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }

  // Check if hard max would be exceeded
  if (usedBytes + body.message_size > hardMaxBytes) {
    return new Response(
      JSON.stringify({
        allowed: false,
        message: `Hard quota limit reached (${Math.round(hardMaxBytes / 1024 / 1024)} MB maximum)`,
        remaining_bytes: 0
      }),
      { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }

  // Generate relay ID
  const relayId = `relay_${crypto.randomUUID()}`

  // Record the relay usage
  const { error: insertError } = await supabase
    .from('relay_messages')
    .insert({
      id: relayId,
      user_id: userId,
      device_id: body.device_id,
      message_id: body.message_id,
      message_type: body.message_type,
      message_size: body.message_size,
      recipient_id: body.recipient_id,
      encrypted: body.encrypted || false,
      created_at: new Date().toISOString()
    })

  if (insertError) {
    console.error('Failed to record relay message:', insertError)
  }

  // Update quota
  const { error: updateError } = await supabase
    .from('relay_quotas')
    .upsert({
      user_id: userId,
      date: today,
      bytes_used: usedBytes + body.message_size,
      messages_count: (quota?.messages_count || 0) + 1,
      updated_at: new Date().toISOString()
    }, { onConflict: 'user_id,date' })

  if (updateError) {
    console.error('Failed to update quota:', updateError)
  }

  // Log security event
  await supabase
    .from('relay_security_events')
    .insert({
      user_id: userId,
      event_type: 'relay_allowed',
      relay_id: relayId,
      message_type: body.message_type,
      message_size: body.message_size,
      bytes_used_after: usedBytes + body.message_size,
      created_at: new Date().toISOString()
    })

  return new Response(
    JSON.stringify({
      allowed: true,
      remaining_bytes: dailyLimitBytes - usedBytes - body.message_size,
      message: 'Relay authorized',
      relay_id: relayId
    }),
    { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
  )
}

async function handleQuotaQuery(supabase: any, userId: string): Promise<Response> {
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('relay_enabled, relay_daily_limit_mb, relay_opted_in_at')
    .eq('id', userId)
    .single()

  if (profileError || !profile) {
    return new Response(
      JSON.stringify({ error: 'User not found' }),
      { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }

  const today = new Date().toISOString().split('T')[0]
  const { data: quota } = await supabase
    .from('relay_quotas')
    .select('*')
    .eq('user_id', userId)
    .eq('date', today)
    .single()

  const dailyLimitBytes = (profile.relay_daily_limit_mb || 3) * 1024 * 1024
  const usedBytes = quota?.bytes_used || 0
  const remainingBytes = Math.max(0, dailyLimitBytes - usedBytes)

  return new Response(
    JSON.stringify({
      relay_enabled: profile.relay_enabled,
      opted_in: !!profile.relay_opted_in_at,
      daily_limit_mb: profile.relay_daily_limit_mb || 3,
      hard_max_mb: 5,
      used_mb: Math.round(usedBytes / 1024 / 1024 * 100) / 100,
      remaining_mb: Math.round(remainingBytes / 1024 / 1024 * 100) / 100,
      messages_today: quota?.messages_count || 0,
      percent_used: Math.round((usedBytes / (profile.relay_daily_limit_mb * 1024 * 1024)) * 100)
    }),
    { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
  )
}