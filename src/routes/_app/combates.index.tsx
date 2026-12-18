import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Swords, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { combatantFromSheet, emptyState, normalizeState, type CombatState } from "@/lib/combat";
import { KIND_LABEL, normalizeSheet } from "@/lib/sheets";
import { CharacterAvatar } from "@/components/sheet/CharacterAvatar";

export const Route = createFileRoute("/_app/combates/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Combates — FichaMaker" },
      { name: "description", content: "Combates narrados pela IA com iniciativa, turnos e vida em tempo real." },
      { property: "og:title", content: "Combates — FichaMaker" },
      { property: "og:description", content: "Combates narrados pela IA com iniciativa, turnos e vida em tempo real." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CombatesPage,
});

const input =
  "mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/60 focus:border-primary/50 focus:outline-none [&>option]:bg-card";

function CombatesPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [system, setSystem] = useState("ordem");
  const [players, setPlayers] = useState<string[]>([]);
  const [threatName, setThreatName] = useState("");
  const [threatUrl, setThreatUrl] = useState("");
  const [threatSheet, setThreatSheet] = useState("");
  const [scene, setScene] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: combatsData } = useQuery({
    queryKey: ["combats"],
    queryFn: async () => {
      const { data, error } = await supabase.from("combats").select("id, title, state, updated_at").order("updated_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const combats = Array.isArray(combatsData) ? combatsData : [];
  // Chave própria: a página de Fichas guarda outro formato em ["characters"]
  // (dividir a chave quebrava esta página com "filter is not a function").
  const { data: sheetsData } = useQuery({
    queryKey: ["characters", "combat-picker"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      const { data, error } = await supabase
        .from("characters")
        .select("id, name, system, kind, data, updated_at")
        .eq("user_id", u.user?.id ?? "")
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const sheets = Array.isArray(sheetsData) ? sheetsData : [];

  async function create() {
    if (!threatName.trim() && !threatSheet && !threatUrl.trim()) return alert("Escolha uma ameaça (nome, link ou ficha).");
    setBusy(true);
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    const state: CombatState = emptyState();
    for (const id of players) {
      const row = sheets.find((s) => s.id === id);
      if (row) state.combatants.push(combatantFromSheet(normalizeSheet(row.data), id, "player"));
    }
    const ts = sheets.find((s) => s.id === threatSheet);
    state.threat = {
      name: threatName.trim() || ts?.name || "Ameaça",
      url: threatUrl.trim() || undefined,
      sheetId: threatSheet || undefined,
    };
    if (ts) state.combatants.push(combatantFromSheet(normalizeSheet(ts.data), ts.id, "enemy"));
    state.scene = scene.trim() || undefined;
    const { data, error } = await supabase
      .from("combats")
      .insert({ user_id: u.user.id, title: title.trim() || `Combate contra ${state.threat.name}`, system, state: state as never })
      .select("id")
      .single();
    setBusy(false);
    if (error) return alert(error.message);
    qc.invalidateQueries({ queryKey: ["combats"] });
    navigate({ to: "/combates/$id", params: { id: data.id } });
  }

  async function remove(id: string) {
    if (!confirm("Excluir este combate?")) return;
    await supabase.from("combats").delete().eq("id", id);
    qc.invalidateQueries({ queryKey: ["combats"] });
  }

  const sameSystem = (d: unknown) => normalizeSheet(d).system === system;
  const playerSheets = sheets.filter((x) => x.kind === "character" && sameSystem(x.data));
  const creatureSheets = sheets.filter((x) => x.kind !== "character" && sameSystem(x.data));
  const step = "flex size-6 shrink-0 items-center justify-center rounded-full border border-primary/40 bg-primary/10 text-[11px] font-bold text-foreground";

  return (
    <div className="scrollbar-thin-dark flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-6xl px-5 py-8">
        <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-primary/80">Sessões narradas</p>
        <h1 className="mt-1 font-logo text-3xl font-black tracking-tight text-foreground md:text-4xl">Combates</h1>
        <p className="mt-2 max-w-xl text-sm text-muted-foreground">A IA é o mestre: narra a cena, controla a ameaça e os NPCs, rola os dados e conta o dano. Cada jogador controla o próprio personagem.</p>

        <div className="mt-8 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          {/* Novo combate */}
          <div className="space-y-6 rounded-2xl border border-border bg-card/60 p-6">
            <h2 className="font-logo text-xl font-black text-foreground">Novo combate</h2>

            <section className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <span className={step}>1</span> A mesa
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs text-muted-foreground">
                  Título
                  <input className={input} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: O Anfitrião na mansão" />
                </label>
                <label className="text-xs text-muted-foreground">
                  Sistema
                  <select
                    className={input}
                    value={system}
                    onChange={(e) => {
                      setSystem(e.target.value);
                      setPlayers([]);
                      setThreatSheet("");
                    }}
                  >
                    <option value="ordem">Ordem Paranormal</option>
                    <option value="t20">Tormenta20</option>
                  </select>
                </label>
              </div>
              <label className="block text-xs text-muted-foreground">
                Cena (opcional)
                <textarea className={input} rows={2} value={scene} onChange={(e) => setScene(e.target.value)} placeholder="Onde estão, o que aconteceu antes..." />
              </label>
            </section>

            <section className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <span className={step}>2</span> Seus personagens
              </div>
              {playerSheets.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma ficha de personagem deste sistema. Crie ou importe em Fichas.</p>}
              <div className="flex flex-wrap gap-2">
                {playerSheets.map((x) => {
                  const on = players.includes(x.id);
                  const sh = normalizeSheet(x.data);
                  return (
                    <button
                      key={x.id}
                      onClick={() => setPlayers((p) => (on ? p.filter((y) => y !== x.id) : [...p, x.id]))}
                      className={`flex items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-sm transition-colors ${on ? "border-primary/60 bg-primary/15 text-foreground" : "border-white/10 text-muted-foreground hover:text-foreground"}`}
                    >
                      <CharacterAvatar name={sh.name} image={sh.image} className="size-7 rounded-full" />
                      {x.name}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-muted-foreground">Outros jogadores entram pelo link de convite e escolhem a própria ficha.</p>
            </section>

            <section className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <span className={step}>3</span> A ameaça
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs text-muted-foreground">
                  Nome
                  <input className={input} value={threatName} onChange={(e) => setThreatName(e.target.value)} placeholder="Ex.: Anfitrião" />
                </label>
                <label className="text-xs text-muted-foreground">
                  Link da ficha (opcional)
                  <input className={input} value={threatUrl} onChange={(e) => setThreatUrl(e.target.value)} placeholder="https://..." />
                </label>
              </div>
              <label className="block text-xs text-muted-foreground">
                Ou uma ficha de criatura/NPC sua
                <select className={input} value={threatSheet} onChange={(e) => setThreatSheet(e.target.value)}>
                  <option value="">—</option>
                  {creatureSheets.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name} ({KIND_LABEL[x.kind as "npc"] ?? x.kind})
                    </option>
                  ))}
                </select>
              </label>
              <p className="text-[11px] text-muted-foreground">Sem ficha, a IA procura a ameaça no link, depois nos livros da Biblioteca (seus e públicos) e por fim na internet.</p>
            </section>

            <button
              disabled={busy}
              onClick={create}
              className="flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-[0_10px_28px_-10px_var(--crimson-glow)] transition-all hover:brightness-110 disabled:opacity-50"
            >
              <Swords className="size-4" /> {busy ? "Criando..." : "Criar sala de combate"}
            </button>
          </div>

          {/* Meus combates */}
          <div>
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Seus combates</h2>
            {combats.length === 0 && <div className="rounded-2xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">Nenhum combate ainda.</div>}
            <div className="space-y-3">
              {combats.map((c, i) => {
                const st = normalizeState(c.state);
                const pill =
                  st.status === "ended"
                    ? "border-white/10 text-muted-foreground"
                    : st.status === "active"
                      ? "border-primary/40 bg-primary/10 text-foreground"
                      : "border-amber-400/30 bg-amber-400/10 text-amber-200";
                return (
                  <div key={c.id} style={{ animationDelay: `${Math.min(i, 10) * 35}ms` }} className="group flex animate-rise items-center gap-2 rounded-2xl border border-border bg-card/70 pr-2 hover-crimson">
                    <Link to="/combates/$id" params={{ id: c.id }} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3.5">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-black/30">
                        <Swords className="size-4 text-primary" />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-foreground">{c.title}</div>
                        <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${pill}`}>
                            {st.status === "ended" ? "Encerrado" : st.status === "active" ? `Rodada ${st.round}` : "Preparando"}
                          </span>
                          {st.combatants.length} combatentes
                        </div>
                      </div>
                    </Link>
                    <button onClick={() => remove(c.id)} className="rounded-md p-2 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100" aria-label="Excluir combate">
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
