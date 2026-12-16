import { createFileRoute } from "@tanstack/react-router";

/**
 * Fila de embeddings em segundo plano. Chamada pelo agendador (segredo de cron)
 * e pelo navegador enquanto a aba está aberta (token do usuário, para acelerar).
 * Processa um volume limitado por chamada; é idempotente (só pega trechos sem embedding).
 */
const BATCH = 50;
const MAX_BATCHES = 8;
const TIME_BUDGET_MS = 40_000;

async function authorize(request: Request): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // Agendador: token aleatório gerado e guardado só no banco
  const queueToken = request.headers.get("x-queue-token");
  if (queueToken) {
    const { data } = await supabaseAdmin.from("app_secrets").select("value").eq("key", "queue_token").maybeSingle();
    if (!data?.value || data.value.length !== queueToken.length) return false;
    const { timingSafeEqual } = await import("node:crypto");
    return timingSafeEqual(Buffer.from(data.value), Buffer.from(queueToken));
  }
  // Navegador: usuário logado
  const token = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return false;
  const { data } = await supabaseAdmin.auth.getUser(token);
  return !!data.user;
}

export const Route = createFileRoute("/api/public/embed-queue")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!(await authorize(request))) return new Response("Unauthorized", { status: 401 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { embedTexts, RateLimitError } = await import("@/lib/gateway.server");

        const started = Date.now();
        let processed = 0;
        let rateLimited = false;
        let failure: string | null = null;
        const touched = new Set<string>();

        for (let b = 0; b < MAX_BATCHES && Date.now() - started < TIME_BUDGET_MS; b++) {
          const { data: rows, error } = await supabaseAdmin.rpc("claim_pending_chunks", { n: BATCH });
          if (error) {
            failure = error.message;
            break;
          }
          if (!rows || rows.length === 0) break;
          rows.forEach((r) => touched.add(r.document_id));
          try {
            const vectors = await embedTexts(rows.map((r) => r.content));
            const { error: setErr } = await supabaseAdmin.rpc("set_chunk_embeddings", {
              ids: rows.map((r) => r.id),
              embs: vectors.map((v) => JSON.stringify(v)),
            });
            if (setErr) throw new Error(setErr.message);
            processed += rows.length;
          } catch (err) {
            await supabaseAdmin.rpc("release_chunks", { ids: rows.map((r) => r.id) });
            if (err instanceof RateLimitError) rateLimited = true;
            else failure = (err as Error).message;
            break;
          }
        }

        if (touched.size > 0) {
          await supabaseAdmin.rpc("refresh_document_progress", { doc_ids: [...touched] });
        }
        // Indexação indisponível (sem chave, modelo errado...): o livro fica pronto mesmo assim.
        // A IA usa busca por palavras nos trechos; a fila tenta os vetores de novo depois.
        if (failure && touched.size > 0) {
          await supabaseAdmin
            .from("documents")
            .update({
              status: "ready",
              progress: 100,
              error: `Busca por significado indisponível agora (${failure.slice(0, 160)}). A IA usa busca por palavras neste livro.`,
            })
            .in("id", [...touched])
            .eq("status", "processing")
            .eq("extracted", true);
        }
        const { count } = await supabaseAdmin
          .from("document_chunks")
          .select("id", { count: "exact", head: true })
          .is("embedding", null);

        return Response.json({ processed, remaining: count ?? 0, rateLimited, failure });
      },
    },
  },
});
