// Busca híbrida nos livros: por significado (embeddings) + por palavras-chave (texto em português),
// em paralelo, combinadas por Reciprocal Rank Fusion. Livros do usuário + livros públicos.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

type Admin = SupabaseClient<Database>;
export type SearchHit = { document_id: string; title: string; page: number | null; content: string; score: number; via: "significado" | "palavras" | "ambos" };

const STOP = new Set(
  "a o as os um uma uns umas de do da dos das em no na nos nas por para pra com sem sobre como que qual quais quando onde porque porquê é e ou se ser ter tem foi são está estão isso isto esse essa este esta me mim meu minha seu sua você vocês ele ela eles elas nós lhe mais menos muito muita pouco tudo todo toda livro livros regra regras fala falar diga dizer explica explique quero queria preciso pode poderia sabe sobre".split(
    " ",
  ),
);

/** Palavras relevantes de uma pergunta (sem artigos/conectivos), sem repetir. */
export function keywordsOf(text: string, extra: string[] = []): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP.has(w));
  return [...new Set([...extra.map((k) => k.trim().toLowerCase()).filter(Boolean), ...words])].slice(0, 12);
}

const withTimeout = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

export async function hybridSearch(admin: Admin, userId: string, query: string, opts: { keywords?: string[]; limit?: number; semanticTimeoutMs?: number } = {}): Promise<SearchHit[]> {
  const limit = opts.limit ?? 8;
  const kws = keywordsOf(query, opts.keywords);

  const semantic = (async () => {
    const { embedTexts } = await import("./gateway.server");
    const [embedding] = await withTimeout(embedTexts([query], "query"), opts.semanticTimeoutMs ?? 8000);
    const { data, error } = await admin.rpc("match_chunks", { query_embedding: JSON.stringify(embedding), match_count: limit * 2, p_user_id: userId });
    if (error) throw new Error(error.message);
    return (data ?? []) as Omit<SearchHit, "score" | "via">[];
  })().catch(() => [] as Omit<SearchHit, "score" | "via">[]);

  const keyword = (async () => {
    if (kws.length === 0) return [];
    // "or" entre as palavras: acha trechos que tenham qualquer uma; o ranking favorece os que têm várias.
    const q = kws.map((k) => (k.includes(" ") ? `"${k}"` : k)).join(" or ");
    const { data, error } = await admin.rpc("search_chunks_text", { q, p_user_id: userId, match_count: limit * 2 });
    if (!error) return (data ?? []) as Omit<SearchHit, "score" | "via">[];
    // Sem o SQL de busca (supabase/busca.sql): busca simples
    const { textSearchChunks } = await import("./chat-tools.server");
    return textSearchChunks(admin, userId, kws.join(" or "), limit * 2);
  })().catch(() => [] as Omit<SearchHit, "score" | "via">[]);

  const [sem, key] = await Promise.all([semantic, keyword]);
  const merged = new Map<string, SearchHit>();
  const add = (list: Omit<SearchHit, "score" | "via">[], via: "significado" | "palavras") =>
    list.forEach((h, rank) => {
      const id = `${h.document_id}:${h.page}:${h.content.slice(0, 60)}`;
      const prev = merged.get(id);
      const score = 1 / (60 + rank);
      if (prev) merged.set(id, { ...prev, score: prev.score + score, via: prev.via === via ? via : "ambos" });
      else merged.set(id, { document_id: h.document_id, title: h.title, page: h.page, content: h.content, score, via });
    });
  add(sem, "significado");
  add(key, "palavras");
  return [...merged.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Lê o texto de páginas de um livro (do usuário ou público), na ordem. Máx. 4 páginas / 14 mil caracteres. */
export async function readPages(admin: Admin, userId: string, documentId: string, from: number, to: number) {
  const { data: doc } = await admin.from("documents").select("id, title, user_id, visibility").eq("id", documentId).maybeSingle();
  if (!doc || (doc.user_id !== userId && doc.visibility !== "public")) return { error: "Documento não encontrado." };
  const end = Math.min(to, from + 3);
  const { data, error } = await admin
    .from("document_chunks")
    .select("page, chunk_index, content")
    .eq("document_id", documentId)
    .gte("page", from)
    .lte("page", end)
    .order("chunk_index");
  if (error) return { error: error.message };
  const text = (data ?? []).map((c) => `[p. ${c.page}] ${c.content}`).join("\n").slice(0, 14000);
  return { title: doc.title, pages: `${from}–${end}`, text: text || "(sem texto nessas páginas)" };
}
