import { createHash, createHmac } from "node:crypto";

/**
 * Cloudflare R2 (API compatível com S3) para os PDFs da Biblioteca.
 * Gera links assinados (AWS Signature V4 por query string): o navegador envia e baixa
 * o arquivo direto da R2, sem passar pelo servidor, então não há limite de 50 MB.
 *
 * Variáveis: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET.
 */

/** Prefixo de storage_path dos arquivos guardados na R2 (os antigos ficam no Supabase Storage). */
export const R2_PREFIX = "r2/";

type R2Config = { accountId: string; accessKeyId: string; secretAccessKey: string; bucket: string };

export function r2Config(): R2Config | null {
  const accountId = process.env["R2_ACCOUNT_ID"];
  const accessKeyId = process.env["R2_ACCESS_KEY_ID"];
  const secretAccessKey = process.env["R2_SECRET_ACCESS_KEY"];
  const bucket = process.env["R2_BUCKET"];
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null;
  return { accountId, accessKeyId, secretAccessKey, bucket };
}

function requireConfig(): R2Config {
  const cfg = r2Config();
  if (!cfg) throw new Error("Armazenamento R2 não configurado no servidor.");
  return cfg;
}

/** Codificação RFC 3986 exigida pela assinatura V4. */
function encode(value: string) {
  return encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

const hmac = (key: Buffer | string, data: string) => createHmac("sha256", key).update(data).digest();
const sha256Hex = (data: string) => createHash("sha256").update(data).digest("hex");

/** Assinatura V4 por query string (genérica; testada com o exemplo oficial da AWS). */
export function presignV4(opts: {
  method: string;
  host: string;
  path: string; // já codificado
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  expiresSeconds: number;
  now: Date;
  extraQuery?: Record<string, string>;
}): string {
  const amzDate = opts.now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""); // AAAAMMDDTHHMMSSZ
  const day = amzDate.slice(0, 8);
  const scope = `${day}/${opts.region}/s3/aws4_request`;

  const query: Record<string, string> = {
    ...opts.extraQuery,
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${opts.accessKeyId}/${scope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(opts.expiresSeconds),
    "X-Amz-SignedHeaders": "host",
  };
  const canonicalQuery = Object.keys(query)
    .sort()
    .map((k) => `${encode(k)}=${encode(query[k]!)}`)
    .join("&");

  const canonicalRequest = [opts.method, opts.path, canonicalQuery, `host:${opts.host}\n`, "host", "UNSIGNED-PAYLOAD"].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join("\n");

  const signingKey = hmac(hmac(hmac(hmac(`AWS4${opts.secretAccessKey}`, day), opts.region), "s3"), "aws4_request");
  const signature = createHmac("sha256", signingKey).update(stringToSign).digest("hex");

  return `https://${opts.host}${opts.path}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

/** URL assinada para um objeto. `key` é o caminho dentro do bucket (sem o prefixo "r2/"). */
export function presignR2Url(
  method: "GET" | "PUT" | "DELETE",
  key: string,
  expiresSeconds = 3600,
  extraQuery: Record<string, string> = {},
): string {
  const { accountId, accessKeyId, secretAccessKey, bucket } = requireConfig();
  return presignV4({
    method,
    host: `${accountId}.r2.cloudflarestorage.com`,
    path: `/${encode(bucket)}/${key.split("/").map(encode).join("/")}`,
    region: "auto",
    accessKeyId,
    secretAccessKey,
    expiresSeconds,
    now: new Date(),
    extraQuery,
  });
}

export async function deleteR2Object(key: string) {
  const res = await fetch(presignR2Url("DELETE", key, 300), { method: "DELETE" });
  if (!res.ok && res.status !== 404) throw new Error(`Falha ao excluir o arquivo (${res.status}).`);
}
