import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Arquivos da Biblioteca. Novos PDFs vão para a Cloudflare R2 (storage_path "r2/...") quando
 * ela está configurada; os demais ficam no bucket "documents" do Supabase Storage (até 50 MB).
 */

/**
 * PDFs acima do limite do Supabase Storage (50 MB no plano grátis) são guardados em partes:
 * storage_path "<user>/<id>.pdf#parts=N" e objetos "<user>/<id>.pdf.part0" ... ".partN-1".
 * O navegador junta as partes para abrir ou reprocessar.
 */
export function storageObjects(storagePath: string): { base: string; objects: string[] } {
  const m = /^(.*)#parts=(\d+)$/.exec(storagePath);
  if (!m) return { base: storagePath, objects: [storagePath] };
  const base = m[1]!;
  const n = Math.min(Number(m[2]), 200);
  return { base, objects: Array.from({ length: n }, (_, i) => `${base}.part${i}`) };
}

/** O arquivo de um documento tem de estar na pasta do dono ("<user_id>/..."), em qualquer armazenamento. */
function assertOwnPath(storagePath: string, ownerId: string, r2Prefix: string) {
  const path = storageObjects(storagePath).base;
  const key = path.startsWith(r2Prefix) ? path.slice(r2Prefix.length) : path;
  if (!key.startsWith(`${ownerId}/`) || key.includes("..")) throw new Error("Caminho de arquivo inválido.");
}

/**
 * Links temporários para abrir um PDF próprio ou público (RLS decide o acesso).
 * `urls` tem um link por parte; arquivos inteiros têm só um.
 */
export const getDocumentUrl = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    const { data: doc } = await context.supabase
      .from("documents")
      .select("storage_path, title, user_id")
      .eq("id", data.id)
      .maybeSingle();
    if (!doc) throw new Error("Documento não encontrado ou não é público.");
    const { R2_PREFIX, presignR2Url } = await import("./r2.server");
    assertOwnPath(doc.storage_path, doc.user_id, R2_PREFIX);
    if (doc.storage_path.startsWith(R2_PREFIX)) {
      const filename = `${doc.title.replace(/[^\p{L}\p{N} ._-]/gu, "").trim() || "documento"}.pdf`;
      const url = presignR2Url("GET", doc.storage_path.slice(R2_PREFIX.length), 3600, {
        "response-content-type": "application/pdf",
        "response-content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(filename)}`,
      });
      return { urls: [url] };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: signed, error } = await supabaseAdmin.storage
      .from("documents")
      .createSignedUrls(storageObjects(doc.storage_path).objects, 3600);
    if (error || !signed || signed.some((s) => !s.signedUrl)) throw new Error("Não foi possível abrir o arquivo.");
    return { urls: signed.map((s) => s.signedUrl as string) };
  });

/**
 * Prepara o envio de um PDF recém-cadastrado. Com a R2 configurada, move o documento para ela
 * e devolve um link de envio direto; sem ela, devolve url null (o navegador usa o Supabase Storage).
 */
export const createDocumentUpload = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    const { r2Config, R2_PREFIX, presignR2Url } = await import("./r2.server");
    if (!r2Config()) return { url: null as string | null };
    const { data: doc } = await context.supabase
      .from("documents")
      .select("storage_path")
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!doc) throw new Error("Documento não encontrado.");
    assertOwnPath(doc.storage_path, context.userId, R2_PREFIX);
    const key = doc.storage_path.startsWith(R2_PREFIX) ? doc.storage_path.slice(R2_PREFIX.length) : doc.storage_path;
    if (!doc.storage_path.startsWith(R2_PREFIX)) {
      const { error } = await context.supabase.from("documents").update({ storage_path: R2_PREFIX + key }).eq("id", data.id);
      if (error) throw new Error(error.message);
    }
    return { url: presignR2Url("PUT", key, 3600) as string | null };
  });

/** Apaga o arquivo de um documento do próprio usuário (R2 ou Supabase Storage). */
export const deleteDocumentFile = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    const { data: doc } = await context.supabase
      .from("documents")
      .select("storage_path")
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!doc) return { ok: true };
    const { R2_PREFIX, deleteR2Object } = await import("./r2.server");
    assertOwnPath(doc.storage_path, context.userId, R2_PREFIX);
    if (doc.storage_path.startsWith(R2_PREFIX)) {
      await deleteR2Object(doc.storage_path.slice(R2_PREFIX.length));
    } else {
      await context.supabase.storage.from("documents").remove(storageObjects(doc.storage_path).objects);
    }
    return { ok: true };
  });
