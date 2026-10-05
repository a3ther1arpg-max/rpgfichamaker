import { embedTexts } from "./gateway.server";

export type PdfPage = { page: number; text: string };

/** Extrai texto de um PDF (por página) usando unpdf — compatível com Worker. */
export async function extractPdfPages(data: ArrayBuffer): Promise<PdfPage[]> {
  const { extractText } = await import("unpdf");
  const result = await extractText(new Uint8Array(data), { mergePages: false });
  const pages = Array.isArray(result.text) ? result.text : [result.text];
  return pages.map((text, i) => ({ page: i + 1, text: String(text ?? "") }));
}

export type Chunk = { page: number; chunkIndex: number; content: string };

/** Chunking por página com sobreposição, respeitando parágrafos. */
export function chunkPages(pages: PdfPage[], targetSize = 1200, overlap = 200): Chunk[] {
  const chunks: Chunk[] = [];
  let chunkIndex = 0;
  for (const { page, text } of pages) {
    const clean = text.replace(/\s+/g, " ").trim();
    if (!clean) continue;
    let start = 0;
    while (start < clean.length) {
      let end = Math.min(start + targetSize, clean.length);
      if (end < clean.length) {
        const lastPeriod = clean.lastIndexOf(". ", end);
        if (lastPeriod > start + targetSize / 2) end = lastPeriod + 1;
      }
      chunks.push({ page, chunkIndex: chunkIndex++, content: clean.slice(start, end).trim() });
      if (end >= clean.length) break;
      start = Math.max(end - overlap, start + 1);
    }
  }
  return chunks;
}

/** Embeda chunks em lotes e retorna na mesma ordem. */
export async function embedChunks(chunks: Chunk[], batchSize = 20): Promise<number[][]> {
  const all: number[][] = [];
  for (let i = 0; i < chunks.length; i += batchSize) {
    const batch = chunks.slice(i, i + batchSize).map((c) => c.content);
    all.push(...(await embedTexts(batch)));
  }
  return all;
}

/** Páginas com menos texto que isso são tratadas como digitalizadas (imagem). */
export const SCANNED_PAGE_THRESHOLD = 40;
/** Limite de páginas por processamento de OCR (evita estourar o tempo da requisição). */
export const OCR_MAX_PAGES = 120;

/**
 * OCR de páginas digitalizadas: separa as páginas em PDFs pequenos (pdf-lib) e pede ao
 * Gemini (multimodal) a transcrição fiel, página a página.
 */
export async function ocrPages(data: ArrayBuffer, pageNumbers: number[], groupSize = 4): Promise<PdfPage[]> {
  const { PDFDocument } = await import("pdf-lib");
  const { streamText } = await import("ai");
  const { createGatewayProvider, CHAT_MODEL } = await import("./gateway.server");
  const source = await PDFDocument.load(new Uint8Array(data), { ignoreEncryption: true });
  const gateway = createGatewayProvider();
  const out: PdfPage[] = [];

  for (let i = 0; i < pageNumbers.length; i += groupSize) {
    const group = pageNumbers.slice(i, i + groupSize);
    const doc = await PDFDocument.create();
    const copied = await doc.copyPages(source, group.map((p) => p - 1));
    copied.forEach((p) => doc.addPage(p));
    const bytes = await doc.save();

    const result = streamText({
      model: gateway(CHAT_MODEL),
      maxRetries: 1,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `Este PDF contém ${group.length} página(s) digitalizada(s) de um livro de RPG (páginas originais: ${group.join(", ")}). Transcreva TODO o texto de cada página fielmente, em português, preservando tabelas como texto. Antes de cada página escreva exatamente "=== PÁGINA N ===" usando o número original. Não comente nem resuma.`,
            },
            { type: "file", data: bytes, mediaType: "application/pdf" },
          ],
        },
      ],
    });
    const text = await result.text;
    const parts = text.split(/===\s*P[ÁA]GINA\s*(\d+)\s*===/i);
    if (parts.length > 1) {
      for (let j = 1; j < parts.length; j += 2) {
        out.push({ page: parseInt(parts[j] ?? "0", 10) || group[0]!, text: parts[j + 1] ?? "" });
      }
    } else if (text.trim()) {
      out.push({ page: group[0]!, text });
    }
  }
  return out;
}
