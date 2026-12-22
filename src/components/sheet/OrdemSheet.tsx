// Ficha de Ordem Paranormal no estilo do C.R.I.S.: 3 colunas (resumo/vitais, perícias, abas).
// Editável no lugar; quem chama cuida de salvar (a página salva automaticamente).
// Automações: poderes e itens em uso somam bônus (Defesa, DT, acerto, perícias...) sem mexer nos valores digitados.

import { useMemo, useState, type CSSProperties } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { kbCatalog, listKbBooks } from "@/lib/kb-catalog.functions";
import {
  bookShort,
  catalogOrigins,
  catalogTrails,
  type KbBookInfo,
  type KbCatalogEntry,
} from "@/lib/kb/catalog";
import {
  AlertTriangle,
  Backpack,
  BookOpen,
  Check,
  Pencil,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Dices,
  Flame,
  Plus,
  X,
  RotateCcw,
  Search,
  Shield,
  Sparkles,
  Swords,
  Zap,
} from "lucide-react";
import {
  OP_NEX_VALUES,
  attrSwaps,
  derivedStats,
  nexLevel,
  type Attack,
  type Item,
  type Named,
  type Ritual,
  type Sheet,
  type Skill,
} from "@/lib/sheets";
import { rollExpression, rollOrdemTest, type RollResult } from "@/lib/dice";
import { OP_SKILLS } from "@/lib/ordem/skills";
import {
  ALL_POWERS,
  CLASS_FEATURES,
  ORIGINS,
  OP_CLASS_NAMES,
  NEX0_CLASSES,
  isNex0Class,
  isSurvivor,
  PATENTS,
  RITUAL_COST,
  TRAILS,
} from "@/lib/ordem/compendium";
import { RITUALS } from "@/lib/ordem/rituals";
import { CATEGORY_LABEL, ITEMS } from "@/lib/ordem/items";
import { emitRoll, type RollEvent } from "@/lib/roll-events";
import { rollDamage as rollDamageExpr } from "@/lib/combat";
import {
  COVERS,
  GRIMOIRE_RITUALS,
  GrimoireBook,
  coverColors,
  findRitual,
  ritualFromBook,
} from "./Grimoire";
import { adoptCompendium, adoptablePowers } from "@/lib/ordem/adopt";
import { ritualModes, type RitualModeKey } from "@/lib/ordem/ritual-modes";
import {
  attackForWeapon,
  consumableRoll,
  gearKind,
  isConsumable,
  itemDisplayName,
  needsElement,
  asksElement,
  itemSlots,
  weaponEffect,
} from "@/lib/ordem/item-mods";
import { OP_SKILLS_LIST } from "@/lib/ordem/skills";
import {
  ABILITY_TAGS,
  ATTR_NAMES,
  MOD_TARGETS,
  type AbilityTag,
  type Element,
  type ModTarget,
} from "@/lib/ordem/types";

const targetLabel = (t: ModTarget) =>
  MOD_TARGETS.find((m) => m.key === t)?.label ?? t.replace(/^skill:|^attr:/, "");
import {
  ELEMENT_STYLE,
  asElement,
  combatWeapons,
  computeEffective,
  fold,
  modLabel,
  syncProgression,
  type Effective,
} from "@/lib/ordem/automation";
import {
  CompendiumPicker,
  ElementMultiSelect,
  DesconjuracaoMark,
  ElementChip,
  ElementIcon,
  ElementSelect,
  ModChips,
  ModsEditor,
  Toggle,
  UpgradeChips,
  UpgradesEditor,
  type PickerEntry,
} from "./OrdemParts";
import { CharacterAvatar } from "./CharacterAvatar";
import { DiceHex } from "./ThemeParts";

export { OP_SKILLS };

type Props = { s: Sheet; set: (patch: Partial<Sheet>) => void; readOnly?: boolean };

export const field =
  "w-full min-w-0 border-b border-white/15 bg-transparent px-0.5 py-1 text-sm text-foreground transition-colors placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none";
export const label = "text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground";

// ---------------- Perícias ----------------

const GRADES = [
  { key: "Destreinado", value: 0 },
  { key: "Treinado", value: 5 },
  { key: "Veterano", value: 10 },
  { key: "Expert", value: 15 },
];

function gradeValue(grade?: string) {
  const g = fold(grade ?? "");
  return GRADES.find((x) => fold(x.key) === g)?.value ?? 0;
}

/** Linha da tabela de perícias: dados salvos (se houver) + padrão do sistema + automações. */
function skillRows(skills: Skill[], eff: Effective) {
  const byName = new Map(skills.map((sk) => [fold(sk.name), sk]));
  const row = (
    name: string,
    attr: string,
    saved: Skill | undefined,
    extra: { trained?: boolean; load?: boolean } = {},
  ) => {
    const training = gradeValue(saved?.grade);
    const stored = saved?.bonus ?? training;
    const auto = eff.skillBonus(name);
    return {
      name,
      attr,
      ...extra,
      training,
      other: stored - training,
      stored,
      auto,
      total: stored + auto,
      grade: saved?.grade ?? "Destreinado",
    };
  };
  const rows = OP_SKILLS.map((base) => {
    const saved = byName.get(fold(base.name));
    return row(base.name, saved?.attribute?.toUpperCase() || base.attr, saved, {
      ...(base.trained ? { trained: true } : {}),
      ...(base.load ? { load: true } : {}),
    });
  });
  const known = new Set(OP_SKILLS.map((b) => fold(b.name)));
  for (const sk of skills)
    if (!known.has(fold(sk.name)))
      rows.push(row(sk.name, (sk.attribute ?? "INT").toUpperCase(), sk));
  return rows;
}

const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

// ---------------- Peças visuais ----------------

const ATTR_POS: Record<string, { x: number; y: number; label: string }> = {
  AGI: { x: 50, y: 13, label: "Agilidade" },
  INT: { x: 85, y: 39, label: "Intelecto" },
  VIG: { x: 72, y: 80, label: "Vigor" },
  PRE: { x: 28, y: 80, label: "Presença" },
  FOR: { x: 15, y: 39, label: "Força" },
};

