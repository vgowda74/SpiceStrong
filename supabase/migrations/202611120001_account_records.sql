begin;

create table if not exists public.account_records (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  id text not null,
  day date,
  value jsonb not null,
  nutrition jsonb,
  consumption text check (consumption in ('planned', 'consumed')),
  primary key (user_id, kind, id)
);
create index if not exists account_records_day on public.account_records (user_id, kind, day, id);
alter table public.account_records enable row level security;
revoke all on public.account_records from public, anon;
grant select, insert, update, delete on public.account_records to authenticated;
drop policy if exists account_owner on public.account_records;
create policy account_owner on public.account_records to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

insert into storage.buckets (id, name, public)
values ('account-food-images', 'account-food-images', false) on conflict (id) do nothing;
drop policy if exists account_food_images on storage.objects;
create policy account_food_images on storage.objects to authenticated
  using (bucket_id = 'account-food-images' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'account-food-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
-- Policies for shared recipe photos must never expose another account's folder.
drop policy if exists account_food_image_owner_only on storage.objects;
create policy account_food_image_owner_only on storage.objects as restrictive for all to public
  using (bucket_id <> 'account-food-images' or (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id <> 'account-food-images' or (storage.foldername(name))[1] = (select auth.uid())::text);

-- Serialize reservations across devices. Premium callers do not consume free days.
create or replace function public.reserve_tracker_day(tracker_date date)
returns void language plpgsql security invoker set search_path = '' as $$
declare owner_id uuid := auth.uid();
begin
  if owner_id is null or tracker_date is null then raise exception 'Sign in to use Cal Tracker.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(owner_id::text, 0));
  if exists (select 1 from public.account_records where user_id = owner_id and kind = 'tracker_day' and id = tracker_date::text) then return; end if;
  if (select count(*) from public.account_records where user_id = owner_id and kind = 'tracker_day') >= 5 then
    raise exception 'Your 5 free Cal Tracker days have been used. Upgrade to Pro for unlimited tracking days.';
  end if;
  insert into public.account_records(user_id,kind,id,day,value) values(owner_id,'tracker_day',tracker_date::text,tracker_date,'true');
end;
$$;
revoke all on function public.reserve_tracker_day(date) from public, anon;
grant execute on function public.reserve_tracker_day(date) to authenticated;

-- Two phones adding water should add both amounts to the day's total.
create or replace function public.add_tracker_water(tracker_date date, amount_ml numeric)
returns numeric language plpgsql security invoker set search_path = '' as $$
declare total numeric;
begin
  if auth.uid() is null or tracker_date is null or not (amount_ml > 0 and amount_ml <= 10000) or amount_ml is null then
    raise exception 'Invalid water entry.';
  end if;
  insert into public.account_records as r(user_id,kind,id,day,value)
    values(auth.uid(),'water',tracker_date::text,tracker_date,to_jsonb(amount_ml))
    on conflict (user_id,kind,id) do update set value = to_jsonb((r.value #>> '{}')::numeric + amount_ml)
    returning (value #>> '{}')::numeric into total;
  return total;
end;
$$;
revoke all on function public.add_tracker_water(date,numeric) from public, anon;
grant execute on function public.add_tracker_water(date,numeric) to authenticated;
commit;
