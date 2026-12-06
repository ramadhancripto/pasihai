-- ══════════════════════════════════════════════════════════════
-- PORT 2026-11-28: faili hili ni 044_comment_soft_delete_policy.sql kutoka branch
--   fix/pasihai-phase1-security-integrity (c397fc4), limehamishiwa namba 061
--   ili lije BAADA ya historia ya local (001–056). Haikuwahi kuendeshwa kwenye
--   hosted DB chini ya namba yake ya awali (docs/LIVE-DB-DRIFT-2026-11-22 ya branch hiyo).
--   Mabadiliko ya port (kama yapo) yamewekwa alama 'PORT-PATCH'.
-- ══════════════════════════════════════════════════════════════
-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 044: make comment soft-delete possible
--
-- Supports Phase 3 (comment edit/delete).
--
-- ── The defect ──────────────────────────────────────────────
-- `comments` is soft-deleted by setting `deleted_at`, and the schema has
-- always said so:
--
--     -- UPDATE: mwandishi pekee anaweza kufuta (soft delete)
--     CREATE POLICY "comments_update_author" ON comments FOR UPDATE
--       USING (auth.uid() = author_id) WITH CHECK (auth.uid() = author_id);
--
-- But `comments_select_visible` required:
--
--     USING (deleted_at IS NULL AND can_see_post(...))
--
-- and PostgreSQL applies the SELECT policy to the NEW row of an UPDATE
-- whenever the row must be read back (RETURNING; anything the client
-- needs). The new row has `deleted_at` set, so it fails its own SELECT
-- policy and the statement aborts:
--
--     ERROR: 42501: new row violates row-level security policy for table "comments"
--     LOCATION: ExecWithCheckOptions, execMain.c
--
-- Verified on PostgreSQL 17 by bisecting the policy: with
-- USING (true) the statement succeeds, with USING (can_see_post(...))
-- alone it succeeds, and with USING (deleted_at IS NULL) alone it fails.
--
-- Net effect: NO user could ever soft-delete a comment — not the author,
-- not an admin. The DELETE policy existed but nothing used it, and the
-- UPDATE policy could never be satisfied for the one update it existed
-- for. This never surfaced because no client code called deleteComment
-- until Phase 3.
--
-- ── The fix ─────────────────────────────────────────────────
-- Give the author the same carve-out that `posts` already has. In
-- migration 003, `can_see_post(post_row)` returns TRUE for the author
-- *before* it checks `deleted_at`, precisely so an author can still see
-- their own deleted posts "kwa manage". Comments had no equivalent.
--
-- The new policy mirrors posts:
--     * an author always sees their own comments, deleted or not;
--     * everyone else sees a comment only if it is not deleted and they
--       can see the parent post.
--
-- This does not widen anyone's reach: `author_id = auth.uid()` is the only
-- new branch, and it only ever exposes rows the caller wrote.
--
-- ── Client impact ───────────────────────────────────────────
-- listComments filters `.is('deleted_at', null)` in the client, so feeds
-- are unchanged. The author's own deleted comments become visible to the
-- author only — the same contract posts already had.
--
-- Safety: narrows/relaxes exactly one branch, for the row owner only.
--         No table changes, no data change, additive policy replacement.
-- Rollback:
--   DROP POLICY IF EXISTS comments_select_visible ON public.comments;
--   CREATE POLICY comments_select_visible ON public.comments FOR SELECT
--     TO authenticated
--     USING (deleted_at IS NULL
--            AND public.can_see_post((SELECT p FROM public.posts p
--                                     WHERE p.id = comments.post_id)));
-- ══════════════════════════════════════════════════════════════

BEGIN;

DROP POLICY IF EXISTS "comments_select_visible" ON public.comments;

CREATE POLICY "comments_select_visible"
  ON public.comments
  FOR SELECT
  TO authenticated
  USING (
    -- Author carve-out, mirroring can_see_post()'s treatment of posts.
    -- Also the clause that makes soft delete satisfiable at all.
    author_id = auth.uid()
    OR (
      deleted_at IS NULL
      AND public.can_see_post(
        (SELECT p FROM public.posts p WHERE p.id = comments.post_id)
      )
    )
  );

COMMIT;

-- ══════════════════════════════════════════════════════════════
-- VERIFY
-- ══════════════════════════════════════════════════════════════

-- 1. Exactly one SELECT policy, and it carries the author branch.
SELECT polname, polcmd,
       pg_get_expr(polqual, polrelid) AS using_expr
FROM pg_policy
WHERE polrelid = 'public.comments'::regclass AND polcmd = 'r';

-- 2. Policy count must still be 4 (select/insert/update/delete).
SELECT cmd, count(*) FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'comments'
GROUP BY cmd ORDER BY cmd;

-- 3. A non-author must NOT have gained any branch: the only path to a
--    deleted comment is through author_id = auth.uid().
--    (Read the expr above and confirm 'deleted_at IS NULL' still gates
--     the can_see_post branch.)
