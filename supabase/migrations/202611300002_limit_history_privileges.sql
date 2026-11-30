-- Supabase's default grants include operations that history sync does not need.
revoke all on public.watch_history from authenticated;
grant select,insert,update on public.watch_history to authenticated;
