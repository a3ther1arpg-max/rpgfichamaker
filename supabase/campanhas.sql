-- Campanhas: mesa do mestre com jogadores, fichas vinculadas e Escudo do Mestre.
-- Rode uma vez no SQL Editor do Supabase (Dashboard > SQL Editor > New query > colar > Run).
-- Pode rodar de novo sem problema.

-- Código de jogador (para o mestre convidar sem precisar de link)
alter table public.profiles add column if not exists player_code text unique;
update public.profiles set player_code = upper(substr(md5(random()::text || id::text), 1, 6)) where player_code is null;
alter table public.profiles alter column player_code set default upper(substr(md5(random()::text), 1, 6));

create table if not exists public.campaigns (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  description text,
  cover_url text,
  system text not null default 'ordem',
  invite_code text unique default upper(substr(md5(random()::text), 1, 8)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.campaign_members (
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'player' check (role in ('gm', 'player')),
  character_id uuid references public.characters(id) on delete set null,
  display_name text,
  joined_at timestamptz not null default now(),
  primary key (campaign_id, user_id)
);
create index if not exists campaign_members_user_idx on public.campaign_members(user_id);
create index if not exists campaign_members_character_idx on public.campaign_members(character_id);

-- Escudo do Mestre: anotações, iniciativa, ameaças em cena, histórico de rolagens (só o mestre vê)
create table if not exists public.campaign_shield (
  campaign_id uuid primary key references public.campaigns(id) on delete cascade,
  data jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

grant select, insert, update, delete on public.campaigns, public.campaign_members, public.campaign_shield to authenticated;
grant all on public.campaigns, public.campaign_members, public.campaign_shield to service_role;
alter table public.campaigns enable row level security;
alter table public.campaign_members enable row level security;
alter table public.campaign_shield enable row level security;

create or replace function public.is_campaign_member(_campaign uuid, _uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.campaign_members where campaign_id = _campaign and user_id = _uid)
      or exists (select 1 from public.campaigns where id = _campaign and owner_id = _uid)
$$;

create or replace function public.is_campaign_gm(_campaign uuid, _uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.campaigns where id = _campaign and owner_id = _uid)
      or exists (select 1 from public.campaign_members where campaign_id = _campaign and user_id = _uid and role = 'gm')
$$;

-- Ficha vinculada a uma campanha em que o usuário está (ver) ou é mestre (editar)
create or replace function public.campaign_character_access(_character uuid, _uid uuid, _edit boolean)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.campaign_members m
    where m.character_id = _character
      and (case when _edit then public.is_campaign_gm(m.campaign_id, _uid) else public.is_campaign_member(m.campaign_id, _uid) end)
  )
$$;

drop policy if exists "campaign members read" on public.campaigns;
-- owner_id direto na regra: na hora de criar, a função ainda não "vê" a campanha nova
create policy "campaign members read" on public.campaigns for select to authenticated using (owner_id = auth.uid() or public.is_campaign_member(id, auth.uid()));
drop policy if exists "campaign owner creates" on public.campaigns;
create policy "campaign owner creates" on public.campaigns for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists "campaign owner edits" on public.campaigns;
create policy "campaign owner edits" on public.campaigns for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "campaign owner deletes" on public.campaigns;
create policy "campaign owner deletes" on public.campaigns for delete to authenticated using (owner_id = auth.uid());

drop policy if exists "members read members" on public.campaign_members;
create policy "members read members" on public.campaign_members for select to authenticated using (user_id = auth.uid() or public.is_campaign_member(campaign_id, auth.uid()));
drop policy if exists "member or gm updates" on public.campaign_members;
create policy "member or gm updates" on public.campaign_members for update to authenticated
  using (user_id = auth.uid() or public.is_campaign_gm(campaign_id, auth.uid()))
  with check (user_id = auth.uid() or public.is_campaign_gm(campaign_id, auth.uid()));
drop policy if exists "member leaves or gm removes" on public.campaign_members;
create policy "member leaves or gm removes" on public.campaign_members for delete to authenticated
  using (user_id = auth.uid() or public.is_campaign_gm(campaign_id, auth.uid()));

drop policy if exists "gm shield" on public.campaign_shield;
create policy "gm shield" on public.campaign_shield for all to authenticated
  using (public.is_campaign_gm(campaign_id, auth.uid())) with check (public.is_campaign_gm(campaign_id, auth.uid()));

drop policy if exists "campaign characters readable" on public.characters;
create policy "campaign characters readable" on public.characters for select to authenticated
  using (public.campaign_character_access(id, auth.uid(), false));
drop policy if exists "gm edits campaign characters" on public.characters;
create policy "gm edits campaign characters" on public.characters for update to authenticated
  using (public.campaign_character_access(id, auth.uid(), true)) with check (public.campaign_character_access(id, auth.uid(), true));

-- Quem cria a campanha entra como mestre
create or replace function public.campaign_add_owner()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.campaign_members (campaign_id, user_id, role, display_name)
  values (new.id, new.owner_id, 'gm', (select display_name from public.profiles where id = new.owner_id))
  on conflict do nothing;
  insert into public.campaign_shield (campaign_id) values (new.id) on conflict do nothing;
  return new;
end $$;
drop trigger if exists campaign_owner_member on public.campaigns;
create trigger campaign_owner_member after insert on public.campaigns for each row execute function public.campaign_add_owner();

-- Entrar pelo código/link da campanha
create or replace function public.join_campaign(_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta primeiro.'; end if;
  select id into cid from public.campaigns where invite_code = upper(trim(_code));
  if cid is null then raise exception 'Código de campanha não encontrado.'; end if;
  insert into public.campaign_members (campaign_id, user_id, role, display_name)
  values (cid, auth.uid(), 'player', (select display_name from public.profiles where id = auth.uid()))
  on conflict do nothing;
  return cid;
end $$;

-- Mestre adiciona um jogador pelo código de jogador
create or replace function public.invite_player(_campaign uuid, _player_code text)
returns text language plpgsql security definer set search_path = public as $$
declare uid uuid; nm text;
begin
  if not public.is_campaign_gm(_campaign, auth.uid()) then raise exception 'Só o mestre pode convidar.'; end if;
  select id, display_name into uid, nm from public.profiles where player_code = upper(trim(_player_code));
  if uid is null then raise exception 'Nenhum jogador com esse código.'; end if;
  insert into public.campaign_members (campaign_id, user_id, role, display_name)
  values (_campaign, uid, 'player', nm) on conflict do nothing;
  return coalesce(nm, 'Jogador');
end $$;

-- Código de jogador do usuário logado (cria se ainda não existir)
create or replace function public.my_player_code()
returns text language plpgsql security definer set search_path = public as $$
declare c text;
begin
  insert into public.profiles (id, display_name) values (auth.uid(), null) on conflict (id) do nothing;
  select player_code into c from public.profiles where id = auth.uid();
  if c is null then
    c := upper(substr(md5(random()::text || auth.uid()::text), 1, 6));
    update public.profiles set player_code = c where id = auth.uid();
  end if;
  return c;
end $$;

revoke all on function public.join_campaign(text), public.invite_player(uuid, text), public.my_player_code() from public, anon;
grant execute on function public.join_campaign(text), public.invite_player(uuid, text), public.my_player_code() to authenticated;
grant execute on function public.is_campaign_member(uuid, uuid), public.is_campaign_gm(uuid, uuid), public.campaign_character_access(uuid, uuid, boolean) to authenticated;

-- Tempo real
alter table public.campaign_members replica identity full;
do $$ begin alter publication supabase_realtime add table public.campaigns; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.campaign_members; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.campaign_shield; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.characters; exception when duplicate_object then null; end $$;
