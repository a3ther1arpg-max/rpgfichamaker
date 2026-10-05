import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";

/**
 * O PDF é lido no navegador (livros de 100MB+ não cabem na memória do servidor).
 * O servidor só recebe texto em lotes para gerar embeddings, e páginas digitalizadas
 * em PDFs pequenos para OCR.
 */

async function assertOwner(supabase: SupabaseClient<Database>, documentId: string, userId: string) {
  const { data } = await supabase.from("documents").select("id").eq("id", documentId).eq("user_id", userId).maybeSingle();
  if (!data) throw new Error("Documento não encontrado.");
}

/** Prepara um (re)processamento: limpa trechos antigos e marca como processando. */
export const startIngest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ documentId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await assertOwner(supabase, data.documentId, userId);
    const { error: delError } = await supabase.from("document_chunks").delete().eq("document_id", data.documentId);
    if (delError) throw new Error(delError.message);
    const { error } = await supabase
      .from("documents")
      .update({ status: "processing", progress: 0, error: null })
      .eq("id", data.documentId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Gera embeddings de um lote de trechos e salva. */
export const ingestChunks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        documentId: z.string().uuid(),
        chunks: z
          .array(z.object({ page: z.number().int(), chunkIndex: z.number().int(), content: z.string().min(1).max(5000) }))
          .min(1)
          .max(100),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    await assertOwner(supabase, data.documentId, userId);
    const { embedChunks } = await import("./rag.server");
    const embeddings = await embedChunks(data.chunks);
    const rows = data.chunks.map((c, i) => ({
      document_id: data.documentId,
      user_id: userId,
      page: c.page,
      chunk_index: c.chunkIndex,
      content: c.content,
      embedding: JSON.stringify(embeddings[i]),
    }));
    const { error } = await supabase.from("document_chunks").insert(rows);
    if (error) throw new Error(error.message);
    return { inserted: rows.length };
  });

/** OCR de um PDF pequeno com poucas páginas digitalizadas (base64). */
export const ocrBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        documentId: z.string().uuid(),
        pages: z.array(z.number().int().positive()).min(1).max(6),
        pdfBase64: z.string().min(10).max(40_000_000),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    await assertOwner(context.supabase, data.documentId, context.userId);
    const { ocrSmallPdf } = await import("./rag.server");
    const bytes = Uint8Array.from(Buffer.from(data.pdfBase64, "base64"));
    return { pages: await ocrSmallPdf(bytes, data.pages) };
  });
