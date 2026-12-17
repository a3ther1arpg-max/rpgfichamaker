-- Convites de campanha com notificação: o jogador aceita ou recusa.
-- Rode uma vez no SQL Editor do Supabase (depois de campanhas.sql).

create table if not exists public.campaign_invites (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  invited_by uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  responded_at timestamptz
);
create unique index if not exists campaign_invites_pending_idx on public.campaign_invites(campaign_id, user_id) where status = 'pending';
create index if not exists campaign_invites_user_idx on public.campaign_invites(user_id, status);

grant select, delete on public.campaign_invites to authenticated;
grant all on public.campaign_invites to service_role;
alter table public.campaign_invites enable row level security;

drop policy if exists "invitee or gm reads invites" on public.campaign_invites;
create policy "invitee or gm reads invites" on public.campaign_invites for select to authenticated
  using (user_id = auth.uid() or public.is_campaign_gm(campaign_id, auth.uid()));
drop policy if exists "gm cancels invites" on public.campaign_invites;
create policy "gm cancels invites" on public.campaign_invites for delete to authenticated
  using (public.is_campaign_gm(campaign_id, auth.uid()));

-- O mestre convida pelo código de jogador: cria um convite (não adiciona direto)
create or replace function public.invite_player(_campaign uuid, _player_code text)
returns text language plpgsql security definer set search_path = public as $$
declare uid uuid; nm text;
begin
  if not public.is_campaign_gm(_campaign, auth.uid()) then raise exception 'Só o mestre pode convidar.'; end if;
  select id, display_name into uid, nm from public.profiles where player_code = upper(trim(_player_code));
  if uid is null then raise exception 'Nenhum jogador com esse código.'; end if;
  if uid = auth.uid() then raise exception 'Esse é o seu próprio código.'; end if;
  if exists (select 1 from public.campaign_members where campaign_id = _campaign and user_id = uid) then
    raise exception '% já está na campanha.', coalesce(nm, 'Esse jogador');
  end if;
  insert into public.campaign_invites (campaign_id, user_id, invited_by)
  values (_campaign, uid, auth.uid())
  on conflict (campaign_id, user_id) where status = 'pending' do nothing;
  return coalesce(nm, 'Jogador');
end $$;

-- Convites pendentes do usuário, com nome e capa da campanha e quem convidou
create or replace function public.my_invites()
returns table (id uuid, campaign_id uuid, campaign_name text, cover_url text, system text, invited_by_name text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select i.id, i.campaign_id, c.name, c.cover_url, c.system, p.display_name, i.created_at
  from public.campaign_invites i
  join public.campaigns c on c.id = i.campaign_id
  left join public.profiles p on p.id = i.invited_by
  where i.user_id = auth.uid() and i.status = 'pending'
  order by i.created_at desc
$$;

-- Aceitar ou recusar
create or replace function public.respond_invite(_invite uuid, _accept boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare inv record;
begin
  select * into inv from public.campaign_invites where id = _invite and user_id = auth.uid() and status = 'pending';
  if inv is null then raise exception 'Convite não encontrado ou já respondido.'; end if;
  update public.campaign_invites set status = case when _accept then 'accepted' else 'declined' end, responded_at = now() where id = _invite;
  if _accept then
    insert into public.campaign_members (campaign_id, user_id, role, display_name)
    values (inv.campaign_id, auth.uid(), 'player', (select display_name from public.profiles where id = auth.uid()))
    on conflict do nothing;
  end if;
  return inv.campaign_id;
end $$;

-- Para o mestre ver quem está com convite pendente (nome do convidado)
create or replace function public.campaign_pending_invites(_campaign uuid)
returns table (id uuid, user_name text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select i.id, p.display_name, i.created_at
  from public.campaign_invites i left join public.profiles p on p.id = i.user_id
  where i.campaign_id = _campaign and i.status = 'pending' and public.is_campaign_gm(_campaign, auth.uid())
  order by i.created_at desc
$$;

revoke all on function public.invite_player(uuid, text), public.my_invites(), public.respond_invite(uuid, boolean), public.campaign_pending_invites(uuid) from public, anon;
grant execute on function public.invite_player(uuid, text), public.my_invites(), public.respond_invite(uuid, boolean), public.campaign_pending_invites(uuid) to authenticated;

alter table public.campaign_invites replica identity full;
do $$ begin alter publication supabase_realtime add table public.campaign_invites; exception when duplicate_object then null; end $$;
