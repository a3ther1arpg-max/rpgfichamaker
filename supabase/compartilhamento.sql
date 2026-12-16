-- Fichas e livros privados ou públicos + imagens dos personagens.
-- Rode UMA vez no SQL Editor do Supabase (pode rodar de novo sem problema).

begin;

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

commit;
