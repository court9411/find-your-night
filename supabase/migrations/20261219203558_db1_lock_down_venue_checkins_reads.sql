drop policy if exists "Check-ins are publicly viewable" on public.venue_checkins;

create policy "Users read own check-ins" on public.venue_checkins
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Admins read all check-ins" on public.venue_checkins
  for select to authenticated
  using (exists (select 1 from public.user_profiles up
                 where up.id = (select auth.uid()) and up.is_admin = true));

revoke select on public.venue_checkins from anon;
revoke select on public.scout_stats from anon, authenticated;
