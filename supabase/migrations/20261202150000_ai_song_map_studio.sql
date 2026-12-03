-- AI Song Map Studio: jobs, audit trail, in-app notifications and library permissions.

create extension if not exists pgcrypto;

create table if not exists public.ai_song_map_jobs (
  id uuid primary key default gen_random_uuid(),
  source_url text not null,
  source_video_id text not null,
  source_title text,
  source_artist text,
  status text not null default 'queued'
    check (status in ('queued','processing','awaiting_review','manual_edit','published')),
  stage text not null default 'identifying',
  progress_detail text,
  analysis_source text
    check (analysis_source is null or analysis_source in ('video','lyrics','manual','unknown')),
  error_message text,
  prompt_notes text,
  map_sections jsonb not null default '[]'::jsonb
    check (jsonb_typeof(map_sections) = 'array'),
  created_by uuid not null references auth.users(id),
  updated_by uuid references auth.users(id),
  approved_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  approved_at timestamptz
);

create index if not exists ai_song_map_jobs_status_created_idx
  on public.ai_song_map_jobs(status, created_at asc);

create table if not exists public.ai_song_map_events (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.ai_song_map_jobs(id) on delete cascade,
  actor_id uuid references auth.users(id),
  event_type text not null
    check (event_type in ('created','edited','rejected_to_manual','approved','analysis_failed','analysis_retried')),
  created_at timestamptz not null default now()
);

create index if not exists ai_song_map_events_job_created_idx
  on public.ai_song_map_events(job_id, created_at asc);

create table if not exists public.ai_studio_notifications (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.ai_song_map_jobs(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  notification_type text not null
    check (notification_type in ('ready_for_review','manual_edit')),
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (job_id, recipient_id, notification_type)
);

create index if not exists ai_studio_notifications_recipient_unread_idx
  on public.ai_studio_notifications(recipient_id, created_at desc)
  where read_at is null;

alter table public.ai_song_map_jobs enable row level security;
alter table public.ai_song_map_events enable row level security;
alter table public.ai_studio_notifications enable row level security;

-- All job mutations go through the admin-validated Edge Function (service role).
drop policy if exists "Admins can read AI song map jobs" on public.ai_song_map_jobs;
create policy "Admins can read AI song map jobs"
  on public.ai_song_map_jobs for select to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.status in ('approved','active')
  ));

drop policy if exists "Admins can read AI song map events" on public.ai_song_map_events;
create policy "Admins can read AI song map events"
  on public.ai_song_map_events for select to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.status in ('approved','active')
  ));

drop policy if exists "Admins can read and update own AI notifications" on public.ai_studio_notifications;
create policy "Admins can read and update own AI notifications"
  on public.ai_studio_notifications for all to authenticated
  using (
    recipient_id = auth.uid() and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin' and p.status in ('approved','active')
    )
  )
  with check (
    recipient_id = auth.uid() and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin' and p.status in ('approved','active')
    )
  );

-- Replace any earlier permissive policies: library records are readable by approved
-- users, but only admins may change the shared catalogue and its canonical maps.
do $$
declare policy_row record;
begin
  for policy_row in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public' and tablename in ('songs','song_sections')
  loop
    execute format('drop policy if exists %I on %I.%I',
      policy_row.policyname, policy_row.schemaname, policy_row.tablename);
  end loop;
end $$;

alter table public.songs enable row level security;
alter table public.song_sections enable row level security;

create policy "Approved users can read shared songs"
  on public.songs for select to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.status in ('approved','active')
  ));

create policy "Admins can insert shared songs"
  on public.songs for insert to authenticated
  with check (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.status in ('approved','active')
  ));

create policy "Admins can update shared songs"
  on public.songs for update to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.status in ('approved','active')
  ))
  with check (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.status in ('approved','active')
  ));

create policy "Admins can delete shared songs"
  on public.songs for delete to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.status in ('approved','active')
  ));

create policy "Approved users can read canonical song sections"
  on public.song_sections for select to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.status in ('approved','active')
  ));

create policy "Admins can insert canonical song sections"
  on public.song_sections for insert to authenticated
  with check (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.status in ('approved','active')
  ));

create policy "Admins can update canonical song sections"
  on public.song_sections for update to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.status in ('approved','active')
  ))
  with check (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.status in ('approved','active')
  ));

create policy "Admins can delete canonical song sections"
  on public.song_sections for delete to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.status in ('approved','active')
  ));

-- Notify every active admin when a map enters review or needs manual work.
create or replace function public.notify_ai_song_map_admins()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare notification_kind text;
begin
  if new.status = 'awaiting_review' and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    notification_kind := 'ready_for_review';
  elsif new.status = 'manual_edit' and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    notification_kind := 'manual_edit';
  else
    return new;
  end if;

  insert into public.ai_studio_notifications(job_id, recipient_id, notification_type)
  select new.id, p.id, notification_kind
  from public.profiles p
  where p.role = 'admin' and p.status in ('approved','active')
  on conflict (job_id, recipient_id, notification_type) do nothing;

  return new;
end;
$$;

drop trigger if exists ai_song_map_admin_notifications on public.ai_song_map_jobs;
create trigger ai_song_map_admin_notifications
  after insert or update of status on public.ai_song_map_jobs
  for each row execute function public.notify_ai_song_map_admins();
