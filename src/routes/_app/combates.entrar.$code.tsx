import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { joinCombat } from "@/lib/combat-room.functions";

export const Route = createFileRoute("/_app/combates/entrar/$code")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Entrar no combate — FichaMaker" },
      { name: "description", content: "Convite para uma sala de combate narrada pela IA." },
      { property: "og:title", content: "Entrar no combate — FichaMaker" },
      { property: "og:description", content: "Você foi convidado para um combate de RPG narrado pela IA." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: JoinPage,
});

function JoinPage() {
  const { code } = Route.useParams();
  const navigate = useNavigate();
  const join = useServerFn(joinCombat);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    join({ data: { code } })
      .then(({ id }) => navigate({ to: "/combates/$id", params: { id }, replace: true }))
      .catch((e: Error) => setError(e.message));
  }, [code, join, navigate]);

  return (
    <div className="flex flex-1 items-center justify-center p-8 text-sm text-muted-foreground">
      {error ? <p className="text-destructive">{error}</p> : <><Loader2 className="mr-2 size-4 animate-spin text-primary" /> Entrando na sala...</>}
    </div>
  );
}
