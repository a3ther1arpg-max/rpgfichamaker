CREATE TABLE public.combats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  system text NOT NULL DEFAULT 'ordem',
  state jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.combats TO authenticated;
GRANT ALL ON public.combats TO service_role;
ALTER TABLE public.combats ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own combats" ON public.combats FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE public.combat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  combat_id uuid NOT NULL REFERENCES public.combats(id) ON DELETE CASCADE,
  role text NOT NULL,
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX combat_messages_combat_idx ON public.combat_messages(combat_id, created_at);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.combat_messages TO authenticated;
GRANT ALL ON public.combat_messages TO service_role;
ALTER TABLE public.combat_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own combat messages" ON public.combat_messages FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.combats c WHERE c.id = combat_id AND c.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.combats c WHERE c.id = combat_id AND c.user_id = auth.uid()));

ALTER TABLE public.combats REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.combats;