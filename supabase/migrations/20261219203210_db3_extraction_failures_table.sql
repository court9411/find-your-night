create table public.extraction_failures (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid references auth.users(id) on delete set null,
  image_path text,
  stage text not null check (stage in ('upload','model_call','parse','validation','partial','other')),
  error_message text,
  model text,
  partial_fields jsonb
);
create index extraction_failures_created_at_idx on public.extraction_failures (created_at desc);
alter table public.extraction_failures enable row level security;
revoke all on public.extraction_failures from anon;
create policy "Admins read extraction failures" on public.extraction_failures for select to authenticated
  using (exists (select 1 from public.user_profiles up where up.id = (select auth.uid()) and up.is_admin));
create policy "Admins write extraction failures" on public.extraction_failures for insert to authenticated
  with check (exists (select 1 from public.user_profiles up where up.id = (select auth.uid()) and up.is_admin));
