-- Acelera a fila de indexação dos livros (rode uma vez no SQL Editor do Supabase).
-- Sem este índice, cada lote procura trechos pendentes varrendo a tabela inteira,
-- o que fica lento com livros grandes e pode estourar o tempo limite (barra parada em 40%).
create index if not exists document_chunks_pending_idx
  on public.document_chunks (document_id, chunk_index)
  where embedding is null;

-- Libera trechos que ficaram "presos" em uma tentativa que caiu no meio.
update public.document_chunks set claimed_at = null where embedding is null and claimed_at is not null;
