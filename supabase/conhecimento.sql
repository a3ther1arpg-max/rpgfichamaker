-- Base de conhecimento (enciclopédia interna dos livros) + papel de administrador.
-- Rode no SQL Editor do Supabase. Pode rodar de novo sem problema.
--
-- Depois de rodar, torne-se administrador (troque pelo e-mail da sua conta):
--   insert into public.app_admins (user_id)
--   select id from auth.users where email = 'SEU_EMAIL_AQUI'
--   on conflict do nothing;

create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- ---------- administradores ----------
create table if not exists public.app_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.app_admins enable row level security;
drop policy if exists "admins se veem" on public.app_admins;
create policy "admins se veem" on public.app_admins for select to authenticated
  using (user_id = auth.uid());

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_admins where user_id = auth.uid());
$$;
grant execute on function public.is_admin() to authenticated;

-- ---------- livros ----------
create table if not exists public.kb_books (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  system text not null default 'ordem',
  edition text,
  -- base | suplemento | aventura
  kind text not null default 'suplemento',
  document_id uuid references public.documents (id) on delete set null,
  -- pendente | extraindo | importado | revisado
  status text not null default 'pendente',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- índice de capítulos/seções com o intervalo de páginas (busca por capítulo)
create table if not exists public.kb_sections (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.kb_books (id) on delete cascade,
  title text not null,
  parent_title text,
  page_start int,
  page_end int,
  sort int not null default 0
);
create index if not exists kb_sections_book on public.kb_sections (book_id, sort);

-- ---------- registros ----------
create table if not exists public.kb_entries (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.kb_books (id) on delete cascade,
  category text not null,
  subcategory text,
  name text not null,
  page int,
  section text,
  -- resumo nas palavras do processamento (o texto original fica nas páginas do PDF)
  summary text,
  cost text,
  requirements text,
  effect text,
  duration text,
  execution text,
  range text,
  target text,
  resistance text,
  element text,
  circle int,
  damage text,
  critical text,
  item_category int,
  spaces numeric,
  -- dados extras (mods automáticos, NEX, classe, trilha, versões de ritual...)
  data jsonb not null default '{}'::jsonb,
  -- campos que o livro não informa (registrado de propósito, não esquecido)
  missing text[] not null default '{}',
  -- chave para não duplicar: livro + categoria + nome normalizado
  dedupe_key text not null unique,
  search tsvector,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
create index if not exists kb_entries_book on public.kb_entries (book_id, category);
create index if not exists kb_entries_search on public.kb_entries using gin (search);
create index if not exists kb_entries_name_trgm on public.kb_entries using gin (lower(name) extensions.gin_trgm_ops);

create or replace function public.kb_entries_tsv()
returns trigger language plpgsql set search_path = public, extensions as $$
begin
  new.search :=
    setweight(to_tsvector('portuguese', extensions.unaccent(coalesce(new.name, ''))), 'A') ||
    setweight(to_tsvector('portuguese', extensions.unaccent(coalesce(new.category, '') || ' ' || coalesce(new.subcategory, '') || ' ' || coalesce(new.element, ''))), 'B') ||
    setweight(to_tsvector('portuguese', extensions.unaccent(
      coalesce(new.effect, '') || ' ' || coalesce(new.summary, '') || ' ' || coalesce(new.cost, '') || ' ' ||
      coalesce(new.requirements, '') || ' ' || coalesce(new.damage, '')
    )), 'C');
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists kb_entries_tsv on public.kb_entries;
create trigger kb_entries_tsv before insert or update on public.kb_entries
  for each row execute function public.kb_entries_tsv();

-- ---------- histórico de alterações (para recuperar dados) ----------
create table if not exists public.kb_changes (
  id bigint generated always as identity primary key,
  entry_id uuid,
  action text not null,
  before jsonb,
  after jsonb,
  user_id uuid default auth.uid(),
  at timestamptz not null default now()
);
create or replace function public.kb_log_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.kb_changes (entry_id, action, before, after)
  values (
    coalesce(new.id, old.id),
    tg_op,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) - 'search' end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) - 'search' end
  );
  return coalesce(new, old);
end $$;
drop trigger if exists kb_entries_log on public.kb_entries;
create trigger kb_entries_log after insert or update or delete on public.kb_entries
  for each row execute function public.kb_log_change();

