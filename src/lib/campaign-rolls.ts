import { supabase } from "@/integrations/supabase/client";
import { onRoll, type RollEvent } from "@/lib/roll-events";

/** Total que aparece para o mestre: teste de ataque e dano juntos, ou o total comum. */
export function rollTotal(e: RollEvent): number | null {
  return e.total ?? e.attack ?? e.damage ?? null;
}

/**
 * Enquanto o dono da ficha estiver nela, cada rolagem vai para as campanhas em que a ficha
 * está vinculada como jogador. O mestre vê na aba "Rolagens"; as rolagens do mestre não entram.
 */
export function shareRollsWithCampaigns(characterId: string, name: () => string) {
  let campaigns: Promise<string[]> | null = null;
  const load = async () => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return [];
    const { data } = await supabase
      .from("campaign_members")
      .select("campaign_id")
      .eq("character_id", characterId)
      .eq("user_id", u.user.id)
      .eq("role", "player");
    return (data ?? []).map((m) => m.campaign_id);
  };
  return onRoll((e) => {
    campaigns ??= load();
    void campaigns.then(async (ids) => {
      if (!ids.length) return;
      const detail = [
        e.attack != null && e.damage != null ? `Ataque ${e.attack} · Dano ${e.damage}` : null,
        e.detail ?? null,
      ]
        .filter(Boolean)
        .join(" — ");
      await supabase.from("campaign_rolls").insert(
        ids.map((campaign_id) => ({
          campaign_id,
          character_id: characterId,
          character_name: name(),
          title: e.title.slice(0, 200),
          total: rollTotal(e),
          detail: detail.slice(0, 1000) || null,
          crit: !!e.crit,
        })),
      );
    });
  });
}
