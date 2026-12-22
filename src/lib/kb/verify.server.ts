// Conferência automática das respostas do chat: os nomes que a IA destacou (itens, poderes,
// rituais, modificações...) precisam existir nos livros. O que não existir vira um aviso no fim.
import type { SupabaseClient } from "@supabase/supabase-js";

const GENERIC =
  /^(o que faz|fonte|efeito|efeitos|regra|regras|importante|nota|dica|aten[cç][aã]o|resumo|exemplo|observa[cç][aã]o|custo|requisito|pr[eé]-requisito|dura[cç][aã]o|alcance|categoria|espa[cç]o|dano|cr[ií]tico|limite de pe|pontos de esfor[cç]o|pe|pv|san|nex|ordem paranormal( rpg)?|sobrevivendo ao horror|arquivos secretos.*|combatente|especialista|ocultista|mundano|sobrevivente|discente|verdadeiro|normal|sim|n[aã]o|sangue|morte|energia|conhecimento|medo)$/i;

/** Nomes próprios que a resposta apresenta como coisas do livro (negrito e títulos de lista). */
export function claimedNames(text: string): string[] {
  const out = new Set<string>();
  const add = (raw: string, maxWords = 5) => {
    const n = raw
      .replace(/[*_`"“”]/g, "")
      .replace(/\s*\(.*?\)\s*$/, "")
      .replace(/[:.;,!?]+$/, "")
      .replace(
        /^(item|poder|ritual|habilidade|modifica[cç][aã]o|maldi[cç][aã]o|origem|trilha)\s*:\s*/i,
        "",
      )
      .trim();
    if (n.length < 4 || n.length > 60) return;
    if (!/^[A-ZÀ-Ú]/.test(n) || n.split(/\s+/).length > maxWords) return;
    // títulos descritivos ("Como funciona", "Por que...") não são nomes de coisas do livro
    if (
      /^(como|por|quando|onde|qual|quais|se|para|você|voce|isso|isto|exemplo|regras? (de|do|da|para)|dicas?|resumo|passo)\b/i.test(
        n,
      )
    )
      return;
    if (GENERIC.test(n) || /\d/.test(n) || /[:=,;]/.test(n)) return;
    // tem cara de nome de coisa: as palavras principais começam com maiúscula
    // ("Arma Atroz", "Golpe de Sorte"); ênfase como "Sem Transcender, sem rituais" não é nome
    const SMALL = /^(de|do|da|dos|das|e|o|a|os|as|em|no|na|com|por|para|ao|à)$/i;
    if (n.split(/\s+/).some((w) => !SMALL.test(w) && !/^[A-ZÀ-Ú0-9(]/.test(w))) return;
    if (/^(sem|não|nao|com|só|so|apenas|nunca|sempre|também|tambem)\b/i.test(n)) return;
    out.add(n);
  };
  for (const m of text.matchAll(/\*\*([^*\n]{3,70})\*\*/g)) add(m[1]!);
  // linhas de lista: "1. Nome", "1. Nome: descrição" ou "1. Modificação: Nome"
  const KIND =
    /^(item|poder|ritual|habilidade|modifica[cç][aã]o|maldi[cç][aã]o|origem|trilha|arma|prote[cç][aã]o|acess[oó]rio)$/i;
  for (const m of text.matchAll(/^\s*(?:\d+[.)]|[-•])\s+([^\n]{3,120})$/gm)) {
    const line = m[1]!.replace(/[*_]/g, "");
    const [head, ...tail] = line.split(/\s*[:–—]\s*/);
    if (head && KIND.test(head.trim()) && tail.length) add(tail[0]!, 4);
    else if (head) add(head.split(/\s+-\s+/)[0]!, 4);
  }
  return [...out].slice(0, 15);
}

const withTimeout = <T>(p: Promise<T>, ms: number, fallback: T) =>
  Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);

/** Nomes da lista que não aparecem nem na base organizada nem no texto dos livros. */
export async function unverifiedNames(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: SupabaseClient<any>,
  userId: string,
  names: string[],
): Promise<string[]> {
  const check = async (name: string) => {
    // 1) nome exato de um registro da base (sem diferenciar maiúsculas)
    const clean = name.replace(/[%_"]/g, "");
    const kb = await db.from("kb_entries").select("id").ilike("name", clean).limit(1);
    if (!kb.error && (kb.data ?? []).length > 0) return true;
    // 2) a frase exata no texto dos livros (trechos da Biblioteca)
    const ch = await db.rpc("search_chunks_text", {
      q: `"${clean}"`,
      p_user_id: userId,
      match_count: 1,
    });
    if (!ch.error && (ch.data ?? []).length > 0) return true;
    // 3) a frase exata no texto guardado da base
    const src = await db
      .from("kb_sources")
      .select("entry_id")
      .textSearch(
        "search",
        `'${clean
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .split(/\s+/)
          .join("' <-> '")}'`,
        { config: "portuguese" },
      )
      .limit(1);
    if (!src.error && (src.data ?? []).length > 0) return true;
    // sem nenhuma busca disponível, não dá para afirmar que não existe
    return !!(kb.error && ch.error && src.error);
  };
  const results = await Promise.all(
    names.map((n) =>
      withTimeout(
        check(n).catch(() => true),
        4000,
        true,
      ),
    ),
  );
  return names.filter((_, i) => !results[i]);
}

export function verificationNote(missing: string[]) {
  return `\n\n---\n⚠️ **Conferência automática:** não encontrei nos livros da Biblioteca ${missing.length === 1 ? "o nome" : "os nomes"} ${missing.map((n) => `*${n}*`).join(", ")}. Trate ${missing.length === 1 ? "essa parte" : "essas partes"} como **não confirmada${missing.length === 1 ? "" : "s"}** — pode ter sido inventado pela IA.`;
}
