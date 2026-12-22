// Peças da ficha de Ordem: ícones de elemento, editor de automações e o seletor do compêndio.

import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Portal } from "@/components/Portal";
import {
  BookOpen,
  Droplet,
  Eye,
  Ghost,
  Wrench,
  Plus,
  Search,
  Skull,
  Sparkles,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { ELEMENT_STYLE, fold, modLabel } from "@/lib/ordem/automation";
import {
  ATTR_NAMES,
  isSwap,
  ELEMENTS,
  MOD_TARGETS,
  type Element,
  type Modifier,
  type ModTarget,
} from "@/lib/ordem/types";
import { OP_SKILLS_LIST } from "@/lib/ordem/skills";
import { parseMods } from "@/lib/ordem/parse-mod";
import {
  SLOT_LABEL,
  categoryStep,
  findUpgrade,
  upgradesFor,
  type AppliedUpgrade,
  type UpgradeSlot,
} from "@/lib/ordem/item-mods";

export function ElementIcon({
  element,
  className = "size-3.5",
}: {
  element?: Element | undefined;
  className?: string;
}) {
  if (!element) return <Sparkles className={className} />;
  // Símbolo do elemento (imagem branca usada como máscara, pintada com a cor do elemento)
  const url = `/elements/${ELEMENT_FILE[element]}.png`;
  return (
    <span
      aria-hidden
      className={`inline-block shrink-0 ${className}`}
      style={{
        backgroundColor: ELEMENT_STYLE[element].color,
        WebkitMaskImage: `url(${url})`,
        maskImage: `url(${url})`,
        WebkitMaskSize: "contain",
        maskSize: "contain",
        WebkitMaskRepeat: "no-repeat",
        maskRepeat: "no-repeat",
        WebkitMaskPosition: "center",
        maskPosition: "center",
      }}
    />
  );
}

const ELEMENT_FILE: Record<Element, string> = {
  Sangue: "sangue",
  Morte: "morte",
  Conhecimento: "conhecimento",
  Energia: "energia",
  Medo: "medo",
};

/** Símbolo de desconjuração (decoração). */
export function DesconjuracaoMark({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`pointer-events-none block ${className}`}
      style={{
        backgroundColor: "var(--primary)",
        WebkitMaskImage: "url(/elements/desconjuracao.png)",
        maskImage: "url(/elements/desconjuracao.png)",
        WebkitMaskSize: "contain",
        maskSize: "contain",
        WebkitMaskRepeat: "no-repeat",
        maskRepeat: "no-repeat",
      }}
    />
  );
}

export function ElementChip({ element }: { element?: Element | undefined }) {
  if (!element) return null;
  const st = ELEMENT_STYLE[element];
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold"
      style={{ borderColor: st.border, color: st.color, background: "oklch(0 0 0 / 0.35)" }}
    >
      <ElementIcon element={element} className="size-3" />
      {element}
    </span>
  );
}

export function ElementSelect({
  value,
  onChange,
}: {
  value?: Element | undefined;
  onChange: (v: Element | undefined) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {ELEMENTS.map((el) => {
        const on = value === el;
        const st = ELEMENT_STYLE[el];
        return (
          <button
            key={el}
            type="button"
            onClick={() => onChange(on ? undefined : el)}
            className="flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-all"
            style={
              on
                ? {
                    borderColor: st.border,
                    color: st.color,
                    background: st.bg,
                    boxShadow: `0 0 12px ${st.glow}`,
                  }
                : { borderColor: "oklch(1 0 0 / 0.1)", color: "oklch(0.7 0 0)" }
            }
          >
            <ElementIcon element={el} className="size-3" /> {el}
          </button>
        );
      })}
    </div>
  );
}

