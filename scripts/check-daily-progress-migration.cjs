// All schema and synthetic records are rolled back. Never reads customer data.
const fs=require('node:fs');
const {coachingAdmin}=require('./lib/workoutCoachingAdmin.cjs');
(async()=>{
 const schema=fs.readFileSync('supabase/migrations/202612040001_daily_progress_summaries.sql','utf8').replace(/^begin;/,'').replace(/commit;\s*$/,'');
 const checks=`
 DO $test$
 declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); amount numeric; n integer;
 begin
 insert into auth.users(id) values(a),(b);
 perform set_config('request.jwt.claim.sub',a::text,true);
 insert into public.account_records(user_id,kind,id,day,value,nutrition,consumption)
 values(a,'meal','test','2026-12-02','{}','{"calories":100,"proteinG":20,"carbsG":3,"fatG":1}','consumed');
 select (nutrition->>'calories')::numeric into amount from public.read_daily_progress('2026-12-01','2026-12-04','America/Los_Angeles') where day='2026-12-02';
 if amount<>100 then raise exception 'Backfill mismatch';end if;
 update public.account_records set nutrition='{"calories":250,"proteinG":30,"carbsG":10,"fatG":4}' where user_id=a and id='test';
 select (nutrition->>'calories')::numeric into amount from public.daily_progress_summaries where user_id=a and day='2026-12-02';
 if amount<>250 then raise exception 'Edit mismatch';end if;
 update public.account_records set day='2026-12-03' where user_id=a and id='test';
 select (nutrition->>'calories')::numeric into amount from public.daily_progress_summaries where user_id=a and day='2026-12-02';
 if amount<>0 then raise exception 'Old day still counted';end if;
 select (nutrition->>'calories')::numeric into amount from public.daily_progress_summaries where user_id=a and day='2026-12-03';
 if amount<>250 then raise exception 'New day missing';end if;
 update public.account_records set consumption='planned' where user_id=a and id='test';
 select (nutrition->>'calories')::numeric into amount from public.daily_progress_summaries where user_id=a and day='2026-12-03';
 if amount<>0 then raise exception 'Planned meal counted';end if;
 delete from public.account_records where user_id=a and id='test';
 insert into public.account_records(user_id,kind,id,day,value,nutrition,consumption) values(a,'meal','missing','2026-12-03','{}','{"calories":"unknown"}','consumed');
 select (nutrition->>'missingSnapshots')::integer into n from public.daily_progress_summaries where user_id=a and day='2026-12-03';
 if n<>1 then raise exception 'Missing nutrition was treated as complete';end if;
 insert into public.account_records(user_id,kind,id,day,value) values(a,'workout_session','workout','2026-12-03','{"status":"completed","startedAt":"2026-12-04T07:30:00Z","finishedAt":"2026-12-04T08:30:00Z"}');
 select jsonb_array_length(workouts) into n from public.daily_progress_summaries where user_id=a and day='2026-12-04';
 if n<>1 then raise exception 'Overnight workout date mismatch';end if;
 insert into public.account_records(user_id,kind,id,day,value) values(a,'measurements','weight','2026-12-03','{"weightKg":80}'),(a,'measurements','waist','2026-12-03','{"waistCm":90}');
 select jsonb_array_length(measurements) into n from public.daily_progress_summaries where user_id=a and day='2026-12-03';
 if n<>2 then raise exception 'Body readings lost';end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 select count(*) into n from public.read_daily_progress('2026-12-01','2026-12-04','America/Los_Angeles');
 if n<>0 then raise exception 'Cross-account report leak';end if;
 delete from auth.users where id=a;
 select count(*) into n from public.daily_progress_summaries where user_id=a;
 if n<>0 then raise exception 'Deleted account summary remained';end if;
 end;$test$;
 ROLLBACK;`;
 const admin=await coachingAdmin();await admin.query('BEGIN;\n'+(process.argv.includes('--deployed')?'':schema)+checks);
 console.log('PASS: backfill, edit, date move, planned exclusion, deletion path, overnight timezone, multiple body readings, and account isolation. All changes rolled back.');
})().catch(e=>{console.error(e.message);process.exitCode=1});
