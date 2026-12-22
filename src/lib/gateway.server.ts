import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createGoogleGenerativeAI } from "@ai-sdk/google";

const LOVABLE_AIG_RUN_ID_HEADER = "X-Lovable-AIG-Run-ID";
const GATEWAY_BASE_URL = "https://ai.gateway.lovable.dev/v1";

export const CHAT_MODEL = "google/gemini-3.8-flash";
export const EMBEDDING_MODEL = "google/gemini-embedding-2";
/** Tamanho dos vetores (coluna document_chunks.embedding é vector(1024); ver supabase/embeddings-1024.sql). */
export const EMBEDDING_DIMENSIONS = 1024;
/**
 * Modelos de embeddings da NVIDIA, em ordem (NVIDIA_EMBED_MODEL na frente, se definido).
 * O llama-3.2-nv-embedqa-1b-v2 foi desligado pela NVIDIA em 18/05/2026; se um modelo sumir
 * (404/410), o próximo da lista é usado.
 */
export const NVIDIA_EMBED_MODELS = ["nvidia/nemotron-3.5-embed-1b", "nvidia/nemotron-3.5-embed-8b"];
/** Modelo da NVIDIA que lê imagens, usado no OCR de páginas digitalizadas (troque com NVIDIA_VISION_MODEL). */
export const NVIDIA_VISION_DEFAULT = "nvidia/nemotron-3.5-super-vl-120b-a12b";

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

/**
 * fetch da NVIDIA: desliga o "modo pensando" (raciocínio longo antes de responder), que deixa os modelos
 * Qwen/GLM/Kimi bem mais lentos. Para ligar de novo, defina NVIDIA_THINKING=on.
 */
const nvidiaFetch: typeof fetch = async (input, init) => {
  if (process.env["NVIDIA_THINKING"] !== "on" && init?.body && typeof init.body === "string") {
    try {
      const body = JSON.parse(init.body) as Record<string, unknown>;
      if (body["messages"]) {
        body["chat_template_kwargs"] = { ...(body["chat_template_kwargs"] as object | undefined), enable_thinking: false, thinking: false };
        // Kimi não desliga o raciocínio pelo chat_template_kwargs: pede o mínimo
        if (/kimi/i.test(String(body["model"] ?? "")) && !body["reasoning_effort"]) body["reasoning_effort"] = "low";
        init = { ...init, body: JSON.stringify(body) };
      }
    } catch {
      /* corpo não-JSON: envia como está */
    }
  }
  return fetch(input, init);
};

const NO_AI_KEY_MESSAGE =
  "IA não configurada: defina NVIDIA_API_KEY ou GEMINI_API_KEY nas variáveis de ambiente do servidor.";

/** Modelo da NVIDIA usado no chat e no combate quando nenhum NVIDIA_MODEL é definido. */
export const NVIDIA_DEFAULT_MODEL = "moonshotai/kimi-k3.1-pro";

/**
 * Nomes dos modelos da NVIDIA, em ordem de preferência: NVIDIA_MODEL, NVIDIA_MODEL2, NVIDIA_MODEL3...
 * (até 9). Sem nenhum definido, usa o padrão.
 */
