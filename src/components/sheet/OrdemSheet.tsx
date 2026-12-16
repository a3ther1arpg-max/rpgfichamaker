// Ficha de Ordem Paranormal no estilo do C.R.I.S.: 3 colunas (resumo/vitais, perícias, abas).
// Editável no lugar; quem chama cuida de salvar (a página salva automaticamente).

import { useMemo, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Dices, Plus, Search, Shield, Sparkles, Swords } from "lucide-react";
import { OP_NEX_VALUES, derivedStats, type Attack, type Item, type Named, type Ritual, type Sheet, type Skill } from "@/lib/sheets";
import { rollExpression, rollOrdemTest, type RollResult } from "@/lib/dice";

type Props = { s: Sheet; set: (patch: Partial<Sheet>) => void };

export const field =
  "w-full min-w-0 border-b border-white/15 bg-transparent px-0.5 py-1 text-sm text-foreground transition-colors placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none";
export const label = "text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground";

// ---------------- Perícias ----------------

export const OP_SKILLS: { name: string; attr: string; trained?: boolean; load?: boolean }[] = [
  { name: "Acrobacia", attr: "AGI", load: true },
  { name: "Adestramento", attr: "PRE", trained: true },
  { name: "Artes", attr: "PRE", trained: true },
  { name: "Atletismo", attr: "FOR" },
  { name: "Atualidades", attr: "INT" },
  { name: "Ciências", attr: "INT", trained: true },
  { name: "Crime", attr: "AGI", trained: true, load: true },
  { name: "Diplomacia", attr: "PRE" },
  { name: "Enganação", attr: "PRE" },
  { name: "Fortitude", attr: "VIG" },
  { name: "Furtividade", attr: "AGI", load: true },
  { name: "Iniciativa", attr: "AGI" },
  { name: "Intimidação", attr: "PRE" },
  { name: "Intuição", attr: "PRE" },
  { name: "Investigação", attr: "INT" },
  { name: "Luta", attr: "FOR" },
  { name: "Medicina", attr: "INT" },
  { name: "Ocultismo", attr: "INT", trained: true },
  { name: "Percepção", attr: "PRE" },
  { name: "Pilotagem", attr: "AGI", trained: true },
  { name: "Pontaria", attr: "AGI" },
  { name: "Profissão", attr: "INT", trained: true },
  { name: "Reflexos", attr: "AGI" },
  { name: "Religião", attr: "PRE", trained: true },
  { name: "Sobrevivência", attr: "INT" },
  { name: "Tática", attr: "INT", trained: true },
  { name: "Tecnologia", attr: "INT", trained: true },
  { name: "Vontade", attr: "PRE" },
];

const GRADES = [
  { key: "Destreinado", value: 0 },
  { key: "Treinado", value: 5 },
  { key: "Veterano", value: 10 },
  { key: "Expert", value: 15 },
];

const fold = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

function gradeValue(grade?: string) {
  const g = fold(grade ?? "");
  return GRADES.find((x) => fold(x.key) === g)?.value ?? 0;
}

/** Linha da tabela de perícias: dados salvos (se houver) + padrão do sistema. */
function skillRows(skills: Skill[]) {
  const byName = new Map(skills.map((sk) => [fold(sk.name), sk]));
  const rows = OP_SKILLS.map((base) => {
    const saved = byName.get(fold(base.name));
    const training = gradeValue(saved?.grade);
    const total = saved?.bonus ?? training;
    return { ...base, attr: saved?.attribute?.toUpperCase() || base.attr, training, other: total - training, total, grade: saved?.grade ?? "Destreinado" };
  });
  // Perícias extras salvas que não estão na lista padrão (ex.: "Profissão (Advogado)")
  const known = new Set(OP_SKILLS.map((b) => fold(b.name)));
  for (const sk of skills) {
    if (known.has(fold(sk.name))) continue;
    const training = gradeValue(sk.grade);
    const total = sk.bonus ?? training;
    rows.push({ name: sk.name, attr: (sk.attribute ?? "INT").toUpperCase(), training, other: total - training, total, grade: sk.grade ?? "Destreinado" });
  }
  return rows;
}

// ---------------- Peças visuais ----------------

