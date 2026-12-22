// Modificações e maldições que se aplicam a um item (Ordem Paranormal).
// Cada modificação sobe a categoria do item em I; a 1ª maldição sobe em II e as seguintes em I.
// Modificações iguais não se acumulam. Resumos escritos para o site.

import { CURSE_DATA, ITEMS } from "./items";
import type { CompendiumItem } from "./types";
import type { Element, Modifier } from "./types";

/** Tipo de item que pode receber a modificação. */
export type UpgradeSlot = "melee" | "firearm" | "ammo" | "protection" | "accessory";

export const SLOT_LABEL: Record<UpgradeSlot, string> = {
  melee: "Arma corpo a corpo / disparo",
  firearm: "Arma de fogo",
  ammo: "Munição",
  protection: "Proteção",
  accessory: "Acessório",
};

/** Efeito só na arma (rolagens daquele ataque). */
export type WeaponEffect = {
  attack?: number;
  damage?: number;
  critMargin?: number;
  critMult?: number;
  /** +1 dado do mesmo tipo do dano base */
  extraDie?: boolean;
  /** dano extra (ex.: "1d8"); multiplicado no crítico se extraMult */
  extraDamage?: string;
  extraMult?: boolean;
  /** dobra a margem de ameaça (Predadora) */
  doubleMargin?: boolean;
};

export type ItemUpgrade = {
  name: string;
  kind: "mod" | "curse";
  slots: UpgradeSlot[];
  summary: string;
  element?: Element;
  weapon?: WeaponEffect;
  /** automações gerais enquanto o item está em uso (proteções, acessórios) */
  mods?: Modifier[];
  /** muda os espaços ocupados */
  spaces?: number;
  /** pede uma perícia: "add" dá +2 numa perícia nova; "raise" eleva o bônus do item para +5 */
  skill?: "add" | "raise";
};

const MODS: ItemUpgrade[] = [
  // Armas corpo a corpo e de disparo
  {
    name: "Certeira",
    kind: "mod",
    slots: ["melee"],
    summary: "+2 em testes de ataque.",
    weapon: { attack: 2 },
  },
  {
    name: "Cruel",
    kind: "mod",
    slots: ["melee"],
    summary: "+2 em rolagens de dano.",
    weapon: { damage: 2 },
  },
  {
    name: "Perigosa",
    kind: "mod",
    slots: ["melee"],
    summary: "+2 na margem de ameaça.",
    weapon: { critMargin: 2 },
  },
  {
    name: "Discreta",
    kind: "mod",
    slots: ["melee", "firearm", "protection"],
    summary: "+5 para ser ocultada e ocupa 1 espaço a menos.",
    spaces: -1,
  },
  {
    name: "Tática",
    kind: "mod",
    slots: ["melee", "firearm"],
    summary: "Pode sacar como ação livre.",
  },
  // Armas de fogo
  {
    name: "Alongada",
    kind: "mod",
    slots: ["firearm"],
    summary: "+2 em testes de ataque.",
    weapon: { attack: 2 },
  },
  {
    name: "Calibre Grosso",
    kind: "mod",
    slots: ["firearm"],
    summary: "Dano aumenta em mais um dado do mesmo tipo.",
    weapon: { extraDie: true },
  },
  {
    name: "Compensador",
    kind: "mod",
    slots: ["firearm"],
    summary: "Anula a penalidade por rajadas.",
  },
  {
    name: "Ferrolho Automático",
    kind: "mod",
    slots: ["firearm"],
    summary: "A arma se torna automática.",
  },
  {
    name: "Mira Laser",
    kind: "mod",
    slots: ["firearm"],
    summary: "+2 na margem de ameaça.",
    weapon: { critMargin: 2 },
  },
  {
    name: "Mira Telescópica",
    kind: "mod",
    slots: ["firearm"],
    summary: "Aumenta o alcance da arma e do Ataque Furtivo.",
  },
  {
    name: "Silenciador",
    kind: "mod",
    slots: ["firearm"],
    summary: "Reduz a penalidade em Furtividade para se esconder depois de atacar.",
  },
  { name: "Visão de Calor", kind: "mod", slots: ["firearm"], summary: "Ignora camuflagem." },
  // Munições (valem para a arma que as usa)
  {
    name: "Dum Dum",
    kind: "mod",
    slots: ["ammo", "firearm"],
    summary: "+1 no multiplicador de crítico.",
    weapon: { critMult: 1 },
  },
  {
    name: "Explosiva",
    kind: "mod",
    slots: ["ammo", "firearm"],
    summary: "+2d6 de dano.",
    weapon: { extraDamage: "2d6" },
  },
  // Proteções
  {
    name: "Antibombas",
    kind: "mod",
    slots: ["protection"],
    summary: "+5 em testes de resistência contra efeitos de área.",
  },
  {
    name: "Blindada",
    kind: "mod",
    slots: ["protection"],
    summary: "Resistência a dano 5; +1 espaço.",
    spaces: 1,
  },
  {
    name: "Reforçada",
    kind: "mod",
    slots: ["protection"],
    summary: "+2 na Defesa; +1 espaço.",
    spaces: 1,
    mods: [{ target: "defense", value: 2 }],
  },
  // Acessórios (kits, utensílios, vestimentas)
  {
    name: "Aprimorado",
    kind: "mod",
    slots: ["accessory"],
    summary: "O bônus de perícia do acessório sobe para +5.",
    skill: "raise",
  },
  {
    name: "Discreto",
    kind: "mod",
    slots: ["accessory"],
    summary: "+5 em Crime para ocultar e ocupa 1 espaço a menos.",
    spaces: -1,
  },
  {
    name: "Função Adicional",
    kind: "mod",
    slots: ["accessory"],
    summary: "+2 em uma perícia adicional (aprovada pelo mestre).",
    skill: "add",
  },
  {
    name: "Instrumental",
    kind: "mod",
    slots: ["accessory"],
    summary: "Funciona como um kit de perícia.",
  },
];

