import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import { OCR_MAX_PAGES, chunkPages, isScanned, type Chunk, type PdfPage } from "./chunking";
import {
  ingestChunks,
  ocrBatch,
  ocrCapabilities,
  ocrImageBatch,
  startIngest,
} from "./documents.functions";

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
  jobs.set(id, {
    ...prev,
    ...patch,
    progress: Math.max(prev.progress, patch.progress ?? prev.progress),
  });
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

/** Envia imagens para OCR em lotes que cabem no limite de envio da Vercel. */
async function sendImages(
  documentId: string,
  images: { page: number; base64: string }[],
): Promise<{ pages: PdfPage[] }> {
  const pages: PdfPage[] = [];
  let batch: typeof images = [];
  let size = 0;
  const flush = async () => {
    if (!batch.length) return;
    const res = await ocrImageBatch({ data: { documentId, images: batch } });
    pages.push(...res.pages);
    batch = [];
    size = 0;
  };
  for (const img of images) {
    if (size + img.base64.length > MAX_UPLOAD_BASE64) await flush();
    batch.push(img);
    size += img.base64.length;
  }
  await flush();
  return { pages };
}

/** Texto legível de um erro (o servidor às vezes devolve um objeto, não um Error). */
function errorText(e: unknown): string {
  const raw = rawErrorText(e);
  // Página de erro em HTML (Cloudflare na frente do Supabase/Vercel): mostra só o essencial
  if (/<!doctype|<html/i.test(raw)) {
    const code = /\b(5\d\d)\b/.exec(raw)?.[1];
    return `O servidor ficou sobrecarregado ou demorou demais${code ? ` (erro ${code})` : ""}. Tente de novo em alguns minutos.`;
  }
  return raw;
}

function rawErrorText(e: unknown): string {
  if (e instanceof Error && e.message && e.message !== "[object Object]") return e.message;
  if (e && typeof e === "object") {
    const o = e as Record<string, unknown>;
    for (const k of ["message", "error", "detail", "statusText"]) {
      const v = o[k];
      if (typeof v === "string" && v && v !== "[object Object]") return v;
      if (v && typeof v === "object") {
        const inner = rawErrorText(v);
        if (inner) return inner;
      }
    }
    if (e instanceof Error && e.cause) return rawErrorText(e.cause);
    try {
      return JSON.stringify(e);
    } catch {
      /* segue */
    }
  }
  return String(e);
}

