import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dices, Loader2, Sparkles, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { missingTable, type CampaignCharacter } from "@/components/campaign/shared";

type Roll = {
  id: string;
  user_id: string;
  character_id: string | null;
  character_name: string | null;
  title: string;
  total: number | null;
  detail: string | null;
  crit: boolean;
  created_at: string;
};

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

/** Só o mestre: as rolagens que os jogadores fazem nas próprias fichas, ao vivo. */
export function CampaignRolls({
  campaignId,
  characters,
  members,
}: {
  campaignId: string;
  characters: CampaignCharacter[];
  members: { user_id: string; display_name: string | null; role: string }[];
}) {
  const qc = useQueryClient();
  const key = ["campaign-rolls", campaignId];
  const [who, setWho] = useState<string>("");
  const {
    data: rolls = [],
    error,
    isLoading,
  } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("campaign_rolls")
        .select("*")
        .eq("campaign_id", campaignId)
        .order("created_at", { ascending: false })
        .limit(150);
      if (error) throw error;
      return data as Roll[];
    },
  });

  useEffect(() => {
    const ch = supabase
      .channel(`campaign-rolls-${campaignId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "campaign_rolls",
          filter: `campaign_id=eq.${campaignId}`,
        },
        (p) =>
          qc.setQueryData<Roll[]>(key, (old) =>
            [p.new as Roll, ...(old ?? []).filter((r) => r.id !== (p.new as Roll).id)].slice(
              0,
              150,
            ),
          ),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId, qc]);

  const players = members.filter((m) => m.role === "player");
  const shown = useMemo(() => (who ? rolls.filter((r) => r.user_id === who) : rolls), [rolls, who]);
  const image = (r: Roll) => characters.find((c) => c.id === r.character_id)?.sheet.image;
  const playerName = (uid: string) =>
    members.find((m) => m.user_id === uid)?.display_name ?? "Jogador";

  async function clear() {
    if (!confirm("Apagar todo o histórico de rolagens dos jogadores?")) return;
    await supabase.from("campaign_rolls").delete().eq("campaign_id", campaignId);
    qc.setQueryData<Roll[]>(key, []);
  }

  if (isLoading)
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="size-5 animate-spin text-primary" />
      </div>
    );
  if (error)
    return (
      <p className="rounded-2xl border border-dashed border-white/15 px-6 py-10 text-center text-sm text-muted-foreground">
        {missingTable(error)
          ? "Rode o arquivo supabase/campanha-notas-mapa.sql no Supabase para ver as rolagens dos jogadores."
          : (error as Error).message}
      </p>
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setWho("")}
          className={`rounded-full border px-3 py-1 text-xs font-semibold ${who === "" ? "border-primary/60 bg-primary/15 text-foreground" : "border-white/10 text-muted-foreground hover:text-foreground"}`}
        >
          Todos
        </button>
        {players.map((m) => (
          <button
            key={m.user_id}
            type="button"
            onClick={() => setWho(m.user_id)}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${who === m.user_id ? "border-primary/60 bg-primary/15 text-foreground" : "border-white/10 text-muted-foreground hover:text-foreground"}`}
          >
            {m.display_name ?? "Jogador"}
          </button>
        ))}
        <span className="ml-auto text-[11px] text-muted-foreground">
          Ao vivo · só você vê · suas rolagens não entram aqui
        </span>
        {rolls.length > 0 && (
          <button
            type="button"
            onClick={() => void clear()}
            className="rounded-md p-1.5 text-muted-foreground hover:text-destructive"
            aria-label="Limpar histórico"
            title="Limpar histórico"
          >
            <Trash2 className="size-3.5" />
          </button>
        )}
      </div>

      {shown.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-white/15 px-6 py-14 text-center text-sm text-muted-foreground">
          <Dices className="size-8 text-primary/60" />
          Nenhuma rolagem ainda. Quando um jogador rolar na própria ficha vinculada a esta campanha,
          aparece aqui na hora.
        </div>
      ) : (
        <ul className="space-y-2">
          {shown.map((r, i) => {
            const img = image(r);
            return (
              <li
                key={r.id}
                style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}
                className={`flex animate-rise items-center gap-3 rounded-xl border bg-card/60 px-3 py-2.5 ${r.crit ? "border-amber-400/60 shadow-[0_0_24px_-10px_oklch(0.8_0.15_85)]" : "border-border"}`}
              >
                <div className="size-10 shrink-0 overflow-hidden rounded-lg bg-gradient-to-br from-primary/25 to-card ring-1 ring-white/10">
                  {img ? (
                    <img src={img} alt="" className="size-full object-cover" />
                  ) : (
                    <span className="flex size-full items-center justify-center font-display text-lg font-bold text-foreground/70">
                      {(r.character_name ?? "?").slice(0, 1).toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="truncate text-sm font-semibold text-foreground">
                      {r.character_name ?? "Personagem"}
                    </span>
                    <span className="truncate text-[11px] text-muted-foreground">
                      {playerName(r.user_id)} · {time(r.created_at)}
                    </span>
                  </div>
                  <div className="truncate text-xs text-foreground/80">{r.title}</div>
                  {r.detail && (
                    <div
                      className="truncate font-mono text-[11px] text-muted-foreground"
                      title={r.detail}
                    >
                      {r.detail}
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 flex-col items-end">
                  {r.crit && (
                    <span className="flex items-center gap-0.5 text-[10px] font-bold uppercase text-amber-300">
                      <Sparkles className="size-3" /> Crítico
                    </span>
                  )}
                  <span className="font-display text-2xl font-bold tabular-nums text-foreground">
                    {r.total ?? "—"}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
