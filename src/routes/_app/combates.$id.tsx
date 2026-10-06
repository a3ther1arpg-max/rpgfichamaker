import { createFileRoute, notFound } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import ReactMarkdown from "react-markdown";
import { Dices, Loader2, Minus, Plus, Skull, Swords } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ChatComposer } from "@/components/chat/ChatComposer";
import { SIDE_LABEL, currentCombatant, normalizeState, turnOrder, type CombatState, type Pool } from "@/lib/combat";

export const Route = createFileRoute("/_app/combates/$id")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Combate — FichaMaker" },
      { name: "description", content: "Combate narrado pela IA." },
      { property: "og:title", content: "Combate — FichaMaker" },
      { property: "og:description", content: "Combate narrado pela IA." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: async ({ params }) => {
    const { data: combat } = await supabase.from("combats").select("id, title, system, state").eq("id", params.id).maybeSingle();
    if (!combat) throw notFound();
    const { data: rows } = await supabase
      .from("combat_messages")
      .select("id, role, content")
      .eq("combat_id", params.id)
      .order("created_at", { ascending: true });
    const messages: UIMessage[] = (rows ?? []).map((r) => ({
      id: r.id,
      role: r.role as "user" | "assistant",
      parts: [{ type: "text" as const, text: r.content }],
    }));
    return { combat, messages };
  },
  component: CombatPage,
});

const START_TEXT = "Prepare e inicie o combate: busque a ameaça, adicione-a, role a iniciativa de todos e descreva a cena.";

const TOOL_LABEL: Record<string, string> = {
  read_url: "Lendo a página da ameaça",
  search_documents: "Consultando seus livros",
  search_web: "Pesquisando na web",
  add_combatant: "Adicionando combatente",
  set_initiative: "Definindo iniciativa",
  update_combatant: "Atualizando ficha",
  next_turn: "Próximo turno",
  remove_combatant: "Removendo combatente",
  end_combat: "Encerrando combate",
};

function ToolPart({ part }: { part: Record<string, unknown> }) {
  const name = String(part["type"]).replace("tool-", "");
  const done = part["state"] === "output-available";
  if (name === "roll_dice" && done) {
    const o = part["output"] as { label?: string; expression?: string; total?: number; detail?: string; error?: string };
    return (
      <div className="my-1 inline-flex items-center gap-2 rounded-lg border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs text-foreground">
        <Dices className="size-3.5 text-primary" />
        {o.label && <span className="text-muted-foreground">{o.label}:</span>}
        <span>{o.expression}</span>=<b className="text-sm text-primary">{o.total ?? o.error}</b>
        <span className="text-muted-foreground">{o.detail}</span>
      </div>
    );
  }
  return (
    <div className="my-1 flex items-center gap-2 text-xs text-muted-foreground">
      {done ? <Swords className="size-3 text-primary" /> : <Loader2 className="size-3 animate-spin text-primary" />}
      {TOOL_LABEL[name] ?? name}
    </div>
  );
}

function Bar({ label, pool, color }: { label: string; pool?: Pool | undefined; color: string }) {
  if (!pool) return null;
  const pct = pool.max ? Math.max(0, Math.min(100, (pool.current / pool.max) * 100)) : 0;
  return (
    <div className="flex items-center gap-2 text-[11px]">
      <span className="w-8 text-muted-foreground">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded bg-secondary">
        <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="w-12 text-right tabular-nums text-foreground">{pool.current}/{pool.max}</span>
    </div>
  );
}