async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let last: unknown;
  for (let a = 0; a < attempts; a++) {
    try {
      return await fn();
    } catch (err) {
      last = err;
      const msg = errorText(err);
      // Só re-tenta falhas transitórias (limite de taxa / instabilidade)
      if (!/429|5\d\d|fetch|network|timeout|<!doctype|<html|cloudflare/i.test(msg)) break;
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
const EMBED_CONCURRENCY = 6;
const PAGE_WINDOW = 8;
const OCR_GROUP = 3;
/** Limite de envio da Vercel (4,5 MB) com folga, em caracteres base64. */
const MAX_UPLOAD_BASE64 = 4_000_000;
const OCR_CONCURRENCY = 4;
const IMAGE_OCR_CONCURRENCY = 4;

/** Mantém a fila de embeddings do servidor andando enquanto a aba está aberta. */
let pumping = false;

/** Situação da fila de indexação, para a Biblioteca mostrar o que está acontecendo. */
export type QueueStatus = {
  state: "idle" | "running" | "waiting" | "error";
  message?: string | undefined;
  processed: number;
  at: number;
};
type QueueReply = {
  processed: number;
  remaining: number;
  rateLimited: boolean;
  failure: string | null;
};
let queueStatus: QueueStatus = { state: "idle", processed: 0, at: 0 };
const queueListeners = new Set<() => void>();
function setQueue(patch: Partial<QueueStatus>) {
  queueStatus = { ...queueStatus, ...patch, at: Date.now() };
  queueListeners.forEach((l) => l());
}
export function useQueueStatus() {
  return useSyncExternalStore(
    (l) => {
      queueListeners.add(l);
      return () => queueListeners.delete(l);
    },
    () => queueStatus,
    () => queueStatus,
  );
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function pumpEmbeddingQueue() {
  if (pumping) return;
  pumping = true;
  let failures = 0;
  setQueue({ state: "running", message: "Indexando trechos..." });
  try {
    for (let i = 0; i < 2000; i++) {
      const { data } = await supabase.auth.getSession();
      if (!data.session) break;
      let json: QueueReply;
      try {
        const res = await fetch("/api/public/embed-queue", {
          method: "POST",
          headers: { Authorization: `Bearer ${data.session.access_token}` },
        });
        if (!res.ok) throw new Error(`servidor respondeu ${res.status}`);
        json = (await res.json()) as QueueReply;
      } catch (err) {
        // Queda de rede ou tempo esgotado na Vercel: tenta de novo em vez de parar para sempre.
        failures++;
        setQueue({
          state: "waiting",
          message: `Falha ao falar com o servidor (${(err as Error).message}). Tentando de novo...`,
        });
        if (failures >= 8) {
          setQueue({
            state: "error",
            message: `A indexação parou: ${(err as Error).message}. Ela recomeça sozinha em instantes.`,
          });
          break;
        }
        await sleep(Math.min(30_000, 3000 * failures));
        continue;
      }
      failures = 0;
      setQueue({
        state: "running",
        processed: queueStatus.processed + (json.processed ?? 0),
        message: `Faltam ${json.remaining} trecho(s) para indexar.`,
      });
      if (json.failure) {
        setQueue({
          state: "error",
          message: `Indexação por significado indisponível: ${json.failure}`,
        });
        break;
      }
      if (json.rateLimited) {
        setQueue({
          state: "waiting",
          message:
            "A IA de indexação atingiu o limite por minuto. Continuando em alguns segundos...",
        });
        await sleep(15_000);
      } else if (json.remaining === 0) {
        // O livro ainda pode estar sendo lido: espera um pouco por trechos novos antes de parar.
        if (jobs.size === 0) break;
        await sleep(3000);
      }
    }
  } finally {
    pumping = false;
    if (queueStatus.state !== "error") setQueue({ state: "idle", message: undefined });
  }
}

/** Um PDF lido por vez (livros grandes ocupam muita memória); os demais esperam na fila. */
let extractionChain: Promise<void> = Promise.resolve();

export function ingestPdf(documentId: string, source: Blob | (() => Promise<Blob>)) {
  if (jobs.has(documentId)) return;
  setJob(documentId, {
    phase: typeof source === "function" ? "Baixando o arquivo" : "Na fila",
    progress: 0,
  });
  extractionChain = extractionChain.then(() => runIngest(documentId, source)).catch(() => {});
}

/** Página digitalizada → JPEG em base64 (sem o prefixo data:). Largura máx. ~1400 px. */
async function renderPageJpeg(
  pdf: { getPage: (n: number) => Promise<PdfPageProxyLike> },
  n: number,
): Promise<string> {
  const page = await pdf.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(2, 1400 / base.width);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext("2d")!;
  await page.render({ canvasContext: ctx, viewport, canvas }).promise;
  page.cleanup();
  const data = canvas.toDataURL("image/jpeg", 0.72).split(",")[1] ?? "";
  canvas.width = canvas.height = 0;
  return data;
}
type PdfPageProxyLike = {
  getViewport: (o: { scale: number }) => { width: number; height: number };
  render: (o: {
    canvasContext: CanvasRenderingContext2D;
    viewport: unknown;
    canvas: HTMLCanvasElement;
  }) => { promise: Promise<void> };
  cleanup: () => void;
};

async function runIngest(documentId: string, input: Blob | (() => Promise<Blob>)) {
  let source: Blob;
  try {
    source = typeof input === "function" ? await input() : input;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Não foi possível baixar o arquivo.";
    await supabase
      .from("documents")
      .update({ status: "error", error: `${message} Envie o PDF novamente.` })
      .eq("id", documentId);
    jobs.delete(documentId);
    emit();
    return;
  }
  setJob(documentId, { phase: "Lendo o PDF", progress: 1 });

  let lastDbUpdate = 0;
  const reportProgress = (progress: number, phase?: string) => {
    setJob(documentId, { progress, ...(phase ? { phase } : {}) });
    const now = Date.now();
    if (now - lastDbUpdate > 1500) {
      lastDbUpdate = now;
      void supabase
        .from("documents")
        .update({ progress: Math.round(progress) })
        .eq("id", documentId);
    }
  };

  try {
    await startIngest({ data: { documentId } });

    const pdfjs = await import("pdfjs-dist");
    const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await source.arrayBuffer()) })
      .promise;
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

    const readText = async (n: number) => {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      const text = content.items
        .map((it) => ("str" in it ? it.str + (it.hasEOL ? "\n" : " ") : ""))
        .join("");
      page.cleanup();
      return text;
    };

    // Lê várias páginas de uma vez (o worker do pdf.js atende em paralelo) e já manda os trechos;
    // a fila de embeddings começa a andar enquanto o resto do livro ainda está sendo lido.
    let buffer: PdfPage[] = [];
    let pumpStarted = false;
    for (let start = 1; start <= numPages; start += PAGE_WINDOW) {
      const nums = Array.from(
        { length: Math.min(PAGE_WINDOW, numPages - start + 1) },
        (_, i) => start + i,
      );
      const texts = await Promise.all(nums.map(readText));
      nums.forEach((n, i) => {
        const text = texts[i]!;
        if (isScanned(text)) scanned.push(n);
        else buffer.push({ page: n, text });
      });
      extracted += nums.length;
      const last = nums[nums.length - 1]!;
      if (buffer.length >= 20 || last === numPages) {
        const chunks = chunkPages(buffer, chunkIndex);
        chunkIndex += chunks.length;
        buffer = [];
        await sendChunks(chunks);
        if (!pumpStarted && doneBatches > 0) {
          pumpStarted = true;
          void pumpEmbeddingQueue();
        }
      }
      reportProgress(progressNow(), `Lendo página ${last} de ${numPages}`);
    }
    await pdf.cleanup();
    void pdf.loadingTask.destroy();

    // OCR das páginas digitalizadas
    const toOcr = scanned.slice(0, OCR_MAX_PAGES);
    let ocrFailed = 0;
    let ocrError: string | null = null;
    let ocrSkipped = false;
    if (toOcr.length > 0) {
      ocrTotal = toOcr.length;
      const caps = await ocrCapabilities().catch(() => ({ pdf: false, images: false }));
      reportProgress(progressNow(), `Transcrevendo ${toOcr.length} página(s) digitalizada(s)`);
      const groups: number[][] = [];
      for (let i = 0; i < toOcr.length; i += OCR_GROUP) groups.push(toOcr.slice(i, i + OCR_GROUP));

      // Uma página com problema não derruba o livro: conta a falha e segue.
      const handle = async (group: number[], run: () => Promise<{ pages: PdfPage[] }>) => {
        try {
          const { pages } = await withRetry(run);
          const chunks = chunkPages(pages, chunkIndex);
          chunkIndex += chunks.length;
          await sendChunks(chunks);
          void pumpEmbeddingQueue();
        } catch (e) {
          ocrFailed += group.length;
          ocrError ??= errorText(e).slice(0, 200);
        }
        ocrDone += group.length;
        reportProgress(
          progressNow(),
          `Transcrevendo páginas digitalizadas (${ocrDone}/${ocrTotal})`,
        );
      };

      if (caps.pdf) {
        let pdfImgFallback: ReturnType<typeof pdfjs.getDocument>["promise"] | null = null;
        const { PDFDocument } = await import("pdf-lib");
        const original = await PDFDocument.load(await source.arrayBuffer(), {
          ignoreEncryption: true,
        });
        await pool(groups, OCR_CONCURRENCY, async (group) => {
          const doc = await PDFDocument.create();
          const copied = await doc.copyPages(
            original,
            group.map((p) => p - 1),
          );
          copied.forEach((p) => doc.addPage(p));
          const pdfBase64 = await toBase64(await doc.save());
          await handle(group, async () => {
            try {
              // A Vercel recusa envios acima de ~4,5 MB: páginas digitalizadas pesadas vão como imagens
              if (pdfBase64.length > MAX_UPLOAD_BASE64)
                throw new Error(
                  `Páginas grandes demais para enviar como PDF (${(pdfBase64.length / 1.37 / 1e6).toFixed(1)} MB).`,
                );
              return await ocrBatch({ data: { documentId, pages: group, pdfBase64 } });
            } catch (e) {
              // Leitura do PDF falhou (Gemini): tenta as mesmas páginas como imagens na NVIDIA
              if (!caps.images) throw e;
              pdfImgFallback ??= pdfjs.getDocument({
                data: new Uint8Array(await source.arrayBuffer()),
              }).promise;
              const pdfImg = await pdfImgFallback;
              const images: { page: number; base64: string }[] = [];
              for (const n of group)
                images.push({ page: n, base64: await renderPageJpeg(pdfImg as never, n) });
              return sendImages(documentId, images);
            }
          });
        });
        const fallbackDoc = pdfImgFallback as
          ReturnType<typeof pdfjs.getDocument>["promise"] | null;
        if (fallbackDoc) {
          const pdfImg = await fallbackDoc;
          await pdfImg.cleanup();
          void pdfImg.loadingTask.destroy();
        }
      } else if (caps.images) {
        // Sem modelo que leia PDF: renderiza as páginas como imagens e usa a IA de visão da NVIDIA.
        const pdfImg = await pdfjs.getDocument({ data: new Uint8Array(await source.arrayBuffer()) })
          .promise;
        await pool(groups, IMAGE_OCR_CONCURRENCY, async (group) => {
          const images: { page: number; base64: string }[] = [];
          for (const n of group)
            images.push({ page: n, base64: await renderPageJpeg(pdfImg as never, n) });
          await handle(group, () => sendImages(documentId, images));
        });
        await pdfImg.cleanup();
        void pdfImg.loadingTask.destroy();
      } else {
        ocrSkipped = true;
      }
    }

    reportProgress(progressNow(), "Salvando trechos");
    await Promise.all(pending);

    if (chunkIndex === 0) {
      throw new Error(
        ocrSkipped
          ? "Este PDF é todo digitalizado e não há IA de leitura de imagens configurada (NVIDIA_API_KEY ou GEMINI_API_KEY)."
          : "Não foi possível extrair texto deste PDF, nem com OCR. Verifique se o arquivo não está protegido ou corrompido.",
      );
    }

    const notes = [
      scanned.length > OCR_MAX_PAGES &&
        `Apenas as primeiras ${OCR_MAX_PAGES} de ${scanned.length} páginas digitalizadas foram transcritas.`,
      ocrSkipped &&
        `${scanned.length} página(s) digitalizada(s) não foram lidas: configure NVIDIA_API_KEY ou GEMINI_API_KEY e clique em Reprocessar.`,
      ocrFailed > 0 &&
        `${ocrFailed} página(s) digitalizada(s) não puderam ser lidas${ocrError ? ` (${ocrError})` : ""}.`,
    ].filter(Boolean);
    const note = notes.length ? notes.join(" ") : null;
    await supabase
      .from("documents")
      .update({ extracted: true, progress: 40, page_count: numPages, error: note })
      .eq("id", documentId);
    void pumpEmbeddingQueue();
  } catch (err) {
    const message = errorText(err) || "Erro desconhecido ao processar o PDF.";
    await supabase
      .from("documents")
      .update({ status: "error", error: message })
      .eq("id", documentId);
  } finally {
    jobs.delete(documentId);
    emit();
  }
}
