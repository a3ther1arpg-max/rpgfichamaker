import { createFileRoute, notFound } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import type { UIMessage } from "ai";
import { supabase } from "@/integrations/supabase/client";
import { ChatWindow } from "@/components/chat/ChatWindow";
import { PENDING_KEY } from "./chat.index";

export const Route = createFileRoute("/_app/chat/$threadId")({
  ssr: false,
  // Sempre busca as mensagens de novo: uma cópia antiga deixava a conversa vazia ou "esperando".
  staleTime: 0,
  gcTime: 0,
  shouldReload: true,
  head: () => ({
    meta: [
      { title: "Conversa — FichaMaker" },
      { name: "description", content: "Conversa com a IA do FichaMaker." },
    ],
  }),
  loader: async ({ params }) => {
    await supabase.auth.getSession(); // garante a sessão carregada antes das consultas
    const { data: thread } = await supabase
      .from("threads")
      .select("id, title")
      .eq("id", params.threadId)
      .maybeSingle();
    if (!thread) throw notFound();

    const { data: rows } = await supabase
      .from("messages")
      .select("id, role, content, sources, created_at")
      .eq("thread_id", params.threadId)
      .order("created_at", { ascending: true });

    const messages: UIMessage[] = (rows ?? []).map((r) => ({
      id: r.id,
      role: r.role as "user" | "assistant",
      parts: [{ type: "text" as const, text: r.content }],
      metadata: r.sources ?? undefined,
    }));

    const lastRow = rows?.[rows.length - 1];
    const lastUserAt = lastRow?.role === "user" ? new Date(lastRow.created_at).getTime() : null;
    return { thread, messages, lastUserAt };
  },
  component: ThreadPage,
});

function ThreadPage() {
  const { threadId } = Route.useParams();
  const { messages, lastUserAt } = Route.useLoaderData();
  const [pending, setPending] = useState<string | null>(null);
  const clearPending = useCallback(() => setPending(null), []);

  useEffect(() => {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as { threadId: string; text: string };
        if (parsed.threadId === threadId) {
          setPending(parsed.text);
          sessionStorage.removeItem(PENDING_KEY);
        }
      } catch {
        sessionStorage.removeItem(PENDING_KEY);
      }
    }
  }, [threadId]);

  // A chave muda quando chegam mensagens novas do banco, para o chat nunca ficar com uma cópia antiga.
  return (
    <ChatWindow
      key={`${threadId}:${messages.length}:${messages[messages.length - 1]?.id ?? ""}`}
      threadId={threadId}
      initialMessages={messages}
      pendingMessage={pending}
      lastUserAt={lastUserAt}
      onPendingSent={clearPending}
    />
  );
}
