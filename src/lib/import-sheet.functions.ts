import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Issue, Sheet } from "./sheets";

const PROMPT = `Você recebe o conteúdo de uma ficha de RPG (Ordem Paranormal — geralmente exportada do C.R.I.S. — ou Tormenta20). Extraia TODOS os dados e responda SOMENTE com um objeto JSON (sem markdown) neste formato:
{"system":"ordem|t20|outro","kind":"character|npc|creature","name":"","concept":"","level":0,"className":"","trail":"","origin":"","race":"","deity":"","patent":"",
"attributes":{"AGI":0,"FOR":0,"INT":0,"PRE":0,"VIG":0},
"pv":{"current":0,"max":0},"pe":{"current":0,"max":0},"san":{"current":0,"max":0},"pm":{"current":0,"max":0},
"defense":0,"displacement":"",
"skills":[{"name":"","attribute":"","grade":"","bonus":0}],
"abilities":[{"name":"","description":""}],
"rituals":[{"name":"","circle":0,"cost":"","element":"","description":""}],
"attacks":[{"name":"","test":"","damage":"","critical":"","range":""}],
"inventory":[{"name":"","quantity":1,"category":"","notes":""}],
"appearance":"","personality":"","history":"","notes":""}
Regras: em Ordem, level = NEX em % (ex.: 35) e atributos AGI FOR INT PRE VIG; grau de perícia = Treinado/Veterano/Expert. Em Tormenta20, level = nível, atributos FOR DES CON INT SAB CAR (modificadores), pm em vez de pe/san, "rituals" = magias. Omita campos que não existem. Inclua apenas perícias treinadas ou com bônus. Não invente dados que não estão na ficha. Se a página não contiver uma ficha (ex.: pede login), responda {"error":"motivo"}.`;

function htmlToText(html: string) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type FsValue = Record<string, unknown>;
function fsToJs(v: FsValue): unknown {
  if ("stringValue" in v) return v["stringValue"];
  if ("integerValue" in v) return Number(v["integerValue"]);
  if ("doubleValue" in v) return v["doubleValue"];
  if ("booleanValue" in v) return v["booleanValue"];
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) return v["timestampValue"];
  if ("arrayValue" in v) return ((v["arrayValue"] as { values?: FsValue[] }).values ?? []).map(fsToJs);
  if ("mapValue" in v) {
    const f = (v["mapValue"] as { fields?: Record<string, FsValue> }).fields ?? {};
    return Object.fromEntries(Object.entries(f).map(([k, x]) => [k, fsToJs(x)]));
  }
  return null;
}

/** Fichas do C.R.I.S. ficam no Firestore público (coleção characters). Devolve o documento bruto. */
async function readCrisRaw(url: string): Promise<Record<string, unknown> | null> {
  const m = url.match(/crisordemparanormal\.com\/(?:agente|ficha|character)\/([A-Za-z0-9_-]+)/);
  if (!m) return null;
  const res = await fetch(`https://firestore.googleapis.com/v1/projects/cris-ordem-paranormal/databases/(default)/documents/characters/${m[1]}`);
  if (res.status === 403 || res.status === 404) {
    throw new Error("Não consegui acessar essa ficha do C.R.I.S. Verifique se ela está compartilhada/pública.");
  }
  if (!res.ok) return null;
  const json = (await res.json()) as { fields?: Record<string, FsValue> };
  return fsToJs({ mapValue: { fields: json.fields ?? {} } }) as Record<string, unknown>;
}

async function readUrl(url: string) {
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 FichaMaker" } }).catch(() => null);
  const direct = res?.ok ? htmlToText(await res.text()) : "";
  if (direct.length > 800) return direct;
  // Páginas montadas por JavaScript (C.R.I.S.)
  const r2 = await fetch(`https://r.jina.ai/${url}`, { headers: { Accept: "text/plain" } });
  const md = r2.ok ? await r2.text() : "";
  if (/precisa estar logado/i.test(md)) {
    throw new Error("Essa página do C.R.I.S. exige login. No C.R.I.S., deixe a ficha pública/compartilhável ou exporte em PDF e importe o arquivo.");
  }
  if (md.length < 200) throw new Error("Não consegui ler essa página.");
  return md;
}

