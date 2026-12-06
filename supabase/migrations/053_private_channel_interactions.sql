-- Private Channel interactions on the existing comments, reactions, shares,
-- reports, notifications, and blocks paths. No second engine.
--
-- A post that is not linked to a private channel is unchanged. Public
-- comments, reactions, shares, and reports keep their current policies.
-- can_see_post is not opened. A share or forward does not change visibility
-- and does not copy private text into a new public post.

begin;

create table if not exists public.space_blocks (
  space_id uuid not null references public.spaces(id) on delete cascade,
  blocker_id uuid not null references public.profiles(user_id) on delete cascade,
  blocked_id uuid not null references public.profiles(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (space_id, blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

alter table public.space_blocks enable row level security;
alter table public.space_blocks force row level security;
revoke all on public.space_blocks from public, anon, authenticated;

create or replace function public.private_channel_space_for_post(p_post uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $fn$
  select sp.space_id
  from public.space_posts sp
  join public.spaces s on s.id = sp.space_id
  where sp.post_id = p_post
    and s.private_config is not null
    and s.deleted_at is null
  limit 1;
$fn$;

create or replace function public.private_channel_role_allows_interact(p_role text, p_scope text)
returns boolean
language sql
immutable
as $fn$
  select case
    when p_scope = 'disabled' then false
    when p_scope not in ('all', 'mods', 'owner_admins', 'owner_admins_mods', 'all_members') then false
    when p_role = 'owner' then true
    when p_scope in ('all', 'all_members') then p_role in ('admin', 'moderator', 'member')
    when p_scope = 'owner_admins' then p_role = 'admin'
    when p_scope in ('mods', 'owner_admins_mods') then p_role in ('admin', 'moderator')
    else false
  end;
$fn$;

create or replace function public.private_channel_can_interact(p_space uuid, p_action text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  actor uuid := auth.uid();
  cfg jsonb;
  role text;
  scope text;
begin
  if actor is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  select private_config into cfg from public.spaces where id = p_space and deleted_at is null;
  if not found or cfg is null then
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
  if exists (
    select 1 from public.space_blocks b
    where b.space_id = p_space and b.blocked_id = actor
  ) and p_action is distinct from 'report' then
    return jsonb_build_object('ok', false, 'code', 'blocked');
  end if;

  if p_action = 'report' then
    if cfg->>'memberReporting' = 'false' then
      return jsonb_build_object('ok', false, 'code', 'reporting_off');
    end if;
    return jsonb_build_object('ok', true);
  end if;
  if p_action = 'block' then
    if cfg->>'memberBlocking' = 'false' then
      return jsonb_build_object('ok', false, 'code', 'blocking_off');
    end if;
    return jsonb_build_object('ok', true);
  end if;

  scope := case p_action
    when 'comment' then case when cfg->>'commentsEnabled' = 'false' then 'disabled' else coalesce(cfg->>'commentPerms', 'all') end
    when 'reaction' then coalesce(cfg->>'reactionPerms', 'all')
    when 'share' then coalesce(cfg->>'sharePerms', 'all')
    when 'mention' then coalesce(cfg->>'mentionPerms', 'all')
    else null
  end;
  if scope is null then
    return jsonb_build_object('ok', false, 'code', 'unknown_action');
  end if;
  if not public.private_channel_role_allows_interact(role, scope) then
    return jsonb_build_object('ok', false, 'code', p_action || '_denied');
  end if;
  return jsonb_build_object('ok', true);
end;
$fn$;

create or replace function public.private_channel_can_interact_post(p_post uuid, p_action text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  space_id uuid := public.private_channel_space_for_post(p_post);
begin
  if space_id is null then
    return jsonb_build_object('ok', true, 'code', 'not_private');
  end if;
  return public.private_channel_can_interact(space_id, p_action);
end;
$fn$;

create or replace function public.private_channel_guard_interaction()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  post uuid;
  action text;
  decision jsonb;
  author uuid;
  actor uuid := auth.uid();
begin
  if tg_table_name = 'comments' then
    post := new.post_id;
    action := 'comment';
  elsif tg_table_name = 'reactions' then
    post := new.post_id;
    action := 'reaction';
  elsif tg_table_name = 'shares' then
    post := new.post_id;
    action := 'share';
  elsif tg_table_name = 'reports' then
    if new.target_type is distinct from 'post' then
      return new;
    end if;
    post := new.target_id;
    action := 'report';
  else
    return new;
  end if;

  if public.private_channel_space_for_post(post) is null then
    return new;
  end if;

  decision := public.private_channel_can_interact_post(post, action);
  if coalesce((decision->>'ok')::boolean, false) is not true then
    raise exception '%', coalesce(decision->>'code', 'denied') using errcode = '42501';
  end if;

  if tg_table_name = 'comments' then
    if coalesce(new.text, '') ~ '@[[:alnum:]_]' then
      decision := public.private_channel_can_interact_post(post, 'mention');
      if coalesce((decision->>'ok')::boolean, false) is not true then
        raise exception 'mention_denied' using errcode = '42501';
      end if;
    end if;
    if new.parent_id is not null and not exists (
      select 1 from public.comments parent
      where parent.id = new.parent_id and parent.post_id = new.post_id and parent.deleted_at is null
    ) then
      raise exception 'reply_denied' using errcode = '42501';
    end if;
  end if;

  select p.author_id into author from public.posts p where p.id = post;
  if author is not null and actor is not null and (
    public.is_blocked_by(actor, author) or public.is_blocked_by(author, actor)
  ) and action is distinct from 'report' then
    raise exception 'blocked' using errcode = '42501';
  end if;

  if tg_table_name = 'shares' then
    new.message := null;
  elsif tg_table_name = 'reports' then
    new.details := null;
  end if;
  return new;
end;
$fn$;

drop trigger if exists comments_private_interact on public.comments;
create trigger comments_private_interact
  before insert on public.comments
  for each row execute function public.private_channel_guard_interaction();

drop trigger if exists reactions_private_interact on public.reactions;
create trigger reactions_private_interact
  before insert on public.reactions
  for each row execute function public.private_channel_guard_interaction();

drop trigger if exists shares_private_interact on public.shares;
create trigger shares_private_interact
  before insert on public.shares
  for each row execute function public.private_channel_guard_interaction();

drop trigger if exists reports_private_interact on public.reports;
create trigger reports_private_interact
  before insert on public.reports
  for each row execute function public.private_channel_guard_interaction();

create or replace function public.private_channel_guard_repost()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  source_id uuid;
begin
  begin
    source_id := nullif(new.media_meta->>'repost_of', '')::uuid;
  exception when others then
    source_id := null;
  end;
  if source_id is not null and public.private_channel_space_for_post(source_id) is not null then
    raise exception 'share_denied' using errcode = '42501';
  end if;
  return new;
end;
$fn$;

drop trigger if exists posts_private_repost_guard on public.posts;
create trigger posts_private_repost_guard
  before insert or update of media_meta, visibility on public.posts
  for each row execute function public.private_channel_guard_repost();

create or replace function public.private_channel_guard_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  space_id uuid;
  secret text;
begin
  space_id := public.private_channel_space_for_post(new.post_id);
  if space_id is null and new.body is not null then
    select p.text, public.private_channel_space_for_post(p.id)
      into secret, space_id
    from public.posts p
    where p.visibility = 'private'
      and p.deleted_at is null
      and p.text is not null
      and (new.body = p.text or new.title = p.text)
    limit 1;
  end if;
  if space_id is null then
    return new;
  end if;
  if new.user_id is null or not public.private_channel_member_active(space_id, new.user_id) then
    raise exception 'unavailable' using errcode = '42501';
  end if;
  new.title := 'Taarifa ya channel binafsi';
  new.body := 'Una taarifa. Maudhui hayajaonyeshwa hapa.';
  return new;
end;
$fn$;

drop trigger if exists notifications_private_redact on public.notifications;
create trigger notifications_private_redact
  before insert on public.notifications
  for each row execute function public.private_channel_guard_notification();

create or replace function public.private_channel_list_comments(p_post uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  space_id uuid := public.private_channel_space_for_post(p_post);
  actor uuid := auth.uid();
begin
  if space_id is null then
    return jsonb_build_object('ok', false, 'code', 'not_private');
  end if;
  if actor is null or not public.private_channel_member_active(space_id, actor) then
    return jsonb_build_object('ok', false, 'code', 'unavailable', 'comments', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'ok', true,
    'comments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id,
        'post_id', c.post_id,
        'parent_id', c.parent_id,
        'author_id', c.author_id,
        'text', c.text,
        'created_at', c.created_at
      ) order by c.created_at)
      from public.comments c
      where c.post_id = p_post and c.deleted_at is null
    ), '[]'::jsonb)
  );
end;
$fn$;

create or replace function public.private_channel_block_member(p_space uuid, p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  actor uuid := auth.uid();
  decision jsonb;
begin
  decision := public.private_channel_can_interact(p_space, 'block');
  if coalesce((decision->>'ok')::boolean, false) is not true then
    return decision;
  end if;
  if p_user is null or p_user = actor then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  insert into public.space_blocks (space_id, blocker_id, blocked_id)
  values (p_space, actor, p_user)
  on conflict do nothing;
  return jsonb_build_object('ok', true, 'blocked', true);
end;
$fn$;

create or replace function public.private_channel_comment_visible(p_post uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $fn$
  select public.private_channel_member_active(public.private_channel_space_for_post(p_post), auth.uid());
$fn$;

create or replace function public.private_channel_reaction_visible(p_post uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $fn$
  select public.private_channel_space_for_post(p_post) is null
    or auth.uid() = (select p.author_id from public.posts p where p.id = p_post)
    or public.private_channel_comment_visible(p_post);
$fn$;

drop policy if exists comments_select_private_member on public.comments;
create policy comments_select_private_member on public.comments
  for select
  using (
    deleted_at is null
    and public.private_channel_comment_visible(post_id)
  );

drop policy if exists reactions_private_hidden on public.reactions;
create policy reactions_private_hidden on public.reactions
  as restrictive
  for select
  using (public.private_channel_reaction_visible(post_id));

revoke all on function public.private_channel_space_for_post(uuid) from public, anon;
revoke all on function public.private_channel_can_interact(uuid, text) from public, anon;
revoke all on function public.private_channel_can_interact_post(uuid, text) from public, anon;
revoke all on function public.private_channel_list_comments(uuid) from public, anon;
revoke all on function public.private_channel_block_member(uuid, uuid) from public, anon;
grant execute on function public.private_channel_can_interact(uuid, text) to authenticated;
grant execute on function public.private_channel_can_interact_post(uuid, text) to authenticated;
grant execute on function public.private_channel_list_comments(uuid) to authenticated;
grant execute on function public.private_channel_block_member(uuid, uuid) to authenticated;
grant execute on function public.private_channel_comment_visible(uuid) to authenticated;
grant execute on function public.private_channel_reaction_visible(uuid) to authenticated;

-- A comment, reaction, or share updates only the counter. That is not an edit
-- of the private post, so editPolicy must not block it.
create or replace function public.private_channel_guard_post_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  space_id uuid;
  gate jsonb;
  content_same boolean;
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
  content_same := new.text is not distinct from old.text
    and new.kind is not distinct from old.kind
    and new.media_meta is not distinct from old.media_meta;
  if content_same then
    return new;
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
$fn$;

commit;
