// Área de administrador da base de conhecimento. Toda chamada usa o token do próprio usuário:
// quem não está em app_admins é barrado pelo banco (RLS), não só pela tela.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  KB_CATEGORY_KEYS,
  kbDedupeKey,
  kbEntrySchema,
  kbIncomplete,
  validateKbFile,
  type KbEntryInput,
} from "@/lib/kb/format";

// As tabelas kb_* ainda não estão nos tipos gerados do Supabase.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
/** Valor que vai e volta pela rede (o servidor só devolve JSON). */
type Json = string | number | boolean | null | Json[] | { [k: string]: Json };
export type KbBookRow = {
  id: string;
  slug: string;
  title: string;
  system: string;
  edition: string | null;
  kind: string;
  status: string;
  notes: string | null;
  updated_at: string;
};
export type KbRow = { [k: string]: Json } & {
  id: string;
  book_id: string;
  name: string;
  category: string;
  incomplete: string[];
};

async function assertAdmin(db: Db) {
  const { data, error } = await db.rpc("is_admin");
  if (error)
    throw new Error("Base de conhecimento não instalada (rode supabase/conhecimento.sql).");
  if (data !== true) throw new Error("Acesso restrito ao administrador.");
}

export const amIAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await (context.supabase as Db).rpc("is_admin");
    return { admin: !error && data === true };
  });

export const kbOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = context.supabase as Db;
    await assertAdmin(db);
    const { data: books, error } = await db
      .from("kb_books")
      .select("id, slug, title, system, edition, kind, status, notes, updated_at")
      .order("title");
    if (error) throw new Error(error.message);
    const { data: rows } = await db.from("kb_entries").select("book_id, category");
    const counts: Record<string, Record<string, number>> = {};
    for (const r of (rows ?? []) as { book_id: string; category: string }[]) {
      const c = (counts[r.book_id] ??= {});
      c[r.category] = (c[r.category] ?? 0) + 1;
    }
    return { books: (books ?? []) as KbBookRow[], counts };
  });

export const kbListEntries = createServerFn({ method: "GET" })
  .inputValidator((d) =>
    z
      .object({
        q: z.string().max(200).default(""),
        category: z.string().max(40).nullish(),
        book: z.string().max(80).nullish(),
        filter: z.enum(["all", "incomplete", "duplicates"]).default("all"),
        page: z.number().int().min(0).max(1000).default(0),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    const db = context.supabase as Db;
    await assertAdmin(db);
    const size = 50;
    // filtros "incompletos" e "repetidos" olham a base toda; a página é cortada depois
    const whole = data.filter !== "all";
    let query = db
      .from("kb_entries")
      .select("*, kb_books!inner(slug, title), kb_sources(entry_id)", { count: "exact" })
      .order("name");
    if (!whole) query = query.range(data.page * size, data.page * size + size - 1);
    else query = query.limit(5000);
    if (data.category) query = query.eq("category", data.category);
    if (data.book) query = query.eq("kb_books.slug", data.book);
    if (data.q.trim()) query = query.ilike("name", `%${data.q.trim().replace(/[%_]/g, "")}%`);
    const { data: rows, count, error } = await query;
    if (error) throw new Error(error.message);
    // o texto exato do livro guardado cobre efeito e resumo
    const withText = (e: Record<string, unknown>) => {
      const s = e["kb_sources"];
      const has = Array.isArray(s) ? s.length > 0 : !!s;
      return { ...(e as KbEntryInput), source_text: has ? "(texto do livro)" : null };
    };
    let list = ((rows ?? []) as Record<string, unknown>[]).map((e) => ({
      ...e,
      incomplete: kbIncomplete(withText(e)),
      has_text: withText(e).source_text !== null,
    })) as unknown as (KbEntryInput & Record<string, unknown> & { incomplete: string[] })[];
    if (data.filter === "incomplete") list = list.filter((e) => e.incomplete.length > 0);
    if (data.filter === "duplicates") {
      // mesmo nome e categoria em livros diferentes (ex.: item revisado num suplemento)
      const { data: all } = await db.from("kb_entries").select("name, category");
      const n = new Map<string, number>();
      for (const r of (all ?? []) as { name: string; category: string }[]) {
        const k = `${r.category}|${r.name.toLowerCase()}`;
        n.set(k, (n.get(k) ?? 0) + 1);
      }
      list = list.filter((e) => (n.get(`${e.category}|${e.name.toLowerCase()}`) ?? 0) > 1);
    }
    const total = whole ? list.length : (count ?? list.length);
    if (whole) list = list.slice(data.page * size, data.page * size + size);
    return { rows: list as unknown as KbRow[], total, size };
  });

export const kbSaveEntry = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({ id: z.string().uuid().nullish(), book_id: z.string().uuid(), entry: kbEntrySchema })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    const db = context.supabase as Db;
    await assertAdmin(db);
    const { data: book, error: be } = await db
      .from("kb_books")
      .select("slug")
      .eq("id", data.book_id)
      .single();
    if (be) throw new Error(be.message);
    const { source_text, ...entry } = data.entry;
    const row = {
      ...entry,
      data: entry.data ?? {},
      missing: entry.missing ?? [],
      book_id: data.book_id,
      dedupe_key: kbDedupeKey(book.slug, data.entry.category, data.entry.name),
      updated_by: context.userId,
    };
    const res = data.id
      ? await db.from("kb_entries").update(row).eq("id", data.id).select("id").single()
      : await db.from("kb_entries").insert(row).select("id").single();
    if (res.error)
      throw new Error(
        /duplicate|unique/i.test(res.error.message)
          ? "Já existe um registro com esse nome e categoria neste livro."
          : res.error.message,
      );
    if (source_text !== undefined) {
      const { error: se } = source_text
        ? await db
            .from("kb_sources")
            .upsert({ entry_id: res.data.id, text: source_text }, { onConflict: "entry_id" })
        : await db.from("kb_sources").delete().eq("entry_id", res.data.id);
      if (se) throw new Error(se.message);
    }
    return { id: res.data.id as string };
  });

