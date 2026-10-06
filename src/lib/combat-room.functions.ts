import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Entra numa sala de combate pelo código do convite. */
export const joinCombat = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ code: z.string().min(4).max(40) }).parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: combat } = await supabaseAdmin
      .from("combats")
      .select("id, user_id")
      .eq("invite_code", data.code)
      .maybeSingle();
    if (!combat) throw new Error("Convite inválido ou expirado.");
    if (combat.user_id !== context.userId) {
      const email = (context.claims as { email?: string }).email ?? "";
      const { data: prof } = await supabaseAdmin.from("profiles").select("display_name").eq("id", context.userId).maybeSingle();
      await supabaseAdmin
        .from("combat_members")
        .upsert(
          { combat_id: combat.id, user_id: context.userId, display_name: prof?.display_name ?? email.split("@")[0] ?? "Jogador" },
          { onConflict: "combat_id,user_id", ignoreDuplicates: true },
        );
    }
    return { id: combat.id };
  });

/** Escolhe a ficha do jogador na sala (lida com o admin porque a ficha é do próprio usuário). */
export const pickRoomSheet = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ combatId: z.string().uuid(), characterId: z.string().uuid().nullable() }).parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    if (data.characterId) {
      const { data: ch } = await context.supabase.from("characters").select("id").eq("id", data.characterId).eq("user_id", context.userId).maybeSingle();
      if (!ch) throw new Error("Ficha não encontrada.");
    }
    const { error } = await context.supabase
      .from("combat_members")
      .update({ character_id: data.characterId })
      .eq("combat_id", data.combatId)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Dono inicia: coloca os personagens dos jogadores da sala no combate. */
export const startRoom = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ combatId: z.string().uuid() }).parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const C = await import("@/lib/combat");
    const { data: combat } = await supabaseAdmin
      .from("combats")
      .select("id, user_id, state")
      .eq("id", data.combatId)
      .maybeSingle();
    if (!combat || combat.user_id !== context.userId) throw new Error("Só quem criou o combate pode iniciar.");
    const state = C.normalizeState(combat.state);
    // Fichas que o dono escolheu na criação ficam com ele
    for (const c of state.combatants) if (c.side === "player" && !c.userId) c.userId = combat.user_id;

    const { data: members } = await supabaseAdmin
      .from("combat_members")
      .select("user_id, character_id")
      .eq("combat_id", data.combatId);
    const ids = (members ?? []).map((m) => m.character_id).filter(Boolean) as string[];
    if (ids.length) {
      const { data: sheets } = await supabaseAdmin.from("characters").select("id, user_id, data").in("id", ids);
      for (const m of members ?? []) {
        const row = sheets?.find((s) => s.id === m.character_id && s.user_id === m.user_id);
        if (!row || state.combatants.some((c) => c.sheetId === row.id)) continue;
        const c = C.combatantFromSheet(C.normalizeSheet(row.data), row.id, "player");
        c.userId = m.user_id;
        state.combatants.push(c);
      }
    }
    await supabaseAdmin.from("combats").update({ state: state as never, updated_at: new Date().toISOString() }).eq("id", data.combatId);
    return { ok: true };
  });
