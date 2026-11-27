BEGIN;

-- Lifetime usage is independent of editable/deletable workout history.
-- Premium completions are recorded too; premium access bypasses the client gate.
CREATE TABLE IF NOT EXISTS public.guided_workout_trial_completions (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id text NOT NULL,
  completed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, session_id)
);

ALTER TABLE public.guided_workout_trial_completions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.guided_workout_trial_completions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.guided_workout_trial_completions TO authenticated;

DROP POLICY IF EXISTS guided_workout_trial_owner_read ON public.guided_workout_trial_completions;
CREATE POLICY guided_workout_trial_owner_read
  ON public.guided_workout_trial_completions FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- Completion status alone is insufficient: an empty End Workout or skip-all
-- session has no performed activity. completedSets are navigation markers only.
CREATE OR REPLACE FUNCTION public.guided_workout_trial_has_activity(session_value jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
  WITH running_events AS (
    SELECT event ->> 'phase' AS phase,
      CASE WHEN jsonb_typeof(event -> 'at') = 'number'
        THEN (event ->> 'at')::numeric ELSE NULL END AS event_at
    FROM jsonb_array_elements(CASE
      WHEN jsonb_typeof(session_value -> 'runningEvents') = 'array'
        THEN session_value -> 'runningEvents' ELSE '[]'::jsonb END) AS events(event)
  )
  SELECT COALESCE(
    CASE WHEN jsonb_typeof(session_value -> 'results') = 'array'
      THEN jsonb_path_exists(session_value, '$.results[*] ? (@.reps > 0 || @.seconds > 0)')
      ELSE false END
    OR EXISTS (
      SELECT 1
      FROM jsonb_array_elements(CASE
        WHEN jsonb_typeof(session_value -> 'completedExercises') = 'array'
          THEN session_value -> 'completedExercises' ELSE '[]'::jsonb END) AS completed(marker)
      CROSS JOIN jsonb_array_elements(CASE
        WHEN jsonb_typeof(session_value #> '{plan,exercises}') = 'array'
          THEN session_value #> '{plan,exercises}' ELSE '[]'::jsonb END) AS planned(exercise)
      WHERE jsonb_typeof(marker -> 'exerciseId') = 'string'
        AND NULLIF(marker ->> 'exerciseId', '') IS NOT NULL
        AND (marker -> 'skipped' IS NULL OR marker -> 'skipped' = 'false'::jsonb)
        AND exercise ->> 'id' = marker ->> 'exerciseId'
        AND exercise ->> 'stage' IN ('warmup', 'cooldown')
        AND exercise #>> '{guidedRoutine,kind}' = exercise ->> 'stage'
    )
    OR (session_value #>> '{plan,workoutType}' = 'running' AND EXISTS (
      SELECT 1 FROM running_events AS started CROSS JOIN running_events AS finished
      WHERE started.phase IN ('run', 'walk') AND finished.phase = 'finish'
        AND finished.event_at >= started.event_at + 1000
    )), false);
$function$;

REVOKE ALL ON FUNCTION public.guided_workout_trial_has_activity(jsonb) FROM PUBLIC, anon, authenticated;

-- Only the trigger writes this ledger. Its locked search path and qualified
-- table prevent callers from redirecting its elevated write privilege.
CREATE OR REPLACE FUNCTION public.record_guided_workout_trial_completion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  -- App-created strength and running sessions share this record kind. Imported
  -- video tracking uses a different kind and never consumes a guided trial.
  IF NEW.kind = 'workout_session'
    AND NEW.value ->> 'status' = 'completed'
    AND public.guided_workout_trial_has_activity(NEW.value) THEN
    INSERT INTO public.guided_workout_trial_completions (user_id, session_id)
    VALUES (NEW.user_id, NEW.id)
    ON CONFLICT (user_id, session_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.record_guided_workout_trial_completion() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS record_guided_workout_trial_completion ON public.account_records;
CREATE TRIGGER record_guided_workout_trial_completion
  AFTER INSERT OR UPDATE ON public.account_records
  FOR EACH ROW EXECUTE FUNCTION public.record_guided_workout_trial_completion();

-- Backfill only the completed app-guided records that still exist. Earlier
-- deleted history cannot be reconstructed; backfilled timestamps mark this
-- ledger's creation, not an invented historical completion time.
INSERT INTO public.guided_workout_trial_completions (user_id, session_id)
SELECT user_id, id
FROM public.account_records
WHERE kind = 'workout_session'
  AND value ->> 'status' = 'completed'
  AND public.guided_workout_trial_has_activity(value)
ON CONFLICT (user_id, session_id) DO NOTHING;

COMMIT;
