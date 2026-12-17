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
  const { createPdfModel } = await import("./gateway.server");

  const result = streamText({
    model: createPdfModel(),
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
  let text: string;
  try {
    text = await result.text;
  } catch (e) {
    const { describeAiError } = await import("./gateway.server");
    throw new Error(`Leitura do PDF: ${describeAiError(e)}`);
  }
  const out: PdfPage[] = [];
  const parts = text.split(/===\s*P[ÁA]GINA\s*(\d+)\s*===/i);
  if (parts.length > 1) {
    for (let j = 1; j < parts.length; j += 2) {
      out.push({
        page: parseInt(parts[j] ?? "0", 10) || pageNumbers[0]!,
        text: parts[j + 1] ?? "",
      });
    }
  } else if (text.trim()) {
    out.push({ page: pageNumbers[0]!, text });
  }
  return out;
}

/**
 * OCR por imagem (modelo de visão da NVIDIA): cada página digitalizada chega como JPEG em base64.
 * Usado quando não há Gemini/Lovable para ler o PDF direto.
 */
export async function ocrImages(images: { page: number; base64: string }[]): Promise<PdfPage[]> {
  const { streamText } = await import("ai");
  const { createVisionModels } = await import("./gateway.server");
  const models = createVisionModels();
  if (!models.length)
    throw new Error("OCR de páginas digitalizadas precisa da NVIDIA_API_KEY (ou GEMINI_API_KEY).");
  const prompt =
    "Esta imagem é uma página digitalizada de um livro de RPG. Transcreva TODO o texto fielmente, em português, na ordem de leitura (colunas da esquerda para a direita), preservando tabelas como texto. Responda só com a transcrição, sem comentários.";
  // Todas as páginas do lote ao mesmo tempo; se um modelo falhar, tenta o próximo (ex.: Kimi).
  const results = await Promise.all(
    images.map(async (img): Promise<PdfPage | null> => {
      let lastError: unknown;
      for (const { id, model } of models) {
        try {
          const result = streamText({
            model,
            maxRetries: 1,
            messages: [
              {
                role: "user",
                content: [
                  { type: "text", text: prompt },
                  { type: "image", image: img.base64, mediaType: "image/jpeg" },
                ],
              },
            ],
          });
          const text = (await result.text).trim();
          // Página em branco: não é erro
          return text ? { page: img.page, text } : null;
        } catch (e) {
          lastError = e;
          console.warn(`OCR com ${id} falhou:`, (e as Error).message);
        }
      }
      const { describeAiError } = await import("./gateway.server");
      throw new Error(`Leitura da imagem: ${describeAiError(lastError)}`);
    }),
  );
  const out = results.filter((p): p is PdfPage => p !== null);
  return out;
}
