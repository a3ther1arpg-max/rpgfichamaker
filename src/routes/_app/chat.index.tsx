import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BookOpen, Dices, ScrollText, Skull, UserPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { normalizeSheet } from "@/lib/sheets";
import { CharacterAvatar } from "@/components/sheet/CharacterAvatar";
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
  { icon: UserPlus, title: "Criar personagem", text: "Crie um NPC de suporte NEX 50% para Ordem Paranormal, focado em proteger o grupo" },
  { icon: Skull, title: "Ameaça para a sessão", text: "Preciso de um vilão para campanha de horror cósmico focado em controle" },
  { icon: BookOpen, title: "Tirar dúvida de regra", text: "Como funcionam os rituais de 2º círculo em Ordem Paranormal?" },
  { icon: Dices, title: "Rolar dados", text: "Role 3d6+2 para mim" },
];

export const PENDING_KEY = "fichamaker:pending-message";

function ChatHome() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const createThreadFn = useServerFn(createThread);
  const [busy, setBusy] = useState(false);
  const { data: recent = [] } = useQuery({
    queryKey: ["recent-sheets"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      const { data } = await supabase
        .from("characters")
        .select("id, name, data")
        .eq("user_id", u.user?.id ?? "")
        .order("updated_at", { ascending: false })
        .limit(6);
      return (data ?? []).map((r) => ({ id: r.id, name: r.name, image: normalizeSheet(r.data).image }));
    },
  });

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
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          {SUGGESTIONS.map((sg, i) => (
            <button
              key={sg.title}
              onClick={() => start(sg.text)}
              disabled={busy}
              style={{ animationDelay: `${120 + i * 60}ms` }}
              className="group flex animate-rise items-start gap-3 rounded-2xl border border-border bg-card/60 p-4 text-left hover-crimson hover:-translate-y-0.5"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] transition-colors group-hover:border-primary/40 group-hover:bg-primary/10">
                <sg.icon className="size-4 text-foreground transition-colors group-hover:text-primary" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-foreground">{sg.title}</span>
                <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{sg.text}</span>
              </span>
            </button>
          ))}
        </div>

        {recent.length > 0 && (
          <div className="mt-10 animate-rise [animation-delay:300ms]">
            <div className="mb-3 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              <ScrollText className="size-3.5 text-primary" /> Conversar sobre uma ficha
              <span className="h-px flex-1 bg-border" />
            </div>
            <div className="flex flex-wrap gap-2">
              {recent.map((r) => (
                <button
                  key={r.id}
                  onClick={() => start(`Resume a ficha do ${r.name} e me diga pontos fortes, fracos e sugestões de evolução.`)}
                  disabled={busy}
                  className="flex items-center gap-2 rounded-full border border-border bg-card/60 py-1 pl-1 pr-3 text-sm text-foreground transition-colors hover:border-primary/50"
                >
                  <CharacterAvatar name={r.name} image={r.image} className="size-7 rounded-full" />
                  {r.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
