-- Private Channel member read.
--
-- Phase A defined readPrivatePost. It did not open posts SELECT.
-- can_see_post still returns false for visibility = private except to the
-- author. That is intentional. Home feed, search, and notification joins
-- use that function. Changing it would put private channel text into those
-- queries.
--
-- Active members read through the existing channel feed. These functions
-- check space_members with private_channel_member_active. They return only
-- posts linked to the requested channel. Pending, expired, left, banned,
-- visitor, and signed-out callers get no text. A missing post and a denied
-- post look the same.

begin;

create or replace function public.private_channel_list_posts(p_space uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  actor uuid := auth.uid();
  cfg jsonb;
begin
  if actor is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated', 'posts', '[]'::jsonb);
  end if;

  select private_config into cfg
  from public.spaces
  where id = p_space and deleted_at is null;

  if not found or cfg is null then
    return jsonb_build_object('ok', false, 'code', 'not_private');
  end if;

  if not public.private_channel_member_active(p_space, actor) then
    return jsonb_build_object('ok', false, 'code', 'unavailable', 'posts', '[]'::jsonb);
  end if;

  return jsonb_build_object(
    'ok', true,
    'posts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'author_id', p.author_id,
        'kind', p.kind,
        'text', p.text,
        'visibility', p.visibility,
        'space_id', sp.space_id,
        'created_at', p.created_at
      ) order by p.created_at desc)
      from public.space_posts sp
      join public.posts p on p.id = sp.post_id
      where sp.space_id = p_space
        and p.deleted_at is null
        and p.visibility = 'private'
    ), '[]'::jsonb)
  );
end;
$fn$;

create or replace function public.private_channel_read_post(p_space uuid, p_post uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  actor uuid := auth.uid();
  cfg jsonb;
  row jsonb;
begin
  if actor is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;

  select private_config into cfg
  from public.spaces
  where id = p_space and deleted_at is null;

  if not found or cfg is null then
    return jsonb_build_object('ok', false, 'code', 'unavailable');
  end if;

  if not public.private_channel_member_active(p_space, actor) then
    return jsonb_build_object('ok', false, 'code', 'unavailable');
  end if;

  select jsonb_build_object(
    'id', p.id,
    'author_id', p.author_id,
    'kind', p.kind,
    'text', p.text,
    'visibility', p.visibility,
    'space_id', sp.space_id
  )
  into row
  from public.space_posts sp
  join public.posts p on p.id = sp.post_id
  where sp.space_id = p_space
    and sp.post_id = p_post
    and p.deleted_at is null
    and p.visibility = 'private';

  if row is null then
    return jsonb_build_object('ok', false, 'code', 'unavailable');
  end if;

  return jsonb_build_object('ok', true, 'post', row);
end;
$fn$;

revoke all on function public.private_channel_list_posts(uuid) from public, anon;
revoke all on function public.private_channel_read_post(uuid, uuid) from public, anon;
grant execute on function public.private_channel_list_posts(uuid) to authenticated;
grant execute on function public.private_channel_read_post(uuid, uuid) to authenticated;

commit;
