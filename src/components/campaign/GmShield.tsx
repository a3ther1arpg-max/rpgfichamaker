// Escudo do Mestre: fichas dos jogadores ao vivo, rastreador de combate (iniciativa, PV, condições),
// ameaças em cena, rolador de dados e anotações. Tudo salvo em campaign_shield (só o mestre vê).

import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronRight,
  Dices,
  Eye,
  Heart,
  Minus,
  NotebookPen,
  Plus,
  RotateCcw,
  ScrollText,
  Shield,
  Skull,
  SkipForward,
  Swords,
  Trash2,
  Users,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { normalizeSheet, type Sheet } from "@/lib/sheets";
import { rollExpression, rollOrdemTest, type RollResult } from "@/lib/dice";
import { computeEffective } from "@/lib/ordem/automation";
import { CharacterAvatar } from "@/components/sheet/CharacterAvatar";
import type { CampaignCharacter } from "./shared";

type Pool = { current: number; max: number };
type Entry = {
  id: string;
  name: string;
  kind: "player" | "threat";
  characterId?: string;
  init: number;
  pv: Pool;
  defense?: number;
  conditions?: string[];
  image?: string;
  notes?: string;
};
type Roll = RollResult & { at: number };
type ShieldData = { notes: string; round: number; turn: number; tracker: Entry[]; rolls: Roll[] };

const EMPTY: ShieldData = { notes: "", round: 1, turn: 0, tracker: [], rolls: [] };
const CONDITIONS = [
  "Abalado",
  "Agarrado",
  "Atordoado",
  "Caído",
  "Cego",
  "Confuso",
  "Desprevenido",
  "Enjoado",
  "Fatigado",
  "Fraco",
  "Imóvel",
  "Lento",
  "Machucado",
  "Morrendo",
  "Paralisado",
  "Sangrando",
  "Surdo",
  "Vulnerável",
];

function norm(raw: unknown): ShieldData {
  const o = (raw && typeof raw === "object" ? raw : {}) as Partial<ShieldData>;
  return {
    notes: typeof o.notes === "string" ? o.notes : "",
    round: Number(o.round) || 1,
    turn: Number(o.turn) || 0,
    tracker: Array.isArray(o.tracker) ? o.tracker : [],
    rolls: Array.isArray(o.rolls) ? o.rolls.slice(0, 30) : [],
  };
}

