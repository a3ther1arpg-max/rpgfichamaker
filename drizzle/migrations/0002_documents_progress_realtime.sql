alter table public.documents add column if not exists progress smallint not null default 0;
alter table public.documents replica identity full;
alter table public.characters replica identity full;
alter publication supabase_realtime add table public.documents;
alter publication supabase_realtime add table public.characters;
update public.documents set status = 'error', error = 'Processamento interrompido. Clique em Reprocessar.' where status = 'processing';