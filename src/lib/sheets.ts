// Modelo de ficha + regras de validação (Ordem Paranormal e Tormenta20).
// Módulo compartilhado (navegador + servidor): sem dependências de servidor.

export type SystemId = "ordem" | "t20" | "outro";
export type SheetKind = "character" | "npc" | "creature";

import type { AbilityTag, Element, Modifier } from "./ordem/types";
import type { AppliedUpgrade } from "./ordem/item-mods";
import { ORIGINS, PARANORMAL_POWERS, TRAILS, isNex0Class, isSurvivor } from "./ordem/compendium";
import { OP_CLASS_SKILLS } from "./ordem/rules-text";

export type Named = {
  name: string;
  description?: string;
  /** categoria do poder (Ordem): Geral, Classe, Trilha, Origem, Paranormal */
  tag?: AbilityTag;
  element?: Element;
  cost?: string;
  /** modificações automáticas (Defesa, DT, acerto, perícias...) */
  mods?: Modifier[];
  /** automação ligada para este poder (padrão: ligada) */
  active?: boolean;
  /** de onde veio (ex.: "Trilha: Aniquilador") — usado para não duplicar automações */
  source?: string;
  /** usos limitados (ex.: 1 por cena) */
  uses?: { current: number; max: number };
  /** perícias que o poder treina (poder de origem: sempre 2, escolhidas pelo jogador) */
  skills?: string[];
  /** elementos escolhidos (poderes/rituais "do elemento escolhido") */
  elements?: Element[];
};
/** bonus = total do teste; other = bônus extras (usado na ficha de T20 para recalcular o total). */
export type Skill = {
  name: string;
  attribute?: string;
  grade?: string;
  bonus?: number;
  other?: number;
  /** quantos d20 rolar (ameaças do C.R.I.S.); se faltar, usa o atributo */
  dice?: number;
};
export type Attack = {
  name: string;
  test?: string;
  damage?: string;
  critical?: string;
  range?: string;
  /** bônus extra no teste de ataque (além da perícia) */
  attackBonus?: number;
  /** atributo somado ao dano (ex.: "FOR") */
  damageAttr?: string;
  /** bônus fixo no dano */
  damageBonus?: number;
  /** espaços e categoria da arma (contam no inventário se ela não estiver lá) */
  spaces?: number;
  itemCategory?: number;
  /** arma natural/poder: não ocupa inventário */
  natural?: boolean;
  /** modificações e maldições da arma (quando ela não está no inventário) */
  upgrades?: AppliedUpgrade[];
};
export type RitualVersion = { cost?: number; damage?: string; text?: string; requires?: string };
export type Ritual = Omit<Named, "element"> & {
  circle?: number;
  cost?: string;
  element?: string;
  execution?: string;
  range?: string;
  target?: string;
  duration?: string;
  resistance?: string;
  /** dado de dano/cura (ex.: 3d6) */
  damage?: string;
  /** condição ou efeito quando não há dano */
  condition?: string;
  discente?: RitualVersion;
  verdadeiro?: RitualVersion;
  /** o resultado dos dados vira vida temporária de quem conjura */
  grantsTemp?: boolean;
};
export type Item = {
  name: string;
  quantity?: number;
  /** espaços ocupados (por unidade) */
  weight?: number;
  /** tipo: Arma, Munição, Proteção, Geral, Item Amaldiçoado */
  category?: string;
  notes?: string;
  /** categoria do item de 0 a 4 (I-IV), usada nos limites da patente */
  itemCategory?: number;
  element?: Element;
  /** elementos escolhidos (componentes ritualísticos, amarras, scanner...) */
  elements?: Element[];
  mods?: Modifier[];
  /** modificações e maldições aplicadas ao item */
  upgrades?: AppliedUpgrade[];
  /** em uso / equipado (padrão: sim) — itens fora de uso não aplicam automações */
  equipped?: boolean;
  /** ataque guardado enquanto a arma está fora de uso (volta para Combate ao marcar) */
  stash?: Attack;
  /** item que se gasta ao usar (granada, cicatrizante...); sem o campo, o site deduz pelo nome */
  consumable?: boolean;
  /** Grimório Ritualístico: título na capa e rituais escritos nele */
  grimoire?: {
    title?: string;
    rituals: string[];
    /** capa: chave de uma capa pronta (ex.: "Sangue") ou cor livre "#hex" */
    color?: string;
    /** cor dos detalhes da capa (moldura e título) */
    trim?: string;
  };
};

