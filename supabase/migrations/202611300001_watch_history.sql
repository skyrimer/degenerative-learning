create table if not exists public.watch_history (
  user_id uuid not null references auth.users(id) on delete cascade,
  video_id text not null check (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  opened_at timestamptz not null,
  watched boolean not null,
  watched_at timestamptz not null,
  playback jsonb,
  video jsonb,
  primary key (user_id, video_id),
  check (video is null or (jsonb_typeof(video)='object' and video ? 'id' and video->>'id'=video_id)),
  check (playback is null or (
    jsonb_typeof(playback)='object' and
    playback ?& array['positionSeconds','reason','recordedAt'] and
    jsonb_typeof(playback->'positionSeconds')='number' and
    (playback->>'positionSeconds')::numeric >= 0 and
    playback->>'reason' in ('checkpoint','paused','stopped','ended') and
    (playback->>'recordedAt')::timestamptz is not null
  ))
);
alter table public.watch_history enable row level security;
revoke all on public.watch_history from anon;
revoke all on public.watch_history from authenticated;
grant select,insert,update on public.watch_history to authenticated;
create policy "Read own history" on public.watch_history for select to authenticated using ((select auth.uid())=user_id);
create policy "Insert own history" on public.watch_history for insert to authenticated with check ((select auth.uid())=user_id);
create policy "Update own history" on public.watch_history for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);

-- Merge fields atomically. Equal playback times use position/reason as deterministic tie-breakers.
create or replace function public.sync_watch_history(records jsonb)
returns setof public.watch_history
language sql security invoker set search_path=''
as $$
  insert into public.watch_history as old (user_id,video_id,opened_at,watched,watched_at,playback,video)
  select auth.uid(),r.video_id,r.opened_at,r.watched,r.watched_at,r.playback,r.video
  from jsonb_to_recordset(records) as r(video_id text,opened_at timestamptz,watched boolean,watched_at timestamptz,playback jsonb,video jsonb)
  on conflict (user_id,video_id) do update set
    opened_at=greatest(old.opened_at,excluded.opened_at),
    watched=case when (excluded.watched_at,excluded.watched)>(old.watched_at,old.watched) then excluded.watched else old.watched end,
    watched_at=greatest(old.watched_at,excluded.watched_at),
    playback=case when old.playback is null then excluded.playback
      when excluded.playback is null then old.playback
      when ((excluded.playback->>'recordedAt')::timestamptz,(excluded.playback->>'positionSeconds')::numeric,excluded.playback->>'reason')>
           ((old.playback->>'recordedAt')::timestamptz,(old.playback->>'positionSeconds')::numeric,old.playback->>'reason') then excluded.playback
      else old.playback end,
    video=coalesce(excluded.video,old.video)
  returning old.*;
$$;
revoke execute on function public.sync_watch_history(jsonb) from public,anon;
grant execute on function public.sync_watch_history(jsonb) to authenticated;
