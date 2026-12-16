-- Organização das conversas: pastas, fixar, favoritar e arquivar.
-- Rode UMA vez no SQL Editor do Supabase (pode rodar de novo sem problema).

create table if not exists public.thread_folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.thread_folders to authenticated;
grant all on public.thread_folders to service_role;
alter table public.thread_folders enable row level security;
drop policy if exists "own folders" on public.thread_folders;
create policy "own folders" on public.thread_folders for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

alter table public.threads add column if not exists pinned boolean not null default false;
alter table public.threads add column if not exists favorite boolean not null default false;
alter table public.threads add column if not exists archived boolean not null default false;
alter table public.threads add column if not exists folder_id uuid references public.thread_folders(id) on delete set null;
