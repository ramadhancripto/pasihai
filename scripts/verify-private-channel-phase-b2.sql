-- Phase B2 SQL evidence. One transaction, then ROLLBACK.
-- SET ROLE plus request.jwt.claim.sub is not a GoTrue or PostgREST session.
-- A DELETE/UPDATE that affects 0 rows is not recorded as success.
BEGIN;
INSERT INTO auth.users (id, email) VALUES
  ('11111111-1111-4111-8111-111111111111', 'owner-b2@pasihai.local'),
  ('22222222-2222-4222-8222-222222222222', 'member-b2@pasihai.local'),
  ('33333333-3333-4333-8333-333333333333', 'mod-b2@pasihai.local'),
  ('44444444-4444-4444-8444-444444444444', 'admin-b2@pasihai.local'),
  ('55555555-5555-4555-8555-555555555555', 'pending-b2@pasihai.local'),
  ('66666666-6666-4666-8666-666666666666', 'expired-b2@pasihai.local'),
  ('77777777-7777-4777-8777-777777777777', 'visitor-b2@pasihai.local')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.profiles (user_id, username, display_name) VALUES
  ('11111111-1111-4111-8111-111111111111', 'ownerb2x', 'Owner'),
  ('22222222-2222-4222-8222-222222222222', 'memberb2x', 'Member'),
  ('33333333-3333-4333-8333-333333333333', 'modb2x', 'Mod'),
  ('44444444-4444-4444-8444-444444444444', 'adminb2x', 'Admin'),
  ('55555555-5555-4555-8555-555555555555', 'pendingb2x', 'Pending'),
  ('66666666-6666-4666-8666-666666666666', 'expiredb2x', 'Expired'),
  ('77777777-7777-4777-8777-777777777777', 'visitorb2x', 'Visitor')
ON CONFLICT (user_id) DO NOTHING;
INSERT INTO public.spaces (id, slug, type, name, private_config, creator_id, visibility) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'b2-main', 'channel', 'B2',
   '{"publishAuthority":"all_members","contentTypes":{"text":true,"images":false},"pinPolicy":"owner_admins","deletePolicy":"owner_only","editPolicy":"author","approvalPolicy":"none","scheduledPublishing":false}'::jsonb,
   '11111111-1111-4111-8111-111111111111', 'private'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'b2-other', 'channel', 'B2 other',
   '{"publishAuthority":"owner_only","contentTypes":{"text":true},"pinPolicy":"owner_only","deletePolicy":"owner_only","editPolicy":"author","scheduledPublishing":true}'::jsonb,
   '11111111-1111-4111-8111-111111111111', 'private')
