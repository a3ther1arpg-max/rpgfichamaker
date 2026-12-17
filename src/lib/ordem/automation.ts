// Automações da ficha de Ordem: soma as modificações de poderes e itens em uso
// e mantém poderes de classe, trilha e origem em dia com o NEX.

import type { Item, Named, Sheet, Skill } from "../sheets";
import { CLASS_FEATURES, ORIGINS, TRAILS } from "./compendium";
import { ITEMS } from "./items";
import { MOD_TARGETS, type Element, type Modifier, type ModTarget } from "./types";

export const fold = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export type ModSource = {
  name: string;
  kind: "poder" | "item" | "ritual";
  mod: Modifier;
  amount: number;
};

export type Effective = {
  /** soma por alvo ("defense", "skill:Luta", "attr:AGI"...) */
  totals: Record<string, number>;
  sources: ModSource[];
  get: (t: ModTarget) => number;
  skillBonus: (skill: string) => number;
  attributes: Record<string, number>;
  spaces: { used: number; limit: number; base: number };
};

const RESISTANCE_SKILLS = ["fortitude", "reflexos", "vontade"];

export function modAmount(mod: Modifier, nex: number) {
  return mod.scaling === "perNex"
    ? mod.value * Math.max(1, Math.floor(Math.min(nex, 100) / 5))
    : mod.value;
}

export function modLabel(mod: Modifier) {
  const t =
    MOD_TARGETS.find((m) => m.key === mod.target)?.label ??
    mod.target.replace(/^skill:/, "").replace(/^attr:/, "");
  const v = `${mod.value >= 0 ? "+" : ""}${mod.value}`;
  return `${v}${mod.scaling === "perNex" ? "/NEX" : ""} ${t}`;
}

/**
 * Armas da aba Combate que não estão no inventário: contam espaço e categoria mesmo assim
 * (personagens; ameaças e armas naturais não). Espaços/categoria vêm do ataque ou do livro.
 */
export function combatWeapons(
  s: Sheet,
): { name: string; spaces: number; category: number; index: number }[] {
  if (s.kind !== "character") return [];
  const inInv = new Set(s.inventory.map((it) => fold(it.name)));
  const out: { name: string; spaces: number; category: number; index: number }[] = [];
  s.attacks.forEach((a, index) => {
    if (!a.name || a.natural || inInv.has(fold(a.name))) return;
    const book = ITEMS.find((it) => it.kind === "Arma" && fold(it.name) === fold(a.name));
    out.push({
      name: a.name,
      spaces: a.spaces ?? book?.spaces ?? 1,
      category: a.itemCategory ?? book?.category ?? 0,
      index,
    });
  });
  return out;
}

/** Itens contam no inventário: espaços × quantidade. */
export function spacesUsed(items: Item[]) {
  return items.reduce((t, it) => t + (it.weight ?? 0) * Math.max(1, it.quantity ?? 1), 0);
}

export function computeEffective(s: Sheet): Effective {
  const on = s.automation !== false;
  const sources: ModSource[] = [];
  const add = (name: string, kind: ModSource["kind"], list?: Modifier[]) => {
    for (const mod of list ?? []) {
      if (!mod || !mod.target || !Number.isFinite(mod.value)) continue;
      sources.push({ name, kind, mod, amount: modAmount(mod, s.level) });
    }
  };
  if (on) {
    for (const a of s.abilities) if (a.active !== false) add(a.name, "poder", a.mods);
    for (const it of s.inventory) if (it.equipped !== false) add(it.name, "item", it.mods);
    // Rituais só contam enquanto estão ativos (ligados ao conjurar ou à mão)
    for (const r of s.rituals) if (r.active === true) add(r.name, "ritual", r.mods);
  }
  const totals: Record<string, number> = {};
  for (const src of sources) totals[src.mod.target] = (totals[src.mod.target] ?? 0) + src.amount;
  const get = (t: ModTarget) => totals[t] ?? 0;

  const attributes: Record<string, number> = {};
  for (const [k, v] of Object.entries(s.attributes)) attributes[k] = v + get(`attr:${k}`);

  const skillBonus = (skill: string) => {
    const f = fold(skill);
    let b = get("allSkills");
    for (const [k, v] of Object.entries(totals))
      if (k.startsWith("skill:") && fold(k.slice(6)) === f) b += v;
    if (RESISTANCE_SKILLS.includes(f)) b += get("resistances");
    return b;
  };

  // Carga: 5 espaços por ponto de Força (Força 0 = 2); Inventário Otimizado soma o Intelecto.
  const FOR = attributes["FOR"] ?? 0;
  const INT = attributes["INT"] ?? 0;
  const optimized =
    on && s.abilities.some((a) => a.active !== false && fold(a.name) === "inventario otimizado");
  const base = (FOR > 0 ? FOR * 5 : 2) + (optimized ? INT * 5 : 0) + get("spaces");
  const limit = s.spacesLimit && s.spacesLimit > 0 ? s.spacesLimit : base;

  return {
    totals,
    sources,
    get,
    skillBonus,
    attributes,
    spaces: {
      used: spacesUsed(s.inventory) + combatWeapons(s).reduce((t, w) => t + w.spaces, 0),
      limit,
      base,
    },
  };
}

/** Bônus total de uma perícia salva + automações. */
export function skillTotal(sk: Skill | undefined, eff: Effective, name: string) {
  return (sk?.bonus ?? 0) + eff.skillBonus(name);
}

