begin;

-- Civil dates for meals/measurements are preserved. Timestamped workouts are
-- grouped in the report's selected device time zone, including DST boundaries.
create table public.progress_summary_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  timezone text not null,
  version integer not null default 2
);
create table public.daily_progress_summaries (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  nutrition jsonb not null,
  workouts jsonb not null,
  videos jsonb not null,
  measurements jsonb not null,
  updated_at timestamptz not null default now(),
  primary key(user_id, day)
);
alter table public.progress_summary_accounts enable row level security;
alter table public.daily_progress_summaries enable row level security;
revoke all on public.progress_summary_accounts, public.daily_progress_summaries from public, anon, authenticated;
grant select on public.daily_progress_summaries to authenticated;
create policy progress_summary_owner on public.daily_progress_summaries for select to authenticated using(user_id = (select auth.uid()));

create function public.progress_number(payload jsonb, field text)
returns numeric language sql immutable set search_path = '' as $$
 select case when jsonb_typeof(payload -> field) = 'number' then (payload ->> field)::numeric else 0 end
$$;

create function public.progress_record_day(record_kind text, record_day date, payload jsonb, zone text)
returns date language plpgsql stable set search_path = '' as $$
declare stamp text;
begin
 if record_kind = 'workout_session' then
   stamp := coalesce(payload->>'finishedAt', payload->>'startedAt');
   begin return (stamp::timestamptz at time zone zone)::date;
   exception when invalid_datetime_format or datetime_field_overflow then return record_day; end;
 end if;
 return record_day;
end;
$$;

create function public.progress_workout_snapshot(payload jsonb)
returns jsonb language sql immutable set search_path = '' as $$
 select jsonb_build_object('id',payload->'id','version',payload->'version',
  'startedAt',payload->'startedAt','finishedAt',payload->'finishedAt','status',payload->'status',
  'healthMetrics',payload->'healthMetrics','results',coalesce(payload->'results','[]'::jsonb),
  'plan',jsonb_build_object('workoutType',payload->'plan'->'workoutType',
   'exercises',coalesce((select jsonb_agg(jsonb_build_object('id',e->'id','name',e->'name',
    'equipment',e->'equipment','libraryId',e->'libraryId','stage',e->'stage'))
    from jsonb_array_elements(case when jsonb_typeof(payload->'plan'->'exercises')='array'
     then payload->'plan'->'exercises' else '[]'::jsonb end) e),'[]'::jsonb)))
$$;

create function public.rebuild_progress_day(owner_id uuid, target_day date, zone text)
returns void language plpgsql security definer set search_path = '' as $$
begin
 if target_day is null then return; end if;
 insert into public.daily_progress_summaries(user_id,day,nutrition,workouts,videos,measurements,updated_at)
 select owner_id,target_day,
 jsonb_build_object(
  'consumedEntries',count(*) filter(where r.kind='meal' and coalesce(r.consumption,r.value->>'consumptionStatus')='consumed'),
  'calories',coalesce(sum(public.progress_number(r.nutrition,'calories')) filter(where r.kind='meal' and coalesce(r.consumption,r.value->>'consumptionStatus')='consumed'),0),
  'proteinG',coalesce(sum(public.progress_number(r.nutrition,'proteinG')) filter(where r.kind='meal' and coalesce(r.consumption,r.value->>'consumptionStatus')='consumed'),0),
  'carbsG',coalesce(sum(public.progress_number(r.nutrition,'carbsG')) filter(where r.kind='meal' and coalesce(r.consumption,r.value->>'consumptionStatus')='consumed'),0),
  'fatG',coalesce(sum(public.progress_number(r.nutrition,'fatG')) filter(where r.kind='meal' and coalesce(r.consumption,r.value->>'consumptionStatus')='consumed'),0),
  'missingSnapshots',count(*) filter(where r.kind='meal' and coalesce(r.consumption,r.value->>'consumptionStatus')='consumed' and (
    jsonb_typeof(r.nutrition->'calories') is distinct from 'number' or jsonb_typeof(r.nutrition->'proteinG') is distinct from 'number'
    or jsonb_typeof(r.nutrition->'carbsG') is distinct from 'number' or jsonb_typeof(r.nutrition->'fatG') is distinct from 'number'))
 ),
 -- Detailed training points and individual body readings remain available for
 -- existing drill-down charts; they must never be replaced by summed weights.
 coalesce(jsonb_agg(public.progress_workout_snapshot(r.value) order by r.id) filter(where r.kind='workout_session' and r.value->>'status' in ('completed','incomplete')), '[]'::jsonb),
 coalesce(jsonb_agg(jsonb_build_object('id',r.id,'day',r.day,'value',r.value) order by r.id) filter(where r.kind='workout_video_completion'), '[]'::jsonb),
 coalesce(jsonb_agg(r.value order by r.id) filter(where r.kind='measurements'), '[]'::jsonb),now()
 from public.account_records r where r.user_id=owner_id
 and r.kind in ('meal','workout_session','workout_video_completion','measurements')
 and public.progress_record_day(r.kind,r.day,r.value,zone)=target_day
 on conflict(user_id,day) do update set nutrition=excluded.nutrition,workouts=excluded.workouts,
 videos=excluded.videos,measurements=excluded.measurements,updated_at=excluded.updated_at;
