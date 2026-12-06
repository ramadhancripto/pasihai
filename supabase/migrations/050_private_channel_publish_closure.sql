-- Private Channel Phase B2 completion. Local only.
-- 049 removed the channel link on delete and left the posts row.
-- That row could then be updated to public, because the visibility guard
-- applies only while the private link exists.
-- 049 also stored media_url on a text post when images were disabled.
-- This migration does not add a schedule worker or a media upload path.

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
as $$
declare
  actor uuid := auth.uid();
  gate jsonb;
  stored_kind text;
  new_id uuid;
begin
  if actor is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  stored_kind := case
    when p_kind = 'photo' then 'image'
    when p_kind in ('text', 'image', 'video', 'audio', 'poll', 'announcement', 'reel', 'product', 'event', 'liveActivity') then p_kind
    else null
  end;
  if stored_kind is null then
    return jsonb_build_object('ok', false, 'code', 'unsupported_kind');
  end if;
  if p_media_url is not null or p_media_path is not null
     or (p_media_meta is not null and p_media_meta <> '{}'::jsonb) then
    return jsonb_build_object('ok', false, 'code', 'media_unavailable', 'worker', false);
  end if;
  gate := public.private_channel_can_publish(p_space, stored_kind, 'private');
  if coalesce((gate->>'ok')::boolean, false) is not true then
    return gate;
  end if;
  if coalesce((gate->>'needsApproval')::boolean, false) then
    return jsonb_build_object('ok', false, 'code', 'approval_required', 'worker', false);
  end if;
  insert into public.posts (author_id, kind, text, media_url, media_path, media_meta, visibility)
  values (actor, stored_kind, p_text, null, null, '{}'::jsonb, 'private')
  returning id into new_id;
  insert into public.space_posts (space_id, post_id, pinned)
  values (p_space, new_id, false);
  return jsonb_build_object('ok', true, 'id', new_id, 'authorId', actor, 'visibility', 'private', 'worker', false);
exception
  when others then
    return jsonb_build_object('ok', false, 'code', 'publish_denied');
end;
$$;

create or replace function public.private_channel_guard_post()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  cfg jsonb;
  actor uuid := auth.uid();
  post_author uuid;
  post_kind text;
  post_vis text;
  post_media text;
  post_path text;
  gate jsonb;
begin
  select private_config into cfg from public.spaces where id = new.space_id;
  if not found or cfg is null then
    return new;
  end if;
  if actor is null then
    raise exception 'private channel unauthenticated' using errcode = '42501';
  end if;
  select p.author_id, p.kind, p.visibility, p.media_url, p.media_path
    into post_author, post_kind, post_vis, post_media, post_path
  from public.posts p
  where p.id = new.post_id;
  if post_author is null then
    raise exception 'private channel post missing' using errcode = '42501';
  end if;
  if post_author is distinct from actor then
    raise exception 'private channel author mismatch' using errcode = '42501';
  end if;
  if post_media is not null or post_path is not null then
    raise exception 'private channel media unavailable' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.space_posts sp
    where sp.post_id = new.post_id and sp.space_id is distinct from new.space_id
  ) then
    raise exception 'private channel cross association' using errcode = '42501';
  end if;
  gate := public.private_channel_can_publish(new.space_id, post_kind, post_vis);
  if coalesce((gate->>'ok')::boolean, false) is not true then
    raise exception 'private channel publish denied: %', coalesce(gate->>'code', 'denied') using errcode = '42501';
  end if;
  if coalesce((gate->>'needsApproval')::boolean, false) then
    raise exception 'private channel approval required' using errcode = '42501';
  end if;
  new.pinned := false;
  return new;
end;
$$;

create or replace function public.private_channel_guard_post_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  space_id uuid;
  gate jsonb;
begin
  select sp.space_id into space_id
  from public.space_posts sp
  join public.spaces s on s.id = sp.space_id
  where sp.post_id = old.id and s.private_config is not null
  limit 1;
  if space_id is null then
    return new;
  end if;
  if new.author_id is distinct from old.author_id then
    raise exception 'private channel author immutable' using errcode = '42501';
  end if;
  if new.visibility is distinct from 'private' then
    raise exception 'private channel visibility denied' using errcode = '42501';
  end if;
  if new.media_url is not null or new.media_path is not null then
    raise exception 'private channel media unavailable' using errcode = '42501';
  end if;
  if new.kind is distinct from old.kind then
    gate := public.private_channel_can_publish(space_id, new.kind, 'private');
    if coalesce((gate->>'ok')::boolean, false) is not true then
      raise exception 'private channel content type denied: %', coalesce(gate->>'code', 'denied') using errcode = '42501';
    end if;
  end if;
  gate := public.private_channel_can_manage_post(space_id, old.id, 'edit');
  if coalesce((gate->>'ok')::boolean, false) is not true then
    raise exception 'private channel edit denied: %', coalesce(gate->>'code', 'denied') using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function public.private_channel_guard_post_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  space_id uuid;
  gate jsonb;
begin
  select sp.space_id into space_id
  from public.space_posts sp
  join public.spaces s on s.id = sp.space_id
  where sp.post_id = old.id and s.private_config is not null
  limit 1;
  if space_id is null then
    return old;
  end if;
  gate := public.private_channel_can_manage_post(space_id, old.id, 'delete');
  if coalesce((gate->>'ok')::boolean, false) is not true then
    raise exception 'private channel delete denied: %', coalesce(gate->>'code', 'denied') using errcode = '42501';
  end if;
  perform set_config('pasihai.private_post_delete', old.id::text, true);
  return old;
end;
$$;

create or replace function public.private_channel_guard_space_post_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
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
  raise exception 'private channel association immutable' using errcode = '42501';
end;
$$;

create or replace function public.private_channel_unlink_post(p_space uuid, p_post uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  gate jsonb;
  removed_id uuid;
begin
  gate := public.private_channel_can_manage_post(p_space, p_post, 'delete');
  if coalesce((gate->>'ok')::boolean, false) is not true then
    return gate;
  end if;
  delete from public.posts where id = p_post returning id into removed_id;
  if removed_id is null then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  return jsonb_build_object('ok', true, 'removed', true);
exception
  when others then
    return jsonb_build_object('ok', false, 'code', 'delete_denied');
end;
$$;

drop trigger if exists posts_private_channel_delete_guard on public.posts;
create trigger posts_private_channel_delete_guard
  before delete on public.posts
  for each row execute function public.private_channel_guard_post_delete();

drop trigger if exists space_posts_private_delete_guard on public.space_posts;
create trigger space_posts_private_delete_guard
  before delete on public.space_posts
  for each row execute function public.private_channel_guard_space_post_delete();

revoke all on function public.private_channel_guard_post_delete() from public, anon, authenticated;
revoke all on function public.private_channel_guard_space_post_delete() from public, anon, authenticated;
revoke all on function public.private_channel_unlink_post(uuid, uuid) from public, anon;
grant execute on function public.private_channel_unlink_post(uuid, uuid) to authenticated;
