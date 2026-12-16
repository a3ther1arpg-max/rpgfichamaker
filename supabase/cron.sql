-- Processa os PDFs da Biblioteca em segundo plano, mesmo com o site fechado.
-- Substitui a migration 0005, que chamava um endereço do Lovable.
-- Rode UMA vez no SQL Editor do Supabase, depois do setup.sql.
-- Se mudar o endereço do site, troque a URL abaixo e rode de novo.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('embed-queue') where exists (select 1 from cron.job where jobname = 'embed-queue');

select cron.schedule('embed-queue', '* * * * *', $cron$
  select net.http_post(
    url := 'https://rpgfichamake.vercel.app/api/public/embed-queue',
    headers := jsonb_build_object('x-queue-token', (select value from public.app_secrets where key = 'queue_token'), 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000)
  where exists (select 1 from public.document_chunks where embedding is null);
$cron$);
