alter table public.combats add column if not exists invite_code text unique default substr(md5(random()::text), 1, 10);
update public.combats set invite_code = substr(md5(random()::text || id::text), 1, 10) where invite_code is null;

create table public.combat_members (
  combat_id uuid not null references public.combats(id) on delete cascade,
  user_id uuid not null,
  character_id uuid references public.characters(id) on delete set null,
  display_name text,
  joined_at timestamptz not null default now(),
  primary key (combat_id, user_id)
);
grant select, update, delete on public.combat_members to authenticated;
grant all on public.combat_members to service_role;
alter table public.combat_members enable row level security;

create or replace function public.can_view_combat(_combat uuid, _uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.combats where id = _combat and user_id = _uid)
      or exists (select 1 from public.combat_members where combat_id = _combat and user_id = _uid)
$$;

create policy "room members read" on public.combat_members for select to authenticated using (public.can_view_combat(combat_id, auth.uid()));
create policy "member updates own" on public.combat_members for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "member leaves or owner kicks" on public.combat_members for delete to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.combats c where c.id = combat_id and c.user_id = auth.uid()));

create policy "members read combat" on public.combats for select to authenticated using (public.can_view_combat(id, auth.uid()));
create policy "members read combat messages" on public.combat_messages for select to authenticated using (public.can_view_combat(combat_id, auth.uid()));

alter publication supabase_realtime add table public.combat_members;
do $$ begin
  alter publication supabase_realtime add table public.combat_messages;
exception when duplicate_object then null; end $$;