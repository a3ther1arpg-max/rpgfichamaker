// Busca na base de conhecimento (registros organizados dos livros): termos da pergunta +
// sinônimos de regras ("restaurar" → "recupera", "esforço" → "PE"), com categoria deduzida.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { KbCategory } from "./format";

const STOP = new Set(
  "a o as os um uma uns umas de do da dos das em no na nos nas por para pra com sem sobre como que qual quais quando onde porque é e ou se ser ter tem têm foi são está estão isso isto esse essa este esta me mim meu minha seu sua você vocês ele ela eles elas nós lhe mais menos muito muita pouco tudo todo toda todos todas livro livros regra regras fala falar diga dizer explica explique quero queria preciso pode poderia sabe existe existem algum alguma alguns algumas coisa coisas lista listar mostra mostre".split(
    " ",
  ),
);

/** Sinônimos usados nos livros de Ordem (a chave aparece na pergunta, os valores no livro). */
const SYNONYMS: Record<string, string[]> = {
  restaurar: ["recupera", "recuperar"],
  restaura: ["recupera"],
  restauram: ["recupera"],
  restauravam: ["recupera"],
  recuperar: ["recupera"],
  regenerar: ["recupera"],
  curar: ["cura", "recupera"],
  cura: ["recupera"],
  esforco: ["pe"],
  vida: ["pv"],
  sanidade: ["san"],
  dano: ["dano"],
  armadura: ["protecao", "defesa"],
  escudo: ["protecao", "bloqueio"],
  municao: ["municao"],
  magia: ["ritual"],
  feitico: ["ritual"],
  monstro: ["criatura", "ameaca"],
  inimigo: ["criatura", "ameaca"],
};

const CATEGORY_HINTS: [RegExp, KbCategory[]][] = [
  [/\barmas?\b|faca|espada|pistola|fuzil|revolver|machado/, ["arma"]],
  [/armadura|protec|escudo|colete/, ["protecao"]],
  [
    /\bitens?\b|equipamento|consumiv|comida|acessori/,
    ["item", "acessorio", "item_paranormal", "arma", "protecao", "municao"],
  ],
  [/municao|bala/, ["municao"]],
  [/modificac/, ["modificacao"]],
  [/maldic/, ["maldicao"]],
  [/\brituais?\b|magia|feitico|conjura/, ["ritual"]],
  [/\bpoder(es)?\b|habilidade/, ["poder", "habilidade"]],
  [/\borigem|origens\b/, ["origem"]],
  [/\btrilhas?\b/, ["trilha"]],
  [/\bclasses?\b|combatente|especialista|ocultista/, ["classe", "habilidade"]],
  [/criatura|monstro|ameaca|inimigo|bestiario/, ["criatura"]],
  [/condic|efeito|atordoad|abalad|caido|sangrando/, ["condicao"]],
  [/\bnpcs?\b/, ["npc"]],
  [/combate|turno|acao|ataque|defesa|esquiva|bloqueio|critico/, ["regra_combate"]],
];

const fold = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Termos de busca da pergunta (mantém siglas curtas de regra: PE, PV, SAN, DT, NEX). */
export function kbTerms(question: string, extra: string[] = []): string[] {
  const words = fold(question)
    .replace(/[^a-z0-9\s+-]/g, " ")
    .split(/\s+/)
    .filter((w) => (w.length >= 3 || /^(pe|pv|dt|rd)$/.test(w)) && !STOP.has(w));
  const out = new Set<string>(extra.map((x) => fold(x).trim()).filter(Boolean));
  for (const w of words) {
    out.add(w);
    for (const s of SYNONYMS[w] ?? []) out.add(s);
  }
  return [...out].slice(0, 16);
}

/** Categorias que a pergunta sugere (vazio = todas). */
export function kbCategoriesFor(question: string): KbCategory[] {
  const q = fold(question);
  const set = new Set<KbCategory>();
  for (const [re, cats] of CATEGORY_HINTS) if (re.test(q)) cats.forEach((c) => set.add(c));
  return [...set];
}

export type KbHit = {
  id: string;
  book_slug: string;
  book_title: string;
  category: string;
  subcategory: string | null;
  name: string;
  page: number | null;
  section: string | null;
  summary: string | null;
  cost: string | null;
  requirements: string | null;
  effect: string | null;
  duration: string | null;
  execution: string | null;
  range: string | null;
  target: string | null;
  resistance: string | null;
  element: string | null;
  circle: number | null;
  damage: string | null;
  critical: string | null;
  item_category: number | null;
  spaces: number | null;
  score: number;
};

/**
 * Busca registros da base. Os termos vão com "or" (basta um aparecer; o ranking favorece quem
 * tem vários). Se a busca com categoria não achar nada, tenta sem categoria.
 */
