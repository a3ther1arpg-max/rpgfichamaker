-- Livros: indexação em segundo plano (com o site fechado) e sem "statement timeout".
-- Rode tudo de uma vez no SQL Editor do Supabase. Pode rodar de novo sem problema.

-- 1) Índices que faltavam: contar/achar os trechos de um livro sem varrer a tabela inteira.
create index if not exists document_chunks_document_idx
  on public.document_chunks (document_id, chunk_index);
create index if not exists document_chunks_pending_idx
  on public.document_chunks (document_id, chunk_index)
  where embedding is null;

-- 2) Índice de busca por palavras: sem a "lista pendente", que de tempos em tempos
--    trava uma gravação por vários segundos (causa comum do statement timeout).
alter index if exists public.document_chunks_fts_idx set (fastupdate = off);
select gin_clean_pending_list('public.document_chunks_fts_idx'::regclass)
where exists (select 1 from pg_class where relname = 'document_chunks_fts_idx');

-- 3) Gravações dos livros com mais folga de tempo (o padrão do Supabase é 8 s).
alter role authenticated set statement_timeout = '30s';
notify pgrst, 'reload config';

-- 4) Senha da fila (o agendador usa para chamar o site).
insert into public.app_secrets (key, value)
values ('queue_token', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (key) do nothing;

-- 5) Agendador: a cada minuto chama o site para continuar a indexação, mesmo com a aba fechada.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('embed-queue') where exists (select 1 from cron.job where jobname = 'embed-queue');

select cron.schedule('embed-queue', '* * * * *', $cron$
  select net.http_post(
    url := 'https://rpgfichamake.vercel.app/api/public/embed-queue',
    headers := jsonb_build_object('x-queue-token', (select value from public.app_secrets where key = 'queue_token'), 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000)
  where exists (select 1 from public.document_chunks where embedding is null limit 1);
$cron$);

-- 6) Livros marcados "Busca por significado indisponível" voltam para a fila
--    (o texto continua salvo; só os vetores que faltam são refeitos).
update public.documents
set status = 'processing', error = null
where extracted and error like 'Busca por significado indisponível%';

-- 7) Conferência: o agendador existe? (deve aparecer 1 linha "embed-queue")
select jobname, schedule, active from cron.job where jobname = 'embed-queue';
