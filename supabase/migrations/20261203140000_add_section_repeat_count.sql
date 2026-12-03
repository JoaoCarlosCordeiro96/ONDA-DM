-- Add repeat count to global song maps and setlist snapshots.
alter table public.song_sections
  add column if not exists repeat_count integer not null default 1
  check (repeat_count between 1 and 99);

alter table public.setlist_song_sections
  add column if not exists repeat_count integer not null default 1
  check (repeat_count between 1 and 99);