/** Efeitos de arma das maldições que dá para automatizar. */
const CURSE_WEAPON: Record<string, WeaponEffect> = {
  Erosiva: { extraDamage: "1d8" },
  Lancinante: { extraDamage: "1d8", extraMult: true },
  Predadora: { doubleMargin: true },
};

const CURSES: ItemUpgrade[] = CURSE_DATA.map(([name, element, applies, summary, mods]) => {
  const real = (mods ?? []).filter((m) => m.value !== 0);
  return {
    name,
    kind: "curse" as const,
    slots: (applies === "arma"
      ? ["melee", "firearm"]
      : applies === "proteção"
        ? ["protection"]
        : ["accessory"]) as UpgradeSlot[],
    summary,
    element,
    ...(CURSE_WEAPON[name] ? { weapon: CURSE_WEAPON[name] } : {}),
    ...(real.length ? { mods: real } : {}),
  };
});

export const ITEM_UPGRADES: ItemUpgrade[] = [...MODS, ...CURSES];

/** O que fica gravado no item. */
export type AppliedUpgrade = { name: string; kind: "mod" | "curse"; skill?: string };

const fold = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

const ACCESSORY = /^(kit|utensilio|vestimenta)/;

/** Em que tipos de modificação o item se encaixa (pelo livro, ou pelo tipo escrito na ficha). */
export function itemSlots(it: { name: string; category?: string | undefined }): UpgradeSlot[] {
  const book = ITEMS.find((b) => fold(b.name) === fold(it.name));
  if (book) {
    if (book.kind === "Arma") return /fogo/.test(fold(book.group ?? "")) ? ["firearm"] : ["melee"];
    if (book.kind === "Munição") return ["ammo"];
    if (book.kind === "Proteção") return ["protection"];
    if (book.kind === "Geral" && ACCESSORY.test(fold(book.name))) return ["accessory"];
    return [];
  }
  const c = fold(it.category ?? "");
  if (c.startsWith("arma")) return ["melee", "firearm"];
  if (c.startsWith("muni")) return ["ammo"];
  if (c.startsWith("prote")) return ["protection"];
  if (c.startsWith("geral") || c.startsWith("acess")) return ["accessory"];
  return [];
}

export function upgradesFor(slots: UpgradeSlot[], kind: "mod" | "curse") {
  return ITEM_UPGRADES.filter((u) => u.kind === kind && u.slots.some((s) => slots.includes(s)));
}

export function findUpgrade(a: AppliedUpgrade) {
  return ITEM_UPGRADES.find((u) => u.kind === a.kind && u.name === a.name);
}

/** Quanto a categoria sobe ao aplicar (delta > 0) ou tirar uma modificação/maldição. */
export function categoryStep(list: AppliedUpgrade[], kind: "mod" | "curse") {
  if (kind === "mod") return 1;
  return list.some((u) => u.kind === "curse") ? 1 : 2;
}

/** Automações gerais das modificações aplicadas (Reforçada, Função Adicional...). */
export function upgradeMods(list: AppliedUpgrade[] | undefined): Modifier[] {
  const out: Modifier[] = [];
  for (const a of list ?? []) {
    const u = findUpgrade(a);
    if (!u) continue;
    out.push(...(u.mods ?? []));
    if (u.skill && a.skill)
      out.push({ target: `skill:${a.skill}`, value: u.skill === "add" ? 2 : 3 });
  }
  return out;
}

/** Soma os efeitos de arma das modificações aplicadas. */
export function weaponEffect(list: AppliedUpgrade[] | undefined) {
  const out = {
    attack: 0,
    damage: 0,
    critMargin: 0,
    critMult: 0,
    extraDie: false,
    doubleMargin: false,
    extra: [] as { dice: string; mult: boolean }[],
  };
  for (const a of list ?? []) {
    const w = findUpgrade(a)?.weapon;
    if (!w) continue;
    out.attack += w.attack ?? 0;
    out.damage += w.damage ?? 0;
    out.critMargin += w.critMargin ?? 0;
    out.critMult += w.critMult ?? 0;
    out.extraDie ||= !!w.extraDie;
    out.doubleMargin ||= !!w.doubleMargin;
    if (w.extraDamage) out.extra.push({ dice: w.extraDamage, mult: !!w.extraMult });
  }
  return out;
}

