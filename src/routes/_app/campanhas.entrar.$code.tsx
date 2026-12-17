import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Crown, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_app/campanhas/entrar/$code")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Entrar na campanha — FichaMaker" },
      {
        name: "description",
        content: "Você foi convidado para uma campanha de RPG no FichaMaker.",
      },
    ],
  }),
  component: JoinCampaign,
});

function JoinCampaign() {
  const { code } = Route.useParams();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void supabase.rpc("join_campaign", { _code: code }).then(({ data, error }) => {
      if (error) setError(error.message);
      else navigate({ to: "/campanhas/$id", params: { id: data }, replace: true });
    });
  }, [code, navigate]);

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-sm text-muted-foreground">
      <Crown className="size-8 text-primary" />
      {error ? (
        <>
          <p className="text-destructive">{error}</p>
          <Link to="/campanhas" className="text-primary hover:underline">
            Ir para Campanhas
          </Link>
        </>
      ) : (
        <span className="flex items-center">
          <Loader2 className="mr-2 size-4 animate-spin text-primary" /> Entrando na campanha...
        </span>
      )}
    </div>
  );
}