/** Baixa a imagem (até 5 MB) e guarda no bucket público "avatars". Devolve a URL nova ou null. */
async function copyImage(url: string, userId: string): Promise<string | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !type.startsWith("image/")) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > 5 * 1024 * 1024) return null;
    const ext = type.includes("png") ? "png" : type.includes("webp") ? "webp" : type.includes("gif") ? "gif" : "jpg";
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const path = `${userId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabaseAdmin.storage.from("avatars").upload(path, buf, { contentType: type.split(";")[0] ?? type });
    if (error) return null;
    return supabaseAdmin.storage.from("avatars").getPublicUrl(path).data.publicUrl;
  } catch {
    return null;
  }
}

export const importSheet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        url: z.string().url().optional(),
        text: z.string().max(200_000).optional(),
        pdfBase64: z.string().max(12_000_000).optional(),
        json: z.unknown().optional(),
        save: z.boolean().default(true),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { streamText } = await import("ai");
    const { createGatewayProvider, createPdfModel, hasPdfModel, CHAT_MODEL } = await import("./gateway.server");
    const { normalizeSheet, validateSheet } = await import("./sheets");

    const save = async (sheet: Sheet, issues: Issue[]) => {
      // Guarda uma cópia da imagem no Storage do site (os links do C.R.I.S./Discord expiram ou somem).
      if (sheet.image) sheet.image = (await copyImage(sheet.image, context.userId)) ?? sheet.image;
      const { data: row, error } = await context.supabase
        .from("characters")
        .insert({ user_id: context.userId, name: sheet.name || "Ficha importada", system: sheet.system, kind: sheet.kind, data: sheet as never })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      return { id: row.id, name: sheet.name, issues };
    };

    // Arquivo .json (FichaMaker, Foundry/Tormenta20, Fichas de Nimb, C.R.I.S.): conversão direta.
    if (data.json !== undefined) {
      const { jsonToSheet } = await import("./importers/json");
      const parsed = jsonToSheet(data.json);
      if (!parsed) throw new Error("Não reconheci esse JSON. Aceito fichas exportadas do FichaMaker, do Foundry (Tormenta20), do Fichas de Nimb e do C.R.I.S.");
      const { sheet, issues } = validateSheet(parsed, { autoFix: false });
      return save(sheet, issues);
    }

    // Fichas de Nimb (Tormenta20): API pública, conversão direta.
    if (data.url) {
      const { nimbSheetId, nimbToSheet } = await import("./importers/nimb");
      const nimbId = nimbSheetId(data.url);
      if (nimbId) {
        const res = await fetch(`https://fichas-backend.fly.dev/api/sheets/${nimbId}`, { headers: { Accept: "application/json" } });
        if (!res.ok) throw new Error(`Não consegui ler essa ficha do Fichas de Nimb (${res.status}). Confira se o link está certo e se a ficha é pública.`);
        const body = (await res.json()) as { data?: Record<string, unknown> };
        if (!body.data) throw new Error("O Fichas de Nimb não devolveu a ficha.");
        const { sheet, issues } = validateSheet(normalizeSheet(nimbToSheet(body.data)), { autoFix: false });
        return save(sheet, issues);
      }
    }

    // C.R.I.S.: os dados já vêm estruturados, então a conversão é direta (sem IA e sem limite de uso).
    if (data.url) {
      const cris = await readCrisRaw(data.url);
      if (cris) {
        const { crisToSheet } = await import("./cris");
        const { sheet, issues } = validateSheet(normalizeSheet(crisToSheet(cris)), { autoFix: false });
        return save(sheet, issues);
      }
    }

    let text = data.text ?? "";
    if (data.url) text = await readUrl(data.url);
    if (!text && !data.pdfBase64) throw new Error("Envie um link ou um PDF.");

    const content: ({ type: "text"; text: string } | { type: "file"; data: Uint8Array; mediaType: string })[] = [
      { type: "text", text: `${PROMPT}\n\nCONTEÚDO DA FICHA:\n${text.slice(0, 150000) || "(veja o PDF anexo)"}` },
    ];
    if (data.pdfBase64 && hasPdfModel()) {
      content.push({ type: "file", data: Uint8Array.from(Buffer.from(data.pdfBase64, "base64")), mediaType: "application/pdf" });
    }

    // PDF precisa de um modelo que leia arquivos; texto/página da web vai para a IA principal.
    // PDF direto só com Gemini/Lovable; sem eles, a IA principal lê o texto extraído no navegador.
    const usePdf = !!data.pdfBase64 && hasPdfModel();
    if (data.pdfBase64 && !usePdf && !text.trim()) throw new Error("Não consegui ler texto desse PDF (parece digitalizado). Tente o link ou um JSON da ficha.");
    const model = usePdf ? createPdfModel() : createGatewayProvider()(CHAT_MODEL);
    const result = streamText({ model, maxRetries: 1, messages: [{ role: "user", content }] });
    const raw = await result.text;
    const json = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(json);
    } catch {
      throw new Error("A IA não conseguiu interpretar a ficha. Tente outro arquivo ou link.");
    }
    if (typeof parsed["error"] === "string") throw new Error(parsed["error"]);

    const { sheet, issues } = validateSheet(normalizeSheet(parsed), { autoFix: false });
    return save(sheet, issues);
  });