// ---------------- Consumíveis ----------------

const CONSUMABLE_NAME =
  /granada|mina antipessoal|cicatrizante|medicamento|remedio|ração|racao|bomba|explosivo|dose|pilula|pílula|frasco|pocao|poção|soro|seringa|injecao|injeção|curativo|bandagem|primeiros socorros|muni[cç][aã]o|flecha|virote|cartucho|sinalizador|molotov|elixir|ampola|antidoto|antídoto|adrenalina|estimulante|analgesico|analgésico|sedativo|veneno|spray|morfina|stimpack|kit de primeiros/i;

/** Item que some/gasta ao usar. O campo `consumable` da ficha manda; sem ele, deduz pelo nome. */
export function isConsumable(it: {
  name: string;
  consumable?: boolean | undefined;
  category?: string | undefined;
}) {
  if (typeof it.consumable === "boolean") return it.consumable;
  return CONSUMABLE_NAME.test(it.name) || /^muni/i.test(it.category ?? "");
}

/** Dados rolados ao usar o consumível (cura, dano), se houver. */
export function consumableRoll(it: {
  name: string;
  notes?: string | undefined;
}): string | undefined {
  if (/cicatrizante/i.test(it.name)) return "2d8+2";
  return /(\d+d\d+(?:\s*[+-]\s*\d+)?)/i.exec(it.notes ?? "")?.[1]?.replace(/\s+/g, "");
}

// ---------------- Armas e proteções ----------------

const loose = (t: string) =>
  fold(t)
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Item do livro com esse nome (ignora acento, maiúsculas e parênteses). */
export function bookItem(name: string): CompendiumItem | undefined {
  const k = loose(name);
  return (
    ITEMS.find((b) => loose(b.name) === k) ?? ITEMS.find((b) => k.startsWith(loose(b.name) + " "))
  );
}

const WEAPON_NAME =
  /\b(espada|faca|facao|machad|machete|pistola|revolver|fuzil|rifle|arco|besta|lanca|bastao|cajado|katana|martelo|marreta|adaga|punhal|foice|gadanho|chicote|soco ingles|metralhadora|espingarda|escopeta|submetralhadora|taco|acha|montante|corrente|nunchaku|maca|florete|lamina|sabre|tridente|clava|porrete|shotgun|carabina|sniper|arma)/;
const PROTECTION_NAME = /\b(escudo|colete|armadura|capacete|blindad|protecao|couraca|elmo)/;

export type GearKind = "Arma" | "Proteção" | "Munição" | null;

/** Arma, proteção (inclui escudo) ou munição: pelo tipo salvo, pelo livro ou pelo nome. */
export function gearKind(it: { name: string; category?: string | undefined }): GearKind {
  const c = fold(it.category ?? "");
  if (c.startsWith("arma")) return "Arma";
  if (c.startsWith("prote")) return "Proteção";
  if (c.startsWith("muni")) return "Munição";
  if (c && !c.startsWith("categoria")) return null;
  const b = bookItem(it.name);
  if (b) return b.kind === "Arma" || b.kind === "Proteção" || b.kind === "Munição" ? b.kind : null;
  const n = fold(it.name);
  if (PROTECTION_NAME.test(n)) return "Proteção";
  if (/^muni|cartucho|flecha|virote|pente/.test(n)) return "Munição";
  if (WEAPON_NAME.test(n)) return "Arma";
  return null;
}

/** Ataque da aba Combate para uma arma (estatísticas do livro, se houver). */
export function attackForWeapon(name: string) {
  const b = bookItem(name);
  const ranged = !!b?.range && b.range !== "—";
  return {
    name,
    test: ranged && !/Faca|Lança|Machadinha/.test(b?.name ?? "") ? "Pontaria" : "Luta",
    damage: b?.damage ?? "",
    critical: b?.critical ?? "",
    ...(ranged ? { range: b!.range! } : {}),
  };
}

/** Item que é de um (ou mais) elementos à escolha: componentes ritualísticos, amarras, scanner... */
export function needsElement(name: string) {
  return /\(elemento\)|componentes? ritual|amarras|scanner de manifesta|emissor de pulsos/.test(
    fold(name),
  );
}

/**
 * Poder ou ritual em que o jogador escolhe o elemento ("Especialista em Elemento",
 * "Resistir a Elemento", "do elemento escolhido", rituais de vários elementos).
 */
export function asksElement(name: string, text?: string, bookElements?: readonly string[]) {
  if ((bookElements?.length ?? 0) > 1) return true;
  return (
    /(especialista|mestre) em elemento|resistir a elemento|improvisar componentes|antielemento|\(elemento\)/.test(
      fold(name),
    ) ||
    /elemento (a sua )?escolh|escolha (um|o) elemento|(um|o|do|de um) elemento escolhido|de um elemento/.test(
      fold(text ?? ""),
    )
  );
}

/** Nome sem o "(elemento)" do livro. */
export const itemDisplayName = (name: string) => name.replace(/\s*\(elemento\)\s*/i, " ").trim();
