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