export function nvidiaModelIds(): string[] {
  const ids: string[] = [];
  for (let i = 1; i <= 9; i++) {
    const id = process.env[i === 1 ? "NVIDIA_MODEL" : `NVIDIA_MODEL${i}`]?.trim();
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids.length > 0 ? ids : [NVIDIA_DEFAULT_MODEL];
}

/** Modelos de chat da NVIDIA (um por nome em nvidiaModelIds), ou [] sem NVIDIA_API_KEY. */
export function nvidiaModels() {
  const apiKey = process.env["NVIDIA_API_KEY"];
  if (!apiKey) return [];
  const nvidia = createOpenAICompatible({ name: "nvidia", baseURL: "https://integrate.api.nvidia.com/v1", apiKey, fetch: nvidiaFetch });
  return nvidiaModelIds().map((id) => ({ id, model: nvidia(id) }));
}

/**
 * Provider de chat. Ordem: Lovable AI Gateway (LOVABLE_API_KEY) → NVIDIA (NVIDIA_API_KEY;
 * o ID pedido é trocado pelo modelo da NVIDIA) → Gemini direto (GEMINI_API_KEY; "google/<modelo>"
 * vira "<modelo>"). Uma instância por request.
 */
export function createGatewayProvider(initialRunId?: string) {
  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey) {
    const [first] = nvidiaModels();
    if (first) {
      const provider = (_modelId: string) => first.model;
      return Object.assign(provider, { getRunId: () => undefined as string | undefined });
    }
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

/**
 * Modelo que lê PDFs (importar ficha por PDF e OCR de páginas digitalizadas).
 * A NVIDIA não recebe arquivos PDF, então usa o Gemini (ou o gateway do Lovable).
 */
export function createPdfModel() {
  const geminiKey = process.env["GEMINI_API_KEY"];
  if (geminiKey) return createGoogleGenerativeAI({ apiKey: geminiKey })(CHAT_MODEL.replace(/^google\//, ""));
  if (process.env["LOVABLE_API_KEY"]) return createGatewayProvider()(CHAT_MODEL);
  throw new Error("Ler PDF precisa da GEMINI_API_KEY no servidor (chave grátis em aistudio.google.com).");
}

export class RateLimitError extends Error {}
/** Nenhum provedor de embeddings configurado. */
export class EmbeddingUnavailableError extends Error {}

/** Há modelo que lê PDF direto (Gemini ou gateway do Lovable)? */
export function hasPdfModel() {
  return !!process.env["GEMINI_API_KEY"] || !!process.env["LOVABLE_API_KEY"];
}

/** Modelos da NVIDIA que leem imagens, em ordem de preferência; o Kimi é a reserva. */
export const NVIDIA_VISION_FALLBACKS = [NVIDIA_VISION_DEFAULT, "moonshotai/kimi-k3.1-pro"];

/** Modelos de visão da NVIDIA (NVIDIA_VISION_MODEL na frente), ou [] sem NVIDIA_API_KEY. */
export function createVisionModels() {
  const apiKey = process.env["NVIDIA_API_KEY"];
  if (!apiKey) return [];
  const nvidia = createOpenAICompatible({ name: "nvidia", baseURL: "https://integrate.api.nvidia.com/v1", apiKey, fetch: nvidiaFetch });
  const ids = [process.env["NVIDIA_VISION_MODEL"]?.trim(), ...NVIDIA_VISION_FALLBACKS].filter((m): m is string => !!m);
  return [...new Set(ids)].map((id) => ({ id, model: nvidia(id) }));
}

/** Modelo de embeddings da NVIDIA que respondeu por último (evita testar os aposentados a cada lote). */
let nvidiaEmbedWorking: string | null = null;

/** Ajusta o vetor ao tamanho do banco: corta (modelos Matryoshka) e normaliza. */
function fitVector(v: number[]): number[] {
  if (v.length === EMBEDDING_DIMENSIONS) return v;
  if (v.length < EMBEDDING_DIMENSIONS)
    throw new Error(`O modelo de embeddings devolveu ${v.length} dimensões; o banco espera ${EMBEDDING_DIMENSIONS}.`);
  const cut = v.slice(0, EMBEDDING_DIMENSIONS);
  const norm = Math.hypot(...cut) || 1;
  return cut.map((x) => x / norm);
}

async function embedViaNvidia(texts: string[], key: string, kind: "passage" | "query"): Promise<number[][]> {
  const custom = process.env["NVIDIA_EMBED_MODEL"]?.trim();
  const models = [...new Set([nvidiaEmbedWorking, custom, ...NVIDIA_EMBED_MODELS].filter((m): m is string => !!m))];
  let lastError = "";
  for (const model of models) {
    const call = (withDims: boolean) =>
      fetch("https://integrate.api.nvidia.com/v1/embeddings", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}`, Accept: "application/json" },
        body: JSON.stringify({
          model,
          input: texts,
          input_type: kind,
          encoding_format: "float",
          truncate: "END",
          ...(withDims ? { dimensions: EMBEDDING_DIMENSIONS } : {}),
        }),
      });
    let response = await call(true);
    // Modelo que não aceita "dimensions": pede o vetor inteiro e corta aqui
    if (response.status === 400) {
      const body = await response.text();
      if (/dimension/i.test(body)) response = await call(false);
      else {
        lastError = `NVIDIA embeddings (400, ${model}): ${body.slice(0, 200)}`;
        continue;
      }
    }
    if (response.status === 404 || response.status === 410 || response.status === 422) {
      lastError = `NVIDIA embeddings (${response.status}, ${model}): ${(await response.text()).slice(0, 200)}`;
      if (nvidiaEmbedWorking === model) nvidiaEmbedWorking = null;
      continue;
    }
    if (!response.ok) {
      const body = await response.text();
      const msg = `NVIDIA embeddings (${response.status}, ${model}): ${body.slice(0, 200)}`;
      throw response.status === 429 ? new RateLimitError(msg) : new Error(msg);
    }
    const json = (await response.json()) as { data: { index: number; embedding: number[] }[] };
    const vectors = json.data.sort((a, b) => a.index - b.index).map((d) => fitVector(d.embedding));
    nvidiaEmbedWorking = model;
    return vectors;
  }
  throw new Error(lastError || "Nenhum modelo de embeddings da NVIDIA respondeu.");
}

/** Mensagem curta e legível de um erro da IA (status HTTP + resposta do provedor), sem dados sensíveis. */
export function describeAiError(error: unknown): string {
  const e = error as { statusCode?: number; responseBody?: string; message?: string; cause?: unknown } | null;
  if (!e) return "erro desconhecido";
  let detail = "";
  if (typeof e.responseBody === "string" && e.responseBody) {
    try {
      const body = JSON.parse(e.responseBody) as { detail?: unknown; error?: { message?: unknown } | string; message?: unknown };
      const inner = typeof body.error === "string" ? body.error : body.error?.message;
      detail = String(inner ?? body.detail ?? body.message ?? e.responseBody);
    } catch {
      detail = e.responseBody;
    }
  }
  let text = detail || (typeof e.message === "string" && e.message !== "[object Object]" ? e.message : "");
  if (!text) {
    // Erro que chega como objeto (ex.: pedaço de erro do stream do provedor)
    const o = error as Record<string, unknown>;
    const inner = (o["error"] ?? o["message"] ?? e.cause) as unknown;
    if (inner && inner !== error && typeof inner === "object") return describeAiError(inner);
    try {
      text = typeof error === "object" ? JSON.stringify(error) : String(error);
    } catch {
      text = String(error);
    }
  }
  const status = e.statusCode ? `HTTP ${e.statusCode}: ` : "";
  return `${status}${text}`.replace(/\s+/g, " ").slice(0, 300);
}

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
export async function embedTexts(texts: string[], kind: "passage" | "query" = "passage"): Promise<number[][]> {
  // Um provedor só, sempre o mesmo: vetores de modelos diferentes não se comparam.
  // NVIDIA primeiro (se houver chave); depois Gemini; depois o gateway do Lovable.
  const nvidiaKey = process.env["NVIDIA_API_KEY"];
  if (nvidiaKey) return embedViaNvidia(texts, nvidiaKey, kind);
  const geminiKey = process.env["GEMINI_API_KEY"];
  if (!geminiKey && !process.env["LOVABLE_API_KEY"]) throw new EmbeddingUnavailableError("Nenhuma IA de embeddings configurada (NVIDIA_API_KEY ou GEMINI_API_KEY).");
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

// ---------- modelos por tarefa ----------
/**
 * Cada tarefa usa os modelos na ordem em que vai melhor (todos gratuitos):
 * - "regras" (chat: perguntas de regras, livros, fichas): Gemini primeiro — segue melhor o texto
 *   dos livros e não solta caracteres de outros idiomas; Kimi (NVIDIA) de reserva.
 * - "mestre" (combate: muitas ferramentas em sequência): Kimi primeiro — melhor com ferramentas;
 *   Gemini de reserva.
 * Troque a ordem sem mexer no código: AI_ORDER_REGRAS / AI_ORDER_MESTRE = "gemini,nvidia,lovable".
 * O modelo do Gemini pode ser trocado em GEMINI_MODEL (padrão: o Flash, que é rápido e gratuito).
 */
export type AiTask = "regras" | "mestre";
const DEFAULT_ORDER: Record<AiTask, string[]> = {
  regras: ["gemini", "lovable", "nvidia"],
  mestre: ["lovable", "nvidia", "gemini"],
};

export function aiCandidates(
  task: AiTask,
): { label: string; model: ReturnType<ReturnType<typeof createGatewayProvider>> }[] {
  const env = process.env[task === "regras" ? "AI_ORDER_REGRAS" : "AI_ORDER_MESTRE"];
  const order = (
    env ? env.split(",").map((x) => x.trim().toLowerCase()) : DEFAULT_ORDER[task]
  ).filter(Boolean);
  const out: { label: string; model: ReturnType<ReturnType<typeof createGatewayProvider>> }[] = [];
  const geminiKey = process.env["GEMINI_API_KEY"];
  const geminiId = (process.env["GEMINI_MODEL"]?.trim() || CHAT_MODEL).replace(/^google\//, "");
  for (const name of order) {
    if (name === "gemini" && geminiKey)
      out.push({
        label: `Gemini (${geminiId})`,
        model: createGoogleGenerativeAI({ apiKey: geminiKey })(geminiId) as never,
      });
    else if (name === "lovable" && process.env["LOVABLE_API_KEY"])
      out.push({ label: "Lovable", model: createGatewayProvider()(CHAT_MODEL) });
    else if (name === "nvidia")
      for (const m of nvidiaModels()) out.push({ label: m.id, model: m.model as never });
  }
  if (!out.length) throw new Error(NO_AI_KEY_MESSAGE);
  return out;
}

// ---------- cota esgotada: deixa o modelo de lado por um tempo ----------
/** Modelos que responderam "cota esgotada" e até quando ficam de fora (por instância do servidor). */
const exhausted = new Map<string, number>();
/** Erro de cota/limite de uso ("You exceeded your current quota", 429, RESOURCE_EXHAUSTED). */
export const isQuotaError = (msg: string) =>
  /quota|rate.?limit|resource.?exhausted|\b429\b|too many requests/i.test(msg);
/** Tira o modelo da fila por `minutes` (cota diária do plano gratuito: 30 min por padrão). */
export function markExhausted(label: string, minutes = 30) {
  exhausted.set(label, Date.now() + minutes * 60_000);
}
/** Os candidatos sem os que estão sem cota (se todos estiverem, devolve todos). */
export function withoutExhausted<T extends { label: string }>(list: T[]): T[] {
  const now = Date.now();
  const ok = list.filter((c) => (exhausted.get(c.label) ?? 0) <= now);
  return ok.length ? ok : list;
}
