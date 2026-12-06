-- Module 01 remediation. Additive. Does not open can_see_post.
-- Public channel and community rows are unchanged: a post with no private
-- channel link passes through the existing policies.

begin;

alter table public.comments
  add column if not exists mentioned_user_ids uuid[];

create or replace function public.private_channel_role_rank(p_role text)
returns integer
language sql
immutable
as $fn$
  select case p_role
    when 'owner' then 4
    when 'admin' then 3
    when 'moderator' then 2
    when 'member' then 1
    else 0
  end;
$fn$;

create or replace function public.private_channel_staff_can_block(p_role text, p_cfg jsonb)
returns boolean
language sql
immutable
as $fn$
  select case coalesce(p_cfg->>'moderationAuthority', 'owner_admins_mods')
    when 'owner_admins' then p_role in ('owner', 'admin')
    when 'owner_admins_mods' then p_role in ('owner', 'admin', 'moderator')
    else p_role = 'owner'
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
    if role = 'owner' then
      null;
    elsif role = 'admin' and exists (
      select 1
      from public.space_blocks b
      join public.space_members blocker on blocker.space_id = b.space_id and blocker.user_id = b.blocker_id
      where b.space_id = p_space and b.blocked_id = actor and blocker.role = 'owner'
    ) then
      return jsonb_build_object('ok', false, 'code', 'blocked');
    elsif role not in ('owner', 'admin') then
      return jsonb_build_object('ok', false, 'code', 'blocked');
    end if;
  end if;

  if p_action = 'report' then
    if cfg->>'memberReporting' = 'false' then
      return jsonb_build_object('ok', false, 'code', 'reporting_off');
    end if;
    return jsonb_build_object('ok', true);
  end if;
  if p_action = 'block' then
    if role = 'member' and cfg->>'memberBlocking' = 'false' then
      return jsonb_build_object('ok', false, 'code', 'blocking_off');
    end if;
    if role = 'member' then
      return jsonb_build_object('ok', true);
    end if;
    if not public.private_channel_staff_can_block(role, cfg) then
      return jsonb_build_object('ok', false, 'code', 'block_denied');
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

