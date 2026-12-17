-- FichaMaker: configuração completa do banco num projeto Supabase novo.
-- Rode UMA vez no SQL Editor do Supabase (Dashboard > SQL Editor > New query > colar > Run).
-- Gerado a partir de drizzle/migrations (0000-0004, 0006, 0007).
-- A 0005 (cron da fila de embeddings) ficou de fora: ela chamava um endereço do Lovable.

begin;

-- Bucket privado usado pela Biblioteca (upload de PDFs)
insert into storage.buckets (id, name, public) values ('documents', 'documents', false)
on conflict (id) do nothing;

-- ===== 0000_core_schema.sql
create extension if not exists vector;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now()
);
grant select, insert, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;
create policy "own profile" on public.profiles for all to authenticated using (auth.uid() = id) with check (auth.uid() = id);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create table public.threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Nova conversa',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.threads to authenticated;
grant all on public.threads to service_role;
alter table public.threads enable row level security;
create policy "own threads" on public.threads for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.threads(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null,
  sources jsonb,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.messages to authenticated;
grant all on public.messages to service_role;
alter table public.messages enable row level security;
create policy "own messages" on public.messages for all to authenticated
  using (exists (select 1 from public.threads t where t.id = thread_id and t.user_id = auth.uid()))
  with check (exists (select 1 from public.threads t where t.id = thread_id and t.user_id = auth.uid()));

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  system text,
  category text not null default 'rulebook',
  visibility text not null default 'private' check (visibility in ('private','gm','secret')),
  storage_path text not null,
  page_count integer,
  status text not null default 'processing' check (status in ('processing','ready','error')),
  error text,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.documents to authenticated;
grant all on public.documents to service_role;
alter table public.documents enable row level security;
create policy "own documents" on public.documents for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table public.document_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  page integer,
  chunk_index integer not null,
  content text not null,
  embedding vector(1536)
);
grant select, insert, delete on public.document_chunks to authenticated;
grant all on public.document_chunks to service_role;
alter table public.document_chunks enable row level security;
create policy "own chunks" on public.document_chunks for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create index on public.document_chunks using hnsw (embedding vector_cosine_ops);

create or replace function public.match_chunks(query_embedding vector(1536), match_count int, p_user_id uuid)
returns table (document_id uuid, title text, page integer, content text, similarity float)
language sql stable security definer set search_path = public as $$
  select c.document_id, d.title, c.page, c.content,
    1 - (c.embedding <=> query_embedding) as similarity
  from public.document_chunks c
  join public.documents d on d.id = c.document_id
  where c.user_id = p_user_id and c.embedding is not null
  order by c.embedding <=> query_embedding
  limit match_count;
$$;

create table public.characters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  thread_id uuid references public.threads(id) on delete set null,
  name text not null,
  system text,
  kind text not null default 'character' check (kind in ('character','npc','creature')),
  data jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.characters to authenticated;
grant all on public.characters to service_role;
alter table public.characters enable row level security;
create policy "own characters" on public.characters for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
-- ===== 0001_storage_policies.sql
create policy "users manage own document files" on storage.objects for all to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
-- ===== 0002_documents_progress_realtime.sql
alter table public.documents add column if not exists progress smallint not null default 0;
alter table public.documents replica identity full;
alter table public.characters replica identity full;
alter publication supabase_realtime add table public.documents;
alter publication supabase_realtime add table public.characters;
update public.documents set status = 'error', error = 'Processamento interrompido. Clique em Reprocessar.' where status = 'processing';
-- ===== 0003_embedding_queue.sql
alter table public.documents add column if not exists extracted boolean not null default false;
alter table public.document_chunks add column if not exists claimed_at timestamptz;
create index if not exists document_chunks_pending_idx on public.document_chunks (document_id) where embedding is null;

create or replace function public.claim_pending_chunks(n int)
returns table (id uuid, document_id uuid, content text)
language sql security definer set search_path = public as $$
  update public.document_chunks c set claimed_at = now()
  where c.id in (
    select id from public.document_chunks
    where embedding is null and (claimed_at is null or claimed_at < now() - interval '3 minutes')
    order by document_id, chunk_index
    limit n
    for update skip locked
  )
  returning c.id, c.document_id, c.content;
