// Compartilhado entre navegador e servidor (sem dependências de Node).

export type PdfPage = { page: number; text: string };
export type Chunk = { page: number; chunkIndex: number; content: string };

/** Páginas com menos texto que isso são tratadas como digitalizadas (imagem). */
export const SCANNED_PAGE_THRESHOLD = 40;
/** Limite de páginas digitalizadas transcritas por OCR em um único documento. */
export const OCR_MAX_PAGES = 400;

export function isScanned(text: string) {
  return text.replace(/\s+/g, "").length < SCANNED_PAGE_THRESHOLD;
}

/** Chunking por página com sobreposição, respeitando frases. */
export function chunkPages(pages: PdfPage[], startIndex = 0, targetSize = 1200, overlap = 200): Chunk[] {
  const chunks: Chunk[] = [];
  let chunkIndex = startIndex;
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