export type Sheet = {
  system: SystemId;
  kind: SheetKind;
  name: string;
  concept?: string | undefined;
  level: number; // NEX (%) em Ordem; nível em T20
  className?: string | undefined;
  trail?: string | undefined; // trilha (Ordem)
  origin?: string | undefined;
  race?: string | undefined;
  deity?: string | undefined;
  patent?: string | undefined; // patente (Ordem)
  attributes: Record<string, number>;
  /** temp = vida temporária (gasta antes da normal) */
  pv: { current: number; max: number; temp?: number | undefined };
  pe?: { current: number; max: number; temp?: number | undefined } | undefined; // Ordem
  san?: { current: number; max: number } | undefined; // Ordem
  pm?: { current: number; max: number } | undefined; // T20
  defense: number;
  /** livros da base ligados nesta ficha (slugs; o livro base está sempre ligado) */
  books?: string[] | undefined;
  /** ajuste manual do Bloqueio (soma à Fortitude) */
  blockBonus?: number | undefined;
  /** resistências a dano (RD) com o tipo escrito: { value: 5, type: "Balístico" } */
  damageResist?: { value: number; type: string }[] | undefined;
  displacement?: string | undefined;
  skills: Skill[];
  abilities: Named[];
  rituals: Ritual[]; // rituais (Ordem) ou magias (T20)
  attacks: Attack[];
  inventory: Item[];
  appearance?: string | undefined;
  personality?: string | undefined;
  history?: string | undefined;
  notes?: string | undefined;
  /** URL da imagem do personagem */
  image?: string | undefined;
  // Extras usados pela ficha de Tormenta20 (opcionais em qualquer sistema)
  gender?: string | undefined;
  size?: string | undefined;
  proficiencies?: string[] | undefined;
  conditions?: string[] | undefined;
  partners?: Named[] | undefined;
  diary?: DiaryEntry[] | undefined;
  /** automações ligadas na ficha (padrão: sim) */
  automation?: boolean | undefined;
  /** limite de espaços definido à mão (senão, calculado pela Força) */
  spacesLimit?: number | undefined;
  /** tema visual da ficha (elemento) e skin dos dados */
  theme?: string | undefined;
  diceSkin?: string | undefined;
  /** mostra o progresso como Nível (1-20) em vez de NEX (Ordem) */
  useLevel?: boolean | undefined;
  /** estágio do Sobrevivente (1 a 5, Sobrevivendo ao Horror): ele evolui por estágio, não por NEX */
  stage?: number | undefined;
  // Ameaças (kind = creature)
  vd?: number | undefined;
  creatureType?: string | undefined;
  /** elemento principal da ameaça */
  element?: string | undefined;
  secondaryElements?: string[] | undefined;
  resistances?: string | undefined;
  /** link de origem (ex.: C.R.I.S.) */
  sourceUrl?: string | undefined;
  /** presença perturbadora (ex.: "DT 45 - 10d8 mental") */
  presence?: string | undefined;
  /** sentidos (ex.: "Percepção às cegas") */
  senses?: string | undefined;
  /** crédito da origem (coleção/autor) */
  sourceNote?: string | undefined;
  /** imagem grande (descrição) */
  imageFull?: string | undefined;
};

export type DiaryEntry = { title: string; text?: string; date?: string };

export type Issue = { level: "erro" | "aviso" | "correção"; message: string };

export const SYSTEM_LABEL: Record<SystemId, string> = {
  ordem: "Ordem Paranormal",
  t20: "Tormenta20",
  outro: "Outro sistema",
};

export const KIND_LABEL: Record<SheetKind, string> = {
  character: "Personagem",
  npc: "NPC",
  creature: "Criatura",
};

export const ATTRS: Record<SystemId, { key: string; label: string }[]> = {
  ordem: [
    { key: "AGI", label: "Agilidade" },
    { key: "FOR", label: "Força" },
    { key: "INT", label: "Intelecto" },
    { key: "PRE", label: "Presença" },
    { key: "VIG", label: "Vigor" },
  ],
  t20: [
    { key: "FOR", label: "Força" },
    { key: "DES", label: "Destreza" },
    { key: "CON", label: "Constituição" },
    { key: "INT", label: "Inteligência" },
    { key: "SAB", label: "Sabedoria" },
    { key: "CAR", label: "Carisma" },
  ],
  outro: [
    { key: "FOR", label: "Força" },
    { key: "DES", label: "Destreza" },
    { key: "CON", label: "Constituição" },
    { key: "INT", label: "Inteligência" },
    { key: "SAB", label: "Sabedoria" },
    { key: "CAR", label: "Carisma" },
  ],
};

// ---------- Ordem Paranormal ----------
const OP_CLASSES: Record<
  string,
  { pv0: number; pvN: number; pe0: number; peN: number; san0: number; sanN: number }
> = {
  combatente: { pv0: 20, pvN: 4, pe0: 2, peN: 2, san0: 12, sanN: 3 },
  especialista: { pv0: 16, pvN: 3, pe0: 3, peN: 3, san0: 16, sanN: 4 },
  ocultista: { pv0: 12, pvN: 2, pe0: 4, peN: 4, san0: 20, sanN: 5 },
  // NEX 0%: Mundano (livro base, p. 171) não evolui; Sobrevivente (SaH, p. 30) ganha por estágio
  mundano: { pv0: 8, pvN: 0, pe0: 1, peN: 0, san0: 8, sanN: 0 },
  sobrevivente: { pv0: 8, pvN: 2, pe0: 2, peN: 1, san0: 8, sanN: 2 },
};
export const OP_NEX_VALUES = [
  5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 99,
];
const OP_GRADES = ["destreinado", "treinado", "veterano", "expert"];