/** Vários elementos (itens como componentes ritualísticos, amarras, scanner). */
export function ElementMultiSelect({
  value,
  onChange,
  readOnly,
  options,
}: {
  value?: Element[] | undefined;
  onChange: (v: Element[]) => void;
  readOnly?: boolean | undefined;
  /** só estes elementos (ex.: os do ritual) */
  options?: readonly Element[] | undefined;
}) {
  const list = value ?? [];
  return (
    <div className="flex flex-wrap gap-1.5">
      {(options?.length ? options : ELEMENTS).map((el) => {
        const on = list.includes(el);
        const st = ELEMENT_STYLE[el];
        return (
          <button
            key={el}
            type="button"
            disabled={readOnly}
            onClick={() => onChange(on ? list.filter((x) => x !== el) : [...list, el])}
            className="flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-all disabled:cursor-default"
            style={
              on
                ? {
                    borderColor: st.border,
                    color: st.color,
                    background: st.bg,
                    boxShadow: `0 0 12px ${st.glow}`,
                  }
                : { borderColor: "oklch(1 0 0 / 0.1)", color: "oklch(0.6 0 0)", opacity: 0.7 }
            }
          >
            <ElementIcon element={el} className="size-3" /> {el}
          </button>
        );
      })}
    </div>
  );
}

const TARGET_GROUPS: { label: string; items: { key: ModTarget; label: string }[] }[] = [
  { label: "Combate e regras", items: MOD_TARGETS.filter((m) => !m.key.startsWith("attr:")) },
  { label: "Atributos", items: MOD_TARGETS.filter((m) => m.key.startsWith("attr:")) },
  {
    label: "Perícias",
    items: OP_SKILLS_LIST.map((n) => ({ key: `skill:${n}` as ModTarget, label: n })),
  },
];

