-- Notas e mapas mentais da campanha ficam só com o mestre.
-- Rode uma vez no SQL Editor do Supabase (depois de campanha-notas-mapa.sql).
drop policy if exists "players read shared notes" on public.campaign_notes;
drop policy if exists "players read shared boards" on public.campaign_boards;
update public.campaign_notes set shared = false where shared;
update public.campaign_boards set shared = false where shared;
