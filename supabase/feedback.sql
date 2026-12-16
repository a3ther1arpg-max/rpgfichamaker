-- Feedback da página inicial: qualquer visitante envia; só o dono do projeto lê
-- (Supabase → Table Editor → feedback). Rode UMA vez no SQL Editor.

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  name text check (char_length(name) <= 80),
  kind text not null default 'sugestao' check (kind in ('sugestao', 'bug', 'elogio', 'outro')),
  message text not null check (char_length(message) between 3 and 2000),
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.feedback enable row level security;
grant insert on public.feedback to anon, authenticated;
grant all on public.feedback to service_role;

drop policy if exists "anyone can send feedback" on public.feedback;
create policy "anyone can send feedback" on public.feedback for insert to anon, authenticated
  with check (user_id is null or user_id = auth.uid());
