-- Busca dos livros com 1024 dimensões (modelos de embeddings da NVIDIA; o Gemini também gera 1024).
-- Rode UMA vez no SQL Editor do Supabase, depois do compartilhamento.sql.
-- Os livros já indexados são reindexados sozinhos (a fila refaz os vetores).

begin;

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

commit;