const ATTR_POS: Record<string, { x: number; y: number; label: string }> = {
  AGI: { x: 50, y: 13, label: "Agilidade" },
  INT: { x: 85, y: 39, label: "Intelecto" },
  VIG: { x: 72, y: 80, label: "Vigor" },
  PRE: { x: 28, y: 80, label: "Presença" },
  FOR: { x: 15, y: 39, label: "Força" },
};

function AttributeDiagram({ s, set, onRoll }: Props & { onRoll: (attr: string) => void }) {
  const keys = Object.keys(ATTR_POS);
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[300px] select-none">
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden>
        <defs>
          <radialGradient id="core" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="oklch(0.56 0.2 22 / 0.25)" />
            <stop offset="100%" stopColor="transparent" />
          </radialGradient>
        </defs>
        <circle cx="50" cy="50" r="30" fill="url(#core)" />
        <polygon
          points={keys.map((k) => `${ATTR_POS[k]!.x},${ATTR_POS[k]!.y}`).join(" ")}
          fill="none"
          stroke="oklch(1 0 0 / 0.12)"
          strokeWidth="0.6"
        />
        {keys.map((k) => (
          <line key={k} x1="50" y1="50" x2={ATTR_POS[k]!.x} y2={ATTR_POS[k]!.y} stroke="oklch(0.56 0.2 22 / 0.35)" strokeWidth="0.5" />
        ))}
        <circle cx="50" cy="50" r="15" fill="oklch(0.13 0 0)" stroke="oklch(0.56 0.2 22 / 0.7)" strokeWidth="0.8" />
        <circle cx="50" cy="50" r="17.5" fill="none" stroke="oklch(1 0 0 / 0.1)" strokeWidth="0.4" strokeDasharray="1 1.5" />
      </svg>
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center font-display text-[11px] font-bold tracking-[0.16em] text-foreground">
        ATRIBUTOS
      </div>
      {keys.map((k) => {
        const p = ATTR_POS[k]!;
        return (
          <div key={k} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${p.x}%`, top: `${p.y}%` }}>
            <div className="group flex size-[74px] flex-col items-center justify-center rounded-full border border-white/15 bg-[oklch(0.14_0_0)] shadow-[0_0_0_4px_oklch(0.115_0_0)] transition-colors hover:border-primary/70">
              <input
                type="number"
                aria-label={p.label}
                className="w-12 bg-transparent text-center font-display text-2xl font-bold leading-none text-foreground focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                value={s.attributes[k] ?? 0}
                onChange={(e) => set({ attributes: { ...s.attributes, [k]: Number(e.target.value) } })}
              />
              <button type="button" onClick={() => onRoll(k)} className="mt-0.5 text-[9px] font-bold tracking-[0.14em] text-muted-foreground hover:text-primary" title={`Rolar ${p.label}`}>
                {k}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Barra de recurso com setas (−5, −1, +1, +5) e valores editáveis. */
function ResourceBar({
  title,
  pool,
  color,
  onChange,
}: {
  title: string;
  pool: { current: number; max: number };
  color: string;
  onChange: (p: { current: number; max: number }) => void;
}) {
  const pct = pool.max > 0 ? Math.max(0, Math.min(100, (pool.current / pool.max) * 100)) : 0;
  const bump = (d: number) => onChange({ ...pool, current: Math.max(0, Math.min(pool.max, pool.current + d)) });
  const btn = "flex size-7 items-center justify-center rounded-md text-foreground/80 transition-colors hover:bg-white/10 hover:text-foreground";
  return (
    <div>
      <div className={`${label} mb-1.5 text-center`}>{title}</div>
      <div className="relative flex h-9 items-center overflow-hidden rounded-lg border border-white/10 bg-black/40">
        <div className="absolute inset-y-0 left-0 transition-[width] duration-500 ease-out" style={{ width: `${pct}%`, background: color }} />
        <div className="relative z-10 flex w-full items-center justify-between px-1">
          <div className="flex">
            <button type="button" className={btn} onClick={() => bump(-5)} aria-label={`${title} −5`}>
              <ChevronsLeft className="size-4" />
            </button>
            <button type="button" className={btn} onClick={() => bump(-1)} aria-label={`${title} −1`}>
              <ChevronLeft className="size-4" />
            </button>
          </div>
          <div className="flex items-center gap-0.5 font-display text-sm font-bold text-white drop-shadow">
            <input
              type="number"
              aria-label={`${title} atual`}
              className="w-10 bg-transparent text-right focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
              value={pool.current}
              onChange={(e) => onChange({ ...pool, current: Number(e.target.value) })}
            />
            <span className="opacity-70">/</span>
            <input
              type="number"
              aria-label={`${title} máximo`}
              className="w-10 bg-transparent focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
              value={pool.max}
              onChange={(e) => onChange({ ...pool, max: Number(e.target.value) })}
            />
          </div>
          <div className="flex">
            <button type="button" className={btn} onClick={() => bump(1)} aria-label={`${title} +1`}>
              <ChevronRight className="size-4" />
            </button>
            <button type="button" className={btn} onClick={() => bump(5)} aria-label={`${title} +5`}>
              <ChevronsRight className="size-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Card compacto que expande ao clicar (habilidades, rituais, ataques, itens). */
export function ExpandCard({
  title,
  chips,
  children,
  editor,
  onRemove,
  actions,
  defaultOpen,
}: {
  title: string;
  chips?: (string | undefined | false)[];
  children?: React.ReactNode;
  editor: React.ReactNode;
  onRemove: () => void;
  actions?: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(!!defaultOpen);
  const [editing, setEditing] = useState(!!defaultOpen && !title);
  return (
    <div className={`rounded-xl border bg-card/70 transition-colors ${open ? "border-white/15" : "border-border hover:border-white/15"}`}>
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
        <ChevronDown className={`size-4 shrink-0 text-primary transition-transform duration-200 ${open ? "" : "-rotate-90"}`} />
        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{title || "Sem nome"}</span>
        <span className="hidden shrink-0 gap-1.5 sm:flex">
          {chips
            ?.filter((c): c is string => !!c)
            .map((c) => (
              <span key={c} className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                {c}
              </span>
            ))}
        </span>
      </button>
      {open && (
        <div className="animate-rise border-t border-border px-4 pb-4 pt-3">
          {editing ? editor : children}
          <div className="mt-3 flex items-center gap-3 text-xs">
            {actions}
            <span className="flex-1" />
            <button type="button" onClick={onRemove} className="text-muted-foreground hover:text-destructive">
              Remover
            </button>
            <button type="button" onClick={() => setEditing(!editing)} className="font-semibold text-primary hover:underline">
              {editing ? "Concluir" : "Editar"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export const Prose = ({ text }: { text?: string | undefined }) =>
  text ? <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/85">{text}</p> : <p className="text-sm text-muted-foreground">Sem descrição.</p>;

export function TextField({ l, value, onChange, area, type }: { l: string; value?: string | number | undefined; onChange: (v: string) => void; area?: boolean; type?: string }) {
  return (
    <label className="block min-w-0">
      <span className={label}>{l}</span>
      {area ? (
        <textarea rows={4} className={`${field} resize-y leading-relaxed`} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input type={type ?? "text"} className={field} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  );
}

// ---------------- Ficha ----------------

type Tab = "combate" | "habilidades" | "rituais" | "inventario" | "descricao";

export function OrdemSheet({ s, set }: Props) {
  const [tab, setTab] = useState<Tab>("combate");
  const [filter, setFilter] = useState("");
  const [roll, setRoll] = useState<RollResult | null>(null);
  const [freeRoll, setFreeRoll] = useState("");
  const [newIndex, setNewIndex] = useState<{ key: string; i: number } | null>(null);
  const d = useMemo(() => derivedStats(s), [s]);
  const rows = useMemo(() => skillRows(s.skills), [s.skills]);
  const ritualDC = 10 + (d.peLimit ?? 0) + (s.attributes["PRE"] ?? 0);

  const pe = s.pe ?? { current: 0, max: 0 };
  const san = s.san ?? { current: 0, max: 0 };

  function updateSkill(name: string, patch: { grade?: string; other?: number; attr?: string }) {
    const row = rows.find((r) => r.name === name)!;
    const grade = patch.grade ?? row.grade;
    const other = patch.other ?? row.other;
    const attr = patch.attr ?? row.attr;
    const total = gradeValue(grade) + other;
    const rest = s.skills.filter((sk) => fold(sk.name) !== fold(name));
    const keep = gradeValue(grade) > 0 || other !== 0;
    set({ skills: keep ? [...rest, { name, attribute: attr, grade, bonus: total }] : rest });
  }

  function rollSkill(name: string, attr: string, bonus: number) {
    setRoll(rollOrdemTest(name, s.attributes[attr] ?? 0, bonus));
  }

  const listOf = <K extends "abilities" | "rituals" | "attacks" | "inventory">(k: K) => s[k] as Sheet[K];
  function patchItem<K extends "abilities" | "rituals" | "attacks" | "inventory">(k: K, i: number, patch: Record<string, unknown>) {
    set({ [k]: (s[k] as unknown[]).map((x, j) => (j === i ? { ...(x as object), ...patch } : x)) } as Partial<Sheet>);
  }
  function removeItem(k: "abilities" | "rituals" | "attacks" | "inventory", i: number) {
    set({ [k]: (s[k] as unknown[]).filter((_, j) => j !== i) } as Partial<Sheet>);
  }
  function addItem(k: "abilities" | "rituals" | "attacks" | "inventory", base: Record<string, unknown> = {}) {
    setNewIndex({ key: k, i: (s[k] as unknown[]).length });
    set({ [k]: [...(s[k] as unknown[]), { name: "", ...base }] } as Partial<Sheet>);
    setFilter("");
  }
  const matches = (t: string) => !filter || fold(t).includes(fold(filter));

  function cast(r: Ritual) {
    const cost = Number.parseInt(String(r.cost ?? "").replace(/\D+/g, ""), 10) || 0;
    if (cost > 0) set({ pe: { ...pe, current: Math.max(0, pe.current - cost) } });
    const dice = /(\d+d\d+(?:\s*[+-]\s*\d+)?)/i.exec(r.description ?? "")?.[1];
    setRoll(dice ? rollExpression(dice.replace(/\s+/g, ""), `${r.name}${cost ? ` (−${cost} PE)` : ""}`) : { label: `${r.name} conjurado${cost ? ` (−${cost} PE)` : ""}`, detail: "", total: null });
  }

  const tabs: { k: Tab; l: string }[] = [
    { k: "combate", l: "Combate" },
    { k: "habilidades", l: "Habilidades" },
    { k: "rituais", l: "Rituais" },
    { k: "inventario", l: "Inventário" },
    { k: "descricao", l: "Descrição" },
  ];

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(300px,1fr)_minmax(340px,1.05fr)_minmax(340px,1.25fr)]">
      {/* ---------- Coluna 1: identidade e vitais ---------- */}
      <section className="space-y-5 rounded-2xl border border-border bg-card/50 p-5">
        <div className="flex items-start gap-4">
          <div className="flex size-16 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-gradient-to-br from-primary/20 to-transparent font-display text-2xl font-bold text-foreground">
            {(s.name || "?").slice(0, 1)}
          </div>
          <div className="grid min-w-0 flex-1 grid-cols-2 gap-x-4 gap-y-2">
            <div className="col-span-2">
              <span className={label}>Personagem</span>
              <input className={`${field} font-display text-lg font-bold`} value={s.name} onChange={(e) => set({ name: e.target.value })} />
            </div>
            <TextField l="Origem" value={s.origin} onChange={(v) => set({ origin: v })} />
            <TextField l="Classe" value={s.className} onChange={(v) => set({ className: v })} />
            <TextField l="Trilha" value={s.trail} onChange={(v) => set({ trail: v })} />
            <TextField l="Patente" value={s.patent} onChange={(v) => set({ patent: v })} />
          </div>
        </div>

        <AttributeDiagram s={s} set={set} onRoll={(k) => setRoll(rollOrdemTest(k, s.attributes[k] ?? 0, 0))} />

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg border border-border bg-black/30 px-2 py-2">
            <select className="w-full bg-transparent text-center font-display text-lg font-bold text-foreground focus:outline-none" value={s.level} onChange={(e) => set({ level: Number(e.target.value) })}>
              {OP_NEX_VALUES.map((n) => (
                <option key={n} value={n} className="bg-card">
                  {n}%
                </option>
              ))}
            </select>
            <div className={label}>NEX</div>
          </div>
          <div className="rounded-lg border border-border bg-black/30 px-2 py-2">
            <div className="font-display text-lg font-bold text-foreground">{d.peLimit ?? "—"}</div>
            <div className={label}>PE / Turno</div>
          </div>
          <div className="rounded-lg border border-border bg-black/30 px-2 py-2">
            <input className="w-full bg-transparent text-center font-display text-lg font-bold text-foreground focus:outline-none" value={s.displacement ?? ""} placeholder="9m" onChange={(e) => set({ displacement: e.target.value })} />
            <div className={label}>Deslocamento</div>
          </div>
        </div>

        <div className="space-y-3">
          <ResourceBar title="Vida" pool={s.pv} color="linear-gradient(90deg, oklch(0.42 0.17 22), oklch(0.56 0.2 22))" onChange={(pv) => set({ pv })} />
          <ResourceBar title="Sanidade" pool={san} color="linear-gradient(90deg, oklch(0.32 0.12 300), oklch(0.45 0.16 300))" onChange={(v) => set({ san: v })} />
          <ResourceBar title="Esforço" pool={pe} color="linear-gradient(90deg, oklch(0.5 0.13 60), oklch(0.66 0.15 65))" onChange={(v) => set({ pe: v })} />
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-border bg-black/30 p-4">
          <div className="relative flex size-16 shrink-0 items-center justify-center">
            <Shield className="absolute size-16 text-primary/70" strokeWidth={1.2} />
            <input
              type="number"
              aria-label="Defesa"
              className="relative w-10 bg-transparent text-center font-display text-xl font-bold text-foreground focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
              value={s.defense}
              onChange={(e) => set({ defense: Number(e.target.value) })}
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-display text-sm font-bold tracking-wider text-foreground">DEFESA</div>
            <div className="text-xs text-muted-foreground">Base 10 + AGI = {d.defense ?? "—"}</div>
            <div className="mt-2 flex gap-4 text-xs">
              <span>
                <span className="text-muted-foreground">Esquiva </span>
                <b className="text-foreground">{s.defense + (rows.find((r) => r.name === "Reflexos")?.total ?? 0)}</b>
              </span>
              <span>
                <span className="text-muted-foreground">Bloqueio </span>
                <b className="text-foreground">{rows.find((r) => r.name === "Fortitude")?.total ?? 0}</b>
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- Coluna 2: perícias ---------- */}
      <section className="rounded-2xl border border-border bg-card/50 p-5">
        <h3 className="mb-1 text-center font-display text-sm font-bold tracking-[0.2em] text-foreground">PERÍCIAS</h3>
        <div className="crimson-rule mx-auto mb-3 w-24" />
        <div className="grid grid-cols-[1fr_3.2rem_2.6rem_5.6rem_2.8rem] items-center gap-x-2 border-b border-border pb-1.5 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
          <span>Perícia</span>
          <span className="text-center">Dados</span>
          <span className="text-center">Total</span>
          <span className="text-center">Treino</span>
          <span className="text-center">Outros</span>
        </div>
        <div className="divide-y divide-white/[0.04]">
          {rows.map((r) => {
            const trained = r.training > 0;
            return (
              <div key={r.name} className={`grid grid-cols-[1fr_3.2rem_2.6rem_5.6rem_2.8rem] items-center gap-x-2 py-1 text-[13px] ${trained ? "" : "text-foreground/65"}`}>
                <button
                  type="button"
                  onClick={() => rollSkill(r.name, r.attr, r.total)}
                  className={`flex min-w-0 items-center gap-1.5 truncate text-left transition-colors hover:text-primary ${trained ? "font-medium text-foreground" : ""}`}
                  title={`Rolar ${r.name}`}
                >
                  <Dices className={`size-3 shrink-0 ${trained ? "text-primary" : "text-muted-foreground/50"}`} />
                  <span className="truncate">
                    {r.name}
                    {r.trained ? "*" : ""}
                    {r.load ? "+" : ""}
                  </span>
                </button>
                <span className="text-center text-xs text-muted-foreground">({r.attr})</span>
                <span className={`text-center font-display font-bold ${trained ? "text-primary" : ""}`}>{r.total >= 0 ? `+${r.total}` : r.total}</span>
                <select
                  aria-label={`Treino em ${r.name}`}
                  className="w-full rounded-md border border-white/10 bg-black/30 px-1 py-0.5 text-[11px] text-foreground focus:border-primary focus:outline-none"
                  value={GRADES.find((g) => g.value === r.training)?.key ?? "Destreinado"}
                  onChange={(e) => updateSkill(r.name, { grade: e.target.value })}
                >
                  {GRADES.map((g) => (
                    <option key={g.key} value={g.key} className="bg-card">
                      {g.value ? g.key : "—"}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  aria-label={`Outros bônus em ${r.name}`}
                  className="w-full rounded-md border border-white/10 bg-black/30 px-1 py-0.5 text-center text-[11px] text-foreground focus:border-primary focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                  value={r.other}
                  onChange={(e) => updateSkill(r.name, { other: Number(e.target.value) })}
                />
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-[10px] italic text-muted-foreground">+ Penalidade de carga. * Somente treinada. Clique numa perícia para rolar.</p>
      </section>

      {/* ---------- Coluna 3: abas ---------- */}
      <section className="flex min-w-0 flex-col rounded-2xl border border-border bg-card/50 p-5">
        <div className="-mx-1 mb-4 flex gap-1 overflow-x-auto border-b border-border px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {tabs.map((t) => (
            <button
              key={t.k}
              type="button"
              onClick={() => {
                setTab(t.k);
                setFilter("");
              }}
              className={`relative shrink-0 rounded-md px-3 py-2 text-xs font-semibold uppercase tracking-wider transition-colors ${
                tab === t.k ? "text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t.l}
              {tab === t.k && <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-primary" />}
            </button>
          ))}
        </div>

        {roll && (
          <div className="animate-rise mb-4 flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/[0.07] px-4 py-3">
            <Dices className="size-5 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs text-muted-foreground">{roll.label}</div>
              {roll.detail && <div className="truncate text-xs text-foreground/80">{roll.detail}</div>}
            </div>
            {roll.total !== null && <div className="font-display text-3xl font-bold text-foreground">{roll.total}</div>}
          </div>
        )}

        {tab !== "descricao" && tab !== "combate" && (
          <div className="mb-3 flex items-center gap-2">
            <div className="flex flex-1 items-center gap-2 border-b border-white/15 focus-within:border-primary">
              <Search className="size-3.5 text-muted-foreground" />
              <input className="w-full bg-transparent py-1.5 text-sm focus:outline-none" placeholder="Filtrar..." value={filter} onChange={(e) => setFilter(e.target.value)} />
            </div>
          </div>
        )}

        <div className="space-y-2">
          {tab === "combate" && (
            <>
              <form
                className="mb-3 flex items-center gap-2 border-b border-white/15 focus-within:border-primary"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (freeRoll.trim()) setRoll(rollExpression(freeRoll.trim(), freeRoll.trim()));
                }}
              >
                <input className="w-full bg-transparent py-1.5 text-sm focus:outline-none" placeholder="Rolar dados (ex.: 2d20+5)" value={freeRoll} onChange={(e) => setFreeRoll(e.target.value)} />
                <button type="submit" className="p-1 text-primary hover:brightness-125" aria-label="Rolar">
                  <Dices className="size-5" />
                </button>
              </form>
              {listOf("attacks").map((a: Attack, i) => (
                <ExpandCard
                  key={i}
                  title={a.name}
                  chips={[a.test, a.damage, a.critical && `Crít. ${a.critical}`, a.range]}
                  defaultOpen={newIndex?.key === "attacks" && newIndex.i === i}
                  onRemove={() => removeItem("attacks", i)}
                  actions={
                    <>
                      {a.test && (
                        <button type="button" className="flex items-center gap-1 font-semibold text-foreground hover:text-primary" onClick={() => {
                          const sk = rows.find((r) => fold(r.name) === fold(a.test ?? ""));
                          setRoll(sk ? rollOrdemTest(`${a.name} (${sk.name})`, s.attributes[sk.attr] ?? 0, sk.total) : rollExpression(a.test ?? "1d20", a.name));
                        }}>
                          <Swords className="size-3.5" /> Atacar
                        </button>
                      )}
                      {a.damage && (
                        <button type="button" className="flex items-center gap-1 font-semibold text-foreground hover:text-primary" onClick={() => setRoll(rollExpression(a.damage!, `Dano — ${a.name}`))}>
                          <Dices className="size-3.5" /> Dano
                        </button>
                      )}
                    </>
                  }
                  editor={
                    <div className="grid grid-cols-2 gap-3">
                      <div className="col-span-2">
                        <TextField l="Nome" value={a.name} onChange={(v) => patchItem("attacks", i, { name: v })} />
                      </div>
                      <TextField l="Teste (perícia)" value={a.test} onChange={(v) => patchItem("attacks", i, { test: v })} />
                      <TextField l="Dano" value={a.damage} onChange={(v) => patchItem("attacks", i, { damage: v })} />
                      <TextField l="Crítico" value={a.critical} onChange={(v) => patchItem("attacks", i, { critical: v })} />
                      <TextField l="Alcance" value={a.range} onChange={(v) => patchItem("attacks", i, { range: v })} />
                    </div>
                  }
                >
                  <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                    {[
                      ["Teste", a.test],
                      ["Dano", a.damage],
                      ["Crítico", a.critical],
                      ["Alcance", a.range],
                    ].map(([k, v]) => (
                      <div key={k}>
                        <div className={label}>{k}</div>
                        <div className="text-foreground">{v || "—"}</div>
                      </div>
                    ))}
                  </div>
                </ExpandCard>
              ))}
              {listOf("attacks").length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Você ainda não possui ataques.</p>}
              <AddButton onClick={() => addItem("attacks")} label="Novo ataque" />
            </>
          )}

          {tab === "habilidades" && (
            <>
              {listOf("abilities").map((a: Named, i) =>
                matches(a.name) ? (
                  <ExpandCard
                    key={i}
                    title={a.name}
                    defaultOpen={newIndex?.key === "abilities" && newIndex.i === i}
                    onRemove={() => removeItem("abilities", i)}
                    editor={
                      <div className="space-y-3">
                        <TextField l="Nome" value={a.name} onChange={(v) => patchItem("abilities", i, { name: v })} />
                        <TextField area l="Descrição" value={a.description} onChange={(v) => patchItem("abilities", i, { description: v })} />
                      </div>
                    }
                  >
                    <Prose text={a.description} />
                  </ExpandCard>
                ) : null,
              )}
              {listOf("abilities").length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma habilidade ainda.</p>}
              <AddButton onClick={() => addItem("abilities")} label="Nova habilidade" />
            </>
          )}

          {tab === "rituais" && (
            <>
              <div className="mb-2 flex items-center justify-between rounded-xl border border-border bg-black/30 px-4 py-2.5">
                <span className={label}>DT de rituais</span>
                <span className="font-display text-xl font-bold text-primary">{ritualDC}</span>
              </div>
              {listOf("rituals").map((r: Ritual, i) =>
                matches(r.name) ? (
                  <ExpandCard
                    key={i}
                    title={r.name}
                    chips={[r.circle ? `${r.circle}º círculo` : undefined, r.element, r.cost]}
                    defaultOpen={newIndex?.key === "rituals" && newIndex.i === i}
                    onRemove={() => removeItem("rituals", i)}
                    actions={
                      <button type="button" className="flex items-center gap-1 font-semibold text-foreground hover:text-primary" onClick={() => cast(r)}>
                        <Sparkles className="size-3.5" /> Conjurar
                      </button>
                    }
                    editor={
                      <div className="grid grid-cols-3 gap-3">
                        <div className="col-span-3">
                          <TextField l="Nome" value={r.name} onChange={(v) => patchItem("rituals", i, { name: v })} />
                        </div>
                        <TextField l="Círculo" type="number" value={r.circle} onChange={(v) => patchItem("rituals", i, { circle: Number(v) || undefined })} />
                        <TextField l="Elemento" value={r.element} onChange={(v) => patchItem("rituals", i, { element: v })} />
                        <TextField l="Custo" value={r.cost} onChange={(v) => patchItem("rituals", i, { cost: v })} />
                        <div className="col-span-3">
                          <TextField area l="Efeito" value={r.description} onChange={(v) => patchItem("rituals", i, { description: v })} />
                        </div>
                      </div>
                    }
                  >
                    <Prose text={r.description} />
                  </ExpandCard>
                ) : null,
              )}
              {listOf("rituals").length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Nenhum ritual ainda.</p>}
              <AddButton onClick={() => addItem("rituals", { circle: 1 })} label="Novo ritual" />
            </>
          )}

          {tab === "inventario" && (
            <>
              <div className="mb-2 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg border border-border bg-black/30 px-2 py-2">
                  <div className="font-display text-base font-bold text-foreground">{s.patent || "—"}</div>
                  <div className={label}>Patente</div>
                </div>
                <div className="rounded-lg border border-border bg-black/30 px-2 py-2">
                  <div className="font-display text-base font-bold text-foreground">{s.inventory.length}</div>
                  <div className={label}>Itens</div>
                </div>
                <div className="rounded-lg border border-border bg-black/30 px-2 py-2">
                  <div className="font-display text-base font-bold text-foreground">{s.inventory.reduce((t, it) => t + (it.weight ?? 0) * (it.quantity ?? 1), 0)}</div>
                  <div className={label}>Espaços</div>
                </div>
              </div>
              {listOf("inventory").map((it: Item, i) =>
                matches(it.name) ? (
                  <ExpandCard
                    key={i}
                    title={it.quantity && it.quantity > 1 ? `${it.name} ×${it.quantity}` : it.name}
                    chips={[it.category, it.weight !== undefined ? `${it.weight} esp.` : undefined]}
                    defaultOpen={newIndex?.key === "inventory" && newIndex.i === i}
                    onRemove={() => removeItem("inventory", i)}
                    editor={
                      <div className="grid grid-cols-3 gap-3">
                        <div className="col-span-3">
                          <TextField l="Item" value={it.name} onChange={(v) => patchItem("inventory", i, { name: v })} />
                        </div>
                        <TextField l="Quantidade" type="number" value={it.quantity} onChange={(v) => patchItem("inventory", i, { quantity: Number(v) || 1 })} />
                        <TextField l="Categoria" value={it.category} onChange={(v) => patchItem("inventory", i, { category: v })} />
                        <TextField l="Espaços" type="number" value={it.weight} onChange={(v) => patchItem("inventory", i, { weight: Number(v) || 0 })} />
                        <div className="col-span-3">
                          <TextField area l="Descrição / notas" value={it.notes} onChange={(v) => patchItem("inventory", i, { notes: v })} />
                        </div>
                      </div>
                    }
                  >
                    <Prose text={it.notes} />
                  </ExpandCard>
                ) : null,
              )}
              {listOf("inventory").length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Inventário vazio.</p>}
              <div className="flex flex-wrap gap-2 pt-1">
                {["Arma", "Munição", "Proteção", "Geral", "Item Amaldiçoado"].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => addItem("inventory", { category: c, quantity: 1 })}
                    className="flex items-center gap-1 rounded-full border border-border px-3 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
                  >
                    <Plus className="size-3" /> {c}
                  </button>
                ))}
              </div>
            </>
          )}

          {tab === "descricao" && (
            <div className="space-y-4">
              <TextField area l="Anotações" value={s.notes} onChange={(v) => set({ notes: v })} />
              <TextField area l="Aparência" value={s.appearance} onChange={(v) => set({ appearance: v })} />
              <TextField area l="Personalidade" value={s.personality} onChange={(v) => set({ personality: v })} />
              <TextField area l="Histórico" value={s.history} onChange={(v) => set({ history: v })} />
              <TextField l="Conceito" value={s.concept} onChange={(v) => set({ concept: v })} />
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

export function AddButton({ onClick, label: text }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/15 py-2.5 text-xs font-semibold text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
    >
      <Plus className="size-3.5" /> {text}
    </button>
  );
}

