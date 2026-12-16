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
        <div className="mb-10 text-center animate-rise">
          <span className="mx-auto mb-6 flex size-14 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 shadow-[0_0_40px_-8px_var(--crimson-glow)]">
            <Dices className="size-7 text-primary" />
          </span>
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.3em] text-primary/80">Mestre de RPG com IA</p>
          <h1 className="font-display text-3xl font-bold text-foreground md:text-5xl">O que vamos criar hoje?</h1>
          <p className="mx-auto mt-4 max-w-md text-sm text-muted-foreground md:text-base">
            Fichas, NPCs, criaturas e regras — com base nos seus livros, nas suas fichas e na internet.
          </p>
        </div>
        <ChatComposer onSubmit={start} disabled={busy} />
        <div className="mt-6 grid gap-2 sm:grid-cols-2">
          {SUGGESTIONS.map((s, i) => (
            <button
              key={s}
              onClick={() => start(s)}
              disabled={busy}
              style={{ animationDelay: `${120 + i * 60}ms` }}
              className="animate-rise rounded-xl border border-border bg-card/60 p-3.5 text-left text-sm text-muted-foreground hover-crimson hover:-translate-y-0.5 hover:text-foreground"
            >
              {s}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
