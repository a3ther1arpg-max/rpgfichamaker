import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Crown, Loader2, UserRound } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useProfile } from "@/hooks/use-profile";
import { useSession } from "@/hooks/use-session";
import { cardBg, sheetTheme, themeStyle } from "@/lib/themes";
import { ElementIcon } from "@/components/sheet/OrdemParts";
import type { Element } from "@/lib/ordem/types";

export const Route = createFileRoute("/_app/perfil/$id")({
  ssr: false,
  head: () => ({ meta: [{ title: "Perfil — FichaMaker" }] }),
  component: PublicProfile,
});

/** Perfil de outra pessoa (visível para quem joga na mesma campanha), com o tema que ela escolheu. */
function PublicProfile() {
  const { id } = Route.useParams();
  const { session } = useSession();
  const { data: p, isLoading } = useProfile(id);
  const theme = sheetTheme(p?.theme);
  const { data: shared = [] } = useQuery({
    queryKey: ["shared-campaigns", id],
    queryFn: async () => {
      const { data } = await supabase
        .from("campaign_members")
        .select("campaign_id, role, campaigns(name)")
        .eq("user_id", id);
      return (data ?? []) as unknown as {
        campaign_id: string;
        role: string;
        campaigns: { name: string } | null;
      }[];
    },
  });

  if (isLoading)
    return (
      <div className="flex flex-1 items-center justify-center">
        <Loader2 className="size-6 animate-spin text-primary" />
      </div>
    );
  if (!p)
    return (
      <div className="mx-auto max-w-md px-6 py-16 text-center text-sm text-muted-foreground">
        <UserRound className="mx-auto mb-3 size-8 text-primary" />
        Perfil não encontrado. Você só vê o perfil de quem joga numa campanha com você.
      </div>
    );

  return (
    <div className="scrollbar-thin-dark flex-1 overflow-y-auto" style={themeStyle(theme)}>
      <div className="relative h-48 overflow-hidden sm:h-60">
        {p.banner_url ? (
          <img src={p.banner_url} alt="" className="size-full object-cover" />
        ) : (
          <div
            className="size-full"
            style={
              theme
                ? cardBg(theme)
                : {
                    backgroundImage:
                      "radial-gradient(circle at 25% 30%, oklch(0.42 0.17 22 / 0.55), transparent 55%), linear-gradient(135deg, oklch(0.18 0.02 22), oklch(0.09 0 0))",
                  }
            }
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/30 to-transparent" />
        <button
          type="button"
          onClick={() => history.back()}
          className="absolute left-4 top-4 flex items-center gap-1 rounded-lg border border-white/15 bg-black/50 px-3 py-1.5 text-xs text-foreground backdrop-blur"
        >
          <ArrowLeft className="size-3.5" /> Voltar
        </button>
      </div>
      <div className="relative z-10 mx-auto -mt-16 max-w-3xl px-4 pb-12 sm:px-6">
        <div className="flex flex-wrap items-end gap-5">
          <div className="size-32 shrink-0 overflow-hidden rounded-2xl border-4 border-background bg-gradient-to-br from-primary/30 via-card to-card shadow-[0_0_30px_-8px_var(--crimson-glow)]">
            {p.avatar_url ? (
              <img src={p.avatar_url} alt="" className="size-full object-cover" />
            ) : (
              <span className="flex size-full items-center justify-center font-logo text-5xl font-black text-foreground/80">
                {(p.display_name ?? "?").slice(0, 1).toUpperCase()}
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1 pb-2">
            <h1 className="flex items-center gap-2 truncate font-display text-3xl font-bold tracking-wide text-foreground">
              {theme && <ElementIcon element={theme.key as Element} className="size-6" />}
              {p.display_name ?? "Jogador"}
            </h1>
            {theme && (
              <p className="text-sm" style={{ color: theme.accent }}>
                {theme.label}
              </p>
            )}
          </div>
          {session?.user.id === id && (
            <Link
              to="/perfil"
              className="mb-2 rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground"
            >
              Editar meu perfil
            </Link>
          )}
        </div>
        <div className="mt-6 animate-rise rounded-2xl border border-border bg-card/50 p-5">
          {p.bio ? (
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/85">
              {p.bio}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">Sem bio.</p>
          )}
        </div>
        {shared.length > 0 && (
          <div className="mt-6">
            <h2 className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-foreground">
              Campanhas
            </h2>
            <div className="flex flex-wrap gap-2">
              {shared.map((c) => (
                <Link
                  key={c.campaign_id}
                  to="/campanhas/$id"
                  params={{ id: c.campaign_id }}
                  className="flex items-center gap-1.5 rounded-full border border-white/10 bg-card/60 px-3 py-1 text-xs text-foreground hover:border-primary/50"
                >
                  {c.role === "gm" && <Crown className="size-3 text-primary" />}{" "}
                  {c.campaigns?.name ?? "Campanha"}
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
