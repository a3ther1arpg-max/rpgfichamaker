// Ficha de Tormenta20 no estilo "Fichas de Nimb": 2 colunas (personagem, atributos, ações | perícias, diário).
// Editável no lugar; a página salva automaticamente.

import { useMemo, useState } from "react";
import { Check, Dices, Download, Minus, Plus, Search, Shield, Sparkles, Swords, Users, X } from "lucide-react";
import { derivedStats, type Attack, type DiaryEntry, type Item, type Named, type Ritual, type Sheet, type Skill } from "@/lib/sheets";
import { rollExpression, type RollResult } from "@/lib/dice";
import { AddButton, ExpandCard, Prose, TextField, field, label } from "./OrdemSheet";
import { CharacterAvatar } from "./CharacterAvatar";

type Props = { s: Sheet; set: (patch: Partial<Sheet>) => void; readOnly?: boolean };

// ---------------- Regras ----------------

export const T20_SKILLS: { name: string; attr: string; trained?: boolean }[] = [
  { name: "Acrobacia", attr: "DES" },
  { name: "Adestramento", attr: "CAR", trained: true },
  { name: "Atletismo", attr: "FOR" },
  { name: "Atuação", attr: "CAR", trained: true },
  { name: "Cavalgar", attr: "DES" },
  { name: "Conhecimento", attr: "INT", trained: true },
  { name: "Cura", attr: "SAB" },
  { name: "Diplomacia", attr: "CAR" },
  { name: "Enganação", attr: "CAR" },
  { name: "Fortitude", attr: "CON" },
  { name: "Furtividade", attr: "DES" },
  { name: "Guerra", attr: "INT", trained: true },
  { name: "Iniciativa", attr: "DES" },
  { name: "Intimidação", attr: "CAR" },
  { name: "Intuição", attr: "SAB" },
  { name: "Investigação", attr: "INT" },
  { name: "Jogatina", attr: "CAR", trained: true },
  { name: "Ladinagem", attr: "DES", trained: true },
  { name: "Luta", attr: "FOR" },
  { name: "Misticismo", attr: "INT", trained: true },
  { name: "Nobreza", attr: "INT", trained: true },
  { name: "Ofício", attr: "INT", trained: true },
  { name: "Percepção", attr: "SAB" },
  { name: "Pilotagem", attr: "DES", trained: true },
  { name: "Pontaria", attr: "DES" },
  { name: "Reflexos", attr: "DES" },
  { name: "Religião", attr: "SAB", trained: true },
  { name: "Sobrevivência", attr: "SAB" },
  { name: "Vontade", attr: "SAB" },
];

const ATTRS = [
  { k: "FOR", l: "Força" },
  { k: "DES", l: "Destreza" },
  { k: "CON", l: "Constituição" },
  { k: "INT", l: "Inteligência" },
  { k: "SAB", l: "Sabedoria" },
  { k: "CAR", l: "Carisma" },
];

const fold = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

/** Bônus de treinamento em T20: +2 (níveis 1–6), +4 (7–14), +6 (15+). */
export const trainingBonus = (level: number) => (level >= 15 ? 6 : level >= 7 ? 4 : 2);
const isTrained = (grade?: string) => !!grade && !/destreinad|^—?$/i.test(grade.trim());
const fmt = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

function skillRows(s: Sheet) {
  const half = Math.floor(Math.max(1, s.level) / 2);
  const train = trainingBonus(s.level);
  const byName = new Map(s.skills.map((sk) => [fold(sk.name), sk]));
  const make = (name: string, attr: string, trainedOnly: boolean, saved?: Skill) => {
    const trained = isTrained(saved?.grade);
    const attrVal = s.attributes[attr] ?? 0;
    const base = half + attrVal + (trained ? train : 0);
    // "other" explícito, ou o que sobra do total salvo (fichas criadas pela IA guardam só o total)
    const other = saved?.other ?? (saved?.bonus !== undefined ? saved.bonus - base : 0);
    return { name, attr, trainedOnly, trained, other, total: base + other };
  };
  const rows = T20_SKILLS.map((b) => make(b.name, (byName.get(fold(b.name))?.attribute ?? b.attr).toUpperCase(), !!b.trained, byName.get(fold(b.name))));
  const known = new Set(T20_SKILLS.map((b) => fold(b.name)));
  for (const sk of s.skills) if (!known.has(fold(sk.name))) rows.push(make(sk.name, (sk.attribute ?? "INT").toUpperCase(), false, sk));
  return rows;
}

