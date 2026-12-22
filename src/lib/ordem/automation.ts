// Automações da ficha de Ordem: soma as modificações de poderes e itens em uso
// e mantém poderes de classe, trilha e origem em dia com o NEX.

import type { Item, Named, Sheet, Skill } from "../sheets";
import { CLASS_FEATURES, ORIGINS, TRAILS, isSurvivor } from "./compendium";
import { ITEMS } from "./items";
import { bookItem, gearKind, upgradeMods } from "./item-mods";
import {
  ATTR_NAMES,
  MOD_TARGETS,
  isSwap,
  type Element,
  type Modifier,
  type ModTarget,
} from "./types";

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

const SWAP_LABEL: Record<string, string> = { pvAttr: "PV", peAttr: "PE", dtAttr: "DT" };

export function modLabel(mod: Modifier) {
  if (isSwap(mod.target))
    return `${SWAP_LABEL[mod.target]} usa ${ATTR_NAMES[mod.attr ?? ""] ?? mod.attr ?? "?"}`;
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
    for (const it of s.inventory)
      if (it.equipped !== false)
        add(it.name, "item", [
          // proteção importada sem automação: usa a do livro (Defesa)
          ...(it.mods ?? (gearKind(it) === "Proteção" ? (bookItem(it.name)?.mods ?? []) : [])),
          ...upgradeMods(it.upgrades),
        ]);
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
/** Trilhas e origens a mais (dos livros ligados na ficha), no mesmo formato das do livro base. */
export type ExtraProgression = {
  trails?: {
    name: string;
    className: string;
    powers: { name: string; nex: number; summary: string }[];
  }[];
  origins?: { name: string; skills: string[]; power: { name: string; summary: string } }[];
};

export function syncProgression(s: Sheet, extra: ExtraProgression = {}): Partial<Sheet> | null {
  if (s.system !== "ordem" || s.automation === false) return null;
  const allTrails: {
    name: string;
    className: string;
    powers: { name: string; nex: number; summary: string; mods?: Modifier[] }[];
  }[] = [...TRAILS, ...(extra.trails ?? [])];
  const allOrigins: {
    name: string;
    skills: string[];
    power: { name: string; summary: string; mods?: Modifier[] };
  }[] = [...ORIGINS, ...(extra.origins ?? [])];
  let abilities = [...s.abilities];
  let skills = s.skills;
  // o Sobrevivente evolui por estágio (1 a 5): as habilidades dele usam o estágio no lugar do NEX
  const nex = isSurvivor(s.className) ? (s.stage ?? 1) : s.level;
  const before = abilities.length;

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
  const trail = allTrails.find((t) => fold(t.name) === fold(s.trail ?? ""));
  if (trail) {
    // Trocou de trilha: sai o que era de outra trilha do livro
    const mine = new Set(trail.powers.map((p) => fold(p.name)));
    const others = new Set(
      allTrails.filter((t) => t !== trail).flatMap((t) => t.powers.map((p) => fold(p.name))),
    );
    abilities = abilities.filter(
      (a) =>
        mine.has(fold(a.name)) ||
        !(
          (a.source?.startsWith("Trilha:") && a.source !== `Trilha: ${trail.name}`) ||
          (a.tag === "Trilha" && others.has(fold(a.name)))
        ),
    );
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
  const origin = allOrigins.find((o) => fold(o.name) === fold(s.origin ?? ""));
  if (origin) {
    // Trocou de origem: o poder da origem antiga sai (e as perícias que ele treinou voltam)
    const others = new Set(allOrigins.filter((o) => o !== origin).map((o) => fold(o.power.name)));
    abilities = abilities.filter((a) => {
      if (fold(a.name) === fold(origin.power.name)) return true;
      const stale =
        (a.source?.startsWith("Origem:") && a.source !== `Origem: ${origin.name}`) ||
        ((a.tag === "Origem" || !a.tag) && others.has(fold(a.name)));
      if (stale && a.skills?.length) {
        const drop = new Set(a.skills.map(fold));
        skills = skills.filter(
          (sk) => !(drop.has(fold(sk.name)) && fold(sk.grade ?? "") === "treinado"),
        );
      }
      return !stale;
    });
    if (!has(abilities, origin.power.name)) {
      abilities.push({
        name: origin.power.name,
        description: origin.power.summary,
        tag: "Origem",
        source: `Origem: ${origin.name}`,
        ...(origin.power.mods ? { mods: origin.power.mods } : {}),
      });
    }
  }
  // Grimório Ritualístico: o poder vem com o item "Grimório" (0 categoria, 1 espaço)
  let inventory = s.inventory;
  if (has(abilities, "Grimório Ritualístico") && !inventory.some((it) => it.grimoire)) {
    inventory = [
      ...inventory,
      {
        name: "Grimório",
        quantity: 1,
        weight: 1,
        category: "Geral",
        grimoire: { rituals: [] },
        notes:
          "Grimório Ritualístico: guarda rituais de 1º e 2º círculos em número igual ao seu Intelecto. Ler um ritual dele exige uma ação completa.",
      },
    ];
  }
  const same = abilities.length === before && abilities.every((a, i) => a === s.abilities[i]);
  if (same && skills === s.skills && inventory === s.inventory) return null;
  return { abilities, skills, inventory };
}
