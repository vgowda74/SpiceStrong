-- Apply in SpiceStrong only. This does not grant access merely because a client claims an email.
BEGIN;
CREATE TABLE IF NOT EXISTS public.spicestrong_super_admins (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.spicestrong_super_admins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.spicestrong_super_admins FROM anon, authenticated;

-- Bootstrap only an existing, verified account. If Google and Apple are separate identities,
-- only the account with this verified email is granted access.
INSERT INTO public.spicestrong_super_admins(user_id)
SELECT id FROM auth.users WHERE lower(email) = 'vgowda@gmail.com' AND email_confirmed_at IS NOT NULL
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.spicestrong_is_super_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.spicestrong_super_admins a JOIN auth.users u ON u.id = a.user_id
    WHERE a.user_id = auth.uid() AND lower(u.email) = 'vgowda@gmail.com'
      AND u.email_confirmed_at IS NOT NULL
  );
$$;
REVOKE ALL ON FUNCTION public.spicestrong_is_super_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.spicestrong_is_super_admin() TO anon, authenticated;

CREATE TABLE IF NOT EXISTS public.spicestrong_recipe_corrections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipe_id TEXT NOT NULL,
  step_index INTEGER NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id),
  issue TEXT NOT NULL,
  previous_step JSONB NOT NULL,
  corrected_step JSONB NOT NULL,
  previous_image_url TEXT,
  corrected_image_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.spicestrong_recipe_corrections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.spicestrong_recipe_corrections FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.spicestrong_admin_apply_step_correction(
  p_recipe_id TEXT, p_step_index INTEGER, p_expected_step JSONB,
  p_corrected_step JSONB, p_image_url TEXT, p_issue TEXT
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  old_steps JSONB;
  old_image TEXT;
  shared_recipe BOOLEAN;
BEGIN
  IF NOT public.spicestrong_is_super_admin() THEN
    RAISE EXCEPTION 'Super-admin account required' USING ERRCODE = '42501';
  END IF;
  IF p_step_index IS NULL OR p_step_index < 0 OR p_issue IS NULL OR length(trim(p_issue)) NOT BETWEEN 1 AND 3000
    OR jsonb_typeof(p_corrected_step) IS DISTINCT FROM 'object'
    OR length(trim(coalesce(p_corrected_step->>'description', ''))) = 0
    OR length(trim(coalesce(p_corrected_step->>'title', ''))) = 0 THEN
    RAISE EXCEPTION 'Invalid step correction';
  END IF;
  SELECT steps::jsonb, (source = 'curated' OR is_published = true) INTO old_steps, shared_recipe FROM public.recipes WHERE id = p_recipe_id FOR UPDATE;
  IF shared_recipe IS NOT TRUE THEN
    RAISE EXCEPTION 'This correction tool is only for shared public recipes.';
  END IF;
  IF old_steps IS NULL OR p_step_index >= jsonb_array_length(old_steps) THEN
    RAISE EXCEPTION 'Recipe step not found. Sync the recipe to Supabase first.';
  END IF;
  IF (old_steps->p_step_index) IS DISTINCT FROM p_expected_step THEN
    RAISE EXCEPTION 'This step changed. Reload the recipe before correcting it.';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_corrected_step) AS key
    WHERE key NOT IN ('title','description','tip','timerMinutes','ingredientsUsed','cookingMethod','emoji','imagePrompt','photoUri','photoStorageUrl')
      AND (p_corrected_step->key) IS DISTINCT FROM (p_expected_step->key)) THEN
    RAISE EXCEPTION 'Unsupported step field';
  END IF;
  SELECT storage_url INTO old_image FROM public.recipe_images
    WHERE recipe_id = p_recipe_id AND image_type = 'step' AND step_index = p_step_index LIMIT 1;
  -- Replacement image must be a newly uploaded object in the protected correction folder.
  IF p_image_url IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM storage.objects WHERE bucket_id = 'recipe-images'
      AND name LIKE 'admin-corrections/' || p_recipe_id || '/%'
      AND p_image_url LIKE 'https://%/storage/v1/object/public/recipe-images/' || name
  ) THEN RAISE EXCEPTION 'Upload the replacement image to the correction folder first.'; END IF;

  UPDATE public.recipes SET steps = jsonb_set(old_steps, ARRAY[p_step_index::text], p_corrected_step), updated_at = now()
    WHERE id = p_recipe_id;
  IF p_image_url IS NOT NULL THEN
    DELETE FROM public.recipe_images WHERE recipe_id = p_recipe_id AND image_type = 'step' AND step_index = p_step_index;
    INSERT INTO public.recipe_images(recipe_id,image_type,step_index,storage_url)
      VALUES(p_recipe_id,'step',p_step_index,p_image_url);
  END IF;
  INSERT INTO public.spicestrong_recipe_corrections(recipe_id,step_index,user_id,issue,previous_step,corrected_step,previous_image_url,corrected_image_url)
    VALUES(p_recipe_id,p_step_index,auth.uid(),p_issue,old_steps->p_step_index,p_corrected_step,old_image,coalesce(p_image_url,old_image));
  RETURN p_corrected_step;