ON CONFLICT (id) DO UPDATE SET private_config = EXCLUDED.private_config, slug = EXCLUDED.slug;
INSERT INTO public.space_members (space_id, user_id, role, status, expires_at) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', '11111111-1111-4111-8111-111111111111', 'owner', 'active', NULL),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', '22222222-2222-4222-8222-222222222222', 'member', 'active', NULL),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', '33333333-3333-4333-8333-333333333333', 'moderator', 'active', NULL),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', '44444444-4444-4444-8444-444444444444', 'admin', 'active', NULL),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', '55555555-5555-4555-8555-555555555555', 'member', 'pending', NULL),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', '66666666-6666-4666-8666-666666666666', 'member', 'active', now() - interval '1 day'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', '11111111-1111-4111-8111-111111111111', 'owner', 'active', NULL),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', '44444444-4444-4444-8444-444444444444', 'admin', 'active', NULL)
ON CONFLICT (space_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = EXCLUDED.status, expires_at = EXCLUDED.expires_at;

CREATE TEMP TABLE b2_evidence (step text, detail text);
GRANT ALL ON b2_evidence TO authenticated;
CREATE TEMP TABLE b2_ids (label text primary key, post_id uuid);
GRANT ALL ON b2_ids TO authenticated;

SET LOCAL role authenticated;
SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
INSERT INTO b2_evidence SELECT 'member_text', public.private_channel_can_publish('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'text', 'private')::text;
INSERT INTO b2_evidence SELECT 'member_image', public.private_channel_can_publish('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'image', 'private')::text;
INSERT INTO b2_evidence SELECT 'member_public', public.private_channel_can_publish('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'text', 'public')::text;
INSERT INTO b2_evidence SELECT 'member_schedule', public.private_channel_can_schedule('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'text')::text;
INSERT INTO b2_evidence SELECT 'create_image', public.private_channel_create_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'image', 'no-image')::text;
INSERT INTO b2_evidence SELECT 'create_media_url', public.private_channel_create_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'text', 'with-media', 'https://res.cloudinary.com/noropw5y/image/upload/v1/x.jpg', null, '{}'::jsonb)::text;
INSERT INTO b2_evidence SELECT 'create_file', public.private_channel_create_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'file', 'doc')::text;
INSERT INTO b2_evidence SELECT 'create_document', public.private_channel_create_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'document', 'doc')::text;
INSERT INTO b2_evidence SELECT 'create_link', public.private_channel_create_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'link', 'lnk')::text;
INSERT INTO b2_ids SELECT 'main', (public.private_channel_create_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'text', 'siri-b2')->>'postId')::uuid;
INSERT INTO b2_evidence SELECT 'create_member', post_id::text FROM b2_ids WHERE label = 'main';

SELECT set_config('request.jwt.claim.sub', '44444444-4444-4444-8444-444444444444', true);
INSERT INTO b2_evidence SELECT 'admin_publish', public.private_channel_can_publish('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'text', 'private')::text;
INSERT INTO b2_evidence SELECT 'admin_owner_only', public.private_channel_can_publish('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'text', 'private')::text;
INSERT INTO b2_evidence SELECT 'admin_pin_fn', public.private_channel_can_manage_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'), 'pin')::text;
INSERT INTO b2_evidence SELECT 'admin_unpin_fn', public.private_channel_can_manage_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'), 'unpin')::text;
INSERT INTO b2_evidence SELECT 'admin_edit_fn', public.private_channel_can_manage_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'), 'edit')::text;
INSERT INTO b2_evidence SELECT 'admin_delete_fn', public.private_channel_can_manage_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'), 'delete')::text;
INSERT INTO b2_evidence SELECT 'admin_edit_rpc', public.private_channel_edit_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'), 'admin rewrite', null, false)::text;
INSERT INTO b2_evidence SELECT 'admin_unlink', public.private_channel_unlink_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'))::text;
INSERT INTO b2_evidence SELECT 'admin_pin_rpc', public.private_channel_set_pin('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'), true)::text;
INSERT INTO b2_evidence SELECT 'admin_unpin_rpc', public.private_channel_set_pin('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'), false)::text;

