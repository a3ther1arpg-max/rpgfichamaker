import { createFileRoute, notFound } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import type { UIMessage } from "ai";
import { supabase } from "@/integrations/supabase/client";
import { ChatWindow } from "@/components/chat/ChatWindow";
import { PENDING_KEY } from "./chat.index";

export const Route = createFileRoute("/_app/chat/$threadId")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Conversa — FichaMaker" },
      { name: "description", content: "Conversa com a IA do FichaMaker." },
    ],
  }),
  loader: async ({ params }) => {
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

    return { thread, messages };
  },
  component: ThreadPage,
});

function ThreadPage() {
  const { threadId } = Route.useParams();
  const { messages } = Route.useLoaderData();
  const [pending, setPending] = useState<string | null>(null);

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

  return <ChatWindow key={threadId} threadId={threadId} initialMessages={messages} pendingMessage={pending} />;
}