-- ---------- texto exato do livro (protegido) ----------
-- Lido pela IA no servidor e pelo administrador; usuários comuns não leem direto.
create table if not exists public.kb_sources (
  entry_id uuid primary key references public.kb_entries (id) on delete cascade,
  text text not null,
  search tsvector
);
create or replace function public.kb_sources_tsv()
returns trigger language plpgsql set search_path = public, extensions as $$
begin
  new.search := to_tsvector('portuguese', extensions.unaccent(new.text));
  return new;
end $$;
drop trigger if exists kb_sources_tsv on public.kb_sources;
create trigger kb_sources_tsv before insert or update on public.kb_sources
  for each row execute function public.kb_sources_tsv();
create index if not exists kb_sources_search on public.kb_sources using gin (search);
alter table public.kb_sources enable row level security;
drop policy if exists "kb_sources admin" on public.kb_sources;
create policy "kb_sources admin" on public.kb_sources for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- permissões ----------
-- Todo usuário logado LÊ a base (a IA e a criação de fichas usam); só administradores alteram.
alter table public.kb_books enable row level security;
alter table public.kb_sections enable row level security;
alter table public.kb_entries enable row level security;
alter table public.kb_changes enable row level security;

drop policy if exists "kb_books leitura" on public.kb_books;
create policy "kb_books leitura" on public.kb_books for select to authenticated using (true);
drop policy if exists "kb_books admin" on public.kb_books;
create policy "kb_books admin" on public.kb_books for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "kb_sections leitura" on public.kb_sections;
create policy "kb_sections leitura" on public.kb_sections for select to authenticated using (true);
drop policy if exists "kb_sections admin" on public.kb_sections;
create policy "kb_sections admin" on public.kb_sections for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "kb_entries leitura" on public.kb_entries;
create policy "kb_entries leitura" on public.kb_entries for select to authenticated using (true);
drop policy if exists "kb_entries admin" on public.kb_entries;
create policy "kb_entries admin" on public.kb_entries for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- histórico: só administradores leem; ninguém escreve direto (só o gatilho)
drop policy if exists "kb_changes admin" on public.kb_changes;
create policy "kb_changes admin" on public.kb_changes for select to authenticated
  using (public.is_admin());

-- ---------- busca ----------
-- Busca por texto (sem acento, em português) + parecido no nome; filtros por categoria e livros.
create or replace function public.search_kb(
  q text,
  p_categories text[] default null,
  p_books text[] default null,
  match_count int default 30
)
returns table (
  id uuid, book_slug text, book_title text, category text, subcategory text, name text, page int,
  section text, summary text, cost text, requirements text, effect text, duration text,
  execution text, range text, target text, resistance text, element text, circle int,
  damage text, critical text, item_category int, spaces numeric, data jsonb, missing text[],
  score real
)
language sql stable security definer set search_path = public, extensions as $$
  with query as (
    select websearch_to_tsquery('portuguese', extensions.unaccent(coalesce(q, ''))) as tsq,
           lower(extensions.unaccent(coalesce(q, ''))) as plain
  )
  select e.id, b.slug, b.title, e.category, e.subcategory, e.name, e.page, e.section, e.summary,
         e.cost, e.requirements, e.effect, e.duration, e.execution, e.range, e.target, e.resistance,
         e.element, e.circle, e.damage, e.critical, e.item_category, e.spaces, e.data, e.missing,
         (ts_rank(e.search, query.tsq) + 0.5 * coalesce(ts_rank(s.search, query.tsq), 0)
          + similarity(lower(extensions.unaccent(e.name)), query.plain))::real as score
  from public.kb_entries e
  join public.kb_books b on b.id = e.book_id
  left join public.kb_sources s on s.entry_id = e.id
  cross join query
  where (p_categories is null or e.category = any (p_categories))
    and (p_books is null or b.slug = any (p_books))
    and (
      coalesce(q, '') = ''
      or e.search @@ query.tsq
      or s.search @@ query.tsq
      or similarity(lower(extensions.unaccent(e.name)), query.plain) > 0.35
    )
  order by score desc, e.name
  limit greatest(1, least(match_count, 200));
$$;
grant execute on function public.search_kb(text, text[], text[], int) to authenticated;