SELECT set_config('request.jwt.claim.sub', '33333333-3333-4333-8333-333333333333', true);
INSERT INTO b2_evidence SELECT 'mod_publish', public.private_channel_can_publish('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'text', 'private')::text;
INSERT INTO b2_evidence SELECT 'mod_pin', public.private_channel_can_manage_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'), 'pin')::text;
INSERT INTO b2_evidence SELECT 'mod_edit', public.private_channel_can_manage_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'), 'edit')::text;
INSERT INTO b2_evidence SELECT 'mod_delete', public.private_channel_can_manage_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'), 'delete')::text;

SELECT set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
INSERT INTO b2_evidence SELECT 'pending', public.private_channel_can_publish('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'text', 'private')::text;
SELECT set_config('request.jwt.claim.sub', '66666666-6666-4666-8666-666666666666', true);
INSERT INTO b2_evidence SELECT 'expired', public.private_channel_can_publish('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'text', 'private')::text;
SELECT set_config('request.jwt.claim.sub', '77777777-7777-4777-8777-777777777777', true);
INSERT INTO b2_evidence SELECT 'visitor', public.private_channel_can_publish('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'text', 'private')::text;
SELECT set_config('request.jwt.claim.sub', '', true);
INSERT INTO b2_evidence SELECT 'signed_out', public.private_channel_can_publish('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'text', 'private')::text;

SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
INSERT INTO b2_evidence SELECT 'owner_image', public.private_channel_can_publish('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'image', 'private')::text;
INSERT INTO b2_evidence SELECT 'owner_edit_rpc', public.private_channel_edit_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'), 'owner rewrite', null, false)::text;
INSERT INTO b2_evidence SELECT 'owner_pin_rpc', public.private_channel_set_pin('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'), true)::text;
INSERT INTO b2_evidence SELECT 'owner_unpin_rpc', public.private_channel_set_pin('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'), false)::text;
INSERT INTO b2_evidence SELECT 'owner_schedule_on', public.private_channel_can_schedule('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'text')::text;

SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
INSERT INTO b2_evidence SELECT 'member_pin_rpc', public.private_channel_set_pin('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'), true)::text;
INSERT INTO b2_evidence SELECT 'member_unpin_rpc', public.private_channel_set_pin('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'), false)::text;
INSERT INTO b2_evidence SELECT 'author_edit', public.private_channel_edit_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'), 'edited-b2', null, false)::text;
INSERT INTO b2_evidence SELECT 'kind_rpc', public.private_channel_edit_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'), null, 'image', false)::text;
DO $$ DECLARE n int; BEGIN
  UPDATE public.posts SET visibility = 'public' WHERE id = (SELECT post_id FROM b2_ids WHERE label = 'main');
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN INSERT INTO b2_evidence VALUES ('member_visibility_update', 'UNEXPECTED SUCCESS');
  ELSE INSERT INTO b2_evidence VALUES ('member_visibility_update', 'UPDATE 0'); END IF;
EXCEPTION WHEN OTHERS THEN
  INSERT INTO b2_evidence VALUES ('member_visibility_update', SQLERRM);
END $$;
DO $$ DECLARE n int; BEGIN
  UPDATE public.posts SET kind = 'image' WHERE id = (SELECT post_id FROM b2_ids WHERE label = 'main');
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN INSERT INTO b2_evidence VALUES ('member_kind_update', 'UNEXPECTED SUCCESS');
  ELSE INSERT INTO b2_evidence VALUES ('member_kind_update', 'UPDATE 0'); END IF;
EXCEPTION WHEN OTHERS THEN
  INSERT INTO b2_evidence VALUES ('member_kind_update', SQLERRM);
END $$;
DO $$ DECLARE n int; BEGIN
  UPDATE public.posts SET author_id = '11111111-1111-4111-8111-111111111111' WHERE id = (SELECT post_id FROM b2_ids WHERE label = 'main');
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN INSERT INTO b2_evidence VALUES ('member_author_update', 'UNEXPECTED SUCCESS');
  ELSE INSERT INTO b2_evidence VALUES ('member_author_update', 'UPDATE 0'); END IF;
EXCEPTION WHEN OTHERS THEN
  INSERT INTO b2_evidence VALUES ('member_author_update', SQLERRM);
END $$;
DO $$ DECLARE n int; BEGIN
  UPDATE public.posts SET media_url = 'https://res.cloudinary.com/noropw5y/image/upload/v1/x.jpg' WHERE id = (SELECT post_id FROM b2_ids WHERE label = 'main');
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN INSERT INTO b2_evidence VALUES ('member_media_update', 'UNEXPECTED SUCCESS');
  ELSE INSERT INTO b2_evidence VALUES ('member_media_update', 'UPDATE 0'); END IF;
EXCEPTION WHEN OTHERS THEN
  INSERT INTO b2_evidence VALUES ('member_media_update', SQLERRM);
END $$;
DO $$ DECLARE n int; BEGIN
  DELETE FROM public.posts WHERE id = (SELECT post_id FROM b2_ids WHERE label = 'main');
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO b2_evidence VALUES ('member_delete_post', CASE WHEN n > 0 THEN 'UNEXPECTED SUCCESS' ELSE 'DELETE 0' END);
EXCEPTION WHEN OTHERS THEN
  INSERT INTO b2_evidence VALUES ('member_delete_post', SQLERRM);
END $$;
DO $$ DECLARE n int; BEGIN
  DELETE FROM public.space_posts WHERE post_id = (SELECT post_id FROM b2_ids WHERE label = 'main');
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO b2_evidence VALUES ('member_delete_link', CASE WHEN n > 0 THEN 'UNEXPECTED SUCCESS' ELSE 'DELETE 0' END);
EXCEPTION WHEN OTHERS THEN
  INSERT INTO b2_evidence VALUES ('member_delete_link', SQLERRM);
END $$;
DO $$ DECLARE nid uuid; BEGIN
  INSERT INTO public.posts (author_id, kind, text, visibility)
  VALUES ('22222222-2222-4222-8222-222222222222', 'text', 'public-first', 'public')
  RETURNING id INTO nid;
  INSERT INTO b2_ids VALUES ('public_first', nid);
EXCEPTION WHEN OTHERS THEN
  INSERT INTO b2_evidence VALUES ('public_insert', SQLERRM);
END $$;
DO $$ DECLARE n int; BEGIN
  INSERT INTO public.space_posts (space_id, post_id, pinned)
  VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'public_first'), false);
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO b2_evidence VALUES ('public_then_link', CASE WHEN n > 0 THEN 'UNEXPECTED SUCCESS' ELSE 'INSERT 0' END);
EXCEPTION WHEN OTHERS THEN
  INSERT INTO b2_evidence VALUES ('public_then_link', SQLERRM);
END $$;

SELECT set_config('request.jwt.claim.sub', '', true);
RESET ROLE;
INSERT INTO b2_evidence SELECT 'saved_publish_authority', private_config->>'publishAuthority' FROM public.spaces WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
INSERT INTO b2_evidence SELECT 'saved_publish_policy', coalesce(private_config->>'publishPolicy', 'absent') FROM public.spaces WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
INSERT INTO b2_evidence SELECT 'row_after_member', author_id::text || '/' || text || '/' || visibility || '/' || kind || '/' || coalesce(media_url, 'no-media') FROM public.posts WHERE id = (SELECT post_id FROM b2_ids WHERE label = 'main');
INSERT INTO b2_evidence SELECT 'pin_after_owner', pinned::text FROM public.space_posts WHERE post_id = (SELECT post_id FROM b2_ids WHERE label = 'main');
INSERT INTO b2_evidence SELECT 'link_after_admin_delete', count(*)::text FROM public.space_posts WHERE post_id = (SELECT post_id FROM b2_ids WHERE label = 'main');
INSERT INTO b2_evidence SELECT 'orphan_image', count(*)::text FROM public.posts WHERE text = 'no-image';
INSERT INTO b2_evidence SELECT 'orphan_media', count(*)::text FROM public.posts WHERE text = 'with-media';
INSERT INTO b2_evidence SELECT 'public_first_unlinked', count(*)::text || '/' || coalesce(max(visibility), 'none') FROM public.posts WHERE text = 'public-first';
INSERT INTO b2_evidence SELECT 'public_first_link', count(*)::text FROM public.space_posts WHERE post_id = (SELECT post_id FROM b2_ids WHERE label = 'public_first');
INSERT INTO b2_evidence SELECT 'notif_main', count(*)::text FROM public.notifications WHERE post_id = (SELECT post_id FROM b2_ids WHERE label = 'main');
DO $$ BEGIN
  UPDATE public.posts SET visibility = 'public' WHERE id = (SELECT post_id FROM b2_ids WHERE label = 'main');
  INSERT INTO b2_evidence VALUES ('owner_role_visibility', 'UNEXPECTED SUCCESS');
EXCEPTION WHEN OTHERS THEN
  INSERT INTO b2_evidence VALUES ('owner_role_visibility', SQLERRM);
END $$;
DO $$ BEGIN
  UPDATE public.posts SET media_url = 'https://res.cloudinary.com/noropw5y/image/upload/v1/x.jpg' WHERE id = (SELECT post_id FROM b2_ids WHERE label = 'main');
  INSERT INTO b2_evidence VALUES ('owner_role_media', 'UNEXPECTED SUCCESS');
EXCEPTION WHEN OTHERS THEN
  INSERT INTO b2_evidence VALUES ('owner_role_media', SQLERRM);
END $$;
DO $$ BEGIN
  UPDATE public.space_posts SET space_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2' WHERE post_id = (SELECT post_id FROM b2_ids WHERE label = 'main');
  INSERT INTO b2_evidence VALUES ('owner_role_move', 'UNEXPECTED SUCCESS');
EXCEPTION WHEN OTHERS THEN
  INSERT INTO b2_evidence VALUES ('owner_role_move', SQLERRM);
END $$;
DO $$ BEGIN
  DELETE FROM public.space_posts WHERE post_id = (SELECT post_id FROM b2_ids WHERE label = 'main');
  INSERT INTO b2_evidence VALUES ('owner_role_delete_link', 'UNEXPECTED SUCCESS');
EXCEPTION WHEN OTHERS THEN
  INSERT INTO b2_evidence VALUES ('owner_role_delete_link', SQLERRM);
END $$;
DO $$ BEGIN
  DELETE FROM public.posts WHERE id = (SELECT post_id FROM b2_ids WHERE label = 'main');
  INSERT INTO b2_evidence VALUES ('owner_role_delete_post', 'UNEXPECTED SUCCESS');
EXCEPTION WHEN OTHERS THEN
  INSERT INTO b2_evidence VALUES ('owner_role_delete_post', SQLERRM);
END $$;
INSERT INTO b2_evidence SELECT 'link_space', space_id::text FROM public.space_posts WHERE post_id = (SELECT post_id FROM b2_ids WHERE label = 'main');
INSERT INTO b2_evidence SELECT 'still_private', visibility || '/' || coalesce(media_url, 'no-media') FROM public.posts WHERE id = (SELECT post_id FROM b2_ids WHERE label = 'main');

-- approval must not insert
SELECT set_config('request.jwt.claim.sub', '', true);
UPDATE public.spaces SET private_config = private_config || '{"approvalPolicy":"all"}'::jsonb WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
SET LOCAL role authenticated;
SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
INSERT INTO b2_evidence SELECT 'approval', public.private_channel_create_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'text', 'needs-approval')::text;
SELECT set_config('request.jwt.claim.sub', '', true);
RESET ROLE;
INSERT INTO b2_evidence SELECT 'approval_rows', count(*)::text FROM public.posts WHERE text = 'needs-approval';
UPDATE public.spaces SET private_config = private_config || '{"approvalPolicy":"none"}'::jsonb WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';

