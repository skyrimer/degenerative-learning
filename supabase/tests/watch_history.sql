-- Temporary users and measurements exist only inside this rolled-back test transaction.
begin;
select set_config('test.user_a',gen_random_uuid()::text,true),set_config('test.user_b',gen_random_uuid()::text,true);
insert into auth.users(id) values (current_setting('test.user_a')::uuid),(current_setting('test.user_b')::uuid);
set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('test.user_a'),true);
select public.sync_watch_history('[{"video_id":"AAAAAAAAAAA","opened_at":"2026-11-30T10:00:00Z","watched":false,"watched_at":"2026-11-30T10:00:00Z","playback":{"positionSeconds":120,"reason":"paused","recordedAt":"2026-11-30T10:01:00Z"}}]');
select public.sync_watch_history('[{"video_id":"AAAAAAAAAAA","opened_at":"2026-11-30T10:00:00Z","watched":false,"watched_at":"2026-11-30T10:00:00Z","playback":{"positionSeconds":40,"reason":"paused","recordedAt":"2026-11-30T10:02:00Z"}}]');
select public.sync_watch_history('[{"video_id":"AAAAAAAAAAA","opened_at":"2026-11-30T10:03:00Z","watched":true,"watched_at":"2026-11-30T10:03:00Z","playback":{"positionSeconds":120,"reason":"paused","recordedAt":"2026-11-30T10:01:00Z"}}]');
do $$ begin
  if not exists (select 1 from public.watch_history where video_id='AAAAAAAAAAA' and watched and playback->>'positionSeconds'='40' and opened_at='2026-11-30T10:03:00Z') then
    raise exception 'History merge must preserve the newer rewind and independent watched update';
  end if;
end $$;
select set_config('request.jwt.claim.sub',current_setting('test.user_b'),true);
do $$ begin
  if exists (select 1 from public.watch_history) then raise exception 'A second user can read another user history';end if;
  begin
    insert into public.watch_history(user_id,video_id,opened_at,watched,watched_at)
    values(current_setting('test.user_a')::uuid,'BBBBBBBBBBB',now(),false,now());
    raise exception 'A second user can write another user history';
  exception when insufficient_privilege then null;
  end;
  if has_table_privilege('anon','public.watch_history','SELECT') or has_function_privilege('anon','public.sync_watch_history(jsonb)','EXECUTE') then
    raise exception 'Anonymous callers must not access history';
  end if;
  if has_table_privilege('authenticated','public.watch_history','TRUNCATE') or has_table_privilege('authenticated','public.watch_history','DELETE') then
    raise exception 'Authenticated users must only have the operations used by history sync';
  end if;
end $$;
rollback;
select 'PASS: rewind, independent watched state, cross-user isolation, and anonymous access checks' as result;
