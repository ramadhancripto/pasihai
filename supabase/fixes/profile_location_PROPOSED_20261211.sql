-- REVIEW-ONLY proposal. Not in supabase/migrations and NOT applied.
-- Purpose: support the existing profile editor's optional location field.
-- Before use: obtain a fresh hosted schema/ledger snapshot, verify this target
-- is the intended project, and run staging checks. Production approval is separate.
-- No rows are changed and no RLS policy or privilege is widened.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $preflight$
DECLARE
  relation_oid oid := to_regclass('public.profiles');
  column_type text;
BEGIN
  IF relation_oid IS NULL THEN
    RAISE EXCEPTION 'Required table public.profiles is missing; stop for reconciliation.';
  END IF;

  SELECT format_type(a.atttypid, a.atttypmod)
    INTO column_type
    FROM pg_attribute a
   WHERE a.attrelid = relation_oid
     AND a.attname = 'location'
     AND a.attnum > 0
     AND NOT a.attisdropped;

  IF column_type IS NOT NULL AND column_type <> 'text' THEN
    RAISE EXCEPTION 'public.profiles.location has unexpected type %; stop for review.', column_type;
  END IF;
END
$preflight$;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS location text;

COMMENT ON COLUMN public.profiles.location IS
  'Optional user-selected profile location label. Not a precise device location.';

COMMIT;
