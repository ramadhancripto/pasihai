-- ═══════════════════════════════════════════════════════════════
-- PASIHAI — INTERNET RELAY QUOTA SYSTEM
--
-- Implements server-side relay quota enforcement with:
-- * Default 3 MB daily allowance
-- * Maximum 5 MB daily cap
-- * User opt-in requirement
-- * Per-message authorization
-- * Usage tracking and audit logging
--
-- REVIEW 2026-12 (work/pasihai-real-system-completion):
-- * Wateja (authenticated) HAWARUHUSIWI tena kuandika moja kwa moja kwenye
--   relay_daily_quotas / relay_messages / relay_security_events. Hapo awali
--   policy za INSERT/UPDATE ziliruhusu mtumiaji kuweka bytes_used = 0 na
--   kukwepa quota. Maandishi yote sasa yanapita kwenye RPC za SECURITY DEFINER.
-- * `relay_daily_limit_mb || 3` ilikuwa concatenation ya maandishi (kosa la
--   aina) — sasa ni COALESCE.
-- * SECURITY DEFINER functions zina `SET search_path = public, pg_temp`.
-- * Imeongezwa set_relay_consent() ili ridhaa (opt-in) irekodiwe na seva.
-- Faili hili ni idempotent (IF NOT EXISTS / DROP POLICY IF EXISTS /
-- CREATE OR REPLACE) — bado HAIJATUMIKA kwenye hosted DB; kagua kabla ya kuendesha.
-- ═══════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────
-- 1. Relay Quotas Table (per-user per-day)
-- ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS relay_daily_quotas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  bytes_used BIGINT NOT NULL DEFAULT 0,
  messages_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, date)
);

-- Index for quota lookups
CREATE INDEX IF NOT EXISTS idx_relay_daily_quotas_user_date ON relay_daily_quotas (user_id, date);

