create table if not exists public.app_secrets (key text primary key, value text not null);
revoke all on public.app_secrets from public, anon, authenticated;
grant all on public.app_secrets to service_role;
alter table public.app_secrets enable row level security;
create extension if not exists pg_cron;
create extension if not exists pg_net;