create or replace function public.private_channel_can_block(p_space uuid, p_target uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  actor uuid := auth.uid();
  cfg jsonb;
  actor_role text;
  target_role text;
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
  select m.role into actor_role
  from public.space_members m
  where m.space_id = p_space and m.user_id = actor and m.status = 'active'
    and (m.expires_at is null or m.expires_at > now());
  if p_target is null or p_target = actor then
    return jsonb_build_object('ok', false, 'code', 'self_block');
  end if;
  select m.role into target_role
  from public.space_members m
  where m.space_id = p_space and m.user_id = p_target;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_in_channel');
  end if;
  if target_role = 'owner' then
    return jsonb_build_object('ok', false, 'code', 'owner_protected');
  end if;
  if public.private_channel_role_rank(target_role) > public.private_channel_role_rank(actor_role) then
    return jsonb_build_object('ok', false, 'code', 'rank_denied');
  end if;
  if actor_role = 'member' then
    if cfg->>'memberBlocking' = 'false' then
      return jsonb_build_object('ok', false, 'code', 'blocking_off');
    end if;
    if target_role is distinct from 'member' then
      return jsonb_build_object('ok', false, 'code', 'rank_denied');
    end if;
    return jsonb_build_object('ok', true);
  end if;
  if public.private_channel_role_rank(target_role) >= public.private_channel_role_rank(actor_role) then
    return jsonb_build_object('ok', false, 'code', 'rank_denied');
  end if;
  if not public.private_channel_staff_can_block(actor_role, cfg) then
    return jsonb_build_object('ok', false, 'code', 'block_denied');
  end if;
  return jsonb_build_object('ok', true);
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
  decision := public.private_channel_can_block(p_space, p_user);
  if coalesce((decision->>'ok')::boolean, false) is not true then
    return decision;
  end if;
  insert into public.space_blocks (space_id, blocker_id, blocked_id)
  values (p_space, actor, p_user)
  on conflict do nothing;
  return jsonb_build_object('ok', true, 'blocked', true);
end;
$fn$;

create or replace function public.private_channel_unblock_member(p_space uuid, p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  actor uuid := auth.uid();
  actor_role text;
  decision jsonb;
  removed integer := 0;
begin
  if actor is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if not exists (select 1 from public.space_blocks b where b.space_id = p_space and b.blocked_id = p_user) then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  select m.role into actor_role
  from public.space_members m
  where m.space_id = p_space and m.user_id = actor and m.status = 'active'
    and (m.expires_at is null or m.expires_at > now());
  decision := public.private_channel_can_block(p_space, p_user);
  if coalesce((decision->>'ok')::boolean, false) is not true then
    return decision;
  end if;
  if actor_role = 'owner' then
    delete from public.space_blocks where space_id = p_space and blocked_id = p_user;
    get diagnostics removed = row_count;
  else
    delete from public.space_blocks
    where space_id = p_space and blocked_id = p_user and blocker_id = actor;
    get diagnostics removed = row_count;
    if removed = 0 and public.private_channel_role_rank(actor_role) > 1 then
      delete from public.space_blocks b
      using public.space_members blocker
      where b.space_id = p_space and b.blocked_id = p_user
        and blocker.space_id = b.space_id and blocker.user_id = b.blocker_id
        and public.private_channel_role_rank(actor_role) > public.private_channel_role_rank(blocker.role);
      get diagnostics removed = row_count;
    end if;
  end if;
  if removed = 0 then
    return jsonb_build_object('ok', false, 'code', 'block_denied');
  end if;
  return jsonb_build_object('ok', true, 'blocked', exists (
    select 1 from public.space_blocks b where b.space_id = p_space and b.blocked_id = p_user
  ));
end;
$fn$;

create or replace function public.private_channel_assert_mentions(
  p_post uuid,
  p_ids uuid[],
  p_text text
) returns void
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_space uuid := public.private_channel_space_for_post(p_post);
  actor uuid := auth.uid();
  uid uuid;
  decision jsonb;
begin
  if v_space is null then
    return;
  end if;
  if coalesce(array_length(p_ids, 1), 0) = 0 then
    if coalesce(p_text, '') ~ '@[[:alnum:]_]' then
      raise exception 'mention_unresolved' using errcode = '42501';
    end if;
    return;
  end if;
  decision := public.private_channel_can_interact(v_space, 'mention');
  if coalesce((decision->>'ok')::boolean, false) is not true then
    raise exception '%', coalesce(decision->>'code', 'mention_denied') using errcode = '42501';
  end if;
  foreach uid in array p_ids loop
    if uid is null or not exists (
      select 1 from public.profiles pr where pr.user_id = uid and pr.deleted_at is null
    ) then
      raise exception 'mention_unresolved' using errcode = '42501';
    end if;
    if not public.private_channel_member_active(v_space, uid) then
      raise exception 'mention_denied' using errcode = '42501';
    end if;
    if uid is distinct from actor and (
      exists (
        select 1 from public.space_blocks b
        where b.space_id = v_space
          and (b.blocked_id = uid or (b.blocker_id = uid and b.blocked_id = actor))
      )
      or public.is_blocked_by(uid, actor)
      or public.is_blocked_by(actor, uid)
    ) then
      raise exception 'blocked' using errcode = '42501';
    end if;
  end loop;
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
  actor_role text;
  row_post uuid;
begin
  if tg_op = 'DELETE' then
    if tg_table_name = 'comments' then
      row_post := old.post_id;
      action := 'comment';
    elsif tg_table_name = 'reactions' then
      row_post := old.post_id;
      action := 'reaction';
    elsif tg_table_name = 'shares' then
      row_post := old.post_id;
      action := 'share';
    elsif tg_table_name = 'reports' then
      return old;
    else
      return old;
    end if;
    if public.private_channel_space_for_post(row_post) is null then
      return old;
    end if;
    if actor is null then
      raise exception 'unauthenticated' using errcode = '42501';
    end if;
    if tg_table_name = 'comments' then
      if actor is distinct from old.author_id then
        raise exception 'comment_delete_denied' using errcode = '42501';
      end if;
    elsif tg_table_name = 'reactions' then
      if actor is distinct from old.user_id then
        raise exception 'reaction_delete_denied' using errcode = '42501';
      end if;
    elsif tg_table_name = 'shares' then
      if actor is distinct from old.user_id then
        raise exception 'share_delete_denied' using errcode = '42501';
      end if;
    end if;
    decision := public.private_channel_can_interact_post(row_post, action);
    if coalesce((decision->>'ok')::boolean, false) is not true then
      raise exception '%', coalesce(decision->>'code', 'denied') using errcode = '42501';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' and tg_table_name = 'reactions' then
    if public.private_channel_space_for_post(old.post_id) is not null
       or public.private_channel_space_for_post(new.post_id) is not null then
      raise exception 'reaction_update_unsupported' using errcode = '42501';
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' and tg_table_name = 'shares' then
    if public.private_channel_space_for_post(old.post_id) is not null
       or public.private_channel_space_for_post(new.post_id) is not null then
      raise exception 'share_update_unsupported' using errcode = '42501';
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' and tg_table_name = 'reports' then
    post := case when new.target_type = 'comment' then (
      select c.post_id from public.comments c where c.id = new.target_id
    ) else new.target_id end;
    if new.target_type in ('post', 'comment') and public.private_channel_space_for_post(post) is not null then
      raise exception 'report_update_unsupported' using errcode = '42501';
    end if;
    return new;
  end if;

  if tg_table_name = 'comments' then
    post := new.post_id;
    action := 'comment';
    if tg_op = 'UPDATE' then
      if new.post_id is distinct from old.post_id or new.author_id is distinct from old.author_id
         or new.parent_id is distinct from old.parent_id then
        raise exception 'comment_update_denied' using errcode = '42501';
      end if;
    end if;
  elsif tg_table_name = 'reactions' then
    post := new.post_id;
    action := 'reaction';
  elsif tg_table_name = 'shares' then
    post := new.post_id;
    action := 'share';
  elsif tg_table_name = 'reports' then
    if new.target_type = 'post' then
      post := new.target_id;
    elsif new.target_type = 'comment' then
      select c.post_id into post from public.comments c where c.id = new.target_id;
      if post is null then
        raise exception 'report_denied' using errcode = '42501';
      end if;
    else
      return new;
    end if;
    action := 'report';
  else
    return new;
  end if;

  if public.private_channel_space_for_post(post) is null then
    return new;
  end if;
  if actor is null then
    raise exception 'unauthenticated' using errcode = '42501';
  end if;
  if tg_table_name = 'comments' then
    if new.author_id is distinct from actor then
      raise exception 'actor_mismatch' using errcode = '42501';
    end if;
  elsif tg_table_name = 'reactions' then
    if new.user_id is distinct from actor then
      raise exception 'actor_mismatch' using errcode = '42501';
    end if;
  elsif tg_table_name = 'shares' then
    if new.user_id is distinct from actor then
      raise exception 'actor_mismatch' using errcode = '42501';
    end if;
  elsif tg_table_name = 'reports' then
    if new.reporter_id is distinct from actor then
      raise exception 'actor_mismatch' using errcode = '42501';
    end if;
  end if;

  decision := public.private_channel_can_interact_post(post, action);
  if coalesce((decision->>'ok')::boolean, false) is not true then
    raise exception '%', coalesce(decision->>'code', 'denied') using errcode = '42501';
  end if;

  if tg_table_name = 'comments' then
    perform public.private_channel_assert_mentions(new.post_id, new.mentioned_user_ids, new.text);
    if new.parent_id is not null and not exists (
      select 1 from public.comments parent
      where parent.id = new.parent_id and parent.post_id = new.post_id and parent.deleted_at is null
    ) then
      raise exception 'reply_denied' using errcode = '42501';
    end if;
  end if;

  select p.author_id into author from public.posts p where p.id = post;
  select m.role into actor_role
  from public.space_members m
  join public.space_posts sp on sp.space_id = m.space_id
  where sp.post_id = post and m.user_id = actor and m.status = 'active'
    and (m.expires_at is null or m.expires_at > now())
  limit 1;
  if author is not null and actor_role not in ('owner', 'admin') and action is distinct from 'report' and (
    public.is_blocked_by(actor, author) or public.is_blocked_by(author, actor)
  ) then
    raise exception 'blocked' using errcode = '42501';
  end if;

  if tg_table_name = 'shares' then
    if new.platform is distinct from 'pasihai' then
      raise exception 'share_denied' using errcode = '42501';
    end if;
    new.message := null;
  elsif tg_table_name = 'reports' then
    new.details := null;
  end if;
  return new;
end;
$fn$;

drop trigger if exists comments_private_interact on public.comments;
create trigger comments_private_interact
  before insert or update or delete on public.comments
  for each row execute function public.private_channel_guard_interaction();

drop trigger if exists reactions_private_interact on public.reactions;
create trigger reactions_private_interact
  before insert or update or delete on public.reactions
  for each row execute function public.private_channel_guard_interaction();

drop trigger if exists shares_private_interact on public.shares;
create trigger shares_private_interact
  before insert or update or delete on public.shares
  for each row execute function public.private_channel_guard_interaction();

drop trigger if exists reports_private_interact on public.reports;
create trigger reports_private_interact
  before insert or update on public.reports
  for each row execute function public.private_channel_guard_interaction();

create or replace function public.private_channel_mention_notice()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  uid uuid;
begin
  if public.private_channel_space_for_post(new.post_id) is null then
    return null;
  end if;
  if coalesce(array_length(new.mentioned_user_ids, 1), 0) = 0 then
    return null;
  end if;
  foreach uid in array new.mentioned_user_ids loop
    if uid is distinct from new.author_id then
      insert into public.notifications (user_id, type, actor_id, post_id, title, body)
      values (
        uid,
        'mention',
        new.author_id,
        new.post_id,
        'Taarifa ya channel binafsi',
        'Una taarifa. Maudhui hayajaonyeshwa hapa.'
      );
    end if;
  end loop;
  return null;
end;
$fn$;

drop trigger if exists comments_private_mention_notice on public.comments;
create trigger comments_private_mention_notice
  after insert on public.comments
  for each row execute function public.private_channel_mention_notice();

create or replace function public.private_channel_notice_space(p_post uuid, p_title text, p_body text)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_space uuid;
  blob text := coalesce(p_title, '') || ' ' || coalesce(p_body, '');
begin
  v_space := public.private_channel_space_for_post(p_post);
  if v_space is not null then
    return v_space;
  end if;
  if char_length(blob) < 8 then
    return null;
  end if;
  select sp.space_id into v_space
  from public.posts p
  join public.space_posts sp on sp.post_id = p.id
  join public.spaces s on s.id = sp.space_id
  where s.private_config is not null
    and s.deleted_at is null
    and p.deleted_at is null
    and (
      (p.media_url is not null and char_length(p.media_url) >= 12 and position(p.media_url in blob) > 0)
      or (p.media_path is not null and char_length(p.media_path) >= 8 and position(p.media_path in blob) > 0)
      or (p.text is not null and char_length(p.text) >= 8 and position(p.text in blob) > 0)
    )
  limit 1;
  if v_space is not null then
    return v_space;
  end if;
  select sp.space_id into v_space
  from public.comments c
  join public.space_posts sp on sp.post_id = c.post_id
  join public.spaces s on s.id = sp.space_id
  where s.private_config is not null
    and s.deleted_at is null
    and c.deleted_at is null
    and c.text is not null
    and char_length(c.text) >= 8
    and position(c.text in blob) > 0
  limit 1;
  return v_space;
end;
$fn$;

create or replace function public.private_channel_guard_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_space uuid;
begin
  if tg_op = 'UPDATE'
     and new.title is not distinct from old.title
     and new.body is not distinct from old.body
     and new.post_id is not distinct from old.post_id
     and new.user_id is not distinct from old.user_id then
    v_space := public.private_channel_notice_space(new.post_id, new.title, new.body);
    if v_space is not null and not public.private_channel_member_active(v_space, new.user_id) then
      raise exception 'unavailable' using errcode = '42501';
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
    raise exception 'unavailable' using errcode = '42501';
  end if;
  v_space := public.private_channel_notice_space(new.post_id, new.title, new.body);
  if v_space is null then
    return new;
  end if;
  if new.user_id is null or not public.private_channel_member_active(v_space, new.user_id) then
    raise exception 'unavailable' using errcode = '42501';
  end if;
  if new.actor_id is not null and exists (
    select 1 from public.space_blocks b
    where b.space_id = v_space
      and (b.blocked_id = new.user_id or (b.blocker_id = new.user_id and b.blocked_id = new.actor_id))
  ) then
    raise exception 'blocked' using errcode = '42501';
  end if;
  new.title := 'Taarifa ya channel binafsi';
  new.body := 'Una taarifa. Maudhui hayajaonyeshwa hapa.';
  return new;
end;
$fn$;

drop trigger if exists notifications_private_redact on public.notifications;
create trigger notifications_private_redact
  before insert or update on public.notifications
  for each row execute function public.private_channel_guard_notification();

create or replace function public.private_channel_comment_row_visible(p_post uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $fn$
  select public.private_channel_space_for_post(p_post) is null
    or public.private_channel_member_active(public.private_channel_space_for_post(p_post), auth.uid());
$fn$;

create or replace function public.private_channel_reaction_visible(p_post uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $fn$
  select public.private_channel_comment_row_visible(p_post);
$fn$;

create or replace function public.private_channel_report_visible(p_type text, p_target uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  post uuid;
  space_id uuid;
begin
  if p_type = 'comment' then
    select c.post_id into post from public.comments c where c.id = p_target;
  elsif p_type = 'post' then
    post := p_target;
  else
    return true;
  end if;
  space_id := public.private_channel_space_for_post(post);
  if space_id is null then
    return true;
  end if;
  return public.private_channel_member_active(space_id, auth.uid());
end;
$fn$;

create or replace function public.private_channel_notification_visible(p_post uuid, p_title text, p_body text)
returns boolean
language sql
stable
security definer
set search_path = public
as $fn$
  select private_channel_notice_space(p_post, p_title, p_body) is null
    or public.private_channel_member_active(private_channel_notice_space(p_post, p_title, p_body), auth.uid());
$fn$;

drop policy if exists comments_private_select_guard on public.comments;
create policy comments_private_select_guard on public.comments
  as restrictive
  for select
  using (public.private_channel_comment_row_visible(post_id));

drop policy if exists shares_private_hidden on public.shares;
create policy shares_private_hidden on public.shares
  as restrictive
  for select
  using (public.private_channel_comment_row_visible(post_id));

drop policy if exists reports_private_hidden on public.reports;
create policy reports_private_hidden on public.reports
  as restrictive
  for select
  using (public.private_channel_report_visible(target_type, target_id));

drop policy if exists notifications_private_hidden on public.notifications;
create policy notifications_private_hidden on public.notifications
  as restrictive
  for select
  using (public.private_channel_notification_visible(post_id, title, body));

revoke all on function public.private_channel_can_block(uuid, uuid) from public, anon;
revoke all on function public.private_channel_unblock_member(uuid, uuid) from public, anon;
revoke all on function public.private_channel_assert_mentions(uuid, uuid[], text) from public, anon;
revoke all on function public.private_channel_notice_space(uuid, text, text) from public, anon;
grant execute on function public.private_channel_can_block(uuid, uuid) to authenticated;
grant execute on function public.private_channel_block_member(uuid, uuid) to authenticated;
grant execute on function public.private_channel_unblock_member(uuid, uuid) to authenticated;
grant execute on function public.private_channel_comment_row_visible(uuid) to anon, authenticated;
grant execute on function public.private_channel_reaction_visible(uuid) to anon, authenticated;
grant execute on function public.private_channel_report_visible(text, uuid) to anon, authenticated;
grant execute on function public.private_channel_notification_visible(uuid, text, text) to anon, authenticated;

commit;
