#!/usr/bin/env node
/** Single reviewed migration only. Default is read-only; --apply is explicit. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { coachingAdmin } = require('./lib/workoutCoachingAdmin.cjs');

const ROOT = path.resolve(__dirname, '..');
const VERSION = '202611270003';
const NAME = 'guided_workout_trial_completions';
const SOURCE = path.join(ROOT, `supabase/migrations/${VERSION}_${NAME}.sql`);
const REPORT = path.join(ROOT, 'output/guided-workout-trial-migration-verification.json');
const TABLE = 'public.guided_workout_trial_completions';
const ACTIVITY = 'public.guided_workout_trial_has_activity(jsonb)';
const TRIGGER_FUNCTION = 'public.record_guided_workout_trial_completion()';
const report = { migrationVersion: VERSION, migrationName: NAME, preflightPassed: false,
  transactionSupportVerified: false, migrationApplied: false, migrationRegistered: false,
  metadataVerified: false, permissionsVerified: false, exactFunctionSourceVerified: false,
  backfillConsistent: false };
let phase = 'argument validation';

function check(condition) { if (!condition) throw new Error('Deployment check failed.'); }
function literal(value) { return `'${value.replace(/'/g, "''")}'`; }
function one(rows) { check(Array.isArray(rows) && rows.length === 1); return rows[0]; }
function body(source, name) {
  const start = source.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  check(start >= 0);
  const rest = source.slice(start);
  const match = rest.match(/AS \$function\$([\s\S]*?)\$function\$;/);
  check(match);
  return match[1];
}

async function state(admin, source) {
  const row = one(await admin.query(`SELECT
    to_regclass('public.account_records') IS NOT NULL AS account_table,
    to_regclass('auth.users') IS NOT NULL AS auth_table,
    to_regprocedure('auth.uid()') IS NOT NULL AS auth_uid,
    to_regprocedure('pg_catalog.jsonb_path_exists(jsonb,jsonpath,jsonb,boolean)') IS NOT NULL AS jsonpath,
    EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') AS authenticated_role,
    EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') AS anon_role,
    (SELECT count(*)=4 FROM pg_attribute WHERE attrelid=to_regclass('public.account_records') AND NOT attisdropped
      AND (attname,atttypid) IN (('user_id','uuid'::regtype),('kind','text'::regtype),('id','text'::regtype),('value','jsonb'::regtype))) AS account_shape,
    to_regclass('${TABLE}') IS NOT NULL AS ledger_table,
    (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public'
      AND p.proname IN ('guided_workout_trial_has_activity','record_guided_workout_trial_completion')) AS function_count,
    (SELECT count(*) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND t.tgname='record_guided_workout_trial_completion' AND NOT t.tgisinternal) AS trigger_count,
    (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND policyname='guided_workout_trial_owner_read') AS policy_count,
    (SELECT coalesce(json_agg(json_build_object('version',version,'name',name,'statements',statements)),'[]'::json)
      FROM supabase_migrations.schema_migrations WHERE version='${VERSION}' OR name='${NAME}') AS registrations;`));
  check(row.account_table && row.auth_table && row.auth_uid && row.jsonpath
    && row.authenticated_role && row.anon_role && row.account_shape);
  check(Array.isArray(row.registrations));
  const absent = !row.ledger_table && row.function_count === 0 && row.trigger_count === 0
    && row.policy_count === 0 && row.registrations.length === 0;
  const entry = row.registrations[0];
  const present = row.ledger_table && row.function_count === 2 && row.trigger_count === 1
    && row.policy_count === 1 && row.registrations.length === 1 && entry.version === VERSION && entry.name === NAME
    && Array.isArray(entry.statements) && entry.statements.length === 1 && entry.statements[0] === source;
  check(absent || present);
  return present;
}

async function verify(admin, source) {
  check(await state(admin, source));
  report.migrationRegistered = true;
  const row = one(await admin.query(`SELECT
    (SELECT relrowsecurity FROM pg_class WHERE oid='${TABLE}'::regclass) AS ledger_rls,
    (SELECT count(*)=3 AND bool_and(attnotnull) FROM pg_attribute WHERE attrelid='${TABLE}'::regclass
      AND attnum>0 AND NOT attisdropped) AS ledger_columns_not_null,
    (SELECT count(*)=3 FROM pg_attribute WHERE attrelid='${TABLE}'::regclass AND NOT attisdropped AND
      (attname,atttypid) IN (('user_id','uuid'::regtype),('session_id','text'::regtype),('completed_at','timestamptz'::regtype))) AS ledger_column_types,
    (SELECT pg_get_expr(adbin,adrelid)='now()' FROM pg_attrdef d JOIN pg_attribute a ON a.attrelid=d.adrelid AND a.attnum=d.adnum
      WHERE d.adrelid='${TABLE}'::regclass AND a.attname='completed_at') AS timestamp_default,
    (SELECT count(*)=1 AND bool_and(pg_get_constraintdef(oid)='PRIMARY KEY (user_id, session_id)')
      FROM pg_constraint WHERE conrelid='${TABLE}'::regclass AND contype='p') AS primary_key,
    (SELECT count(*)=1 AND bool_and(confrelid='auth.users'::regclass AND confdeltype='c'
      AND pg_get_constraintdef(oid)='FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE')
      FROM pg_constraint WHERE conrelid='${TABLE}'::regclass AND contype='f') AS owner_cascade,
    (SELECT count(*)=1 AND bool_and(polcmd='r' AND polpermissive AND polwithcheck IS NULL
      AND polroles=ARRAY[(SELECT oid FROM pg_roles WHERE rolname='authenticated')]::oid[])
      FROM pg_policy WHERE polrelid='${TABLE}'::regclass) AS single_owner_policy,
    (SELECT pg_get_expr(polqual,polrelid) FROM pg_policy WHERE polrelid='${TABLE}'::regclass) AS owner_expression,
    has_table_privilege('anon','${TABLE}','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS anon_table_access,
    has_table_privilege('authenticated','${TABLE}','SELECT') AS owner_read,
    has_table_privilege('authenticated','${TABLE}','INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS owner_write,
    EXISTS(SELECT 1 FROM pg_class c CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a
      WHERE c.oid='${TABLE}'::regclass AND a.grantee=0) AS public_table_access,
    (SELECT NOT prosecdef AND provolatile='i' AND proconfig=ARRAY['search_path=""']
      AND prorettype='boolean'::regtype FROM pg_proc WHERE oid='${ACTIVITY}'::regprocedure) AS activity_attributes,
    (SELECT prosecdef AND proconfig=ARRAY['search_path=""'] AND prorettype='trigger'::regtype
      FROM pg_proc WHERE oid='${TRIGGER_FUNCTION}'::regprocedure) AS trigger_function_attributes,
    (SELECT prosrc FROM pg_proc WHERE oid='${ACTIVITY}'::regprocedure) AS activity_source,
    (SELECT prosrc FROM pg_proc WHERE oid='${TRIGGER_FUNCTION}'::regprocedure) AS trigger_source,
    has_function_privilege('anon','${ACTIVITY}','EXECUTE') OR has_function_privilege('authenticated','${ACTIVITY}','EXECUTE')
      OR has_function_privilege('anon','${TRIGGER_FUNCTION}','EXECUTE') OR has_function_privilege('authenticated','${TRIGGER_FUNCTION}','EXECUTE') AS client_function_access,
    (SELECT count(*)=1 AND bool_and(tgfoid='${TRIGGER_FUNCTION}'::regprocedure AND tgtype=21 AND tgenabled='O'
      AND tgnargs=0 AND tgqual IS NULL) FROM pg_trigger WHERE tgrelid='public.account_records'::regclass
      AND tgname='record_guided_workout_trial_completion' AND NOT tgisinternal) AS trigger_shape;`));
  check(row.ledger_rls && row.ledger_columns_not_null && row.ledger_column_types && row.timestamp_default
    && row.primary_key && row.owner_cascade && row.single_owner_policy && row.activity_attributes
    && row.trigger_function_attributes && row.trigger_shape);
  check(row.owner_expression?.replace(/\s/g, '') === '(user_id=(SELECTauth.uid()ASuid))');
  report.metadataVerified = true;
  check(row.anon_table_access === false && row.owner_read === true && row.owner_write === false
    && row.public_table_access === false && row.client_function_access === false);
  report.permissionsVerified = true;
  check(row.activity_source === body(source, 'guided_workout_trial_has_activity')
    && row.trigger_source === body(source, 'record_guided_workout_trial_completion'));
  report.exactFunctionSourceVerified = true;
  const counts = one(await admin.query(`WITH qualifying AS (
    SELECT user_id,id FROM public.account_records WHERE kind='workout_session' AND value->>'status'='completed'
      AND public.guided_workout_trial_has_activity(value)
    ) SELECT (SELECT count(*) FROM ${TABLE}) AS ledger_rows,
      (SELECT count(*) FROM qualifying) AS retained_qualifying_sessions,
      (SELECT count(*) FROM qualifying q WHERE NOT EXISTS(SELECT 1 FROM ${TABLE} l WHERE l.user_id=q.user_id AND l.session_id=q.id)) AS missing_ledger_rows;`));
  check(counts.missing_ledger_rows === 0 && counts.ledger_rows >= counts.retained_qualifying_sessions);
  report.backfillConsistent = true;
  report.backfillCounts = counts;
}

async function main() {
  const flags = process.argv.slice(2);
  check(flags.length <= 1 && flags.every(flag => flag === '--apply'));
  const source = fs.readFileSync(SOURCE, 'utf8');
  check(/^BEGIN;\s/.test(source) && /\bCOMMIT;\s*$/.test(source));
  report.sourceSha256 = crypto.createHash('sha256').update(source).digest('hex');
  phase = 'linked project identity validation';
  const admin = await coachingAdmin();
  phase = 'read-only migration preflight';
  const present = await state(admin, source);
  phase = 'management read-only transaction verification';
  check(one(await admin.query("BEGIN READ ONLY; SELECT current_setting('transaction_read_only')='on' AS read_only; ROLLBACK;")).read_only === true);
  report.transactionSupportVerified = true;
  report.preflightPassed = true;
  if (present) {
    phase = 'existing exact migration verification';
    await verify(admin, source);
  } else if (flags.includes('--apply')) {
    phase = 'single reviewed migration transaction';
    const guard = `BEGIN;
      SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='20s';
      SELECT pg_advisory_xact_lock(hashtext('spicestrong:guided-workout-trial:${VERSION}'));
      DO $state_guard$ BEGIN
        IF to_regclass('${TABLE}') IS NOT NULL
          OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public'
            AND p.proname IN ('guided_workout_trial_has_activity','record_guided_workout_trial_completion'))
          OR EXISTS(SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE n.nspname='public' AND t.tgname='record_guided_workout_trial_completion' AND NOT t.tgisinternal)
          OR EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND policyname='guided_workout_trial_owner_read')
          OR EXISTS(SELECT 1 FROM supabase_migrations.schema_migrations WHERE version='${VERSION}' OR name='${NAME}')
        THEN RAISE EXCEPTION 'Migration state changed; no changes committed.'; END IF;
      END $state_guard$;`;
    const transaction = source.replace(/^BEGIN;/, guard).replace(/\bCOMMIT;\s*$/,
      `INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES ('${VERSION}','${NAME}',ARRAY[${literal(source)}]);\nCOMMIT;`);
    await admin.query(transaction);
    report.migrationApplied = true;
    phase = 'read-only migration verification';
    await verify(admin, source);
  }
  phase = 'complete';
}

main().catch(() => {
  report.failed = true;
  process.exitCode = 1;
  console.error(`Stopped during ${phase}. No provider error payloads or credentials were printed.`);
}).finally(() => {
  report.phase = phase;
  report.recordedAt = new Date().toISOString();
  fs.writeFileSync(REPORT, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
});
