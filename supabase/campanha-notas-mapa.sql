-- Campanha: esconder jogadores, bloco de notas e mapa mental.
-- Rode uma vez no SQL Editor do Supabase (depois de campanhas.sql). Pode rodar de novo sem problema.

-- 1) Mestre esconde os jogadores e personagens uns dos outros
alter table public.campaigns add column if not exists hide_players boolean not null default false;

create or replace function public.campaign_hides_players(_campaign uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select hide_players from public.campaigns where id = _campaign), false)
$$;

-- Cada um sempre vê a própria linha e o mestre; os outros jogadores só quando não estão escondidos
drop policy if exists "members read members" on public.campaign_members;
create policy "members read members" on public.campaign_members for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_campaign_gm(campaign_id, auth.uid())
    or (public.is_campaign_member(campaign_id, auth.uid())
        and (role = 'gm' or not public.campaign_hides_players(campaign_id)))
  );

-- Fichas da campanha: com jogadores escondidos, só o mestre vê as fichas dos outros
create or replace function public.campaign_character_access(_character uuid, _uid uuid, _edit boolean)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.campaign_members m
    where m.character_id = _character
      and (case
        when _edit then public.is_campaign_gm(m.campaign_id, _uid)
        else public.is_campaign_gm(m.campaign_id, _uid)
          or (public.is_campaign_member(m.campaign_id, _uid) and not public.campaign_hides_players(m.campaign_id))
      end)
  )
$$;

-- 2) Bloco de notas: páginas do mestre; "shared" mostra a página aos jogadores (só leitura)
create table if not exists public.campaign_notes (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  title text not null default 'Sem título',
  content text not null default '',
  shared boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists campaign_notes_campaign_idx on public.campaign_notes(campaign_id);

-- 3) Mapa mental: cartões, ligações e áreas guardados em data (formato do editor)
create table if not exists public.campaign_boards (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  name text not null default 'Novo mapa',
  data jsonb not null default '{}',
  shared boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists campaign_boards_campaign_idx on public.campaign_boards(campaign_id);

grant select, insert, update, delete on public.campaign_notes, public.campaign_boards to authenticated;
grant all on public.campaign_notes, public.campaign_boards to service_role;
alter table public.campaign_notes enable row level security;
alter table public.campaign_boards enable row level security;

drop policy if exists "gm notes" on public.campaign_notes;
create policy "gm notes" on public.campaign_notes for all to authenticated
  using (public.is_campaign_gm(campaign_id, auth.uid())) with check (public.is_campaign_gm(campaign_id, auth.uid()));
drop policy if exists "players read shared notes" on public.campaign_notes;
create policy "players read shared notes" on public.campaign_notes for select to authenticated
  using (shared and public.is_campaign_member(campaign_id, auth.uid()));

drop policy if exists "gm boards" on public.campaign_boards;
create policy "gm boards" on public.campaign_boards for all to authenticated
  using (public.is_campaign_gm(campaign_id, auth.uid())) with check (public.is_campaign_gm(campaign_id, auth.uid()));
drop policy if exists "players read shared boards" on public.campaign_boards;
create policy "players read shared boards" on public.campaign_boards for select to authenticated
  using (shared and public.is_campaign_member(campaign_id, auth.uid()));

grant execute on function public.campaign_hides_players(uuid) to authenticated;

-- Tempo real
alter table public.campaign_notes replica identity full;
alter table public.campaign_boards replica identity full;
do $$ begin alter publication supabase_realtime add table public.campaign_notes; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.campaign_boards; exception when duplicate_object then null; end $$;

-- 4) Rolagens dos jogadores: cada jogador grava as próprias; o mestre vê as de todos.
-- As rolagens do mestre não entram aqui (ficam só no Escudo do Mestre).
create table if not exists public.campaign_rolls (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  character_id uuid references public.characters(id) on delete set null,
  character_name text,
  title text not null,
  total numeric,
  detail text,
  crit boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists campaign_rolls_campaign_idx on public.campaign_rolls(campaign_id, created_at desc);

grant select, insert, delete on public.campaign_rolls to authenticated;
grant all on public.campaign_rolls to service_role;
alter table public.campaign_rolls enable row level security;

drop policy if exists "player logs own roll" on public.campaign_rolls;
create policy "player logs own roll" on public.campaign_rolls for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.campaign_members m
                where m.campaign_id = campaign_rolls.campaign_id and m.user_id = auth.uid() and m.role = 'player')
  );
drop policy if exists "gm or roller reads rolls" on public.campaign_rolls;
create policy "gm or roller reads rolls" on public.campaign_rolls for select to authenticated
  using (user_id = auth.uid() or public.is_campaign_gm(campaign_id, auth.uid()));
drop policy if exists "gm clears rolls" on public.campaign_rolls;
create policy "gm clears rolls" on public.campaign_rolls for delete to authenticated
  using (public.is_campaign_gm(campaign_id, auth.uid()));

do $$ begin alter publication supabase_realtime add table public.campaign_rolls; exception when duplicate_object then null; end $$;