/** Nível equivalente ao NEX (5% = 1 ... 99% = 20). */
export function nexLevel(nex: number) {
  if (nex >= 99) return 20;
  return Math.max(1, Math.floor(nex / 5));
}
/** Pontos de atributo totais em Ordem: 4 iniciais + 1 em NEX 20/50/80/95 (+5 base de 1 cada).
 *  Pessoas comuns (Mundano/Sobrevivente) recebem 3 em vez de 4; o Sobrevivente ganha +1 no 3º estágio. */
function opAttrBudget(nex: number, className?: string, stage?: number) {
  if (isNex0Class(className)) return 5 + 3 + (isSurvivor(className) && (stage ?? 1) >= 3 ? 1 : 0);
  return 5 + 4 + [20, 50, 80, 95].filter((n) => nex >= n).length;
}

// ---------- Tormenta20 ----------
const T20_CLASSES: Record<string, { pv0: number; pvN: number; pm: number }> = {
  arcanista: { pv0: 8, pvN: 2, pm: 6 },
  barbaro: { pv0: 24, pvN: 6, pm: 3 },
  bardo: { pv0: 12, pvN: 3, pm: 4 },
  bucaneiro: { pv0: 16, pvN: 4, pm: 3 },
  cacador: { pv0: 16, pvN: 4, pm: 4 },
  cavaleiro: { pv0: 20, pvN: 5, pm: 3 },
  clerigo: { pv0: 16, pvN: 4, pm: 5 },
  druida: { pv0: 16, pvN: 4, pm: 4 },
  guerreiro: { pv0: 20, pvN: 5, pm: 3 },
  inventor: { pv0: 12, pvN: 3, pm: 4 },
  ladino: { pv0: 12, pvN: 3, pm: 4 },
  lutador: { pv0: 20, pvN: 5, pm: 3 },
  nobre: { pv0: 16, pvN: 4, pm: 4 },
  paladino: { pv0: 20, pvN: 5, pm: 3 },
};

function norm(s?: string) {
  return (s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}
function findClass<T>(table: Record<string, T>, className?: string): T | undefined {
  const n = norm(className);
  const key = Object.keys(table).find((k) => n.includes(k));
  return key ? table[key] : undefined;
}
function num(v: unknown, fallback = 0) {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : fallback;
}
function arr<T>(v: unknown): T[] {
  return Array.isArray(v) ? (v as T[]) : [];
}
function pool(v: unknown): { current: number; max: number } {
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    const max = num(o["max"], num(o["current"]));
    return { max, current: num(o["current"], max) };
  }
  const n = num(v);
  return { current: n, max: n };
}

export function detectSystem(v: unknown): SystemId {
  const n = norm(String(v ?? ""));
  if (n.includes("ordem") || n === "op") return "ordem";
  if (n.includes("tormenta") || n === "t20") return "t20";
  return "outro";
}

