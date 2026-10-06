import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Swords, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { combatantFromSheet, emptyState, normalizeState, type CombatState } from "@/lib/combat";
import { KIND_LABEL, normalizeSheet } from "@/lib/sheets";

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

const input = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none";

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

  const { data: combats = [] } = useQuery({
    queryKey: ["combats"],
    queryFn: async () => {
      const { data, error } = await supabase.from("combats").select("id, title, state, updated_at").order("updated_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const { data: sheets = [] } = useQuery({
    queryKey: ["characters"],
    queryFn: async () => {
      const { data, error } = await supabase.from("characters").select("id, name, system, kind, data, updated_at").order("updated_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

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

  return (
    <div className="scrollbar-thin-dark flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-4xl px-4 py-8">
        <h1 className="font-display text-3xl font-bold text-foreground text-glow-crimson">Combates</h1>
        <p className="mt-1 text-sm text-muted-foreground">A IA narra a ameaça e os NPCs; você envia as ações dos jogadores.</p>

        <div className="mt-6 space-y-4 rounded-xl border border-border bg-card p-5">
          <h2 className="font-display text-lg font-semibold text-foreground">Novo combate</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-muted-foreground">Título
              <input className={input} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: O Anfitrião na mansão" />
            </label>
            <label className="text-xs text-muted-foreground">Sistema
              <select className={input} value={system} onChange={(e) => setSystem(e.target.value)}>
                <option value="ordem">Ordem Paranormal</option>
                <option value="t20">Tormenta20</option>
              </select>
            </label>
          </div>

          <div>
            <div className="mb-1 text-xs text-muted-foreground">Jogadores (fichas)</div>
            {sheets.filter((s) => s.kind === "character").length === 0 && <p className="text-sm text-muted-foreground">Nenhuma ficha de personagem. Crie em Fichas.</p>}
            <div className="flex flex-wrap gap-2">
              {sheets.filter((s) => s.kind === "character").map((s) => {
                const on = players.includes(s.id);
                return (
                  <button key={s.id} onClick={() => setPlayers((p) => (on ? p.filter((x) => x !== s.id) : [...p, s.id]))}
                    className={`rounded-full border px-3 py-1 text-sm ${on ? "border-primary bg-primary text-primary-foreground" : "border-border text-foreground hover:border-primary"}`}>
                    {s.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs text-muted-foreground">Ameaça (nome)
              <input className={input} value={threatName} onChange={(e) => setThreatName(e.target.value)} placeholder="Ex.: Anfitrião" />
            </label>
            <label className="text-xs text-muted-foreground">Link da ameaça (opcional)
              <input className={input} value={threatUrl} onChange={(e) => setThreatUrl(e.target.value)} placeholder="https://..." />
            </label>
            <label className="text-xs text-muted-foreground">Ou ficha de criatura
              <select className={input} value={threatSheet} onChange={(e) => setThreatSheet(e.target.value)}>
                <option value="">—</option>
                {sheets.filter((s) => s.kind !== "character").map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({KIND_LABEL[s.kind as "npc"] ?? s.kind})</option>
                ))}
              </select>
            </label>
          </div>
          <p className="text-xs text-muted-foreground">Sem ficha, a IA procura a ameaça no link, depois nos seus livros da Biblioteca e por fim na internet.</p>
          <label className="block text-xs text-muted-foreground">Cena (opcional)
            <textarea className={input} rows={2} value={scene} onChange={(e) => setScene(e.target.value)} placeholder="Onde estão, o que aconteceu antes..." />
          </label>
          <button disabled={busy} onClick={create} className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
            <Swords className="size-4" /> {busy ? "Criando..." : "Iniciar combate"}
          </button>
        </div>

        <div className="mt-8 grid gap-3 sm:grid-cols-2">
          {combats.map((c) => {
            const st = normalizeState(c.state);
            return (
              <div key={c.id} className="flex items-center gap-2 rounded-xl border border-border bg-card pr-2 hover:border-primary">
                <Link to="/combates/$id" params={{ id: c.id }} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3">
                  <Swords className="size-5 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <div className="truncate font-display font-semibold text-foreground">{c.title}</div>
                    <div className="text-xs text-muted-foreground">
                      {st.status === "ended" ? "Encerrado" : st.status === "active" ? `Rodada ${st.round}` : "Preparando"} · {st.combatants.length} combatentes
                    </div>
                  </div>
                </Link>
                <button onClick={() => remove(c.id)} className="rounded-md p-2 text-muted-foreground hover:text-destructive" aria-label="Excluir combate">
                  <Trash2 className="size-4" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
