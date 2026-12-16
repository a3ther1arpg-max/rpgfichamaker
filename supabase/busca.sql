-- Busca por palavras-chave nos livros (índice de texto em português) para a busca híbrida da IA.
-- Rode UMA vez no SQL Editor do Supabase (pode rodar de novo sem problema).

begin;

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