/** Converte qualquer JSON (da IA ou do banco) em uma Sheet bem formada. */
export function normalizeSheet(raw: unknown): Sheet {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const system = detectSystem(o["system"]);
  const kindRaw = norm(String(o["kind"] ?? ""));
  const kind: SheetKind = kindRaw.includes("npc")
    ? "npc"
    : kindRaw.includes("criatura") || kindRaw.includes("creature") || kindRaw.includes("ameaca")
      ? "creature"
      : "character";
  const attrsIn = (
    o["attributes"] && typeof o["attributes"] === "object" ? o["attributes"] : {}
  ) as Record<string, unknown>;
  const attributes: Record<string, number> = {};
  for (const { key } of ATTRS[system]) {
    const found = Object.entries(attrsIn).find(([k]) => k.toUpperCase().startsWith(key));
    attributes[key] = num(found?.[1], system === "ordem" ? 1 : 0);
  }
  return {
    system,
    kind,
    name: String(o["name"] ?? "Sem nome"),
    concept: o["concept"] ? String(o["concept"]) : undefined,
    level: num(o["level"] ?? o["nex"], system === "ordem" ? 5 : 1),
    className: o["className"]
      ? String(o["className"])
      : o["class"]
        ? String(o["class"])
        : undefined,
    trail: o["trail"] ? String(o["trail"]) : undefined,
    origin: o["origin"] ? String(o["origin"]) : undefined,
    race: o["race"] ? String(o["race"]) : undefined,
    deity: o["deity"] ? String(o["deity"]) : undefined,
    patent: o["patent"] ? String(o["patent"]) : undefined,
    attributes,
    pv: pool(o["pv"]),
    pe: system === "ordem" ? pool(o["pe"]) : undefined,
    san: system === "ordem" ? pool(o["san"]) : undefined,
    pm: system !== "ordem" ? pool(o["pm"]) : undefined,
    defense: num(o["defense"], 10),
    books: Array.isArray(o["books"])
      ? (o["books"] as unknown[]).filter((x): x is string => typeof x === "string").slice(0, 30)
      : undefined,
    damageResist: Array.isArray(o["damageResist"])
      ? (o["damageResist"] as unknown[])
          .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
          .map((x) => ({ value: num(x["value"], 0), type: String(x["type"] ?? "") }))
      : undefined,
    blockBonus:
      typeof o["blockBonus"] === "number" && o["blockBonus"] !== 0 ? o["blockBonus"] : undefined,
    displacement: o["displacement"] ? String(o["displacement"]) : undefined,
    skills: arr<Skill>(o["skills"]).filter((s) => s && s.name),
    abilities: arr<Named>(o["abilities"]).filter((s) => s && s.name),
    rituals: arr<Ritual>(o["rituals"] ?? o["spells"]).filter((s) => s && s.name),
    attacks: arr<Attack>(o["attacks"]).filter((s) => s && s.name),
    inventory: arr<Item>(o["inventory"]).filter((s) => s && s.name),
    appearance: o["appearance"] ? String(o["appearance"]) : undefined,
    personality: o["personality"] ? String(o["personality"]) : undefined,
    history: o["history"] ? String(o["history"]) : undefined,
    notes: o["notes"] ? String(o["notes"]) : undefined,
    image:
      typeof o["image"] === "string" && /^https?:\/\//.test(o["image"]) ? o["image"] : undefined,
    gender: o["gender"] ? String(o["gender"]) : undefined,
    size: o["size"] ? String(o["size"]) : undefined,
    proficiencies: strList(o["proficiencies"]),
    conditions: strList(o["conditions"]),
    partners: o["partners"] ? arr<Named>(o["partners"]).filter((s) => s && s.name) : undefined,
    diary: o["diary"] ? arr<DiaryEntry>(o["diary"]).filter((s) => s && s.title) : undefined,
    automation: o["automation"] === false ? false : undefined,
    spacesLimit:
      typeof o["spacesLimit"] === "number" && o["spacesLimit"] > 0 ? o["spacesLimit"] : undefined,
    useLevel: o["useLevel"] === true ? true : undefined,
    stage:
      typeof o["stage"] === "number" && o["stage"] >= 1 && o["stage"] <= 5
        ? Math.round(o["stage"])
        : undefined,
    theme: typeof o["theme"] === "string" ? o["theme"] : undefined,
    diceSkin: typeof o["diceSkin"] === "string" ? o["diceSkin"] : undefined,
    vd: typeof o["vd"] === "number" ? o["vd"] : undefined,
    creatureType: o["creatureType"] ? String(o["creatureType"]) : undefined,
    element: o["element"] ? String(o["element"]) : undefined,
    secondaryElements: strList(o["secondaryElements"]),
    resistances: o["resistances"] ? String(o["resistances"]) : undefined,
    sourceUrl:
      typeof o["sourceUrl"] === "string" && /^https?:\/\//.test(o["sourceUrl"])
        ? o["sourceUrl"]
        : undefined,
    presence: o["presence"] ? String(o["presence"]) : undefined,
    senses: o["senses"] ? String(o["senses"]) : undefined,
    sourceNote: o["sourceNote"] ? String(o["sourceNote"]) : undefined,
    imageFull:
      typeof o["imageFull"] === "string" && /^https?:\/\//.test(o["imageFull"])
        ? o["imageFull"]
        : undefined,
  };
}

function strList(v: unknown): string[] | undefined {
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  if (typeof v === "string" && v.trim())
    return v
      .split(/[,;]/)
      .map((x) => x.trim())
      .filter(Boolean);
  return undefined;
}

/**
 * Trocas de atributo vindas de poderes/itens/rituais em uso (ex.: "PE usa Vigor").
 * A última troca da lista vence. Sem automação, nada muda.
 */
export function attrSwaps(s: Sheet): { pv: string; pe: string; dt: string } {
  const out = { pv: "VIG", pe: "PRE", dt: "PRE" };
  if (s.automation === false) return out;
  const lists: (Modifier[] | undefined)[] = [
    ...s.abilities.filter((a) => a.active !== false).map((a) => a.mods),
    ...s.inventory.filter((it) => it.equipped !== false).map((it) => it.mods),
    ...s.rituals.filter((r) => r.active === true).map((r) => r.mods),
  ];
  for (const list of lists)
    for (const m of list ?? []) {
      if (
        !m?.attr ||
        !(m.attr in s.attributes || ["AGI", "FOR", "INT", "PRE", "VIG"].includes(m.attr))
      )
        continue;
      if (m.target === "pvAttr") out.pv = m.attr;
      else if (m.target === "peAttr") out.pe = m.attr;
      else if (m.target === "dtAttr") out.dt = m.attr;
    }
  return out;
}

