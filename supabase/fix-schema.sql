-- Correção: partes do banco antigo (Lovable) que não estavam nas migrations do repositório.
-- Sem isso a página da ficha dá 404, links de compartilhamento dão erro e não há livros públicos.
-- Rode UMA vez no SQL Editor do Supabase (pode rodar de novo sem problema).

begin;

-- Fichas: link público de compartilhamento (/ficha/<token>) e aba "Fichas públicas"
alter table public.characters add column if not exists public_token text unique;

grant select on public.characters to anon;
drop policy if exists "shared characters readable" on public.characters;
create policy "shared characters readable" on public.characters for select to anon, authenticated
  using (public_token is not null);

-- Biblioteca: livros públicos
alter table public.documents drop constraint if exists documents_visibility_check;
alter table public.documents add constraint documents_visibility_check
  check (visibility in ('private', 'public', 'gm', 'secret'));

drop policy if exists "public documents readable" on public.documents;
create policy "public documents readable" on public.documents for select to authenticated
  using (visibility = 'public');

commit;
