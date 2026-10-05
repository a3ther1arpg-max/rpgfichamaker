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