$$;

create or replace function public.set_chunk_embeddings(ids uuid[], embs text[])
returns void language sql security definer set search_path = public as $$
  update public.document_chunks c set embedding = v.e::vector, claimed_at = null
  from unnest(ids, embs) as v(i, e) where c.id = v.i;
$$;

create or replace function public.release_chunks(ids uuid[])
returns void language sql security definer set search_path = public as $$
  update public.document_chunks set claimed_at = null where id = any(ids);
$$;

create or replace function public.refresh_document_progress(doc_ids uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare d record;
begin
  for d in
    select doc.id, doc.extracted,
      count(c.id) as total,
      count(c.id) filter (where c.embedding is not null) as done
    from public.documents doc left join public.document_chunks c on c.document_id = doc.id
    where doc.id = any(doc_ids) and doc.status = 'processing'
    group by doc.id, doc.extracted
  loop
    if d.extracted and d.total > 0 and d.done = d.total then
      update public.documents set status = 'ready', progress = 100 where id = d.id;
    elsif d.extracted and d.total > 0 then
      update public.documents set progress = least(99, 40 + (59 * d.done / d.total))::smallint where id = d.id;
    end if;
  end loop;
end $$;

revoke all on function public.claim_pending_chunks(int) from public, anon, authenticated;
revoke all on function public.set_chunk_embeddings(uuid[], text[]) from public, anon, authenticated;
revoke all on function public.release_chunks(uuid[]) from public, anon, authenticated;
revoke all on function public.refresh_document_progress(uuid[]) from public, anon, authenticated;
grant execute on function public.claim_pending_chunks(int) to service_role;
grant execute on function public.set_chunk_embeddings(uuid[], text[]) to service_role;
grant execute on function public.release_chunks(uuid[]) to service_role;
grant execute on function public.refresh_document_progress(uuid[]) to service_role;

update public.documents set status = 'error', error = 'Limite de uso atingido. Clique em Reprocessar.' where status = 'processing';
-- ===== 0004_app_secrets.sql
create table if not exists public.app_secrets (key text primary key, value text not null);
revoke all on public.app_secrets from public, anon, authenticated;
grant all on public.app_secrets to service_role;
alter table public.app_secrets enable row level security;
-- pg_cron e pg_net não são necessários sem o cron da 0005.
-- ===== token da fila (parte da 0005, sem o cron)
insert into public.app_secrets (key, value)
values ('queue_token', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (key) do nothing;

-- ===== 0006_combats.sql
CREATE TABLE public.combats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  system text NOT NULL DEFAULT 'ordem',
  state jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.combats TO authenticated;
GRANT ALL ON public.combats TO service_role;
ALTER TABLE public.combats ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own combats" ON public.combats FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE public.combat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  combat_id uuid NOT NULL REFERENCES public.combats(id) ON DELETE CASCADE,
  role text NOT NULL,
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX combat_messages_combat_idx ON public.combat_messages(combat_id, created_at);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.combat_messages TO authenticated;
GRANT ALL ON public.combat_messages TO service_role;
ALTER TABLE public.combat_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own combat messages" ON public.combat_messages FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.combats c WHERE c.id = combat_id AND c.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.combats c WHERE c.id = combat_id AND c.user_id = auth.uid()));

ALTER TABLE public.combats REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.combats;
-- ===== 0007_combat_rooms.sql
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

-- ===== fix-schema.sql (partes que faltavam nas migrations)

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

-- ===== feedback.sql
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

-- ===== conversas.sql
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

-- ===== compartilhamento.sql

-- Fichas: privadas por padrão; "públicas" ficam visíveis para todos os usuários logados.
alter table public.characters add column if not exists is_public boolean not null default false;
drop policy if exists "public characters readable" on public.characters;
create policy "public characters readable" on public.characters for select to authenticated
  using (is_public);

-- IA: além dos livros do próprio usuário, consulta todos os livros públicos.
create or replace function public.match_chunks(query_embedding vector(1536), match_count int, p_user_id uuid)
returns table (document_id uuid, title text, page integer, content text, similarity float)
language sql stable security definer set search_path = public as $$
  select c.document_id, d.title, c.page, c.content,
    1 - (c.embedding <=> query_embedding) as similarity
  from public.document_chunks c
  join public.documents d on d.id = c.document_id
  where (c.user_id = p_user_id or d.visibility = 'public') and c.embedding is not null
  order by c.embedding <=> query_embedding
  limit match_count;
$$;

-- Imagens dos personagens: bucket público (só leitura); cada usuário envia na própria pasta.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

drop policy if exists "users manage own avatars" on storage.objects;
create policy "users manage own avatars" on storage.objects for all to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ===== embeddings-1024.sql

drop index if exists public.document_chunks_embedding_idx;
update public.document_chunks set embedding = null, claimed_at = null;
alter table public.document_chunks alter column embedding type vector(1024) using null;
create index if not exists document_chunks_embedding_idx on public.document_chunks using hnsw (embedding vector_cosine_ops);

drop function if exists public.match_chunks(vector, int, uuid);
create function public.match_chunks(query_embedding vector(1024), match_count int, p_user_id uuid)
returns table (document_id uuid, title text, page integer, content text, similarity float)
language sql stable security definer set search_path = public as $$
  select c.document_id, d.title, c.page, c.content,
    1 - (c.embedding <=> query_embedding) as similarity
  from public.document_chunks c
  join public.documents d on d.id = c.document_id
  where (c.user_id = p_user_id or d.visibility = 'public') and c.embedding is not null
  order by c.embedding <=> query_embedding
  limit match_count;
$$;

-- Livros já lidos voltam para "processando" até os vetores novos ficarem prontos
update public.documents set status = 'processing', progress = 40 where extracted and status = 'ready';

-- ===== busca.sql

create index if not exists document_chunks_fts_idx on public.document_chunks using gin (to_tsvector('portuguese', content));

create or replace function public.search_chunks_text(q text, p_user_id uuid, match_count int)
returns table (document_id uuid, title text, page integer, content text, rank real)
language sql stable security definer set search_path = public as $$
  select c.document_id, d.title, c.page, c.content, ts_rank_cd(to_tsvector('portuguese', c.content), query) as rank
  from public.document_chunks c
  join public.documents d on d.id = c.document_id
  cross join websearch_to_tsquery('portuguese', q) as query
  where (c.user_id = p_user_id or d.visibility = 'public')
    and to_tsvector('portuguese', c.content) @@ query
  order by rank desc
  limit match_count;
$$;

revoke all on function public.search_chunks_text(text, uuid, int) from public, anon, authenticated;
grant execute on function public.search_chunks_text(text, uuid, int) to service_role;

commit;
-- Acelera a fila de indexação dos livros (rode uma vez no SQL Editor do Supabase).
-- Sem este índice, cada lote procura trechos pendentes varrendo a tabela inteira,
-- o que fica lento com livros grandes e pode estourar o tempo limite (barra parada em 40%).
create index if not exists document_chunks_pending_idx
  on public.document_chunks (document_id, chunk_index)
  where embedding is null;

-- Libera trechos que ficaram "presos" em uma tentativa que caiu no meio.
update public.document_chunks set claimed_at = null where embedding is null and claimed_at is not null;

-- ===== campanhas.sql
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
create policy "campaign members read" on public.campaigns for select to authenticated using (owner_id = auth.uid() or public.is_campaign_member(id, auth.uid()));
drop policy if exists "campaign owner creates" on public.campaigns;
create policy "campaign owner creates" on public.campaigns for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists "campaign owner edits" on public.campaigns;
create policy "campaign owner edits" on public.campaigns for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "campaign owner deletes" on public.campaigns;
create policy "campaign owner deletes" on public.campaigns for delete to authenticated using (owner_id = auth.uid());

drop policy if exists "members read members" on public.campaign_members;
create policy "members read members" on public.campaign_members for select to authenticated using (public.is_campaign_member(campaign_id, auth.uid()));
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

-- ===== perfil.sql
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

-- ===== convites.sql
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
