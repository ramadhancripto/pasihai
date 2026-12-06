-- Private Channel Module 01 — final Phase B2 closure.
--
-- 050 left three gaps the review did not accept:
--   1. A missing publishAuthority meant owner_admins in JavaScript and
--      owner_only in SQL. Missing, null, empty, and unknown now fail closed
--      to owner_only in both.
--   2. The supported client inserted public.posts, then linked space_posts in
--      a later PostgREST call. A failed link could not roll the post back.
--      private_channel_create_post now inserts the private row and its single
--      space link in one transaction. A direct public.posts insert cannot be
--      linked to a private channel afterwards.
--   3. space_posts allows one post in more than one space. Unlink used to
--      delete the posts row, which would remove another space's content.
--      It now removes only this channel's link. The post row is removed only
--      when no other space still references it. deletePolicy is unchanged.
--
-- Direct database writes by the table owner remain possible. Authenticated
-- and anonymous clients are limited to the functions below.

begin;

-- ---------------------------------------------------------------------------
-- 1. One fail-closed publishAuthority: owner_only.
-- ---------------------------------------------------------------------------

create or replace function public.private_channel_scope(p_cfg jsonb, p_key text, p_fallback text default 'owner_only')
returns text
language sql
stable
as $fn$
  select case
    when coalesce(p_cfg->>p_key, '') in ('owner_only', 'owner_admins', 'admins', 'all_members')
      then p_cfg->>p_key
    else 'owner_only'
  end;
$fn$;

create or replace function public.private_channel_publish_scope(p_cfg jsonb)
returns text
language sql
stable
as $fn$
  select case
    when coalesce(p_cfg->>'publishAuthority', '') in ('owner_only', 'owner_admins', 'admins', 'all_members')
      then p_cfg->>'publishAuthority'
    else 'owner_only'
  end;
$fn$;

-- ---------------------------------------------------------------------------
-- 2. Private publishing is one transaction: private row + one space link.
-- ---------------------------------------------------------------------------

