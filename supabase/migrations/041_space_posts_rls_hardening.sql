-- 041_space_posts_rls_hardening.sql — Phase 0.5 security gate (F1 + F2).
-- IMETUMIWA HOSTED: ndiyo — project lbcpacijbiukqcpkfktp, migration
-- history `20261126062601 space_posts_rls_hardening_20261125` (2026-11-26).
--
-- Additive-only repair of two `space_posts` policies introduced in 014_spaces.sql.
-- Historical migrations are NOT edited; no existing grant or permission is weakened;
-- DELETE/UPDATE policies are untouched (UPDATE has no policy = deny-by-default).
--
-- F1 — space_posts_insert_member:
--   BEFORE: WITH CHECK only required an ACTIVE membership row. Any active member
--           could attach ANY post id (another user's post, a post already linked
--           to another space, or a soft-deleted post's row).
--   AFTER : active membership AND post authored by auth.uid() AND post not
--           soft-deleted AND post not already linked to a different space.
--   App impact: the only application write path (supabaseContentRepository.addPost)
--   links the caller's OWN just-created post — preserved.
--
-- F2 — space_posts_select_visible:
--   BEFORE: only space visibility + active-membership. Join rows (post_id
--           existence) of private/followers posts leaked in public/listed spaces,
--           even though direct SELECT on `posts` was correctly denied.
--   AFTER : same space gate AND can_see_post(post) (019) — unauthorized users can
--           no longer infer that a restricted post exists. Authorized member/staff
--           visibility is preserved exactly as `posts` RLS defines it.
--
-- Helper: space_post_linked_elsewhere() — SECURITY DEFINER (owner: postgres,
-- superuser → bypasses RLS incl. FORCE) so the anti-re-attach check cannot be
-- blinded by space_posts RLS on the *other* space's row. Mirrors the can_see_post
-- precedent from 019 (plain function, default PUBLIC EXECUTE).

CREATE OR REPLACE FUNCTION space_post_linked_elsewhere(post_uuid uuid, space_uuid uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM space_posts sp
    WHERE sp.post_id = post_uuid
      AND sp.space_id <> space_uuid
  );
$$;

-- ── F1: INSERT policy (author ownership + community context + anti-re-attach) ─
DROP POLICY IF EXISTS "space_posts_insert_member" ON space_posts;
CREATE POLICY "space_posts_insert_member" ON space_posts
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM space_members sm
      WHERE sm.space_id = space_posts.space_id
        AND sm.user_id = auth.uid()
        AND sm.status = 'active'
    )
    AND EXISTS (
      SELECT 1 FROM posts p
      WHERE p.id = space_posts.post_id
        AND p.author_id = auth.uid()
        AND p.deleted_at IS NULL
    )
    AND NOT space_post_linked_elsewhere(space_posts.post_id, space_posts.space_id)
  );

-- ── F2: SELECT policy (space gate + can_see_post existence concealment) ───────
-- JOIN on posts applies posts RLS for the querying role as well; can_see_post(p)
-- (019, SECURITY DEFINER) then enforces the identical visibility contract used by
-- the posts table: public | own | followers-relationship | private-others denied.
DROP POLICY IF EXISTS "space_posts_select_visible" ON space_posts;
CREATE POLICY "space_posts_select_visible" ON space_posts
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM spaces s
      JOIN posts p ON p.id = space_posts.post_id
      WHERE s.id = space_posts.space_id
        AND s.deleted_at IS NULL
        AND (
          s.visibility IN ('public', 'listed')
          OR EXISTS (
            SELECT 1 FROM space_members sm
            WHERE sm.space_id = space_posts.space_id
              AND sm.user_id = auth.uid()
              AND sm.status = 'active'
          )
        )
        AND can_see_post(p)
    )
  );
