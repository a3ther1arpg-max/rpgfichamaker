import { useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import ReactMarkdown from "react-markdown";
import { BookOpen, Dices, Globe, Loader2, Wrench } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ChatComposer } from "./ChatComposer";
import { CitationList, SheetCards, collectExtras } from "./MessageExtras";
import { ToolGroup, isToolPart } from "./ToolGroup";

const TOOL_LABELS: Record<string, string> = {
  search_documents: "Consultando seus livros",
  read_pages: "Lendo páginas do livro",
  search_web: "Pesquisando na web",
  roll_dice: "Rolando dados",
  create_character_sheet: "Montando e validando a ficha",
  list_sheets: "Procurando suas fichas",
  get_sheet: "Lendo a ficha",
  update_sheet: "Atualizando a ficha",
  list_library: "Olhando a Biblioteca",
};

function ToolBadge({ part }: { part: Record<string, unknown> }) {
  const name = String(part["type"] ?? "").replace("tool-", "");
  const state = String(part["state"] ?? "");
  const done = state === "output-available";
  const label = TOOL_LABELS[name] ?? name;
  const out = part["output"] as
    { expression?: string; total?: number; detail?: string } | undefined;
  const Icon =
    name === "search_documents"
      ? BookOpen
      : name === "search_web"
        ? Globe
        : name === "roll_dice"
          ? Dices
          : Wrench;
  return (
    <div className="my-1.5 inline-flex items-center gap-2 rounded-full border border-border bg-card/80 px-3 py-1 text-xs text-muted-foreground animate-rise">
      {done ? (
        <Icon className="size-3.5 text-primary" />
      ) : (
        <Loader2 className="size-3.5 animate-spin text-primary" />
      )}
      {label}
      {done ? "" : "..."}
      {done && name === "roll_dice" && out?.total !== undefined && (
        <span className="text-foreground">
          {out.expression} = <b className="text-primary">{out.total}</b> {out.detail}
        </span>
      )}
    </div>
  );
}

