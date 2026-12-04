-- Multimodal audio analysis and approved correction examples for AI Song Map Studio.
alter table public.ai_song_map_jobs
  add column if not exists original_map_sections jsonb,
  add column if not exists learning_status text not null default 'none'
    check (learning_status in ('none','pending','approved'));

create index if not exists ai_song_map_jobs_learning_status_updated_idx
  on public.ai_song_map_jobs(learning_status, updated_at desc)
  where learning_status = 'approved';
