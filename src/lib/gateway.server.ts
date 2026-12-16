import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createGoogleGenerativeAI } from "@ai-sdk/google";

const LOVABLE_AIG_RUN_ID_HEADER = "X-Lovable-AIG-Run-ID";
const GATEWAY_BASE_URL = "https://ai.gateway.lovable.dev/v1";

export const CHAT_MODEL = "google/gemini-3.8-flash";
export const EMBEDDING_MODEL = "google/gemini-embedding-2";
export const EMBEDDING_DIMENSIONS = 1536;

function createRunIdFetch(initialRunId?: string) {
  let runId = initialRunId?.trim() || undefined;
  return {
    getRunId: () => runId,
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      if (runId && !headers.has(LOVABLE_AIG_RUN_ID_HEADER)) {
        headers.set(LOVABLE_AIG_RUN_ID_HEADER, runId);
      }
      const response = await fetch(input, { ...init, headers });
      runId ??= response.headers.get(LOVABLE_AIG_RUN_ID_HEADER)?.trim() || undefined;
      return response;
    },
  };
}

const NO_AI_KEY_MESSAGE =
  "IA não configurada: defina GEMINI_API_KEY nas variáveis de ambiente do servidor (chave grátis em aistudio.google.com).";

/**
 * Provider de chat. Usa o Lovable AI Gateway se LOVABLE_API_KEY existir; senão, o Gemini direto
 * com GEMINI_API_KEY (IDs "google/<modelo>" viram "<modelo>"). Uma instância por request.
 */
export function createGatewayProvider(initialRunId?: string) {
  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey) {
    const geminiKey = process.env["GEMINI_API_KEY"];
    if (!geminiKey) throw new Error(NO_AI_KEY_MESSAGE);
    const google = createGoogleGenerativeAI({ apiKey: geminiKey });
    const provider = (modelId: string) => google(modelId.replace(/^google\//, ""));
    return Object.assign(provider, { getRunId: () => undefined as string | undefined });
  }
  const runIdFetch = createRunIdFetch(initialRunId);
  const provider = createOpenAICompatible({
    name: "lovable",
    baseURL: GATEWAY_BASE_URL,
    headers: {
      "Lovable-API-Key": apiKey,
      "X-Lovable-AIG-SDK": "vercel-ai-sdk",
    },
    fetch: runIdFetch.fetch,
  });
  return Object.assign(provider, { getRunId: runIdFetch.getRunId });
}

export class RateLimitError extends Error {}

/** Mesmo modelo (gemini-embedding-2, 1536 dim) direto na API do Google com a chave do usuário. */
async function embedViaGemini(texts: string[], key: string): Promise<number[][]> {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:batchEmbedContents?key=${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requests: texts.map((text) => ({
          model: "models/gemini-embedding-2",
          content: { parts: [{ text }] },
          outputDimensionality: EMBEDDING_DIMENSIONS,
        })),
      }),
    },
  );
  if (!response.ok) {
    const body = await response.text();
    const msg = `Gemini embeddings (${response.status}): ${body.slice(0, 200)}`;
    throw response.status === 429 ? new RateLimitError(msg) : new Error(msg);
  }
  const json = (await response.json()) as { embeddings: { values: number[] }[] };
  return json.embeddings.map((e) => e.values);
}

async function embedViaGateway(texts: string[]): Promise<number[][]> {
  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey) throw new Error(NO_AI_KEY_MESSAGE);
  const response = await fetch(`${GATEWAY_BASE_URL}/embeddings`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Lovable-API-Key": apiKey,
      "X-Lovable-AIG-SDK": "fetch",
    },
    body: JSON.stringify({ model: EMBEDDING_MODEL, input: texts, dimensions: EMBEDDING_DIMENSIONS }),
  });
  if (!response.ok) {
    const body = await response.text();
    const msg = `Embeddings falharam (${response.status}): ${body.slice(0, 200)}`;
    throw response.status === 429 ? new RateLimitError(msg) : new Error(msg);
  }
  const json = (await response.json()) as { data: { index: number; embedding: number[] }[] };
  return json.data.sort((a, b) => a.index - b.index).map((d) => d.embedding);
}

/**
 * Gera embeddings. Usa a chave Gemini do usuário primeiro (mesmo modelo/espaço vetorial)
 * e o gateway como reserva. Lança RateLimitError se ambos estiverem limitados.
 */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  const geminiKey = process.env["GEMINI_API_KEY"];
  if (geminiKey) {
    // Sem gateway do Lovable não há reserva: o erro do Gemini (ex.: RateLimitError) sobe direto.
    if (!process.env["LOVABLE_API_KEY"]) return embedViaGemini(texts, geminiKey);
    try {
      return await embedViaGemini(texts, geminiKey);
    } catch (err) {
      console.warn("Gemini embeddings falhou, usando gateway:", (err as Error).message);
    }
  }
  return embedViaGateway(texts);
}