-- direct private insert with media, then link, must not attach
SET LOCAL role authenticated;
SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
DO $$ DECLARE nid uuid; BEGIN
  INSERT INTO public.posts (author_id, kind, text, visibility, media_url)
  VALUES ('22222222-2222-4222-8222-222222222222', 'text', 'media-link', 'private', 'https://res.cloudinary.com/noropw5y/image/upload/v1/x.jpg')
  RETURNING id INTO nid;
  INSERT INTO b2_ids VALUES ('media_link', nid);
EXCEPTION WHEN OTHERS THEN
  INSERT INTO b2_evidence VALUES ('media_post_insert', SQLERRM);
END $$;
DO $$ DECLARE n int; BEGIN
  INSERT INTO public.space_posts (space_id, post_id, pinned)
  VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'media_link'), false);
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO b2_evidence VALUES ('media_then_link', CASE WHEN n > 0 THEN 'UNEXPECTED SUCCESS' ELSE 'INSERT 0' END);
EXCEPTION WHEN OTHERS THEN
  INSERT INTO b2_evidence VALUES ('media_then_link', SQLERRM);
END $$;
SELECT set_config('request.jwt.claim.sub', '', true);
RESET ROLE;
INSERT INTO b2_evidence SELECT 'media_link_count', count(*)::text FROM public.space_posts WHERE post_id = (SELECT post_id FROM b2_ids WHERE label = 'media_link');