function rollD20(name: string, bonus: number): RollResult {
  const r = rollExpression(`1d20${bonus >= 0 ? "+" : ""}${bonus}`, name);
  const die = Number(/\[(\d+)\]/.exec(r.detail)?.[1]);
  return { ...r, label: `${name}${die === 20 ? " — 20 natural!" : die === 1 ? " — 1 natural" : ""}` };
}

// ---------------- Peças visuais ----------------

function Card({ title, children, action, className = "" }: { title?: string; children: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-border bg-card/60 p-5 ${className}`}>
      {title && (
        <div className="mb-4 flex items-center gap-3">
          <span className="h-px flex-1 bg-gradient-to-r from-transparent to-primary/50" />
          <h3 className="font-display text-sm font-bold tracking-[0.22em] text-foreground">{title}</h3>
          <span className="h-px flex-1 bg-gradient-to-l from-transparent to-primary/50" />
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** Anel de PV/PM com campo de quantidade, Dano/Gastar e Curar/Recuperar. */
function Ring({ title, pool, color, onChange, minus, plus }: { title: string; pool: { current: number; max: number }; color: string; onChange: (p: { current: number; max: number }) => void; minus: string; plus: string }) {
  const [amount, setAmount] = useState(1);
  const pct = pool.max > 0 ? Math.max(0, Math.min(1, pool.current / pool.max)) : 0;
  const r = 40;
  const c = 2 * Math.PI * r;
  const apply = (sign: number) => onChange({ ...pool, current: Math.max(sign < 0 ? -pool.max : 0, Math.min(pool.max, pool.current + sign * amount)) });
  return (
    <div className="flex flex-col items-center">
      <div className="relative size-28">
        <svg viewBox="0 0 100 100" className="size-full -rotate-90">
          <circle cx="50" cy="50" r={r} fill="none" stroke="oklch(1 0 0 / 0.07)" strokeWidth="7" />
          <circle cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth="7" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} className="transition-[stroke-dashoffset] duration-500 ease-out" />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <input
            type="number"
            aria-label={`${title} atual`}
            className="w-16 bg-transparent text-center font-display text-3xl font-bold leading-none text-foreground focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
            value={pool.current}
            onChange={(e) => onChange({ ...pool, current: Number(e.target.value) })}
          />
          <span className="mt-0.5 flex items-center text-[10px] font-semibold text-muted-foreground">
            {title}&nbsp;/
            <input
              type="number"
              aria-label={`${title} máximo`}
              className="w-8 bg-transparent text-center focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
              value={pool.max}
              onChange={(e) => onChange({ ...pool, max: Number(e.target.value) })}
            />
          </span>
        </div>
      </div>
      <div className="mt-2 flex items-center gap-1">
        <input
          type="number"
          min={1}
          aria-label={`Quantidade de ${title}`}
          className="h-7 w-10 rounded-md border border-white/10 bg-black/30 text-center text-xs text-foreground focus:border-primary focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
          value={amount}
          onChange={(e) => setAmount(Math.max(1, Number(e.target.value) || 1))}
        />
        <button type="button" onClick={() => apply(-1)} className="flex h-7 items-center gap-0.5 rounded-md bg-primary/85 px-2 text-[11px] font-semibold text-white hover:bg-primary">
          <Minus className="size-3" /> {minus}
        </button>
        <button type="button" onClick={() => apply(1)} className="flex h-7 items-center gap-0.5 rounded-md bg-white/10 px-2 text-[11px] font-semibold text-foreground hover:bg-white/15">
          <Plus className="size-3" /> {plus}
        </button>
      </div>
    </div>
  );
}

/** Caixa de atributo com cantos ornamentados. */
function AttrBox({ k, l, value, onChange, onRoll }: { k: string; l: string; value: number; onChange: (v: number) => void; onRoll: () => void }) {
  const corner = "absolute size-2.5 border-primary/80";
  return (
    <div className="group relative rounded-lg border border-white/10 bg-black/30 px-1 pb-2 pt-3 text-center transition-colors hover:border-primary/40">
      <span className={`${corner} -left-px -top-px rounded-tl-md border-l-2 border-t-2`} />
      <span className={`${corner} -right-px -top-px rounded-tr-md border-r-2 border-t-2`} />
      <span className={`${corner} -bottom-px -left-px rounded-bl-md border-b-2 border-l-2`} />
      <span className={`${corner} -bottom-px -right-px rounded-br-md border-b-2 border-r-2`} />
      <input
        type="number"
        aria-label={l}
        className="w-full bg-transparent text-center font-display text-2xl font-bold text-foreground focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <button type="button" onClick={onRoll} className="mt-1 block w-full truncate text-[9px] font-bold uppercase tracking-[0.12em] text-muted-foreground hover:text-primary" title={`Rolar ${l}`}>
        {l}
      </button>
    </div>
  );
}

/** Lista de etiquetas editável (condições, proficiências). */
function Chips({ items, onChange, placeholder, empty }: { items: string[]; onChange: (v: string[]) => void; placeholder: string; empty: string }) {
  const [text, setText] = useState("");
  const add = () => {
    const v = text.trim();
    if (v && !items.includes(v)) onChange([...items, v]);
    setText("");
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {items.length === 0 && <span className="text-xs italic text-muted-foreground">{empty}</span>}
      {items.map((c) => (
        <span key={c} className="group flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] py-0.5 pl-2.5 pr-1 text-xs text-foreground">
          {c}
          <button type="button" onClick={() => onChange(items.filter((x) => x !== c))} className="rounded-full p-0.5 text-muted-foreground hover:text-destructive" aria-label={`Remover ${c}`}>
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        className="min-w-24 flex-1 bg-transparent px-1 py-0.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
        placeholder={placeholder}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add();
          }
        }}
        onBlur={add}
      />
    </div>
  );
}

// ---------------- Ficha ----------------

type ActionTab = "ataques" | "defesa" | "poderes" | "magias" | "equip";

export function T20Sheet({ s, set, readOnly }: Props) {
  const [tab, setTab] = useState<ActionTab>("ataques");
  const [roll, setRoll] = useState<RollResult | null>(null);
  const [skillFilter, setSkillFilter] = useState("");
  const [newIndex, setNewIndex] = useState<{ key: string; i: number } | null>(null);
  const d = useMemo(() => derivedStats(s), [s]);
  const rows = useMemo(() => skillRows(s), [s]);
  const half = Math.floor(Math.max(1, s.level) / 2);
  const pm = s.pm ?? { current: 0, max: 0 };

  function updateSkill(name: string, patch: { trained?: boolean; other?: number }) {
    const row = rows.find((r) => r.name === name)!;
    const trained = patch.trained ?? row.trained;
    const other = patch.other ?? row.other;
    const total = half + (s.attributes[row.attr] ?? 0) + (trained ? trainingBonus(s.level) : 0) + other;
    const rest = s.skills.filter((sk) => fold(sk.name) !== fold(name));
    const keep = trained || other !== 0;
    set({ skills: keep ? [...rest, { name, attribute: row.attr, grade: trained ? "Treinado" : "Destreinado", bonus: total, other }] : rest });
  }

  type ListKey = "abilities" | "rituals" | "attacks" | "inventory" | "partners" | "diary";
  const list = <T,>(k: ListKey) => ((s[k] as T[] | undefined) ?? []) as T[];
  function patchItem(k: ListKey, i: number, patch: Record<string, unknown>) {
    set({ [k]: list<object>(k).map((x, j) => (j === i ? { ...x, ...patch } : x)) } as Partial<Sheet>);
  }
  function removeItem(k: ListKey, i: number) {
    set({ [k]: list<object>(k).filter((_, j) => j !== i) } as Partial<Sheet>);
  }
  function addItem(k: ListKey, base: Record<string, unknown> = {}) {
    setNewIndex({ key: k, i: list<object>(k).length });
    set({ [k]: [...list<object>(k), { name: "", ...base }] } as Partial<Sheet>);
  }
  const isNew = (k: string, i: number) => newIndex?.key === k && newIndex.i === i;

  function cast(r: Ritual) {
    const cost = Number.parseInt(String(r.cost ?? "").replace(/\D+/g, ""), 10) || 0;
    if (cost > 0) set({ pm: { ...pm, current: Math.max(0, pm.current - cost) } });
    const dice = /(\d+d\d+(?:\s*[+-]\s*\d+)?)/i.exec(r.description ?? "")?.[1];
    setRoll(dice ? rollExpression(dice.replace(/\s+/g, ""), `${r.name}${cost ? ` (−${cost} PM)` : ""}`) : { label: `${r.name} lançada${cost ? ` (−${cost} PM)` : ""}`, detail: "", total: null });
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(s, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${(s.name || "ficha").replace(/[^\p{L}\p{N} _-]/gu, "")}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const tabs: { k: ActionTab; l: string; icon: typeof Swords }[] = [
    { k: "ataques", l: "Ataques", icon: Swords },
    { k: "defesa", l: "Defesa", icon: Shield },
    { k: "poderes", l: "Poderes", icon: Sparkles },
    { k: "magias", l: "Magias", icon: Sparkles },
    { k: "equip", l: "Equip.", icon: Users },
  ];
  const visibleSkills = rows.filter((r) => !skillFilter || fold(r.name).includes(fold(skillFilter)));

  return (
    <div className="space-y-5">
      {/* Barra de ações */}
      <div className="flex flex-wrap gap-2 rounded-2xl border border-border bg-card/60 p-3">
        <button type="button" onClick={() => window.print()} className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-foreground hover:border-primary/50">
          <Download className="size-3.5 text-primary" /> Gerar PDF da ficha
        </button>
        <button type="button" onClick={exportJson} className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-foreground hover:border-primary/50">
          <Download className="size-3.5 text-primary" /> Exportar (JSON)
        </button>
        {roll && (
          <div className="animate-rise ml-auto flex min-w-0 items-center gap-3 rounded-lg border border-primary/30 bg-primary/[0.07] px-3 py-1">
            <Dices className="size-4 shrink-0 text-primary" />
            <span className="min-w-0 truncate text-xs text-muted-foreground">
              {roll.label} <span className="text-foreground/70">{roll.detail}</span>
            </span>
            {roll.total !== null && <span className="font-display text-xl font-bold text-foreground">{roll.total}</span>}
            <button type="button" onClick={() => setRoll(null)} className="text-muted-foreground hover:text-foreground" aria-label="Fechar rolagem">
              <X className="size-3.5" />
            </button>
          </div>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.25fr_1fr]">
        {/* ---------- Coluna esquerda ---------- */}
        <div className="space-y-5">
          <Card>
            <div className="grid gap-5 2xl:grid-cols-[1fr_auto]">
              <div className="min-w-0 space-y-2">
                <div className="flex items-center gap-4">
                  <CharacterAvatar name={s.name} image={s.image} className="size-20" onChange={readOnly ? undefined : (image) => set({ image })} />
                  <input className={`${field} font-display text-2xl font-bold`} value={s.name} onChange={(e) => set({ name: e.target.value })} aria-label="Nome" />
                </div>
                <div className="grid grid-cols-3 gap-x-3 gap-y-2">
                  <TextField l="Raça" value={s.race} onChange={(v) => set({ race: v })} />
                  <TextField l="Classe" value={s.className} onChange={(v) => set({ className: v })} />
                  <TextField l="Gênero" value={s.gender} onChange={(v) => set({ gender: v })} />
                  <TextField l="Nível" type="number" value={s.level} onChange={(v) => set({ level: Math.max(1, Math.min(20, Number(v) || 1)) })} />
                  <TextField l="Origem" value={s.origin} onChange={(v) => set({ origin: v })} />
                  <TextField l="Divindade" value={s.deity} onChange={(v) => set({ deity: v })} />
                </div>
                <div className="pt-1">
                  <div className={`${label} mb-1 text-primary/90`}>Condições</div>
                  <Chips items={s.conditions ?? []} onChange={(v) => set({ conditions: v })} placeholder="+ condição (Enter)" empty="Nenhuma condição ativa" />
                </div>
              </div>
              <div className="flex justify-center gap-8 border-t border-border pt-4 2xl:border-0 2xl:pt-0">
                <Ring title="PV" pool={s.pv} color="oklch(0.68 0.15 150)" minus="Dano" plus="Curar" onChange={(pv) => set({ pv })} />
                <Ring title="PM" pool={pm} color="oklch(0.66 0.14 240)" minus="Gastar" plus="Recup." onChange={(v) => set({ pm: v })} />
              </div>
            </div>
            {d.pv !== null && (d.pv !== s.pv.max || (d.pm !== null && d.pm !== pm.max)) && (
              <p className="mt-3 text-[11px] text-muted-foreground">
                Pelas regras: PV {d.pv}
                {d.pm !== null ? ` · PM ${d.pm}` : ""}
              </p>
            )}
          </Card>

          <Card title="ATRIBUTOS">
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
              {ATTRS.map((a) => (
                <AttrBox
                  key={a.k}
                  k={a.k}
                  l={a.l}
                  value={s.attributes[a.k] ?? 0}
                  onChange={(v) => set({ attributes: { ...s.attributes, [a.k]: v } })}
                  onRoll={() => setRoll(rollD20(a.l, s.attributes[a.k] ?? 0))}
                />
              ))}
            </div>
          </Card>

          <Card
            title="PARCEIROS"
            action={
              <button type="button" onClick={() => addItem("partners")} className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
                <Plus className="size-3.5" /> Adicionar
              </button>
            }
          >
            {list<Named>("partners").length === 0 && (
              <p className="text-sm text-muted-foreground">Nenhum parceiro ainda. Parceiros são NPCs que acompanham o grupo e dão bônus ao personagem.</p>
            )}
            <div className="space-y-2">
              {list<Named>("partners").map((p, i) => (
                <ExpandCard
                  key={i}
                  title={p.name}
                  defaultOpen={isNew("partners", i)}
                  onRemove={() => removeItem("partners", i)}
                  editor={
                    <div className="space-y-3">
                      <TextField l="Nome e tipo (ex.: Ajudante veterano)" value={p.name} onChange={(v) => patchItem("partners", i, { name: v })} />
                      <TextField area l="Bônus e descrição" value={p.description} onChange={(v) => patchItem("partners", i, { description: v })} />
                    </div>
                  }
                >
                  <Prose text={p.description} />
                </ExpandCard>
              ))}
            </div>
          </Card>

          <Card>
            <div className="-mt-1 mb-4 flex gap-1 overflow-x-auto border-b border-border [scrollbar-width:none]">
              {tabs.map((t) => (
                <button
                  key={t.k}
                  type="button"
                  onClick={() => setTab(t.k)}
                  className={`relative flex shrink-0 items-center gap-1.5 px-3 py-2 text-xs font-semibold transition-colors ${tab === t.k ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}
                >
                  <t.icon className="size-3.5" /> {t.l}
                  {tab === t.k && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-primary" />}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              {tab === "ataques" && (
                <>
                  {list<Attack>("attacks").map((a, i) => {
                    const bonus = Number(/[+-]\s*\d+/.exec(a.test ?? "")?.[0]?.replace(/\s/g, "") ?? NaN);
                    return (
                      <ExpandCard
                        key={i}
                        title={a.name}
                        chips={[a.test, a.damage, a.critical, a.range]}
                        defaultOpen={isNew("attacks", i)}
                        onRemove={() => removeItem("attacks", i)}
                        actions={
                          <>
                            <button
                              type="button"
                              className="flex items-center gap-1 font-semibold text-foreground hover:text-primary"
                              onClick={() => {
                                const sk = rows.find((r) => a.test && fold(a.test).startsWith(fold(r.name)));
                                setRoll(rollD20(`Ataque — ${a.name}`, Number.isFinite(bonus) ? bonus : (sk?.total ?? 0)));
                              }}
                            >
                              <Swords className="size-3.5" /> Atacar
                            </button>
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
                              <TextField l="Arma" value={a.name} onChange={(v) => patchItem("attacks", i, { name: v })} />
                            </div>
                            <TextField l="Teste (ex.: Luta +7)" value={a.test} onChange={(v) => patchItem("attacks", i, { test: v })} />
                            <TextField l="Dano (ex.: 1d8+4)" value={a.damage} onChange={(v) => patchItem("attacks", i, { damage: v })} />
                            <TextField l="Crítico (ex.: 19/x2)" value={a.critical} onChange={(v) => patchItem("attacks", i, { critical: v })} />
                            <TextField l="Alcance / tipo" value={a.range} onChange={(v) => patchItem("attacks", i, { range: v })} />
                          </div>
                        }
                      >
                        <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                          {[
                            ["Teste", a.test],
                            ["Dano", a.damage],
                            ["Crítico", a.critical],
                            ["Alcance / tipo", a.range],
                          ].map(([k, v]) => (
                            <div key={k}>
                              <div className={label}>{k}</div>
                              <div className="text-foreground">{v || "—"}</div>
                            </div>
                          ))}
                        </div>
                      </ExpandCard>
                    );
                  })}
                  {list<Attack>("attacks").length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">Nenhum ataque ainda.</p>}
                  <AddButton onClick={() => addItem("attacks")} label="Novo ataque" />
                </>
              )}

              {tab === "defesa" && (
                <div className="flex items-center gap-5 rounded-xl border border-border bg-black/30 p-5">
                  <div className="relative flex size-20 shrink-0 items-center justify-center">
                    <Shield className="absolute size-20 text-primary/70" strokeWidth={1.1} />
                    <input
                      type="number"
                      aria-label="Defesa"
                      className="relative w-12 bg-transparent text-center font-display text-2xl font-bold text-foreground focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                      value={s.defense}
                      onChange={(e) => set({ defense: Number(e.target.value) })}
                    />
                  </div>
                  <div className="text-sm">
                    <div className="font-display font-bold tracking-wider text-foreground">DEFESA</div>
                    <div className="text-muted-foreground">Base 10 + DES = {d.defense ?? "—"}; some armadura, escudo e outros bônus.</div>
                    <div className="mt-2 flex gap-4 text-xs">
                      {["Fortitude", "Reflexos", "Vontade"].map((n) => (
                        <button key={n} type="button" onClick={() => setRoll(rollD20(n, rows.find((r) => r.name === n)?.total ?? 0))} className="hover:text-primary">
                          <span className="text-muted-foreground">{n} </span>
                          <b className="text-foreground">{fmt(rows.find((r) => r.name === n)?.total ?? 0)}</b>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {tab === "poderes" && (
                <>
                  {list<Named>("abilities").map((a, i) => (
                    <ExpandCard
                      key={i}
                      title={a.name}
                      defaultOpen={isNew("abilities", i)}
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
                  ))}
                  {list<Named>("abilities").length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">Nenhum poder ainda.</p>}
                  <AddButton onClick={() => addItem("abilities")} label="Novo poder" />
                </>
              )}

              {tab === "magias" && (
                <>
                  {list<Ritual>("rituals").map((r, i) => (
                    <ExpandCard
                      key={i}
                      title={r.name}
                      chips={[r.circle ? `${r.circle}º círculo` : undefined, r.element, r.cost]}
                      defaultOpen={isNew("rituals", i)}
                      onRemove={() => removeItem("rituals", i)}
                      actions={
                        <button type="button" className="flex items-center gap-1 font-semibold text-foreground hover:text-primary" onClick={() => cast(r)}>
                          <Sparkles className="size-3.5" /> Lançar
                        </button>
                      }
                      editor={
                        <div className="grid grid-cols-3 gap-3">
                          <div className="col-span-3">
                            <TextField l="Magia" value={r.name} onChange={(v) => patchItem("rituals", i, { name: v })} />
                          </div>
                          <TextField l="Círculo" type="number" value={r.circle} onChange={(v) => patchItem("rituals", i, { circle: Number(v) || undefined })} />
                          <TextField l="Escola" value={r.element} onChange={(v) => patchItem("rituals", i, { element: v })} />
                          <TextField l="Custo (PM)" value={r.cost} onChange={(v) => patchItem("rituals", i, { cost: v })} />
                          <div className="col-span-3">
                            <TextField area l="Efeito" value={r.description} onChange={(v) => patchItem("rituals", i, { description: v })} />
                          </div>
                        </div>
                      }
                    >
                      <Prose text={r.description} />
                    </ExpandCard>
                  ))}
                  {list<Ritual>("rituals").length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">Nenhuma magia ainda.</p>}
                  <AddButton onClick={() => addItem("rituals", { circle: 1, cost: "1 PM" })} label="Nova magia" />
                </>
              )}

              {tab === "equip" && (
                <>
                  {list<Item>("inventory").map((it, i) => (
                    <ExpandCard
                      key={i}
                      title={it.quantity && it.quantity > 1 ? `${it.name} ×${it.quantity}` : it.name}
                      chips={[it.category, it.weight ? `${it.weight} esp.` : undefined]}
                      defaultOpen={isNew("inventory", i)}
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
                            <TextField area l="Descrição" value={it.notes} onChange={(v) => patchItem("inventory", i, { notes: v })} />
                          </div>
                        </div>
                      }
                    >
                      <Prose text={it.notes} />
                    </ExpandCard>
                  ))}
                  {list<Item>("inventory").length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">Nenhum equipamento ainda.</p>}
                  <AddButton onClick={() => addItem("inventory", { quantity: 1 })} label="Novo item" />
                </>
              )}
            </div>
          </Card>

          <Card title="PROFICIÊNCIAS">
            <Chips items={s.proficiencies ?? []} onChange={(v) => set({ proficiencies: v })} placeholder="+ proficiência (Enter)" empty="Nenhuma proficiência" />
          </Card>

          <div className="grid grid-cols-2 gap-5">
            <Card title="DESL.">
              <input className="w-full bg-transparent text-center font-display text-3xl font-bold text-foreground focus:outline-none" placeholder="9m" value={s.displacement ?? ""} onChange={(e) => set({ displacement: e.target.value })} aria-label="Deslocamento" />
            </Card>
            <Card title="TAMANHO">
              <select className="w-full bg-transparent text-center font-display text-2xl font-bold text-foreground focus:outline-none" value={s.size ?? "Médio"} onChange={(e) => set({ size: e.target.value })} aria-label="Tamanho">
                {["Minúsculo", "Pequeno", "Médio", "Grande", "Enorme", "Colossal"].map((t) => (
                  <option key={t} className="bg-card text-base">
                    {t}
                  </option>
                ))}
              </select>
            </Card>
          </div>
        </div>

        {/* ---------- Coluna direita ---------- */}
        <div className="space-y-5">
          <Card title="PERÍCIAS">
            <div className="mb-3 flex items-center gap-2 rounded-lg border border-white/10 bg-black/30 px-3 focus-within:border-primary/50">
              <Search className="size-3.5 text-muted-foreground" />
              <input className="w-full bg-transparent py-2 text-sm focus:outline-none" placeholder="Buscar perícia..." value={skillFilter} onChange={(e) => setSkillFilter(e.target.value)} />
            </div>
            <div className="mb-2 flex justify-center gap-5 text-[11px] text-muted-foreground">
              <span>
                ½ Nível: <b className="text-foreground">{fmt(half)}</b>
              </span>
              <span>
                Treino: <b className="text-foreground">{fmt(trainingBonus(s.level))}</b>
              </span>
            </div>
            <div className="grid grid-cols-[3rem_1fr_3rem_3.2rem] items-center gap-x-2 border-b border-border pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              <span className="text-center">Total</span>
              <span>Perícia</span>
              <span className="text-center">Treino</span>
              <span className="text-center">Outros</span>
            </div>
            <div>
              {visibleSkills.map((r, idx) => (
                <div key={r.name} className={`grid grid-cols-[3rem_1fr_3rem_3.2rem] items-center gap-x-2 py-1 text-[13px] ${idx % 2 ? "bg-white/[0.015]" : ""}`}>
                  <button
                    type="button"
                    onClick={() => setRoll(rollD20(r.name, r.total))}
                    className={`mx-auto w-10 rounded-md border py-0.5 text-center font-display font-bold transition-colors hover:border-primary hover:text-primary ${r.trained ? "border-primary/50 text-foreground" : "border-white/10 text-foreground/70"}`}
                    title={`Rolar ${r.name}`}
                  >
                    {r.total}
                  </button>
                  <span className={`truncate ${r.trained ? "font-medium text-foreground" : "text-foreground/70"}`}>
                    {r.name}
                    {r.trainedOnly ? "*" : ""} <span className="text-[11px] text-muted-foreground">({r.attr[0]}{r.attr.slice(1).toLowerCase()})</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => updateSkill(r.name, { trained: !r.trained })}
                    className={`mx-auto flex size-5 items-center justify-center rounded border transition-colors ${r.trained ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-400" : "border-white/15 text-transparent hover:border-white/30"}`}
                    aria-label={`${r.trained ? "Destreinar" : "Treinar"} ${r.name}`}
                  >
                    <Check className="size-3.5" />
                  </button>
                  <input
                    type="number"
                    aria-label={`Outros bônus em ${r.name}`}
                    className="w-full rounded-md border border-white/10 bg-black/30 px-1 py-0.5 text-center text-[11px] text-foreground focus:border-primary focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                    value={r.other}
                    onChange={(e) => updateSkill(r.name, { other: Number(e.target.value) })}
                  />
                </div>
              ))}
            </div>
            <p className="mt-3 text-[10px] italic text-muted-foreground">* Somente treinada. Clique no total para rolar.</p>
          </Card>

          <Card
            title="DIÁRIO"
            action={
              <button type="button" onClick={() => addItem("diary", { title: "Novo evento", date: new Date().toLocaleDateString("pt-BR") })} className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
                <Plus className="size-3.5" /> Evento
              </button>
            }
          >
            {list<DiaryEntry>("diary").length === 0 && <p className="text-sm text-muted-foreground">Registre aqui os acontecimentos das sessões.</p>}
            <ol className="relative space-y-3 border-l border-white/10 pl-5">
              {list<DiaryEntry>("diary").map((e, i) => (
                <li key={i} className="relative">
                  <span className="absolute -left-[26px] top-2 size-3 rounded-full border-2 border-primary bg-background" />
                  <div className="rounded-xl border border-border bg-black/20 p-3">
                    <div className="flex items-center gap-2">
                      <input className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-foreground focus:outline-none" value={e.title} onChange={(ev) => patchItem("diary", i, { title: ev.target.value })} aria-label="Título do evento" />
                      <input className="w-20 bg-transparent text-right text-[11px] text-muted-foreground focus:outline-none" value={e.date ?? ""} onChange={(ev) => patchItem("diary", i, { date: ev.target.value })} aria-label="Data" />
                      <button type="button" onClick={() => removeItem("diary", i)} className="text-muted-foreground hover:text-destructive" aria-label="Remover evento">
                        <X className="size-3.5" />
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      className="mt-1 w-full resize-y bg-transparent text-sm leading-relaxed text-foreground/85 placeholder:text-muted-foreground/60 focus:outline-none"
                      placeholder="O que aconteceu..."
                      value={e.text ?? ""}
                      onChange={(ev) => patchItem("diary", i, { text: ev.target.value })}
                    />
                  </div>
                </li>
              ))}
            </ol>
          </Card>

          <Card title="HISTÓRIA">
            <div className="space-y-4">
              <TextField area l="Aparência" value={s.appearance} onChange={(v) => set({ appearance: v })} />
              <TextField area l="Personalidade" value={s.personality} onChange={(v) => set({ personality: v })} />
              <TextField area l="Histórico" value={s.history} onChange={(v) => set({ history: v })} />
              <TextField area l="Anotações" value={s.notes} onChange={(v) => set({ notes: v })} />
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