export async function searchKnowledge(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: SupabaseClient<any>,
  question: string,
  opts: { keywords?: string[]; categories?: string[]; books?: string[]; limit?: number } = {},
): Promise<KbHit[]> {
  // "armas categoria 1", "itens de categoria II": lista direta da base, todos os da categoria
  const catNum = itemCategoryIn(question);
  const listed =
    catNum !== null ? await byItemCategory(db, catNum, kbCategoriesFor(question), opts.books) : [];
  const terms = kbTerms(question, opts.keywords);
  if (terms.length === 0) return listed;
  const q = terms.map((t) => (t.includes(" ") ? `"${t}"` : t)).join(" or ");
  const cats = opts.categories?.length ? opts.categories : kbCategoriesFor(question);
  const run = async (categories: string[] | null) => {
    const { data, error } = await db.rpc("search_kb", {
      q,
      p_categories: categories,
      p_books: opts.books?.length ? opts.books : null,
      match_count: opts.limit ?? 30,
    });
    if (error) throw new Error(error.message);
    return (data ?? []) as KbHit[];
  };
  // categoria sugerida pela pergunta e a base toda juntas: "itens que aumentam o limite de PE"
  // também precisa achar poderes que fazem isso
  const [inCat, all] = await Promise.all([
    cats.length ? run(cats) : Promise.resolve([] as KbHit[]),
    run(null),
  ]);
  const byId = new Map<string, KbHit>();
  for (const h of [...inCat.map((h) => ({ ...h, score: h.score * 1.15 })), ...all])
    if (!byId.has(h.id) || byId.get(h.id)!.score < h.score) byId.set(h.id, h);
  for (const h of listed) byId.set(h.id, h);
  const ranked = [...byId.values()].sort((a, b) => b.score - a.score);
  // com lista por categoria, ela vem inteira (a pergunta pede "todas"/"as melhores")
  return ranked.slice(0, Math.max(opts.limit ?? 30, listed.length));
}

const ROMAN: Record<string, number> = {
  "0": 0,
  i: 1,
  ii: 2,
  iii: 3,
  iv: 4,
  "1": 1,
  "2": 2,
  "3": 3,
  "4": 4,
};

/** Categoria de item pedida na pergunta ("categoria 1", "categoria II", "cat. 0"), ou null. */
export function itemCategoryIn(question: string): number | null {
  const m = /\bcat(?:egoria)?\.?\s*(iv|i{1,3}|[0-4])\b/i.exec(question);
  return m ? (ROMAN[m[1]!.toLowerCase()] ?? null) : null;
}

const ITEM_CATS = [
  "arma",
  "protecao",
  "item",
  "acessorio",
  "municao",
  "item_paranormal",
  "maldicao",
  "modificacao",
];

/** Todos os registros de uma categoria de item (0 a 4), filtrando o tipo quando a pergunta diz. */
async function byItemCategory(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: SupabaseClient<any>,
  n: number,
  hinted: string[],
  books?: string[],
): Promise<KbHit[]> {
  const cats = hinted.filter((c) => ITEM_CATS.includes(c));
  let q = db
    .from("kb_entries")
    .select(
      "id, category, subcategory, name, page, section, summary, cost, requirements, effect, duration, execution, range, target, resistance, element, circle, damage, critical, item_category, spaces, kb_books!inner(slug, title)",
    )
    .eq("item_category", n)
    .in("category", cats.length ? cats : ITEM_CATS)
    .order("name")
    .limit(80);
  if (books?.length) q = q.in("kb_books.slug", books);
  const { data, error } = await q;
  if (error) return [];
  return ((data ?? []) as Record<string, unknown>[]).map((r) => {
    const b = r["kb_books"] as { slug: string; title: string };
    return { ...(r as unknown as KbHit), book_slug: b.slug, book_title: b.title, score: 10 };
  });
}

/** Registro em uma linha para o prompt da IA (com livro e página, para citar). */
export function kbLine(h: KbHit) {
  const fields: [string, string | number | null][] = [
    ["custo", h.cost],
    ["requisitos", h.requirements],
    ["execução", h.execution],
    ["alcance", h.range],
    ["alvo", h.target],
    ["duração", h.duration],
    ["resistência", h.resistance],
    ["elemento", h.element],
    ["círculo", h.circle],
    ["dano", h.damage],
    ["crítico", h.critical],
    ["categoria", h.item_category],
    ["espaços", h.spaces],
  ];
  const parts = fields.filter(([, v]) => v !== null && v !== "").map(([k, v]) => `${k}: ${v}`);
  return `• ${h.name} [${h.category}${h.subcategory ? ` / ${h.subcategory}` : ""}] — ${h.book_title}${h.page != null ? `, p. ${h.page}` : ""}${parts.length ? ` | ${parts.join(" | ")}` : ""}${h.effect ? ` | efeito: ${h.effect}` : ""}${!h.effect && h.summary ? ` | ${h.summary}` : ""}`;
}
