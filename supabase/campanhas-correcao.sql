-- Correção: criar campanha dava erro de permissão logo após inserir.
-- Rode uma vez no SQL Editor do Supabase (depois de já ter rodado campanhas.sql).
drop policy if exists "campaign members read" on public.campaigns;
create policy "campaign members read" on public.campaigns for select to authenticated
  using (owner_id = auth.uid() or public.is_campaign_member(id, auth.uid()));

-- Mesmo cuidado para quem acabou de entrar: lê a própria linha de membro sem depender da função
drop policy if exists "members read members" on public.campaign_members;
create policy "members read members" on public.campaign_members for select to authenticated
  using (user_id = auth.uid() or public.is_campaign_member(campaign_id, auth.uid()));