function Panel({ combatId, state }: { combatId: string; state: CombatState }) {
  const order = turnOrder(state);
  const cur = currentCombatant(state);

  async function adjust(id: string, delta: number) {
    const next = structuredClone(state);
    const c = next.combatants.find((x) => x.id === id);
    if (!c) return;
    c.pv.current = Math.max(0, Math.min(c.pv.max, c.pv.current + delta));
    await supabase.from("combats").update({ state: next as never }).eq("id", combatId);
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg font-semibold text-foreground">Iniciativa</h2>
        <span className="text-xs text-muted-foreground">
          {state.status === "setup" ? "Preparando" : state.status === "ended" ? "Encerrado" : `Rodada ${state.round}`}
        </span>
      </div>
      {state.threat && (
        <div className="rounded-lg border border-border bg-secondary/40 px-3 py-2 text-xs text-muted-foreground">
          Ameaça: <span className="text-foreground">{state.threat.name}</span>
        </div>
      )}
      {order.map((c) => {
        const down = c.pv.current <= 0;
        const active = cur?.id === c.id;
        return (
          <div key={c.id} className={`rounded-xl border p-3 ${active ? "border-primary bg-primary/10 shadow-[0_0_18px_-6px] shadow-primary" : "border-border bg-card"} ${down ? "opacity-60" : ""}`}>
            <div className="flex items-center gap-2">
              <span className="w-7 rounded bg-secondary text-center text-xs tabular-nums text-foreground">{c.initiative ?? "–"}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1 truncate text-sm font-semibold text-foreground">
                  {down && <Skull className="size-3.5 text-destructive" />}{c.name}
                </div>
                <div className={`text-[10px] uppercase tracking-wider ${c.side === "enemy" ? "text-primary" : "text-muted-foreground"}`}>
                  {SIDE_LABEL[c.side]} · Def {c.defense}
                </div>
              </div>
              <button onClick={() => adjust(c.id, -1)} className="rounded p-1 text-muted-foreground hover:text-foreground" aria-label="Tirar 1 PV"><Minus className="size-3" /></button>
              <button onClick={() => adjust(c.id, 1)} className="rounded p-1 text-muted-foreground hover:text-foreground" aria-label="Dar 1 PV"><Plus className="size-3" /></button>
            </div>
            <div className="mt-2 space-y-1">
              <Bar label="PV" pool={c.pv} color="bg-primary" />
              <Bar label="PE" pool={c.pe} color="bg-muted-foreground" />
              <Bar label="SAN" pool={c.san} color="bg-foreground/60" />
              <Bar label="PM" pool={c.pm} color="bg-muted-foreground" />
            </div>
            {c.conditions.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {c.conditions.map((x) => (
                  <span key={x} className="rounded-full border border-primary/40 px-2 py-0.5 text-[10px] text-foreground">{x}</span>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function CombatPage() {
  const { id } = Route.useParams();
  const { combat, messages: initial } = Route.useLoaderData();
  const [state, setState] = useState<CombatState>(() => normalizeState(combat.state));

  useEffect(() => {
    const ch = supabase
      .channel(`combat-${id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "combats", filter: `id=eq.${id}` }, (p) => {
        setState(normalizeState((p.new as { state: unknown }).state));
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [id]);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/combat",
        body: { combatId: id },
        headers: async () => {
          const { data } = await supabase.auth.getSession();
          return data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {};
        },
      }),
    [id],
  );
  const { messages, sendMessage, status, stop, error } = useChat({ id: `combat-${id}`, transport, messages: initial });
  const busy = status === "submitted" || status === "streaming";
  const started = useRef(false);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (started.current || initial.length > 0) return;
    const t = setTimeout(() => {
      started.current = true;
      sendMessage({ text: START_TEXT });
    }, 400);
    return () => clearTimeout(t);
  }, [initial.length, sendMessage]);
  useEffect(() => bottom.current?.scrollIntoView({ behavior: "smooth" }), [messages, status]);

  const cur = currentCombatant(state);

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="border-b border-border px-4 py-3">
          <h1 className="truncate font-display text-lg font-bold text-foreground text-glow-crimson">{combat.title}</h1>
          {cur && <p className="text-xs text-muted-foreground">Vez de <span className="text-primary">{cur.name}</span></p>}
        </div>
        <div className="scrollbar-thin-dark flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6">
            {messages.length === 0 && !busy && (
              <div className="py-16 text-center">
                <button onClick={() => sendMessage({ text: START_TEXT })} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
                  <Swords className="size-4" /> Começar combate
                </button>
              </div>
            )}
            {messages.map((m) => (
              <div key={m.id} className={m.role === "user" ? "flex justify-end" : ""}>
                {m.role === "user" ? (
                  <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-sm text-primary-foreground">
                    {m.parts.map((p, i) => (p.type === "text" ? <span key={i}>{p.text}</span> : null))}
                  </div>
                ) : (
                  <div className="text-sm text-foreground">
                    {m.parts.map((p, i) =>
                      p.type === "text" ? (
                        <div key={i} className="prose prose-sm prose-invert max-w-none prose-strong:text-primary">
                          <ReactMarkdown>{p.text}</ReactMarkdown>
                        </div>
                      ) : p.type.startsWith("tool-") ? (
                        <ToolPart key={i} part={p as unknown as Record<string, unknown>} />
                      ) : null,
                    )}
                  </div>
                )}
              </div>
            ))}
            {status === "submitted" && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin text-primary" /> O mestre está pensando...</div>
            )}
            {error && <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2 text-sm text-destructive">Falha na narração. Envie de novo.</div>}
            <div ref={bottom} />
          </div>
        </div>
        <div className="border-t border-border px-4 py-3">
          <div className="mx-auto w-full max-w-3xl">
            <ChatComposer onSubmit={(text) => sendMessage({ text })} onStop={stop} busy={busy} disabled={state.status === "ended"} />
            <p className="mt-1 text-center text-[11px] text-muted-foreground">Descreva a ação do jogador da vez, ex.: "Arthur atira com a pistola no Anfitrião".</p>
          </div>
        </div>
      </div>
      <aside className="scrollbar-thin-dark max-h-[40vh] overflow-y-auto border-t border-border bg-sidebar p-4 lg:max-h-none lg:w-80 lg:border-l lg:border-t-0">
        <Panel combatId={id} state={state} />
      </aside>
    </div>
  );
}