END;
$$;
REVOKE ALL ON FUNCTION public.spicestrong_admin_apply_step_correction(TEXT,INTEGER,JSONB,JSONB,TEXT,TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.spicestrong_admin_apply_step_correction(TEXT,INTEGER,JSONB,JSONB,TEXT,TEXT) TO authenticated;

-- Restrictive policies cannot be bypassed by older permissive bucket policies.
DROP POLICY IF EXISTS "Protect correction uploads" ON storage.objects;
CREATE POLICY "Protect correction uploads" ON storage.objects AS RESTRICTIVE FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id <> 'recipe-images' OR name NOT LIKE 'admin-corrections/%' OR public.spicestrong_is_super_admin());
DROP POLICY IF EXISTS "Super admin correction uploads" ON storage.objects;
CREATE POLICY "Super admin correction uploads" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'recipe-images' AND name LIKE 'admin-corrections/%' AND public.spicestrong_is_super_admin());
DROP POLICY IF EXISTS "Protect correction images from overwrite" ON storage.objects;
CREATE POLICY "Protect correction images from overwrite" ON storage.objects AS RESTRICTIVE FOR UPDATE TO anon, authenticated
  USING (bucket_id <> 'recipe-images' OR name NOT LIKE 'admin-corrections/%' OR public.spicestrong_is_super_admin())
  WITH CHECK (bucket_id <> 'recipe-images' OR name NOT LIKE 'admin-corrections/%' OR public.spicestrong_is_super_admin());
DROP POLICY IF EXISTS "Protect correction images from deletion" ON storage.objects;
CREATE POLICY "Protect correction images from deletion" ON storage.objects AS RESTRICTIVE FOR DELETE TO anon, authenticated
  USING (bucket_id <> 'recipe-images' OR name NOT LIKE 'admin-corrections/%' OR public.spicestrong_is_super_admin());

