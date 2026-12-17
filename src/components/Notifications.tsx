// Sino de notificações: convites de campanha para aceitar ou recusar (atualiza em tempo real).

import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Check, Crown, Loader2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/use-session";

export function Notifications() {
  const { session } = useSession();
  const me = session?.user.id;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const { data: invites = [] } = useQuery({
    queryKey: ["invites", me],
    enabled: !!me,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_invites");
      if (error) return []; // convites.sql ainda não rodado: sem notificações
      return data ?? [];
    },
  });

  // Convite novo chega na hora
  useEffect(() => {
    if (!me) return;
    const ch = supabase
      .channel(`invites-${me}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "campaign_invites", filter: `user_id=eq.${me}` },
        () => {
          qc.invalidateQueries({ queryKey: ["invites", me] });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [me, qc]);

  // Fecha ao clicar fora
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  async function respond(id: string, accept: boolean) {
    setBusy(id);
    setErr(null);
    const { data: campaignId, error } = await supabase.rpc("respond_invite", {
      _invite: id,
      _accept: accept,
    });
    setBusy(null);
    if (error) return setErr(error.message);
    qc.invalidateQueries({ queryKey: ["invites", me] });
    qc.invalidateQueries({ queryKey: ["campaigns"] });
    if (accept && campaignId) {
      setOpen(false);
      navigate({ to: "/campanhas/$id", params: { id: campaignId } });
    }
  }

  const count = invites.length;
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="relative rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        aria-label={count ? `${count} notificação(ões)` : "Notificações"}
        title="Notificações"
      >
        <Bell className={`size-4 ${count ? "text-foreground" : ""}`} />
        {count > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full bg-primary text-[9px] font-bold text-primary-foreground shadow-[0_0_10px_var(--crimson-glow)] animate-pulse">
            {count}
          </span>
        )}
      </button>
      {open && (
        <div className="animate-rise absolute left-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-white/10 bg-[oklch(0.13_0_0)] shadow-2xl">
          <div className="border-b border-border px-4 py-2.5 text-xs font-bold uppercase tracking-[0.16em] text-foreground">
            Notificações
          </div>
          {err && <p className="px-4 pt-2 text-xs text-destructive">{err}</p>}
          <div className="max-h-96 overflow-y-auto">
            {count === 0 && (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">Nada por aqui.</p>
            )}
            {invites.map((inv) => (
              <div
                key={inv.id}
                className="flex gap-3 border-b border-white/5 px-4 py-3 last:border-0"
              >
                <div className="size-12 shrink-0 overflow-hidden rounded-lg bg-gradient-to-br from-primary/30 to-card">
                  {inv.cover_url ? (
                    <img src={inv.cover_url} alt="" className="size-full object-cover" />
                  ) : (
                    <Crown className="m-3 size-6 text-primary" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">
                      {inv.invited_by_name ?? "Um mestre"}
                    </span>{" "}
                    convidou você para
                  </p>
                  <p className="truncate text-sm font-semibold text-foreground">
                    {inv.campaign_name}
                  </p>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={() => void respond(inv.id, true)}
                      className="flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground hover:brightness-110 disabled:opacity-60"
                    >
                      {busy === inv.id ? (
                        <Loader2 className="size-3 animate-spin" />
                      ) : (
                        <Check className="size-3" />
                      )}{" "}
                      Aceitar
                    </button>
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={() => void respond(inv.id, false)}
                      className="flex items-center gap-1 rounded-md border border-white/10 px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground disabled:opacity-60"
                    >
                      <X className="size-3" /> Recusar
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
