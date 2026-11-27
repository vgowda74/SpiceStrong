BEGIN;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('workout-coaching', 'workout-coaching', false, 5242880, ARRAY['audio/mpeg'])
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'workout-coaching' AND public) THEN
    RAISE EXCEPTION 'Workout coaching bucket must be private';
  END IF;
END $$;

DROP POLICY IF EXISTS "Authenticated users can read workout coaching" ON storage.objects;
CREATE POLICY "Authenticated users can read workout coaching"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'workout-coaching' AND name ~ '^aria-balanced-v3/[a-f0-9]{32}\.mp3$');

DROP POLICY IF EXISTS "Workout coaching requires authentication" ON storage.objects;
CREATE POLICY "Workout coaching requires authentication"
  ON storage.objects AS RESTRICTIVE FOR SELECT TO anon, authenticated
  USING (bucket_id <> 'workout-coaching' OR auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Workout coaching uploads require administrator" ON storage.objects;
CREATE POLICY "Workout coaching uploads require administrator"
  ON storage.objects AS RESTRICTIVE FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id <> 'workout-coaching');
DROP POLICY IF EXISTS "Workout coaching updates require administrator" ON storage.objects;
CREATE POLICY "Workout coaching updates require administrator"
  ON storage.objects AS RESTRICTIVE FOR UPDATE TO anon, authenticated
  USING (bucket_id <> 'workout-coaching') WITH CHECK (bucket_id <> 'workout-coaching');
DROP POLICY IF EXISTS "Workout coaching deletes require administrator" ON storage.objects;
CREATE POLICY "Workout coaching deletes require administrator"
  ON storage.objects AS RESTRICTIVE FOR DELETE TO anon, authenticated
  USING (bucket_id <> 'workout-coaching');

COMMIT;
