import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Dices } from "lucide-react";
import { createThread } from "@/lib/threads.functions";
import { ChatComposer } from "@/components/chat/ChatComposer";

export const Route = createFileRoute("/_app/chat/")({
  head: () => ({
    meta: [
      { title: "FichaMaker — IA para RPG de mesa" },
      { name: "description", content: "Crie fichas, NPCs e consulte regras de Ordem Paranormal, Tormenta20 e qualquer RPG com IA." },
      { property: "og:title", content: "FichaMaker — IA para RPG de mesa" },
      { property: "og:description", content: "Crie fichas, NPCs e consulte regras de qualquer RPG com IA." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ChatHome,
});

const SUGGESTIONS = [
  "Crie um NPC de suporte NEX 50% para Ordem Paranormal, focado em proteger o grupo",
  "Crie um guerreiro nível 8 de Tormenta20 especializado em tanque",
  "Preciso de um vilão para campanha de horror cósmico focado em controle",
  "Role 3d6+2 para mim",
];

export const PENDING_KEY = "fichamaker:pending-message";

function ChatHome() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const createThreadFn = useServerFn(createThread);
  const [busy, setBusy] = useState(false);

  async function start(text: string) {
    if (busy || !text.trim()) return;
    setBusy(true);
    try {
      const thread = await createThreadFn({ data: { title: text.slice(0, 60) } });
      sessionStorage.setItem(PENDING_KEY, JSON.stringify({ threadId: thread.id, text }));
      await queryClient.invalidateQueries({ queryKey: ["threads"] });
      navigate({ to: "/chat/$threadId", params: { threadId: thread.id } });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-10">
      <div className="w-full max-w-2xl">
        <div className="mb-8 text-center">
          <Dices className="mx-auto mb-4 size-12 text-primary" />
          <h1 className="font-display text-3xl font-bold text-glow-crimson text-foreground md:text-4xl">
            O que vamos criar hoje?
          </h1>
          <p className="mt-3 text-muted-foreground">
            Fichas, NPCs, criaturas e regras — baseados nos seus livros e na internet.
          </p>
        </div>
        <ChatComposer onSubmit={start} disabled={busy} />
        <div className="mt-6 grid gap-2 sm:grid-cols-2">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              onClick={() => start(s)}
              disabled={busy}
              className="rounded-xl border border-border bg-card p-3 text-left text-sm text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
            >
              {s}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
