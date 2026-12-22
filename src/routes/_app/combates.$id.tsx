import { createFileRoute, notFound } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import ReactMarkdown from "react-markdown";
import { Copy, Dices, Loader2, Lock, Plus, Swords, Users } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useSession } from "@/hooks/use-session";
import { pickRoomSheet, startRoom } from "@/lib/combat-room.functions";
import { supabase } from "@/integrations/supabase/client";
import { ChatComposer } from "@/components/chat/ChatComposer";
import { ToolGroup, isToolPart } from "@/components/chat/ToolGroup";
import { MySheetPanel, TurnTracker } from "@/components/combat/CombatPanels";
import { SIDE_LABEL, combatantFromSheet, currentCombatant, normalizeSheet, normalizeState, type CombatState } from "@/lib/combat";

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
  roll_test: "Rolando teste",
  roll_attack: "Rolando ataque",
  next_turn: "Próximo turno",
  remove_combatant: "Removendo combatente",
  end_combat: "Encerrando a sessão",
  use_ability: "Conferindo e usando habilidade",
  move: "Movendo",
  set_positions: "Posicionando",
  roll_dice: "Rolando dados",
};

/** Resumo de uma linha das rolagens da resposta (ex.: "Ataque: acertou, 34 de dano · 2 testes"). */
function rollSummary(parts: Record<string, unknown>[]) {
  const tools = parts.filter((p) => String(p["type"]).startsWith("tool-"));
  const bits: string[] = [];
  for (const p of tools) {
    const name = String(p["type"]).replace("tool-", "");
    const o = p["output"] as Record<string, unknown> | undefined;
    if (!o) continue;
    if (name === "roll_attack") {
      const dmg = (o["damage"] as { total?: number } | null)?.total;
      bits.push(`${o["critical"] ? "CRÍTICO" : o["hit"] === false ? "errou" : "acertou"}${dmg !== undefined && o["hit"] !== false ? ` (${dmg} dano)` : ""}`);
    } else if (name === "roll_test") bits.push(`teste ${o["total"]}${o["success"] === true ? " ✓" : o["success"] === false ? " ✗" : ""}`);
    else if (name === "roll_dice" && o["total"] !== undefined) bits.push(`${o["expression"]} = ${o["total"]}`);
  }
  const others = tools.length - bits.length;
  const head = bits.slice(0, 3).join(" · ");
  return [head, bits.length > 3 ? `+${bits.length - 3} rolagens` : "", others > 0 ? `${others} ação(ões)` : ""].filter(Boolean).join(" · ") || `${tools.length} etapa(s)`;
}

