-- Private Channel publishing enforcement. Local only until hosted apply is authorized.
-- Pins live on space_posts. There is no second post table and no schedule worker.

alter table public.space_posts
  add column if not exists pinned boolean not null default false;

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
  st text;
  role text;
  actor uuid := auth.uid();
  kind text := case
    when p_kind in ('photo', 'image') then 'images'
    when p_kind in ('reel', 'video') then 'videos'
    when p_kind in ('file', 'document') then 'documents'
    when p_kind = 'poll' then 'polls'
    when p_kind = 'link' then 'links'
    when p_kind = 'audio' then 'audio'
    else 'text'
  end;
begin
  if actor is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if p_visibility is not null and p_visibility <> 'private' then
    return jsonb_build_object('ok', false, 'code', 'visibility_denied');
  end if;
  select private_config into cfg from public.spaces where id = p_space;
  if cfg is null then
    return jsonb_build_object('ok', false, 'code', 'not_private');
  end if;
  if not public.private_channel_member_active(p_space, actor) then
    return jsonb_build_object('ok', false, 'code', 'not_member');
  end if;
  select m.status, m.role into st, role
  from public.space_members m
  where m.space_id = p_space and m.user_id = actor;
  if st is distinct from 'active' then
    return jsonb_build_object('ok', false, 'code', 'not_active');
  end if;
  if coalesce((cfg #>> array['contentTypes', kind])::boolean, false) is not true then
    return jsonb_build_object('ok', false, 'code', 'type_disabled', 'kind', kind);
  end if;
  if role = 'owner' or role = coalesce(cfg->>'publishAuthority', 'owner')
     or (coalesce(cfg->>'publishAuthority', 'owner') = 'admin' and role in ('owner', 'admin'))
     or (coalesce(cfg->>'publishAuthority', 'owner') = 'moderator' and role in ('owner', 'admin', 'moderator'))
     or coalesce(cfg->>'publishAuthority', 'owner') = 'member' then
    if coalesce((cfg->>'requireApproval')::boolean, false) and role = 'member' then
      return jsonb_build_object('ok', true, 'needsApproval', true);
    end if;
    return jsonb_build_object('ok', true, 'needsApproval', false);
  end if;
  return jsonb_build_object('ok', false, 'code', 'publish_denied');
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
  scope text;
begin
  if actor is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if p_action not in ('edit', 'delete', 'pin', 'unpin') then
    return jsonb_build_object('ok', false, 'code', 'unsupported');
  end if;
  select private_config into cfg from public.spaces where id = p_space;
  if cfg is null then
    return jsonb_build_object('ok', false, 'code', 'not_private');
  end if;
  if not public.private_channel_member_active(p_space, actor) then
    return jsonb_build_object('ok', false, 'code', 'not_member');
  end if;
  select m.role into role from public.space_members m
  where m.space_id = p_space and m.user_id = actor and m.status = 'active';
  select p.author_id into author from public.posts p where p.id = p_post;
  if p_action in ('pin', 'unpin') then
    scope := coalesce(cfg->>'pinPolicy', 'owner');
  elsif author = actor and coalesce((cfg->>'allowAuthorEdit')::boolean, true) and p_action = 'edit' then
    return jsonb_build_object('ok', true, 'author', true);
  elsif author = actor and coalesce((cfg->>'allowAuthorDelete')::boolean, false) and p_action = 'delete' then
    return jsonb_build_object('ok', true, 'author', true);
  else
    scope := case p_action
      when 'edit' then coalesce(cfg->>'editPolicy', 'owner')
      else coalesce(cfg->>'deletePolicy', 'owner')
    end;
  end if;
  if role = 'owner' or role = scope
     or (scope = 'admin' and role in ('owner', 'admin'))
     or (scope = 'moderator' and role in ('owner', 'admin', 'moderator'))
     or scope = 'member' then
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('ok', false, 'code', p_action || '_denied');
end;
$$;

revoke all on function public.private_channel_can_publish(uuid, text, text) from public, anon;
revoke all on function public.private_channel_can_manage_post(uuid, uuid, text) from public, anon;
grant execute on function public.private_channel_can_publish(uuid, text, text) to authenticated;
grant execute on function public.private_channel_can_manage_post(uuid, uuid, text) to authenticated;

create or replace function public.private_channel_guard_post()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  cfg jsonb;
  role text;
  actor uuid := auth.uid();
  post_kind text;
  post_vis text;
  kind text;
begin
  select private_config into cfg from public.spaces where id = new.space_id;
  if cfg is null then
    return new;
  end if;
  if actor is null or not public.private_channel_member_active(new.space_id, actor) then
    raise exception 'private channel membership required' using errcode = '42501';
  end if;
  select p.kind, p.visibility, p.author_id into post_kind, post_vis, role
  from public.posts p where p.id = new.post_id;
  if role is distinct from actor then
    raise exception 'private channel author mismatch' using errcode = '42501';
  end if;
  if post_vis is distinct from 'private' then
    raise exception 'private channel visibility denied' using errcode = '42501';
  end if;
  kind := case
    when post_kind in ('photo', 'image') then 'images'
    when post_kind in ('reel', 'video') then 'videos'
    when post_kind in ('file', 'document') then 'documents'
    when post_kind = 'poll' then 'polls'
    when post_kind = 'link' then 'links'
    when post_kind = 'audio' then 'audio'
    else 'text'
  end;
  if coalesce((cfg #>> array['contentTypes', kind])::boolean, false) is not true then
    raise exception 'private channel content type denied' using errcode = '42501';
  end if;
  select m.role into role from public.space_members m
  where m.space_id = new.space_id and m.user_id = actor and m.status = 'active';
  if not (
    role = 'owner'
    or role = coalesce(cfg->>'publishAuthority', 'owner')
    or (coalesce(cfg->>'publishAuthority', 'owner') = 'admin' and role in ('owner', 'admin'))
    or (coalesce(cfg->>'publishAuthority', 'owner') = 'moderator' and role in ('owner', 'admin', 'moderator'))
    or coalesce(cfg->>'publishAuthority', 'owner') = 'member'
  ) then
    raise exception 'private channel publish denied' using errcode = '42501';
  end if;
  new.pinned := false;
  return new;
end;
$$;

drop policy if exists space_posts_update_pin on public.space_posts;
create policy space_posts_update_pin on public.space_posts
  for update to authenticated
  using (
    (select public.private_channel_can_manage_post(space_id, post_id, case when pinned then 'unpin' else 'pin' end))->>'ok' = 'true'
  )
  with check (
    (select public.private_channel_can_manage_post(space_id, post_id, case when pinned then 'pin' else 'unpin' end))->>'ok' = 'true'
  );

drop policy if exists space_posts_delete_private on public.space_posts;
create policy space_posts_delete_private on public.space_posts
  as restrictive
  for delete to authenticated
  using (
    not exists (select 1 from public.spaces s where s.id = space_posts.space_id and s.private_config is not null)
    or (select public.private_channel_can_manage_post(space_id, post_id, 'delete'))->>'ok' = 'true'
  );

drop policy if exists posts_private_visibility on public.posts;
create policy posts_private_visibility on public.posts
  for update to authenticated
  using (
    author_id = (select auth.uid())
    and not exists (
      select 1 from public.space_posts sp
      join public.spaces s on s.id = sp.space_id
      where sp.post_id = posts.id and s.private_config is not null
    )
  )
  with check (
    author_id = (select auth.uid())
    and (
      not exists (
        select 1 from public.space_posts sp
        join public.spaces s on s.id = sp.space_id
        where sp.post_id = posts.id and s.private_config is not null
      )
      or visibility = 'private'
    )
  );
