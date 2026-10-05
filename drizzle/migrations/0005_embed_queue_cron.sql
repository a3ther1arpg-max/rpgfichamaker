-- lovable-cron-fallback-reviewed: embeddings must continue after the browser tab closes; job exits immediately when no pending chunks
insert into public.app_secrets (key, value)
values ('queue_token', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (key) do nothing;

select cron.schedule('embed-queue', '* * * * *', $cron$
  select net.http_post(
    url := 'https://project--fdb7b23e-3551-4176-8f99-02ec6c554ef5-dev.lovable.app/api/public/embed-queue',
    headers := jsonb_build_object('x-queue-token', (select value from public.app_secrets where key = 'queue_token'), 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000)
  where exists (select 1 from public.document_chunks where embedding is null);
$cron$);