-- Protect shared editorial content even when older permissive policies still exist.
CREATE OR REPLACE FUNCTION public.spicestrong_protected_recipe_id(p_recipe_id TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS(SELECT 1 FROM public.recipes WHERE id = p_recipe_id AND (source = 'curated' OR is_published = true));
$$;
REVOKE ALL ON FUNCTION public.spicestrong_protected_recipe_id(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.spicestrong_protected_recipe_id(TEXT) TO anon, authenticated;
ALTER TABLE public.recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipe_images ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Protect shared recipe edits" ON public.recipes;
CREATE POLICY "Protect shared recipe edits" ON public.recipes AS RESTRICTIVE FOR UPDATE TO anon, authenticated
  USING ((source <> 'curated' AND is_published IS NOT TRUE) OR public.spicestrong_is_super_admin())
  WITH CHECK ((source <> 'curated' AND is_published IS NOT TRUE) OR public.spicestrong_is_super_admin());
DROP POLICY IF EXISTS "Protect shared recipe creation" ON public.recipes;
CREATE POLICY "Protect shared recipe creation" ON public.recipes AS RESTRICTIVE FOR INSERT TO anon, authenticated
  WITH CHECK ((source <> 'curated' AND is_published IS NOT TRUE) OR public.spicestrong_is_super_admin());
DROP POLICY IF EXISTS "Protect shared recipe deletion" ON public.recipes;
CREATE POLICY "Protect shared recipe deletion" ON public.recipes AS RESTRICTIVE FOR DELETE TO anon, authenticated
  USING ((source <> 'curated' AND is_published IS NOT TRUE) OR public.spicestrong_is_super_admin());
DROP POLICY IF EXISTS "Protect shared image insertion" ON public.recipe_images;
CREATE POLICY "Protect shared image insertion" ON public.recipe_images AS RESTRICTIVE FOR INSERT TO anon, authenticated
  WITH CHECK (NOT public.spicestrong_protected_recipe_id(recipe_id) OR public.spicestrong_is_super_admin());
DROP POLICY IF EXISTS "Protect shared image updates" ON public.recipe_images;
CREATE POLICY "Protect shared image updates" ON public.recipe_images AS RESTRICTIVE FOR UPDATE TO anon, authenticated
  USING (NOT public.spicestrong_protected_recipe_id(recipe_id) OR public.spicestrong_is_super_admin())
  WITH CHECK (NOT public.spicestrong_protected_recipe_id(recipe_id) OR public.spicestrong_is_super_admin());
DROP POLICY IF EXISTS "Protect shared image deletion" ON public.recipe_images;
CREATE POLICY "Protect shared image deletion" ON public.recipe_images AS RESTRICTIVE FOR DELETE TO anon, authenticated
  USING (NOT public.spicestrong_protected_recipe_id(recipe_id) OR public.spicestrong_is_super_admin());
DROP POLICY IF EXISTS "Protect shared storage insertion" ON storage.objects;
CREATE POLICY "Protect shared storage insertion" ON storage.objects AS RESTRICTIVE FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id <> 'recipe-images' OR NOT public.spicestrong_protected_recipe_id(split_part(name,'/',1)) OR public.spicestrong_is_super_admin());
DROP POLICY IF EXISTS "Protect shared storage updates" ON storage.objects;
CREATE POLICY "Protect shared storage updates" ON storage.objects AS RESTRICTIVE FOR UPDATE TO anon, authenticated
  USING (bucket_id <> 'recipe-images' OR NOT public.spicestrong_protected_recipe_id(split_part(name,'/',1)) OR public.spicestrong_is_super_admin())
  WITH CHECK (bucket_id <> 'recipe-images' OR NOT public.spicestrong_protected_recipe_id(split_part(name,'/',1)) OR public.spicestrong_is_super_admin());
DROP POLICY IF EXISTS "Protect shared storage deletion" ON storage.objects;
CREATE POLICY "Protect shared storage deletion" ON storage.objects AS RESTRICTIVE FOR DELETE TO anon, authenticated
  USING (bucket_id <> 'recipe-images' OR NOT public.spicestrong_protected_recipe_id(split_part(name,'/',1)) OR public.spicestrong_is_super_admin());

-- Retire spoofable device-ID authorization for legacy editor/publish RPCs.
CREATE OR REPLACE FUNCTION public.spicestrong_admin_update_recipe(
  p_recipe_id TEXT,
  p_admin_device_id TEXT,
  p_payload JSONB
)
RETURNS SETOF public.recipes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  invalid_keys TEXT[];
BEGIN
  IF NOT public.spicestrong_is_super_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  SELECT array_agg(key)
  INTO invalid_keys
  FROM jsonb_object_keys(coalesce(p_payload, '{}'::jsonb)) AS key
  WHERE key NOT IN (
    'source',
    'is_published',
    'is_active',
    'status',
    'name',
    'protein_id',
    'protein_name',
    'protein_emoji',
    'description',
    'chef_tip',
    'meal_type',
    'ingredients',
    'steps',
    'ai_nutrition'
  );

  IF invalid_keys IS NOT NULL THEN
    RAISE EXCEPTION 'Unsupported admin recipe fields: %', array_to_string(invalid_keys, ', ');
  END IF;

  RETURN QUERY
  WITH patch AS (
    SELECT *
    FROM jsonb_populate_record(NULL::public.recipes, coalesce(p_payload, '{}'::jsonb))
  )
  UPDATE public.recipes AS recipe
  SET
    source = CASE WHEN p_payload ? 'source' THEN patch.source ELSE recipe.source END,
    is_published = CASE WHEN p_payload ? 'is_published' THEN patch.is_published ELSE recipe.is_published END,
    is_active = CASE WHEN p_payload ? 'is_active' THEN patch.is_active ELSE recipe.is_active END,
    status = CASE WHEN p_payload ? 'status' THEN patch.status ELSE recipe.status END,
    name = CASE WHEN p_payload ? 'name' THEN patch.name ELSE recipe.name END,
    protein_id = CASE WHEN p_payload ? 'protein_id' THEN patch.protein_id ELSE recipe.protein_id END,
    protein_name = CASE WHEN p_payload ? 'protein_name' THEN patch.protein_name ELSE recipe.protein_name END,
    protein_emoji = CASE WHEN p_payload ? 'protein_emoji' THEN patch.protein_emoji ELSE recipe.protein_emoji END,
    description = CASE WHEN p_payload ? 'description' THEN patch.description ELSE recipe.description END,
    chef_tip = CASE WHEN p_payload ? 'chef_tip' THEN patch.chef_tip ELSE recipe.chef_tip END,
    meal_type = CASE WHEN p_payload ? 'meal_type' THEN patch.meal_type ELSE recipe.meal_type END,
    ingredients = CASE WHEN p_payload ? 'ingredients' THEN patch.ingredients ELSE recipe.ingredients END,
    steps = CASE WHEN p_payload ? 'steps' THEN patch.steps ELSE recipe.steps END,
    ai_nutrition = CASE WHEN p_payload ? 'ai_nutrition' THEN patch.ai_nutrition ELSE recipe.ai_nutrition END,
    updated_at = now()
  FROM patch
  WHERE recipe.id = p_recipe_id
  RETURNING recipe.*;
END;
$$;

REVOKE ALL ON FUNCTION public.spicestrong_admin_update_recipe(TEXT, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.spicestrong_admin_update_recipe(TEXT, TEXT, JSONB) TO authenticated;

CREATE OR REPLACE FUNCTION public.spicestrong_admin_upsert_recipe_image(
  p_recipe_id TEXT,
  p_admin_device_id TEXT,
  p_image_type TEXT,
  p_step_index INTEGER,
  p_storage_url TEXT
)
RETURNS SETOF public.recipe_images
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.spicestrong_is_super_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.recipe_images
  WHERE recipe_id = p_recipe_id
    AND image_type = p_image_type
    AND (
      (p_step_index IS NULL AND step_index IS NULL)
      OR step_index = p_step_index
    );

  RETURN QUERY
  INSERT INTO public.recipe_images (recipe_id, image_type, step_index, storage_url)
  VALUES (p_recipe_id, p_image_type, p_step_index, p_storage_url)
  RETURNING *;
END;
$$;

REVOKE ALL ON FUNCTION public.spicestrong_admin_upsert_recipe_image(TEXT, TEXT, TEXT, INTEGER, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.spicestrong_admin_upsert_recipe_image(TEXT, TEXT, TEXT, INTEGER, TEXT) TO authenticated;


REVOKE ALL ON FUNCTION public.spicestrong_admin_update_recipe(TEXT,TEXT,JSONB) FROM anon;
REVOKE ALL ON FUNCTION public.spicestrong_admin_upsert_recipe_image(TEXT,TEXT,TEXT,INTEGER,TEXT) FROM anon;

NOTIFY pgrst, 'reload schema';
COMMIT;
