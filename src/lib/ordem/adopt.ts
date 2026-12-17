// Ajusta fichas vindas de fora (C.R.I.S., JSON) às regras do site: poderes, rituais e itens
// que existem no livro trocam o texto de fora pela versão do site (com tipo, trilha e automações).

import type { Item, Named, Ritual, Sheet } from "../sheets";
import { ALL_POWERS, CLASS_FEATURES, ORIGINS, RITUAL_COST, TRAILS } from "./compendium";
import { RITUALS } from "./rituals";
import { ITEMS } from "./items";
import { fold } from "./automation";
import { isConsumable } from "./item-mods";

/** Nome comparável: sem acento, sem parênteses, sem prefixos como "Trilha:". */
export const key = (t: string) =>
  fold(t)
    .replace(/\([^)]*\)/g, " ")
    .replace(/^(poder|trilha|origem|classe|habilidade)\s*(de\s+\w+)?\s*[:—–-]\s*/i, "")
    .replace(/[^\p{L}\p{N} ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

type BookPower = Named & { trail?: string };

function bookPower(name: string): BookPower | undefined {
  const k = key(name);
  if (!k) return undefined;
  for (const t of TRAILS)
    for (const p of t.powers)
      if (key(p.name) === k)
        return {
          name: p.name,
          description: p.summary,
          tag: "Trilha",
          source: `Trilha: ${t.name}`,
          trail: t.name,
          ...(p.mods ? { mods: p.mods } : {}),
        };
  for (const o of ORIGINS)
    if (key(o.power.name) === k)
      return {
        name: o.power.name,
        description: o.power.summary,
        tag: "Origem",
        source: `Origem: ${o.name}`,
        ...(o.power.mods ? { mods: o.power.mods } : {}),
      };
  for (const [cls, list] of Object.entries(CLASS_FEATURES))
    for (const f of list)
      if (key(f.name) === k)
        return { name: f.name, description: f.summary, tag: "Classe", source: `Classe: ${cls}` };
  const p = ALL_POWERS.find((x) => key(x.name) === k);
  if (p)
    return {
      name: p.name,
      description: p.summary,
      tag: p.tag,
      ...(p.element ? { element: p.element } : {}),
      ...(p.mods ? { mods: p.mods } : {}),
    };
  return undefined;
}

const trained = (s: Sheet, name: string) =>
  s.skills.some(
    (sk) => fold(sk.name) === fold(name) && sk.grade && fold(sk.grade) !== "destreinado",
  );

/** Poderes que ainda não estão no formato do site (sem tipo) mas existem no livro. */
export function adoptablePowers(s: Sheet) {
  return s.abilities.filter((a) => !a.tag && bookPower(a.name)).length;
}

/** Troca poderes, rituais e itens conhecidos pela versão do site. Não mexe no que não reconhece. */
export function adoptCompendium(s: Sheet): Sheet {
  if (s.system !== "ordem") return s;
  let trail = s.trail;
  const seen = new Set<string>();
  const abilities: Named[] = [];
  for (const a of s.abilities) {
    const b = bookPower(a.name);
    if (!b) {
      abilities.push(a);
      continue;
    }
    if (seen.has(b.name)) continue; // repetido
    seen.add(b.name);
    const { trail: fromTrail, ...power } = b;
    if (fromTrail && !trail) trail = fromTrail;
    const keep: Partial<Named> = {
      ...(a.uses ? { uses: a.uses } : {}),
      ...(a.active !== undefined ? { active: a.active } : {}),
      ...(a.skills?.length ? { skills: a.skills } : {}),
    };
    // poder de origem: as 2 perícias do livro que já estão treinadas
    if (power.tag === "Origem" && !keep.skills) {
      const o = ORIGINS.find((x) => x.power.name === power.name);
      const picked = o?.skills.filter((n) => trained(s, n)) ?? [];
      if (picked.length) keep.skills = picked;
    }
    abilities.push({ ...power, ...keep });
  }

  const rituals: Ritual[] = s.rituals.map((r): Ritual => {
    const b = RITUALS.find((x) => key(x.name) === key(r.name));
    if (!b) return r;
    const version = (v: (typeof b)["discente"], mine: Ritual["discente"]): Ritual["discente"] =>
      v || mine
        ? ({
            cost: mine?.cost ?? v?.cost ?? 0,
            ...((mine?.damage ?? v?.damage) ? { damage: mine?.damage ?? v?.damage } : {}),
            ...((mine?.requires ?? v?.requires) ? { requires: mine?.requires ?? v?.requires } : {}),
            ...((mine?.text ?? v?.summary) ? { text: mine?.text ?? v?.summary } : {}),
          } as NonNullable<Ritual["discente"]>)
        : undefined;
    const discente = version(b.discente, r.discente);
    const verdadeiro = version(b.verdadeiro, r.verdadeiro);
    return {
      ...r,
      name: b.name,
      circle: b.circle,
      ...(r.element || b.elements[0] ? { element: (r.element || b.elements[0])! } : {}),
      cost: r.cost ?? `${RITUAL_COST[b.circle]} PE`,
      ...((r.execution ?? b.execution) ? { execution: (r.execution ?? b.execution)! } : {}),
      ...((r.range ?? b.range) ? { range: r.range ?? b.range } : {}),
      ...((r.target ?? b.target) ? { target: r.target ?? b.target } : {}),
      ...((r.duration ?? b.duration) ? { duration: r.duration ?? b.duration } : {}),
      ...((r.resistance ?? b.resistance) ? { resistance: r.resistance ?? b.resistance } : {}),
      ...((r.damage ?? b.damage) ? { damage: r.damage ?? b.damage } : {}),
      ...(discente ? { discente } : {}),
      ...(verdadeiro ? { verdadeiro } : {}),
    };
  });

  const inventory: Item[] = s.inventory.map((raw) => {
    // consumíveis já chegam marcados
    const it: Item =
      raw.consumable === undefined && isConsumable(raw) ? { ...raw, consumable: true } : raw;
    const b = ITEMS.find((x) => key(x.name) === key(it.name));
    if (!b) return it;
    return {
      ...it,
      name: b.name,
      itemCategory: it.itemCategory ?? b.category,
      category:
        it.category && !/^categoria/i.test(it.category)
          ? it.category
          : b.kind === "Amaldiçoado"
            ? "Item Amaldiçoado"
            : b.kind === "Modificação"
              ? "Geral"
              : b.kind,
      ...(b.element && !it.element ? { element: b.element } : {}),
      ...(b.mods && !it.mods ? { mods: b.mods } : {}),
    };
  });

  return { ...s, trail, abilities, rituals, inventory };
}
