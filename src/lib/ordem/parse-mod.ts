// Lê uma modificação escrita em português ("+2 em Defesa", "Vigor no lugar de Presença
// para PE e DT", "+1 PV por NEX") e devolve as automações equivalentes.

import { OP_SKILLS } from "./skills";
import type { Modifier, ModTarget } from "./types";

const fold = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const ATTRS: { key: string; re: RegExp; abbr: RegExp }[] = [
  { key: "AGI", re: /\bagilidade\b/, abbr: /\bAGI\b/ },
  { key: "FOR", re: /\bforca\b/, abbr: /\bFOR\b/ },
  { key: "INT", re: /\bintelecto\b/, abbr: /\bINT\b/ },
  { key: "PRE", re: /\bpresenca\b/, abbr: /\bPRE\b/ },
  { key: "VIG", re: /\bvigor\b/, abbr: /\bVIG\b/ },
];

/** Atributos citados, na ordem em que aparecem (nome por extenso ou sigla em maiúsculas). */
function attrsIn(raw: string): { key: string; at: number }[] {
  const f = fold(raw);
  const out: { key: string; at: number }[] = [];
  for (const a of ATTRS) {
    const m = a.re.exec(f) ?? a.abbr.exec(raw);
    if (m) out.push({ key: a.key, at: m.index });
  }
  return out.sort((a, b) => a.at - b.at);
}

const SWAP_WORDS =
  /\b(troca|trocar|troque|usa|usar|use|utiliza|substitui|substituir|no lugar|em vez|ao inves|calculo|calcula|baseado|baseada|passa a|muda|mudar)\b/;
const NUMBER = /([+\-−]?)\s*(\d+)/;

/** Alvos numéricos: o mais específico primeiro; o trecho encontrado é apagado para não contar duas vezes. */
const TARGETS: { re: RegExp; target: ModTarget }[] = [
  { re: /(limite de pe|pe por turno)/, target: "peTurn" },
  { re: /custo[a-z ]{0,20}ritua(l|is)/, target: "ritualCost" },
  { re: /margem( de ameaca)?/, target: "critMargin" },
  { re: /multiplicador( de critico)?/, target: "critMult" },
  { re: /todas as pericias/, target: "allSkills" },
  { re: /(testes? de )?resistencias?\b/, target: "resistances" },
  { re: /\bdefesa\b/, target: "defense" },
  { re: /\bdt\b/, target: "dt" },
  { re: /\b(acerto|ataques?)\b/, target: "attack" },
  { re: /\bdano\b/, target: "damage" },
  { re: /\bdeslocamento\b/, target: "displacement" },
  { re: /\bespacos?\b/, target: "spaces" },
  { re: /\b(sanidade|san)\b/, target: "sanMax" },
  { re: /\b(pe|esforco)\b/, target: "peMax" },
  { re: /\b(pv|vida)\b/, target: "pvMax" },
];

function parseClause(raw: string): Modifier[] {
  const f = fold(raw);
  if (!f.trim()) return [];
  const num = NUMBER.exec(f);

  // Troca de atributo: "Vigor no lugar de Presença no PE", "PE usa Agilidade"...
  const attrs = attrsIn(raw);
  if (attrs.length && (!num || SWAP_WORDS.test(f)) && /\b(pe|esforco|dt|pv|vida)\b/.test(f)) {
    // o atributo que sai vem depois de "no lugar de / em vez de / ao invés de";
    // o que entra pode vir depois de "por" ("troca Presença por Vigor")
    let attr: string | undefined;
    const por = /\bpor\s+(\w+)/.exec(f);
    if (por) attr = attrsIn(por[1]!)[0]?.key;
    if (!attr) {
      const out = /(no lugar|em vez|ao inves) d[eao]s?\s+(\w+)/.exec(f);
      const leaving = out ? attrsIn(out[2]!)[0]?.key : undefined;
      attr = attrs.find((a) => a.key !== leaving)?.key;
    }
    if (!attr) return [];
    const mods: Modifier[] = [];
    if (/\b(pe|esforco)\b/.test(f)) mods.push({ target: "peAttr", value: 0, attr });
    if (/\bdt\b/.test(f)) mods.push({ target: "dtAttr", value: 0, attr });
    if (/\b(pv|vida)\b/.test(f)) mods.push({ target: "pvAttr", value: 0, attr });
    return mods;
  }

  if (!num) return [];
  const negative = num[1] === "-" || num[1] === "−" || /\b(menos|reduz|penalidade|perde)\b/.test(f);
  const value = Number(num[2]) * (negative ? -1 : 1);
  const perNex = /(por nex|\/ ?nex|a cada nex|cada 5%|por nivel)/.test(f);
  let rest = f.replace(num[0], " ").replace(/(por nex|\/ ?nex|a cada nex|cada 5%|por nivel)/, " ");

  const targets: ModTarget[] = [];
  for (const sk of OP_SKILLS) {
    const re = new RegExp(`\\b${fold(sk.name)}\\b`);
    if (re.test(rest)) {
      targets.push(`skill:${sk.name}`);
      rest = rest.replace(re, " ");
    }
  }
  for (const t of TARGETS) {
    if (t.re.test(rest)) {
      targets.push(t.target);
      rest = rest.replace(t.re, " ");
    }
  }
  if (!targets.length) for (const a of attrs) targets.push(`attr:${a.key}`);
  return targets.map((target) => ({
    target,
    value,
    ...(perNex ? { scaling: "perNex" as const } : {}),
  }));
}

/** Várias modificações podem vir separadas por vírgula, ponto e vírgula ou linhas. */
export function parseMods(text: string): Modifier[] {
  return text.split(/[;\n]|,(?!\d)|\.\s/).flatMap((c) => parseClause(c));
}
