-- Private Channel Phase B2. Local remediation of migration 048.
-- Saved field is publishAuthority. There is no second policy engine and no schedule worker.
-- Unknown scopes fail closed to the most restrictive valid value.

create or replace function public.private_channel_role_allows(p_role text, p_scope text)
returns boolean
language sql
immutable
as $$
  select case
    when p_scope = 'disabled' then false
    when p_role = 'owner' then true
    when p_scope in ('owner_only', 'owner') then false
    when p_scope = 'owner_admins' then p_role = 'admin'
    when p_scope in ('owner_admins_mods', 'mods') then p_role in ('admin', 'moderator')
    when p_scope in ('all_members', 'all') then p_role in ('owner', 'admin', 'moderator', 'member')
    else false
  end;
$$;

create or replace function public.private_channel_content_key(p_kind text)
returns text
language sql
immutable
as $$
  select case
    when p_kind in ('photo', 'image') then 'images'
    when p_kind in ('reel', 'video') then 'videos'
    when p_kind in ('file', 'document') then 'documents'
    when p_kind = 'poll' then 'polls'
    when p_kind = 'link' then 'links'
    when p_kind = 'audio' then 'audio'
    else 'text'
  end;
$$;

create or replace function public.private_channel_scope(p_value text, p_allowed text[], p_restrictive text)
returns text
language sql
immutable
as $$
  select case when p_value = any(p_allowed) then p_value else p_restrictive end;
$$;