/** Elementos: cor, fundo e rótulo (fundos sutis, combinando com o tema escuro). */
export const ELEMENT_STYLE: Record<
  Element,
  { color: string; bg: string; border: string; glow: string }
> = {
  Sangue: {
    color: "oklch(0.68 0.2 25)",
    bg: "linear-gradient(135deg, oklch(0.3 0.12 25 / 0.55), oklch(0.16 0.04 25 / 0.35) 60%, transparent)",
    border: "oklch(0.55 0.2 25 / 0.45)",
    glow: "oklch(0.55 0.2 25 / 0.35)",
  },
  Morte: {
    color: "oklch(0.78 0 0)",
    bg: "linear-gradient(135deg, oklch(0.24 0.01 270 / 0.75), oklch(0.12 0 0 / 0.4) 60%, transparent)",
    border: "oklch(0.55 0.01 270 / 0.45)",
    glow: "oklch(0.6 0 0 / 0.25)",
  },
  Conhecimento: {
    color: "oklch(0.83 0.14 85)",
    bg: "linear-gradient(135deg, oklch(0.35 0.08 85 / 0.5), oklch(0.17 0.03 85 / 0.3) 60%, transparent)",
    border: "oklch(0.7 0.13 85 / 0.45)",
    glow: "oklch(0.75 0.14 85 / 0.3)",
  },
  Energia: {
    color: "oklch(0.75 0.18 310)",
    bg: "linear-gradient(135deg, oklch(0.32 0.13 310 / 0.55), oklch(0.16 0.05 310 / 0.35) 60%, transparent)",
    border: "oklch(0.6 0.18 310 / 0.45)",
    glow: "oklch(0.6 0.2 310 / 0.35)",
  },
  Medo: {
    color: "oklch(0.82 0.08 210)",
    bg: "linear-gradient(135deg, oklch(0.34 0.05 215 / 0.5), oklch(0.18 0.02 225 / 0.3) 60%, transparent)",
    border: "oklch(0.72 0.08 210 / 0.45)",
    glow: "oklch(0.78 0.08 210 / 0.3)",
  },
};

export function asElement(v?: string | null): Element | undefined {
  const f = fold(v ?? "");
  if (!f) return undefined;
  if (f.startsWith("sang")) return "Sangue";
  if (f.startsWith("mort")) return "Morte";
  if (f.startsWith("conh")) return "Conhecimento";
  if (f.startsWith("ener")) return "Energia";
  if (f.startsWith("medo")) return "Medo";
  return undefined;
}

function has(list: Named[], name: string) {
  const f = fold(name);
  return list.some((a) => fold(a.name) === f);
}

/**
 * Poderes que a ficha deveria ter pela classe, trilha e origem no NEX atual.
 * Só adiciona (nunca apaga o que o jogador escreveu). Retorna o patch ou null se nada mudou.
 */
export function syncProgression(s: Sheet): Partial<Sheet> | null {
  if (s.system !== "ordem" || s.automation === false) return null;
  const abilities = [...s.abilities];
  let skills = s.skills;
  const nex = s.level;

  const cls = Object.keys(CLASS_FEATURES).find(
    (c) => fold(c) === fold(s.className ?? "") || fold(s.className ?? "").includes(fold(c)),
  );
  if (cls) {
    for (const f of CLASS_FEATURES[cls]!) {
      if (f.nex <= nex && !has(abilities, f.name))
        abilities.push({
          name: f.name,
          description: f.summary,
          tag: "Classe",
          source: `Classe: ${cls}`,
        });
    }
  }
  const trail = TRAILS.find((t) => fold(t.name) === fold(s.trail ?? ""));
  if (trail) {
    for (const p of trail.powers) {
      if (p.nex <= nex && !has(abilities, p.name)) {
        abilities.push({
          name: p.name,
          description: p.summary,
          tag: "Trilha",
          source: `Trilha: ${trail.name}`,
          ...(p.mods ? { mods: p.mods } : {}),
        });
      }
    }
  }
  const origin = ORIGINS.find((o) => fold(o.name) === fold(s.origin ?? ""));
  if (origin) {
    if (!has(abilities, origin.power.name)) {
      abilities.push({
        name: origin.power.name,
        description: origin.power.summary,
        tag: "Origem",
        source: `Origem: ${origin.name}`,
        ...(origin.power.mods ? { mods: origin.power.mods } : {}),
      });
    }
    // Perícias treinadas da origem (só sobe de destreinado para treinado)
    const missing = origin.skills.filter(
      (name) =>
        !skills.some(
          (sk) => fold(sk.name) === fold(name) && fold(sk.grade ?? "") !== "destreinado",
        ),
    );
    if (missing.length) {
      skills = [
        ...skills.filter((sk) => !missing.some((m) => fold(m) === fold(sk.name))),
        ...missing.map((name) => {
          const old = s.skills.find((sk) => fold(sk.name) === fold(name));
          const other = old ? (old.bonus ?? 0) : 0;
          return {
            name,
            grade: "Treinado",
            bonus: 5 + other,
            ...(old?.attribute ? { attribute: old.attribute } : {}),
          };
        }),
      ];
    }
  }
  if (abilities.length === s.abilities.length && skills === s.skills) return null;
  return { abilities, skills };
}