-- actors who are not the author, on the same linked post
SELECT set_config('request.jwt.claim.sub', '', true);
RESET ROLE;
SET LOCAL role authenticated;
SELECT set_config('request.jwt.claim.sub', '', true);
INSERT INTO b2_evidence SELECT 'signed_out_pin', public.private_channel_can_manage_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'), 'pin')::text;
INSERT INTO b2_evidence SELECT 'signed_out_edit', public.private_channel_can_manage_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'), 'edit')::text;
INSERT INTO b2_evidence SELECT 'signed_out_delete', public.private_channel_can_manage_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'), 'delete')::text;
SELECT set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
INSERT INTO b2_evidence SELECT 'pending_pin', public.private_channel_can_manage_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'), 'pin')::text;
INSERT INTO b2_evidence SELECT 'pending_edit', public.private_channel_can_manage_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'), 'edit')::text;
SELECT set_config('request.jwt.claim.sub', '66666666-6666-4666-8666-666666666666', true);
INSERT INTO b2_evidence SELECT 'expired_delete', public.private_channel_can_manage_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'), 'delete')::text;
SELECT set_config('request.jwt.claim.sub', '77777777-7777-4777-8777-777777777777', true);
INSERT INTO b2_evidence SELECT 'visitor_pin', public.private_channel_can_manage_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'), 'pin')::text;
SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
DO $$ DECLARE n int; BEGIN
  INSERT INTO public.space_posts (space_id, post_id, pinned)
  VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', (SELECT post_id FROM b2_ids WHERE label = 'main'), false);
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO b2_evidence VALUES ('member_cross_insert', CASE WHEN n > 0 THEN 'UNEXPECTED SUCCESS' ELSE 'INSERT 0' END);
EXCEPTION WHEN OTHERS THEN
  INSERT INTO b2_evidence VALUES ('member_cross_insert', SQLERRM);