create or replace function public.private_channel_can_publish(
  p_space uuid,
  p_kind text default 'text',
  p_visibility text default 'private'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  cfg jsonb;
  role text;
  actor uuid := auth.uid();
  kind text := public.private_channel_content_key(p_kind);
  scope text;
  type_on boolean;
begin
  if actor is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if p_visibility is not null and p_visibility <> 'private' then
    return jsonb_build_object('ok', false, 'code', 'visibility_denied');
  end if;
  select private_config into cfg from public.spaces where id = p_space;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if cfg is null then
    return jsonb_build_object('ok', false, 'code', 'not_private');
  end if;
  if not public.private_channel_member_active(p_space, actor) then
    return jsonb_build_object('ok', false, 'code', 'not_member');
  end if;
  select m.role into role
  from public.space_members m
  where m.space_id = p_space and m.user_id = actor and m.status = 'active'
    and (m.expires_at is null or m.expires_at > now());
  if role is null then
    return jsonb_build_object('ok', false, 'code', 'not_member');
  end if;
  if cfg ? 'contentTypes' then
    type_on := coalesce((cfg #>> array['contentTypes', kind])::boolean, false);
  else
    type_on := kind <> 'polls';
  end if;
  if type_on is not true then
    return jsonb_build_object('ok', false, 'code', 'type_disabled', 'kind', kind);
  end if;
  scope := public.private_channel_scope(
    cfg->>'publishAuthority',
    array['owner_only', 'owner_admins', 'owner_admins_mods', 'all_members'],
    'owner_only'
  );
  if not public.private_channel_role_allows(role, scope) then
    return jsonb_build_object('ok', false, 'code', 'publish_denied');
  end if;
  return jsonb_build_object(
    'ok', true,
    'needsApproval', (cfg->>'approvalPolicy' = 'all' or (cfg->>'approvalPolicy' = 'members' and role = 'member')),
    'worker', false
  );
end;
$$;

create or replace function public.private_channel_can_manage_post(
  p_space uuid,
  p_post uuid,
  p_action text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  cfg jsonb;
  role text;
  author uuid;
  actor uuid := auth.uid();
  edit_policy text;
  delete_policy text;
  pin_policy text;
  linked boolean;
begin
  if actor is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if p_action not in ('edit', 'delete', 'pin', 'unpin') then
    return jsonb_build_object('ok', false, 'code', 'unsupported');
  end if;
  select private_config into cfg from public.spaces where id = p_space;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if cfg is null then
    return jsonb_build_object('ok', false, 'code', 'not_private');
  end if;
  if not public.private_channel_member_active(p_space, actor) then
    return jsonb_build_object('ok', false, 'code', 'not_member');
  end if;
  select m.role into role
  from public.space_members m
  where m.space_id = p_space and m.user_id = actor and m.status = 'active'
    and (m.expires_at is null or m.expires_at > now());
  if role is null then
    return jsonb_build_object('ok', false, 'code', 'not_member');
  end if;
  select p.author_id into author from public.posts p where p.id = p_post;
  if author is null then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  select exists (
    select 1 from public.space_posts sp
    where sp.space_id = p_space and sp.post_id = p_post
  ) into linked;
  if not linked then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if p_action in ('pin', 'unpin') then
    if not linked then
      return jsonb_build_object('ok', false, 'code', 'not_found');
    end if;
    pin_policy := public.private_channel_scope(cfg->>'pinPolicy', array['owner_only', 'owner_admins'], 'owner_only');
    if public.private_channel_role_allows(role, pin_policy) then
      return jsonb_build_object('ok', true, 'action', p_action);
    end if;
    return jsonb_build_object('ok', false, 'code', 'pin_denied');
  end if;
  edit_policy := public.private_channel_scope(cfg->>'editPolicy', array['author', 'owner_admins', 'author_owner_admins'], 'author');
  delete_policy := public.private_channel_scope(cfg->>'deletePolicy', array['owner_only', 'owner_admins', 'author_owner_admins'], 'owner_only');
  if p_action = 'edit' then
    if edit_policy = 'author' then
      if author = actor then
        return jsonb_build_object('ok', true, 'author', true);
      end if;
      return jsonb_build_object('ok', false, 'code', 'edit_denied');
    elsif edit_policy = 'author_owner_admins' and (author = actor or public.private_channel_role_allows(role, 'owner_admins')) then
      return jsonb_build_object('ok', true);
    elsif edit_policy = 'owner_admins' and public.private_channel_role_allows(role, 'owner_admins') then
      return jsonb_build_object('ok', true);
    end if;
    return jsonb_build_object('ok', false, 'code', 'edit_denied');
  end if;
  if delete_policy = 'author_owner_admins' and author = actor then
    return jsonb_build_object('ok', true, 'author', true);
  end if;
  if public.private_channel_role_allows(role, case when delete_policy = 'owner_only' then 'owner_only' else 'owner_admins' end) then
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('ok', false, 'code', 'delete_denied');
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
  gate jsonb;
begin
  select private_config into cfg from public.spaces where id = new.space_id;
  if not found or cfg is null then
    return new;
  end if;
  if actor is null then
    raise exception 'private channel unauthenticated' using errcode = '42501';
  end if;
  select p.author_id, p.kind, p.visibility
    into post_author, post_kind, post_vis
  from public.posts p
  where p.id = new.post_id;
  if post_author is null then
    raise exception 'private channel post missing' using errcode = '42501';
  end if;
  if post_author is distinct from actor then
    raise exception 'private channel author mismatch' using errcode = '42501';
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

create or replace function public.private_channel_guard_space_post_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  gate jsonb;
begin
  if new.space_id is distinct from old.space_id or new.post_id is distinct from old.post_id then
    raise exception 'private channel association immutable' using errcode = '42501';
  end if;
  if new.pinned is not distinct from old.pinned then
    return new;
  end if;
  if not exists (select 1 from public.spaces s where s.id = new.space_id and s.private_config is not null) then
    return new;
  end if;
  gate := public.private_channel_can_manage_post(new.space_id, new.post_id, case when new.pinned then 'pin' else 'unpin' end);
  if coalesce((gate->>'ok')::boolean, false) is not true then
    raise exception 'private channel pin denied: %', coalesce(gate->>'code', 'denied') using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists space_posts_private_update_guard on public.space_posts;
create trigger space_posts_private_update_guard
  before update on public.space_posts
  for each row execute function public.private_channel_guard_space_post_update();

drop trigger if exists posts_private_channel_update_guard on public.posts;
create trigger posts_private_channel_update_guard
  before update on public.posts
  for each row execute function public.private_channel_guard_post_update();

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
  gate := public.private_channel_can_publish(p_space, stored_kind, 'private');
  if coalesce((gate->>'ok')::boolean, false) is not true then
    return gate;
  end if;
  if coalesce((gate->>'needsApproval')::boolean, false) then
    return jsonb_build_object('ok', false, 'code', 'approval_required', 'worker', false);
  end if;
  insert into public.posts (author_id, kind, text, media_url, media_path, media_meta, visibility)
  values (actor, stored_kind, p_text, p_media_url, p_media_path, coalesce(p_media_meta, '{}'::jsonb), 'private')
  returning id into new_id;
  insert into public.space_posts (space_id, post_id, pinned)
  values (p_space, new_id, false);
  return jsonb_build_object('ok', true, 'id', new_id, 'authorId', actor, 'visibility', 'private', 'worker', false);
exception
  when others then
    return jsonb_build_object('ok', false, 'code', 'publish_denied');
end;
$$;

create or replace function public.private_channel_edit_post(
  p_space uuid,
  p_post uuid,
  p_text text default null,
  p_kind text default null,
  p_clear_media boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  gate jsonb;
  author uuid;
  stored_kind text;
begin
  gate := public.private_channel_can_manage_post(p_space, p_post, 'edit');
  if coalesce((gate->>'ok')::boolean, false) is not true then
    return gate;
  end if;
  select author_id into author from public.posts where id = p_post;
  if p_kind is not null then
    stored_kind := case
      when p_kind = 'photo' then 'image'
      when p_kind in ('text', 'image', 'video', 'audio', 'poll', 'announcement', 'reel', 'product', 'event', 'liveActivity') then p_kind
      else null
    end;
    if stored_kind is null then
      return jsonb_build_object('ok', false, 'code', 'unsupported_kind');
    end if;
    gate := public.private_channel_can_publish(p_space, stored_kind, 'private');
    if coalesce((gate->>'ok')::boolean, false) is not true then
      return gate;
    end if;
  end if;
  update public.posts
  set text = coalesce(p_text, text),
      kind = coalesce(stored_kind, kind),
      visibility = 'private',
      media_url = case when p_clear_media then null else media_url end,
      media_path = case when p_clear_media then null else media_path end
  where id = p_post
    and author_id = author;
  return jsonb_build_object('ok', true, 'id', p_post, 'authorId', author, 'visibility', 'private');
exception
  when others then
    return jsonb_build_object('ok', false, 'code', 'edit_denied');
end;
$$;

create or replace function public.private_channel_can_schedule(p_space uuid, p_kind text default 'text')
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  cfg jsonb;
  gate jsonb;
begin
  select private_config into cfg from public.spaces where id = p_space;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found', 'worker', false, 'automatic', false);
  end if;
  if cfg is null then
    return jsonb_build_object('ok', false, 'code', 'not_private', 'worker', false, 'automatic', false);
  end if;
  if cfg->>'scheduledPublishing' = 'false' then
    return jsonb_build_object('ok', false, 'code', 'schedule_disabled', 'worker', false, 'automatic', false);
  end if;
  gate := public.private_channel_can_publish(p_space, p_kind, 'private');
  if coalesce((gate->>'ok')::boolean, false) is not true then
    return jsonb_build_object('ok', false, 'code', coalesce(gate->>'code', 'denied'), 'worker', false, 'automatic', false);
  end if;
  return jsonb_build_object('ok', false, 'code', 'schedule_unsupported', 'worker', false, 'automatic', false);
end;
$$;


create or replace function public.private_channel_set_pin(p_space uuid, p_post uuid, p_pinned boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  gate jsonb;
begin
  gate := public.private_channel_can_manage_post(p_space, p_post, case when p_pinned then 'pin' else 'unpin' end);
  if coalesce((gate->>'ok')::boolean, false) is not true then
    return gate;
  end if;
  update public.space_posts set pinned = p_pinned where space_id = p_space and post_id = p_post;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  return jsonb_build_object('ok', true, 'pinned', p_pinned);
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
begin
  gate := public.private_channel_can_manage_post(p_space, p_post, 'delete');
  if coalesce((gate->>'ok')::boolean, false) is not true then
    return gate;
  end if;
  delete from public.space_posts where space_id = p_space and post_id = p_post;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  return jsonb_build_object('ok', true, 'removed', true);
end;
$$;

revoke all on function public.private_channel_role_allows(text, text) from public, anon, authenticated;
revoke all on function public.private_channel_content_key(text) from public, anon, authenticated;
revoke all on function public.private_channel_scope(text, text[], text) from public, anon, authenticated;
revoke all on function public.private_channel_can_publish(uuid, text, text) from public, anon;
revoke all on function public.private_channel_can_manage_post(uuid, uuid, text) from public, anon;
revoke all on function public.private_channel_set_pin(uuid, uuid, boolean) from public, anon;
revoke all on function public.private_channel_unlink_post(uuid, uuid) from public, anon;
revoke all on function public.private_channel_can_schedule(uuid, text) from public, anon;
revoke all on function public.private_channel_create_post(uuid, text, text, text, text, jsonb) from public, anon;
revoke all on function public.private_channel_edit_post(uuid, uuid, text, text, boolean) from public, anon;
grant execute on function public.private_channel_can_publish(uuid, text, text) to authenticated;
grant execute on function public.private_channel_can_manage_post(uuid, uuid, text) to authenticated;
grant execute on function public.private_channel_set_pin(uuid, uuid, boolean) to authenticated;
grant execute on function public.private_channel_unlink_post(uuid, uuid) to authenticated;
grant execute on function public.private_channel_can_schedule(uuid, text) to authenticated;
grant execute on function public.private_channel_create_post(uuid, text, text, text, text, jsonb) to authenticated;
grant execute on function public.private_channel_edit_post(uuid, uuid, text, text, boolean) to authenticated;

drop policy if exists posts_private_visibility on public.posts;
drop policy if exists posts_private_channel_update on public.posts;
create policy posts_private_channel_update on public.posts
  as restrictive
  for update to authenticated
  using (
    not exists (
      select 1 from public.space_posts sp
      join public.spaces s on s.id = sp.space_id
      where sp.post_id = posts.id and s.private_config is not null
    )
    or (select public.private_channel_can_manage_post(sp.space_id, posts.id, 'edit')->>'ok'
        from public.space_posts sp
        join public.spaces s on s.id = sp.space_id
        where sp.post_id = posts.id and s.private_config is not null
        limit 1) = 'true'
  )
  with check (
    not exists (
      select 1 from public.space_posts sp
      join public.spaces s on s.id = sp.space_id
      where sp.post_id = posts.id and s.private_config is not null
    )
    or visibility = 'private'
  );

drop policy if exists space_posts_delete_by_policy on public.space_posts;
create policy space_posts_delete_by_policy on public.space_posts
  for delete to authenticated
  using ((select public.private_channel_can_manage_post(space_id, post_id, 'delete'))->>'ok' = 'true');
