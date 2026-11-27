BEGIN;

-- Licensed demonstration files are shared with signed-in app users, not public.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('movekit-videos', 'movekit-videos', false, 33554432, ARRAY['video/mp4'])
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'movekit-videos' AND public) THEN
    RAISE EXCEPTION 'MoveKit bucket must be private; inspect the existing bucket before proceeding';
  END IF;
END $$;

DROP POLICY IF EXISTS "Authenticated users can read MoveKit demonstrations" ON storage.objects;
CREATE POLICY "Authenticated users can read MoveKit demonstrations"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'movekit-videos' AND name ~ '^[a-z0-9-]+\.mp4$');

-- These restrictive checks also protect this bucket from any older broad policy.
DROP POLICY IF EXISTS "MoveKit demonstrations require authentication" ON storage.objects;
CREATE POLICY "MoveKit demonstrations require authentication"
  ON storage.objects AS RESTRICTIVE FOR SELECT TO anon, authenticated
  USING (bucket_id <> 'movekit-videos' OR auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "MoveKit uploads require administrator" ON storage.objects;
CREATE POLICY "MoveKit uploads require administrator"
  ON storage.objects AS RESTRICTIVE FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id <> 'movekit-videos');
DROP POLICY IF EXISTS "MoveKit updates require administrator" ON storage.objects;
CREATE POLICY "MoveKit updates require administrator"
  ON storage.objects AS RESTRICTIVE FOR UPDATE TO anon, authenticated
  USING (bucket_id <> 'movekit-videos') WITH CHECK (bucket_id <> 'movekit-videos');
DROP POLICY IF EXISTS "MoveKit deletes require administrator" ON storage.objects;
CREATE POLICY "MoveKit deletes require administrator"
  ON storage.objects AS RESTRICTIVE FOR DELETE TO anon, authenticated
  USING (bucket_id <> 'movekit-videos');

-- The service-role uploader bypasses RLS; ordinary users only receive read access.
COMMIT;
