import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import { OCR_MAX_PAGES, chunkPages, isScanned, type Chunk, type PdfPage } from "./chunking";
import { ingestChunks, ocrBatch, startIngest } from "./documents.functions";

/**
 * Processamento de PDFs no navegador: extrai o texto com pdf.js (em um worker),
 * envia trechos em lotes paralelos para embeddings e páginas digitalizadas para OCR.
 * O estado fica num store de módulo para sobreviver à navegação entre páginas.
 */

export type IngestJob = { documentId: string; phase: string; progress: number };

const jobs = new Map<string, IngestJob>();
const listeners = new Set<() => void>();
let snapshot: Record<string, IngestJob> = {};

function emit() {
  snapshot = Object.fromEntries(jobs);
  listeners.forEach((l) => l());
}
function setJob(id: string, patch: Partial<IngestJob>) {
  const prev = jobs.get(id) ?? { documentId: id, phase: "", progress: 0 };
  jobs.set(id, { ...prev, ...patch, progress: Math.max(prev.progress, patch.progress ?? prev.progress) });
  emit();
}

export function useIngestJobs() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
    () => snapshot,
  );
}

export function isIngesting(id: string) {
  return jobs.has(id);
}

/** Executa tarefas com concorrência limitada. */
async function pool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const item = items[i++]!;
      await fn(item);
    }
  });
  await Promise.all(workers);
}

async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let last: unknown;
  for (let a = 0; a < attempts; a++) {
    try {
      return await fn();
    } catch (err) {
      last = err;
      const msg = err instanceof Error ? err.message : "";
      // Só re-tenta falhas transitórias (limite de taxa / instabilidade)
      if (!/429|5\d\d|fetch|network|timeout/i.test(msg)) break;
      await new Promise((r) => setTimeout(r, 1500 * 2 ** a + Math.random() * 500));
    }
  }
  throw last;
}

function toBase64(bytes: Uint8Array): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  });
}

const CHUNK_BATCH = 150;
const EMBED_CONCURRENCY = 4;
const OCR_GROUP = 3;
const OCR_CONCURRENCY = 3;

/** Mantém a fila de embeddings do servidor andando enquanto a aba está aberta. */
let pumping = false;
export async function pumpEmbeddingQueue() {
  if (pumping) return;
  pumping = true;
  try {
    for (let i = 0; i < 500; i++) {
      const { data } = await supabase.auth.getSession();
      if (!data.session) break;
      const res = await fetch("/api/public/embed-queue", {
        method: "POST",
        headers: { Authorization: `Bearer ${data.session.access_token}` },
      });
      if (!res.ok) break;
      const json = (await res.json()) as { remaining: number; rateLimited: boolean; failure: string | null };
      if (json.remaining === 0) break;
      if (json.failure) break;
      if (json.rateLimited) await new Promise((r) => setTimeout(r, 20_000));
    }
  } finally {
    pumping = false;
  }
}

/** Um PDF lido por vez (livros grandes ocupam muita memória); os demais esperam na fila. */
let extractionChain: Promise<void> = Promise.resolve();

export function ingestPdf(documentId: string, source: Blob) {
  if (jobs.has(documentId)) return;
  setJob(documentId, { phase: "Na fila", progress: 0 });
  extractionChain = extractionChain.then(() => runIngest(documentId, source)).catch(() => {});
}

