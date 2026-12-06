-- Phase C interaction evidence. One transaction, then ROLLBACK.
-- SET ROLE plus a JWT claim is not a GoTrue or PostgREST session.
BEGIN;

INSERT INTO auth.users (id, email) VALUES
  ('d1111111-1111-4111-8111-111111111111', 'owner-c@pasihai.local'),
  ('d2222222-2222-4222-8222-222222222222', 'admin-c@pasihai.local'),
  ('d3333333-3333-4333-8333-333333333333', 'mod-c@pasihai.local'),
  ('d4444444-4444-4444-8444-444444444444', 'member-c@pasihai.local'),
  ('d5555555-5555-4555-8555-555555555555', 'pending-c@pasihai.local'),
  ('d6666666-6666-4666-8666-666666666666', 'expired-c@pasihai.local'),
  ('d7777777-7777-4777-8777-777777777777', 'banned-c@pasihai.local'),
  ('d8888888-8888-4888-8888-888888888888', 'left-c@pasihai.local'),
  ('d9999999-9999-4999-8999-999999999999', 'visitor-c@pasihai.local'),
  ('de111111-1111-4111-8111-111111111111', 'member2-c@pasihai.local')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.profiles (user_id, username, display_name) VALUES
  ('d1111111-1111-4111-8111-111111111111', 'ownercx', 'Owner'),
  ('d2222222-2222-4222-8222-222222222222', 'admincx', 'Admin'),
  ('d3333333-3333-4333-8333-333333333333', 'modcx', 'Mod'),
  ('d4444444-4444-4444-8444-444444444444', 'membercx', 'Member'),
  ('d5555555-5555-4555-8555-555555555555', 'pendingcx', 'Pending'),
  ('d6666666-6666-4666-8666-666666666666', 'expiredcx', 'Expired'),
  ('d7777777-7777-4777-8777-777777777777', 'bannedcx', 'Banned'),
  ('d8888888-8888-4888-8888-888888888888', 'leftcx', 'Left'),
  ('d9999999-9999-4999-8999-999999999999', 'visitorcx', 'Visitor'),
  ('de111111-1111-4111-8111-111111111111', 'member2cx', 'Member Two')
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.spaces (id, slug, type, name, private_config, creator_id, visibility) VALUES
  ('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'phase-c', 'channel', 'Phase C',
   '{"commentPerms":"all","reactionPerms":"all","sharePerms":"all","mentionPerms":"all","commentsEnabled":true,"memberReporting":true,"memberBlocking":true,"moderationAuthority":"owner_admins_mods"}'::jsonb,
   'd1111111-1111-4111-8111-111111111111', 'private')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.space_members (space_id, user_id, role, status, expires_at) VALUES
  ('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'd1111111-1111-4111-8111-111111111111', 'owner', 'active', NULL),
  ('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'd2222222-2222-4222-8222-222222222222', 'admin', 'active', NULL),
  ('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'd3333333-3333-4333-8333-333333333333', 'moderator', 'active', NULL),
  ('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'd4444444-4444-4444-8444-444444444444', 'member', 'active', NULL),
  ('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'd5555555-5555-4555-8555-555555555555', 'member', 'pending', NULL),
  ('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'd6666666-6666-4666-8666-666666666666', 'member', 'active', now() - interval '1 day'),
  ('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'd7777777-7777-4777-8777-777777777777', 'member', 'banned', NULL),
  ('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'd8888888-8888-4888-8888-888888888888', 'member', 'left', NULL),
  ('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'de111111-1111-4111-8111-111111111111', 'member', 'active', NULL)
ON CONFLICT (space_id, user_id) DO UPDATE
  SET role = EXCLUDED.role, status = EXCLUDED.status, expires_at = EXCLUDED.expires_at;

INSERT INTO public.posts (id, author_id, kind, text, visibility) VALUES
  ('dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'd1111111-1111-4111-8111-111111111111', 'text', 'siri-ya-phase-c', 'private'),
  ('dccccccc-cccc-4ccc-8ccc-ccccccccccc1', 'd4444444-4444-4444-8444-444444444444', 'text', 'public-phase-c', 'public');

SELECT set_config('request.jwt.claim.sub', 'd1111111-1111-4111-8111-111111111111', true);
INSERT INTO public.space_posts (space_id, post_id)
VALUES ('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1');
SELECT set_config('request.jwt.claim.sub', '', true);

CREATE TEMP TABLE c_evidence (step text, detail text);
GRANT ALL ON c_evidence TO authenticated;

CREATE OR REPLACE FUNCTION pg_temp.note(p_step text, p_value text) RETURNS void
LANGUAGE plpgsql AS $fn$
BEGIN
  INSERT INTO c_evidence VALUES (p_step, coalesce(p_value, 'null'));
END;
$fn$;

CREATE OR REPLACE FUNCTION pg_temp.try_write(p_step text, p_sql text) RETURNS void
LANGUAGE plpgsql AS $fn$
BEGIN
  EXECUTE p_sql;
  INSERT INTO c_evidence VALUES (p_step, 'ok');
EXCEPTION WHEN OTHERS THEN
  INSERT INTO c_evidence VALUES (p_step, SQLERRM);
END;
$fn$;
-- 068: functions mpya za postgres hazipewi PUBLIC EXECUTE kiotomatiki; helpers za jaribio zinapewa wazi.
GRANT EXECUTE ON FUNCTION pg_temp.note(text, text), pg_temp.try_write(text, text) TO authenticated;

SET LOCAL role authenticated;

SELECT set_config('request.jwt.claim.sub', 'd4444444-4444-4444-8444-444444444444', true);
SELECT pg_temp.try_write('member_comment', $q$
  INSERT INTO public.comments (post_id, author_id, text)
  VALUES ('dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'd4444444-4444-4444-8444-444444444444', 'maoni ya mwanachama')
$q$);
SELECT pg_temp.try_write('member_reply', $q$
  INSERT INTO public.comments (post_id, author_id, parent_id, text)
  SELECT 'dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'd4444444-4444-4444-8444-444444444444', id, 'jibu'
  FROM public.comments WHERE text = 'maoni ya mwanachama' LIMIT 1
$q$);
SELECT pg_temp.try_write('member_reaction', $q$
  INSERT INTO public.reactions (user_id, post_id, emoji)
  VALUES ('d4444444-4444-4444-8444-444444444444', 'dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'like')
$q$);
SELECT pg_temp.try_write('member_share', $q$
  INSERT INTO public.shares (post_id, user_id, message)
  VALUES ('dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'd4444444-4444-4444-8444-444444444444', 'siri-ya-phase-c')
$q$);
SELECT pg_temp.try_write('member_report', $q$
  INSERT INTO public.reports (reporter_id, target_type, target_id, reason, details)
  VALUES ('d4444444-4444-4444-8444-444444444444', 'post', 'dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'spam', 'siri-ya-phase-c')
$q$);
SELECT pg_temp.try_write('member_public_comment', $q$
  INSERT INTO public.comments (post_id, author_id, text)
  VALUES ('dccccccc-cccc-4ccc-8ccc-ccccccccccc1', 'd4444444-4444-4444-8444-444444444444', 'maoni ya umma')
$q$);
SELECT pg_temp.try_write('member_notice', $q$
  INSERT INTO public.notifications (user_id, actor_id, type, post_id, title, body)
  VALUES ('d4444444-4444-4444-8444-444444444444', 'd4444444-4444-4444-8444-444444444444', 'mention', 'dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'siri-ya-phase-c', 'siri-ya-phase-c')
$q$);
SELECT pg_temp.try_write('visitor_notice', $q$
  INSERT INTO public.notifications (user_id, actor_id, type, post_id, title, body)
  VALUES ('d9999999-9999-4999-8999-999999999999', 'd4444444-4444-4444-8444-444444444444', 'mention', 'dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'siri-ya-phase-c', 'siri-ya-phase-c')
$q$);

SELECT set_config('request.jwt.claim.sub', 'd2222222-2222-4222-8222-222222222222', true);
SELECT pg_temp.try_write('admin_comment', $q$INSERT INTO public.comments (post_id, author_id, text) VALUES ('dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'd2222222-2222-4222-8222-222222222222', 'admin comment')$q$);
SELECT set_config('request.jwt.claim.sub', 'd1111111-1111-4111-8111-111111111111', true);
SELECT pg_temp.try_write('owner_comment', $q$INSERT INTO public.comments (post_id, author_id, text) VALUES ('dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'd1111111-1111-4111-8111-111111111111', 'owner comment')$q$);
SELECT pg_temp.note('owner_block', (
  SELECT CASE WHEN (public.private_channel_block_member('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'd2222222-2222-4222-8222-222222222222')->>'ok')::boolean
    THEN 'ok' ELSE public.private_channel_block_member('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'd2222222-2222-4222-8222-222222222222')->>'code' END
));
SELECT set_config('request.jwt.claim.sub', 'd2222222-2222-4222-8222-222222222222', true);
SELECT pg_temp.try_write('admin_comment_after_block', $q$INSERT INTO public.comments (post_id, author_id, text) VALUES ('dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'd2222222-2222-4222-8222-222222222222', 'admin after')$q$);

SELECT set_config('request.jwt.claim.sub', 'd3333333-3333-4333-8333-333333333333', true);
SELECT pg_temp.try_write('mod_reaction', $q$INSERT INTO public.reactions (user_id, post_id) VALUES ('d3333333-3333-4333-8333-333333333333', 'dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1')$q$);

SELECT set_config('request.jwt.claim.sub', 'd5555555-5555-4555-8555-555555555555', true);
SELECT pg_temp.try_write('pending_comment', $q$INSERT INTO public.comments (post_id, author_id, text) VALUES ('dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'd5555555-5555-4555-8555-555555555555', 'pending')$q$);
SELECT set_config('request.jwt.claim.sub', 'd6666666-6666-4666-8666-666666666666', true);
SELECT pg_temp.try_write('expired_comment', $q$INSERT INTO public.comments (post_id, author_id, text) VALUES ('dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'd6666666-6666-4666-8666-666666666666', 'expired')$q$);
SELECT set_config('request.jwt.claim.sub', 'd7777777-7777-4777-8777-777777777777', true);
SELECT pg_temp.try_write('banned_comment', $q$INSERT INTO public.comments (post_id, author_id, text) VALUES ('dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'd7777777-7777-4777-8777-777777777777', 'banned')$q$);
SELECT set_config('request.jwt.claim.sub', 'd8888888-8888-4888-8888-888888888888', true);
SELECT pg_temp.try_write('left_comment', $q$INSERT INTO public.comments (post_id, author_id, text) VALUES ('dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'd8888888-8888-4888-8888-888888888888', 'left')$q$);
SELECT set_config('request.jwt.claim.sub', 'd9999999-9999-4999-8999-999999999999', true);
SELECT pg_temp.try_write('visitor_comment', $q$INSERT INTO public.comments (post_id, author_id, text) VALUES ('dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'd9999999-9999-4999-8999-999999999999', 'visitor')$q$);
SELECT pg_temp.try_write('visitor_share', $q$INSERT INTO public.shares (post_id, user_id) VALUES ('dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'd9999999-9999-4999-8999-999999999999')$q$);
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT pg_temp.try_write('signed_out_comment', $q$INSERT INTO public.comments (post_id, author_id, text) VALUES ('dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'd4444444-4444-4444-8444-444444444444', 'signed out')$q$);

SELECT set_config('request.jwt.claim.sub', 'd4444444-4444-4444-8444-444444444444', true);
SELECT pg_temp.try_write('mention_unresolved', $q$
  INSERT INTO public.comments (post_id, author_id, text)
  VALUES ('dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'd4444444-4444-4444-8444-444444444444', 'taja @hajulikani')
$q$);
SELECT pg_temp.try_write('mention_non_member', $q$
  INSERT INTO public.comments (post_id, author_id, text, mentioned_user_ids)
  VALUES ('dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'd4444444-4444-4444-8444-444444444444', 'taja', ARRAY['d9999999-9999-4999-8999-999999999999']::uuid[])
$q$);
SELECT pg_temp.try_write('member_mention', $q$
  INSERT INTO public.comments (post_id, author_id, text, mentioned_user_ids)
  VALUES ('dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'd4444444-4444-4444-8444-444444444444', 'taja mwanachama', ARRAY['d1111111-1111-4111-8111-111111111111']::uuid[])
$q$);
SELECT pg_temp.try_write('member_comment_edit', $q$
  UPDATE public.comments SET text = 'maoni yaliyohaririwa'
  WHERE post_id = 'dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'
    AND author_id = 'd4444444-4444-4444-8444-444444444444'
    AND text = 'maoni ya mwanachama'
$q$);
SELECT pg_temp.try_write('comment_move', $q$
  UPDATE public.comments SET post_id = 'dccccccc-cccc-4ccc-8ccc-ccccccccccc1'
  WHERE post_id = 'dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'
    AND author_id = 'd4444444-4444-4444-8444-444444444444'
$q$);
SELECT pg_temp.try_write('external_share', $q$
  INSERT INTO public.shares (post_id, user_id, platform, message)
  VALUES ('dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'd4444444-4444-4444-8444-444444444444', 'link', 'https://pasihai.app/p/dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1')
$q$);
SELECT pg_temp.try_write('forged_author', $q$
  INSERT INTO public.comments (post_id, author_id, text)
  VALUES ('dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'd1111111-1111-4111-8111-111111111111', 'forged')
$q$);
SELECT pg_temp.try_write('direct_block_insert', $q$
  INSERT INTO public.space_blocks (space_id, blocker_id, blocked_id)
  VALUES ('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'd4444444-4444-4444-8444-444444444444', 'de111111-1111-4111-8111-111111111111')
$q$);
SELECT pg_temp.try_write('reaction_update', $q$
  UPDATE public.reactions SET emoji = 'heart'
  WHERE user_id = 'd4444444-4444-4444-8444-444444444444'
    AND post_id = 'dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'
$q$);
SELECT pg_temp.note('self_block', (
  SELECT CASE WHEN (public.private_channel_can_block('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'd4444444-4444-4444-8444-444444444444')->>'ok')::boolean
    THEN 'ok' ELSE public.private_channel_can_block('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'd4444444-4444-4444-8444-444444444444')->>'code' END
));
SELECT pg_temp.note('member_block_owner', (
  SELECT CASE WHEN (public.private_channel_can_block('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'd1111111-1111-4111-8111-111111111111')->>'ok')::boolean
    THEN 'ok' ELSE public.private_channel_can_block('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'd1111111-1111-4111-8111-111111111111')->>'code' END
));
SELECT pg_temp.note('member_block_member', (
  SELECT CASE WHEN (public.private_channel_block_member('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'de111111-1111-4111-8111-111111111111')->>'ok')::boolean
    THEN 'ok' ELSE public.private_channel_block_member('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'de111111-1111-4111-8111-111111111111')->>'code' END
));
SELECT set_config('request.jwt.claim.sub', 'de111111-1111-4111-8111-111111111111', true);
SELECT pg_temp.try_write('blocked_member_comment', $q$
  INSERT INTO public.comments (post_id, author_id, text)
  VALUES ('dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'de111111-1111-4111-8111-111111111111', 'after member block')
$q$);
SELECT pg_temp.try_write('blocked_member_report', $q$
  INSERT INTO public.reports (reporter_id, target_type, target_id, reason, details)
  VALUES ('de111111-1111-4111-8111-111111111111', 'post', 'dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'other', 'siri-ya-phase-c')
$q$);
SELECT set_config('request.jwt.claim.sub', 'd3333333-3333-4333-8333-333333333333', true);
SELECT pg_temp.note('mod_block_member', (
  SELECT CASE WHEN (public.private_channel_can_block('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'd4444444-4444-4444-8444-444444444444')->>'ok')::boolean
    THEN 'ok' ELSE public.private_channel_can_block('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'd4444444-4444-4444-8444-444444444444')->>'code' END
));
SELECT set_config('request.jwt.claim.sub', 'd2222222-2222-4222-8222-222222222222', true);
SELECT pg_temp.note('admin_block_owner', (
  SELECT CASE WHEN (public.private_channel_can_block('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'd1111111-1111-4111-8111-111111111111')->>'ok')::boolean
    THEN 'ok' ELSE public.private_channel_can_block('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'd1111111-1111-4111-8111-111111111111')->>'code' END
));
SELECT set_config('request.jwt.claim.sub', 'd4444444-4444-4444-8444-444444444444', true);
SELECT pg_temp.try_write('mention_blocked', $q$
  INSERT INTO public.comments (post_id, author_id, text, mentioned_user_ids)
  VALUES ('dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'd4444444-4444-4444-8444-444444444444', 'taja aliyezuiwa', ARRAY['d2222222-2222-4222-8222-222222222222']::uuid[])
$q$);
SELECT pg_temp.try_write('public_copy', $q$
  INSERT INTO public.posts (author_id, kind, text, visibility, media_meta)
  VALUES ('d4444444-4444-4444-8444-444444444444', 'text', 'copy', 'public', '{"repost_of":"dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1"}'::jsonb)
$q$);
SELECT set_config('request.jwt.claim.sub', 'd4444444-4444-4444-8444-444444444444', true);
SELECT pg_temp.try_write('visitor_comment_text_notice', $q$
  INSERT INTO public.notifications (user_id, actor_id, type, title, body)
  VALUES ('d9999999-9999-4999-8999-999999999999', 'd4444444-4444-4444-8444-444444444444', 'comment', 'owner comment', 'owner comment')
$q$);
SELECT set_config('request.jwt.claim.sub', 'd4444444-4444-4444-8444-444444444444', true);
SELECT pg_temp.try_write('member_comment_text_notice', $q$
  INSERT INTO public.notifications (user_id, actor_id, type, title, body)
  VALUES ('d4444444-4444-4444-8444-444444444444', 'd4444444-4444-4444-8444-444444444444', 'comment', 'owner comment', 'owner comment')
$q$);

SELECT set_config('request.jwt.claim.sub', '', true);
RESET ROLE;

INSERT INTO c_evidence SELECT 'share_message', coalesce(message, 'null') FROM public.shares WHERE post_id = 'dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
INSERT INTO c_evidence SELECT 'report_details', coalesce(details, 'null') FROM public.reports WHERE target_id = 'dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
INSERT INTO c_evidence SELECT 'notice_body', coalesce(body, 'null') FROM public.notifications WHERE post_id = 'dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
INSERT INTO c_evidence SELECT 'visibility', visibility FROM public.posts WHERE id = 'dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
INSERT INTO c_evidence SELECT 'reaction_emoji', coalesce(emoji, 'missing') FROM public.reactions WHERE user_id = 'd4444444-4444-4444-8444-444444444444' AND post_id = 'dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
INSERT INTO c_evidence SELECT 'redacted_notice', coalesce(body, 'null') FROM public.notifications WHERE user_id = 'd4444444-4444-4444-8444-444444444444' AND title = 'Taarifa ya channel binafsi';
INSERT INTO c_evidence SELECT 'public_comment', count(*)::text FROM public.comments WHERE text = 'maoni ya umma';
INSERT INTO c_evidence SELECT 'member_reply_rows', count(*)::text FROM public.comments WHERE text = 'jibu';
INSERT INTO c_evidence SELECT 'visitor_reaction_rows', count(*)::text FROM public.reactions WHERE post_id = 'dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
SET LOCAL role authenticated;
SELECT set_config('request.jwt.claim.sub', 'd9999999-9999-4999-8999-999999999999', true);
INSERT INTO c_evidence SELECT 'visitor_sees_reactions', count(*)::text FROM public.reactions WHERE post_id = 'dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
INSERT INTO c_evidence SELECT 'visitor_sees_comments', count(*)::text FROM public.comments WHERE post_id = 'dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
INSERT INTO c_evidence SELECT 'visitor_sees_public_comment', count(*)::text FROM public.comments WHERE text = 'maoni ya umma';
SELECT set_config('request.jwt.claim.sub', 'd4444444-4444-4444-8444-444444444444', true);
INSERT INTO c_evidence SELECT 'member_sees_comments', count(*)::text FROM public.comments WHERE post_id = 'dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
SELECT set_config('request.jwt.claim.sub', '', true);
RESET ROLE;
UPDATE public.spaces
  SET private_config = private_config || '{"memberBlocking":false}'::jsonb
  WHERE id = 'daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
SET LOCAL role authenticated;
SELECT set_config('request.jwt.claim.sub', 'd4444444-4444-4444-8444-444444444444', true);
SELECT pg_temp.note('member_block_when_off', (
  SELECT CASE WHEN (public.private_channel_can_block('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'de111111-1111-4111-8111-111111111111')->>'ok')::boolean
    THEN 'ok' ELSE public.private_channel_can_block('daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'de111111-1111-4111-8111-111111111111')->>'code' END
));
SELECT set_config('request.jwt.claim.sub', '', true);
RESET ROLE;
UPDATE public.space_members
  SET status = 'left'
  WHERE space_id = 'daaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
    AND user_id = 'd1111111-1111-4111-8111-111111111111';
SET LOCAL role authenticated;
SELECT set_config('request.jwt.claim.sub', 'd1111111-1111-4111-8111-111111111111', true);
INSERT INTO c_evidence SELECT 'author_can_see_post', public.can_see_post(p)::text FROM public.posts p WHERE p.id = 'dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
INSERT INTO c_evidence SELECT 'left_author_comments', count(*)::text FROM public.comments WHERE post_id = 'dbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
SELECT set_config('request.jwt.claim.sub', '', true);
RESET ROLE;

SELECT step, detail FROM c_evidence ORDER BY step;
-- 2026-11-28 (migration 057): notifications haziandikiki tena moja kwa moja na
-- client; 'member_comment_text_notice' sasa ni kitendo kinachopaswa KUKATALIWA.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM c_evidence WHERE step IN ('member_comment', 'member_reply', 'member_reaction', 'member_share', 'member_report', 'member_public_comment', 'owner_comment', 'admin_comment', 'mod_reaction', 'member_mention', 'member_comment_edit', 'owner_block', 'member_block_member', 'mod_block_member', 'blocked_member_report') AND detail <> 'ok') THEN
    RAISE EXCEPTION 'an allowed interaction failed';
  END IF;
  IF EXISTS (SELECT 1 FROM c_evidence WHERE step IN ('pending_comment', 'expired_comment', 'banned_comment', 'left_comment', 'visitor_comment', 'visitor_share', 'signed_out_comment', 'public_copy', 'visitor_notice', 'admin_comment_after_block', 'mention_unresolved', 'mention_non_member', 'mention_blocked', 'external_share', 'forged_author', 'direct_block_insert', 'comment_move', 'blocked_member_comment', 'visitor_comment_text_notice', 'member_comment_text_notice') AND detail = 'ok') THEN
    RAISE EXCEPTION 'a denied interaction succeeded';
  END IF;
  IF EXISTS (SELECT 1 FROM c_evidence WHERE step = 'self_block' AND detail <> 'self_block')
     OR EXISTS (SELECT 1 FROM c_evidence WHERE step IN ('member_block_owner', 'admin_block_owner') AND detail <> 'owner_protected')
     OR EXISTS (SELECT 1 FROM c_evidence WHERE step = 'member_block_when_off' AND detail <> 'blocking_off') THEN
    RAISE EXCEPTION 'block permission did not match the saved settings';
  END IF;
  IF EXISTS (SELECT 1 FROM c_evidence WHERE step IN ('share_message', 'report_details', 'notice_body', 'redacted_notice') AND (detail LIKE '%siri-ya-phase-c%' OR detail LIKE '%owner comment%' OR detail LIKE '%maoni%')) THEN
    RAISE EXCEPTION 'private text leaked through share, report, or notification';
  END IF;
  IF EXISTS (SELECT 1 FROM c_evidence WHERE step = 'reaction_emoji' AND detail = 'heart') THEN
    RAISE EXCEPTION 'a private reaction was updated';
  END IF;
  IF EXISTS (SELECT 1 FROM c_evidence WHERE step IN ('public_comment', 'member_reply_rows') AND detail <> '1') THEN
    RAISE EXCEPTION 'a comment or reply row was not stored';
  END IF;
  IF EXISTS (SELECT 1 FROM c_evidence WHERE step = 'visibility' AND detail <> 'private') THEN
    RAISE EXCEPTION 'share changed visibility';
  END IF;
  IF EXISTS (SELECT 1 FROM c_evidence WHERE step = 'visitor_sees_reactions' AND detail <> '0')
     OR EXISTS (SELECT 1 FROM c_evidence WHERE step = 'visitor_sees_comments' AND detail <> '0')
     OR EXISTS (SELECT 1 FROM c_evidence WHERE step = 'left_author_comments' AND detail <> '0')
     OR EXISTS (SELECT 1 FROM c_evidence WHERE step = 'visitor_sees_public_comment' AND detail <> '1')
     OR EXISTS (SELECT 1 FROM c_evidence WHERE step = 'member_sees_comments' AND detail = '0')
     OR EXISTS (SELECT 1 FROM c_evidence WHERE step = 'author_can_see_post' AND detail <> 'true') THEN
    RAISE EXCEPTION 'private interaction visibility was wrong';
  END IF;
END $$;
ROLLBACK;
