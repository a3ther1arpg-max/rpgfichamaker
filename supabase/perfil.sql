-- Perfil: apelido, bio, foto e capa. Rode uma vez no SQL Editor do Supabase.
alter table public.profiles add column if not exists bio text;
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists banner_url text;
alter table public.profiles add column if not exists theme text;
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

-- Garante a linha de perfil de quem já tinha conta antes
insert into public.profiles (id, display_name)
select u.id, split_part(u.email, '@', 1) from auth.users u
on conflict (id) do nothing;

-- Quem joga junto numa campanha pode ver o apelido, a foto e a bio do outro
drop policy if exists "campaign mates read profiles" on public.profiles;
create policy "campaign mates read profiles" on public.profiles for select to authenticated
  using (exists (
    select 1 from public.campaign_members a
    join public.campaign_members b on a.campaign_id = b.campaign_id
    where a.user_id = auth.uid() and b.user_id = profiles.id
  ));