/** Lista editável de modificações automáticas (várias por poder/item). */
export function ModsEditor({
  mods,
  onChange,
}: {
  mods?: Modifier[] | undefined;
  onChange: (m: Modifier[]) => void;
}) {
  const list = mods ?? [];
  const patch = (i: number, p: Partial<Modifier>) =>
    onChange(list.map((m, j) => (j === i ? { ...m, ...p } : m)));
  return (
    <div className="rounded-xl border border-dashed border-white/10 bg-black/20 p-3">
      <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        <Zap className="size-3 text-primary" /> Automações
        <span className="font-normal normal-case tracking-normal">
          — somadas na ficha enquanto estiverem ativas
        </span>
      </div>
      <div className="space-y-2">
        {list.map((m, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <select
              aria-label="O que modifica"
              className="min-w-0 flex-1 rounded-md border border-white/10 bg-black/40 px-2 py-1.5 text-xs text-foreground focus:border-primary focus:outline-none"
              value={m.target}
              onChange={(e) => {
                const target = e.target.value as ModTarget;
                patch(
                  i,
                  isSwap(target)
                    ? { target, value: 0, attr: m.attr ?? "VIG", scaling: "flat" }
                    : { target, attr: undefined },
                );
              }}
            >
              {TARGET_GROUPS.map((g) => (
                <optgroup key={g.label} label={g.label} className="bg-card">
                  {g.items.map((t) => (
                    <option key={t.key} value={t.key} className="bg-card">
                      {t.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            {isSwap(m.target) ? (
              <select
                aria-label="Atributo usado"
                className="rounded-md border border-white/10 bg-black/40 px-2 py-1.5 text-xs text-foreground focus:border-primary focus:outline-none"
                value={m.attr ?? "VIG"}
                onChange={(e) => patch(i, { attr: e.target.value })}
              >
                {Object.entries(ATTR_NAMES).map(([k, n]) => (
                  <option key={k} value={k} className="bg-card">
                    usa {n}
                  </option>
                ))}
              </select>
            ) : (
              <>
                <input
                  type="number"
                  aria-label="Valor"
                  className="w-16 rounded-md border border-white/10 bg-black/40 px-2 py-1.5 text-center text-xs text-foreground focus:border-primary focus:outline-none"
                  value={m.value}
                  onChange={(e) => patch(i, { value: Number(e.target.value) })}
                />
                <label
                  className="flex items-center gap-1 text-[11px] text-muted-foreground"
                  title="Multiplica pelo NEX (a cada 5%)"
                >
                  <input
                    type="checkbox"
                    className="accent-[var(--primary)]"
                    checked={m.scaling === "perNex"}
                    onChange={(e) => patch(i, { scaling: e.target.checked ? "perNex" : "flat" })}
                  />
                  por NEX
                </label>
              </>
            )}
            <button
              type="button"
              aria-label="Remover automação"
              onClick={() => onChange(list.filter((_, j) => j !== i))}
              className="p-1 text-muted-foreground hover:text-destructive"
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() => onChange([...list, { target: "defense", value: 1 }])}
        className="mt-2 flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
      >
        <Plus className="size-3" /> Adicionar modificação
      </button>
      <WrittenMods onAdd={(m) => onChange([...list, ...m])} />
    </div>
  );
}

/** Campo livre: a pessoa escreve a modificação e o sistema transforma em automação. */
function WrittenMods({ onAdd }: { onAdd: (m: Modifier[]) => void }) {
  const [text, setText] = useState("");
  const preview = useMemo(() => parseMods(text), [text]);
  const apply = () => {
    if (!preview.length) return;
    onAdd(preview);
    setText("");
  };
  return (
    <div className="mt-3 border-t border-white/5 pt-3">
      <div className="flex gap-2">
        <input
          aria-label="Escrever modificação"
          className="min-w-0 flex-1 rounded-md border border-white/10 bg-black/40 px-2 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none"
          placeholder='Escreva: "Vigor no lugar de Presença no PE e DT", "+2 Defesa, +1 Luta"...'
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              apply();
            }
          }}
        />
        <button
          type="button"
          disabled={!preview.length}
          onClick={apply}
          className="rounded-md bg-primary px-2.5 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-40"
        >
          Aplicar
        </button>
      </div>
      {text.trim() && (
        <div className="mt-1.5 text-[11px] text-muted-foreground">
          {preview.length ? (
            <span className="flex flex-wrap items-center gap-1">
              Entendi: <ModChips mods={preview} />
            </span>
          ) : (
            "Não entendi ainda — cite o alvo (Defesa, DT, PE, uma perícia...) e o valor ou o atributo."
          )}
        </div>
      )}
    </div>
  );
}

export function ModChips({ mods, dim }: { mods?: Modifier[] | undefined; dim?: boolean }) {
  if (!mods?.length) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {mods.map((m, i) => (
        <span
          key={i}
          className={`inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${dim ? "border-white/10 text-muted-foreground line-through" : "border-primary/30 bg-primary/10 text-primary"}`}
        >
          <Zap className="size-2.5" />
          {modLabel(m)}
        </span>
      ))}
    </span>
  );
}

/** Interruptor pequeno (automação ligada/desligada, item em uso...). */
export function Toggle({
  on,
  onChange,
  label,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!on);
      }}
      className={`relative h-5 w-9 shrink-0 rounded-full border transition-colors ${on ? "border-primary/60 bg-primary/30" : "border-white/15 bg-white/5"}`}
    >
      <span
        className={`absolute top-0.5 size-3.5 rounded-full transition-all duration-200 ${on ? "left-[18px] bg-primary shadow-[0_0_8px_var(--primary)]" : "left-0.5 bg-muted-foreground/70"}`}
      />
    </button>
  );
}

export type PickerEntry = {
  key: string;
  name: string;
  group: string;
  /** subdivisão dentro do grupo (ex.: uma trilha da classe) */
  sub?: string | undefined;
  subtitle?: string | undefined;
  summary?: string | undefined;
  element?: Element | undefined;
  chips?: (string | undefined | false)[];
};

/** Janela de busca no compêndio: filtra por grupo e texto; clicar adiciona na ficha. */
export function CompendiumPicker({
  title,
  entries,
  groups,
  onPick,
  onClose,
  owned,
  initialGroup,
  header,
}: {
  initialGroup?: string | undefined;
  /** controles extras no topo (ex.: livros ligados) */
  header?: ReactNode;
  title: string;
  entries: PickerEntry[];
  groups: string[];
  onPick: (key: string) => void;
  onClose: () => void;
  owned?: Set<string>;
}) {
  const [q, setQ] = useState("");
  const [group, setGroupRaw] = useState<string>(
    initialGroup && groups.includes(initialGroup) ? initialGroup : "Todos",
  );
  const [sub, setSub] = useState<string | null>(null);
  const setGroup = (g: string) => {
    setGroupRaw(g);
    setSub(null);
  };
  const subs = useMemo(() => {
    const seen: string[] = [];
    for (const e of entries)
      if (e.group === group && e.sub && !seen.includes(e.sub)) seen.push(e.sub);
    return seen;
  }, [entries, group]);
  const [element, setElement] = useState<Element | undefined>();
  const [added, setAdded] = useState<Set<string>>(new Set());
  const list = useMemo(
    () =>
      entries.filter(
        (e) =>
          (group === "Todos" || e.group === group) &&
          (!sub || e.sub === sub) &&
          (!element || e.element === element) &&
          (!q || fold(`${e.name} ${e.summary ?? ""} ${e.subtitle ?? ""}`).includes(fold(q))),
      ),
    [entries, group, sub, element, q],
  );
  const hasElements = entries.some((e) => e.element && (group === "Todos" || e.group === group));
  return (
    <Portal>
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-6"
        onClick={onClose}
      >
        <div
          className="animate-rise flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-white/10 bg-[oklch(0.13_0_0)] shadow-2xl sm:rounded-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-3 border-b border-border px-5 py-4">
            <BookOpen className="size-5 text-primary" />
            <h3 className="flex-1 font-display text-base font-bold tracking-wide text-foreground">
              {title}
            </h3>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="rounded-md p-1 text-muted-foreground hover:bg-white/10 hover:text-foreground"
            >
              <X className="size-5" />
            </button>
          </div>
          <div className="space-y-3 border-b border-border px-5 py-3">
            {header}
            <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/30 px-3 focus-within:border-primary/60">
              <Search className="size-4 text-muted-foreground" />
              <input
                autoFocus
                className="w-full bg-transparent py-2 text-sm focus:outline-none"
                placeholder="Buscar pelo nome ou efeito..."
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
              {["Todos", ...groups].map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGroup(g)}
                  className={`shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${group === g ? "border-primary/60 bg-primary/15 text-foreground" : "border-white/10 text-muted-foreground hover:text-foreground"}`}
                >
                  {g}
                </button>
              ))}
            </div>
            {subs.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {[null, ...subs].map((x) => {
                  const on = sub === x;
                  const isTrail = x?.startsWith("Trilha: ");
                  return (
                    <button
                      key={x ?? "tudo"}
                      type="button"
                      onClick={() => setSub(x)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${on ? "border-primary bg-primary text-primary-foreground" : isTrail ? "border-primary/30 bg-primary/[0.06] text-foreground hover:border-primary/60" : "border-white/10 text-muted-foreground hover:text-foreground"}`}
                    >
                      {x === null ? "Tudo" : isTrail ? x.slice(8) : x}
                      {x !== null && (
                        <span className="ml-1 opacity-60">
                          {entries.filter((e) => e.group === group && e.sub === x).length}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
            {hasElements && <ElementSelect value={element} onChange={setElement} />}
          </div>
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
            {list.length === 0 && (
              <p className="py-10 text-center text-sm text-muted-foreground">Nada encontrado.</p>
            )}
            {list.map((e, i) => {
              const st = e.element ? ELEMENT_STYLE[e.element] : null;
              const done = added.has(e.key) || owned?.has(fold(e.name));
              const header =
                group !== "Todos" && !sub && e.sub && e.sub !== list[i - 1]?.sub ? e.sub : null;
              return (
                <Fragment key={e.key}>
                  {header && (
                    <button
                      type="button"
                      onClick={() => setSub(header)}
                      className="flex w-full items-center gap-2 pt-2 text-left text-[11px] font-bold uppercase tracking-[0.18em] text-primary hover:underline"
                    >
                      {header}
                      <span className="h-px flex-1 bg-gradient-to-r from-primary/40 to-transparent" />
                    </button>
                  )}
                  <button
                    key={e.key}
                    type="button"
                    onClick={() => {
                      onPick(e.key);
                      setAdded((s) => new Set(s).add(e.key));
                    }}
                    style={{
                      animationDelay: `${Math.min(i, 15) * 18}ms`,
                      ...(st ? { background: st.bg, borderColor: st.border } : {}),
                    }}
                    className="group flex w-full animate-rise items-start gap-3 rounded-xl border border-border bg-card/60 px-4 py-3 text-left transition-all hover:-translate-y-px hover:border-primary/50"
                  >
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-black/40">
                      <ElementIcon element={e.element} className="size-4 text-primary" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">{e.name}</span>
                        {e.chips
                          ?.filter((c): c is string => !!c)
                          .map((c) => (
                            <span
                              key={c}
                              className="rounded-full border border-white/10 bg-black/30 px-2 py-0.5 text-[10px] text-muted-foreground"
                            >
                              {c}
                            </span>
                          ))}
                      </span>
                      {e.subtitle && (
                        <span className="block text-[11px] text-muted-foreground">
                          {e.subtitle}
                        </span>
                      )}
                      {e.summary && (
                        <span className="mt-1 block text-xs leading-relaxed text-foreground/75">
                          {e.summary}
                        </span>
                      )}
                    </span>
                    <span
                      className={`mt-1 flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors ${done ? "bg-primary/20 text-primary" : "text-muted-foreground group-hover:text-primary"}`}
                    >
                      {done ? (
                        "Na ficha"
                      ) : (
                        <>
                          <Plus className="size-3" /> Adicionar
                        </>
                      )}
                    </span>
                  </button>
                </Fragment>
              );
            })}
          </div>
        </div>
      </div>
    </Portal>
  );
}

/**
 * Modificações e maldições de um item. Só lista as que cabem no tipo do item;
 * ao aplicar/remover, avisa quanto a categoria e os espaços mudam.
 */
export function UpgradesEditor({
  slots,
  value,
  onChange,
}: {
  slots: UpgradeSlot[];
  value?: AppliedUpgrade[] | undefined;
  onChange: (list: AppliedUpgrade[], categoryDelta: number, spacesDelta: number) => void;
}) {
  const list = value ?? [];
  if (!slots.length)
    return (
      <p className="text-[11px] text-muted-foreground">
        Modificações e maldições só valem para armas, munições, proteções e acessórios (kits,
        utensílios e vestimentas). Mude o tipo do item para ver as opções.
      </p>
    );
  const has = (n: string, k: string) => list.some((u) => u.name === n && u.kind === k);
  const add = (kind: "mod" | "curse", name: string) => {
    const u = upgradesFor(slots, kind).find((x) => x.name === name);
    if (!u) return;
    onChange([...list, { name, kind }], categoryStep(list, kind), u.spaces ?? 0);
  };
  const remove = (i: number) => {
    const a = list[i]!;
    const rest = list.filter((_, j) => j !== i);
    onChange(rest, -categoryStep(rest, a.kind), -(findUpgrade(a)?.spaces ?? 0));
  };
  const sel =
    "min-w-0 flex-1 rounded-md border border-white/10 bg-black/40 px-2 py-1.5 text-xs text-foreground focus:border-primary focus:outline-none";
  return (
    <div className="rounded-xl border border-dashed border-white/10 bg-black/20 p-3">
      <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        <Wrench className="size-3 text-primary" /> Modificações e maldições
        <span className="font-normal normal-case tracking-normal">
          — {slots.map((s) => SLOT_LABEL[s]).join(" / ")}
        </span>
      </div>
      {list.length > 0 && (
        <div className="mb-2 space-y-1.5">
          {list.map((a, i) => {
            const u = findUpgrade(a);
            const st = u?.element ? ELEMENT_STYLE[u.element] : null;
            return (
              <div
                key={`${a.kind}-${a.name}`}
                className="flex flex-wrap items-center gap-2 rounded-lg border px-2 py-1.5 text-xs"
                style={
                  st
                    ? { borderColor: st.border, background: st.bg }
                    : { borderColor: "oklch(1 0 0 / 0.1)" }
                }
              >
                {u?.element ? (
                  <ElementIcon element={u.element} className="size-3.5" />
                ) : (
                  <Wrench className="size-3 text-primary" />
                )}
                <span
                  className="font-semibold text-foreground"
                  style={st ? { color: st.color } : {}}
                >
                  {a.kind === "curse" ? "Maldição: " : ""}
                  {a.name}
                </span>
                <span className="min-w-0 flex-1 text-muted-foreground">{u?.summary}</span>
                {u?.skill && (
                  <select
                    aria-label="Perícia"
                    className="rounded-md border border-white/10 bg-black/40 px-1.5 py-1 text-[11px] text-foreground"
                    value={a.skill ?? ""}
                    onChange={(e) =>
                      onChange(
                        list.map((x, j) =>
                          j === i ? { ...x, skill: e.target.value || undefined } : x,
                        ) as AppliedUpgrade[],
                        0,
                        0,
                      )
                    }
                  >
                    <option value="" className="bg-card">
                      Escolher perícia…
                    </option>
                    {OP_SKILLS_LIST.map((n) => (
                      <option key={n} value={n} className="bg-card">
                        {n}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  aria-label={`Remover ${a.name}`}
                  onClick={() => remove(i)}
                  className="p-0.5 text-muted-foreground hover:text-destructive"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <select
          aria-label="Adicionar modificação"
          className={sel}
          value=""
          onChange={(e) => add("mod", e.target.value)}
        >
          <option value="" className="bg-card">
            + Modificação (+I na categoria)
          </option>
          {upgradesFor(slots, "mod")
            .filter((u) => !has(u.name, "mod"))
            .map((u) => (
              <option key={u.name} value={u.name} className="bg-card">
                {u.name} — {u.summary}
              </option>
            ))}
        </select>
        <select
          aria-label="Adicionar maldição"
          className={sel}
          value=""
          onChange={(e) => add("curse", e.target.value)}
        >
          <option value="" className="bg-card">
            + Maldição ({list.some((u) => u.kind === "curse") ? "+I" : "+II"} na categoria)
          </option>
          {upgradesFor(slots, "curse")
            .filter((u) => !has(u.name, "curse"))
            .map((u) => (
              <option key={u.name} value={u.name} className="bg-card">
                {u.element} · {u.name} — {u.summary}
              </option>
            ))}
        </select>
      </div>
    </div>
  );
}

/** Modificações/maldições aplicadas, em etiquetas. */
export function UpgradeChips({ list }: { list?: AppliedUpgrade[] | undefined }) {
  if (!list?.length) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {list.map((a) => {
        const u = findUpgrade(a);
        const st = u?.element ? ELEMENT_STYLE[u.element] : null;
        return (
          <span
            key={`${a.kind}-${a.name}`}
            title={u?.summary}
            className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold"
            style={
              st
                ? { borderColor: st.border, color: st.color, background: st.bg }
                : { borderColor: "oklch(1 0 0 / 0.15)", color: "oklch(0.85 0 0)" }
            }
          >
            {u?.element ? (
              <ElementIcon element={u.element} className="size-2.5" />
            ) : (
              <Wrench className="size-2.5" />
            )}
            {a.name}
            {a.skill ? ` (${a.skill})` : ""}
          </span>
        );
      })}
    </span>
  );
}