async function runIngest(documentId: string, source: Blob) {
  setJob(documentId, { phase: "Lendo o PDF", progress: 1 });

  let lastDbUpdate = 0;
  const reportProgress = (progress: number, phase?: string) => {
    setJob(documentId, { progress, ...(phase ? { phase } : {}) });
    const now = Date.now();
    if (now - lastDbUpdate > 1500) {
      lastDbUpdate = now;
      void supabase.from("documents").update({ progress: Math.round(progress) }).eq("id", documentId);
    }
  };

  try {
    await startIngest({ data: { documentId } });

    const pdfjs = await import("pdfjs-dist");
    const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await source.arrayBuffer()) }).promise;
    const numPages = pdf.numPages;

    let chunkIndex = 0;
    let totalBatches = 0;
    let doneBatches = 0;
    let extracted = 0;
    let ocrTotal = 0;
    let ocrDone = 0;
    const scanned: number[] = [];
    const pending: Promise<void>[] = [];
    let inFlight = 0;
    const waiters: (() => void)[] = [];

    const progressNow = () => {
      const units = numPages + ocrTotal * 3 + Math.max(totalBatches, 1);
      const done = extracted + ocrDone * 3 + doneBatches;
      return Math.min(40, 1 + (done / units) * 39);
    };

    // Envia trechos com concorrência limitada enquanto a extração continua
    const sendChunks = async (chunks: Chunk[]) => {
      for (let i = 0; i < chunks.length; i += CHUNK_BATCH) {
        const batch = chunks.slice(i, i + CHUNK_BATCH);
        totalBatches++;
        while (inFlight >= EMBED_CONCURRENCY) await new Promise<void>((r) => waiters.push(r));
        inFlight++;
        const p = withRetry(() => ingestChunks({ data: { documentId, chunks: batch } }))
          .then(() => {
            doneBatches++;
            reportProgress(progressNow());
          })
          .finally(() => {
            inFlight--;
            waiters.shift()?.();
          });
        pending.push(p);
      }
    };

    let buffer: PdfPage[] = [];
    for (let n = 1; n <= numPages; n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      const text = content.items
        .map((it) => ("str" in it ? it.str + (it.hasEOL ? "\n" : " ") : ""))
        .join("");
      page.cleanup();
      extracted++;
      if (isScanned(text)) scanned.push(n);
      else buffer.push({ page: n, text });

      if (buffer.length >= 20 || n === numPages) {
        const chunks = chunkPages(buffer, chunkIndex);
        chunkIndex += chunks.length;
        buffer = [];
        await sendChunks(chunks);
      }
      if (n % 5 === 0) reportProgress(progressNow(), `Lendo página ${n} de ${numPages}`);
    }
    await pdf.cleanup();
    void pdf.loadingTask.destroy();

    // OCR das páginas digitalizadas
    const toOcr = scanned.slice(0, OCR_MAX_PAGES);
    if (toOcr.length > 0) {
      ocrTotal = toOcr.length;
      reportProgress(progressNow(), `Transcrevendo ${toOcr.length} página(s) digitalizada(s)`);
      const { PDFDocument } = await import("pdf-lib");
      const original = await PDFDocument.load(await source.arrayBuffer(), { ignoreEncryption: true });
      const groups: number[][] = [];
      for (let i = 0; i < toOcr.length; i += OCR_GROUP) groups.push(toOcr.slice(i, i + OCR_GROUP));

      await pool(groups, OCR_CONCURRENCY, async (group) => {
        const doc = await PDFDocument.create();
        const copied = await doc.copyPages(original, group.map((p) => p - 1));
        copied.forEach((p) => doc.addPage(p));
        const pdfBase64 = await toBase64(await doc.save());
        const { pages } = await withRetry(() => ocrBatch({ data: { documentId, pages: group, pdfBase64 } }));
        ocrDone += group.length;
        const chunks = chunkPages(pages, chunkIndex);
        chunkIndex += chunks.length;
        await sendChunks(chunks);
        reportProgress(progressNow(), `Transcrevendo páginas digitalizadas (${ocrDone}/${ocrTotal})`);
      });
    }

    reportProgress(progressNow(), "Salvando trechos");
    await Promise.all(pending);

    if (chunkIndex === 0) {
      throw new Error("Não foi possível extrair texto deste PDF, nem com OCR. Verifique se o arquivo não está protegido ou corrompido.");
    }

    const note =
      scanned.length > OCR_MAX_PAGES
        ? `Apenas as primeiras ${OCR_MAX_PAGES} de ${scanned.length} páginas digitalizadas foram transcritas.`
        : null;
    await supabase
      .from("documents")
      .update({ extracted: true, progress: 40, page_count: numPages, error: note })
      .eq("id", documentId);
    void pumpEmbeddingQueue();
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro desconhecido ao processar o PDF.";
    await supabase.from("documents").update({ status: "error", error: message }).eq("id", documentId);
  } finally {
    jobs.delete(documentId);
    emit();
  }
}