export function ChatWindow({
  threadId,
  initialMessages,
  pendingMessage,
  lastUserAt,
  onPendingSent,
}: {
  threadId: string;
  initialMessages: UIMessage[];
  pendingMessage?: string | null;
  /** Quando a última mensagem salva é do usuário: a hora dela (ms). Serve para esperar a resposta por pouco tempo. */
  lastUserAt?: number | null;
  onPendingSent?: () => void;
}) {
  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        body: { threadId },
        headers: async () => {
          let { data } = await supabase.auth.getSession();
          const exp = data.session?.expires_at ?? 0;
          if (!data.session || exp * 1000 < Date.now() + 60_000) {
            const r = await supabase.auth.refreshSession();
            if (r.data.session) data = { session: r.data.session };
          }
          return data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {};
        },
      }),
    [threadId],
  );

  const { messages, sendMessage, status, stop, error, setMessages } = useChat({
    id: threadId,
    transport,
    messages: initialMessages,
  });

  const busy = status === "submitted" || status === "streaming";
  const scrollBox = useRef<HTMLDivElement>(null);
  /** Só acompanha o fim da conversa se o usuário já estiver lá embaixo (deixa rolar para cima em paz). */
  const stick = useRef(true);
  const sentPending = useRef(false);

  // Envia a mensagem pendente vinda da tela inicial
  useEffect(() => {
    if (pendingMessage && !sentPending.current) {
      sentPending.current = true;
      sendMessage({ text: pendingMessage });
      onPendingSent?.();
    }
  }, [pendingMessage, sendMessage, onPendingSent]);

  // Se a resposta ainda está sendo gerada no servidor (usuário saiu e voltou), busca por até 2 min.
  // Depois disso (ou se a IA falhou), para de esperar e deixa o usuário enviar de novo.
  const last = messages[messages.length - 1];
  const [gaveUp, setGaveUp] = useState(false);
  const recent = !!lastUserAt && Date.now() - lastUserAt < 120_000;
  const waiting = !busy && !pendingMessage && !error && !gaveUp && recent && last?.role === "user";
  useEffect(() => {
    if (!waiting) return;
    const stopAt = setTimeout(
      () => setGaveUp(true),
      Math.max(0, 120_000 - (Date.now() - (lastUserAt ?? 0))),
    );
    const t = setInterval(async () => {
      const { data: rows } = await supabase
        .from("messages")
        .select("id, role, content, sources")
        .eq("thread_id", threadId)
        .order("created_at", { ascending: true });
      if (rows && rows[rows.length - 1]?.role === "assistant") {
        setMessages(
          rows.map((r) => ({
            id: r.id,
            role: r.role as "user" | "assistant",
            parts: [{ type: "text" as const, text: r.content }],
            metadata: r.sources ?? undefined,
          })),
        );
      }
    }, 3000);
    return () => {
      clearInterval(t);
      clearTimeout(stopAt);
    };
  }, [waiting, threadId, setMessages, lastUserAt]);
  const unanswered = !busy && !waiting && !error && !pendingMessage && last?.role === "user";

  useEffect(() => {
    const el = scrollBox.current;
    if (!el) return;
    const onScroll = () => {
      stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    const el = scrollBox.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages, status]);
  // Ao enviar uma mensagem, volta a acompanhar o fim.
  const send = (text: string) => {
    stick.current = true;
    sendMessage({ text });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={scrollBox} className="scrollbar-thin-dark flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl space-y-7 px-4 py-8">
          {messages.length === 0 && !busy && (
            <p className="py-16 text-center text-sm text-muted-foreground">
              Envie uma mensagem para começar.
            </p>
          )}
          {messages.map((m) => (
            <div
              key={m.id}
              className={`animate-rise ${m.role === "user" ? "flex justify-end" : "flex justify-start gap-3"}`}
            >
              {m.role === "user" ? (
                <div className="max-w-[85%] rounded-2xl rounded-br-md border border-white/10 bg-secondary px-4 py-2.5 text-sm text-foreground shadow-sm">
                  {m.parts
                    .filter((p): p is { type: "text"; text: string } => p.type === "text")
                    .map((p, i) => (
                      <p key={i} className="whitespace-pre-wrap">
                        {p.text}
                      </p>
                    ))}
                </div>
              ) : (
                <>
                  <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10">
                    <Dices className="size-3.5 text-primary" />
                  </span>
                  <div className="min-w-0 max-w-[92%] text-sm leading-relaxed text-foreground">
                    <ToolGroup
                      parts={m.parts.filter(isToolPart) as unknown as Record<string, unknown>[]}
                      labels={TOOL_LABELS}
                      renderDetail={(p, i) => <ToolBadge key={i} part={p} />}
                    />
                    {m.parts.map((p, i) => {
                      if (p.type === "text") {
                        return (
                          <div
                            key={i}
                            className="prose prose-sm prose-invert max-w-none prose-headings:font-display prose-headings:tracking-wide prose-a:text-primary prose-strong:text-foreground prose-code:text-primary prose-li:marker:text-primary/70 prose-hr:border-border"
                          >
                            <ReactMarkdown>{p.text}</ReactMarkdown>
                          </div>
                        );
                      }
                      return null;
                    })}
                    {(() => {
                      const { citations, sheets } = collectExtras(
                        m.parts as unknown as Record<string, unknown>[],
                        m.metadata,
                      );
                      return (
                        <>
                          <SheetCards sheets={sheets} threadId={threadId} />
                          <CitationList citations={citations} />
                        </>
                      );
                    })()}
                  </div>
                </>
              )}
            </div>
          ))}
          {(status === "submitted" || waiting) && (
            <div className="flex items-center gap-3 text-sm text-muted-foreground animate-rise">
              <span className="flex size-7 items-center justify-center rounded-lg border border-primary/30 bg-primary/10">
                <Dices className="size-3.5 animate-spin text-primary [animation-duration:2s]" />
              </span>
              <span className="typing-dots flex items-center gap-1">
                <span />
                <span />
                <span />
              </span>
              <span className="text-xs">Consultando o grimório</span>
            </div>
          )}
          {unanswered && (
            <div className="rounded-lg border border-border bg-card px-4 py-2.5 text-sm text-muted-foreground">
              A IA não respondeu a esta mensagem.{" "}
              <button
                type="button"
                className="font-medium text-primary hover:underline"
                onClick={() => {
                  const text = last?.parts.find(
                    (p): p is { type: "text"; text: string } => p.type === "text",
                  )?.text;
                  if (text) send(text);
                }}
              >
                Enviar de novo
              </button>
            </div>
          )}
          {error && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
              Algo deu errado ao gerar a resposta. Tente enviar novamente.
              {error.message && (
                <span className="mt-1 block text-xs opacity-80">{error.message.slice(0, 600)}</span>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="bg-gradient-to-t from-background via-background/95 to-transparent px-4 pb-4 pt-2">
        <div className="mx-auto w-full max-w-3xl">
          <ChatComposer onSubmit={send} onStop={stop} busy={busy} />
        </div>
      </div>
    </div>
  );
}
