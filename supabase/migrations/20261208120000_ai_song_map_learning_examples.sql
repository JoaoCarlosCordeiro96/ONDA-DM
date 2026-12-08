-- Curated examples for Estudio IA. Only published maps become learning examples.
alter table public.ai_song_map_jobs
  add column if not exists original_map_sections jsonb;

create table if not exists public.ai_song_map_examples (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null unique references public.ai_song_map_jobs(id) on delete cascade,
  source_url text not null,
  source_title text not null,
  source_artist text not null,
  original_sections jsonb not null default '[]'::jsonb,
  approved_sections jsonb not null,
  approved_by uuid references auth.users(id),
  approved_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check (jsonb_typeof(original_sections) = 'array'),
  check (jsonb_typeof(approved_sections) = 'array')
);

create index if not exists ai_song_map_examples_artist_idx
  on public.ai_song_map_examples (lower(source_artist));

alter table public.ai_song_map_examples enable row level security;
drop policy if exists "Admins can read AI learning examples" on public.ai_song_map_examples;
create policy "Admins can read AI learning examples"
  on public.ai_song_map_examples for select to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.status in ('approved','active')
  ));

-- Preserve the first AI-generated map for future comparison.
-- Existing published maps are backfilled as approved examples; original snapshots
-- cannot be reconstructed for jobs whose map_sections were already overwritten.
insert into public.ai_song_map_examples
  (job_id, source_url, source_title, source_artist, original_sections, approved_sections, approved_by, approved_at)
select j.id, j.source_url, j.source_title, j.source_artist,
       coalesce(j.original_map_sections, '[]'::jsonb),
       j.map_sections, j.approved_by, coalesce(j.approved_at, now())
from public.ai_song_map_jobs j
where j.status = 'published'
  and coalesce(j.source_title, '') <> ''
  and coalesce(j.source_artist, '') <> ''
  and jsonb_typeof(j.map_sections) = 'array'
  and jsonb_array_length(j.map_sections) > 0
on conflict (job_id) do nothing;
