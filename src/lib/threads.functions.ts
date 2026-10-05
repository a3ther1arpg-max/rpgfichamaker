import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const createThread = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ title: z.string().optional() }).parse(data))
  .handler(async ({ context, data }) => {
    const { data: thread, error } = await context.supabase
      .from("threads")
      .insert({ user_id: context.userId, title: data.title ?? "Nova conversa" })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return thread;
  });

export const deleteThread = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ threadId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase
      .from("threads")
      .delete()
      .eq("id", data.threadId)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const processDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ documentId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;

    const { data: doc, error: docError } = await supabase
      .from("documents")
      .select("id, storage_path, status")
      .eq("id", data.documentId)
      .eq("user_id", userId)
      .single();
    if (docError || !doc) throw new Error("Documento não encontrado.");

    try {
      const { data: file, error: downloadError } = await supabase.storage
        .from("documents")
        .download(doc.storage_path);
      if (downloadError || !file) throw new Error(downloadError?.message ?? "Falha ao baixar o arquivo.");

      const { extractPdfPages, chunkPages, embedChunks, ocrPages, SCANNED_PAGE_THRESHOLD, OCR_MAX_PAGES } = await import("./rag.server");
      const buffer = await file.arrayBuffer();
      let pages = await extractPdfPages(buffer);

      // OCR para páginas digitalizadas (sem texto selecionável)
      const scanned = pages.filter((p) => p.text.replace(/\s+/g, "").length < SCANNED_PAGE_THRESHOLD).map((p) => p.page);
      if (scanned.length > 0) {
        if (scanned.length > OCR_MAX_PAGES) {
          throw new Error(
            `Este PDF tem ${scanned.length} páginas digitalizadas; o OCR suporta até ${OCR_MAX_PAGES} por arquivo. Divida o PDF em partes menores e envie novamente.`,
          );
        }
        const ocr = await ocrPages(buffer, scanned);
        const byPage = new Map(ocr.map((p) => [p.page, p.text]));
        pages = pages.map((p) => (byPage.has(p.page) ? { page: p.page, text: byPage.get(p.page) ?? "" } : p));
      }

      const chunks = chunkPages(pages);
      if (chunks.length === 0) {
        throw new Error("Não foi possível extrair texto deste PDF, nem com OCR. Verifique se o arquivo não está protegido ou corrompido.");
      }

      const embeddings = await embedChunks(chunks);
      const rows = chunks.map((chunk, i) => ({
        document_id: doc.id,
        user_id: userId,
        page: chunk.page,
        chunk_index: chunk.chunkIndex,
        content: chunk.content,
        embedding: JSON.stringify(embeddings[i]),
      }));

      // Insere em lotes para não estourar o payload
      for (let i = 0; i < rows.length; i += 50) {
        const { error } = await supabase.from("document_chunks").insert(rows.slice(i, i + 50));
        if (error) throw new Error(error.message);
      }

      const { error: updateError } = await supabase
        .from("documents")
        .update({ status: "ready", page_count: pages.length })
        .eq("id", doc.id);
      if (updateError) throw new Error(updateError.message);

      return { ok: true, pages: pages.length, chunks: chunks.length };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Erro desconhecido";
      await supabase.from("documents").update({ status: "error", error: message }).eq("id", doc.id);
      throw new Error(message);
    }
  });