/** Texto exato do livro de um registro (só administradores; o banco recusa os demais). */
export const kbGetSource = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    const db = context.supabase as Db;
    await assertAdmin(db);
    const { data: row } = await db
      .from("kb_sources")
      .select("text")
      .eq("entry_id", data.id)
      .maybeSingle();
    return { text: (row?.text as string | undefined) ?? null };
  });

export const kbDeleteEntry = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    const db = context.supabase as Db;
    await assertAdmin(db);
    const { error } = await db.from("kb_entries").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const kbSetBookStatus = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        id: z.string().uuid(),
        status: z.enum(["pendente", "extraindo", "importado", "revisado"]),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    const db = context.supabase as Db;
    await assertAdmin(db);
    const { error } = await db
      .from("kb_books")
      .update({ status: data.status, updated_at: new Date().toISOString() })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/**
 * Importa um arquivo fichamaker-kb/1: cria/atualiza o livro, troca o índice de capítulos e
 * grava os registros pela chave (livro+categoria+nome) — importar de novo atualiza, não duplica.
 */
export const kbImport = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ file: z.unknown() }).parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    const db = context.supabase as Db;
    await assertAdmin(db);
    const v = validateKbFile(data.file);
    if (!v.ok) return { ok: false as const, errors: v.errors };
    const { book, sections, entries } = v.file;

    const { data: b, error: be } = await db
      .from("kb_books")
      .upsert(
        {
          slug: book.slug,
          title: book.title,
          system: book.system,
          edition: book.edition ?? null,
          kind: book.kind,
          notes: book.notes ?? null,
          status: "importado",
          updated_at: new Date().toISOString(),
        },
        { onConflict: "slug" },
      )
      .select("id")
      .single();
    if (be) throw new Error(be.message);
    const bookId = b.id as string;

    if (sections.length) {
      await db.from("kb_sections").delete().eq("book_id", bookId);
      const { error } = await db
        .from("kb_sections")
        .insert(sections.map((s, i) => ({ ...s, book_id: bookId, sort: i })));
      if (error) throw new Error(error.message);
    }

    const byKey = new Map<string, Record<string, unknown>>();
    const texts = new Map<string, string>();
    for (const { source_text, ...e } of entries) {
      const key = kbDedupeKey(book.slug, e.category, e.name);
      if (source_text) texts.set(key, source_text);
      byKey.set(key, {
        ...e,
        data: e.data ?? {},
        missing: e.missing ?? [],
        book_id: bookId,
        dedupe_key: key,
        updated_by: context.userId,
      });
    }
    const rows = [...byKey.values()];
    for (let i = 0; i < rows.length; i += 200) {
      const { data: saved, error } = await db
        .from("kb_entries")
        .upsert(rows.slice(i, i + 200), { onConflict: "dedupe_key" })
        .select("id, dedupe_key");
      if (error) throw new Error(error.message);
      const src = ((saved ?? []) as { id: string; dedupe_key: string }[])
        .filter((r) => texts.has(r.dedupe_key))
        .map((r) => ({ entry_id: r.id, text: texts.get(r.dedupe_key)! }));
      if (src.length) {
        const { error: se } = await db.from("kb_sources").upsert(src, { onConflict: "entry_id" });
        if (se) throw new Error(se.message);
      }
    }
    // o arquivo é o livro inteiro: registros antigos que não vieram nele saem (ficam no histórico)
    const keep = new Set(byKey.keys());
    const { data: old } = await db
      .from("kb_entries")
      .select("id, dedupe_key")
      .eq("book_id", bookId);
    const stale = ((old ?? []) as { id: string; dedupe_key: string }[])
      .filter((r) => !keep.has(r.dedupe_key))
      .map((r) => r.id);
    for (let i = 0; i < stale.length; i += 100) {
      const { error } = await db
        .from("kb_entries")
        .delete()
        .in("id", stale.slice(i, i + 100));
      if (error) throw new Error(error.message);
    }
    return {
      ok: true as const,
      book: book.title,
      entries: rows.length,
      removed: stale.length,
      warnings: v.warnings,
    };
  });

export { KB_CATEGORY_KEYS };
