import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizeSheet } from "@/lib/sheets";
import type { Database } from "@/integrations/supabase/types";

/** Busca pública de ficha compartilhada (sem login) — apenas fichas com token. */
export const getPublicSheet = createServerFn({ method: "GET" })
  .inputValidator((data) => z.object({ token: z.string().min(8).max(64) }).parse(data))
  .handler(async ({ data }) => {
    const supabasePublic = createClient<Database>(
      (process.env['SUPABASE_URL'] || import.meta.env['VITE_SUPABASE_URL'])!,
      (process.env['SUPABASE_PUBLISHABLE_KEY'] || process.env['SUPABASE_ANON_KEY'] || import.meta.env['VITE_SUPABASE_PUBLISHABLE_KEY'])!,
      { auth: { storage: undefined, persistSession: false, autoRefreshToken: false } },
    );
    const { data: row, error } = await supabasePublic
      .from("characters")
      .select("name, system, kind, data")
      .eq("public_token", data.token)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) return null;
    return { name: row.name, system: row.system, kind: row.kind, sheet: normalizeSheet(row.data) };
  });

/** Ativa/desativa o link público de uma ficha do usuário logado. */
export const toggleSheetShare = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ id: z.string().uuid(), enable: z.boolean() }).parse(data))
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    const token = data.enable ? crypto.randomUUID().replace(/-/g, "").slice(0, 20) : null;
    const { error } = await context.supabase
      .from("characters")
      .update({ public_token: token })
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { token };
  });
