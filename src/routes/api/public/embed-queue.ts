import { createFileRoute } from "@tanstack/react-router";

/**
 * Fila de embeddings em segundo plano. Chamada pelo agendador (segredo de cron)
 * e pelo navegador enquanto a aba está aberta (token do usuário, para acelerar).
 * Processa um volume limitado por chamada; é idempotente (só pega trechos sem embedding).
 */
const BATCH = 50;
/** Lotes enviados ao mesmo tempo à IA de embeddings (cada "pista" pega o próximo lote livre). */
const LANES = Math.max(1, Math.min(8, Number(process.env["EMBED_LANES"]) || 2));
const TIME_BUDGET_MS = 25_000;
/**
 * Falhas passageiras do banco ou da rede: tempo limite, página de erro da Cloudflare
 * (Supabase sobrecarregado: 502/520/522/524...), conexão caída. Não são defeito do livro.
 */
const TIMEOUT =
  /statement timeout|canceling statement|<!doctype|<html|cloudflare|bad gateway|gateway time-?out|service unavailable|fetch failed|ECONNRESET|ETIMEDOUT|\b(502|503|504|520|521|522|523|524)\b/i;

async function authorize(request: Request): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // Agendador: token aleatório gerado e guardado só no banco
  const queueToken = request.headers.get("x-queue-token");
  if (queueToken) {
    const { data } = await supabaseAdmin
      .from("app_secrets")
      .select("value")
      .eq("key", "queue_token")
      .maybeSingle();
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
        let failure = null as string | null;
        const touched = new Set<string>();

        // Várias pistas em paralelo: cada uma reserva um lote (skip locked), gera os vetores e salva.
        // Para todas ao primeiro limite de taxa ou erro, e quando o tempo da chamada acaba.
        let stop = false;
        const lane = async () => {
          while (!stop && Date.now() - started < TIME_BUDGET_MS) {
            const { data: rows, error } = await supabaseAdmin.rpc("claim_pending_chunks", {
              n: BATCH,
            });
            if (error) {
              if (TIMEOUT.test(error.message)) rateLimited = true;
              else failure = error.message;
              stop = true;
              return;
            }
            if (!rows || rows.length === 0) return;
            rows.forEach((r) => touched.add(r.document_id));
            try {
              const vectors = await embedTexts(rows.map((r) => r.content));
              // Grava em pedaços menores se o banco estourar o tempo
              const save = async (from: number, to: number): Promise<void> => {
                const { error: setErr } = await supabaseAdmin.rpc("set_chunk_embeddings", {
                  ids: rows.slice(from, to).map((r) => r.id),
                  embs: vectors.slice(from, to).map((v) => JSON.stringify(v)),
                });
                if (!setErr) return;
                if (TIMEOUT.test(setErr.message) && to - from > 5) {
                  const mid = Math.ceil((from + to) / 2);
                  await save(from, mid);
                  await save(mid, to);
                  return;
                }
                throw new Error(setErr.message);
              };
              await save(0, rows.length);
              processed += rows.length;
            } catch (err) {
              await supabaseAdmin.rpc("release_chunks", { ids: rows.map((r) => r.id) });
              // Limite de taxa ou banco lento: tenta de novo na próxima chamada, sem marcar o livro
              if (err instanceof RateLimitError || TIMEOUT.test((err as Error).message))
                rateLimited = true;
              else failure = (err as Error).message;
              stop = true;
              return;
            }
          }
        };
        await Promise.all(
          Array.from({ length: LANES }, (_, i) =>
            new Promise((r) => setTimeout(r, i * 150)).then(lane),
          ),
        );

        // Também confere livros já lidos que estão esperando: os vetores podem ter terminado
        // antes de o navegador marcar o livro como lido (a fila agora roda durante a leitura).
        const { data: waiting } = await supabaseAdmin
          .from("documents")
          .select("id")
          .eq("status", "processing")
          .eq("extracted", true)
          .limit(50);
        const toRefresh = new Set([...touched, ...(waiting ?? []).map((d) => d.id)]);
        if (toRefresh.size > 0) {
          await supabaseAdmin.rpc("refresh_document_progress", { doc_ids: [...toRefresh] });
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