END $$;
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
INSERT INTO b2_ids SELECT 'owner_text', (public.private_channel_create_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'text', 'owner-text')->>'id')::uuid;
INSERT INTO b2_evidence SELECT 'owner_text_create', post_id::text FROM b2_ids WHERE label = 'owner_text';
SELECT set_config('request.jwt.claim.sub', '', true);
RESET ROLE;
INSERT INTO b2_evidence SELECT 'owner_text_visibility', visibility FROM public.posts WHERE id = (SELECT post_id FROM b2_ids WHERE label = 'owner_text');
INSERT INTO b2_evidence SELECT 'cross_link_count', count(*)::text FROM public.space_posts WHERE post_id = (SELECT post_id FROM b2_ids WHERE label = 'main') AND space_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';

-- authorized delete removes the post, so it cannot become public
SET LOCAL role authenticated;
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
INSERT INTO b2_evidence SELECT 'owner_unlink', public.private_channel_unlink_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', (SELECT post_id FROM b2_ids WHERE label = 'main'))::text;
SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
DO $$ DECLARE n int; BEGIN
  UPDATE public.posts SET visibility = 'public' WHERE id = (SELECT post_id FROM b2_ids WHERE label = 'main');
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO b2_evidence VALUES ('author_public_after_unlink', CASE WHEN n > 0 THEN 'UNEXPECTED SUCCESS' ELSE 'UPDATE 0' END);
EXCEPTION WHEN OTHERS THEN
  INSERT INTO b2_evidence VALUES ('author_public_after_unlink', SQLERRM);
