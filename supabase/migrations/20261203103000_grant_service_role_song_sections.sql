-- Allow the AI Song Map Studio Edge Function to write and verify complete song maps.
GRANT SELECT, INSERT, DELETE ON TABLE public.song_sections TO service_role;
-- DELETE is needed to roll back a song if section insertion or publication fails.
GRANT SELECT, INSERT, DELETE ON TABLE public.songs TO service_role;