function ToolPart({ part }: { part: Record<string, unknown> }) {
  const name = String(part["type"]).replace("tool-", "");
  const done = part["state"] === "output-available";
  const out = part["output"] as { blocked?: boolean; reason?: string } | undefined;
  if (done && out?.blocked) {
    return (
      <div className="my-1.5 flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-100 animate-rise">
        <Lock className="mt-0.5 size-3.5 shrink-0" />
        <span>
          <b>Ação recusada pelas regras:</b> {out.reason}
        </span>
      </div>
    );
  }
  if (name === "roll_test" && done) {
    const o = part["output"] as { label?: string; rule?: string; dice?: number[]; kept?: number; bonus?: number; total?: number; dc?: number; success?: boolean };
    return (
      <div className="my-1 mr-2 inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-xl border border-white/10 bg-black/30 px-3 py-1.5 text-xs text-foreground animate-rise">
        <Dices className="size-3.5 text-primary" />
        <span className="text-muted-foreground">{o.label}</span>
        <span className="text-muted-foreground">
          {o.rule} [{o.dice?.join(", ")}] → {o.kept}
          {o.bonus ? ` ${o.bonus >= 0 ? "+" : "−"} ${Math.abs(o.bonus)}` : ""} =
        </span>
        <b className="text-sm text-foreground">{o.total}</b>
        {o.dc !== undefined && <span className={o.success ? "text-emerald-300" : "text-primary"}>{o.success ? `passou (DT ${o.dc})` : `falhou (DT ${o.dc})`}</span>}
      </div>
    );
  }
  if (name === "roll_attack" && done) {
    const o = part["output"] as {
      label?: string;
      test?: { rule: string; dice: number[]; kept: number; bonus: number; total: number };
      defense?: number | null;
      hit?: boolean | null;
      critical?: boolean;
      crit?: string;
      damage?: { dice: number[]; multiplier: number; flat?: number; fixed?: string | null; total: number; error?: string } | null;
      applied?: number | null;
      rd?: number | null;
    };
    return (
      <div className={`my-1.5 rounded-xl border px-3 py-2 text-xs text-foreground animate-rise ${o.critical ? "border-primary/60 bg-primary/10" : "border-white/10 bg-black/30"}`}>
        <div className="flex flex-wrap items-center gap-2">
          <Swords className="size-3.5 text-primary" />
          <span className="font-medium">{o.label}</span>
          {o.hit === true && <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">ACERTOU</span>}
          {o.hit === false && <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">ERROU</span>}
          {o.critical && <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-primary-foreground">CRÍTICO</span>}
        </div>
        {o.test && (
          <div className="mt-1 text-muted-foreground">
            Ataque: {o.test.rule} [{o.test.dice.join(", ")}] → {o.test.kept} {o.test.bonus >= 0 ? "+" : "−"} {Math.abs(o.test.bonus)} = <b className="text-foreground">{o.test.total}</b>
            {o.defense != null ? ` vs Defesa ${o.defense}` : ""} · crítico {o.crit}
          </div>
        )}
        {o.damage && !o.damage.error && (
          <div className="mt-0.5 text-muted-foreground">
            Dano{o.damage.multiplier > 1 ? ` crítico (dados ×${o.damage.multiplier})` : ""}: [{o.damage.dice.join(", ")}]
            {o.damage.fixed ? ` + ${o.damage.fixed}` : o.damage.flat ? ` ${o.damage.flat >= 0 ? "+" : "−"} ${Math.abs(o.damage.flat)}` : ""} = <b className="text-sm text-primary">{o.damage.total}</b>
            {o.applied != null && o.applied !== o.damage.total ? ` (aplicado ${o.applied}${o.rd ? ` — RD ${o.rd}` : " após resistência"})` : ""}
          </div>
        )}
      </div>
    );
  }
  if (name === "roll_dice" && done) {
    const o = part["output"] as { label?: string; expression?: string; total?: number; detail?: string; error?: string };
    return (
      <div className="my-1 mr-2 inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/[0.08] px-3 py-1 text-xs text-foreground animate-rise">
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

  // Estado sempre em dia: além do tempo real, recarrega do banco a cada ferramenta concluída,
  // ao fim de cada resposta e a cada 10 s (o aviso em tempo real às vezes não chega).
  const refreshState = useMemo(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    return () => {
      clearTimeout(t);
      t = setTimeout(async () => {
        const { data } = await supabase.from("combats").select("state").eq("id", id).maybeSingle();
        if (data) setState(normalizeState(data.state));
      }, 400);
    };
  }, [id]);
  const doneTools = messages.reduce(
    (n, m) => n + m.parts.filter((p) => p.type.startsWith("tool-") && (p as { state?: string }).state === "output-available").length,
    0,
  );
  useEffect(() => {
    refreshState();
  }, [doneTools, status, refreshState]);
  useEffect(() => {
    const t = setInterval(refreshState, 10_000);
    return () => clearInterval(t);
  }, [refreshState]);

  // Vigia: resposta sem novidade por 2 min → interrompe e avisa (nada de "carregando" infinito).
  const [stalled, setStalled] = useState(false);
  const lastPart = messages[messages.length - 1];
  const progressKey = `${messages.length}:${lastPart?.parts.length ?? 0}:${JSON.stringify(lastPart?.parts[lastPart.parts.length - 1] ?? "").length}`;
  useEffect(() => {
    if (!busy) return;
    setStalled(false);
    const t = setTimeout(() => {
      stop();
      setStalled(true);
    }, 120_000);
    return () => clearTimeout(t);
  }, [busy, progressKey, stop]);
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

  // Minha ficha no combate (o combatente é a verdade para PV/PE/SAN/PM)
  const myCombatant =
    state.combatants.find((c) => c.side === "player" && c.userId === me) ??
    (isOwner ? state.combatants.find((c) => c.side === "player" && (!c.userId || c.userId === me)) : undefined);
  const mySheetRow = mySheets.find((r) => r.id === (myCombatant?.sheetId ?? myMember?.character_id));
  const mySheet = mySheetRow ? normalizeSheet(mySheetRow.data) : undefined;
  const [prefill, setPrefill] = useState<{ text: string } | null>(null);
  const [mobileTab, setMobileTab] = useState<"mesa" | "turnos" | "ficha">("mesa");
  const isMyTurn = state.status === "active" && !!cur && cur.userId === me;

  const lobby = (
    <div className="animate-rise rounded-2xl border border-border bg-card/70 p-6">
      <div className="flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-xl border border-primary/30 bg-primary/10">
          <Users className="size-5 text-primary" />
        </span>
        <div>
          <h2 className="font-logo text-xl font-black text-foreground">Sala de espera</h2>
          <p className="text-xs text-muted-foreground">Monte o grupo. A IA narra a ameaça e os NPCs; cada jogador controla o próprio personagem.</p>
        </div>
      </div>
      {isOwner && (
        <div className="mt-5">
          <p className="text-xs font-medium text-muted-foreground">Convite para os jogadores</p>
          <div className="mt-1.5 flex gap-2">
            <input readOnly value={inviteUrl} onFocus={(e) => e.target.select()} className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-foreground" />
            <button onClick={() => navigator.clipboard.writeText(inviteUrl)} className="flex items-center gap-1 rounded-lg border border-white/10 px-3 py-2 text-xs text-foreground hover:border-primary/50">
              <Copy className="size-3.5" /> Copiar
            </button>
          </div>
        </div>
      )}
      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <div>
          <p className="mb-2 text-xs font-medium text-muted-foreground">Na mesa</p>
          <ul className="space-y-1.5">
            <li className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-foreground">Mestre da sala {isOwner ? "(você)" : ""}</li>
            {members.map((m) => (
              <li key={m.user_id} className="flex items-center justify-between rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-foreground">
                <span>
                  {m.display_name ?? "Jogador"} {m.user_id === me ? "(você)" : ""}
                </span>
                <span className={`text-[11px] ${m.character_id ? "text-emerald-300" : "text-muted-foreground"}`}>{m.character_id ? "pronto" : "escolhendo ficha..."}</span>
              </li>
            ))}
            {state.combatants.map((c) => (
              <li key={c.id} className="flex items-center justify-between rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-foreground">
                <span>
                  {c.name} <span className="text-xs text-muted-foreground">· {c.side === "player" ? "Jogador" : `${SIDE_LABEL[c.side]} (IA)`}</span>
                </span>
                {isOwner && (
                  <button onClick={() => removeCombatant(c.id)} className="text-xs text-muted-foreground hover:text-destructive">
                    Remover
                  </button>
                )}
              </li>
            ))}
            {members.length === 0 && state.combatants.length === 0 && <li className="text-xs text-muted-foreground">Ninguém entrou ainda. Você também pode jogar sozinho.</li>}
          </ul>
        </div>
        <div className="space-y-3">
          {isOwner && (
            <div className="rounded-xl border border-dashed border-white/15 p-3">
              <p className="text-xs font-medium text-muted-foreground">Adicionar ficha ao combate</p>
              <div className="mt-2 grid gap-2">
                <select value={addSheet} onChange={(e) => setAddSheet(e.target.value)} className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-foreground [&>option]:bg-card">
                  <option value="">Escolha uma ficha</option>
                  {mySheets.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <select value={addSide} onChange={(e) => setAddSide(e.target.value as "player")} className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-foreground [&>option]:bg-card">
                    <option value="player">Meu personagem (eu jogo)</option>
                    <option value="ally">NPC aliado (IA)</option>
                    <option value="enemy">NPC inimigo (IA)</option>
                  </select>
                  <button onClick={addFromSheet} disabled={!addSheet} className="flex items-center gap-1 rounded-lg border border-white/10 px-3 py-2 text-sm text-foreground hover:border-primary/50 disabled:opacity-50">
                    <Plus className="size-3.5" /> Adicionar
                  </button>
                </div>
              </div>
            </div>
          )}
          {myMember && (
            <label className="block">
              <span className="text-xs font-medium text-muted-foreground">Seu personagem</span>
              <select
                value={myMember.character_id ?? ""}
                onChange={async (e) => {
                  await pickFn({ data: { combatId: id, characterId: e.target.value || null } });
                  queryClient.invalidateQueries({ queryKey: ["combat-members", id] });
                }}
                className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-foreground [&>option]:bg-card"
              >
                <option value="">Escolha uma ficha</option>
                {mySheets.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>
      {isOwner ? (
        <button
          onClick={begin}
          disabled={starting}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-[0_10px_28px_-10px_var(--crimson-glow)] transition-all hover:brightness-110 disabled:opacity-50"
        >
          {starting ? <Loader2 className="size-4 animate-spin" /> : <Swords className="size-4" />} Iniciar combate e rolar iniciativa
        </button>
      ) : (
        <p className="mt-6 text-sm text-muted-foreground">Aguardando o mestre da sala iniciar...</p>
      )}
      {roomError && <p className="mt-2 text-sm text-destructive">{roomError}</p>}
    </div>
  );

  const narration = (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Faixa de turno */}
      <div className="border-b border-border bg-background/60 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex w-full max-w-3xl items-center gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-logo text-lg font-black text-foreground">{combat.title}</h1>
            <p className="truncate text-xs text-muted-foreground">
              {state.status === "setup" ? "Preparando a cena" : state.status === "ended" ? "Combate encerrado" : `Rodada ${state.round}`}
              {state.threat ? ` · ${state.threat.name}` : ""}
            </p>
          </div>
          {cur && (
            <div className={`flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium ${isMyTurn ? "animate-pulse border-primary/60 bg-primary/15 text-foreground" : "border-white/10 text-muted-foreground"}`}>
              <span className={`size-2 rounded-full ${cur.side === "enemy" ? "bg-primary" : cur.side === "ally" ? "bg-emerald-400" : "bg-foreground"}`} />
              {isMyTurn ? "Sua vez!" : `Vez de ${cur.name}`}
            </div>
          )}
        </div>
      </div>

      <div ref={scrollBox} className="scrollbar-thin-dark flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6">
          {inLobby && lobby}
          {state.status === "ended" && state.summary && (
            <div className="rounded-2xl border border-primary/30 bg-primary/[0.05] p-4">
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-primary/90">Resumo da sessão</div>
              {state.scene && <p className="mb-2 font-semibold text-foreground">{state.scene}</p>}
              <div className="prose prose-sm prose-invert max-w-none">
                <ReactMarkdown>{state.summary}</ReactMarkdown>
              </div>
            </div>
          )}
          {messages.map((m) => {
            if (m.role === "user") {
              const raw = m.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
              const who = /^\[([^\]]{1,60})\]\s*/.exec(raw);
              return (
                <div key={m.id} className="flex animate-rise justify-end">
                  <div className="max-w-[85%]">
                    {who && <div className="mb-1 text-right text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{who[1]}</div>}
                    <div className="whitespace-pre-wrap rounded-2xl rounded-br-md border border-white/10 bg-secondary px-4 py-2.5 text-sm text-foreground">{who ? raw.slice(who[0].length) : raw}</div>
                  </div>
                </div>
              );
            }
            return (
              <div key={m.id} className="animate-rise rounded-2xl border border-border bg-card/50 p-4 pl-5 shadow-[inset_2px_0_0_0_var(--color-primary)]">
                <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-primary/90">
                  <Swords className="size-3" /> Mestre
                </div>
                <ToolGroup
                  parts={m.parts.filter(isToolPart) as unknown as Record<string, unknown>[]}
                  labels={TOOL_LABEL}
                  summary={rollSummary(m.parts as unknown as Record<string, unknown>[])}
                  renderDetail={(p, i) => <ToolPart key={i} part={p} />}
                />
                {m.parts.map((p, i) =>
                  p.type === "text" ? (
                    <div key={i} className="prose prose-sm prose-invert max-w-none leading-relaxed prose-strong:text-foreground prose-em:text-foreground/80">
                      <ReactMarkdown>{p.text}</ReactMarkdown>
                    </div>
                  ) : null,
                )}
              </div>
            );
          })}
          {status === "submitted" && (
            <div className="flex items-center gap-3 text-sm text-muted-foreground">
              <span className="typing-dots flex items-center gap-1">
                <span />
                <span />
                <span />
              </span>
              O mestre está narrando...
            </div>
          )}
          {stalled && !busy && (
            <div className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-4 py-2 text-sm text-amber-100">
              A resposta travou e foi interrompida. O que já foi aplicado está salvo no painel — envie a ação de novo para continuar.
            </div>
          )}
          {error && <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2 text-sm text-destructive">{error.message ? error.message.slice(0, 600) : "Falha na narração. Envie de novo."}</div>}
          <div ref={bottom} />
        </div>
      </div>

      <div className="bg-gradient-to-t from-background via-background/95 to-transparent px-4 pb-4 pt-2">
        <div className="mx-auto w-full max-w-3xl">
          <ChatComposer
            onSubmit={(text) => sendMessage({ text })}
            onStop={stop}
            busy={busy}
            prefill={prefill}
            placeholder={isMyTurn ? `O que ${cur?.name ?? "você"} faz?` : "Descreva a ação..."}
            disabled={state.status === "ended" || inLobby || !myTurn}
          />
          <p className="mt-1.5 flex items-center justify-center gap-1 text-center text-[11px] text-muted-foreground">
            {!myTurn && !busy ? (
              <>
                <Lock className="size-3" /> {state.status === "active" ? `Aguarde: é a vez de ${cur?.name ?? "outro combatente"}.` : "Aguarde o mestre da sala."}
              </>
            ) : (
              "Use as ações da sua ficha ou descreva livremente. A IA rola os dados e aplica o dano."
            )}
          </p>
        </div>
      </div>
    </div>
  );

  const tracker = <TurnTracker state={state} me={me} canEdit={isOwner} onSave={(n) => void saveState(n)} />;
  const sheetPanel = <MySheetPanel combatant={myCombatant} sheet={mySheet} sheetId={mySheetRow?.id} state={state} onAction={(text) => {
    setPrefill({ text });
    setMobileTab("mesa");
  }} />;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Abas no celular */}
      <div className="flex border-b border-border xl:hidden">
        {(["mesa", "turnos", "ficha"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setMobileTab(t)}
            className={`relative flex-1 py-2.5 text-xs font-semibold uppercase tracking-wider ${mobileTab === t ? "text-foreground" : "text-muted-foreground"}`}
          >
            {t === "mesa" ? "Narração" : t === "turnos" ? "Turnos" : "Minha ficha"}
            {mobileTab === t && <span className="absolute inset-x-6 bottom-0 h-0.5 rounded-full bg-primary" />}
          </button>
        ))}
      </div>
      <div className="flex min-h-0 flex-1">
        <aside className={`scrollbar-thin-dark w-full overflow-y-auto border-border bg-sidebar/60 p-4 xl:block xl:w-72 xl:border-r ${mobileTab === "turnos" ? "block" : "hidden"}`}>{tracker}</aside>
        <div className={`min-w-0 flex-1 flex-col xl:flex ${mobileTab === "mesa" ? "flex" : "hidden"}`}>{narration}</div>
        <aside className={`scrollbar-thin-dark w-full overflow-y-auto border-border bg-sidebar/60 p-4 xl:block xl:w-80 xl:border-l ${mobileTab === "ficha" ? "block" : "hidden"}`}>{sheetPanel}</aside>
      </div>
    </div>
  );
}