create or replace function public.private_channel_create_post(
  p_space uuid,
  p_kind text,
  p_text text default null,
  p_media_url text default null,
  p_media_path text default null,
  p_media_meta jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  actor uuid;
  decision jsonb;
  new_id uuid;
  stored_kind text;
begin
  begin
    actor := public.current_profile_id();
  exception when undefined_function then
    actor := nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  end;
  if actor is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;

  if p_media_url is not null or p_media_path is not null
     or coalesce(p_media_meta, '{}'::jsonb) <> '{}'::jsonb then
    return jsonb_build_object('ok', false, 'code', 'media_unavailable');
  end if;

  decision := public.private_channel_can_publish(p_space, p_kind, 'private');
  if coalesce((decision->>'ok')::boolean, false) is not true then
    return decision;
  end if;
  -- No pending-post table exists. Fail before either insert rather than
  -- leave a private row that the approval trigger would reject afterwards.
  if coalesce((decision->>'needsApproval')::boolean, false) then
    return jsonb_build_object('ok', false, 'code', 'approval_required');
  end if;

  if p_kind in ('video', 'audio', 'file', 'document', 'link') then
    return jsonb_build_object('ok', false, 'code', 'unsupported_kind');
  end if;

  stored_kind := case
    when p_kind = 'photo' then 'image'
    when p_kind = 'article' then 'text'
    else p_kind
  end;

  if stored_kind not in ('text', 'image', 'poll', 'event') then
    return jsonb_build_object('ok', false, 'code', 'unsupported_kind');
  end if;

  insert into public.posts (author_id, kind, text, media_url, media_path, media_meta, visibility)
  values (actor, stored_kind, p_text, null, null, '{}'::jsonb, 'private')
  returning id into new_id;

  insert into public.space_posts (space_id, post_id, pinned)
  values (p_space, new_id, false);

  return jsonb_build_object('ok', true, 'postId', new_id, 'visibility', 'private');
end;
$fn$;

revoke all on function public.private_channel_create_post(uuid, text, text, text, text, jsonb) from public;
grant execute on function public.private_channel_create_post(uuid, text, text, text, text, jsonb) to authenticated;

-- A public or followers row must not be attached to a private channel, even
-- when the insert and the link are attempted in one statement.
create or replace function public.space_posts_private_link_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  is_private boolean;
  post_visibility text;
  actor uuid;
begin
  begin
    actor := public.current_profile_id();
  exception when undefined_function then
    actor := nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  end;
  select (type = 'private_channel' or private_config is not null)
    into is_private
  from public.spaces
  where id = new.space_id;

  if coalesce(is_private, false) then
    if actor is null and current_user not in ('postgres', 'supabase_admin') then
      raise exception 'unauthenticated' using errcode = '42501';
    end if;
    select visibility into post_visibility
    from public.posts
    where id = new.post_id;
    if post_visibility is distinct from 'private' then
      raise exception 'visibility_denied' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$fn$;

drop trigger if exists space_posts_private_link_guard on public.space_posts;
create trigger space_posts_private_link_guard
  before insert on public.space_posts
  for each row execute function public.space_posts_private_link_guard();

-- ---------------------------------------------------------------------------
-- 3. Unlink removes this association only.
-- ---------------------------------------------------------------------------

create or replace function public.posts_private_channel_delete_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  actor uuid;
  linked uuid;
  decision jsonb;
begin
  begin
    actor := public.current_profile_id();
  exception when undefined_function then
    actor := nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  end;
  if actor is null and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'unauthenticated' using errcode = '42501';
  end if;

  for linked in
    select space_id from public.space_posts where post_id = old.id
  loop
    decision := public.private_channel_can_manage_post(linked, old.id, 'delete');
    if decision->>'code' = 'unauthenticated' then
      raise exception 'unauthenticated' using errcode = '42501';
    end if;
    if coalesce((decision->>'ok')::boolean, false) is not true
       and decision->>'code' is distinct from 'not_private' then
      raise exception 'delete_denied' using errcode = '42501';
    end if;
  end loop;
  return old;
end;
$fn$;

create or replace function public.private_channel_unlink_post(p_space uuid, p_post uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  decision jsonb;
  removed_link boolean := false;
  removed_post boolean := false;
begin
  decision := public.private_channel_can_manage_post(p_space, p_post, 'delete');
  if coalesce((decision->>'ok')::boolean, false) is not true then
    return decision;
  end if;

  perform set_config('pasihai.private_link_delete', p_space::text || ':' || p_post::text, true);
  delete from public.space_posts
  where space_id = p_space and post_id = p_post
  returning true into removed_link;
  perform set_config('pasihai.private_link_delete', '', true);

  if not coalesce(removed_link, false) then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  -- Another space may still reference this row. Remove the row only when
  -- this was its last association.
  if not exists (select 1 from public.space_posts where post_id = p_post) then
    delete from public.posts where id = p_post;
    removed_post := true;
  end if;

  return jsonb_build_object(
    'ok', true,
    'unlinked', true,
    'postRemoved', removed_post
  );
end;
$fn$;

revoke all on function public.private_channel_unlink_post(uuid, uuid) from public;
grant execute on function public.private_channel_unlink_post(uuid, uuid) to authenticated;

-- 050 allowed a space_posts delete only while the posts row was being
-- deleted. That forced every unlink to remove the shared post. An authorized
-- unlink may now remove this link by itself. Every other delete is still
-- rejected.
create or replace function public.private_channel_guard_space_post_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  decision jsonb;
begin
  if not exists (
    select 1 from public.spaces s
    where s.id = old.space_id and s.private_config is not null
  ) then
    return old;
  end if;
  if current_setting('pasihai.private_post_delete', true) = old.post_id::text then
    return old;
  end if;
  if current_setting('pasihai.private_link_delete', true) = old.space_id::text || ':' || old.post_id::text then
    return old;
  end if;
  decision := public.private_channel_can_manage_post(old.space_id, old.post_id, 'delete');
  if coalesce((decision->>'ok')::boolean, false) then
    return old;
  end if;
  raise exception 'private channel association immutable' using errcode = '42501';
end;
$fn$;

commit;
