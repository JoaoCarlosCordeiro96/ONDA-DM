-- Give rejected AI map jobs a terminal state so they leave all active queues.
alter table public.ai_song_map_jobs
  drop constraint if exists ai_song_map_jobs_status_check;

alter table public.ai_song_map_jobs
  add constraint ai_song_map_jobs_status_check
  check (status in ('queued','processing','awaiting_review','manual_edit','published','rejected'));

comment on column public.ai_song_map_jobs.status is
  'Workflow state: rejected jobs are terminal and hidden from review/edit queues.';
