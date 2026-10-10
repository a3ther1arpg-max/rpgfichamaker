import { createFileRoute, notFound } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import ReactMarkdown from "react-markdown";
import { Copy, Dices, Loader2, Lock, Minus, Plus, Skull, Swords, Users } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useSession } from "@/hooks/use-session";
import { pickRoomSheet, startRoom } from "@/lib/combat-room.functions";
import { supabase } from "@/integrations/supabase/client";
import { ChatComposer } from "@/components/chat/ChatComposer";
import { SIDE_LABEL, combatantFromSheet, currentCombatant, normalizeSheet, normalizeState, turnOrder, type CombatState, type Pool } from "@/lib/combat";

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
    const { data: combat } = await supabase.from("combats").select("id, user_id, invite_code, title, system, state").eq("id", params.id).maybeSingle();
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
  errorComponent: ({ error }) => {
    // Após publicar uma versão nova, abas abertas podem misturar arquivos antigos e novos
    // ("x is not a function"). Recarrega a página uma vez automaticamente.
    useEffect(() => {
      const key = "combat-reload-once";
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, "1");
        window.location.reload();
      } else {
        setTimeout(() => sessionStorage.removeItem(key), 10000);
      }
    }, []);
    return (
      <div className="mx-auto max-w-lg p-8 text-center">
        <p className="text-foreground">Não consegui abrir este combate.</p>
        <p className="mt-1 text-xs text-muted-foreground">{(error as Error).message}</p>
        <button onClick={() => window.location.reload()} className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground">Recarregar</button>
      </div>
    );
  },
  notFoundComponent: () => <p className="p-8 text-center text-muted-foreground">Combate não encontrado ou você não tem acesso.</p>,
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
          // Renova o login se estiver vencendo, para não dar "Não autorizado"
          let { data } = await supabase.auth.getSession();
          const exp = data.session?.expires_at ?? 0;
          if (!data.session || exp * 1000 < Date.now() + 60_000) {
            const r = await supabase.auth.refreshSession();
            if (r.data.session) data = { session: r.data.session };
          }
          return data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {};
        },
      }),
    [id],
  );
  const { messages, sendMessage, status, stop, error, setMessages } = useChat({ id: `combat-${id}`, transport, messages: initial });
  const busy = status === "submitted" || status === "streaming";
  const bottom = useRef<HTMLDivElement>(null);
  const scrollBox = useRef<HTMLDivElement>(null);

  const { session } = useSession();
  const me = session?.user.id;
  const isOwner = me === combat.user_id;
  const queryClient = useQueryClient();
  const startRoomFn = useServerFn(startRoom);
  const pickFn = useServerFn(pickRoomSheet);
  const [starting, setStarting] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);

  const { data: members = [] } = useQuery({
    queryKey: ["combat-members", id],
    queryFn: async () => {
      const { data } = await supabase.from("combat_members").select("user_id, character_id, display_name").eq("combat_id", id);
      return data ?? [];
    },
  });
  const { data: mySheets = [] } = useQuery({
    queryKey: ["my-sheets-for-room", me],
    enabled: !!me,
    queryFn: async () => {
      const { data } = await supabase.from("characters").select("id, name, kind, data").eq("user_id", me!).order("updated_at", { ascending: false });
      return data ?? [];
    },
  });
  const [addSheet, setAddSheet] = useState("");
  const [addSide, setAddSide] = useState<"player" | "ally" | "enemy">("player");

  async function saveState(next: CombatState) {
    setState(next);
    const { error } = await supabase.from("combats").update({ state: next as never, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) setRoomError(error.message);
  }
  function addFromSheet() {
    const row = mySheets.find((s) => s.id === addSheet);
    if (!row) return;
    const c = combatantFromSheet(normalizeSheet(row.data), row.id, addSide);
    if (addSide === "player") c.userId = me;
    void saveState({ ...state, combatants: [...state.combatants, c] });
    setAddSheet("");
  }
  function removeCombatant(cid: string) {
    void saveState({ ...state, combatants: state.combatants.filter((c) => c.id !== cid) });
  }

  // Sala ao vivo: novos membros e mensagens de outros jogadores
  const busyRef = useRef(false);
  busyRef.current = busy;
  useEffect(() => {
    const reload = async () => {
      if (busyRef.current) return;
      const { data: rows } = await supabase.from("combat_messages").select("id, role, content").eq("combat_id", id).order("created_at", { ascending: true });
      if (rows) setMessages(rows.map((r) => ({ id: r.id, role: r.role as "user" | "assistant", parts: [{ type: "text" as const, text: r.content }] })));
    };
    const ch = supabase
      .channel(`combat-room-${id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "combat_members", filter: `combat_id=eq.${id}` }, () =>
        queryClient.invalidateQueries({ queryKey: ["combat-members", id] }),
      )
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "combat_messages", filter: `combat_id=eq.${id}` }, () => void reload())
      .subscribe();
    const poll = setInterval(() => void reload(), 8000);
    return () => {
      clearInterval(poll);
      supabase.removeChannel(ch);
    };
  }, [id, queryClient, setMessages]);

  async function begin() {
    setStarting(true);
    setRoomError(null);
    try {
      await startRoomFn({ data: { combatId: id } });
      sendMessage({ text: START_TEXT });
    } catch (e) {
      setRoomError((e as Error).message);
    } finally {
      setStarting(false);
    }
  }

  // Só segue o fim da conversa se o usuário já estiver perto do fim (não puxa quem subiu para ler).
  const stick = useRef(true);
  useEffect(() => {
    const el = scrollBox.current;
    if (!el) return;
    const onScroll = () => {
      stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [messages.length === 0]);
  // Chaves obrigatórias: no Chrome novo scrollIntoView devolve uma Promise ("l is not a function").
  useEffect(() => {
    const el = scrollBox.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages, status]);

  const cur = currentCombatant(state);
  const inLobby = state.status === "setup" && messages.length === 0 && !busy;
  const myTurn =
    state.status === "active"
      ? cur?.userId
        ? cur.userId === me || (isOwner && cur.userId === combat.user_id)
        : isOwner
      : isOwner;
  const inviteUrl = typeof window !== "undefined" ? `${window.location.origin}/combates/entrar/${combat.invite_code}` : "";
  const myMember = members.find((m) => m.user_id === me);

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="border-b border-border px-4 py-3">
          <h1 className="truncate font-display text-lg font-bold text-foreground text-glow-crimson">{combat.title}</h1>
          {cur && <p className="text-xs text-muted-foreground">Vez de <span className="text-primary">{cur.name}</span></p>}
        </div>
        <div ref={scrollBox} className="scrollbar-thin-dark flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6">
            {inLobby && (
              <div className="rounded-2xl border border-border bg-card p-5">
                <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-foreground">
                  <Users className="size-5 text-primary" /> Sala de espera
                </h2>
                {isOwner && (
                  <div className="mt-3">
                    <p className="text-xs text-muted-foreground">Convide os jogadores com este link:</p>
                    <div className="mt-1 flex gap-2">
                      <input readOnly value={inviteUrl} className="min-w-0 flex-1 rounded-lg border border-input bg-background px-3 py-2 text-xs text-foreground" />
                      <button onClick={() => navigator.clipboard.writeText(inviteUrl)} className="flex items-center gap-1 rounded-lg border border-border px-3 py-2 text-xs text-foreground hover:border-primary">
                        <Copy className="size-3.5" /> Copiar
                      </button>
                    </div>
                  </div>
                )}
                <div className="mt-4 space-y-2">
                  <div className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground">
                    Mestre da sala {isOwner ? "(você)" : ""}
                  </div>
                  {state.combatants.length > 0 && (
                    <ul className="space-y-1">
                      {state.combatants.map((c) => (
                        <li key={c.id} className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground">
                          <span>
                            {c.name} <span className="text-xs text-muted-foreground">· {c.side === "player" ? "Jogador" : `${SIDE_LABEL[c.side]} (IA controla)`}</span>
                          </span>
                          {isOwner && (
                            <button onClick={() => removeCombatant(c.id)} className="text-xs text-muted-foreground hover:text-destructive">Remover</button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {isOwner && (
                    <div className="rounded-lg border border-dashed border-border p-3">
                      <p className="text-xs text-muted-foreground">Adicionar ficha ao combate</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <select value={addSheet} onChange={(e) => setAddSheet(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground">
                          <option value="">Escolha uma ficha</option>
                          {mySheets.map((s) => (
                            <option key={s.id} value={s.id}>{s.name}</option>
                          ))}
                        </select>
                        <select value={addSide} onChange={(e) => setAddSide(e.target.value as "player")} className="rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground">
                          <option value="player">Meu personagem (eu jogo)</option>
                          <option value="ally">NPC aliado (IA)</option>
                          <option value="enemy">NPC inimigo (IA)</option>
                        </select>
                        <button onClick={addFromSheet} disabled={!addSheet} className="flex items-center gap-1 rounded-lg border border-border px-3 py-2 text-sm text-foreground hover:border-primary disabled:opacity-50">
                          <Plus className="size-3.5" /> Adicionar
                        </button>
                      </div>
                    </div>
                  )}
                  {members.map((m) => (
                    <div key={m.user_id} className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground">
                      {m.display_name ?? "Jogador"} {m.user_id === me ? "(você)" : ""} ·{" "}
                      <span className={m.character_id ? "text-primary" : "text-muted-foreground"}>
                        {m.character_id ? "ficha escolhida" : "escolhendo ficha..."}
                      </span>
                    </div>
                  ))}
                  {members.length === 0 && <p className="text-xs text-muted-foreground">Nenhum jogador entrou ainda. Você também pode jogar sozinho.</p>}
                </div>
                {myMember && (
                  <div className="mt-4">
                    <label className="text-xs text-muted-foreground">Seu personagem</label>
                    <select
                      value={myMember.character_id ?? ""}
                      onChange={async (e) => {
                        await pickFn({ data: { combatId: id, characterId: e.target.value || null } });
                        queryClient.invalidateQueries({ queryKey: ["combat-members", id] });
                      }}
                      className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground"
                    >
                      <option value="">Escolha uma ficha</option>
                      {mySheets.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                )}
                {isOwner ? (
                  <button onClick={begin} disabled={starting} className="mt-5 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
                    {starting ? <Loader2 className="size-4 animate-spin" /> : <Swords className="size-4" />} Iniciar combate e rolar iniciativa
                  </button>
                ) : (
                  <p className="mt-5 text-sm text-muted-foreground">Aguardando o mestre da sala iniciar...</p>
                )}
                {roomError && <p className="mt-2 text-sm text-destructive">{roomError}</p>}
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
            {error && <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2 text-sm text-destructive">{error.message && error.message.length < 200 ? error.message : "Falha na narração. Envie de novo."}</div>}
            <div ref={bottom} />
          </div>
        </div>
        <div className="border-t border-border px-4 py-3">
          <div className="mx-auto w-full max-w-3xl">
            <ChatComposer onSubmit={(text) => sendMessage({ text })} onStop={stop} busy={busy} disabled={state.status === "ended" || inLobby || !myTurn} />
            <p className="mt-1 flex items-center justify-center gap-1 text-center text-[11px] text-muted-foreground">
              {!myTurn && !busy ? (
                <>
                  <Lock className="size-3" /> {state.status === "active" ? `Aguarde: é a vez de ${cur?.name ?? "outro combatente"}.` : "Aguarde o mestre da sala."}
                </>
              ) : (
                `Descreva a ação${cur ? ` de ${cur.name}` : ""}, ex.: "atiro com a pistola no Anfitrião".`
              )}
            </p>
          </div>
        </div>
      </div>
      <aside className="scrollbar-thin-dark max-h-[40vh] overflow-y-auto border-t border-border bg-sidebar p-4 lg:max-h-none lg:w-80 lg:border-l lg:border-t-0">
        <Panel combatId={id} state={state} />
      </aside>
    </div>
  );
}
