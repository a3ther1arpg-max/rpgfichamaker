-- Reindexa todos os livros com o modelo de embeddings atual.
-- Use quando o modelo de embeddings mudar (ex.: a NVIDIA desligou o llama-3.2-nv-embedqa-1b-v2):
-- vetores de modelos diferentes não se comparam, então a busca por significado nos livros
-- antigos fica errada até eles serem refeitos. O texto dos livros não é apagado; a fila do
-- servidor refaz os vetores sozinha (o progresso aparece na Biblioteca).

update public.document_chunks
set embedding = null, claimed_at = null
where embedding is not null;

update public.documents d
set status = 'processing', progress = 40
where d.extracted
  and exists (select 1 from public.document_chunks c where c.document_id = d.id);