-- ─────────────────────────────────────────────────────────────────
-- 2. Relay Messages Table (audit log of all relayed messages)
-- ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS relay_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  message_type TEXT NOT NULL,
  message_size BIGINT NOT NULL,
  recipient_id TEXT,
  encrypted BOOLEAN NOT NULL DEFAULT FALSE,
  relay_status TEXT NOT NULL DEFAULT 'authorized', -- authorized, delivered, failed, expired
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  delivered_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_relay_messages_user_created ON relay_messages (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_relay_messages_message_id ON relay_messages (message_id);

-- ─────────────────────────────────────────────────────────────────
-- 3. Relay Security Events Table (audit trail)
-- ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS relay_security_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL, -- relay_allowed, relay_denied, quota_exceeded, opt_in, opt_out, limit_changed
  relay_id UUID REFERENCES relay_messages(id) ON DELETE SET NULL,
  message_type TEXT,
  message_size BIGINT,
  bytes_used_after BIGINT,
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_relay_security_user_created ON relay_security_events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_relay_security_event_type ON relay_security_events (event_type);

-- ─────────────────────────────────────────────────────────────────
-- 4. Profile Extensions (relay settings)
-- ─────────────────────────────────────────────────────────────────

-- Add relay columns to profiles table (if not already present)
DO $$ BEGIN
  ALTER TABLE profiles ADD COLUMN IF NOT EXISTS relay_enabled BOOLEAN NOT NULL DEFAULT FALSE;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE profiles ADD COLUMN IF NOT EXISTS relay_daily_limit_mb INT NOT NULL DEFAULT 3;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE profiles ADD COLUMN IF NOT EXISTS relay_opted_in_at TIMESTAMPTZ;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE profiles ADD COLUMN IF NOT EXISTS relay_opted_out_at TIMESTAMPTZ;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

-- ─────────────────────────────────────────────────────────────────
-- 5. Row Level Security Policies
-- ─────────────────────────────────────────────────────────────────

-- Relay Quotas RLS
ALTER TABLE relay_daily_quotas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own relay quotas" ON relay_daily_quotas;
CREATE POLICY "Users can view own relay quotas" ON relay_daily_quotas
  FOR SELECT USING (auth.uid() = user_id);

-- Hakuna INSERT/UPDATE kwa wateja: quota inaandikwa na RPC pekee.
DROP POLICY IF EXISTS "System can insert relay quotas" ON relay_daily_quotas;
DROP POLICY IF EXISTS "System can update relay quotas" ON relay_daily_quotas;

-- Relay Messages RLS
ALTER TABLE relay_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own relay messages" ON relay_messages;
CREATE POLICY "Users can view own relay messages" ON relay_messages
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "System can insert relay messages" ON relay_messages;
DROP POLICY IF EXISTS "System can update relay messages" ON relay_messages;

-- Relay Security Events RLS
ALTER TABLE relay_security_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own relay security events" ON relay_security_events;
CREATE POLICY "Users can view own relay security events" ON relay_security_events
  FOR SELECT USING (auth.uid() = user_id);

-- Kumbukumbu za usalama haziwezi kughushiwa na mteja.
DROP POLICY IF EXISTS "System can insert relay security events" ON relay_security_events;

-- ─────────────────────────────────────────────────────────────────
-- 6. Updated_at Triggers
-- ─────────────────────────────────────────────────────────────────

DROP TRIGGER IF EXISTS update_relay_daily_quotas_updated_at ON relay_daily_quotas;
CREATE TRIGGER update_relay_daily_quotas_updated_at
  BEFORE UPDATE ON relay_daily_quotas
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ─────────────────────────────────────────────────────────────────
-- 7. Helper Functions
-- ─────────────────────────────────────────────────────────────────

-- Function to check and update relay quota (called by Edge Function)
CREATE OR REPLACE FUNCTION check_and_update_relay_quota(
  p_user_id UUID,
  p_device_id TEXT,
  p_message_id TEXT,
  p_message_type TEXT,
  p_message_size BIGINT,
  p_recipient_id TEXT DEFAULT NULL,
  p_encrypted BOOLEAN DEFAULT FALSE
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_profile RECORD;
  v_quota RECORD;
  v_today DATE := CURRENT_DATE;
  v_daily_limit_bytes BIGINT;
  v_hard_max_bytes BIGINT := 5 * 1024 * 1024; -- 5 MB hard cap
  v_used_bytes BIGINT := 0;
  v_remaining_bytes BIGINT;
  v_relay_id UUID;
  v_allowed BOOLEAN := FALSE;
  v_message TEXT;
BEGIN
  -- SECURITY DEFINER: only act for the caller, unless invoked by service_role.
  IF COALESCE(auth.role(), 'anon') <> 'service_role' AND p_user_id IS DISTINCT FROM auth.uid() THEN
    RETURN jsonb_build_object('allowed', FALSE, 'message', 'Not authorized for this user');
  END IF;

  -- Get user profile and relay settings
  SELECT relay_enabled, relay_daily_limit_mb, relay_opted_in_at
  INTO v_profile
  FROM profiles WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('allowed', FALSE, 'message', 'User not found');
  END IF;

  -- Check opt-in
  IF NOT v_profile.relay_enabled OR v_profile.relay_opted_in_at IS NULL THEN
    RETURN jsonb_build_object('allowed', FALSE, 'message', 'Internet Relay not enabled. Please opt in first.');
  END IF;

  -- Calculate limits
  v_daily_limit_bytes := COALESCE(v_profile.relay_daily_limit_mb, 3) * 1024 * 1024;
  IF v_daily_limit_bytes > 5 * 1024 * 1024 THEN
    v_daily_limit_bytes := 5 * 1024 * 1024;
  END IF;

  -- Get today's quota
  SELECT bytes_used, messages_count
  INTO v_quota
  FROM relay_daily_quotas
  WHERE user_id = p_user_id AND date = v_today;

  v_used_bytes := COALESCE(v_quota.bytes_used, 0);
  v_remaining_bytes := GREATEST(0, v_daily_limit_bytes - v_used_bytes);

  -- Check message size limit (20 KB per message)
  IF p_message_size IS NULL OR p_message_size <= 0 THEN
    RETURN jsonb_build_object('allowed', FALSE, 'message', 'Invalid message size', 'remaining_bytes', 0);
  END IF;
  IF p_message_type IS NULL OR p_message_type NOT IN ('text','delivery_ack','notification','system','emergency') THEN
    RETURN jsonb_build_object('allowed', FALSE, 'message', 'Message type not eligible for relay', 'remaining_bytes', 0);
  END IF;
  IF p_message_size > 20 * 1024 THEN
    RETURN jsonb_build_object(
      'allowed', FALSE,
      'message', 'Message too large (max 20 KB)',
      'remaining_bytes', 0
    );
  END IF;

  -- Check daily quota
  IF v_used_bytes + p_message_size > v_daily_limit_bytes THEN
    RETURN jsonb_build_object(
      'allowed', FALSE,
      'message', 'Daily quota exceeded',
      'used_mb', ROUND(v_used_bytes / 1024.0 / 1024.0, 2),
      'limit_mb', ROUND(v_daily_limit_bytes / 1024.0 / 1024.0, 2),
      'remaining_bytes', 0
    );
  END IF;

  -- Check hard cap
  IF v_used_bytes + p_message_size > v_hard_max_bytes THEN
    RETURN jsonb_build_object(
      'allowed', FALSE,
      'message', 'Hard quota limit reached (5 MB maximum)',
      'remaining_bytes', 0
    );
  END IF;

  -- All checks passed - authorize
  v_allowed := TRUE;
  v_relay_id := gen_random_uuid();

  -- Record the relay message
  INSERT INTO relay_messages (id, user_id, device_id, message_id, message_type, message_size, recipient_id, encrypted)
  VALUES (v_relay_id, p_user_id, p_device_id, p_message_id, p_message_type, p_message_size, p_recipient_id, p_encrypted);

  -- Update quota
  INSERT INTO relay_daily_quotas (user_id, date, bytes_used, messages_count)
  VALUES (p_user_id, v_today, p_message_size, 1)
  ON CONFLICT (user_id, date) DO UPDATE SET
    bytes_used = relay_daily_quotas.bytes_used + p_message_size,
    messages_count = relay_daily_quotas.messages_count + 1,
    updated_at = NOW();

  -- Log security event
  INSERT INTO relay_security_events (user_id, event_type, relay_id, message_type, message_size, bytes_used_after)
  VALUES (p_user_id, 'relay_allowed', v_relay_id, p_message_type, p_message_size, v_used_bytes + p_message_size);

  RETURN jsonb_build_object(
    'allowed', TRUE,
    'remaining_bytes', v_remaining_bytes - p_message_size,
    'message', 'Relay authorized',
    'relay_id', v_relay_id
  );
END $$;

-- Function to get user's relay quota status
CREATE OR REPLACE FUNCTION get_relay_quota_status(p_user_id UUID) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_profile RECORD;
  v_quota RECORD;
  v_today DATE := CURRENT_DATE;
  v_daily_limit_bytes BIGINT;
  v_used_bytes BIGINT;
  v_remaining_bytes BIGINT;
BEGIN
  -- SECURITY DEFINER: only read the caller's own quota, unless service_role.
  IF COALESCE(auth.role(), 'anon') <> 'service_role' AND p_user_id IS DISTINCT FROM auth.uid() THEN
    RETURN jsonb_build_object('error', 'Not authorized for this user');
  END IF;

  SELECT relay_enabled, relay_daily_limit_mb, relay_opted_in_at
  INTO v_profile
  FROM profiles WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'User not found');
  END IF;

  v_daily_limit_bytes := COALESCE(v_profile.relay_daily_limit_mb, 3) * 1024 * 1024;
  IF v_daily_limit_bytes > 5 * 1024 * 1024 THEN
    v_daily_limit_bytes := 5 * 1024 * 1024;
  END IF;

  SELECT bytes_used, messages_count
  INTO v_quota
  FROM relay_daily_quotas
  WHERE user_id = p_user_id AND date = v_today;

  v_used_bytes := COALESCE(v_quota.bytes_used, 0);
  v_remaining_bytes := GREATEST(0, v_daily_limit_bytes - v_used_bytes);

  RETURN jsonb_build_object(
    'relay_enabled', v_profile.relay_enabled,
    'opted_in', v_profile.relay_opted_in_at IS NOT NULL,
    'daily_limit_mb', LEAST(COALESCE(v_profile.relay_daily_limit_mb, 3), 5),
    'hard_max_mb', 5,
    'used_mb', ROUND(v_used_bytes / 1024.0 / 1024.0, 2),
    'remaining_mb', ROUND(v_remaining_bytes / 1024.0 / 1024.0, 2),
    'messages_today', COALESCE(v_quota.messages_count, 0),
    'percent_used', ROUND((v_used_bytes::NUMERIC / NULLIF(v_daily_limit_bytes, 0)) * 100, 2)
  );
END $$;

-- Ridhaa ya mtumiaji (opt-in / opt-out) — inarekodiwa na seva pamoja na tukio la usalama.
CREATE OR REPLACE FUNCTION set_relay_consent(p_enabled BOOLEAN, p_daily_limit_mb INT DEFAULT 3)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_limit INT := LEAST(GREATEST(COALESCE(p_daily_limit_mb, 3), 1), 5);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_enabled THEN
    UPDATE profiles SET relay_enabled = TRUE, relay_daily_limit_mb = v_limit,
           relay_opted_in_at = NOW(), relay_opted_out_at = NULL
     WHERE user_id = v_uid;
  ELSE
    UPDATE profiles SET relay_enabled = FALSE, relay_opted_out_at = NOW()
     WHERE user_id = v_uid;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO relay_security_events (user_id, event_type, details)
  VALUES (v_uid, CASE WHEN p_enabled THEN 'opt_in' ELSE 'opt_out' END,
          jsonb_build_object('daily_limit_mb', v_limit));

  RETURN get_relay_quota_status(v_uid);
END $$;

-- ─────────────────────────────────────────────────────────────────
-- 8. Grants
-- ─────────────────────────────────────────────────────────────────

-- SECURITY DEFINER functions act on the caller's own rows only (guarded in
-- the function bodies), so they are exposed to authenticated callers and
-- service_role — never to anon.
REVOKE ALL ON FUNCTION check_and_update_relay_quota(UUID, TEXT, TEXT, TEXT, BIGINT, TEXT, BOOLEAN) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION get_relay_quota_status(UUID) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION check_and_update_relay_quota(UUID, TEXT, TEXT, TEXT, BIGINT, TEXT, BOOLEAN) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION get_relay_quota_status(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION set_relay_consent(BOOLEAN, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION set_relay_consent(BOOLEAN, INT) TO authenticated;