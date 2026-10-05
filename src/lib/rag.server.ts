import { embedTexts } from "./gateway.server";
import type { Chunk, PdfPage } from "./chunking";

export type { Chunk, PdfPage } from "./chunking";

/** Embeda chunks em lotes e retorna na mesma ordem. */
export async function embedChunks(chunks: Chunk[], batchSize = 50): Promise<number[][]> {
  const all: number[][] = [];
  for (let i = 0; i < chunks.length; i += batchSize) {
    const batch = chunks.slice(i, i + batchSize).map((c) => c.content);
    all.push(...(await embedTexts(batch)));
  }
  return all;
}

/**
 * OCR de um PDF pequeno (poucas páginas digitalizadas, já separadas no navegador).
 * `pageNumbers` são os números das páginas no livro original, na mesma ordem.
 */
export async function ocrSmallPdf(bytes: Uint8Array, pageNumbers: number[]): Promise<PdfPage[]> {
  const { streamText } = await import("ai");
  const { createGatewayProvider, CHAT_MODEL } = await import("./gateway.server");
  const gateway = createGatewayProvider();

  const result = streamText({
    model: gateway(CHAT_MODEL),
    maxRetries: 1,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: `Este PDF contém ${pageNumbers.length} página(s) digitalizada(s) de um livro de RPG (páginas originais: ${pageNumbers.join(", ")}). Transcreva TODO o texto de cada página fielmente, em português, preservando tabelas como texto. Antes de cada página escreva exatamente "=== PÁGINA N ===" usando o número original. Não comente nem resuma.`,
          },
          { type: "file", data: bytes, mediaType: "application/pdf" },
        ],
      },
    ],
  });
  const text = await result.text;
  const out: PdfPage[] = [];
  const parts = text.split(/===\s*P[ÁA]GINA\s*(\d+)\s*===/i);
  if (parts.length > 1) {
    for (let j = 1; j < parts.length; j += 2) {
      out.push({ page: parseInt(parts[j] ?? "0", 10) || pageNumbers[0]!, text: parts[j + 1] ?? "" });
    }
  } else if (text.trim()) {
    out.push({ page: pageNumbers[0]!, text });
  }
  return out;
}
