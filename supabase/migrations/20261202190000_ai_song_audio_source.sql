-- Permit audio as an explicit analysis source in AI Song Map Studio.
alter table public.ai_song_map_jobs
  drop constraint if exists ai_song_map_jobs_analysis_source_check;

alter table public.ai_song_map_jobs
  add constraint ai_song_map_jobs_analysis_source_check
  check (analysis_source is null or analysis_source in ('video','audio','lyrics','manual','unknown'));
