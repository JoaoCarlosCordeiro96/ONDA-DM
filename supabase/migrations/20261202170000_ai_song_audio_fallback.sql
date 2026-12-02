-- Audio fallback for AI Song Map Studio.
alter table public.ai_song_map_jobs
  add column if not exists audio_path text,
  add column if not exists input_mode text not null default 'youtube'
    check (input_mode in ('youtube','audio','lyrics')),
  add column if not exists source_transcript text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'ai-song-audio',
  'ai-song-audio',
  false,
  26214400,
  array['audio/mpeg','audio/mp4','audio/wav','audio/x-wav','audio/aac','audio/ogg','audio/webm','audio/flac']
)
on conflict (id) do update set
  public = false,
  file_size_limit = 26214400,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Admins can upload AI song audio" on storage.objects;
create policy "Admins can upload AI song audio"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'ai-song-audio'
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.status in ('approved','active')
  )
);

drop policy if exists "Admins can read AI song audio" on storage.objects;
create policy "Admins can read AI song audio"
on storage.objects for select to authenticated
using (
  bucket_id = 'ai-song-audio'
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.status in ('approved','active')
  )
);

drop policy if exists "Admins can delete AI song audio" on storage.objects;
create policy "Admins can delete AI song audio"
on storage.objects for delete to authenticated
using (
  bucket_id = 'ai-song-audio'
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.status in ('approved','active')
  )
);
