-- Tokens are write-only to clients. Sending is restricted to a server secret.
create table if not exists public.release_push_tokens (
  token text primary key,
  updated_at timestamptz not null default now()
);
alter table public.release_push_tokens enable row level security;
revoke all on public.release_push_tokens from anon, authenticated;

create or replace function public.register_release_push_token(push_token text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if push_token !~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$' or length(push_token) > 256 then
    raise exception 'Invalid push token';
  end if;
  insert into public.release_push_tokens(token) values(push_token)
  on conflict(token) do update set updated_at = now();
end;
$$;
revoke all on function public.register_release_push_token(text) from public;
grant execute on function public.register_release_push_token(text) to anon, authenticated;

create table if not exists public.release_push_deliveries (
  version text not null,
  token text not null,
  status text not null default 'pending',
  ticket_id text,
  created_at timestamptz not null default now(),
  primary key(version, token)
);
alter table public.release_push_deliveries enable row level security;
revoke all on public.release_push_deliveries from anon, authenticated;