/** Quantos Transcender a ficha tem (cada um é um aumento de NEX que não dá Sanidade). */
export function transcenders(s: Sheet) {
  return s.abilities.filter((a) => /^transcender\b/.test(norm(a.name))).length;
}

/** Valores derivados esperados pelas regras do sistema (null quando não aplicável). */
export function derivedStats(s: Sheet) {
  if (s.system === "ordem") {
    const c = findClass(OP_CLASSES, s.className);
    const lvl = nexLevel(s.level);
    const sw = attrSwaps(s);
    const VIG = s.attributes[sw.pv] ?? 0;
    const PRE = s.attributes[sw.pe] ?? 0;
    if (c && isNex0Class(s.className)) {
      // Vigor e Presença entram uma vez; o Sobrevivente soma por estágio (+2 PV, +1 PE, +2 SAN)
      const st = isSurvivor(s.className) ? Math.min(5, Math.max(1, s.stage ?? 1)) : 1;
      const durao =
        isSurvivor(s.className) && norm(s.trail) === "durao"
          ? (st >= 2 ? 4 : 0) + (st >= 3 ? 2 : 0)
          : 0;
      return {
        pv: c.pv0 + VIG + (st - 1) * c.pvN + durao,
        pe: c.pe0 + PRE + (st - 1) * c.peN,
        san: c.san0 + (st - 1) * c.sanN,
        pm: null,
        defense: 10 + (s.attributes["AGI"] ?? 0),
        // limite de PE por turno é sempre 1
        peLimit: 1,
      };
    }
    return {
      pv: c ? c.pv0 + VIG + (lvl - 1) * (c.pvN + VIG) : null,
      pe: c ? c.pe0 + PRE + (lvl - 1) * (c.peN + PRE) : null,
      // cada Transcender ocupa um aumento de NEX sem ganho de Sanidade (OPRPG, p. 26)
      san: c ? c.san0 + Math.max(0, lvl - 1 - transcenders(s)) * c.sanN : null,
      pm: null,
      defense: 10 + (s.attributes["AGI"] ?? 0),
      peLimit: lvl,
    };
  }
  if (s.system === "t20") {
    const c = findClass(T20_CLASSES, s.className);
    const CON = s.attributes["CON"] ?? 0;
    const lvl = Math.max(1, s.level);
    return {
      pv: c ? c.pv0 + CON + (lvl - 1) * (c.pvN + CON) : null,
      pe: null,
      san: null,
      pm: c ? c.pm * lvl : null,
      defense: 10 + (s.attributes["DES"] ?? 0),
      peLimit: null,
    };
  }
  return { pv: null, pe: null, san: null, pm: null, defense: null, peLimit: null };
}

const SKILL_WORDS =
  /(luta|pontaria|ataque|acrobacia|atletismo|furtividade|ocultismo|vontade|reflexos|fortitude|intimida[cç][aã]o)/i;
const DICE_EXPR = /\d+d\d+(?:\s*[+-]\s*\d+(?:d\d+)?)*/i;

/** Teste, dano e crítico de um ataque em fórmula (aceita o que a IA escreve como frase). */
type AttackFormula = {
  test?: string | undefined;
  damage?: string | undefined;
  critical?: string | undefined;
};
export function cleanAttack(a: Attack): AttackFormula {
  const out: AttackFormula = { test: a.test, damage: a.damage, critical: a.critical };
  // dano: "3d4+8 corte (...)" → "3d4+8"; "1d6/1d8" (duas mãos) fica como está
  if (
    a.damage &&
    !/^\s*\d+d\d+(\s*[+-]\s*\d+(d\d+)?)*(\s*\/\s*\d+d\d+(\s*[+-]\s*\d+)?)?\s*$/i.test(a.damage)
  ) {
    const m = DICE_EXPR.exec(a.damage);
    out.damage = m ? m[0].replace(/\s+/g, "") : undefined;
  }
  // crítico: "Margem 19-20, multiplicador x5" → "19/x5"; "19", "x3", "19/x3" ficam
  if (a.critical && !/^\s*(\d{2}(\s*\/\s*x\d)?|x\d)\s*$/i.test(a.critical)) {
    const margin =
      /(\d{2})\s*(?:-|–|a|ou mais|\+)/.exec(a.critical)?.[1] ?? /\b(1\d)\b/.exec(a.critical)?.[1];
    const mult = /x\s*(\d)/i.exec(a.critical)?.[1];
    out.critical =
      margin && margin !== "20"
        ? `${margin}${mult ? `/x${mult}` : ""}`
        : mult
          ? `x${mult}`
          : undefined;
  }
  // teste: "2d20+10 (Luta Veterano) +2 (Arma Atroz)" → "Luta" (a ficha soma a perícia sozinha)
  if (
    a.test &&
    !/^\s*[A-Za-zÀ-ú]+(\s*[+-]\s*\d+)?\s*$/.test(a.test) &&
    !/^\s*\d*d\d+(\s*[+-]\s*\d+)?\s*$/i.test(a.test)
  ) {
    const sk = SKILL_WORDS.exec(a.test)?.[1];
    out.test = sk
      ? sk.charAt(0).toUpperCase() + sk.slice(1).toLowerCase()
      : DICE_EXPR.exec(a.test)?.[0]?.replace(/\s+/g, "");
  }
  return out;
}

