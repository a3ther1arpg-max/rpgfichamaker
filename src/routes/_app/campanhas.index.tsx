import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Copy,
  Crown,
  ImagePlus,
  KeyRound,
  Loader2,
  Plus,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/use-session";
import { CampaignForm, SYSTEM_NAMES, missingTable } from "@/components/campaign/shared";

export const Route = createFileRoute("/_app/campanhas/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Campanhas — FichaMaker" },
      {
        name: "description",
        content: "Suas mesas de RPG: jogadores, fichas e o Escudo do Mestre em tempo real.",
      },
    ],
  }),
  component: CampanhasPage,
});

function CampanhasPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { session } = useSession();
  const me = session?.user.id;
  const [creating, setCreating] = useState(false);
  const [code, setCode] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [copied, setCopied] = useState(false);

  const { data, error, isLoading } = useQuery({
    queryKey: ["campaigns"],
    queryFn: async () => {
      const { data: campaigns, error } = await supabase
        .from("campaigns")
        .select("*")
        .order("updated_at", { ascending: false });
      if (error) throw error;
      const { data: members } = await supabase
        .from("campaign_members")
        .select("campaign_id, user_id, role, character_id");
      return { campaigns: campaigns ?? [], members: members ?? [] };
    },
  });
  const { data: playerCode } = useQuery({
    queryKey: ["player-code"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_player_code");
      if (error) throw error;
      return data;
    },
    retry: false,
  });

  async function join(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim()) return;
    setJoining(true);
    setJoinError(null);
    const { data: id, error } = await supabase.rpc("join_campaign", {
      _code: code.trim().split("/").pop()!,
    });
    setJoining(false);
    if (error) return setJoinError(error.message);
    qc.invalidateQueries({ queryKey: ["campaigns"] });
    navigate({ to: "/campanhas/$id", params: { id } });
  }

  const campaigns = data?.campaigns ?? [];
  const mine = campaigns.filter((c) => c.owner_id === me);
  const playing = campaigns.filter((c) => c.owner_id !== me);
  const countPlayers = (id: string) =>
    (data?.members ?? []).filter((m) => m.campaign_id === id && m.role === "player").length;

  if (error && missingTable(error)) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-16 text-center">
        <Crown className="mx-auto size-10 text-primary" />
        <h1 className="mt-4 font-display text-2xl font-bold text-foreground">
          Campanhas ainda não ativadas
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Falta criar as tabelas no banco: abra o Supabase → SQL Editor, cole o conteúdo do arquivo{" "}
          <code className="text-primary">supabase/campanhas.sql</code> do projeto e clique em Run.
        </p>
      </div>
    );
  }

  const card = (c: (typeof campaigns)[number], i: number) => (
    <Link
      key={c.id}
      to="/campanhas/$id"
      params={{ id: c.id }}
      style={{ animationDelay: `${Math.min(i, 10) * 45}ms` }}
      className="group relative block animate-rise overflow-hidden rounded-2xl border border-border bg-card transition-all duration-300 hover:-translate-y-1 hover:border-primary/50 hover:shadow-[0_18px_50px_-20px_oklch(0.56_0.2_22/0.6)]"
    >
      <div className="relative aspect-[16/9] overflow-hidden">
        {c.cover_url ? (
          <img
            src={c.cover_url}
            alt=""
            className="size-full object-cover transition-transform duration-700 group-hover:scale-105"
            loading="lazy"
          />
        ) : (
          <div className="size-full bg-[radial-gradient(circle_at_30%_20%,oklch(0.4_0.16_22/0.6),transparent_60%),linear-gradient(135deg,oklch(0.18_0.02_22),oklch(0.1_0_0))]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[oklch(0.1_0_0)] via-[oklch(0.1_0_0/0.4)] to-transparent" />
        <span className="absolute left-3 top-3 rounded-full border border-white/15 bg-black/50 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-foreground/90 backdrop-blur">
          {SYSTEM_NAMES[c.system] ?? c.system}
        </span>
        {c.owner_id === me && (
          <span className="absolute right-3 top-3 flex items-center gap-1 rounded-full border border-primary/40 bg-primary/25 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-foreground backdrop-blur">
            <Crown className="size-3" /> Mestre
          </span>
        )}
        <div className="absolute inset-x-0 bottom-0 p-4">
          <h3 className="font-display text-xl font-bold tracking-wide text-foreground drop-shadow">
            {c.name}
          </h3>
        </div>
      </div>
      <div className="space-y-2 px-4 pb-4 pt-1">
        <p className="line-clamp-2 min-h-[2.5rem] text-sm text-muted-foreground">
          {c.description || "Sem descrição."}
        </p>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <Users className="size-3.5 text-primary" /> {countPlayers(c.id)} jogador(es)
          </span>
        </div>
      </div>
    </Link>
  );

  return (
    <div className="scrollbar-thin-dark flex-1 overflow-y-auto">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <header className="mb-8 flex flex-wrap items-end gap-4">
          <div className="flex-1">
            <h1 className="flex items-center gap-3 font-display text-3xl font-bold tracking-wide text-foreground">
              <Crown className="size-7 text-primary" /> Campanhas
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Reúna seus jogadores, vincule as fichas e conduza a sessão pelo Escudo do Mestre.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-[0_0_24px_-6px_oklch(0.56_0.2_22)] transition-all hover:brightness-110"
          >
            <Plus className="size-4" /> Nova campanha
          </button>
        </header>

        <div className="mb-8 grid gap-3 md:grid-cols-2">
          <form
            onSubmit={join}
            className="glass flex items-center gap-3 rounded-2xl border border-border p-4"
          >
            <KeyRound className="size-5 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Entrar numa campanha
              </div>
              <input
                className="w-full bg-transparent py-1 text-sm uppercase tracking-widest text-foreground placeholder:normal-case placeholder:tracking-normal placeholder:text-muted-foreground/60 focus:outline-none"
                placeholder="Código ou link do convite"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
              {joinError && <p className="text-xs text-destructive">{joinError}</p>}
            </div>
            <button
              type="submit"
              disabled={joining}
              className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm font-semibold text-foreground hover:bg-primary/20"
            >
              {joining ? <Loader2 className="size-4 animate-spin" /> : "Entrar"}
            </button>
          </form>
          <div className="glass flex items-center gap-3 rounded-2xl border border-border p-4">
            <Sparkles className="size-5 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Seu código de jogador
              </div>
              <div className="font-display text-xl font-bold tracking-[0.3em] text-foreground">
                {playerCode ?? "······"}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Passe ao mestre para ele te convidar.
              </p>
            </div>
            <button
              type="button"
              disabled={!playerCode}
              onClick={() => {
                void navigator.clipboard.writeText(playerCode ?? "");
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="rounded-lg border border-white/10 p-2 text-muted-foreground hover:text-foreground"
              aria-label="Copiar código"
            >
              {copied ? <Check className="size-4 text-primary" /> : <Copy className="size-4" />}
            </button>
          </div>
        </div>

        {isLoading && (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="aspect-[4/3] animate-pulse rounded-2xl border border-border bg-card/40"
              />
            ))}
          </div>
        )}

        {!isLoading && campaigns.length === 0 && (
          <div className="rounded-2xl border border-dashed border-white/15 px-6 py-16 text-center">
            <Crown className="mx-auto size-10 text-primary/70" />
            <p className="mt-3 text-sm text-muted-foreground">
              Nenhuma campanha ainda. Crie a sua ou entre com o código do mestre.
            </p>
          </div>
        )}

        {mine.length > 0 && (
          <section className="mb-10">
            <h2 className="mb-4 flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-foreground">
              Mestrando{" "}
              <span className="h-px flex-1 bg-gradient-to-r from-primary/40 to-transparent" />
            </h2>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{mine.map(card)}</div>
          </section>
        )}
        {playing.length > 0 && (
          <section>
            <h2 className="mb-4 flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-foreground">
              Jogando{" "}
              <span className="h-px flex-1 bg-gradient-to-r from-primary/40 to-transparent" />
            </h2>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{playing.map(card)}</div>
          </section>
        )}

        {creating && (
          <CampaignForm
            onClose={() => setCreating(false)}
            onSaved={(id) => {
              qc.invalidateQueries({ queryKey: ["campaigns"] });
              navigate({ to: "/campanhas/$id", params: { id } });
            }}
          />
        )}
      </div>
    </div>
  );
}
