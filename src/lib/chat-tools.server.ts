// Ferramentas da IA (chat e combate) para ler e editar as fichas e a Biblioteca do usuário.
// Usam o cliente admin, sempre filtrando pelo usuário logado.

import { tool } from "ai";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { normalizeSheet, validateSheet } from "./sheets";

type Admin = SupabaseClient<Database>;

export type ChunkHit = { document_id: string; title: string; page: number | null; content: string; similarity: number };

/** Busca por texto (sem IA) nos trechos dos livros: reserva para quando os embeddings falham. */
export async function textSearchChunks(admin: Admin, userId: string, query: string, limit = 6): Promise<ChunkHit[]> {
  const { data: docs } = await admin
    .from("documents")
    .select("id, title")
    .or(`user_id.eq.${userId},visibility.eq.public`);
  if (!docs || docs.length === 0) return [];
  const titles = new Map(docs.map((d) => [d.id, d.title]));
  const { data, error } = await admin
    .from("document_chunks")
    .select("document_id, page, content")
    .in("document_id", [...titles.keys()])
    .textSearch("content", query, { type: "websearch", config: "portuguese" })
    .limit(limit);
  if (error || !data) return [];
  return data.map((r) => ({ document_id: r.document_id, title: titles.get(r.document_id) ?? "Documento", page: r.page, content: r.content, similarity: 0 }));
}

/** Resumo curto de uma ficha para listas. */
function brief(row: { id: string; name: string; system: string | null; kind: string; data: unknown; public_token?: string | null }) {
  const d = (row.data ?? {}) as { level?: number; className?: string };
  return { id: row.id, name: row.name, system: row.system, kind: row.kind, level: d.level ?? null, className: d.className ?? null };
}

export function sheetTools(admin: Admin, userId: string) {
  return {
    list_sheets: tool({
      description:
        "Lista as fichas salvas do usuário (personagens, NPCs, criaturas) com id, nome, sistema, tipo, NEX/nível e classe. Use para achar uma ficha pelo nome antes de ler ou editar.",
      inputSchema: z.object({
        search: z.string().optional().describe("Parte do nome para filtrar (opcional)"),
      }),
      execute: async ({ search }) => {
        let q = admin.from("characters").select("id, name, system, kind, data").eq("user_id", userId).order("updated_at", { ascending: false }).limit(50);
        if (search) q = q.ilike("name", `%${search}%`);
        const { data, error } = await q;
        if (error) return { error: error.message };
        return { sheets: (data ?? []).map(brief) };
      },
    }),
    get_sheet: tool({
      description:
        "Lê a ficha completa do usuário (atributos, perícias, PV/PE/SAN/PM, habilidades, rituais/magias, ataques, inventário, descrição). Aceita o id ou o nome.",
      inputSchema: z.object({
        id: z.string().optional().describe("Id da ficha (de list_sheets)"),
        name: z.string().optional().describe("Nome da ficha, se não tiver o id"),
      }),
      execute: async ({ id, name }) => {
        let q = admin.from("characters").select("id, name, system, kind, data").eq("user_id", userId);
        if (id) q = q.eq("id", id);
        else if (name) q = q.ilike("name", `%${name}%`);
        else return { error: "Informe id ou name." };
        const { data, error } = await q.order("updated_at", { ascending: false }).limit(1).maybeSingle();
        if (error) return { error: error.message };
        if (!data) return { error: "Ficha não encontrada." };
        return { id: data.id, sheet: normalizeSheet(data.data) };
      },
    }),
    update_sheet: tool({
      description:
        "Altera uma ficha salva do usuário. 'changes' é mesclado sobre a ficha atual (formato de get_sheet.sheet): campos omitidos ficam como estão; listas (skills, abilities, rituals, attacks, inventory) são substituídas inteiras, então envie a lista completa. Use só quando o usuário pedir uma mudança.",
      inputSchema: z.object({
        id: z.string().describe("Id da ficha"),
        changes: z.record(z.string(), z.unknown()).describe("Campos a alterar, ex.: {\"pv\":{\"current\":20,\"max\":30}}"),
      }),
      execute: async ({ id, changes }) => {
        const { data: row, error } = await admin.from("characters").select("id, data").eq("id", id).eq("user_id", userId).maybeSingle();
        if (error) return { error: error.message };
        if (!row) return { error: "Ficha não encontrada ou não pertence ao usuário." };
        const current = (row.data && typeof row.data === "object" ? row.data : {}) as Record<string, unknown>;
        const { sheet, issues } = validateSheet(normalizeSheet({ ...current, ...changes }), { autoFix: false });
        const { error: upErr } = await admin
          .from("characters")
          .update({ name: sheet.name, system: sheet.system, kind: sheet.kind, data: sheet as never, updated_at: new Date().toISOString() })
          .eq("id", id)
          .eq("user_id", userId);
        if (upErr) return { error: upErr.message };
        return { saved: true, id, name: sheet.name, issues };
      },
    }),
    list_library: tool({
      description: "Lista os livros e documentos da Biblioteca do usuário (e os públicos), com título, sistema, categoria e status de leitura.",
      inputSchema: z.object({}),
      execute: async () => {
        const { data, error } = await admin
          .from("documents")
          .select("id, title, system, category, status, page_count, visibility, user_id")
          .or(`user_id.eq.${userId},visibility.eq.public`)
          .order("created_at", { ascending: false })
          .limit(100);
        if (error) return { error: error.message };
        return {
          documents: (data ?? []).map((d) => ({
            id: d.id,
            title: d.title,
            system: d.system,
            category: d.category,
            status: d.status === "ready" ? "pronto" : d.status === "processing" ? "processando" : "erro",
            pages: d.page_count,
            mine: d.user_id === userId,
          })),
        };
      },
    }),
  };
}