/**
 * Valida a ficha e corrige automaticamente o que for derivado das regras.
 * Fichas de criatura/NPC não recebem correção de recursos (podem seguir estatísticas livres).
 */
/** Nome comparável (sem acento, parênteses, pontuação ou prefixo "Trilha:"). */
const looseName = (t: string | undefined) =>
  norm(t)
    .replace(/\([^)]*\)/g, " ")
    .replace(/^(poder|trilha|origem|classe|habilidade)\s*[:—–-]\s*/, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export function validateSheet(
  input: Sheet,
  opts: { autoFix?: boolean } = {},
): { sheet: Sheet; issues: Issue[] } {
  const autoFix = opts.autoFix ?? true;
  const s: Sheet = JSON.parse(JSON.stringify(input));
  const issues: Issue[] = [];
  const isPc = s.kind === "character";

  if (s.system === "ordem") {
    if (isNex0Class(s.className) && s.kind === "character") {
      if (s.level !== 0) {
        issues.push({
          level: "correção",
          message: `${s.className} é uma pessoa comum: NEX 0%${isSurvivor(s.className) ? " (evolui por estágio)" : ""}.`,
        });
        s.level = 0;
      }
    } else if (!OP_NEX_VALUES.includes(s.level)) {
      const fixed = OP_NEX_VALUES.reduce((a, b) =>
        Math.abs(b - s.level) < Math.abs(a - s.level) ? b : a,
      );
      issues.push({
        level: "correção",
        message: `NEX ${s.level}% inválido; ajustado para ${fixed}%.`,
      });
      s.level = fixed;
    }
    if (isPc) {
      if (!findClass(OP_CLASSES, s.className)) {
        issues.push({
          level: "erro",
          message:
            "Classe deve ser Combatente, Especialista ou Ocultista (ou Mundano/Sobrevivente para NEX 0%).",
        });
      }
      const vals = Object.values(s.attributes);
      const max = s.level >= 20 ? 5 : 3;
      for (const [k, v] of Object.entries(s.attributes)) {
        if (v > 5)
          issues.push({ level: "erro", message: `${k} ${v} acima do limite absoluto (5).` });
        else if (s.level < 20 && v > 3)
          issues.push({ level: "erro", message: `${k} ${v} acima de 3 antes de NEX 20%.` });
        if (v < 0) issues.push({ level: "erro", message: `${k} não pode ser negativo.` });
      }
      const zeros = vals.filter((v) => v === 0).length;
      if (zeros > 1)
        issues.push({ level: "erro", message: "Apenas um atributo pode ser reduzido a 0." });
      const total = vals.reduce((a, b) => a + b, 0);
      // reduzir um atributo a 0 dá +1 ponto, mas ele perdeu 1: o total máximo não muda
      const budget = opAttrBudget(s.level, s.className, s.stage);
      if (total > budget)
        issues.push({
          level: "erro",
          message: `Atributos somam ${total}, máximo para NEX ${s.level}% é ${budget}.`,
        });
      else if (total < budget)
        issues.push({
          level: "aviso",
          message: `Atributos somam ${total}; ainda há ${budget - total} ponto(s) a distribuir.`,
        });
      void max;
      for (const sk of s.skills) {
        if (sk.grade && !OP_GRADES.includes(norm(sk.grade))) {
          issues.push({
            level: "aviso",
            message: `Grau de perícia "${sk.grade}" desconhecido em ${sk.name}.`,
          });
        }
        if (norm(sk.grade) === "veterano" && s.level < 35)
          issues.push({ level: "erro", message: `${sk.name}: grau Veterano exige NEX 35%.` });
        if (norm(sk.grade) === "expert" && s.level < 70)
          issues.push({ level: "erro", message: `${sk.name}: grau Expert exige NEX 70%.` });
      }
      // Perícias treinadas: 2 da origem + as da classe (Combatente 3+INT, Especialista 7+INT, Ocultista 5+INT)
      const clsKey = Object.keys(OP_CLASS_SKILLS).find((c) => norm(s.className).includes(norm(c)));
      const trainedCount = s.skills.filter((sk) =>
        ["treinado", "veterano", "expert"].includes(norm(sk.grade)),
      ).length;
      if (clsKey) {
        const INT = s.attributes["INT"] ?? 0;
        // O Intelecto pode ter subido depois da criação (NEX 20/50/80/95), e poderes, origem e
        // trilhas também treinam perícias: só avisa quando faltam mesmo no pior caso.
        const raises = [20, 50, 80, 95].filter((n) => s.level >= n).length;
        const minInt = Math.max(0, INT - raises);
        const expected = 2 + OP_CLASS_SKILLS[clsKey]!.choose + minInt;
        if (trainedCount < expected) {
          issues.push({
            level: "aviso",
            message: `${trainedCount} perícias treinadas; ${clsKey} com origem deve ter pelo menos ${expected} (2 da origem + ${OP_CLASS_SKILLS[clsKey]!.text}). Faltam ${expected - trainedCount}.`,
          });
        }
        for (const f of OP_CLASS_SKILLS[clsKey]!.fixed) {
          if (
            !s.skills.some(
              (sk) => norm(sk.name) === norm(f) && norm(sk.grade) !== "destreinado" && sk.grade,
            )
          )
            issues.push({ level: "aviso", message: `${clsKey} é sempre treinado em ${f}.` });
        }
      }
      const origin = ORIGINS.find((o) => norm(o.name) === norm(s.origin));
      if (s.origin && !origin)
        issues.push({
          level: "aviso",
          message: `Origem "${s.origin}" não está no livro básico (confira o nome).`,
        });
      if (origin) {
        // As 2 perícias são escolhidas no poder de origem (podem trocar se repetirem as da classe)
        const power = s.abilities.find(
          (a) => a.tag === "Origem" || norm(a.name) === norm(origin.power.name),
        );
        // sem escolha salva (ficha importada): valem as do livro que já estão treinadas
        const picked = power?.skills?.length
          ? power.skills
          : origin.skills.filter((n) =>
              s.skills.some(
                (sk) => norm(sk.name) === norm(n) && sk.grade && norm(sk.grade) !== "destreinado",
              ),
            );
        if (picked.length < 2)
          issues.push({
            level: "aviso",
            message: `Escolha as 2 perícias da origem ${origin.name} (livro: ${origin.skills.join(" e ")}; se repetir alguma, troque por outra).`,
          });
        for (const f of picked)
          if (
            !s.skills.some(
              (sk) => norm(sk.name) === norm(f) && sk.grade && norm(sk.grade) !== "destreinado",
            )
          )
            issues.push({
              level: "aviso",
              message: `A origem treina ${f}, mas ela não está treinada.`,
            });
        if (!s.abilities.some((a) => looseName(a.name) === looseName(origin.power.name)))
          issues.push({
            level: "aviso",
            message: `Falta o poder de origem "${origin.power.name}".`,
          });
      }
      if (s.trail) {
        const trail = TRAILS.find((t) => norm(t.name) === norm(s.trail));
        if (!trail)
          issues.push({ level: "aviso", message: `Trilha "${s.trail}" não está no livro básico.` });
        else {
          if (clsKey && trail.className !== clsKey)
            issues.push({
              level: "erro",
              message: `A trilha ${trail.name} é de ${trail.className}, não de ${clsKey}.`,
            });
          if (s.level < 10)
            issues.push({ level: "erro", message: "Trilha só é escolhida em NEX 10%." });
          for (const p of trail.powers) {
            if (
              p.nex <= s.level &&
              !s.abilities.some((a) => looseName(a.name) === looseName(p.name))
            )
              issues.push({
                level: "aviso",
                message: `Falta o poder de trilha "${p.name}" (NEX ${p.nex}%).`,
              });
          }
        }
      }
      for (const r of s.rituals) {
        const circle = num(r.circle, 1);
        const maxCircle = s.level >= 85 ? 4 : s.level >= 55 ? 3 : s.level >= 25 ? 2 : 1;
        if (circle > maxCircle)
          issues.push({
            level: "erro",
            message: `Ritual ${r.name} (${circle}º círculo) exige NEX maior.`,
          });
      }
    }
  }

  if (s.system === "t20") {
    if (s.level < 1 || s.level > 20) {
      const fixed = Math.min(20, Math.max(1, Math.round(s.level)));
      issues.push({
        level: "correção",
        message: `Nível ${s.level} inválido; ajustado para ${fixed}.`,
      });
      s.level = fixed;
    }
    if (isPc) {
      if (!findClass(T20_CLASSES, s.className))
        issues.push({
          level: "aviso",
          message: `Classe "${s.className ?? "—"}" não reconhecida entre as classes básicas de Tormenta20.`,
        });
      if (!s.race) issues.push({ level: "aviso", message: "Raça não informada." });
      if (!s.origin) issues.push({ level: "aviso", message: "Origem não informada." });
      for (const [k, v] of Object.entries(s.attributes)) {
        if (v < -2 || v > 10)
          issues.push({
            level: "erro",
            message: `${k} ${v} fora de uma faixa plausível (-2 a +10).`,
          });
      }
    }
  }

  // Ataques escritos como frase ("3d4+8 corte (base +5 Ataque Especial)", "Margem 19-20, x5"):
  // a ficha só calcula fórmulas, então fica só a fórmula (o resto vira observação de quem leu).
  for (const a of s.attacks) {
    const clean = cleanAttack(a);
    const changed = (["test", "damage", "critical"] as const).filter((k) => clean[k] !== a[k]);
    if (!changed.length) continue;
    if (autoFix) {
      for (const k of changed) {
        const v = clean[k];
        if (v === undefined) delete a[k];
        else a[k] = v;
      }
      issues.push({
        level: "correção",
        message: `${a.name}: ${changed.map((k) => ({ test: "teste", damage: "dano", critical: "crítico" })[k]).join(", ")} reescrito como fórmula (${[a.test, a.damage, a.critical].filter(Boolean).join(" · ")}). Bônus que dependem de poder (ex.: Ataque Especial) ficam no poder, não no dano da arma.`,
      });
    } else
      issues.push({
        level: "aviso",
        message: `${a.name}: dano/crítico/teste escrito como texto; use fórmulas (ex.: 1d8+2, 19/x3, Luta).`,
      });
  }

  // Ordem: poderes paranormais e rituais só pelos caminhos das regras
  if (s.system === "ordem" && isPc) {
    const n = (x: string) =>
      norm(x)
        .replace(/\s*\(.*\)\s*/g, " ")
        .trim();
    const paranormalNames = new Set(PARANORMAL_POWERS.map((p) => n(p.name)));
    const isParanormal = (a: Named) => a.tag === "Paranormal" || paranormalNames.has(n(a.name));
    const paranormal = s.abilities.filter(isParanormal);
    const transcend = s.abilities.filter((a) => /^transcender\b/.test(n(a.name))).length;
    if (paranormal.length > transcend)
      issues.push({
        level: "erro",
        message: `${paranormal.length} poder(es) paranormal(is) (${paranormal.map((a) => a.name).join(", ")}) e ${transcend} Transcender: cada poder paranormal precisa de um Transcender (poder de classe).`,
      });
    const learn = s.abilities.filter((a) => /^aprender ritual\b/.test(n(a.name))).length;
    const occultist = /ocultista/.test(norm(s.className));
    const lvl = nexLevel(s.level);
    // Ocultista (Escolhido pelo Outro Lado): 3 rituais no NEX 5% e +1 a cada NEX; os outros, só por Aprender Ritual
    const allowed =
      (occultist ? 3 + (lvl - 1) : 0) + learn + (s.inventory.some((it) => it.grimoire) ? 99 : 0);
    if (s.rituals.length > allowed)
      issues.push({
        level: "erro",
        message: occultist
          ? `${s.rituals.length} rituais; um Ocultista de NEX ${s.level}% conhece até ${3 + (lvl - 1)}${learn ? ` (+${learn} por Aprender Ritual)` : ""}.`
          : `${s.className ?? "Esta classe"} não conjura rituais por conta própria: cada ritual precisa de um Aprender Ritual (poder paranormal, que por sua vez precisa de Transcender). Tem ${s.rituals.length} ritual(is) e ${learn} Aprender Ritual.`,
      });
    // círculo máximo: Ocultista 2º em NEX 25%, 3º em 55%, 4º em 85%; Aprender Ritual 1º, 2º em 45%, 3º em 75%
    const maxCircle = occultist
      ? s.level >= 85
        ? 4
        : s.level >= 55
          ? 3
          : s.level >= 25
            ? 2
            : 1
      : s.level >= 75
        ? 3
        : s.level >= 45
          ? 2
          : 1;
    for (const r of s.rituals)
      if ((r.circle ?? 1) > maxCircle)
        issues.push({
          level: "erro",
          message: `${r.name} é de ${r.circle}º círculo; no NEX ${s.level}% ${occultist ? "o Ocultista" : "Aprender Ritual"} vai até o ${maxCircle}º.`,
        });
  }

  const d = derivedStats(s);
  if (isPc && autoFix) {
    const fix = (
      label: string,
      p: { current: number; max: number } | undefined,
      expected: number | null,
    ) => {
      if (!p || expected === null || p.max === expected) return;
      issues.push({
        level: "correção",
        message: `${label} máximo era ${p.max}; pelas regras é ${expected}.`,
      });
      p.max = expected;
      if (p.current > expected || p.current === 0) p.current = expected;
    };
    fix("PV", s.pv, d.pv);
    fix("PE", s.pe, d.pe);
    fix("Sanidade", s.san, d.san);
    fix("PM", s.pm, d.pm);
    if (d.defense !== null && s.defense < d.defense) {
      issues.push({
        level: "aviso",
        message: `Defesa ${s.defense} abaixo do mínimo base (${d.defense}) — confira equipamento.`,
      });
    }
  }
  return { sheet: s, issues };
}
