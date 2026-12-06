-- Member read evidence. One transaction, then ROLLBACK.
-- SET ROLE plus request.jwt.claim.sub is not a GoTrue or PostgREST session.
BEGIN;

INSERT INTO auth.users (id, email) VALUES
  ('c1111111-1111-4111-8111-111111111111', 'owner-read@pasihai.local'),
  ('c2222222-2222-4222-8222-222222222222', 'admin-read@pasihai.local'),
  ('c3333333-3333-4333-8333-333333333333', 'mod-read@pasihai.local'),
  ('c4444444-4444-4444-8444-444444444444', 'member-read@pasihai.local'),
  ('c5555555-5555-4555-8555-555555555555', 'pending-read@pasihai.local'),
  ('c6666666-6666-4666-8666-666666666666', 'expired-read@pasihai.local'),
  ('c7777777-7777-4777-8777-777777777777', 'banned-read@pasihai.local'),
  ('c8888888-8888-4888-8888-888888888888', 'left-read@pasihai.local'),
  ('c9999999-9999-4999-8999-999999999999', 'visitor-read@pasihai.local')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.profiles (user_id, username, display_name) VALUES
  ('c1111111-1111-4111-8111-111111111111', 'ownerreadx', 'Owner'),
  ('c2222222-2222-4222-8222-222222222222', 'adminreadx', 'Admin'),
  ('c3333333-3333-4333-8333-333333333333', 'modreadx', 'Mod'),
  ('c4444444-4444-4444-8444-444444444444', 'memberreadx', 'Member'),
  ('c5555555-5555-4555-8555-555555555555', 'pendingreadx', 'Pending'),
  ('c6666666-6666-4666-8666-666666666666', 'expiredreadx', 'Expired'),
  ('c7777777-7777-4777-8777-777777777777', 'bannedreadx', 'Banned'),
  ('c8888888-8888-4888-8888-888888888888', 'leftreadx', 'Left'),
  ('c9999999-9999-4999-8999-999999999999', 'visitorreadx', 'Visitor')
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.spaces (id, slug, type, name, private_config, creator_id, visibility) VALUES
  ('caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'read-main', 'channel', 'Read channel',
   '{"publishAuthority":"owner_only","contentTypes":{"text":true}}'::jsonb,
   'c1111111-1111-4111-8111-111111111111', 'private'),
  ('caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'read-other', 'channel', 'Other channel',
   NULL, 'c1111111-1111-4111-8111-111111111111', 'public')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.space_members (space_id, user_id, role, status, expires_at) VALUES
  ('caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'c1111111-1111-4111-8111-111111111111', 'owner', 'active', NULL),
  ('caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'c2222222-2222-4222-8222-222222222222', 'admin', 'active', NULL),
  ('caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'c3333333-3333-4333-8333-333333333333', 'moderator', 'active', NULL),
  ('caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'c4444444-4444-4444-8444-444444444444', 'member', 'active', NULL),
  ('caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'c5555555-5555-4555-8555-555555555555', 'member', 'pending', NULL),
  ('caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'c6666666-6666-4666-8666-666666666666', 'member', 'active', now() - interval '1 day'),
  ('caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'c7777777-7777-4777-8777-777777777777', 'member', 'banned', NULL),
  ('caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'c8888888-8888-4888-8888-888888888888', 'member', 'left', NULL)
ON CONFLICT (space_id, user_id) DO UPDATE
  SET role = EXCLUDED.role, status = EXCLUDED.status, expires_at = EXCLUDED.expires_at;

INSERT INTO public.posts (id, author_id, kind, text, visibility)
VALUES ('cbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'c1111111-1111-4111-8111-111111111111', 'text', 'siri-ya-channel-read', 'private');

SELECT set_config('request.jwt.claim.sub', 'c1111111-1111-4111-8111-111111111111', true);
INSERT INTO public.space_posts (space_id, post_id)
VALUES ('caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'cbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1');
SELECT set_config('request.jwt.claim.sub', '', true);

CREATE TEMP TABLE read_evidence (step text, detail text);
GRANT ALL ON read_evidence TO authenticated;

SET LOCAL role authenticated;

SELECT set_config('request.jwt.claim.sub', 'c1111111-1111-4111-8111-111111111111', true);
INSERT INTO read_evidence SELECT 'owner_list', public.private_channel_list_posts('caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1')::text;
INSERT INTO read_evidence SELECT 'owner_one', public.private_channel_read_post('caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'cbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1')::text;

SELECT set_config('request.jwt.claim.sub', 'c2222222-2222-4222-8222-222222222222', true);
INSERT INTO read_evidence SELECT 'admin_one', public.private_channel_read_post('caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'cbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1')::text;

SELECT set_config('request.jwt.claim.sub', 'c3333333-3333-4333-8333-333333333333', true);
INSERT INTO read_evidence SELECT 'mod_one', public.private_channel_read_post('caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'cbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1')::text;

SELECT set_config('request.jwt.claim.sub', 'c4444444-4444-4444-8444-444444444444', true);
INSERT INTO read_evidence SELECT 'member_one', public.private_channel_read_post('caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'cbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1')::text;
INSERT INTO read_evidence SELECT 'member_posts_select', count(*)::text
FROM public.posts WHERE text = 'siri-ya-channel-read';
INSERT INTO read_evidence SELECT 'member_fts', count(*)::text
FROM public.posts WHERE fts @@ plainto_tsquery('simple', 'siri-ya-channel-read');
INSERT INTO read_evidence SELECT 'member_space_posts_select', count(*)::text
FROM public.space_posts WHERE post_id = 'cbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';

SELECT set_config('request.jwt.claim.sub', 'c5555555-5555-4555-8555-555555555555', true);
INSERT INTO read_evidence SELECT 'pending_one', public.private_channel_read_post('caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'cbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1')::text;

SELECT set_config('request.jwt.claim.sub', 'c6666666-6666-4666-8666-666666666666', true);
INSERT INTO read_evidence SELECT 'expired_one', public.private_channel_read_post('caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'cbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1')::text;

SELECT set_config('request.jwt.claim.sub', 'c7777777-7777-4777-8777-777777777777', true);
INSERT INTO read_evidence SELECT 'banned_one', public.private_channel_read_post('caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'cbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1')::text;

SELECT set_config('request.jwt.claim.sub', 'c8888888-8888-4888-8888-888888888888', true);
INSERT INTO read_evidence SELECT 'left_one', public.private_channel_read_post('caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'cbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1')::text;

SELECT set_config('request.jwt.claim.sub', 'c9999999-9999-4999-8999-999999999999', true);
INSERT INTO read_evidence SELECT 'visitor_one', public.private_channel_read_post('caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'cbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1')::text;
INSERT INTO read_evidence SELECT 'visitor_list', public.private_channel_list_posts('caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1')::text;

SELECT set_config('request.jwt.claim.sub', '', true);
INSERT INTO read_evidence SELECT 'signed_out_one', public.private_channel_read_post('caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'cbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1')::text;

SELECT set_config('request.jwt.claim.sub', 'c4444444-4444-4444-8444-444444444444', true);
INSERT INTO read_evidence SELECT 'member_other_space', public.private_channel_read_post('caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'cbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1')::text;
INSERT INTO read_evidence SELECT 'member_missing_post', public.private_channel_read_post('caaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'cbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb9')::text;

SELECT set_config('request.jwt.claim.sub', '', true);
RESET ROLE;
INSERT INTO read_evidence SELECT 'visibility_unchanged', visibility FROM public.posts WHERE id = 'cbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
INSERT INTO read_evidence SELECT 'author_unchanged', author_id::text FROM public.posts WHERE id = 'cbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
INSERT INTO read_evidence SELECT 'notice_rows', count(*)::text FROM public.notifications
WHERE post_id = 'cbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'
   OR body LIKE '%siri-ya-channel-read%'
   OR title LIKE '%siri-ya-channel-read%';

SELECT step, detail FROM read_evidence ORDER BY step;

DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM read_evidence
    WHERE step IN ('owner_one', 'admin_one', 'mod_one', 'member_one')
      AND (detail NOT LIKE '%siri-ya-channel-read%' OR detail NOT LIKE '%"ok": true%')
  ) THEN
    RAISE EXCEPTION 'an active member could not read the private post';
  END IF;
  IF EXISTS (
    SELECT 1 FROM read_evidence
    WHERE step IN ('pending_one', 'expired_one', 'banned_one', 'left_one', 'visitor_one', 'visitor_list', 'member_other_space', 'member_missing_post')
      AND detail LIKE '%siri-ya-channel-read%'
  ) THEN
    RAISE EXCEPTION 'a denied read returned private text';
  END IF;
  IF EXISTS (
    SELECT 1 FROM read_evidence
    WHERE step IN ('member_posts_select', 'member_fts', 'member_space_posts_select', 'notice_rows')
      AND detail <> '0'
  ) THEN
    RAISE EXCEPTION 'private text leaked through posts, search, space_posts, or notifications';
  END IF;
  IF EXISTS (SELECT 1 FROM read_evidence WHERE step = 'visibility_unchanged' AND detail <> 'private') THEN
    RAISE EXCEPTION 'read changed visibility';
  END IF;
  IF EXISTS (
    SELECT 1 FROM read_evidence
    WHERE step = 'author_unchanged' AND detail <> 'c1111111-1111-4111-8111-111111111111'
  ) THEN
    RAISE EXCEPTION 'read changed the author';
  END IF;
END $$;

ROLLBACK;
