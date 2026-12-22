// Perfil de ataque calculado pela ficha (Ordem Paranormal): o mesmo cálculo na ficha e no combate.
// Teste (perícia/atributo + bônus), margem e multiplicador de crítico, dano e alcance.
import type { Attack, Sheet } from "@/lib/sheets";
import { computeEffective, fold, type Effective } from "./automation";
import { weaponEffect, type AppliedUpgrade } from "./item-mods";
import { OP_SKILLS } from "./skills";
import { ATTR_NAMES } from "./types";

const GRADE_VALUE: Record<string, number> = { treinado: 5, veterano: 10, expert: 15 };

/** Alcances de Ordem Paranormal em metros. */
export const RANGE_METERS: Record<string, number> = {
  "corpo a corpo": 1.5,
  adjacente: 1.5,
  toque: 1.5,
  curto: 9,
  medio: 18,
  longo: 36,
  extremo: 90,
};

/** "Curto", "médio (18m)", "corpo a corpo" → metros (null = sem limite conhecido). */
export function rangeMeters(label?: string | null): number | null {
  if (!label) return 1.5;
  const f = fold(label);
  const m = /(\d+(?:[.,]\d+)?)\s*m\b/.exec(f);
  if (m) return Number(m[1]!.replace(",", "."));
  for (const [k, v] of Object.entries(RANGE_METERS)) if (f.includes(k)) return v;
  if (f === "—" || f === "-" || !f.trim()) return 1.5;
  return null;
}

export type AttackProfile = {
  name: string;
  /** perícia ou atributo usado no teste */
  label: string;
  /** valor do atributo (quantos d20) */
  attribute: number;
  bonus: number;
  /** expressão rolada em dobro no crítico (dados da arma) */
  dice: string;
  /** parte fixa: bônus de dano e dados extras que não multiplicam */
  fixed: string;
  critRange: number;
  critMultiplier: number;
  range: string;
  rangeMeters: number | null;
  /** expressão livre do teste (quando a ficha escreve "1d20+5" no lugar da perícia) */
  testExpression?: string;
};

/** Primeira fórmula de dano ("1d6/1d8" → "1d6"; "3d4+8 corte (...)" → "3d4+8"). */
const firstDamage = (d?: string) => {
  const first = (d ?? "").split("/")[0]!.trim();
  if (/^\d+d\d+(\s*[+-]\s*\d+(d\d+)?)*$/i.test(first)) return first;
  return /\d+d\d+(?:\s*[+-]\s*\d+(?:d\d+)?)*/i.exec(d ?? "")?.[0]?.replace(/\s+/g, "") ?? first;
};

/** Acha um ataque da ficha pelo nome (exato, depois parcial). */
export function findAttack(s: Sheet, name: string): Attack | undefined {
  const f = fold(name);
  return (
    s.attacks.find((a) => fold(a.name) === f) ??
    s.attacks.find((a) => fold(a.name).includes(f) || f.includes(fold(a.name)))
  );
}

function skillTotalOf(s: Sheet, eff: Effective, name: string) {
  const saved = s.skills.find((sk) => fold(sk.name) === fold(name));
  const training = GRADE_VALUE[fold(saved?.grade ?? "")] ?? 0;
  return (saved?.bonus ?? training) + eff.skillBonus(name);
}

/** Modificações e maldições da arma (nela ou no item do inventário com o mesmo nome). */
export function weaponUpgrades(s: Sheet, a: Attack): AppliedUpgrade[] {
  const inv = s.inventory.find((it) => fold(it.name) === fold(a.name));
  const all = [...(a.upgrades ?? []), ...(inv?.upgrades ?? [])];
  return all.filter((u, i) => all.findIndex((x) => x.name === u.name && x.kind === u.kind) === i);
}

export function attackProfile(
  s: Sheet,
  a: Attack,
  eff: Effective = computeEffective(s),
): AttackProfile {
  const w = weaponEffect(weaponUpgrades(s, a));
  // teste: "Luta", "Pontaria +2", "FOR" ou vazio (Luta corpo a corpo / Pontaria com alcance)
  const raw = (a.test ?? "").trim();
  const ranged = !!a.range && a.range !== "—";
  let label = "";
  let attribute = 1;
  let bonus = (a.attackBonus ?? 0) + eff.get("attack") + w.attack;
  let testExpression: string | undefined;
  if (/\d*d\d+/i.test(raw)) {
    testExpression = raw;
    label = raw;
  } else {
    let textBonus = 0;
    const name = raw
      .replace(/([+-])\s*(\d+)/g, (_, sg: string, n: string) => {
        textBonus += (sg === "-" ? -1 : 1) * Number(n);
        return " ";
      })
      .trim();
    const pick = name || (ranged ? "Pontaria" : "Luta");
    const sk =
      OP_SKILLS.find((x) => fold(x.name) === fold(pick)) ??
      OP_SKILLS.find((x) => fold(pick).includes(fold(x.name)));
    bonus += textBonus;
    if (sk) {
      const saved = s.skills.find((x) => fold(x.name) === fold(sk.name));
      const attr =
        saved?.attribute && saved.attribute in eff.attributes ? saved.attribute : sk.attr;
      label = sk.name;
      attribute = eff.attributes[attr] ?? 0;
      bonus += skillTotalOf(s, eff, sk.name);
    } else {
      const key = Object.keys(ATTR_NAMES).find(
        (k) => fold(k) === fold(pick) || fold(ATTR_NAMES[k] ?? "") === fold(pick),
      );
      label = key ? (ATTR_NAMES[key] ?? key) : pick;
      attribute = key ? (eff.attributes[key] ?? 0) : 1;
    }
  }
  // crítico: "19", "19/x3" ou "x3"; automações e modificações somam
  const m = /^\s*(\d+)/.exec(a.critical ?? "");
  const baseRange = 21 - (m ? Number(m[1]) : 20);
  const critRange = Math.max(
    2,
    21 - (w.doubleMargin ? baseRange * 2 : baseRange) - eff.get("critMargin") - w.critMargin,
  );
  const critMultiplier = Math.max(
    2,
    Number(/x\s*(\d+)/i.exec(a.critical ?? "")?.[1] ?? 2) + eff.get("critMult") + w.critMult,
  );
  // dano: dados da arma (+1 dado de modificação) e extras que multiplicam; o resto é fixo
  const base = firstDamage(a.damage);
  const dm = /^(\d+)d(\d+)(.*)$/.exec(base);
  let dice = dm ? `${Number(dm[1]) + (w.extraDie ? 1 : 0)}d${dm[2]}${dm[3]}` : base;
  const fixedParts: string[] = [];
  for (const x of w.extra) {
    if (x.mult) dice += `+${x.dice}`;
    else fixedParts.push(x.dice);
  }
  const attrDmg = a.damageAttr ? (eff.attributes[a.damageAttr] ?? 0) : 0;
  const flat = eff.get("damage") + w.damage + attrDmg + (a.damageBonus ?? 0);
  if (flat) fixedParts.push(String(flat));
  const fixed = fixedParts.join("+").replace(/\+-/g, "-");
  return {
    name: a.name,
    label,
    attribute,
    bonus,
    dice: dice.replace(/\s+/g, ""),
    fixed,
    critRange,
    critMultiplier,
    range: a.range && a.range !== "—" ? a.range : "corpo a corpo",
    rangeMeters: rangeMeters(a.range),
    ...(testExpression ? { testExpression } : {}),
  };
}
