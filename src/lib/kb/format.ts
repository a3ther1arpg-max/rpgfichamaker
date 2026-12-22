// Formato padrão da base de conhecimento ("fichamaker-kb/1"): o processamento local dos livros
// gera um JSON neste formato, e a área de administrador importa. Compartilhado cliente/servidor.
import { z } from "zod";

export const KB_FORMAT = "fichamaker-kb/1";

/** Categorias da base (chave → nome mostrado). */
export const KB_CATEGORIES = {
  item: "Itens e equipamentos",
  arma: "Armas",
  protecao: "Armaduras e proteções",
  acessorio: "Acessórios",
  municao: "Munições",
  modificacao: "Modificações de itens",
  maldicao: "Maldições de itens",
  item_paranormal: "Itens paranormais",
  habilidade: "Habilidades de classe",
  poder: "Poderes",
  ritual: "Rituais",
  classe: "Classes",
  trilha: "Trilhas",
  origem: "Origens",
  atributo: "Atributos",
  pericia: "Perícias",
  condicao: "Condições e efeitos",
  criatura: "Criaturas e ameaças",
  npc: "NPCs",
  regra_combate: "Regras de combate",
  regra_geral: "Regras gerais",
  progressao: "Progressão de personagens",
  tabela: "Tabelas",
  formula: "Fórmulas e cálculos",
} as const;
export type KbCategory = keyof typeof KB_CATEGORIES;
export const KB_CATEGORY_KEYS = Object.keys(KB_CATEGORIES) as KbCategory[];

export const KB_BOOK_KINDS = ["base", "suplemento", "aventura"] as const;

const text = z.string().trim().min(1).max(4000);
const opt = text.nullish();

export const kbEntrySchema = z.object({
  category: z.enum(KB_CATEGORY_KEYS as [KbCategory, ...KbCategory[]]),
  subcategory: z.string().trim().max(120).nullish(),
  name: z.string().trim().min(1).max(160),
  page: z.number().int().min(0).max(2000).nullish(),
  section: z.string().trim().max(200).nullish(),
  /** resumo com as próprias palavras (nunca o texto copiado do livro) */
  summary: opt,
  cost: opt,
  requirements: opt,
  effect: opt,
  duration: opt,
  execution: opt,
  range: opt,
  target: opt,
  resistance: opt,
  element: z.string().trim().max(60).nullish(),
  circle: z.number().int().min(1).max(5).nullish(),
  damage: z.string().trim().max(120).nullish(),
  critical: z.string().trim().max(40).nullish(),
  item_category: z.number().int().min(0).max(4).nullish(),
  spaces: z.number().min(0).max(50).nullish(),
  data: z.record(z.unknown()).optional(),
  /** texto exato do livro (vai para a tabela protegida kb_sources, lida só pela IA e pelo admin) */
  source_text: z.string().max(30000).nullish(),
  /** campos que o livro não traz (ex.: ["duração"]) */
  missing: z.array(z.string().trim().max(40)).max(20).optional(),
});
export type KbEntryInput = z.infer<typeof kbEntrySchema>;

export const kbBookSchema = z.object({
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "use letras minúsculas, números e hífens"),
  title: z.string().trim().min(1).max(200),
  system: z.string().trim().min(1).max(40).default("ordem"),
  edition: z.string().trim().max(40).nullish(),
  kind: z.enum(KB_BOOK_KINDS).default("suplemento"),
  notes: z.string().trim().max(2000).nullish(),
});

export const kbSectionSchema = z.object({
  title: z.string().trim().min(1).max(200),
  parent_title: z.string().trim().max(200).nullish(),
  page_start: z.number().int().min(0).max(2000).nullish(),
  page_end: z.number().int().min(0).max(2000).nullish(),
});

export const kbFileSchema = z.object({
  format: z.literal(KB_FORMAT),
  book: kbBookSchema,
  sections: z.array(kbSectionSchema).max(2000).default([]),
  entries: z.array(kbEntrySchema).max(5000),
});
export type KbFile = z.infer<typeof kbFileSchema>;

/** Nome comparável (sem acento, pontuação ou espaços repetidos). */
export function kbNorm(t: string) {
  return t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Chave que impede duplicar o mesmo registro do mesmo livro. */
export const kbDedupeKey = (bookSlug: string, category: string, name: string) =>
  `${bookSlug}|${category}|${kbNorm(name)}`;

/** Campos que costumam existir por categoria: os vazios sem estar em "missing" = incompleto. */
const EXPECTED: Partial<Record<KbCategory, (keyof KbEntryInput)[]>> = {
  arma: ["damage", "critical", "item_category", "spaces"],
  protecao: ["effect", "item_category", "spaces"],
  item: ["effect", "item_category", "spaces"],
  acessorio: ["effect", "item_category", "spaces"],
  item_paranormal: ["effect", "element", "item_category"],
  ritual: ["element", "circle", "execution", "range", "duration", "effect"],
  poder: ["effect"],
  habilidade: ["effect"],
  origem: ["effect"],
  trilha: ["summary"],
  criatura: ["summary"],
  condicao: ["effect"],
};

/** Campos esperados que ficaram vazios sem a marcação de "o livro não informa". */
export function kbIncomplete(e: KbEntryInput): string[] {
  const missing = new Set((e.missing ?? []).map(kbNorm));
  // com o texto exato do livro guardado, efeito e resumo estão cobertos
  if (e.source_text) ["effect", "summary"].forEach((f) => missing.add(f));
  return (EXPECTED[e.category] ?? []).filter((f) => {
    const v = e[f];
    return (v === null || v === undefined || v === "") && !missing.has(kbNorm(String(f)));
  });
}

/** Valida um arquivo e devolve erros legíveis e avisos (duplicados, incompletos). */
export function validateKbFile(
  raw: unknown,
): { ok: true; file: KbFile; warnings: string[] } | { ok: false; errors: string[] } {
  const parsed = kbFileSchema.safeParse(raw);
  if (!parsed.success)
    return {
      ok: false,
      errors: parsed.error.issues
        .slice(0, 50)
        .map((i) => `${i.path.join(".") || "(arquivo)"}: ${i.message}`),
    };
  const file = parsed.data;
  const warnings: string[] = [];
  const seen = new Map<string, number>();
  file.entries.forEach((e, i) => {
    const k = kbDedupeKey(file.book.slug, e.category, e.name);
    if (seen.has(k))
      warnings.push(`entries.${i}: "${e.name}" repete o registro ${seen.get(k)} (fica o último)`);
    else seen.set(k, i);
    const inc = kbIncomplete(e);
    if (inc.length) warnings.push(`entries.${i}: "${e.name}" sem ${inc.join(", ")}`);
    if (e.page == null) warnings.push(`entries.${i}: "${e.name}" sem página`);
  });
  return { ok: true, file, warnings };
}
