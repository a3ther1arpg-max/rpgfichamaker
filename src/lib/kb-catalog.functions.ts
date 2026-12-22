// Livros da base para ligar nas fichas e o conteúdo deles (poderes, rituais, itens, origens,
// trilhas) com o texto do livro. Qualquer usuário logado lê, como a Biblioteca pública.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { BASE_BOOK, type KbBookInfo, type KbCatalogEntry } from "@/lib/kb/catalog";

const SHEET_CATEGORIES = [
  "poder",
  "habilidade",
  "trilha",
  "origem",
  "ritual",
  "item",
  "arma",
  "protecao",
  "acessorio",
  "municao",
  "item_paranormal",
  "maldicao",
];

export const listKbBooks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (context.supabase as any)
      .from("kb_books")
      .select("slug, title, kind, system")
      .neq("slug", BASE_BOOK)
      .order("title");
    if (error) return { books: [] as KbBookInfo[] };
    return { books: (data ?? []) as KbBookInfo[] };
  });

export const kbCatalog = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ books: z.array(z.string().max(80)).max(30) }).parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ data }) => {
    const books = data.books.filter((b) => b !== BASE_BOOK);
    if (!books.length) return { entries: [] as KbCatalogEntry[] };
    // o texto do livro fica em tabela protegida: lê no servidor, já com o usuário autenticado
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabaseAdmin as any;
    const { data: rows, error } = await db
      .from("kb_entries")
      .select(
        "id, category, subcategory, name, page, requirements, cost, execution, range, target, duration, resistance, element, circle, damage, critical, item_category, spaces, data, kb_books!inner(slug, title), kb_sources(text)",
      )
      .in("kb_books.slug", books)
      .in("category", SHEET_CATEGORIES)
      .order("name")
      .limit(3000);
    if (error) throw new Error(error.message);
    const entries: KbCatalogEntry[] = ((rows ?? []) as Record<string, unknown>[]).map((r) => {
      const b = r["kb_books"] as { slug: string; title: string };
      const src = r["kb_sources"] as { text: string } | { text: string }[] | null;
      const text = (Array.isArray(src) ? src[0]?.text : src?.text) ?? "";
      return {
        id: r["id"] as string,
        book: b.slug,
        bookTitle: b.title,
        category: r["category"] as string,
        subcategory: (r["subcategory"] as string | null) ?? null,
        name: r["name"] as string,
        page: (r["page"] as number | null) ?? null,
        requirements: (r["requirements"] as string | null) ?? null,
        cost: (r["cost"] as string | null) ?? null,
        execution: (r["execution"] as string | null) ?? null,
        range: (r["range"] as string | null) ?? null,
        target: (r["target"] as string | null) ?? null,
        duration: (r["duration"] as string | null) ?? null,
        resistance: (r["resistance"] as string | null) ?? null,
        element: (r["element"] as string | null) ?? null,
        circle: (r["circle"] as number | null) ?? null,
        damage: (r["damage"] as string | null) ?? null,
        critical: (r["critical"] as string | null) ?? null,
        itemCategory: (r["item_category"] as number | null) ?? null,
        spaces: r["spaces"] == null ? null : Number(r["spaces"]),
        data: (r["data"] as KbCatalogEntry["data"]) ?? {},
        text: text.slice(0, 6000),
      };
    });
    return { entries };
  });