end;
$$;

create function public.refresh_changed_progress_day()
returns trigger language plpgsql security definer set search_path = '' as $$
declare owner_id uuid; zone text; old_day date; new_day date;
begin
 if (TG_OP='INSERT' and NEW.kind not in ('meal','workout_session','workout_video_completion','measurements'))
 or (TG_OP='DELETE' and OLD.kind not in ('meal','workout_session','workout_video_completion','measurements'))
 or (TG_OP='UPDATE' and OLD.kind not in ('meal','workout_session','workout_video_completion','measurements') and NEW.kind not in ('meal','workout_session','workout_video_completion','measurements')) then return null; end if;
 if TG_OP='UPDATE' and NEW.kind='workout_session' and NEW.value->>'status'='active' and OLD.value->>'status'='active' then return null; end if;
 owner_id := case when TG_OP='DELETE' then OLD.user_id else NEW.user_id end;
 -- Account deletion cascades through records; never recreate its summaries.
 if not exists(select 1 from auth.users u where u.id=owner_id) then return null; end if;
 select a.timezone into zone from public.progress_summary_accounts a where a.user_id=owner_id;
 -- Accounts are backfilled on their first report read, not on every save.
 if zone is null then return null; end if;
 perform pg_advisory_xact_lock(hashtextextended(owner_id::text || ':progress',0));
 if TG_OP <> 'INSERT' then old_day := public.progress_record_day(OLD.kind,OLD.day,OLD.value,zone); end if;
 if TG_OP <> 'DELETE' then new_day := public.progress_record_day(NEW.kind,NEW.day,NEW.value,zone); end if;
 perform public.rebuild_progress_day(owner_id,old_day,zone);
 if new_day is distinct from old_day then perform public.rebuild_progress_day(owner_id,new_day,zone); end if;
 return null;
end;
$$;
create trigger refresh_daily_progress after insert or update or delete on public.account_records
for each row execute function public.refresh_changed_progress_day();

create function public.read_daily_progress(from_day date, through_day date, report_timezone text)
returns setof public.daily_progress_summaries language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := auth.uid(); previous_zone text; previous_version integer; target_day date;
begin
 if owner_id is null then raise exception 'Sign in to read progress'; end if;
 if from_day is null or through_day is null or from_day > through_day then raise exception 'Invalid report dates'; end if;
 if not exists(select 1 from pg_catalog.pg_timezone_names where name=report_timezone) then raise exception 'Invalid report time zone'; end if;
 perform pg_advisory_xact_lock(hashtextextended(owner_id::text || ':progress',0));
 select a.timezone,a.version into previous_zone,previous_version from public.progress_summary_accounts a where a.user_id=owner_id;
 if previous_zone is distinct from report_timezone or previous_version is distinct from 2 then
  delete from public.daily_progress_summaries where user_id=owner_id;
  insert into public.progress_summary_accounts(user_id,timezone,version) values(owner_id,report_timezone,2)
   on conflict(user_id) do update set timezone=excluded.timezone,version=excluded.version;
  for target_day in select distinct public.progress_record_day(r.kind,r.day,r.value,report_timezone)
   from public.account_records r where r.user_id=owner_id and r.kind in ('meal','workout_session','workout_video_completion','measurements')
  loop perform public.rebuild_progress_day(owner_id,target_day,report_timezone); end loop;
 end if;
 return query select s.* from public.daily_progress_summaries s where s.user_id=owner_id and s.day between from_day and through_day order by s.day;
end;
$$;
revoke all on function public.progress_number(jsonb,text), public.progress_record_day(text,date,jsonb,text), public.progress_workout_snapshot(jsonb), public.rebuild_progress_day(uuid,date,text), public.refresh_changed_progress_day(), public.read_daily_progress(date,date,text) from public, anon, authenticated;
grant execute on function public.read_daily_progress(date,date,text) to authenticated;
commit;