export function GmShield({
  campaignId,
  characters: fromServer,
}: {
  campaignId: string;
  characters: CampaignCharacter[];
}) {
  // Mudanças do mestre aparecem na hora; o banco é gravado logo depois (cliques rápidos somam certo)
  const [local, setLocal] = useState<Record<string, Partial<Sheet>>>({});
  const pending = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const characters = useMemo(
    () =>
      fromServer.map((c) => (local[c.id] ? { ...c, sheet: { ...c.sheet, ...local[c.id] } } : c)),
    [fromServer, local],
  );
  useEffect(() => {
    // a ficha nova chegou do banco: some o que já foi gravado
    setLocal((prev) => {
      const next: typeof prev = {};
      for (const [id, v] of Object.entries(prev)) if (pending.current[id]) next[id] = v;
      return Object.keys(next).length === Object.keys(prev).length ? prev : next;
    });
  }, [fromServer]);
  const [data, setData] = useState<ShieldData>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [expr, setExpr] = useState("");
  const [testAttr, setTestAttr] = useState(2);
  const [testBonus, setTestBonus] = useState(0);
  const [threatPick, setThreatPick] = useState(false);
  const [manual, setManual] = useState({ name: "", pv: 20, defense: 12, init: 0 });
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    void supabase
      .from("campaign_shield")
      .select("data")
      .eq("campaign_id", campaignId)
      .maybeSingle()
      .then(({ data: row }) => {
        setData(norm(row?.data));
        setLoaded(true);
      });
  }, [campaignId]);

  function update(next: ShieldData | ((d: ShieldData) => ShieldData)) {
    setData((prev) => {
      const v = typeof next === "function" ? next(prev) : next;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(async () => {
        setSaving(true);
        await supabase.from("campaign_shield").upsert({
          campaign_id: campaignId,
          data: v as never,
          updated_at: new Date().toISOString(),
        });
        setSaving(false);
      }, 600);
      return v;
    });
  }

  const byId = useMemo(() => new Map(characters.map((c) => [c.id, c])), [characters]);

  /** Altera PV/SAN/PE da ficha do jogador direto no banco (o jogador vê na hora). */
  const localRef = useRef<Record<string, Partial<Sheet>>>({});
  function patchCharacter(c: CampaignCharacter, patch: Partial<Sheet>) {
    localRef.current = { ...localRef.current, [c.id]: { ...localRef.current[c.id], ...patch } };
    setLocal((prev) => ({ ...prev, [c.id]: { ...prev[c.id], ...patch } }));
    const id = c.id;
    if (pending.current[id]) clearTimeout(pending.current[id]);
    pending.current[id] = setTimeout(() => void flush(id), 400);
  }
  /** Grava só os campos mudados por cima da ficha mais recente (não apaga o que o jogador mexeu). */
  async function flush(id: string) {
    const changes = localRef.current[id];
    if (!changes) return;
    const { data: row } = await supabase
      .from("characters")
      .select("data")
      .eq("id", id)
      .maybeSingle();
    const base = (row?.data ?? fromServer.find((c) => c.id === id)?.sheet ?? {}) as Sheet;
    await supabase
      .from("characters")
      .update({ data: { ...base, ...changes } as never, updated_at: new Date().toISOString() })
      .eq("id", id);
    delete pending.current[id];
    const { [id]: _done, ...rest } = localRef.current;
    void _done;
    localRef.current = rest;
  }

  function log(r: RollResult) {
    update((d) => ({ ...d, rolls: [{ ...r, at: Date.now() }, ...d.rolls].slice(0, 30) }));
  }

  // ---- rastreador ----
  const tracker = [...data.tracker].sort((a, b) => b.init - a.init);
  const current = tracker[data.turn % Math.max(1, tracker.length)];

  function addPlayers() {
    update((d) => {
      const have = new Set(d.tracker.map((e) => e.characterId));
      const add: Entry[] = characters
        .filter((c) => !have.has(c.id))
        .map((c) => {
          const eff = computeEffective(c.sheet);
          const ini = c.sheet.skills.find((s) => s.name.toLowerCase() === "iniciativa")?.bonus ?? 0;
          const r = rollOrdemTest(
            `Iniciativa — ${c.name}`,
            eff.attributes["AGI"] ?? 0,
            ini + eff.skillBonus("Iniciativa"),
          );
          return {
            id: crypto.randomUUID(),
            name: c.name,
            kind: "player",
            characterId: c.id,
            init: r.total ?? 0,
            pv: c.sheet.pv,
            defense: c.sheet.defense + eff.get("defense"),
            ...(c.sheet.image ? { image: c.sheet.image } : {}),
          };
        });
      return { ...d, tracker: [...d.tracker, ...add] };
    });
  }
  function addThreat(sheet: Sheet, name: string) {
    const ini = sheet.skills.find((s) => s.name.toLowerCase() === "iniciativa")?.bonus ?? 0;
    const r =
      sheet.system === "ordem"
        ? rollOrdemTest("Iniciativa", sheet.attributes["AGI"] ?? 1, ini)
        : rollExpression(`1d20+${ini}`, "Iniciativa");
    const count = data.tracker.filter((e) => e.name.startsWith(name)).length;
    update((d) => ({
      ...d,
      tracker: [
        ...d.tracker,
        {
          id: crypto.randomUUID(),
          name: count ? `${name} ${count + 1}` : name,
          kind: "threat",
          init: r.total ?? 0,
          pv: { current: sheet.pv.max || sheet.pv.current, max: sheet.pv.max || sheet.pv.current },
          defense: sheet.defense,
          ...(sheet.image ? { image: sheet.image } : {}),
        },
      ],
    }));
  }
  function patchEntry(id: string, patch: Partial<Entry>) {
    update((d) => ({
      ...d,
      tracker: d.tracker.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    }));
  }
  function changePv(e: Entry, delta: number) {
    const c = e.characterId ? byId.get(e.characterId) : undefined;
    if (c) {
      const pv = {
        ...c.sheet.pv,
        current: Math.max(
          0,
          Math.min(
            c.sheet.pv.max + computeEffective(c.sheet).get("pvMax"),
            c.sheet.pv.current + delta,
          ),
        ),
      };
      void patchCharacter(c, { pv });
    } else
      patchEntry(e.id, {
        pv: { ...e.pv, current: Math.max(0, Math.min(e.pv.max, e.pv.current + delta)) },
      });
  }
  function nextTurn() {
    update((d) => {
      const n = d.tracker.length || 1;
      const t = d.turn + 1;
      return { ...d, turn: t % n, round: t >= n ? d.round + 1 : d.round };
    });
  }

  const { data: threats = [] } = useQuery({
    queryKey: ["threat-list-min"],
    queryFn: async () => {
      const { data } = await supabase
        .from("characters")
        .select("id, name, data")
        .eq("kind", "creature")
        .order("updated_at", { ascending: false })
        .limit(200);
      return (data ?? []).map((t) => ({ id: t.id, name: t.name, sheet: normalizeSheet(t.data) }));
    },
    enabled: threatPick,
  });

  if (!loaded)
    return <div className="h-64 animate-pulse rounded-2xl border border-border bg-card/40" />;

  const panel = "rounded-2xl border border-border bg-card/50 p-4";
  const h =
    "mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-foreground";

  return (
    <div className="grid gap-5 xl:grid-cols-[1.35fr_1fr]">
      <div className="space-y-5">
        {/* Rastreador de combate */}
        <section className={`${panel} animate-rise`}>
          <div className={h}>
            <Swords className="size-4 text-primary" /> Combate
            <span className="ml-2 rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[10px] normal-case tracking-normal text-foreground">
              Rodada {data.round}
            </span>
            <span className="flex-1" />
            {saving && (
              <span className="text-[10px] font-normal normal-case tracking-normal text-muted-foreground">
                salvando...
              </span>
            )}
          </div>
          <div className="mb-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={addPlayers}
              className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-semibold text-foreground hover:border-primary/50"
            >
              <Users className="size-3.5 text-primary" /> Adicionar jogadores
            </button>
            <button
              type="button"
              onClick={() => setThreatPick(!threatPick)}
              className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-semibold text-foreground hover:border-primary/50"
            >
              <Skull className="size-3.5 text-primary" /> Adicionar ameaça
            </button>
            <button
              type="button"
              onClick={nextTurn}
              disabled={!tracker.length}
              className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:brightness-110 disabled:opacity-50"
            >
              <SkipForward className="size-3.5" /> Próximo turno
            </button>
            <button
              type="button"
              onClick={() =>
                confirm("Limpar o combate?") &&
                update((d) => ({ ...d, tracker: [], turn: 0, round: 1 }))
              }
              className="ml-auto flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive"
            >
              <RotateCcw className="size-3.5" /> Limpar
            </button>
          </div>

          {threatPick && (
            <div className="mb-3 animate-rise rounded-xl border border-white/10 bg-black/30 p-3">
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Das suas ameaças
              </div>
              <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
                {threats.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => addThreat(t.sheet, t.name)}
                    className="flex items-center gap-1 rounded-full border border-white/10 bg-card/70 px-2.5 py-1 text-xs text-foreground hover:border-primary/50"
                  >
                    <Plus className="size-3" /> {t.name}{" "}
                    <span className="text-muted-foreground">PV {t.sheet.pv.max}</span>
                  </button>
                ))}
                {threats.length === 0 && (
                  <span className="text-xs text-muted-foreground">
                    Nenhuma ameaça salva. Crie na aba Ameaças ou adicione à mão abaixo.
                  </span>
                )}
              </div>
              <form
                className="mt-3 grid grid-cols-[1fr_4rem_4rem_4rem_auto] items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!manual.name.trim()) return;
                  update((d) => ({
                    ...d,
                    tracker: [
                      ...d.tracker,
                      {
                        id: crypto.randomUUID(),
                        name: manual.name.trim(),
                        kind: "threat",
                        init: manual.init,
                        pv: { current: manual.pv, max: manual.pv },
                        defense: manual.defense,
                      },
                    ],
                  }));
                  setManual({ ...manual, name: "" });
                }}
              >
                {(
                  [
                    ["name", "Nome", "text"],
                    ["pv", "PV", "number"],
                    ["defense", "Defesa", "number"],
                    ["init", "Inic.", "number"],
                  ] as const
                ).map(([k, l, t]) => (
                  <label
                    key={k}
                    className="text-[10px] uppercase tracking-wider text-muted-foreground"
                  >
                    {l}
                    <input
                      type={t}
                      className="mt-0.5 w-full rounded-md border border-white/10 bg-black/40 px-2 py-1.5 text-sm text-foreground focus:border-primary/50 focus:outline-none"
                      value={manual[k]}
                      onChange={(e) =>
                        setManual({
                          ...manual,
                          [k]: t === "number" ? Number(e.target.value) : e.target.value,
                        })
                      }
                    />
                  </label>
                ))}
                <button
                  type="submit"
                  className="rounded-md border border-primary/40 bg-primary/10 px-3 py-1.5 text-sm text-foreground hover:bg-primary/20"
                  aria-label="Adicionar"
                >
                  <Plus className="size-4" />
                </button>
              </form>
            </div>
          )}

          <div className="space-y-2">
            {tracker.length === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Adicione jogadores e ameaças para começar. A iniciativa é rolada sozinha.
              </p>
            )}
            {tracker.map((e) => {
              const c = e.characterId ? byId.get(e.characterId) : undefined;
              const pv = c
                ? { ...c.sheet.pv, max: c.sheet.pv.max + computeEffective(c.sheet).get("pvMax") }
                : e.pv;
              const pct = pv.max > 0 ? Math.max(0, Math.min(100, (pv.current / pv.max) * 100)) : 0;
              const isCur = current?.id === e.id;
              const down = pv.current <= 0;
              return (
                <div
                  key={e.id}
                  className={`rounded-xl border transition-all duration-300 ${isCur ? "border-primary/70 bg-primary/[0.08] shadow-[0_0_22px_-6px_oklch(0.56_0.2_22/0.6)]" : "border-border bg-black/20"} ${down ? "opacity-60" : ""}`}
                >
                  <div className="flex items-center gap-3 px-3 py-2">
                    <input
                      type="number"
                      aria-label="Iniciativa"
                      title="Iniciativa"
                      className="w-11 rounded-md border border-white/10 bg-black/40 py-1 text-center font-display text-sm font-bold text-foreground focus:border-primary/50 focus:outline-none"
                      value={e.init}
                      onChange={(ev) => patchEntry(e.id, { init: Number(ev.target.value) })}
                    />
                    <CharacterAvatar
                      name={e.name}
                      image={c?.sheet.image ?? e.image}
                      className="size-9"
                    />
                    <button
                      type="button"
                      onClick={() => setOpen(open === e.id ? null : e.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-1.5 truncate text-sm font-semibold text-foreground">
                        {e.kind === "threat" ? (
                          <Skull className="size-3.5 shrink-0 text-primary" />
                        ) : (
                          <Users className="size-3.5 shrink-0 text-muted-foreground" />
                        )}
                        {e.name}
                        {down && <span className="text-[10px] font-bold text-primary">CAÍDO</span>}
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/5">
                        <div
                          className="h-full rounded-full transition-[width] duration-500"
                          style={{
                            width: `${pct}%`,
                            background:
                              e.kind === "threat" ? "oklch(0.5 0.02 0)" : "oklch(0.56 0.2 22)",
                          }}
                        />
                      </div>
                    </button>
                    <span className="w-16 text-right text-xs font-semibold text-foreground">
                      {pv.current}/{pv.max}
                    </span>
                    <span
                      className="flex items-center gap-0.5 text-xs text-muted-foreground"
                      title="Defesa"
                    >
                      <Shield className="size-3.5" /> {e.defense ?? "—"}
                    </span>
                    <DamageBox onApply={(n) => changePv(e, n)} />
                    {open === e.id ? (
                      <ChevronDown className="size-4 text-muted-foreground" />
                    ) : (
                      <ChevronRight className="size-4 text-muted-foreground" />
                    )}
                  </div>
                  {(e.conditions?.length ?? 0) > 0 && (
                    <div className="flex flex-wrap gap-1 px-3 pb-2">
                      {e.conditions!.map((cnd) => (
                        <span
                          key={cnd}
                          className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] text-amber-100"
                        >
                          {cnd}
                        </span>
                      ))}
                    </div>
                  )}
                  {open === e.id && (
                    <div className="animate-rise space-y-3 border-t border-white/10 px-3 py-3">
                      <div className="flex flex-wrap gap-1">
                        {CONDITIONS.map((cnd) => {
                          const on = e.conditions?.includes(cnd);
                          return (
                            <button
                              key={cnd}
                              type="button"
                              onClick={() =>
                                patchEntry(e.id, {
                                  conditions: on
                                    ? e.conditions!.filter((x) => x !== cnd)
                                    : [...(e.conditions ?? []), cnd],
                                })
                              }
                              className={`rounded-full border px-2 py-0.5 text-[10px] transition-colors ${on ? "border-amber-400/50 bg-amber-400/15 text-amber-100" : "border-white/10 text-muted-foreground hover:text-foreground"}`}
                            >
                              {cnd}
                            </button>
                          );
                        })}
                      </div>
                      {c && (
                        <div className="grid grid-cols-2 gap-2">
                          {c.sheet.san && (
                            <PoolEdit
                              label="Sanidade"
                              pool={c.sheet.san}
                              onChange={(san) => void patchCharacter(c, { san })}
                            />
                          )}
                          {c.sheet.pe && (
                            <PoolEdit
                              label="Esforço"
                              pool={c.sheet.pe}
                              onChange={(pe) => void patchCharacter(c, { pe })}
                            />
                          )}
                        </div>
                      )}
                      <textarea
                        className="w-full rounded-md border border-white/10 bg-black/40 px-2 py-1.5 text-xs text-foreground focus:border-primary/50 focus:outline-none"
                        rows={2}
                        placeholder="Anotações (efeitos, resistências...)"
                        value={e.notes ?? ""}
                        onChange={(ev) => patchEntry(e.id, { notes: ev.target.value })}
                      />
                      <div className="flex items-center gap-3 text-xs">
                        {c && (
                          <Link
                            to="/fichas/$id"
                            params={{ id: c.id }}
                            className="flex items-center gap-1 font-semibold text-primary hover:underline"
                          >
                            <ScrollText className="size-3.5" /> Ficha completa
                          </Link>
                        )}
                        <span className="flex-1" />
                        <button
                          type="button"
                          onClick={() =>
                            update((d) => ({
                              ...d,
                              tracker: d.tracker.filter((x) => x.id !== e.id),
                            }))
                          }
                          className="flex items-center gap-1 text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="size-3.5" /> Tirar do combate
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Fichas dos jogadores */}
        <section className={panel}>
          <div className={h}>
            <Eye className="size-4 text-primary" /> Fichas dos jogadores
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {characters.map((c) => {
              const eff = computeEffective(c.sheet);
              const s = c.sheet;
              return (
                <div key={c.id} className="rounded-xl border border-border bg-black/20 p-3">
                  <div className="flex items-center gap-3">
                    <CharacterAvatar name={c.name} image={s.image} className="size-11" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-foreground">{c.name}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {s.className}{" "}
                        {s.system === "ordem" ? `· NEX ${s.level}%` : `· Nv ${s.level}`} · Def{" "}
                        {s.defense + eff.get("defense")}
                      </div>
                    </div>
                    <Link
                      to="/fichas/$id"
                      params={{ id: c.id }}
                      className="flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-[11px] font-semibold text-muted-foreground hover:border-primary/50 hover:text-primary"
                      aria-label="Abrir ficha"
                      title="Abrir a ficha completa (o mestre pode editar)"
                    >
                      <ScrollText className="size-3.5" /> Ficha
                    </Link>
                  </div>
                  <div className="mt-2 grid grid-cols-5 gap-1 text-center">
                    {Object.entries(eff.attributes).map(([k, v]) => (
                      <button
                        key={k}
                        type="button"
                        title={`Rolar ${k}`}
                        onClick={() => log(rollOrdemTest(`${c.name} — ${k}`, v, 0))}
                        className="rounded-md border border-white/10 bg-black/30 py-1 text-xs hover:border-primary/50"
                      >
                        <div className="font-display font-bold text-foreground">{v}</div>
                        <div className="text-[9px] text-muted-foreground">{k}</div>
                      </button>
                    ))}
                  </div>
                  <div className="mt-2 space-y-1.5">
                    <PoolEdit
                      label="PV"
                      pool={{ ...s.pv, max: s.pv.max + eff.get("pvMax") }}
                      compact
                      onChange={(pv) =>
                        void patchCharacter(c, { pv: { ...pv, max: pv.max - eff.get("pvMax") } })
                      }
                    />
                    {s.san && (
                      <PoolEdit
                        label="SAN"
                        pool={s.san}
                        compact
                        onChange={(san) => void patchCharacter(c, { san })}
                      />
                    )}
                    {s.pe && (
                      <PoolEdit
                        label="PE"
                        pool={s.pe}
                        compact
                        onChange={(pe) => void patchCharacter(c, { pe })}
                      />
                    )}
                  </div>
                </div>
              );
            })}
            {characters.length === 0 && (
              <p className="col-span-full py-6 text-center text-sm text-muted-foreground">
                Os jogadores ainda não vincularam fichas.
              </p>
            )}
          </div>
        </section>
      </div>

      <div className="space-y-5">
        {/* Dados */}
        <section className={`${panel} animate-rise`}>
          <div className={h}>
            <Dices className="size-4 text-primary" /> Dados
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (expr.trim()) log(rollExpression(expr.trim(), expr.trim()));
            }}
          >
            <input
              className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-foreground focus:border-primary/50 focus:outline-none"
              placeholder="2d12+4, 1d20..."
              value={expr}
              onChange={(e) => setExpr(e.target.value)}
            />
            <button
              type="submit"
              className="rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground hover:brightness-110"
            >
              Rolar
            </button>
          </form>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {["1d4", "1d6", "1d8", "1d10", "1d12", "1d20", "1d100"].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => log(rollExpression(d, d))}
                className="rounded-md border border-white/10 px-2 py-1 text-xs text-muted-foreground hover:border-primary/50 hover:text-foreground"
              >
                {d}
              </button>
            ))}
          </div>
          <div className="mt-3 flex items-end gap-2 rounded-xl border border-white/10 bg-black/20 p-2">
            <label className="text-[10px] uppercase tracking-wider text-muted-foreground">
              Atributo
              <input
                type="number"
                className="mt-0.5 w-14 rounded-md border border-white/10 bg-black/40 px-2 py-1 text-sm text-foreground"
                value={testAttr}
                onChange={(e) => setTestAttr(Number(e.target.value))}
              />
            </label>
            <label className="text-[10px] uppercase tracking-wider text-muted-foreground">
              Bônus
              <input
                type="number"
                className="mt-0.5 w-14 rounded-md border border-white/10 bg-black/40 px-2 py-1 text-sm text-foreground"
                value={testBonus}
                onChange={(e) => setTestBonus(Number(e.target.value))}
              />
            </label>
            <button
              type="button"
              onClick={() => log(rollOrdemTest("Teste (Ordem)", testAttr, testBonus))}
              className="flex-1 rounded-md border border-primary/40 bg-primary/10 py-1.5 text-xs font-semibold text-foreground hover:bg-primary/20"
            >
              Teste de Ordem
            </button>
          </div>
          <div className="mt-3 max-h-64 space-y-1.5 overflow-y-auto">
            {data.rolls.map((r, i) => (
              <div
                key={r.at + "-" + i}
                className={`flex items-center gap-3 rounded-lg border px-3 py-1.5 ${i === 0 ? "animate-rise border-primary/40 bg-primary/[0.07]" : "border-white/5 bg-black/20"}`}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs text-foreground">{r.label}</div>
                  <div className="truncate text-[10px] text-muted-foreground">{r.detail}</div>
                </div>
                {r.total !== null && (
                  <div className="font-display text-lg font-bold text-foreground">{r.total}</div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Anotações */}
        <section className={panel}>
          <div className={h}>
            <NotebookPen className="size-4 text-primary" /> Anotações do mestre
          </div>
          <textarea
            className="min-h-48 w-full resize-y rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm leading-relaxed text-foreground focus:border-primary/50 focus:outline-none"
            placeholder="Segredos, ganchos, NPCs, o que aconteceu na última sessão... Só você vê."
            value={data.notes}
            onChange={(e) => update((d) => ({ ...d, notes: e.target.value }))}
          />
        </section>
      </div>
    </div>
  );
}

function DamageBox({ onApply }: { onApply: (delta: number) => void }) {
  const [v, setV] = useState("");
  const n = Number(v) || 0;
  return (
    <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        title="Causar dano"
        onClick={() => n && (onApply(-n), setV(""))}
        className="rounded-md p-1 text-primary hover:bg-primary/15"
      >
        <Minus className="size-3.5" />
      </button>
      <input
        aria-label="Valor"
        className="w-10 rounded-md border border-white/10 bg-black/40 py-0.5 text-center text-xs text-foreground focus:border-primary/50 focus:outline-none"
        value={v}
        inputMode="numeric"
        onChange={(e) => setV(e.target.value.replace(/[^\d]/g, ""))}
        onKeyDown={(e) => {
          if (e.key === "Enter" && n) {
            onApply(-n);
            setV("");
          }
        }}
      />
      <button
        type="button"
        title="Curar"
        onClick={() => n && (onApply(n), setV(""))}
        className="rounded-md p-1 text-emerald-300 hover:bg-emerald-500/15"
      >
        <Heart className="size-3.5" />
      </button>
    </div>
  );
}

/** Lê "15" (valor), "+3" / "-5" (soma) ou "12/20" (atual/máximo). */
export function parsePoolInput(text: string, pool: Pool): Pool | null {
  const v = text.replace(/\s+/g, "");
  const both = /^(\d+)\/(\d+)$/.exec(v);
  if (both) {
    const max = Number(both[2]);
    return { ...pool, max, current: Math.min(max, Number(both[1])) };
  }
  const rel = /^([+-])(\d+)$/.exec(v);
  if (rel) {
    const n = Number(rel[2]) * (rel[1] === "-" ? -1 : 1);
    return { ...pool, current: Math.max(0, Math.min(pool.max, pool.current + n)) };
  }
  if (/^\d+$/.test(v)) return { ...pool, current: Math.max(0, Math.min(pool.max, Number(v))) };
  return null;
}

function PoolEdit({
  label,
  pool,
  onChange,
  compact,
}: {
  label: string;
  pool: Pool;
  onChange: (p: Pool) => void;
  compact?: boolean;
}) {
  const [typing, setTyping] = useState<string | null>(null);
  const hold = useRef<{ t?: ReturnType<typeof setTimeout>; i?: ReturnType<typeof setInterval> }>(
    {},
  );
  const poolRef = useRef(pool);
  poolRef.current = pool;
  const pct = pool.max > 0 ? Math.max(0, Math.min(100, (pool.current / pool.max) * 100)) : 0;
  const step = (d: number) => {
    const p = poolRef.current;
    const next = { ...p, current: Math.max(0, Math.min(p.max, p.current + d)) };
    poolRef.current = next;
    onChange(next);
  };
  const stop = () => {
    clearTimeout(hold.current.t);
    clearInterval(hold.current.i);
  };
  // clique = 1; segurar repete rápido; Shift = 5
  const press = (sign: number) => (e: React.PointerEvent) => {
    const d = sign * (e.shiftKey ? 5 : 1);
    step(d);
    stop();
    hold.current.t = setTimeout(() => {
      hold.current.i = setInterval(() => step(d), 70);
    }, 350);
  };
  const commit = () => {
    if (typing !== null) {
      const next = parsePoolInput(typing, pool);
      if (next) onChange(next);
    }
    setTyping(null);
  };
  const btn =
    "rounded p-1 text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground active:scale-90";
  return (
    <div className={`flex items-center gap-1.5 ${compact ? "text-[10px]" : "text-xs"}`}>
      <span className="w-10 font-semibold text-muted-foreground">{label}</span>
      <button
        type="button"
        onPointerDown={press(-1)}
        onPointerUp={stop}
        onPointerLeave={stop}
        className={btn}
        aria-label={`${label} −1`}
        title="Clique: −1 · Shift: −5 · segure para repetir"
      >
        <Minus className="size-3.5" />
      </button>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/5">
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-200"
          style={{ width: `${pct}%` }}
        />
      </div>
      <button
        type="button"
        onPointerDown={press(1)}
        onPointerUp={stop}
        onPointerLeave={stop}
        className={btn}
        aria-label={`${label} +1`}
        title="Clique: +1 · Shift: +5 · segure para repetir"
      >
        <Plus className="size-3.5" />
      </button>
      {typing !== null ? (
        <input
          autoFocus
          className="w-14 rounded border border-primary/50 bg-black/50 px-1 py-0.5 text-right font-semibold text-foreground focus:outline-none"
          value={typing}
          onChange={(e) => setTyping(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") setTyping(null);
          }}
          placeholder="15, -5, +3"
        />
      ) : (
        <button
          type="button"
          onClick={() => setTyping("")}
          title="Clique para escrever: 15 (valor), -5 ou +3 (soma), 12/20 (atual/máximo)"
          className="w-14 rounded px-1 py-0.5 text-right font-semibold text-foreground hover:bg-white/10"
        >
          {pool.current}/{pool.max}
        </button>
      )}
    </div>
  );
}
