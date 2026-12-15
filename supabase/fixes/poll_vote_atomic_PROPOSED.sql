-- REVIEW ONLY. Do not apply to production without an exact schema/ledger review
-- and separate owner approval. This candidate is not in supabase/migrations.
-- Purpose: atomically replace a user's single poll vote using existing poll_votes
-- RLS (own-row DELETE and authenticated INSERT); never leave the old vote deleted
-- when the replacement insert fails.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $preflight$
BEGIN
  IF to_regclass('public.poll_votes') IS NULL
     OR to_regclass('public.poll_options') IS NULL
     OR to_regprocedure('public.can_see_post(public.posts)') IS NULL
  THEN
    RAISE EXCEPTION 'Poll schema/RLS prerequisites differ from the reviewed local baseline; stop for reconciliation.';
  END IF;
END
$preflight$;

CREATE OR REPLACE FUNCTION public.vote_on_poll(p_post_id uuid, p_option_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'poll_vote_unauthenticated' USING ERRCODE = '42501';
  END IF;
  IF p_post_id IS NULL OR p_option_id IS NULL THEN
    RAISE EXCEPTION 'poll_vote_invalid_input' USING ERRCODE = '22023';
  END IF;

  -- Check the option belongs to the requested visible poll before deleting an
  -- existing vote. poll_options RLS remains in force because this is INVOKER.
  IF NOT EXISTS (
    SELECT 1 FROM public.poll_options po
    WHERE po.id = p_option_id AND po.post_id = p_post_id
  ) THEN
    RAISE EXCEPTION 'poll_option_not_found' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.poll_votes
   WHERE user_id = v_actor AND post_id = p_post_id;

  INSERT INTO public.poll_votes (user_id, post_id, option_id)
  VALUES (v_actor, p_post_id, p_option_id);

  RETURN jsonb_build_object(
    'user_id', v_actor,
    'post_id', p_post_id,
    'option_id', p_option_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.vote_on_poll(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vote_on_poll(uuid, uuid) TO authenticated;

-- Read-only catalog check for review environments; this transaction rolls back.
SELECT p.proname, pg_get_function_result(p.oid) AS result_type,
       p.prosecdef AS security_definer
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = 'vote_on_poll';

ROLLBACK;
