-- Allow the AI Song Map Studio Edge Function (service_role) to publish songs.
GRANT SELECT, INSERT ON TABLE public.songs TO service_role;