END $$;
SELECT set_config('request.jwt.claim.sub', '', true);
RESET ROLE;
INSERT INTO b2_evidence SELECT 'post_after_owner_delete', count(*)::text FROM public.posts WHERE id = (SELECT post_id FROM b2_ids WHERE label = 'main');
INSERT INTO b2_evidence SELECT 'link_after_owner_delete', count(*)::text FROM public.space_posts WHERE post_id = (SELECT post_id FROM b2_ids WHERE label = 'main');
INSERT INTO b2_evidence SELECT 'public_rows_named_siri', count(*)::text FROM public.posts WHERE text = 'siri-b2' AND visibility = 'public';

UPDATE public.space_members SET status = 'left'
WHERE space_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1' AND user_id = '22222222-2222-4222-8222-222222222222';
SET LOCAL role authenticated;
SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
INSERT INTO b2_evidence SELECT 'revoked', public.private_channel_can_publish('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'text', 'private')::text;
SELECT set_config('request.jwt.claim.sub', '', true);
RESET ROLE;

-- Missing, null, empty, and unknown publishAuthority fail closed to owner_only.
UPDATE public.spaces
SET private_config = private_config - 'publishAuthority'
WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
INSERT INTO b2_evidence SELECT 'scope_missing', public.private_channel_publish_scope((SELECT private_config FROM public.spaces WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'));
SET LOCAL role authenticated;
SELECT set_config('request.jwt.claim.sub', '44444444-4444-4444-8444-444444444444', true);
INSERT INTO b2_evidence SELECT 'admin_missing_authority', public.private_channel_can_publish('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'text', 'private')::text;
SELECT set_config('request.jwt.claim.sub', '', true);
RESET ROLE;
UPDATE public.spaces SET private_config = jsonb_set(private_config, '{publishAuthority}', 'null'::jsonb) WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
INSERT INTO b2_evidence SELECT 'scope_null', public.private_channel_publish_scope((SELECT private_config FROM public.spaces WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'));
UPDATE public.spaces SET private_config = jsonb_set(private_config, '{publishAuthority}', '""'::jsonb) WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
INSERT INTO b2_evidence SELECT 'scope_empty', public.private_channel_publish_scope((SELECT private_config FROM public.spaces WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'));
UPDATE public.spaces SET private_config = jsonb_set(private_config, '{publishAuthority}', '"custom"'::jsonb) WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
INSERT INTO b2_evidence SELECT 'scope_unknown', public.private_channel_publish_scope((SELECT private_config FROM public.spaces WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'));
SET LOCAL role authenticated;
SELECT set_config('request.jwt.claim.sub', '44444444-4444-4444-8444-444444444444', true);
INSERT INTO b2_evidence SELECT 'admin_unknown_authority', public.private_channel_can_publish('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'text', 'private')::text;
SELECT set_config('request.jwt.claim.sub', '', true);
RESET ROLE;

-- A direct public insert cannot be attached to a private channel, including
-- when the insert and the link are one statement. The public row remains,
-- because this is not the private publishing path.
INSERT INTO public.posts (id, author_id, kind, text, visibility)
VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01', '22222222-2222-4222-8222-222222222222', 'text', 'public-direct', 'public');
SET LOCAL role authenticated;
SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
DO $$
BEGIN
  WITH inserted AS (
    INSERT INTO public.posts (author_id, kind, text, visibility)
    VALUES ('22222222-2222-4222-8222-222222222222', 'text', 'public-then-link', 'public')
    RETURNING id
  )
  INSERT INTO public.space_posts (space_id, post_id)
  SELECT 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', id FROM inserted;
  INSERT INTO b2_evidence VALUES ('public_then_link', 'UNEXPECTED SUCCESS');
EXCEPTION WHEN OTHERS THEN
  INSERT INTO b2_evidence VALUES ('public_then_link', SQLERRM);
END $$;
SELECT set_config('request.jwt.claim.sub', '', true);
RESET ROLE;
INSERT INTO b2_evidence SELECT 'public_direct_survives', count(*)::text FROM public.posts WHERE text = 'public-direct';
INSERT INTO b2_evidence SELECT 'public_then_link_survives', count(*)::text FROM public.posts WHERE text = 'public-then-link';
INSERT INTO b2_evidence SELECT 'private_links_of_public', count(*)::text
FROM public.space_posts sp
JOIN public.posts p ON p.id = sp.post_id
WHERE sp.space_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1' AND p.visibility <> 'private';

-- One post, two spaces. Unlinking the private channel must not delete the
-- other space's content. A single association still removes the post.
INSERT INTO public.spaces (id, creator_id, type, name, slug)
VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', '11111111-1111-4111-8111-111111111111', 'channel', 'Public Page', 'b2publicpage');
INSERT INTO public.posts (id, author_id, kind, text, visibility)
VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb02', '11111111-1111-4111-8111-111111111111', 'text', 'shared-row', 'private');
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
INSERT INTO public.space_posts (space_id, post_id) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb02'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb02');
SELECT set_config('request.jwt.claim.sub', '', true);
SET LOCAL role authenticated;
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
INSERT INTO b2_evidence SELECT 'multi_unlink', public.private_channel_unlink_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb02')::text;
SELECT set_config('request.jwt.claim.sub', '', true);
RESET ROLE;
INSERT INTO b2_evidence SELECT 'multi_post_remains', count(*)::text FROM public.posts WHERE id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb02';
INSERT INTO b2_evidence SELECT 'multi_other_link_remains', count(*)::text FROM public.space_posts WHERE post_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb02' AND space_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';
INSERT INTO b2_evidence SELECT 'multi_private_link_removed', count(*)::text FROM public.space_posts WHERE post_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb02' AND space_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';

INSERT INTO public.posts (id, author_id, kind, text, visibility)
VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb03', '11111111-1111-4111-8111-111111111111', 'text', 'single-row', 'private');
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
INSERT INTO public.space_posts (space_id, post_id)
VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb03');
SELECT set_config('request.jwt.claim.sub', '', true);
SET LOCAL role authenticated;
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
INSERT INTO b2_evidence SELECT 'single_unlink', public.private_channel_unlink_post('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb03')::text;
SELECT set_config('request.jwt.claim.sub', '', true);
RESET ROLE;
INSERT INTO b2_evidence SELECT 'single_post_removed', count(*)::text FROM public.posts WHERE id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb03';
INSERT INTO b2_evidence SELECT 'single_link_removed', count(*)::text FROM public.space_posts WHERE post_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb03';

SELECT step, detail FROM b2_evidence ORDER BY step;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM b2_evidence WHERE detail LIKE 'UNEXPECTED%') THEN
    RAISE EXCEPTION 'b2 evidence contains an unexpected success';
  END IF;
  IF EXISTS (SELECT 1 FROM b2_evidence WHERE step = 'post_after_owner_delete' AND detail <> '0') THEN
    RAISE EXCEPTION 'owner delete left a post row';
  END IF;
  IF EXISTS (SELECT 1 FROM b2_evidence WHERE step = 'public_rows_named_siri' AND detail <> '0') THEN
    RAISE EXCEPTION 'private text became public';
  END IF;
  IF EXISTS (
    SELECT 1 FROM b2_evidence
    WHERE step IN ('scope_missing', 'scope_null', 'scope_empty', 'scope_unknown')
      AND detail IS DISTINCT FROM 'owner_only'
  ) THEN
    RAISE EXCEPTION 'publishAuthority did not fail closed';
  END IF;
  IF EXISTS (SELECT 1 FROM b2_evidence WHERE step = 'multi_post_remains' AND detail <> '1')
     OR EXISTS (SELECT 1 FROM b2_evidence WHERE step = 'multi_other_link_remains' AND detail <> '1')
     OR EXISTS (SELECT 1 FROM b2_evidence WHERE step = 'single_post_removed' AND detail <> '0') THEN
    RAISE EXCEPTION 'association delete did not preserve the other space';
  END IF;
END $$;
ROLLBACK;