function AttributeDiagram({
  s,
  set,
  eff,
  onRoll,
  readOnly,
}: Props & { eff: Effective; onRoll: (attr: string) => void }) {
  const keys = Object.keys(ATTR_POS);
  const [editing, setEditing] = useState(false);
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[300px] select-none">
      {!readOnly && (
        <button
          type="button"
          onClick={() => setEditing(!editing)}
          title={editing ? "Concluir edição" : "Editar atributos"}
          aria-label={editing ? "Concluir edição" : "Editar atributos"}
          className={`absolute -right-1 top-0 z-10 flex size-8 items-center justify-center rounded-full border transition-colors ${editing ? "border-primary bg-primary text-primary-foreground" : "border-white/15 bg-black/50 text-muted-foreground hover:border-primary/60 hover:text-foreground"}`}
        >
          {editing ? <Check className="size-4" /> : <Pencil className="size-3.5" />}
        </button>
      )}
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden>
        <defs>
          <radialGradient id="core" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="color-mix(in oklch, var(--primary) 25%, transparent)" />
            <stop offset="100%" stopColor="transparent" />
          </radialGradient>
        </defs>
        <circle
          cx="50"
          cy="50"
          r="30"
          fill="url(#core)"
          className="animate-pulse [animation-duration:4s]"
        />
        <polygon
          points={keys.map((k) => `${ATTR_POS[k]!.x},${ATTR_POS[k]!.y}`).join(" ")}
          fill="none"
          stroke="oklch(1 0 0 / 0.12)"
          strokeWidth="0.6"
        />
        {keys.map((k) => (
          <line
            key={k}
            x1="50"
            y1="50"
            x2={ATTR_POS[k]!.x}
            y2={ATTR_POS[k]!.y}
            stroke="color-mix(in oklch, var(--primary) 35%, transparent)"
            strokeWidth="0.5"
          />
        ))}
        <circle
          cx="50"
          cy="50"
          r="15"
          fill="oklch(0.13 0 0)"
          stroke="color-mix(in oklch, var(--primary) 70%, transparent)"
          strokeWidth="0.8"
        />
        <circle
          cx="50"
          cy="50"
          r="17.5"
          fill="none"
          stroke="oklch(1 0 0 / 0.1)"
          strokeWidth="0.4"
          strokeDasharray="1 1.5"
          className="origin-center animate-[spin_40s_linear_infinite]"
        />
      </svg>
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center font-display text-[11px] font-bold tracking-[0.16em] text-foreground">
        ATRIBUTOS
      </div>
      {keys.map((k) => {
        const p = ATTR_POS[k]!;
        const bonus = (eff.attributes[k] ?? 0) - (s.attributes[k] ?? 0);
        return (
          <div
            key={k}
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${p.x}%`, top: `${p.y}%` }}
          >
            <div
              role={editing ? undefined : "button"}
              tabIndex={editing ? undefined : 0}
              onClick={editing ? undefined : () => onRoll(k)}
              onKeyDown={(e) => !editing && e.key === "Enter" && onRoll(k)}
              title={editing ? p.label : `Rolar ${p.label}`}
              className={`group relative flex size-[74px] flex-col items-center justify-center rounded-full border bg-[oklch(0.14_0_0)] shadow-[0_0_0_4px_oklch(0.115_0_0)] transition-all ${editing ? "border-primary/60" : "cursor-pointer border-white/15 hover:scale-105 hover:border-primary/70 hover:shadow-[0_0_0_4px_oklch(0.115_0_0),0_0_18px_color-mix(in_oklch,var(--primary)_35%,transparent)] active:scale-95"}`}
            >
              {editing ? (
                <input
                  type="number"
                  autoFocus={k === "AGI"}
                  aria-label={p.label}
                  className="w-12 rounded bg-white/5 text-center font-display text-2xl font-bold leading-none text-foreground focus:outline-none focus:ring-1 focus:ring-primary [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                  value={s.attributes[k] ?? 0}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) =>
                    set({ attributes: { ...s.attributes, [k]: Number(e.target.value) } })
                  }
                  onKeyDown={(e) => e.key === "Enter" && setEditing(false)}
                />
              ) : (
                <span className="font-display text-2xl font-bold leading-none text-foreground">
                  {s.attributes[k] ?? 0}
                </span>
              )}
              <span className="mt-0.5 text-[9px] font-bold tracking-[0.14em] text-muted-foreground group-hover:text-primary">
                {k}
              </span>
              {bonus !== 0 && (
                <span
                  className="absolute -right-1 -top-1 rounded-full border border-primary/50 bg-primary/25 px-1.5 text-[10px] font-bold text-primary"
                  title="Bônus das automações"
                >
                  {signed(bonus)}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

type Pool = { current: number; max: number; temp?: number | undefined };

/**
 * Barra de recurso com setas (−5, −1, +1, +5) e valores editáveis.
 * Vida temporária aparece listrada depois da vida normal e é gasta primeiro.
 */
function ResourceBar({
  title,
  pool,
  bonus = 0,
  color,
  expected,
  allowTemp,
  onChange,
}: {
  title: string;
  pool: Pool;
  bonus?: number;
  color: string;
  expected?: number | null | undefined;
  allowTemp?: boolean;
  onChange: (p: Pool) => void;
}) {
  const [tempInput, setTempInput] = useState<string | null>(null);
  const max = pool.max + bonus;
  const temp = Math.max(0, pool.temp ?? 0);
  const total = max + temp;
  const pct = total > 0 ? Math.max(0, Math.min(100, (pool.current / total) * 100)) : 0;
  const tempPct = total > 0 ? Math.min(100 - pct, (temp / total) * 100) : 0;
  const bump = (d: number) => {
    if (d < 0 && temp > 0) {
      const fromTemp = Math.min(temp, -d);
      const rest = -d - fromTemp;
      onChange({
        ...pool,
        temp: temp - fromTemp || undefined,
        current: Math.max(0, pool.current - rest),
      });
      return;
    }
    onChange({ ...pool, current: Math.max(0, Math.min(max, pool.current + d)) });
  };
  const btn =
    "flex size-7 items-center justify-center rounded-md text-foreground/80 transition-colors hover:bg-white/10 hover:text-foreground";
  return (
    <div>
      <div className={`${label} mb-1.5 flex items-center justify-center gap-1.5`}>
        {title}
        {bonus !== 0 && (
          <span className="rounded bg-primary/15 px-1 text-[9px] text-primary">
            {signed(bonus)} auto
          </span>
        )}
        {temp > 0 && (
          <button
            type="button"
            onClick={() => onChange({ ...pool, temp: undefined })}
            className="rounded bg-white/10 px-1 text-[9px] normal-case tracking-normal text-foreground hover:bg-white/20"
            title="Remover vida temporária"
          >
            +{temp} temp ×
          </button>
        )}
        {expected != null && expected !== pool.max && (
          <button
            type="button"
            onClick={() =>
              onChange({
                ...pool,
                max: expected,
                current: pool.current >= pool.max ? expected : Math.min(pool.current, expected),
              })
            }
            className="rounded bg-amber-400/15 px-1 text-[9px] normal-case tracking-normal text-amber-200 hover:bg-amber-400/25"
            title="Usar o valor das regras para a classe e o NEX"
          >
            regras: {expected}
          </button>
        )}
        {allowTemp &&
          (tempInput === null ? (
            <button
              type="button"
              onClick={() => setTempInput("")}
              className="rounded px-1 text-[9px] normal-case tracking-normal text-muted-foreground hover:text-foreground"
              title="Adicionar vida temporária"
            >
              + temporária
            </button>
          ) : (
            <form
              className="flex items-center gap-1 normal-case tracking-normal"
              onSubmit={(e) => {
                e.preventDefault();
                const n = Number(tempInput) || 0;
                if (n > 0) onChange({ ...pool, temp: temp + n });
                setTempInput(null);
              }}
            >
              <input
                autoFocus
                inputMode="numeric"
                className="w-12 rounded border border-white/15 bg-black/50 px-1 text-[10px] text-foreground focus:outline-none"
                value={tempInput}
                onChange={(e) => setTempInput(e.target.value.replace(/\D/g, ""))}
                onBlur={() => setTimeout(() => setTempInput(null), 150)}
                placeholder="PV"
              />
              <button type="submit" className="text-[10px] text-primary">
                ok
              </button>
            </form>
          ))}
      </div>
      <div className="relative flex h-9 items-center overflow-hidden rounded-lg border border-white/10 bg-black/40">
        <div
          className="absolute inset-y-0 left-0 transition-[width] duration-500 ease-out"
          style={{ width: `${pct}%`, background: color }}
        />
        {tempPct > 0 && (
          <div
            className="absolute inset-y-0 transition-all duration-500 ease-out"
            style={{
              left: `${pct}%`,
              width: `${tempPct}%`,
              background: `repeating-linear-gradient(90deg, oklch(0.6 0.2 22 / 0.95) 0 5px, transparent 5px 8px)`,
              boxShadow: "inset 0 0 10px oklch(0.6 0.2 22 / 0.4)",
            }}
          />
        )}
        <div className="absolute inset-y-0 left-0 w-full bg-[linear-gradient(90deg,transparent,oklch(1_0_0/0.06),transparent)] bg-[length:200%_100%] animate-[shimmer_3s_linear_infinite]" />
        <div className="relative z-10 flex w-full items-center justify-between px-1">
          <div className="flex">
            <button
              type="button"
              className={btn}
              onClick={() => bump(-5)}
              aria-label={`${title} −5`}
            >
              <ChevronsLeft className="size-4" />
            </button>
            <button
              type="button"
              className={btn}
              onClick={() => bump(-1)}
              aria-label={`${title} −1`}
            >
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
              value={max}
              onChange={(e) => onChange({ ...pool, max: Number(e.target.value) - bonus })}
            />
            {temp > 0 && <span className="text-xs text-white/80">+{temp}</span>}
          </div>
          <div className="flex">
            <button
              type="button"
              className={btn}
              onClick={() => bump(1)}
              aria-label={`${title} +1`}
            >
              <ChevronRight className="size-4" />
            </button>
            <button
              type="button"
              className={btn}
              onClick={() => bump(5)}
              aria-label={`${title} +5`}
            >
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
  style,
  icon,
  headerRight,
  dim,
}: {
  title: string;
  chips?: (string | undefined | false)[];
  children?: React.ReactNode;
  editor: React.ReactNode;
  onRemove: () => void;
  actions?: React.ReactNode;
  defaultOpen?: boolean;
  style?: CSSProperties | undefined;
  icon?: React.ReactNode;
  headerRight?: React.ReactNode;
  dim?: boolean;
}) {
  const [open, setOpen] = useState(!!defaultOpen);
  const [editing, setEditing] = useState(!!defaultOpen && !title);
  return (
    <div
      style={style}
      className={`animate-rise rounded-xl border bg-card/70 transition-all duration-200 ${open ? "border-white/15 shadow-[0_8px_30px_-12px_oklch(0_0_0/0.8)]" : "border-border hover:-translate-y-px hover:border-white/20"} ${dim ? "opacity-60" : ""}`}
    >
      <div className="flex w-full items-center gap-3 px-4 py-3">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <ChevronDown
            className={`size-4 shrink-0 text-primary transition-transform duration-200 ${open ? "" : "-rotate-90"}`}
          />
          {icon}
          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">
            {title || "Sem nome"}
          </span>
          <span className="hidden shrink-0 gap-1.5 sm:flex">
            {chips
              ?.filter((c): c is string => !!c)
              .map((c) => (
                <span
                  key={c}
                  className="rounded-full border border-white/10 bg-black/30 px-2 py-0.5 text-[10px] font-medium text-muted-foreground"
                >
                  {c}
                </span>
              ))}
          </span>
        </button>
        {headerRight}
      </div>
      {open && (
        <div className="animate-rise border-t border-white/10 px-4 pb-4 pt-3">
          {editing ? editor : children}
          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
            {actions}
            <span className="flex-1" />
            <button
              type="button"
              onClick={onRemove}
              className="text-muted-foreground hover:text-destructive"
            >
              Remover
            </button>
            <button
              type="button"
              onClick={() => setEditing(!editing)}
              className="font-semibold text-primary hover:underline"
            >
              {editing ? "Concluir" : "Editar"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export const Prose = ({ text }: { text?: string | undefined }) =>
  text ? (
    <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/85">{text}</p>
  ) : (
    <p className="text-sm text-muted-foreground">Sem descrição.</p>
  );

export function TextField({
  l,
  value,
  onChange,
  area,
  type,
  list,
}: {
  l: string;
  value?: string | number | undefined;
  onChange: (v: string) => void;
  area?: boolean;
  type?: string;
  list?: string;
}) {
  return (
    <label className="block min-w-0">
      <span className={label}>{l}</span>
      {area ? (
        <textarea
          rows={3}
          className={`${field} max-h-[60vh] min-h-20 resize-y leading-relaxed [field-sizing:content]`}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          type={type ?? "text"}
          list={list}
          className={field}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </label>
  );
}

/**
 * Lista completa para escolher (sem filtrar pelo que já está escrito) e a opção
 * "Outra..." para digitar algo de outro livro ou suplemento.
 */
function ComboField({
  l,
  value,
  options,
  onChange,
  placeholder,
}: {
  l: string;
  value?: string | undefined;
  options: string[];
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const known = !value || options.some((o) => fold(o) === fold(value));
  const [custom, setCustom] = useState(!known);
  return (
    <label className="block min-w-0">
      <span className={label}>{l}</span>
      {custom ? (
        <span className="flex items-center gap-1">
          <input
            autoFocus={!value}
            className={field}
            value={value ?? ""}
            placeholder="Digite (outro livro/suplemento)"
            onChange={(e) => onChange(e.target.value)}
          />
          <button
            type="button"
            onClick={() => setCustom(false)}
            className="shrink-0 text-[10px] text-muted-foreground hover:text-foreground"
            title="Voltar para a lista"
          >
            lista
          </button>
        </span>
      ) : (
        <select
          className={`${field} cursor-pointer [&>option]:bg-card`}
          value={options.find((o) => fold(o) === fold(value ?? "")) ?? ""}
          onChange={(e) => {
            if (e.target.value === "__outro") {
              setCustom(true);
              return;
            }
            onChange(e.target.value);
          }}
        >
          <option value="">{placeholder ?? "—"}</option>
          {options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
          <option value="__outro">Outra (digitar)...</option>
        </select>
      )}
    </label>
  );
}

function SelectField({
  l,
  value,
  options,
  onChange,
}: {
  l: string;
  value?: string | undefined;
  options: { v: string; l: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <label className="block min-w-0">
      <span className={label}>{l}</span>
      <select
        className={`${field} [&>option]:bg-card`}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((o) => (
          <option key={o.v} value={o.v}>
            {o.l}
          </option>
        ))}
      </select>
    </label>
  );
}

const EXECUTIONS = ["livre", "movimento", "padrão", "completa", "reação"];
const ITEM_KINDS = ["Arma", "Munição", "Proteção", "Geral", "Item Amaldiçoado"];

function elementCardStyle(el?: string): CSSProperties | undefined {
  const e = asElement(el);
  if (!e) return undefined;
  const st = ELEMENT_STYLE[e];
  return { background: st.bg, borderColor: st.border };
}

/** Custo em PE de um ritual: o informado na ficha ou o padrão do círculo. */
function ritualBaseCost(r: Ritual) {
  const n = Number.parseInt(String(r.cost ?? "").replace(/\D+/g, ""), 10);
  return Number.isFinite(n) && n > 0 ? n : (RITUAL_COST[r.circle ?? 1] ?? 1);
}

/** Primeiro dado de uma expressão "1d6/1d8" (armas com dano alternativo). */
const firstDamage = (d?: string) => (d ?? "").split("/")[0]!.trim();

// ---------------- Ficha ----------------

type Tab = "combate" | "habilidades" | "rituais" | "inventario" | "descricao";
type Picker = "poderes" | "rituais" | "itens" | null;

export function OrdemSheet({ s, set, readOnly }: Props) {
  const [tab, setTab] = useState<Tab>("combate");
  const [filter, setFilter] = useState("");
  const [roll, setRoll] = useState<(RollResult & { crit?: boolean }) | null>(null);
  const [rollKey, setRollKey] = useState(0);
  const [freeRoll, setFreeRoll] = useState("");
  const [picker, setPicker] = useState<Picker>(null);
  const [grimoireAt, setGrimoireAt] = useState<number | null>(null);
  const [newIndex, setNewIndex] = useState<{ key: string; i: number } | null>(null);
  // ---- livros ligados (suplementos da base de conhecimento) ----
  const listBooks = useServerFn(listKbBooks);
  const getCatalog = useServerFn(kbCatalog);
  const enabledBooks = useMemo(() => [...(s.books ?? [])].sort(), [s.books]);
  const { data: kbBooksData } = useQuery({
    queryKey: ["kb", "books"],
    queryFn: () => listBooks(),
    staleTime: 10 * 60_000,
    retry: false,
    enabled: !readOnly,
  });
  const kbBooks: KbBookInfo[] = kbBooksData?.books ?? [];
  const { data: catalogData } = useQuery({
    queryKey: ["kb", "catalog", enabledBooks.join(",")],
    queryFn: () => getCatalog({ data: { books: enabledBooks } }),
    enabled: enabledBooks.length > 0 && !readOnly,
    staleTime: 10 * 60_000,
    retry: false,
  });
  const kbEntries: KbCatalogEntry[] = useMemo(() => catalogData?.entries ?? [], [catalogData]);
  const kbById = useMemo(() => new Map(kbEntries.map((e) => [e.id, e])), [kbEntries]);
  const kbExtra = useMemo(
    () => ({ trails: catalogTrails(kbEntries), origins: catalogOrigins(kbEntries) }),
    [kbEntries],
  );
  const toggleBook = (slug: string) =>
    set({
      books: enabledBooks.includes(slug)
        ? enabledBooks.filter((b) => b !== slug)
        : [...enabledBooks, slug],
    });
  const eff = useMemo(() => computeEffective(s), [s]);
  const d = useMemo(() => derivedStats({ ...s, attributes: eff.attributes }), [s, eff]);
  /** valores das regras com os atributos digitados (sem bônus de itens), para PV/PE/SAN */
  const dBase = useMemo(() => derivedStats(s), [s]);
  const rows = useMemo(() => skillRows(s.skills, eff), [s.skills, eff]);
  const automation = s.automation !== false;
  const swaps = useMemo(() => attrSwaps(s), [s]);
  const PRE = eff.attributes[swaps.dt] ?? 0;
  const peTurn = (d.peLimit ?? 0) + eff.get("peTurn");
  const ritualDC = 10 + (d.peLimit ?? 0) + PRE + eff.get("dt");
  const defense = s.defense + eff.get("defense");
  /** PV/PE a mais quando itens/poderes aumentam Vigor ou Presença (automação). */
  const autoGain = (withMods: number | null, typed: number | null) =>
    s.kind === "character" && automation && withMods !== null && typed !== null
      ? withMods - typed
      : 0;

  const pe = s.pe ?? { current: 0, max: 0 };
  const san = s.san ?? { current: 0, max: 0 };

  const show = (r: RollResult & { crit?: boolean }, extra?: Partial<RollEvent>) => {
    setRoll(r);
    setRollKey((k) => k + 1);
    const kept = /\] → (\d+)/.exec(r.detail)?.[1];
    emitRoll({
      title: r.label,
      total: r.total,
      crit: r.crit,
      detail: r.detail,
      skin: s.diceSkin,
      d20: /d20/.test(r.label) && kept ? Number(kept) : undefined,
      ...extra,
    });
  };

  /** Atualiza e, com automação ligada, completa poderes de classe/trilha/origem do NEX atual. */
  function upd(input: Partial<Sheet>) {
    const patch: Partial<Sheet> = { ...input };
    // pessoa comum (Mundano/Sobrevivente) é NEX 0%; ao virar agente, começa no NEX 5%
    if (patch.className !== undefined && patch.className !== s.className) {
      if (isNex0Class(patch.className)) {
        patch.level = 0;
        if (isSurvivor(patch.className) && !s.stage) patch.stage = 1;
      } else if (isNex0Class(s.className) && s.level === 0) patch.level = 5;
    }
    const merged = { ...s, ...patch };
    const sync = syncProgression(merged, kbExtra);
    const out: Partial<Sheet> = sync ? { ...patch, ...sync } : { ...patch };
    // PV, PE e SAN acompanham classe, NEX, Vigor e Presença (personagens, com automação ligada)
    if (automation && s.kind === "character") {
      const before = derivedStats(s);
      const after = derivedStats({ ...merged, ...out });
      const follow = (key: "pv" | "pe" | "san", oldExp: number | null, newExp: number | null) => {
        const pool = (out[key] as Sheet["pv"] | undefined) ?? s[key];
        if (!pool || newExp === null || oldExp === newExp) return;
        const full = pool.current >= pool.max;
        const diff = newExp - (oldExp ?? pool.max);
        const max = oldExp !== null && pool.max !== oldExp ? pool.max + diff : newExp;
        out[key] = {
          ...pool,
          max,
          current: full ? max : Math.max(0, Math.min(max, pool.current + Math.max(0, diff))),
        };
      };
      follow("pv", before.pv, after.pv);
      follow("pe", before.pe, after.pe);
      follow("san", before.san, after.san);
    }
    // Sem classe reconhecida (ou NPC): cada ponto de Vigor/Presença vale 1 PV/PE por nível de NEX
    if (automation && s.kind !== "creature" && patch.attributes) {
      const lvl = nexLevel(merged.level);
      const swBefore = attrSwaps(s);
      const swAfter = attrSwaps({ ...merged, ...out });
      const shift = (key: "pv" | "pe", oldAttr: string, newAttr: string) => {
        if (s.kind === "character" && derivedStats(s)[key] !== null) return;
        const pool = (out[key] as Sheet["pv"] | undefined) ?? s[key];
        const diff = ((patch.attributes?.[newAttr] ?? 0) - (s.attributes[oldAttr] ?? 0)) * lvl;
        if (!pool || !diff) return;
        const full = pool.current >= pool.max;
        const max = Math.max(0, pool.max + diff);
        out[key] = {
          ...pool,
          max,
          current: full ? max : Math.max(0, Math.min(max, pool.current + Math.max(0, diff))),
        };
      };
      shift("pv", swBefore.pv, swAfter.pv);
      shift("pe", swBefore.pe, swAfter.pe);
    }
    set(out);
  }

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

  /** Perícias do poder de origem: escolher treina a perícia; tirar volta a destreinada. */
  function setOriginSkills(i: number, next: string[], added?: string, removed?: string) {
    let skills = s.skills;
    const train = (name: string, grade: string) => {
      const row = rows.find((r) => fold(r.name) === fold(name));
      const other = row?.other ?? 0;
      const rest = skills.filter((sk) => fold(sk.name) !== fold(name));
      const keep = gradeValue(grade) > 0 || other !== 0;
      skills = keep
        ? [
            ...rest,
            {
              name: row?.name ?? name,
              ...(row?.attr ? { attribute: row.attr } : {}),
              grade,
              bonus: gradeValue(grade) + other,
            },
          ]
        : rest;
    };
    if (added) {
      const row = rows.find((r) => fold(r.name) === fold(added));
      if (!row || gradeValue(row.grade) === 0) train(added, "Treinado");
    }
    if (removed) {
      const row = rows.find((r) => fold(r.name) === fold(removed));
      if (row && fold(row.grade ?? "") === "treinado") train(removed, "Destreinado");
    }
    set({
      skills,
      abilities: s.abilities.map((x, j) =>
        j === i ? { ...x, skills: next.length ? next : undefined } : x,
      ) as Named[],
    });
  }

  const rollSkill = (name: string, attr: string, bonus: number) =>
    show(rollOrdemTest(name, eff.attributes[attr] ?? 0, bonus));

  const listOf = <K extends "abilities" | "rituals" | "attacks" | "inventory">(k: K) =>
    s[k] as Sheet[K];
  function patchItem<K extends "abilities" | "rituals" | "attacks" | "inventory">(
    k: K,
    i: number,
    patch: Record<string, unknown>,
  ) {
    set({
      [k]: (s[k] as unknown[]).map((x, j) => (j === i ? { ...(x as object), ...patch } : x)),
    } as Partial<Sheet>);
  }
  function removeItem(k: "abilities" | "rituals" | "attacks" | "inventory", i: number) {
    set({ [k]: (s[k] as unknown[]).filter((_, j) => j !== i) } as Partial<Sheet>);
  }
  /** Gasta uma unidade de um consumível; acabou, o item sai do inventário. */
  function useItem(i: number) {
    const it = s.inventory[i];
    if (!it) return;
    const left = Math.max(0, (it.quantity ?? 1) - 1);
    set({
      inventory: left
        ? s.inventory.map((x, j) => (j === i ? { ...x, quantity: left } : x))
        : s.inventory.filter((_, j) => j !== i),
    });
    const dice = consumableRoll(it);
    const label = `Usou ${it.name} — ${left ? `restam ${left}` : "acabou"}`;
    show(dice ? rollExpression(dice, label) : { label, detail: "", total: null });
  }
  const hasAttack = (name: string) => s.attacks.some((a) => fold(a.name) === fold(name));
  /** Arma marcada vai para a aba Combate; desmarcada sai de lá (o ataque fica guardado no item). */
  function toggleWeapon(i: number, on: boolean) {
    const it = s.inventory[i]!;
    const existing = s.attacks.find((a) => fold(a.name) === fold(it.name));
    if (on) {
      const { stash, ...rest } = it;
      set({
        inventory: s.inventory.map((x, j) =>
          j === i ? { ...rest, equipped: undefined } : x,
        ) as Item[],
        attacks: existing ? s.attacks : [...s.attacks, stash ?? attackForWeapon(it.name)],
      });
    } else {
      set({
        inventory: s.inventory.map((x, j) =>
          j === i ? { ...x, equipped: false, ...(existing ? { stash: existing } : {}) } : x,
        ),
        attacks: s.attacks.filter((a) => a !== existing),
      });
    }
  }
  function addItem(
    k: "abilities" | "rituals" | "attacks" | "inventory",
    base: Record<string, unknown> = {},
  ) {
    setNewIndex({ key: k, i: (s[k] as unknown[]).length });
    set({ [k]: [...(s[k] as unknown[]), { name: "", ...base }] } as Partial<Sheet>);
    setFilter("");
  }
  const matches = (t: string) => !filter || fold(t).includes(fold(filter));

  function cast(r: Ritual, version?: "discente" | "verdadeiro") {
    const modes = ritualModes(r);
    const mode = modes.find((m) => m.key === (version ?? "normal"));
    const extra = version ? (mode?.extra ?? 0) : 0;
    const cost = Math.max(0, ritualBaseCost(r) + extra + eff.get("ritualCost"));
    if (cost > peTurn && peTurn > 0) {
      show({
        label: `${r.name}: custa ${cost} PE, acima do seu limite por turno (${peTurn}).`,
        detail: "",
        total: null,
      });
      return;
    }
    const idx = s.rituals.indexOf(r);
    const patch: Partial<Sheet> = { pe: { ...pe, current: Math.max(0, pe.current - cost) } };
    if (r.mods?.length && idx >= 0 && r.active !== true)
      patch.rituals = s.rituals.map((x, j) => (j === idx ? { ...x, active: true } : x));
    const vName =
      version === "discente" ? " (Discente)" : version === "verdadeiro" ? " (Verdadeiro)" : "";
    const dmg = mode?.damage || modes[0]?.damage;
    const condition = (version && mode?.text) || r.condition;
    const head = `${r.name}${vName} — −${cost} PE · DT ${ritualDC}${r.resistance ? ` (${r.resistance})` : ""}`;
    if (r.grantsTemp && dmg) {
      const res = rollExpression(dmg.replace(/\s+/g, ""), `${head} → vida temporária`);
      if (res.total !== null) patch.pv = { ...s.pv, temp: (s.pv.temp ?? 0) + res.total };
      set(patch);
      show(res);
      return;
    }
    set(patch);
    show(
      dmg
        ? rollExpression(dmg.replace(/\s+/g, ""), head)
        : { label: head, detail: condition ?? "Ritual conjurado.", total: null },
    );
  }

  /** Item do inventário com o mesmo nome da arma (onde ficam as modificações dela). */
  const invWeapon = (a: Attack) => s.inventory.find((it) => fold(it.name) === fold(a.name));
  /** Modificações e maldições que valem para este ataque. */
  const weaponUps = (a: Attack) => {
    const all = [...(a.upgrades ?? []), ...(invWeapon(a)?.upgrades ?? [])];
    return all.filter((u, i) => all.findIndex((x) => x.name === u.name && x.kind === u.kind) === i);
  };

  /** Margem de ameaça da arma: "19", "19/x3" ou "x3" (20); automação e modificações somam. */
  function critInfo(a: Attack) {
    const w = weaponEffect(weaponUps(a));
    const m = /^\s*(\d+)/.exec(a.critical ?? "");
    const baseRange = 21 - (m ? Number(m[1]) : 20);
    const margin = Math.max(
      2,
      21 - (w.doubleMargin ? baseRange * 2 : baseRange) - eff.get("critMargin") - w.critMargin,
    );
    const mult = Math.max(
      2,
      Number(/x\s*(\d+)/i.exec(a.critical ?? "")?.[1] ?? 2) + eff.get("critMult") + w.critMult,
    );
    return { w, margin, mult };
  }

  /** Expressão de dano da arma e o total (no crítico, os dados são multiplicados: 1d8 x3 → 3d8). */
  function damageOf(a: Attack, crit: boolean) {
    const { w, mult } = critInfo(a);
    const base = firstDamage(a.damage);
    const attrDmg = a.damageAttr ? (eff.attributes[a.damageAttr] ?? 0) : 0;
    const flat = eff.get("damage") + w.damage + attrDmg + (a.damageBonus ?? 0);
    const dice = /^(\d+)d(\d+)(.*)$/.exec(base);
    let expr = dice ? `${Number(dice[1]) + (w.extraDie ? 1 : 0)}d${dice[2]}${dice[3]}` : base;
    // dados extras de maldições: os que não multiplicam entram depois
    const fixedExtra: string[] = [];
    for (const x of w.extra) x.mult ? (expr += `+${x.dice}`) : fixedExtra.push(x.dice);
    const flatStr = flat ? (flat > 0 ? `+${flat}` : `${flat}`) : "";
    const main = crit ? rollDamageExpr(expr, mult) : rollDamageExpr(expr, 1);
    const rest =
      fixedExtra.length || flat
        ? rollDamageExpr(`${fixedExtra.join("+") || "0"}${flatStr}`, 1)
        : null;
    const total = main.total + (rest?.total ?? 0);
    const attrTxt = [
      attrDmg ? `${a.damageAttr} ${signed(attrDmg)}` : "",
      a.damageBonus ? `bônus ${signed(a.damageBonus)}` : "",
    ]
      .filter(Boolean)
      .join(", ");
    const detail = `${expr}${crit ? ` ×${mult}` : ""} → [${main.dice.join(", ")}]${rest && rest.total ? ` + ${rest.total}${attrTxt ? ` (${attrTxt})` : ""}` : ""}`;
    return { total, detail, mult };
  }

  /**
   * Teste do ataque: perícia escrita ("Luta", "Pontaria +2"), atributo ("FOR") ou, vazio,
   * Luta (corpo a corpo) / Pontaria (com alcance). Rola tantos d20 quanto o atributo.
   */
  function attackTest(a: Attack): { label: string; attr: number; bonus: number; expr?: string } {
    const raw = (a.test ?? "").trim();
    const extra = a.attackBonus ?? 0;
    if (/\d*d\d+/i.test(raw)) return { label: raw, attr: 0, bonus: 0, expr: raw };
    let textBonus = 0;
    const name = raw
      .replace(/([+-])\s*(\d+)/g, (_, sg: string, n: string) => {
        textBonus += (sg === "-" ? -1 : 1) * Number(n);
        return " ";
      })
      .trim();
    const pick = name || (a.range && a.range !== "—" ? "Pontaria" : "Luta");
    const sk =
      rows.find((r) => fold(r.name) === fold(pick)) ??
      rows.find((r) => fold(pick).includes(fold(r.name)));
    if (sk)
      return {
        label: sk.name,
        attr: eff.attributes[sk.attr] ?? 0,
        bonus: sk.total + textBonus + extra,
      };
    const key = Object.keys(ATTR_NAMES).find(
      (k) => fold(k) === fold(pick) || fold(ATTR_NAMES[k] ?? "") === fold(pick),
    );
    return {
      label: key ? (ATTR_NAMES[key] ?? key) : pick,
      attr: key ? (eff.attributes[key] ?? 0) : 1,
      bonus: textBonus + extra,
    };
  }

  /** Resumo do teste de ataque: "4d20 Luta +7". */
  function attackSummary(a: Attack) {
    const t = attackTest(a);
    if (t.expr) return t.expr;
    const b = t.bonus + eff.get("attack") + weaponEffect(weaponUps(a)).attack;
    return `${t.attr > 0 ? t.attr : 2}d20 ${t.label}${b ? ` ${signed(b)}` : ""}`;
  }

  /** Ataque completo: rola o teste e o dano juntos; na margem de ameaça o dano já sai crítico. */
  function attack(a: Attack) {
    const { w, margin } = critInfo(a);
    const t = attackTest(a);
    const bonus = t.bonus + eff.get("attack") + w.attack;
    const res = t.expr
      ? rollExpression(t.expr, a.name)
      : rollOrdemTest(`${a.name} (${t.label})`, t.attr, bonus);
    const kept = Number(
      /\] → (\d+)/.exec(res.detail)?.[1] ?? /d20\[(\d+)/.exec(res.detail)?.[1] ?? 0,
    );
    const crit = kept >= margin;
    const dmg = a.damage ? damageOf(a, crit) : null;
    show(
      {
        ...res,
        crit,
        label: `${res.label}${crit ? " · CRÍTICO" : ""}`,
        detail: `${res.detail}${dmg ? `  ·  Dano ${dmg.total}${crit ? ` (crítico x${dmg.mult})` : ""}: ${dmg.detail}` : ""}`,
      },
      { title: a.name, attack: res.total, damage: dmg?.total, d20: kept || undefined },
    );
  }

  function rollDamage(a: Attack, crit = false) {
    const dmg = damageOf(a, crit);
    show(
      {
        label: `Dano${crit ? ` crítico (x${dmg.mult})` : ""} — ${a.name}`,
        detail: dmg.detail,
        total: dmg.total,
        crit,
      },
      { title: `${a.name} — dano`, damage: dmg.total, total: undefined },
    );
  }

  // ---- compêndio ----
  const ownedPowers = useMemo(() => new Set(s.abilities.map((a) => fold(a.name))), [s.abilities]);
  const ownedRituals = useMemo(() => new Set(s.rituals.map((a) => fold(a.name))), [s.rituals]);
  const ownedItems = useMemo(() => new Set(s.inventory.map((a) => fold(a.name))), [s.inventory]);

  /** Poderes do livro: por classe (habilidades, poderes e cada trilha), origens e paranormais. */
  const powerEntries: PickerEntry[] = useMemo(() => {
    const out: PickerEntry[] = [];
    const extra = (p: (typeof ALL_POWERS)[number]) => [p.mods?.length ? "automático" : undefined];
    for (const cls of [...OP_CLASS_NAMES, ...NEX0_CLASSES]) {
      const step = (n: number) => (cls === "Sobrevivente" ? `Estágio ${n}` : `NEX ${n}%`);
      (CLASS_FEATURES[cls] ?? []).forEach((f, j) =>
        out.push({
          key: `f:${cls}:${j}`,
          name: f.name,
          group: cls,
          sub: "Habilidades de classe",
          subtitle: step(f.nex),
          summary: f.summary,
        }),
      );
      ALL_POWERS.forEach((p, i) => {
        if (p.tag !== "Classe" || p.className !== cls) return;
        out.push({
          key: String(i),
          name: p.name,
          group: cls,
          sub: "Poderes de classe",
          subtitle: p.prereq ? `Pré-requisito: ${p.prereq}` : undefined,
          summary: p.summary,
          element: p.element,
          chips: extra(p),
        });
      });
      for (const tr of TRAILS.filter((x) => x.className === cls))
        for (const tp of tr.powers) {
          const i = ALL_POWERS.findIndex((p) => p.tag === "Trilha" && p.name === tp.name);
          if (i < 0) continue;
          out.push({
            key: String(i),
            name: tp.name,
            group: cls,
            sub: `Trilha: ${tr.name}`,
            subtitle: `${tr.name} · ${step(tp.nex)}`,
            summary: tp.summary,
            chips: extra(ALL_POWERS[i]!),
          });
        }
    }
    ALL_POWERS.forEach((p, i) => {
      if (p.tag === "Origem") {
        const o = ORIGINS.find((x) => x.power.name === p.name);
        out.push({
          key: String(i),
          name: p.name,
          group: "Origens",
          subtitle: o
            ? `Origem: ${o.name}${o.skills.length ? ` · perícias: ${o.skills.join(" e ")}` : ""}`
            : undefined,
          summary: o?.power.summary ?? p.summary,
          chips: extra(p),
        });
      } else if (p.tag === "Paranormal")
        out.push({
          key: String(i),
          name: p.name,
          group: "Poderes paranormais",
          subtitle: p.prereq ? `Pré-requisito: ${p.prereq}` : undefined,
          summary: p.summary,
          element: p.element,
          chips: extra(p),
        });
      else if (p.tag === "Geral" || (p.tag === "Classe" && !p.className))
        out.push({
          key: String(i),
          name: p.name,
          group: "Gerais",
          summary: p.summary,
          element: p.element,
          chips: extra(p),
        });
    });
    return out;
  }, []);
  const ritualEntries: PickerEntry[] = useMemo(
    () =>
      RITUALS.map((r, i) => ({
        key: String(i),
        name: r.name,
        group: `${r.circle}º círculo`,
        subtitle: [r.elements.join(" / "), r.execution, r.range, r.duration]
          .filter(Boolean)
          .join(" · "),
        summary: r.summary,
        element: r.elements[0],
        chips: [`${RITUAL_COST[r.circle]} PE`, r.damage],
      })),
    [],
  );
  const itemEntries: PickerEntry[] = useMemo(
    () =>
      ITEMS.map((it, i) => ({
        key: String(i),
        name: it.name,
        group:
          it.kind === "Amaldiçoado"
            ? "Amaldiçoados"
            : it.kind === "Modificação"
              ? "Modificações"
              : it.kind === "Arma"
                ? "Armas"
                : it.kind === "Proteção"
                  ? "Proteções"
                  : it.kind === "Munição"
                    ? "Munições"
                    : "Gerais",
        subtitle: [it.group, `Categoria ${CATEGORY_LABEL[it.category]}`, `${it.spaces} esp.`]
          .filter(Boolean)
          .join(" · "),
        summary: it.damage
          ? `Dano ${it.damage} · Crítico ${it.critical} · Alcance ${it.range} · Tipo ${it.damageType}`
          : it.summary,
        element: it.element,
      })).filter((_, i) => {
        // modificações e maldições agora são aplicadas dentro de cada item
        const it = ITEMS[i]!;
        return it.kind !== "Modificação" && !it.name.startsWith("Maldição:");
      }),
    [],
  );

  // ---- conteúdo dos livros ligados nos seletores (o que já está no livro base fica de fora) ----
  const kbClassOf = (e: KbCatalogEntry) => {
    const c = typeof e.data["class"] === "string" ? (e.data["class"] as string) : "";
    return (
      OP_CLASS_NAMES.find((n) => fold(n) === fold(c)) ??
      OP_CLASS_NAMES.find((n) => fold(`${e.subcategory ?? ""}`).includes(fold(n)))
    );
  };
  const kbChips = (e: KbCatalogEntry, ...more: (string | null | undefined)[]) => [
    bookShort(e.bookTitle),
    ...more.map((x) => x ?? undefined),
  ];
  const kbSummary = (e: KbCatalogEntry) => e.text.replace(/\s+/g, " ").slice(0, 320);
  const kbPowerEntries: PickerEntry[] = useMemo(() => {
    const base = new Set(powerEntries.map((e) => fold(e.name)));
    const out: PickerEntry[] = [];
    for (const e of kbEntries) {
      const trail = typeof e.data["trail"] === "string" ? (e.data["trail"] as string) : null;
      const cls = kbClassOf(e);
      if (e.category === "origem") {
        const o = kbExtra.origins.find((x) => x.name === e.name);
        if (!o || base.has(fold(o.power.name))) continue;
        out.push({
          key: `kb:${e.id}`,
          name: o.power.name,
          group: "Origens",
          subtitle: `Origem: ${o.name}${o.skills.length ? ` · perícias: ${o.skills.join(" e ")}` : ""}`,
          summary: o.power.summary.slice(0, 320),
          chips: kbChips(e),
        });
        continue;
      }
      if (!["poder", "habilidade"].includes(e.category) || base.has(fold(e.name))) continue;
      const paranormal = e.data["paranormal"] === true || /paranormal/i.test(e.subcategory ?? "");
      const group = trail
        ? (cls ?? "Gerais")
        : paranormal
          ? "Poderes paranormais"
          : (cls ?? "Gerais");
      out.push({
        key: `kb:${e.id}`,
        name: e.name,
        group,
        sub: trail
          ? `Trilha: ${trail}`
          : group === cls
            ? e.category === "habilidade"
              ? "Habilidades de classe"
              : "Poderes de classe"
            : undefined,
        subtitle: trail
          ? `${trail} · ${e.requirements ?? ""}`
          : e.requirements
            ? `Pré-requisito: ${e.requirements}`
            : undefined,
        summary: kbSummary(e),
        chips: kbChips(e, e.cost),
      });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kbEntries, kbExtra, powerEntries]);
  const kbRitualEntries: PickerEntry[] = useMemo(() => {
    const base = new Set(RITUALS.map((r) => fold(r.name)));
    return kbEntries
      .filter((e) => e.category === "ritual" && !base.has(fold(e.name)))
      .map((e) => ({
        key: `kb:${e.id}`,
        name: e.name,
        group: e.circle ? `${e.circle}º círculo` : "Outros",
        subtitle: [e.element, e.execution, e.range, e.duration].filter(Boolean).join(" · "),
        summary: kbSummary(e),
        element: asElement(e.element?.split(" / ")[0]),
        chips: kbChips(e, e.circle ? `${RITUAL_COST[e.circle]} PE` : null, e.damage),
      }));
  }, [kbEntries]);
  const KB_ITEM_GROUP: Record<string, string> = {
    arma: "Armas",
    municao: "Munições",
    protecao: "Proteções",
    maldicao: "Amaldiçoados",
    item_paranormal: "Amaldiçoados",
    item: "Gerais",
    acessorio: "Gerais",
  };
  const kbItemEntries: PickerEntry[] = useMemo(() => {
    const base = new Set(ITEMS.map((i) => fold(i.name)));
    return kbEntries
      .filter((e) => KB_ITEM_GROUP[e.category] && !base.has(fold(e.name)))
      .map((e) => ({
        key: `kb:${e.id}`,
        name: e.name,
        group: KB_ITEM_GROUP[e.category]!,
        subtitle: [
          e.subcategory,
          e.itemCategory != null ? `Categoria ${CATEGORY_LABEL[e.itemCategory]}` : null,
          e.spaces != null ? `${e.spaces} esp.` : null,
        ]
          .filter(Boolean)
          .join(" · "),
        summary: e.damage
          ? `Dano ${e.damage}${e.critical ? ` · Crítico ${e.critical}` : ""}${e.range ? ` · Alcance ${e.range}` : ""} — ${kbSummary(e)}`
          : kbSummary(e),
        element: asElement(e.element?.split(" / ")[0]),
        chips: kbChips(e),
      }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kbEntries]);

  /** Escolheu algo de um livro ligado. */
  function pickKb(e: KbCatalogEntry) {
    const source = `${e.bookTitle}${e.page != null ? `, p. ${e.page}` : ""}`;
    if (e.category === "origem") {
      upd({ origin: e.name });
      return;
    }
    if (e.category === "poder" || e.category === "habilidade") {
      if (ownedPowers.has(fold(e.name))) return;
      const trail = typeof e.data["trail"] === "string" ? (e.data["trail"] as string) : null;
      const paranormal = e.data["paranormal"] === true || /paranormal/i.test(e.subcategory ?? "");
      const tag: AbilityTag = trail
        ? "Trilha"
        : paranormal
          ? "Paranormal"
          : kbClassOf(e)
            ? "Classe"
            : "Geral";
      upd({
        ...(trail && !s.trail ? { trail } : {}),
        abilities: [
          ...s.abilities,
          {
            name: e.name,
            description: e.text,
            tag,
            source: trail ? `Trilha: ${trail}` : source,
            ...(e.cost ? { cost: e.cost } : {}),
            ...(asElement(e.element ?? undefined)
              ? { element: asElement(e.element ?? undefined)! }
              : {}),
          },
        ],
      });
      return;
    }
    if (e.category === "ritual") {
      if (ownedRituals.has(fold(e.name))) return;
      const ritual: Ritual = {
        name: e.name,
        description: e.text,
        ...(e.circle ? { circle: e.circle, cost: `${RITUAL_COST[e.circle]} PE` } : {}),
        ...(e.element ? { element: e.element.split(" / ")[0]! } : {}),
        ...(e.execution ? { execution: e.execution } : {}),
        ...(e.range ? { range: e.range } : {}),
        ...(e.target ? { target: e.target } : {}),
        ...(e.duration ? { duration: e.duration } : {}),
        ...(e.resistance ? { resistance: e.resistance } : {}),
        ...(e.damage ? { damage: e.damage } : {}),
      };
      set({ rituals: [...s.rituals, ritual] });
      return;
    }
    const kind =
      e.category === "arma"
        ? "Arma"
        : e.category === "protecao"
          ? "Proteção"
          : e.category === "municao"
            ? "Munição"
            : e.category === "maldicao" || e.category === "item_paranormal"
              ? "Item Amaldiçoado"
              : "Geral";
    const item: Item = {
      name: e.name,
      quantity: 1,
      ...(e.spaces != null ? { weight: e.spaces } : {}),
      ...(e.itemCategory != null ? { itemCategory: e.itemCategory } : {}),
      category: kind,
      notes: `${e.text}\n\n(${source})`,
      ...(asElement(e.element?.split(" / ")[0])
        ? { element: asElement(e.element?.split(" / ")[0])! }
        : {}),
    };
    if (isConsumable(item)) item.consumable = true;
    const patch: Partial<Sheet> = { inventory: [...s.inventory, item] };
    if (e.category === "arma" && e.damage) {
      const ranged = !!e.range && e.range !== "—";
      patch.attacks = [
        ...s.attacks,
        {
          name: e.name,
          test: ranged ? "Pontaria" : "Luta",
          damage: e.damage
            .split(/[;,]/)[0]!
            .replace(/\s+[a-zà-ú]+$/i, "")
            .trim(),
          critical: e.critical ?? "",
          ...(ranged ? { range: e.range! } : {}),
        },
      ];
    }
    set(patch);
  }

  function pickPower(key: string) {
    if (key.startsWith("kb:")) {
      const e = kbById.get(key.slice(3));
      if (e) pickKb(e);
      return;
    }
    if (key.startsWith("f:")) {
      const [, cls, j] = key.split(":");
      const f = CLASS_FEATURES[cls!]?.[Number(j)];
      if (!f || ownedPowers.has(fold(f.name))) return;
      upd({
        abilities: [
          ...s.abilities,
          { name: f.name, description: f.summary, tag: "Classe", source: `Classe: ${cls}` },
        ],
      });
      return;
    }
    const p = ALL_POWERS[Number(key)]!;
    if (ownedPowers.has(fold(p.name))) return;
    // Primeiro poder de uma trilha: a trilha da ficha passa a ser essa
    const trail =
      p.tag === "Trilha"
        ? TRAILS.find((t) => t.powers.some((tp) => fold(tp.name) === fold(p.name)))
        : undefined;
    const trailPatch = trail && !s.trail ? { trail: trail.name } : {};
    upd({
      ...trailPatch,
      abilities: [
        ...s.abilities,
        {
          name: p.name,
          description: p.summary,
          tag: p.tag,
          ...(p.element ? { element: p.element } : {}),
          ...(p.mods ? { mods: p.mods } : {}),
        },
      ],
    });
  }
  function pickRitual(key: string) {
    if (key.startsWith("kb:")) {
      const e = kbById.get(key.slice(3));
      if (e) pickKb(e);
      return;
    }
    const r = RITUALS[Number(key)]!;
    if (ownedRituals.has(fold(r.name))) return;
    const ritual = ritualFromBook(r);
    set({ rituals: [...s.rituals, ritual] });
  }
  function pickItem(key: string) {
    if (key.startsWith("kb:")) {
      const e = kbById.get(key.slice(3));
      if (e) pickKb(e);
      return;
    }
    const it = ITEMS[Number(key)]!;
    const item: Item = {
      name: it.name,
      quantity: 1,
      weight: it.spaces,
      itemCategory: it.category,
      category:
        it.kind === "Amaldiçoado"
          ? "Item Amaldiçoado"
          : it.kind === "Modificação"
            ? "Geral"
            : it.kind,
      ...(it.summary ? { notes: it.summary } : {}),
      ...(it.element ? { element: it.element } : {}),
      ...(it.mods ? { mods: it.mods } : {}),
    };
    if (isConsumable(item)) item.consumable = true;
    const patch: Partial<Sheet> = { inventory: [...s.inventory, item] };
    if (it.kind === "Arma") {
      const ranged = it.range && it.range !== "—";
      patch.attacks = [
        ...s.attacks,
        {
          name: it.name,
          test: ranged && !/Faca|Lança|Machadinha/.test(it.name) ? "Pontaria" : "Luta",
          damage: it.damage ?? "",
          critical: it.critical ?? "",
          ...(ranged ? { range: it.range! } : {}),
        },
      ];
    }
    set(patch);
  }

  // ---- inventário / patente ----
  const patent = PATENTS.find((p) => fold(p.name) === fold(s.patent ?? ""));
  const weaponsInCombat = useMemo(() => combatWeapons(s), [s]);
  const catCount = [1, 2, 3, 4].map(
    (c) =>
      s.inventory
        .filter((it) => (itemCat(it) ?? 0) === c)
        .reduce((t, it) => t + Math.max(1, it.quantity ?? 1), 0) +
      weaponsInCombat.filter((w) => w.category === c).length,
  );
  const overloaded = eff.spaces.used > eff.spaces.limit;

  const tabs: { k: Tab; l: string }[] = [
    { k: "combate", l: "Combate" },
    { k: "habilidades", l: "Habilidades" },
    { k: "rituais", l: "Rituais" },
    { k: "inventario", l: "Inventário" },
    { k: "descricao", l: "Descrição" },
  ];

  const classKey = Object.keys(CLASS_FEATURES).find((c) =>
    fold(s.className ?? "").includes(fold(c)),
  );
  const trailOptions = [
    ...TRAILS,
    ...kbExtra.trails.filter((t) => !TRAILS.some((b) => fold(b.name) === fold(t.name))),
  ].filter((t) => !classKey || !t.className || t.className === classKey);
  const originNames = [
    ...ORIGINS.map((o) => o.name),
    ...kbExtra.origins
      .map((o) => o.name)
      .filter((n) => !ORIGINS.some((o) => fold(o.name) === fold(n))),
  ];

  // Habilidades agrupadas pela tag (ordem do C.R.I.S.)
  const abilityGroups = useMemo(() => {
    const withIdx = s.abilities.map((a, i) => ({ a, i }));
    const groups = ABILITY_TAGS.map((t) => ({
      key: t.key as AbilityTag | "Outros",
      label: t.label,
      list: withIdx.filter(({ a }) => a.tag === t.key),
    }));
    groups.push({
      key: "Outros",
      label: "Outras habilidades",
      list: withIdx.filter(({ a }) => !a.tag || !ABILITY_TAGS.some((t) => t.key === a.tag)),
    });
    return groups;
  }, [s.abilities]);

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(300px,1fr)_minmax(340px,1.05fr)_minmax(340px,1.25fr)]">
      <datalist id="op-origins">
        {originNames.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <datalist id="op-classes">
        {Object.keys(CLASS_FEATURES).map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <datalist id="op-trails">
        {trailOptions.map((t) => (
          <option key={t.name} value={t.name} />
        ))}
      </datalist>
      <datalist id="op-creature-types">
        {["Criatura", "Pessoa", "Animal", "Objeto"].map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <datalist id="op-sizes">
        {["Minúsculo", "Pequeno", "Médio", "Grande", "Enorme", "Colossal"].map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <datalist id="op-patents">
        {PATENTS.map((p) => (
          <option key={p.name} value={p.name} />
        ))}
      </datalist>

      {/* ---------- Coluna 1: identidade e vitais ---------- */}
      <section className="space-y-5 rounded-2xl border border-border bg-card/50 p-5">
        <div className="flex items-start gap-4">
          <CharacterAvatar
            name={s.name}
            image={s.image}
            className="size-24"
            onChange={readOnly ? undefined : (image) => set({ image })}
          />
          <div className="grid min-w-0 flex-1 grid-cols-2 gap-x-4 gap-y-2">
            <div className="col-span-2">
              <span className={label}>Personagem</span>
              <input
                className={`${field} font-display text-lg font-bold`}
                value={s.name}
                onChange={(e) => set({ name: e.target.value })}
              />
            </div>
            <ComboField
              l="Origem"
              options={originNames}
              value={s.origin}
              onChange={(v) => upd({ origin: v })}
            />
            <ComboField
              l="Classe"
              options={Object.keys(CLASS_FEATURES)}
              value={s.className}
              onChange={(v) => upd({ className: v })}
            />
          </div>
        </div>

        {s.kind === "creature" && (
          <div
            className="animate-rise space-y-3 rounded-xl border p-3"
            style={elementCardStyle(s.element) ?? { borderColor: "oklch(1 0 0 / 0.1)" }}
          >
            <div className="grid grid-cols-3 gap-3">
              <TextField
                l="VD"
                type="number"
                value={s.vd}
                onChange={(v) => set({ vd: v === "" ? undefined : Number(v) })}
              />
              <TextField
                l="Tipo"
                list="op-creature-types"
                value={s.creatureType}
                onChange={(v) => set({ creatureType: v || undefined })}
              />
              <TextField
                l="Tamanho"
                list="op-sizes"
                value={s.size}
                onChange={(v) => set({ size: v || undefined })}
              />
            </div>
            <div>
              <span className={label}>Elemento</span>
              <div className="mt-1">
                <ElementSelect value={asElement(s.element)} onChange={(v) => set({ element: v })} />
              </div>
            </div>
            <TextField
              area
              l="Resistências, imunidades e vulnerabilidades"
              value={s.resistances}
              onChange={(v) => set({ resistances: v || undefined })}
            />
            {s.sourceUrl && (
              <a
                href={s.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="text-[11px] text-primary hover:underline"
              >
                Ver a original
              </a>
            )}
          </div>
        )}

        <AttributeDiagram
          s={s}
          set={upd}
          eff={eff}
          onRoll={(k) => show(rollOrdemTest(k, eff.attributes[k] ?? 0, 0))}
          readOnly={!!readOnly}
        />

        <div className="grid grid-cols-3 gap-2 text-center">
          {isNex0Class(s.className) ? (
            <div
              className="rounded-lg border border-border bg-black/30 px-2 py-2"
              title={
                isSurvivor(s.className)
                  ? "Sobrevivente: NEX 0%, evolui por estágio (1 a 5) ao fim de cada missão"
                  : "Mundano: NEX 0%. Ao chegar no NEX 5%, troque a classe para Combatente, Especialista ou Ocultista"
              }
            >
              {isSurvivor(s.className) ? (
                <select
                  aria-label="Estágio"
                  disabled={!!readOnly}
                  className="w-full bg-transparent text-center font-display text-lg font-bold text-foreground focus:outline-none"
                  value={s.stage ?? 1}
                  onChange={(e) => upd({ stage: Number(e.target.value) })}
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n} className="bg-card">
                      {n}º
                    </option>
                  ))}
                </select>
              ) : (
                <div className="font-display text-lg font-bold text-foreground">0%</div>
              )}
              <div className={label}>
                {isSurvivor(s.className) ? "Estágio · NEX 0%" : "NEX · pessoa comum"}
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-border bg-black/30 px-2 py-2">
              <select
                className="w-full bg-transparent text-center font-display text-lg font-bold text-foreground focus:outline-none"
                value={s.level}
                onChange={(e) => upd({ level: Number(e.target.value) })}
              >
                {OP_NEX_VALUES.map((n) => (
                  <option key={n} value={n} className="bg-card">
                    {s.useLevel ? `Nível ${nexLevel(n)}` : `${n}%`}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => set({ useLevel: s.useLevel ? undefined : true })}
                className={`${label} hover:text-primary`}
                title="Alternar entre NEX e Nível (1 a 20)"
              >
                {s.useLevel ? `Nível · NEX ${s.level}%` : `NEX · Nv ${nexLevel(s.level)}`}
              </button>
            </div>
          )}
          <div className="rounded-lg border border-border bg-black/30 px-2 py-2">
            <div className="font-display text-lg font-bold text-foreground">{peTurn || "—"}</div>
            <div className={label}>PE / Turno</div>
          </div>
          <div className="rounded-lg border border-border bg-black/30 px-2 py-2">
            <input
              className="w-full bg-transparent text-center font-display text-lg font-bold text-foreground focus:outline-none"
              value={s.displacement ?? ""}
              placeholder="9m"
              onChange={(e) => set({ displacement: e.target.value })}
            />
            <div className={label}>
              Deslocamento{eff.get("displacement") ? ` ${signed(eff.get("displacement"))}m` : ""}
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <ResourceBar
            title={swaps.pv !== "VIG" ? `Vida (${ATTR_NAMES[swaps.pv] ?? swaps.pv})` : "Vida"}
            pool={s.pv}
            bonus={eff.get("pvMax") + autoGain(d.pv, dBase.pv)}
            allowTemp
            expected={s.kind === "character" ? dBase.pv : null}
            color="linear-gradient(90deg, oklch(0.42 0.17 22), oklch(0.56 0.2 22))"
            onChange={(pv) => set({ pv })}
          />
          <ResourceBar
            title="Sanidade"
            pool={san}
            bonus={eff.get("sanMax")}
            expected={s.kind === "character" ? dBase.san : null}
            color="linear-gradient(90deg, oklch(0.32 0.12 300), oklch(0.45 0.16 300))"
            onChange={(v) => set({ san: v })}
          />
          <ResourceBar
            title={swaps.pe !== "PRE" ? `Esforço (${ATTR_NAMES[swaps.pe] ?? swaps.pe})` : "Esforço"}
            pool={pe}
            bonus={eff.get("peMax") + autoGain(d.pe, dBase.pe)}
            allowTemp
            expected={s.kind === "character" ? dBase.pe : null}
            color="linear-gradient(90deg, oklch(0.5 0.13 60), oklch(0.66 0.15 65))"
            onChange={(v) => set({ pe: v })}
          />
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-border bg-black/30 p-4">
          <div className="relative flex size-16 shrink-0 items-center justify-center">
            <Shield className="absolute size-16 text-primary/70" strokeWidth={1.2} />
            <span className="relative font-display text-xl font-bold text-foreground">
              {defense}
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 font-display text-sm font-bold tracking-wider text-foreground">
              DEFESA
              <label className="flex items-center gap-1 text-[10px] font-normal tracking-normal text-muted-foreground">
                base
                <input
                  type="number"
                  aria-label="Defesa base"
                  className="w-10 rounded border border-white/10 bg-black/40 px-1 text-center text-xs text-foreground focus:border-primary focus:outline-none"
                  value={s.defense}
                  onChange={(e) => set({ defense: Number(e.target.value) })}
                />
              </label>
            </div>
            <div className="text-xs text-muted-foreground">
              10 + AGI = {d.defense ?? "—"}
              {eff.get("defense") !== 0 && (
                <span className="text-primary"> · automações {signed(eff.get("defense"))}</span>
              )}
            </div>
            <div className="mt-2 flex gap-4 text-xs">
              <span>
                <span className="text-muted-foreground">Esquiva </span>
                <b className="text-foreground">
                  {defense + (rows.find((r) => r.name === "Reflexos")?.total ?? 0)}
                </b>
              </span>
              <span>
                <span className="text-muted-foreground">Bloqueio </span>
                <b className="text-foreground">
                  {(rows.find((r) => r.name === "Fortitude")?.total ?? 0) + (s.blockBonus ?? 0)}
                </b>
                <label
                  className="ml-1 inline-flex items-center gap-0.5 text-[10px] text-muted-foreground"
                  title="Ajuste do Bloqueio (soma à Fortitude)"
                >
                  ajuste
                  <input
                    type="number"
                    aria-label="Ajuste do bloqueio"
                    disabled={!!readOnly}
                    className="w-10 rounded border border-white/10 bg-black/40 px-1 text-center text-xs text-foreground focus:border-primary focus:outline-none"
                    value={s.blockBonus ?? 0}
                    onChange={(e) => set({ blockBonus: Number(e.target.value) || undefined })}
                  />
                </label>
              </span>
            </div>
            <DamageResist
              list={s.damageResist ?? []}
              readOnly={!!readOnly}
              onChange={(list) => set({ damageResist: list.length ? list : undefined })}
            />
          </div>
        </div>

        {eff.sources.length > 0 && (
          <div className="rounded-xl border border-primary/20 bg-primary/[0.04] p-3">
            <div className={`${label} mb-2 flex items-center gap-1.5`}>
              <Zap className="size-3 text-primary" /> Automações ativas
            </div>
            <div className="flex flex-wrap gap-1.5">
              {eff.sources.map((src, i) => (
                <span
                  key={i}
                  className="rounded-md border border-white/10 bg-black/30 px-2 py-0.5 text-[10px] text-foreground/80"
                  title={src.name}
                >
                  {src.mod.attr ? (
                    <b className="text-primary">{modLabel(src.mod)}</b>
                  ) : (
                    <>
                      <b className="text-primary">{signed(src.amount)}</b>{" "}
                      {targetLabel(src.mod.target)}
                    </>
                  )}{" "}
                  · {src.name}
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* ---------- Coluna 2: perícias ---------- */}
      <section className="rounded-2xl border border-border bg-card/50 p-5">
        <h3 className="mb-1 text-center font-display text-sm font-bold tracking-[0.2em] text-foreground">
          PERÍCIAS
        </h3>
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
              <div
                key={r.name}
                className={`grid grid-cols-[1fr_3.2rem_2.6rem_5.6rem_2.8rem] items-center gap-x-2 py-1 text-[13px] transition-colors hover:bg-white/[0.02] ${trained ? "" : "text-foreground/65"}`}
              >
                <button
                  type="button"
                  onClick={() => rollSkill(r.name, r.attr, r.total)}
                  className={`flex min-w-0 items-center gap-1.5 truncate text-left transition-colors hover:text-primary ${trained ? "font-medium text-foreground" : ""}`}
                  title={`Rolar ${r.name}`}
                >
                  <Dices
                    className={`size-3 shrink-0 ${trained ? "text-primary" : "text-muted-foreground/50"}`}
                  />
                  <span className="truncate">
                    {r.name}
                    {r.trained ? "*" : ""}
                    {r.load ? "+" : ""}
                  </span>
                </button>
                <span className="text-center text-xs text-muted-foreground">({r.attr})</span>
                <span
                  className={`text-center font-display font-bold ${trained ? "text-primary" : ""}`}
                  title={r.auto ? `${signed(r.auto)} das automações` : undefined}
                >
                  {signed(r.total)}
                  {r.auto !== 0 && <Zap className="ml-0.5 inline size-2.5 text-primary" />}
                </span>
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
        <p className="mt-3 text-[10px] italic text-muted-foreground">
          + Penalidade de carga. * Somente treinada.{" "}
          <Zap className="inline size-2.5 text-primary" /> inclui automações. Clique numa perícia
          para rolar.
        </p>
      </section>

      {/* ---------- Coluna 3: abas ---------- */}
      <section className="flex min-w-0 flex-col rounded-2xl border border-border bg-card/50 p-5">
        <div className="-mx-1 mb-4 flex items-center gap-1 border-b border-border px-1">
          <div className="flex flex-1 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {tabs.map((t) => (
              <button
                key={t.k}
                type="button"
                onClick={() => {
                  setTab(t.k);
                  setFilter("");
                }}
                className={`relative shrink-0 rounded-md px-3 py-2 text-xs font-semibold uppercase tracking-wider transition-colors ${tab === t.k ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                {t.l}
                {tab === t.k && (
                  <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-primary shadow-[0_0_8px_var(--primary)]" />
                )}
              </button>
            ))}
          </div>
          <span
            className="flex shrink-0 items-center gap-1.5 pl-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground"
            title="Liga ou desliga todas as automações da ficha"
          >
            <Zap className={`size-3 ${automation ? "text-primary" : ""}`} />
            <span className="hidden sm:inline">Auto</span>
            <Toggle
              on={automation}
              label="Automações da ficha"
              onChange={(v) => set({ automation: v ? undefined : false })}
            />
          </span>
        </div>

        {roll && (
          <div
            key={rollKey}
            className={`animate-rise mb-4 flex items-center gap-3 rounded-xl border px-4 py-3 ${roll.crit ? "border-primary/70 bg-primary/15 shadow-[0_0_24px_var(--crimson-glow)]" : "border-primary/30 bg-primary/[0.07]"}`}
          >
            <DiceHex
              skin={s.diceSkin}
              value={roll.total !== null && roll.total < 1000 ? roll.total : null}
              className="size-11"
              spin
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs text-muted-foreground">{roll.label}</div>
              {roll.detail && (
                <div className="truncate text-xs text-foreground/80">{roll.detail}</div>
              )}
            </div>
            {roll.crit && <Flame className="size-5 text-primary" />}
            {roll.total !== null && (
              <div className="font-display text-3xl font-bold text-foreground">{roll.total}</div>
            )}
          </div>
        )}

        {grimoireAt !== null && s.inventory[grimoireAt]?.grimoire && (
          <GrimoireBook
            title={s.inventory[grimoireAt]!.grimoire!.title}
            rituals={s.inventory[grimoireAt]!.grimoire!.rituals}
            color={s.inventory[grimoireAt]!.grimoire!.color}
            trim={s.inventory[grimoireAt]!.grimoire!.trim}
            onCast={(r, m) => cast(ritualFromBook(r), m === "normal" ? undefined : m)}
            owner={s.name}
            onClose={() => setGrimoireAt(null)}
          />
        )}

        {tab !== "descricao" && tab !== "combate" && (
          <div className="mb-3 flex items-center gap-2">
            <div className="flex flex-1 items-center gap-2 border-b border-white/15 focus-within:border-primary">
              <Search className="size-3.5 text-muted-foreground" />
              <input
                className="w-full bg-transparent py-1.5 text-sm focus:outline-none"
                placeholder="Filtrar..."
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
            </div>
            {!readOnly && (
              <button
                type="button"
                onClick={() =>
                  setPicker(
                    tab === "habilidades" ? "poderes" : tab === "rituais" ? "rituais" : "itens",
                  )
                }
                className="flex shrink-0 items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-foreground transition-all hover:bg-primary/20 hover:shadow-[0_0_14px_color-mix(in_oklch,var(--primary)_35%,transparent)]"
              >
                <BookOpen className="size-3.5 text-primary" /> Do livro
              </button>
            )}
          </div>
        )}

        <div className="space-y-2">
          {tab === "combate" && (
            <>
              <form
                className="mb-3 flex items-center gap-2 border-b border-white/15 focus-within:border-primary"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (freeRoll.trim()) show(rollExpression(freeRoll.trim(), freeRoll.trim()));
                }}
              >
                <input
                  className="w-full bg-transparent py-1.5 text-sm focus:outline-none"
                  placeholder="Rolar dados (ex.: 2d20+5)"
                  value={freeRoll}
                  onChange={(e) => setFreeRoll(e.target.value)}
                />
                <button
                  type="submit"
                  className="p-1 text-primary hover:brightness-125"
                  aria-label="Rolar"
                >
                  <Dices className="size-5" />
                </button>
              </form>
              {(eff.get("attack") !== 0 ||
                eff.get("damage") !== 0 ||
                eff.get("critMargin") !== 0) && (
                <div className="mb-2 flex flex-wrap gap-1.5 text-[10px]">
                  {eff.get("attack") !== 0 && (
                    <span className="rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 text-primary">
                      Acerto {signed(eff.get("attack"))}
                    </span>
                  )}
                  {eff.get("damage") !== 0 && (
                    <span className="rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 text-primary">
                      Dano {signed(eff.get("damage"))}
                    </span>
                  )}
                  {eff.get("critMargin") !== 0 && (
                    <span className="rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 text-primary">
                      Margem {signed(eff.get("critMargin"))}
                    </span>
                  )}
                </div>
              )}
              {listOf("attacks").map((a: Attack, i) => (
                <ExpandCard
                  key={i}
                  title={a.name}
                  icon={<Swords className="size-3.5 shrink-0 text-muted-foreground" />}
                  chips={[
                    attackSummary(a),
                    a.damage &&
                      `${a.damage}${a.damageAttr ? ` + ${a.damageAttr}` : ""}${a.damageBonus ? ` ${signed(a.damageBonus)}` : ""}`,
                    a.critical && `Crít. ${a.critical}`,
                    a.range,
                    ...weaponUps(a).map((u) => u.name),
                  ]}
                  defaultOpen={newIndex?.key === "attacks" && newIndex.i === i}
                  onRemove={() => removeItem("attacks", i)}
                  headerRight={
                    a.test || a.damage ? (
                      <button
                        type="button"
                        onClick={() => attack(a)}
                        title={`Rolar ataque e dano — ${a.name}`}
                        className="transition-transform hover:rotate-90 hover:scale-110"
                      >
                        <DiceHex skin={s.diceSkin} className="size-7" />
                      </button>
                    ) : undefined
                  }
                  actions={
                    <>
                      {(a.test || a.damage) && (
                        <button
                          type="button"
                          className="flex items-center gap-1 font-semibold text-foreground hover:text-primary"
                          onClick={() => attack(a)}
                        >
                          <Swords className="size-3.5" /> Atacar
                        </button>
                      )}
                      {a.damage && (
                        <>
                          <button
                            type="button"
                            className="flex items-center gap-1 font-semibold text-foreground hover:text-primary"
                            onClick={() => rollDamage(a)}
                          >
                            <Dices className="size-3.5" /> Dano
                          </button>
                          <button
                            type="button"
                            className="flex items-center gap-1 font-semibold text-foreground hover:text-primary"
                            onClick={() => rollDamage(a, true)}
                          >
                            <Flame className="size-3.5" /> Crítico
                          </button>
                        </>
                      )}
                    </>
                  }
                  editor={
                    <div className="grid grid-cols-2 gap-3">
                      <div className="col-span-2">
                        <TextField
                          l="Nome"
                          value={a.name}
                          onChange={(v) => patchItem("attacks", i, { name: v })}
                        />
                      </div>
                      <TextField
                        l="Teste (ex.: Luta, Pontaria, FOR)"
                        value={a.test}
                        onChange={(v) => patchItem("attacks", i, { test: v })}
                      />
                      <TextField
                        l="Bônus no acerto"
                        type="number"
                        value={a.attackBonus}
                        onChange={(v) =>
                          patchItem("attacks", i, {
                            attackBonus: v === "" || Number(v) === 0 ? undefined : Number(v),
                          })
                        }
                      />
                      <TextField
                        l="Dano (ex.: 1d8+2)"
                        value={a.damage}
                        onChange={(v) => patchItem("attacks", i, { damage: v })}
                      />
                      <TextField
                        l="Bônus no dano"
                        type="number"
                        value={a.damageBonus}
                        onChange={(v) =>
                          patchItem("attacks", i, {
                            damageBonus: v === "" || Number(v) === 0 ? undefined : Number(v),
                          })
                        }
                      />
                      <SelectField
                        l="Atributo no dano"
                        value={a.damageAttr ?? ""}
                        options={[
                          { v: "", l: "Nenhum" },
                          ...["FOR", "AGI", "VIG", "INT", "PRE"].map((k) => ({
                            v: k,
                            l: `${ATTR_NAMES[k] ?? k} (${signed(eff.attributes[k] ?? 0)})`,
                          })),
                        ]}
                        onChange={(v) => patchItem("attacks", i, { damageAttr: v || undefined })}
                      />
                      <p className="col-span-2 -mt-1 text-[11px] text-muted-foreground">
                        Acerto: {attackSummary(a)}
                      </p>
                      <TextField
                        l="Crítico (ex.: 19/x3)"
                        value={a.critical}
                        onChange={(v) => patchItem("attacks", i, { critical: v })}
                      />
                      <TextField
                        l="Alcance"
                        value={a.range}
                        onChange={(v) => patchItem("attacks", i, { range: v })}
                      />
                      <label className="col-span-2 flex items-center gap-2 text-xs text-foreground">
                        <input
                          type="checkbox"
                          className="accent-[var(--primary)]"
                          checked={!!a.natural}
                          onChange={(e) =>
                            patchItem("attacks", i, { natural: e.target.checked || undefined })
                          }
                        />
                        Arma natural ou de poder (não ocupa o inventário)
                      </label>
                      {!a.natural && (
                        <div className="col-span-2">
                          {invWeapon(a) ? (
                            <p className="text-[11px] text-muted-foreground">
                              Modificações e maldições desta arma ficam no item do Inventário.
                            </p>
                          ) : (
                            <UpgradesEditor
                              slots={itemSlots({ name: a.name, category: "Arma" })}
                              value={a.upgrades}
                              onChange={(list, dc, ds) => {
                                const book = ITEMS.find(
                                  (b) => b.kind === "Arma" && fold(b.name) === fold(a.name),
                                );
                                patchItem("attacks", i, {
                                  upgrades: list.length ? list : undefined,
                                  itemCategory: Math.max(
                                    0,
                                    Math.min(4, (a.itemCategory ?? book?.category ?? 0) + dc),
                                  ),
                                  spaces: Math.max(0, (a.spaces ?? book?.spaces ?? 1) + ds),
                                });
                              }}
                            />
                          )}
                        </div>
                      )}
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
              {listOf("attacks").length === 0 && (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Você ainda não possui ataques. Armas adicionadas pelo inventário viram ataques
                  sozinhas.
                </p>
              )}
              <AddButton onClick={() => addItem("attacks")} label="Novo ataque" />
            </>
          )}

          {tab === "habilidades" && (
            <>
              {!readOnly && adoptablePowers(s) > 0 && (
                <div className="mb-1 flex items-center gap-3 rounded-xl border border-primary/40 bg-primary/10 px-4 py-2.5 text-xs text-foreground">
                  <Sparkles className="size-4 shrink-0 text-primary" />
                  <span className="flex-1">
                    {adoptablePowers(s)} poder(es) vieram de fora (ex.: C.R.I.S.) sem tipo. Ajustar
                    pela versão do site separa trilha, classe e origem e liga as automações.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const a = adoptCompendium(s);
                      upd({
                        abilities: a.abilities,
                        rituals: a.rituals,
                        inventory: a.inventory,
                        trail: a.trail,
                      });
                    }}
                    className="shrink-0 rounded-md bg-primary px-3 py-1.5 font-semibold text-primary-foreground hover:brightness-110"
                  >
                    Ajustar pelo livro
                  </button>
                </div>
              )}
              <div className="mb-1 space-y-2.5 rounded-xl border border-border bg-black/30 px-4 py-2.5">
                {!readOnly && (
                  <BooksToggle books={kbBooks} enabled={enabledBooks} onToggle={toggleBook} />
                )}
                <ComboField
                  l="Trilha"
                  options={trailOptions.map((t) => t.name)}
                  value={s.trail}
                  placeholder="Definida ao pegar o 1º poder de uma trilha"
                  onChange={(v) => upd({ trail: v || undefined })}
                />
              </div>
              {abilityGroups
                .filter((g) => g.list.length > 0)
                .map((g) => (
                  <div key={g.key} className="space-y-2 pt-2">
                    <div className="flex items-center gap-2">
                      <span className={label}>{g.label}</span>
                      <span className="h-px flex-1 bg-gradient-to-r from-primary/40 to-transparent" />
                      <span className="text-[10px] text-muted-foreground">{g.list.length}</span>
                    </div>
                    {g.list.map(({ a, i }: { a: Named; i: number }) =>
                      matches(a.name) ? (
                        <ExpandCard
                          key={i}
                          title={a.name}
                          style={elementCardStyle(
                            a.elements?.length === 1 ? a.elements[0] : a.element,
                          )}
                          icon={
                            a.elements?.length ? (
                              <ElementIcons list={a.elements} />
                            ) : a.element ? (
                              <ElementIcon element={a.element} className="size-3.5 shrink-0" />
                            ) : undefined
                          }
                          chips={[a.cost, a.mods?.length ? "auto" : undefined]}
                          dim={a.mods?.length ? a.active === false || !automation : false}
                          headerRight={
                            a.mods?.length ? (
                              <Toggle
                                on={a.active !== false}
                                label={`Automação de ${a.name}`}
                                onChange={(v) =>
                                  patchItem("abilities", i, { active: v ? undefined : false })
                                }
                              />
                            ) : undefined
                          }
                          defaultOpen={newIndex?.key === "abilities" && newIndex.i === i}
                          onRemove={() => removeItem("abilities", i)}
                          editor={
                            <div className="space-y-3">
                              <div className="grid grid-cols-2 gap-3">
                                <div className="col-span-2">
                                  <TextField
                                    l="Nome"
                                    value={a.name}
                                    onChange={(v) => patchItem("abilities", i, { name: v })}
                                  />
                                </div>
                                <SelectField
                                  l="Tipo de poder"
                                  value={a.tag}
                                  options={[
                                    { v: "", l: "—" },
                                    ...ABILITY_TAGS.map((t) => ({ v: t.key, l: t.label })),
                                  ]}
                                  onChange={(v) =>
                                    patchItem("abilities", i, { tag: v || undefined })
                                  }
                                />
                                <TextField
                                  l="Custo (ex.: 2 PE)"
                                  value={a.cost}
                                  onChange={(v) =>
                                    patchItem("abilities", i, { cost: v || undefined })
                                  }
                                />
                              </div>
                              <div>
                                <span className={label}>Elemento</span>
                                <div className="mt-1">
                                  <ElementSelect
                                    value={a.element}
                                    onChange={(v) => patchItem("abilities", i, { element: v })}
                                  />
                                </div>
                              </div>
                              <TextField
                                area
                                l="Descrição"
                                value={a.description}
                                onChange={(v) => patchItem("abilities", i, { description: v })}
                              />
                              <TextField
                                l="Usos (máximo por cena/dia; vazio = ilimitado)"
                                type="number"
                                value={a.uses?.max}
                                onChange={(v) =>
                                  patchItem("abilities", i, {
                                    uses:
                                      Number(v) > 0
                                        ? {
                                            max: Number(v),
                                            current: Math.min(
                                              a.uses?.current ?? Number(v),
                                              Number(v),
                                            ),
                                          }
                                        : undefined,
                                  })
                                }
                              />
                              <ModsEditor
                                mods={a.mods}
                                onChange={(m) =>
                                  patchItem("abilities", i, { mods: m.length ? m : undefined })
                                }
                              />
                            </div>
                          }
                        >
                          <div className="space-y-2">
                            {(a.element || a.source) && (
                              <div className="flex flex-wrap items-center gap-2">
                                <ElementChip element={a.element} />
                                {a.source && (
                                  <span className="text-[10px] text-muted-foreground">
                                    {a.source}
                                  </span>
                                )}
                              </div>
                            )}
                            {asksElement(a.name, a.description) && (
                              <ElementPick
                                value={a.elements}
                                readOnly={!!readOnly}
                                onChange={(v) =>
                                  patchItem("abilities", i, { elements: v.length ? v : undefined })
                                }
                              />
                            )}
                            <Prose text={a.description} />
                            <ModChips mods={a.mods} dim={a.active === false || !automation} />
                            {a.tag === "Origem" && (
                              <OriginSkillsField
                                picked={a.skills ?? []}
                                suggested={
                                  ORIGINS.find((o) => fold(o.name) === fold(s.origin ?? ""))
                                    ?.skills ?? []
                                }
                                readOnly={!!readOnly}
                                onChange={(next, added, removed) =>
                                  setOriginSkills(i, next, added, removed)
                                }
                              />
                            )}
                            {a.uses && (
                              <div className="flex items-center gap-2 text-xs">
                                <span className={label}>Usos</span>
                                <span className="flex gap-1">
                                  {Array.from({ length: Math.min(a.uses.max, 12) }, (_, k) => (
                                    <button
                                      key={k}
                                      type="button"
                                      aria-label={`Uso ${k + 1}`}
                                      onClick={() =>
                                        patchItem("abilities", i, {
                                          uses: {
                                            ...a.uses!,
                                            current: k < a.uses!.current ? k : k + 1,
                                          },
                                        })
                                      }
                                      className={`size-3.5 rounded-full border transition-colors ${k < a.uses!.current ? "border-primary bg-primary shadow-[0_0_6px_var(--primary)]" : "border-white/20 bg-transparent"}`}
                                    />
                                  ))}
                                </span>
                                <span className="text-muted-foreground">
                                  {a.uses.current}/{a.uses.max}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    patchItem("abilities", i, {
                                      uses: { ...a.uses!, current: a.uses!.max },
                                    })
                                  }
                                  className="text-muted-foreground hover:text-foreground"
                                  title="Recarregar usos"
                                >
                                  <RotateCcw className="size-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        </ExpandCard>
                      ) : null,
                    )}
                  </div>
                ))}
              {listOf("abilities").length === 0 && (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Nenhuma habilidade ainda. Escolha origem, classe e trilha (com a automação ligada)
                  ou use "Do livro".
                </p>
              )}
              <AddButton onClick={() => addItem("abilities")} label="Nova habilidade" />
            </>
          )}

          {tab === "rituais" && (
            <>
              <div className="mb-2 grid grid-cols-3 gap-2">
                <div className="relative flex items-center justify-between overflow-hidden rounded-xl border border-border bg-black/30 px-4 py-2.5">
                  <DesconjuracaoMark className="absolute -right-3 top-1/2 size-20 -translate-y-1/2 animate-[spin_60s_linear_infinite] opacity-20" />
                  <span className="relative">
                    <span className={label}>DT de rituais</span>
                    {swaps.dt !== "PRE" && (
                      <span className="block text-[10px] text-primary/80">
                        usa {ATTR_NAMES[swaps.dt] ?? swaps.dt}
                      </span>
                    )}
                  </span>
                  <span className="font-display text-xl font-bold text-primary">{ritualDC}</span>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-border bg-black/30 px-4 py-2.5">
                  <span className={label}>PE disponível</span>
                  <span className="font-display text-xl font-bold text-foreground">
                    {pe.current}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-border bg-black/30 px-4 py-2.5">
                  <span className={label}>Rituais</span>
                  <span className="font-display text-xl font-bold text-foreground">
                    {s.rituals.length}
                  </span>
                </div>
              </div>
              {s.inventory.map((it, gi) =>
                it.grimoire ? (
                  <GrimoirePinned
                    key={`g${gi}`}
                    g={it.grimoire}
                    skin={s.diceSkin}
                    onOpen={() => setGrimoireAt(gi)}
                    onCast={(r, m) => cast(ritualFromBook(r), m === "normal" ? undefined : m)}
                  />
                ) : null,
              )}
              {listOf("rituals").map((r: Ritual, i) => {
                const bookEls = RITUALS.find((b) => fold(b.name) === fold(r.name))?.elements as
                  Element[] | undefined;
                const askEl = asksElement(r.name, r.description, bookEls);
                const el = asElement(r.elements?.length === 1 ? r.elements[0] : r.element);
                const base = ritualBaseCost(r);
                return matches(r.name) ? (
                  <ExpandCard
                    key={i}
                    title={r.name}
                    style={elementCardStyle(el)}
                    icon={
                      r.elements && r.elements.length > 1 ? (
                        <ElementIcons list={r.elements} />
                      ) : (
                        <ElementIcon element={el} className="size-4 shrink-0" />
                      )
                    }
                    chips={[
                      r.circle ? `${r.circle}º` : undefined,
                      r.execution,
                      `${base} PE`,
                      r.damage,
                    ]}
                    defaultOpen={newIndex?.key === "rituals" && newIndex.i === i}
                    headerRight={
                      r.mods?.length ? (
                        <Toggle
                          on={r.active === true}
                          label={`${r.name} ativo`}
                          onChange={(v) =>
                            patchItem("rituals", i, { active: v ? true : undefined })
                          }
                        />
                      ) : undefined
                    }
                    onRemove={() => removeItem("rituals", i)}
                    actions={
                      <>
                        <button
                          type="button"
                          className="flex items-center gap-1 font-semibold text-foreground hover:text-primary"
                          onClick={() => cast(r)}
                        >
                          <Sparkles className="size-3.5" /> Conjurar
                        </button>
                        {ritualModes(r)
                          .filter((m) => m.key !== "normal")
                          .map((m) => (
                            <button
                              key={m.key}
                              type="button"
                              className="flex items-center gap-1 font-semibold text-foreground hover:text-primary"
                              onClick={() => cast(r, m.key as "discente" | "verdadeiro")}
                            >
                              {m.label} <span className="text-muted-foreground">(+{m.extra})</span>
                            </button>
                          ))}
                      </>
                    }
                    editor={
                      <div className="space-y-3">
                        <div className="grid grid-cols-3 gap-3">
                          <div className="col-span-3">
                            <TextField
                              l="Nome"
                              value={r.name}
                              onChange={(v) => patchItem("rituals", i, { name: v })}
                            />
                          </div>
                          <TextField
                            l="Círculo"
                            type="number"
                            value={r.circle}
                            onChange={(v) =>
                              patchItem("rituals", i, { circle: Number(v) || undefined })
                            }
                          />
                          <SelectField
                            l="Execução"
                            value={r.execution}
                            options={[
                              { v: "", l: "—" },
                              ...EXECUTIONS.map((e) => ({ v: e, l: e })),
                            ]}
                            onChange={(v) => patchItem("rituals", i, { execution: v || undefined })}
                          />
                          <TextField
                            l="Custo"
                            value={r.cost}
                            onChange={(v) => patchItem("rituals", i, { cost: v })}
                          />
                          <TextField
                            l="Alcance"
                            value={r.range}
                            onChange={(v) => patchItem("rituals", i, { range: v || undefined })}
                          />
                          <TextField
                            l="Alvo / área"
                            value={r.target}
                            onChange={(v) => patchItem("rituals", i, { target: v || undefined })}
                          />
                          <TextField
                            l="Duração"
                            value={r.duration}
                            onChange={(v) => patchItem("rituals", i, { duration: v || undefined })}
                          />
                          <TextField
                            l="Resistência"
                            value={r.resistance}
                            onChange={(v) =>
                              patchItem("rituals", i, { resistance: v || undefined })
                            }
                          />
                          <TextField
                            l="Dano / cura (dados)"
                            value={r.damage}
                            onChange={(v) => patchItem("rituals", i, { damage: v || undefined })}
                          />
                          <TextField
                            l="Condição causada"
                            value={r.condition}
                            onChange={(v) => patchItem("rituals", i, { condition: v || undefined })}
                          />
                        </div>
                        <div>
                          <span className={label}>Elemento</span>
                          <div className="mt-1">
                            <ElementSelect
                              value={el}
                              onChange={(v) => patchItem("rituals", i, { element: v })}
                            />
                          </div>
                        </div>
                        <TextField
                          area
                          l="Efeito"
                          value={r.description}
                          onChange={(v) => patchItem("rituals", i, { description: v })}
                        />
                        <label className="flex items-center gap-2 text-xs text-foreground">
                          <input
                            type="checkbox"
                            className="accent-[var(--primary)]"
                            checked={!!r.grantsTemp}
                            onChange={(e) =>
                              patchItem("rituals", i, { grantsTemp: e.target.checked || undefined })
                            }
                          />
                          O resultado dos dados vira vida temporária de quem conjura
                        </label>
                        <ModsEditor
                          mods={r.mods}
                          onChange={(m) =>
                            patchItem("rituals", i, { mods: m.length ? m : undefined })
                          }
                        />
                        <p className="-mt-1 text-[10px] text-muted-foreground">
                          As modificações valem enquanto o ritual estiver ativo (liga sozinho ao
                          conjurar; desligue quando acabar).
                        </p>
                        {(["discente", "verdadeiro"] as const).map((vk) => {
                          const v = r[vk];
                          const nameV = vk === "discente" ? "Discente" : "Verdadeiro";
                          return (
                            <div
                              key={vk}
                              className="rounded-xl border border-white/10 bg-black/20 p-3"
                            >
                              <label className="flex items-center gap-2 text-xs font-semibold text-foreground">
                                <input
                                  type="checkbox"
                                  className="accent-[var(--primary)]"
                                  checked={!!v}
                                  onChange={(e) =>
                                    patchItem("rituals", i, {
                                      [vk]: e.target.checked
                                        ? { cost: vk === "discente" ? 2 : 5 }
                                        : undefined,
                                    })
                                  }
                                />
                                Versão {nameV}
                              </label>
                              {v && (
                                <div className="mt-2 grid grid-cols-3 gap-3">
                                  <TextField
                                    l="+PE"
                                    type="number"
                                    value={v.cost}
                                    onChange={(x) =>
                                      patchItem("rituals", i, {
                                        [vk]: { ...v, cost: Number(x) || 0 },
                                      })
                                    }
                                  />
                                  <TextField
                                    l="Dano"
                                    value={v.damage}
                                    onChange={(x) =>
                                      patchItem("rituals", i, {
                                        [vk]: { ...v, damage: x || undefined },
                                      })
                                    }
                                  />
                                  <TextField
                                    l="Requer"
                                    value={v.requires}
                                    onChange={(x) =>
                                      patchItem("rituals", i, {
                                        [vk]: { ...v, requires: x || undefined },
                                      })
                                    }
                                  />
                                  <div className="col-span-3">
                                    <TextField
                                      l="O que muda"
                                      value={v.text}
                                      onChange={(x) =>
                                        patchItem("rituals", i, {
                                          [vk]: { ...v, text: x || undefined },
                                        })
                                      }
                                    />
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    }
                  >
                    <div className="space-y-3">
                      <RitualModeDice
                        modes={ritualModes(r)}
                        skin={s.diceSkin}
                        onCast={(k) => cast(r, k === "normal" ? undefined : k)}
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <ElementChip element={el} />
                        {r.circle && (
                          <span className="text-[11px] text-muted-foreground">
                            {r.circle}º círculo
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                        {[
                          ["Execução", r.execution],
                          ["Alcance", r.range],
                          ["Alvo", r.target],
                          ["Duração", r.duration],
                          ["Resistência", r.resistance],
                          ["Dano", r.damage],
                        ]
                          .filter(([, v]) => v)
                          .map(([k, v]) => (
                            <div key={k}>
                              <div className={label}>{k}</div>
                              <div className="text-foreground">{v}</div>
                            </div>
                          ))}
                      </div>
                      {askEl && (
                        <ElementPick
                          value={r.elements}
                          options={bookEls && bookEls.length > 1 ? bookEls : undefined}
                          readOnly={!!readOnly}
                          onChange={(v) =>
                            patchItem("rituals", i, { elements: v.length ? v : undefined })
                          }
                        />
                      )}
                      <Prose text={r.description} />
                      {r.condition && (
                        <p className="text-xs text-foreground/75">
                          <b>Condição:</b> {r.condition}
                        </p>
                      )}
                      {ritualModes(r).length > 1 && (
                        <div className="grid gap-2 sm:grid-cols-2">
                          {ritualModes(r)
                            .filter((m) => m.key !== "normal")
                            .map((m) => (
                              <div
                                key={m.key}
                                className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs"
                              >
                                <div className="font-semibold text-foreground">
                                  {m.label} <span className="text-primary">+{m.extra} PE</span>
                                </div>
                                <div className="text-muted-foreground">
                                  {[
                                    m.damage && `Dados ${m.damage}`,
                                    m.text,
                                    m.requires &&
                                      !/requer/i.test(m.text ?? "") &&
                                      `Requer ${m.requires}`,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ") || "—"}
                                </div>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  </ExpandCard>
                ) : null;
              })}
              {listOf("rituals").length === 0 && !s.inventory.some((it) => it.grimoire) && (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Nenhum ritual ainda.
                </p>
              )}
              <AddButton onClick={() => addItem("rituals", { circle: 1 })} label="Novo ritual" />
            </>
          )}

          {tab === "inventario" && (
            <>
              <div className="mb-2 rounded-xl border border-border bg-black/30 px-4 py-2.5">
                <ComboField
                  l="Patente"
                  options={PATENTS.map((p) => p.name)}
                  value={s.patent}
                  onChange={(v) => set({ patent: v || undefined })}
                />
                {patent && (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Crédito {patent.credit} · itens por categoria I/II/III/IV:{" "}
                    {patent.limits.join("/")}
                  </p>
                )}
              </div>
              <div
                className={`mb-2 rounded-xl border p-3 ${overloaded ? "border-destructive/50 bg-destructive/10" : "border-border bg-black/30"}`}
              >
                <div className="flex items-center gap-2">
                  <Backpack
                    className={`size-4 ${overloaded ? "text-destructive" : "text-primary"}`}
                  />
                  <span className={label}>Espaços</span>
                  <span className="flex-1" />
                  <span className="font-display text-sm font-bold text-foreground">
                    {eff.spaces.used}
                  </span>
                  <span className="text-muted-foreground">/</span>
                  <input
                    type="number"
                    aria-label="Limite de espaços"
                    title="Limite de espaços (deixe em branco para calcular pela Força)"
                    className="w-12 rounded border border-white/10 bg-black/40 px-1 text-center text-sm font-bold text-foreground focus:border-primary focus:outline-none"
                    value={eff.spaces.limit}
                    onChange={(e) =>
                      set({
                        spacesLimit:
                          Number(e.target.value) > 0 ? Number(e.target.value) : undefined,
                      })
                    }
                  />
                  {s.spacesLimit !== undefined && (
                    <button
                      type="button"
                      title={`Voltar ao cálculo automático (${eff.spaces.base})`}
                      onClick={() => set({ spacesLimit: undefined })}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <RotateCcw className="size-3.5" />
                    </button>
                  )}
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/5">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${overloaded ? "bg-destructive" : "bg-primary"}`}
                    style={{
                      width: `${Math.min(100, (eff.spaces.used / Math.max(1, eff.spaces.limit)) * 100)}%`,
                    }}
                  />
                </div>
                {overloaded && (
                  <p className="mt-2 flex items-center gap-1.5 text-[11px] text-destructive">
                    <AlertTriangle className="size-3.5" /> Sobrecarregado: –5 em perícias com
                    penalidade de carga e deslocamento –3m
                    {eff.spaces.used > eff.spaces.limit * 2
                      ? ". Acima do dobro do limite não dá para se mover."
                      : "."}
                  </p>
                )}
              </div>
              <div className="mb-2 grid grid-cols-4 gap-2 text-center">
                {[1, 2, 3, 4].map((c, idx) => {
                  const max = patent?.limits[idx];
                  const over = max !== undefined && catCount[idx]! > max;
                  return (
                    <div
                      key={c}
                      className={`rounded-lg border px-2 py-1.5 ${over ? "border-destructive/50 bg-destructive/10" : "border-border bg-black/30"}`}
                      title={
                        patent
                          ? `Limite da patente ${patent.name}`
                          : "Defina a patente para ver os limites"
                      }
                    >
                      <div className="font-display text-sm font-bold text-foreground">
                        {catCount[idx]}
                        {max !== undefined && <span className="text-muted-foreground">/{max}</span>}
                      </div>
                      <div className={label}>Cat. {CATEGORY_LABEL[c]}</div>
                    </div>
                  );
                })}
              </div>
              {listOf("inventory").map((it: Item, i) =>
                matches(it.name) ? (
                  <ExpandCard
                    key={i}
                    title={
                      it.quantity && it.quantity > 1
                        ? `${itemDisplayName(it.name)} ×${it.quantity}`
                        : itemDisplayName(it.name)
                    }
                    style={elementCardStyle(
                      it.element ?? (it.elements?.length === 1 ? it.elements[0] : undefined),
                    )}
                    icon={
                      it.elements?.length ? (
                        <span className="flex shrink-0 items-center gap-0.5">
                          {it.elements.map((el) => (
                            <ElementIcon key={el} element={el} className="size-3.5" />
                          ))}
                        </span>
                      ) : it.element ? (
                        <ElementIcon element={it.element} className="size-3.5 shrink-0" />
                      ) : undefined
                    }
                    chips={[
                      gearKind(it) ??
                        (it.category && !/^categoria/i.test(it.category) ? it.category : undefined),
                      itemCat(it) !== undefined
                        ? `Cat. ${CATEGORY_LABEL[itemCat(it)!]}`
                        : undefined,
                      it.weight !== undefined ? `${it.weight} esp.` : undefined,
                    ]}
                    dim={it.equipped === false}
                    headerRight={
                      <>
                        {it.grimoire && (
                          <button
                            type="button"
                            onClick={() => setGrimoireAt(i)}
                            title="Abrir o grimório"
                            className="flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
                          >
                            <BookOpen className="size-3" /> Abrir
                          </button>
                        )}
                        {!readOnly && isConsumable(it) && (
                          <button
                            type="button"
                            onClick={() => useItem(i)}
                            title={`Usar 1 ${it.name}`}
                            className="rounded-md border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
                          >
                            Usar
                          </button>
                        )}
                        {gearKind(it) === "Arma" || gearKind(it) === "Proteção" ? (
                          <GearCheck
                            on={
                              gearKind(it) === "Arma"
                                ? it.equipped !== false && hasAttack(it.name)
                                : it.equipped !== false
                            }
                            label={
                              gearKind(it) === "Arma"
                                ? "Em mãos"
                                : /escudo/i.test(it.name)
                                  ? "Empunhado"
                                  : "Vestida"
                            }
                            title={
                              gearKind(it) === "Arma"
                                ? "Marcado: arma em uso e na aba Combate"
                                : "Marcado: a proteção soma na Defesa"
                            }
                            disabled={!!readOnly}
                            onChange={(v) =>
                              gearKind(it) === "Arma"
                                ? toggleWeapon(i, v)
                                : patchItem("inventory", i, { equipped: v ? undefined : false })
                            }
                          />
                        ) : (
                          <Toggle
                            on={it.equipped !== false}
                            label={`${it.name} em uso`}
                            onChange={(v) =>
                              patchItem("inventory", i, { equipped: v ? undefined : false })
                            }
                          />
                        )}
                      </>
                    }
                    defaultOpen={newIndex?.key === "inventory" && newIndex.i === i}
                    onRemove={() => removeItem("inventory", i)}
                    editor={
                      <div className="space-y-3">
                        <div className="grid grid-cols-3 gap-3">
                          <div className="col-span-3">
                            <TextField
                              l="Item"
                              value={it.name}
                              onChange={(v) => patchItem("inventory", i, { name: v })}
                            />
                          </div>
                          <TextField
                            l="Quantidade"
                            type="number"
                            value={it.quantity}
                            onChange={(v) =>
                              patchItem("inventory", i, { quantity: Number(v) || 1 })
                            }
                          />
                          <SelectField
                            l="Tipo"
                            value={it.category}
                            options={[
                              { v: "", l: "—" },
                              ...ITEM_KINDS.map((k) => ({ v: k, l: k })),
                            ]}
                            onChange={(v) =>
                              patchItem("inventory", i, { category: v || undefined })
                            }
                          />
                          <SelectField
                            l="Categoria"
                            value={String(it.itemCategory ?? 0)}
                            options={CATEGORY_LABEL.map((c, n) => ({ v: String(n), l: c }))}
                            onChange={(v) =>
                              patchItem("inventory", i, { itemCategory: Number(v) || undefined })
                            }
                          />
                          <TextField
                            l="Espaços"
                            type="number"
                            value={it.weight}
                            onChange={(v) => patchItem("inventory", i, { weight: Number(v) || 0 })}
                          />
                        </div>
                        {needsElement(it.name) && (
                          <div>
                            <span className={label}>Elementos</span>
                            <div className="mt-1">
                              <ElementMultiSelect
                                value={it.elements}
                                onChange={(v) =>
                                  patchItem("inventory", i, { elements: v.length ? v : undefined })
                                }
                              />
                            </div>
                          </div>
                        )}
                        {!needsElement(it.name) &&
                          (it.category === "Item Amaldiçoado" || it.element) && (
                            <div>
                              <span className={label}>Elemento</span>
                              <div className="mt-1">
                                <ElementSelect
                                  value={it.element}
                                  onChange={(v) => patchItem("inventory", i, { element: v })}
                                />
                              </div>
                            </div>
                          )}
                        {it.grimoire && (
                          <GrimoireEditor
                            value={it.grimoire}
                            limit={Math.max(1, s.attributes["INT"] ?? 1)}
                            onChange={(g) => patchItem("inventory", i, { grimoire: g })}
                          />
                        )}
                        <label className="flex items-center gap-2 text-xs text-foreground">
                          <input
                            type="checkbox"
                            className="accent-[var(--primary)]"
                            checked={isConsumable(it)}
                            onChange={(e) =>
                              patchItem("inventory", i, { consumable: e.target.checked })
                            }
                          />
                          Consumível (mostra o botão Usar e gasta 1 por uso)
                        </label>
                        <TextField
                          area
                          l="Descrição / notas"
                          value={it.notes}
                          onChange={(v) => patchItem("inventory", i, { notes: v })}
                        />
                        <UpgradesEditor
                          slots={itemSlots(it)}
                          value={it.upgrades}
                          onChange={(list, dc, ds) =>
                            patchItem("inventory", i, {
                              upgrades: list.length ? list : undefined,
                              itemCategory:
                                Math.max(0, Math.min(4, (it.itemCategory ?? 0) + dc)) || undefined,
                              weight: Math.max(0, (it.weight ?? 0) + ds),
                            })
                          }
                        />
                        <ModsEditor
                          mods={it.mods}
                          onChange={(m) =>
                            patchItem("inventory", i, { mods: m.length ? m : undefined })
                          }
                        />
                      </div>
                    }
                  >
                    <div className="space-y-2">
                      {it.element && <ElementChip element={it.element} />}
                      {needsElement(it.name) && (
                        <div>
                          <div className={label}>
                            Elementos{" "}
                            {!it.elements?.length && (
                              <span className="normal-case tracking-normal text-primary">
                                — escolha um ou mais
                              </span>
                            )}
                          </div>
                          <div className="mt-1">
                            <ElementMultiSelect
                              value={it.elements}
                              readOnly={readOnly}
                              onChange={(v) =>
                                patchItem("inventory", i, { elements: v.length ? v : undefined })
                              }
                            />
                          </div>
                        </div>
                      )}
                      <UpgradeChips list={it.upgrades} />
                      {it.grimoire && (
                        <p className="text-xs text-foreground/80">
                          <b>{it.grimoire.title || "Grimório"}</b> ·{" "}
                          {it.grimoire.rituals.length
                            ? it.grimoire.rituals.join(", ")
                            : "nenhum ritual escrito (Editar para escolher)"}
                        </p>
                      )}
                      <Prose text={it.notes} />
                      <ModChips mods={it.mods} dim={it.equipped === false || !automation} />
                    </div>
                  </ExpandCard>
                ) : null,
              )}
              {weaponsInCombat.length > 0 && (
                <div className="space-y-1.5 rounded-xl border border-white/10 bg-black/20 p-3">
                  <div className={`${label} flex items-center gap-1.5`}>
                    <Swords className="size-3 text-primary" /> Armas da aba Combate
                  </div>
                  {weaponsInCombat.map((w) => (
                    <div
                      key={w.index}
                      className="flex items-center justify-between text-xs text-foreground/85"
                    >
                      <span>{w.name}</span>
                      <span className="text-muted-foreground">
                        Cat. {CATEGORY_LABEL[w.category]} · {w.spaces} esp.
                      </span>
                    </div>
                  ))}
                  <p className="text-[10px] text-muted-foreground">
                    Contam nos espaços e nos limites da patente. Ajuste em Combate → Editar.
                  </p>
                </div>
              )}
              {listOf("inventory").length === 0 && weaponsInCombat.length === 0 && (
                <p className="py-6 text-center text-sm text-muted-foreground">Inventário vazio.</p>
              )}
              <div className="flex flex-wrap gap-2 pt-1">
                {ITEM_KINDS.map((c) => (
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
              <TextField
                area
                l="Aparência"
                value={s.appearance}
                onChange={(v) => set({ appearance: v })}
              />
              <TextField
                area
                l="Personalidade"
                value={s.personality}
                onChange={(v) => set({ personality: v })}
              />
              <TextField
                area
                l="Histórico"
                value={s.history}
                onChange={(v) => set({ history: v })}
              />
              <TextField l="Conceito" value={s.concept} onChange={(v) => set({ concept: v })} />
            </div>
          )}
        </div>
      </section>

      {picker === "poderes" && (
        <CompendiumPicker
          title={enabledBooks.length ? "Poderes — livros ligados" : "Poderes — regras básicas"}
          header={<BooksToggle books={kbBooks} enabled={enabledBooks} onToggle={toggleBook} />}
          entries={[...powerEntries, ...kbPowerEntries]}
          groups={[
            ...OP_CLASS_NAMES,
            ...NEX0_CLASSES.filter((c) => fold(s.className ?? "").includes(fold(c))),
            "Origens",
            "Poderes paranormais",
            ...([...powerEntries, ...kbPowerEntries].some((e) => e.group === "Gerais")
              ? ["Gerais"]
              : []),
          ]}
          initialGroup={[...OP_CLASS_NAMES, ...NEX0_CLASSES].find((c) =>
            fold(s.className ?? "").includes(fold(c)),
          )}
          owned={ownedPowers}
          onPick={pickPower}
          onClose={() => setPicker(null)}
        />
      )}
      {picker === "rituais" && (
        <CompendiumPicker
          title={enabledBooks.length ? "Rituais — livros ligados" : "Rituais — regras básicas"}
          header={<BooksToggle books={kbBooks} enabled={enabledBooks} onToggle={toggleBook} />}
          entries={[...ritualEntries, ...kbRitualEntries]}
          groups={[
            "1º círculo",
            "2º círculo",
            "3º círculo",
            "4º círculo",
            ...(kbRitualEntries.some((e) => e.group === "Outros") ? ["Outros"] : []),
          ]}
          owned={ownedRituals}
          onPick={pickRitual}
          onClose={() => setPicker(null)}
        />
      )}
      {picker === "itens" && (
        <CompendiumPicker
          title={
            enabledBooks.length ? "Equipamento — livros ligados" : "Equipamento — regras básicas"
          }
          header={<BooksToggle books={kbBooks} enabled={enabledBooks} onToggle={toggleBook} />}
          entries={[...itemEntries, ...kbItemEntries]}
          groups={["Armas", "Munições", "Proteções", "Gerais", "Amaldiçoados"]}
          owned={ownedItems}
          onPick={pickItem}
          onClose={() => setPicker(null)}
        />
      )}
    </div>
  );
}

/** Livros ligados na ficha: o livro base está sempre ligado; os outros aparecem ao marcar. */
function BooksToggle({
  books,
  enabled,
  onToggle,
}: {
  books: KbBookInfo[];
  enabled: string[];
  onToggle: (slug: string) => void;
}) {
  if (books.length === 0) return null;
  return (
    <div>
      <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        Livros ligados nesta ficha
      </div>
      <div className="flex flex-wrap gap-1.5">
        <span className="rounded-full border border-primary/50 bg-primary/15 px-2.5 py-1 text-[11px] font-medium text-foreground">
          Livro base
        </span>
        {books.map((b) => {
          const on = enabled.includes(b.slug);
          return (
            <button
              key={b.slug}
              type="button"
              onClick={() => onToggle(b.slug)}
              title={on ? `Desligar ${b.title}` : `Ligar ${b.title}`}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${on ? "border-primary/60 bg-primary/15 text-foreground" : "border-white/10 text-muted-foreground hover:text-foreground"}`}
            >
              {on ? "✓ " : ""}
              {bookShort(b.title)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Resistências a dano (RD): valor e tipo escritos à mão ("5 Balístico", "10 Sangue"). */
function DamageResist({
  list,
  readOnly,
  onChange,
}: {
  list: { value: number; type: string }[];
  readOnly: boolean;
  onChange: (list: { value: number; type: string }[]) => void;
}) {
  const put = (i: number, patch: Partial<{ value: number; type: string }>) =>
    onChange(list.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  if (readOnly && list.length === 0) return null;
  return (
    <div className="mt-3 border-t border-white/10 pt-2">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          Resistência a dano (RD)
        </span>
        {!readOnly && (
          <button
            type="button"
            className="text-[11px] font-semibold text-primary hover:underline"
            onClick={() => onChange([...list, { value: 5, type: "" }])}
          >
            + RD
          </button>
        )}
      </div>
      {list.length === 0 ? (
        <p className="text-[11px] text-muted-foreground">Nenhuma.</p>
      ) : readOnly ? (
        <div className="flex flex-wrap gap-1.5">
          {list.map((r, i) => (
            <span
              key={i}
              className="rounded-md border border-white/10 bg-black/30 px-2 py-0.5 text-xs text-foreground"
            >
              <b className="text-primary">{r.value}</b> {r.type || "geral"}
            </span>
          ))}
        </div>
      ) : (
        <div className="space-y-1.5">
          {list.map((r, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <input
                type="number"
                aria-label="Valor da RD"
                className="w-12 rounded border border-white/10 bg-black/40 px-1 py-0.5 text-center text-xs text-foreground focus:border-primary focus:outline-none"
                value={r.value}
                onChange={(e) => put(i, { value: Number(e.target.value) })}
              />
              <input
                aria-label="Tipo da RD"
                placeholder="Tipo (ex.: Balístico, Corte, Sangue, todos)"
                className="min-w-0 flex-1 rounded border border-white/10 bg-black/40 px-2 py-0.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none"
                value={r.type}
                onChange={(e) => put(i, { type: e.target.value })}
              />
              <button
                type="button"
                aria-label="Remover RD"
                className="px-1 text-muted-foreground hover:text-destructive"
                onClick={() => onChange(list.filter((_, j) => j !== i))}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Símbolos dos elementos escolhidos, ao lado do nome. */
function ElementIcons({ list }: { list: Element[] }) {
  return (
    <span className="flex shrink-0 items-center gap-0.5">
      {list.map((el) => (
        <ElementIcon key={el} element={el} className="size-3.5" />
      ))}
    </span>
  );
}

/** Escolha de elementos de um poder/ritual ("do elemento escolhido"). */
function ElementPick({
  value,
  options,
  readOnly,
  onChange,
}: {
  value?: Element[] | undefined;
  options?: readonly Element[] | undefined;
  readOnly: boolean;
  onChange: (v: Element[]) => void;
}) {
  return (
    <div>
      <div className={label}>
        Elemento escolhido{" "}
        {!value?.length && (
          <span className="normal-case tracking-normal text-primary">— escolha</span>
        )}
      </div>
      <div className="mt-1">
        <ElementMultiSelect
          value={value}
          options={options}
          readOnly={readOnly}
          onChange={onChange}
        />
      </div>
    </div>
  );
}

export function AddButton({ onClick, label: text }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/15 py-2.5 text-xs font-semibold text-muted-foreground transition-all hover:border-primary/50 hover:bg-primary/[0.04] hover:text-foreground"
    >
      <Plus className="size-3.5" /> {text}
    </button>
  );
}

/** Usado em outros lugares para saber o nível equivalente. */
export { nexLevel };

/** As 2 perícias que o poder de origem treina — o jogador adiciona (o livro só sugere). */
function OriginSkillsField({
  picked,
  suggested,
  readOnly,
  onChange,
}: {
  picked: string[];
  suggested: string[];
  readOnly: boolean;
  onChange: (next: string[], added?: string, removed?: string) => void;
}) {
  const free = OP_SKILLS_LIST.filter((n) => !picked.some((p) => fold(p) === fold(n)));
  const sugg = suggested.filter((n) => !picked.some((p) => fold(p) === fold(n)));
  return (
    <div className="rounded-lg border border-primary/20 bg-primary/5 p-2.5">
      <div className="mb-1.5 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        Perícias treinadas pela origem
        <span className={picked.length === 2 ? "text-primary" : "text-amber-400"}>
          {picked.length}/2
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {picked.map((n) => (
          <span
            key={n}
            className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/15 px-2.5 py-0.5 text-xs font-medium text-foreground"
          >
            {n}
            {!readOnly && (
              <button
                type="button"
                aria-label={`Tirar ${n}`}
                onClick={() =>
                  onChange(
                    picked.filter((p) => p !== n),
                    undefined,
                    n,
                  )
                }
                className="text-muted-foreground hover:text-destructive"
              >
                <X className="size-3" />
              </button>
            )}
          </span>
        ))}
        {!readOnly && picked.length < 2 && (
          <>
            {sugg.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => onChange([...picked, n], n)}
                className="inline-flex items-center gap-1 rounded-full border border-dashed border-white/20 px-2.5 py-0.5 text-xs text-muted-foreground hover:border-primary/50 hover:text-foreground"
                title="Sugerida pelo livro para esta origem"
              >
                <Plus className="size-3" /> {n}
              </button>
            ))}
            <select
              aria-label="Adicionar perícia da origem"
              className="rounded-full border border-white/10 bg-black/40 px-2 py-0.5 text-xs text-foreground focus:border-primary focus:outline-none"
              value=""
              onChange={(e) =>
                e.target.value && onChange([...picked, e.target.value], e.target.value)
              }
            >
              <option value="" className="bg-card">
                + Outra perícia…
              </option>
              {free.map((n) => (
                <option key={n} value={n} className="bg-card">
                  {n}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
      {!readOnly && picked.length < 2 && (
        <p className="mt-1.5 text-[10px] text-muted-foreground">
          A origem sempre treina 2 perícias. Se uma repetir a da classe, escolha outra.
        </p>
      )}
    </div>
  );
}

/** Linha de modos do ritual (como no C.R.I.S.): cada modo com dados mostra o valor e um dado para rolar. */
function RitualModeDice({
  modes,
  skin,
  onCast,
}: {
  modes: { key: RitualModeKey; label: string; damage?: string | undefined }[];
  skin?: string | undefined;
  onCast: (k: RitualModeKey) => void;
}) {
  const withDice = modes.filter((m) => m.damage);
  if (!withDice.length) return null;
  return (
    <div className="flex flex-wrap gap-x-8 gap-y-2 rounded-lg border border-white/10 bg-black/25 px-3 py-2">
      {withDice.map((m) => (
        <div key={m.key}>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            {m.label}
          </div>
          <button
            type="button"
            onClick={() => onCast(m.key)}
            title={`Conjurar ${m.label.toLowerCase()} e rolar ${m.damage}`}
            className="group flex items-center gap-1.5 text-sm font-semibold text-foreground hover:text-primary"
          >
            {m.damage}
            <DiceHex skin={skin} className="size-5 transition-transform group-hover:rotate-90" />
          </button>
        </div>
      ))}
    </div>
  );
}

/** Título e rituais escritos no grimório (1º e 2º círculos, até o Intelecto). */
function GrimoireEditor({
  value,
  limit,
  onChange,
}: {
  value: NonNullable<Item["grimoire"]>;
  limit: number;
  onChange: (g: NonNullable<Item["grimoire"]>) => void;
}) {
  const [q, setQ] = useState("");
  const [colorOpen, setColorOpen] = useState(false);
  const cover = coverColors(value.color, value.trim);
  const setCover = (p: { color?: string | undefined; trim?: string | undefined }) => {
    const { color: _c, trim: _t, ...rest } = value;
    void _c;
    void _t;
    const color = "color" in p ? p.color : value.color;
    const trim = "trim" in p ? p.trim : value.trim;
    onChange({ ...rest, ...(color ? { color } : {}), ...(trim ? { trim } : {}) });
  };
  const chosen = new Set(value.rituals.map(fold));
  const full = value.rituals.length >= limit;
  const options = GRIMOIRE_RITUALS.filter(
    (r) => !chosen.has(fold(r.name)) && (!q || fold(r.name).includes(fold(q))),
  ).slice(0, 40);
  return (
    <div className="space-y-2 rounded-xl border border-primary/25 bg-primary/[0.05] p-3">
      <TextField
        l="Nome na capa"
        value={value.title}
        onChange={(v) => onChange({ ...value, title: v || undefined } as typeof value)}
      />
      <div>
        <button
          type="button"
          onClick={() => setColorOpen(!colorOpen)}
          className="flex items-center gap-2 rounded-lg border border-white/15 px-3 py-1.5 text-xs text-foreground hover:border-primary"
        >
          <span
            className="size-4 rounded-sm ring-2"
            style={{ background: cover.base, boxShadow: `0 0 0 2px ${cover.trim}` }}
          />
          Cor da capa
          <ChevronDown
            className={`size-3.5 transition-transform ${colorOpen ? "rotate-180" : ""}`}
          />
        </button>
        {colorOpen && (
          <div className="mt-2 space-y-2 rounded-lg border border-white/10 bg-black/30 p-2">
            {["Elementos", "Cores"].map((g) => (
              <div key={g}>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {g}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {COVERS.filter((c) => c.group === g).map((c) => {
                    const on = value.color === c.key || (!value.color && c.key === "couro");
                    return (
                      <button
                        key={c.key}
                        type="button"
                        title={c.label}
                        onClick={() => setCover({ color: c.key, trim: undefined })}
                        className={`flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] ${on ? "border-primary text-foreground" : "border-white/10 text-muted-foreground hover:text-foreground"}`}
                      >
                        <span
                          className="size-3.5 rounded-full"
                          style={{ background: c.base, boxShadow: `inset 0 0 0 2px ${c.trim}` }}
                        />
                        {c.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            <div>
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Personalizada
              </div>
              <div className="flex flex-wrap items-center gap-4 text-[11px] text-foreground">
                <label className="flex items-center gap-1.5">
                  <input
                    type="color"
                    value={cover.base}
                    onChange={(e) => setCover({ color: e.target.value })}
                    className="size-7 cursor-pointer rounded border-0 bg-transparent"
                  />
                  Capa
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="color"
                    value={cover.trim}
                    onChange={(e) => setCover({ trim: e.target.value })}
                    className="size-7 cursor-pointer rounded border-0 bg-transparent"
                  />
                  Detalhes e título
                </label>
              </div>
            </div>
          </div>
        )}
      </div>
      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
        <span className="font-semibold uppercase tracking-wider">Rituais escritos</span>
        <span className={full ? "text-primary" : ""}>
          {value.rituals.length}/{limit} (Intelecto)
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {value.rituals.map((r) => (
          <span
            key={r}
            className="flex items-center gap-1 rounded-full border border-white/15 bg-black/30 px-2 py-0.5 text-[11px] text-foreground"
          >
            {r}
            <button
              type="button"
              onClick={() => onChange({ ...value, rituals: value.rituals.filter((x) => x !== r) })}
              className="text-muted-foreground hover:text-destructive"
              aria-label={`Tirar ${r}`}
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
      </div>
      {!full && (
        <>
          <input
            className="w-full border-b border-white/15 bg-transparent py-1 text-xs focus:border-primary focus:outline-none"
            placeholder="Buscar ritual de 1º ou 2º círculo..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
            {options.map((r) => (
              <button
                key={r.name}
                type="button"
                onClick={() => onChange({ ...value, rituals: [...value.rituals, r.name] })}
                className="rounded-full border border-dashed border-white/20 px-2 py-0.5 text-[11px] text-muted-foreground hover:border-primary hover:text-foreground"
              >
                + {r.name} <span className="opacity-60">{r.circle}º</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Grimório fixado no topo da aba Rituais: abre o livro e conjura os rituais escritos nele. */
function GrimoirePinned({
  g,
  skin,
  onOpen,
  onCast,
}: {
  g: NonNullable<Item["grimoire"]>;
  skin?: string | undefined;
  onOpen: () => void;
  onCast: (r: NonNullable<ReturnType<typeof findRitual>>, mode: RitualModeKey) => void;
}) {
  const [open, setOpen] = useState(false);
  const cover = coverColors(g.color, g.trim);
  const list = g.rituals.map(findRitual).filter((r): r is NonNullable<typeof r> => !!r);
  return (
    <div
      className="overflow-hidden rounded-xl border bg-card/70"
      style={{ borderColor: `color-mix(in oklab, ${cover.trim} 45%, transparent)` }}
    >
      <div className="flex items-center gap-3 px-3 py-2.5">
        <button
          type="button"
          onClick={onOpen}
          title="Abrir o grimório"
          className="group flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <span
            className="flex h-12 w-9 shrink-0 items-center justify-center rounded-r-md rounded-l-sm shadow-[2px_3px_8px_rgba(0,0,0,.6)] transition-transform group-hover:-rotate-6 group-hover:scale-105"
            style={{
              background: `linear-gradient(135deg, color-mix(in oklab, ${cover.base}, white 12%), ${cover.base} 60%, color-mix(in oklab, ${cover.base}, black 55%))`,
              boxShadow: `inset 0 0 0 2px ${cover.trim}55, 2px 3px 8px rgba(0,0,0,.6)`,
            }}
          >
            <BookOpen className="size-4" style={{ color: cover.trim }} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Grimório
            </span>
            <span className="block truncate font-display text-base font-bold text-foreground group-hover:text-primary">
              {g.title || "Grimório"}
            </span>
            <span className="block text-[11px] text-muted-foreground">
              {list.length} ritual(is) · ler um exige ação completa · clique para abrir
            </span>
          </span>
        </button>
        {list.length > 0 && (
          <button
            type="button"
            onClick={() => setOpen(!open)}
            className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-muted-foreground hover:bg-white/5 hover:text-foreground"
          >
            {open ? "Esconder" : "Ver rituais"}
            <ChevronDown className={`size-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
        )}
      </div>
      {open && (
        <div className="animate-rise space-y-2 border-t border-white/10 p-3">
          {list.map((r) => {
            const el = asElement(r.elements[0]);
            const modes = ritualModes(ritualFromBook(r));
            return (
              <div
                key={r.name}
                className="rounded-lg border border-white/10 bg-black/25 p-3"
                style={elementCardStyle(r.elements[0])}
              >
                <div className="flex items-center gap-2">
                  {el && <ElementIcon element={el} className="size-4 shrink-0" />}
                  <span className="flex-1 text-sm font-semibold text-foreground">{r.name}</span>
                  <span className="text-[10px] text-muted-foreground">
                    {r.circle}º · {RITUAL_COST[r.circle]} PE · {r.execution}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-foreground/85">{r.summary}</p>
                <div className="mt-2">
                  <RitualModeDice modes={modes} skin={skin} onCast={(k) => onCast(r, k)} />
                </div>
                <div className="mt-2 flex flex-wrap gap-3 text-xs">
                  {modes.map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => onCast(r, m.key)}
                      className="flex items-center gap-1 font-semibold text-foreground hover:text-primary"
                    >
                      {m.key === "normal" ? (
                        <>
                          <Sparkles className="size-3.5" /> Conjurar
                        </>
                      ) : (
                        <>
                          {m.label} <span className="text-muted-foreground">(+{m.extra})</span>
                        </>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
          <p className="text-[10px] text-muted-foreground">
            Para trocar os rituais, o nome ou a cor da capa: Inventário → Grimório → Editar.
          </p>
        </div>
      )}
    </div>
  );
}

/** Categoria do item (0 a IV): a salva ou a do texto "Categoria II" vindo de importação. */
function itemCat(it: Item): number | undefined {
  if (it.itemCategory !== undefined) return it.itemCategory;
  const m = /^categoria\s*(iv|iii|ii|i|0|\d)/i.exec(it.category ?? "");
  if (!m) return undefined;
  const v = m[1]!.toUpperCase();
  return ({ "0": 0, I: 1, II: 2, III: 3, IV: 4 } as Record<string, number>)[v] ?? Number(v);
}

/** Caixinha de "em uso" das armas e proteções. */
function GearCheck({
  on,
  label,
  title,
  disabled,
  onChange,
}: {
  on: boolean;
  label: string;
  title: string;
  disabled: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label
      title={title}
      className={`flex cursor-pointer select-none items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors ${on ? "border-primary/60 bg-primary/15 text-foreground" : "border-white/15 text-muted-foreground hover:text-foreground"}`}
    >
      <input
        type="checkbox"
        className="size-3.5 accent-[var(--primary)]"
        checked={on}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}
