import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { cardBg, sheetTheme } from "@/lib/themes";
import { nexLevel } from "@/lib/sheets";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  Dices,
  Eye,
  EyeOff,
  NotebookPen,
  Network,
  Link2,
  Loader2,
  LogOut,
  Pencil,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/use-session";
import { normalizeSheet, type Sheet } from "@/lib/sheets";
import { GmShield } from "@/components/campaign/GmShield";
import { CampaignNotes } from "@/components/campaign/CampaignNotes";
import { CampaignBoards } from "@/components/campaign/MindMap";
import { CampaignRolls } from "@/components/campaign/CampaignRolls";
import {
  CampaignForm,
  MiniBar,
  SYSTEM_NAMES,
  missingTable,
  type CampaignCharacter,
} from "@/components/campaign/shared";

export const Route = createFileRoute("/_app/campanhas/$id")({
  ssr: false,
  head: () => ({ meta: [{ title: "Campanha — FichaMaker" }] }),
  component: CampaignPage,
});

function CampaignPage() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { session } = useSession();
  const me = session?.user.id;
  const [tab, setTab] = useState<"mesa" | "notas" | "mapa" | "rolagens" | "escudo">("mesa");
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [inviteCode, setInviteCode] = useState("");
  const [inviteMsg, setInviteMsg] = useState<string | null>(null);

  const { data, error, isLoading } = useQuery({
    queryKey: ["campaign", id],
    queryFn: async () => {
      const { data: campaign, error } = await supabase
        .from("campaigns")
        .select("*")
        .eq("id", id)
        .single();
      if (error) throw error;
      const { data: members } = await supabase
        .from("campaign_members")
        .select("*")
        .eq("campaign_id", id)
        .order("joined_at");
      const ids = (members ?? []).map((m) => m.character_id).filter((x): x is string => !!x);
      const { data: chars } = ids.length
        ? await supabase.from("characters").select("id, user_id, name, data").in("id", ids)
        : { data: [] };
      const characters: CampaignCharacter[] = (chars ?? []).map((c) => ({
        id: c.id,
        user_id: c.user_id,
        name: c.name,
        sheet: normalizeSheet(c.data),
      }));
      return { campaign, members: members ?? [], characters };
    },
  });

  // Tempo real: membros, campanha e fichas vinculadas
  useEffect(() => {
    const refresh = () => qc.invalidateQueries({ queryKey: ["campaign", id] });
    const ch = supabase
      .channel(`campaign-${id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "campaign_members", filter: `campaign_id=eq.${id}` },
        refresh,
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "campaigns", filter: `id=eq.${id}` },
        refresh,
      )
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "characters" }, (p) => {
        const cid = (p.new as { id?: string }).id;
        if (cid && data?.characters.some((c) => c.id === cid)) refresh();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [id, qc, data?.characters]);

  const { data: pendingInvites = [], refetch: refetchInvites } = useQuery({
    queryKey: ["pending-invites", id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("campaign_pending_invites", { _campaign: id });
      return error ? [] : (data ?? []);
    },
  });
  async function cancelInvite(inviteId: string) {
    await supabase.from("campaign_invites").delete().eq("id", inviteId);
    void refetchInvites();
  }

  const { data: mySheets = [] } = useQuery({
    queryKey: ["my-sheets-min"],
    queryFn: async () => {
      const { data } = await supabase
        .from("characters")
        .select("id, name, system, kind")
        .eq("user_id", me ?? "")
        .neq("kind", "creature")
        .order("updated_at", { ascending: false });
      return data ?? [];
    },
    enabled: !!me,
  });

  if (isLoading)
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="size-6 animate-spin text-primary" />
      </div>
    );
  if (error || !data)
    return (
      <div className="mx-auto max-w-xl px-6 py-16 text-center text-sm text-muted-foreground">
        {missingTable(error)
          ? "Rode o arquivo supabase/campanhas.sql no Supabase para ativar as campanhas."
          : "Campanha não encontrada ou você não participa dela."}
        <div className="mt-4">
          <Link to="/campanhas" className="text-primary hover:underline">
            Voltar
          </Link>
        </div>
      </div>
    );

  const { campaign, members, characters } = data;
  const isGm = campaign.owner_id === me || members.some((m) => m.user_id === me && m.role === "gm");
  const myMember = members.find((m) => m.user_id === me);
  const link =
    typeof window !== "undefined"
      ? `${window.location.origin}/campanhas/entrar/${campaign.invite_code}`
      : "";
  const copy = (t: string, k: string) => {
    void navigator.clipboard.writeText(t);
    setCopied(k);
    setTimeout(() => setCopied(null), 1500);
  };

  async function linkCharacter(characterId: string | null) {
    await supabase
      .from("campaign_members")
      .update({ character_id: characterId })
      .eq("campaign_id", id)
      .eq("user_id", me ?? "");
    qc.invalidateQueries({ queryKey: ["campaign", id] });
  }
  async function invite(e: React.FormEvent) {
    e.preventDefault();
    if (!inviteCode.trim()) return;
    const { data: name, error } = await supabase.rpc("invite_player", {
      _campaign: id,
      _player_code: inviteCode.trim(),
    });
    setInviteMsg(
      error
        ? error.message
        : `Convite enviado para ${name}. Ele aparece nas notificações para aceitar ou recusar.`,
    );
    if (!error) {
      setInviteCode("");
      void refetchInvites();
    }
    qc.invalidateQueries({ queryKey: ["campaign", id] });
  }
  async function removeMember(uid: string) {
    if (!confirm(uid === me ? "Sair desta campanha?" : "Remover este jogador da campanha?")) return;
    await supabase.from("campaign_members").delete().eq("campaign_id", id).eq("user_id", uid);
    if (uid === me) navigate({ to: "/campanhas" });
    else qc.invalidateQueries({ queryKey: ["campaign", id] });
  }
  async function toggleHidden() {
    const { error } = await supabase
      .from("campaigns")
      .update({ hide_players: !campaign.hide_players })
      .eq("id", id);
    if (error)
      alert(
        /hide_players/.test(error.message)
          ? "Rode o arquivo supabase/campanha-notas-mapa.sql no Supabase para ativar esta opção."
          : error.message,
      );
    qc.invalidateQueries({ queryKey: ["campaign", id] });
  }
  async function deleteCampaign() {
    if (!confirm(`Excluir a campanha "${campaign.name}"? Isso não apaga as fichas dos jogadores.`))
      return;
    await supabase.from("campaigns").delete().eq("id", id);
    qc.invalidateQueries({ queryKey: ["campaigns"] });
    navigate({ to: "/campanhas" });
  }

  return (
    <div className="scrollbar-thin-dark min-h-0 flex-1 overflow-y-auto">
      {/* Capa */}
      <div className="relative h-56 overflow-hidden sm:h-72">
        {campaign.cover_url ? (
          <img
            src={campaign.cover_url}
            alt=""
            className="size-full scale-105 object-cover animate-[fm-rise_1.2s_ease-out]"
          />
        ) : (
          <div className="size-full bg-[radial-gradient(circle_at_25%_30%,oklch(0.42_0.17_22/0.55),transparent_55%),linear-gradient(135deg,oklch(0.18_0.02_22),oklch(0.09_0_0))]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/60 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 mx-auto flex max-w-6xl flex-wrap items-end gap-4 px-4 pb-5 sm:px-6">
          <div className="min-w-0 flex-1">
            <Link
              to="/campanhas"
              className="mb-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="size-3.5" /> Campanhas
            </Link>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-white/15 bg-black/50 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-foreground/90 backdrop-blur">
                {SYSTEM_NAMES[campaign.system] ?? campaign.system}
              </span>
              {isGm && (
                <span className="flex items-center gap-1 rounded-full border border-primary/40 bg-primary/25 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-foreground">
                  <Crown className="size-3" /> Você é o mestre
                </span>
              )}
            </div>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-wide text-foreground drop-shadow sm:text-4xl">
              {campaign.name}
            </h1>
          </div>
          {isGm && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-xs font-semibold text-foreground backdrop-blur hover:border-primary/50"
              >
                <Pencil className="size-3.5" /> Editar
              </button>
              <button
                type="button"
                onClick={deleteCampaign}
                className="rounded-lg border border-white/15 bg-black/40 p-2 text-muted-foreground backdrop-blur hover:text-destructive"
                aria-label="Excluir campanha"
              >
                <Trash2 className="size-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <div className="scrollbar-thin-dark mb-6 flex gap-1 overflow-x-auto border-b border-border">
          {(
            [
              ["mesa", "Mesa", Users, false],
              ["notas", "Notas", NotebookPen, true],
              ["mapa", "Mapa mental", Network, true],
              ["rolagens", "Rolagens", Dices, true],
              ["escudo", "Escudo do Mestre", Shield, true],
            ] as const
          )
            .filter(([, , , gmOnly]) => isGm || !gmOnly)
            .map(([k, l, Icon]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={`relative flex shrink-0 items-center gap-2 px-4 py-2.5 text-sm font-semibold transition-colors ${tab === k ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                <Icon className={`size-4 ${tab === k ? "text-primary" : ""}`} /> {l}
                {tab === k && (
                  <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-primary shadow-[0_0_10px_oklch(0.56_0.2_22)]" />
                )}
              </button>
            ))}
        </div>

        {tab === "notas" && isGm ? (
          <CampaignNotes campaignId={id} isGm={isGm} />
        ) : tab === "mapa" && isGm ? (
          <CampaignBoards campaignId={id} isGm={isGm} />
        ) : tab === "rolagens" && isGm ? (
          <CampaignRolls campaignId={id} characters={characters} members={members} />
        ) : tab === "escudo" && isGm ? (
          <GmShield campaignId={id} characters={characters} />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
            <div className="space-y-6">
              {campaign.description && (
                <section className="animate-rise rounded-2xl border border-border bg-card/50 p-5">
                  <h2 className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-muted-foreground">
                    Sobre a campanha
                  </h2>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/85">
                    {campaign.description}
                  </p>
                </section>
              )}

              <section>
                <h2 className="mb-3 flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-foreground">
                  Personagens{" "}
                  <span className="h-px flex-1 bg-gradient-to-r from-primary/40 to-transparent" />
                  {isGm && (
                    <button
                      type="button"
                      onClick={() => void toggleHidden()}
                      title={
                        campaign.hide_players
                          ? "Os jogadores só veem o próprio personagem"
                          : "Os jogadores veem uns aos outros"
                      }
                      className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[10px] font-semibold normal-case tracking-normal ${campaign.hide_players ? "border-primary/50 bg-primary/15 text-foreground" : "border-white/10 text-muted-foreground hover:text-foreground"}`}
                    >
                      {campaign.hide_players ? (
                        <EyeOff className="size-3.5" />
                      ) : (
                        <Eye className="size-3.5" />
                      )}
                      {campaign.hide_players
                        ? "Escondidos dos jogadores"
                        : "Visíveis aos jogadores"}
                    </button>
                  )}
                </h2>
                {!isGm && campaign.hide_players && (
                  <p className="mb-3 text-xs text-muted-foreground">
                    O mestre deixou os outros jogadores e personagens ocultos.
                  </p>
                )}
                <div className="grid gap-4 sm:grid-cols-2">
                  {members
                    .filter((m) => m.role === "player")
                    .map((m, i) => {
                      const c = characters.find((x) => x.id === m.character_id);
                      const s = c?.sheet;
                      const canOpen = !!c && (isGm || c.user_id === me);
                      const theme = sheetTheme(s?.theme);
                      const sub = s
                        ? [
                            s.className,
                            s.system === "ordem"
                              ? s.useLevel
                                ? `Nível ${nexLevel(s.level)}`
                                : `NEX ${s.level}%`
                              : `Nível ${s.level}`,
                          ]
                            .filter(Boolean)
                            .join(" · ")
                        : "Sem ficha vinculada";
                      const body = (
                        <>
                          <div className="relative size-28 shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-primary/25 via-card to-card ring-1 ring-white/10 sm:size-32">
                            {s?.image ? (
                              <img
                                src={s.image}
                                alt=""
                                loading="lazy"
                                className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
                              />
                            ) : (
                              <span className="flex size-full items-center justify-center font-logo text-4xl font-black text-foreground/70">
                                {(c?.name ?? m.display_name ?? "?").slice(0, 1).toUpperCase()}
                              </span>
                            )}
                          </div>
                          <div className="flex min-w-0 flex-1 flex-col py-1">
                            <div className="truncate font-display text-xl font-bold text-foreground">
                              {c?.name ?? "—"}
                            </div>
                            <div
                              className="truncate text-sm font-medium"
                              style={{ color: theme?.accent ?? "var(--primary)" }}
                            >
                              {sub}
                            </div>
                            {isGm && s && (
                              <div className="mt-2 space-y-1">
                                <MiniBar label="PV" pool={s.pv} color="oklch(0.56 0.2 22)" />
                                {s.san && (
                                  <MiniBar label="SAN" pool={s.san} color="oklch(0.5 0.16 300)" />
                                )}
                                {s.pe && (
                                  <MiniBar label="PE" pool={s.pe} color="oklch(0.66 0.15 65)" />
                                )}
                                {s.pm && !s.pe && (
                                  <MiniBar label="PM" pool={s.pm} color="oklch(0.6 0.14 240)" />
                                )}
                              </div>
                            )}
                            <div className="mt-auto pt-2 text-xs text-muted-foreground/70">
                              {m.display_name ?? "Jogador"}
                            </div>
                          </div>
                        </>
                      );
                      return (
                        <div
                          key={m.user_id}
                          style={{
                            animationDelay: `${i * 50}ms`,
                            ...(theme ? { ...cardBg(theme), borderColor: theme.accent } : {}),
                          }}
                          className="group relative animate-rise overflow-hidden rounded-2xl border border-border bg-card/60 transition-all duration-200 hover:-translate-y-0.5 hover:border-white/25 hover:shadow-[0_14px_40px_-18px_var(--crimson-glow)]"
                        >
                          {canOpen ? (
                            <Link
                              to="/fichas/$id"
                              params={{ id: c!.id }}
                              className="flex gap-4 p-3"
                              title="Abrir ficha"
                            >
                              {body}
                            </Link>
                          ) : (
                            <div className="flex gap-4 p-3">{body}</div>
                          )}
                          {(isGm || m.user_id === me) && (
                            <button
                              type="button"
                              onClick={() => removeMember(m.user_id)}
                              title={m.user_id === me ? "Sair da campanha" : "Remover da campanha"}
                              className="absolute right-2 top-2 rounded-md bg-black/40 p-1.5 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100"
                            >
                              {m.user_id === me ? (
                                <LogOut className="size-3.5" />
                              ) : (
                                <Trash2 className="size-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  {members.filter((m) => m.role === "player").length === 0 && (
                    <p className="col-span-full rounded-2xl border border-dashed border-white/15 px-6 py-10 text-center text-sm text-muted-foreground">
                      Nenhum jogador ainda. Envie o link ou o código ao lado.
                    </p>
                  )}
                </div>
              </section>
            </div>

            <aside className="space-y-4">
              {myMember?.role === "player" && (
                <section className="animate-rise rounded-2xl border border-primary/30 bg-primary/[0.05] p-4">
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-foreground">
                    Seu personagem
                  </h3>
                  <select
                    className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-foreground focus:border-primary/50 focus:outline-none [&>option]:bg-card"
                    value={myMember.character_id ?? ""}
                    onChange={(e) => void linkCharacter(e.target.value || null)}
                  >
                    <option value="">— Escolha uma ficha sua —</option>
                    {mySheets.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    O mestre verá sua ficha e poderá ajustar PV, PE e Sanidade durante a sessão.
                  </p>
                </section>
              )}

              <section className="rounded-2xl border border-border bg-card/50 p-4">
                <h3 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-foreground">
                  <Link2 className="size-3.5 text-primary" /> Convite
                </h3>
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => copy(link, "link")}
                    className="flex w-full items-center gap-2 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-left text-xs text-muted-foreground hover:border-primary/40 hover:text-foreground"
                  >
                    <span className="min-w-0 flex-1 truncate">{link}</span>
                    {copied === "link" ? (
                      <Check className="size-3.5 text-primary" />
                    ) : (
                      <Copy className="size-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => copy(campaign.invite_code ?? "", "code")}
                    className="flex w-full items-center gap-2 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-left hover:border-primary/40"
                  >
                    <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      Código
                    </span>
                    <span className="flex-1 font-display text-lg font-bold tracking-[0.3em] text-foreground">
                      {campaign.invite_code}
                    </span>
                    {copied === "code" ? (
                      <Check className="size-3.5 text-primary" />
                    ) : (
                      <Copy className="size-3.5 text-muted-foreground" />
                    )}
                  </button>
                </div>
                {isGm && (
                  <form onSubmit={invite} className="mt-3">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Convidar pelo código de jogador
                    </div>
                    <div className="mt-1 flex gap-2">
                      <input
                        className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm uppercase tracking-widest text-foreground focus:border-primary/50 focus:outline-none"
                        value={inviteCode}
                        onChange={(e) => setInviteCode(e.target.value)}
                        placeholder="ABC123"
                      />
                      <button
                        type="submit"
                        className="rounded-lg border border-primary/40 bg-primary/10 px-3 text-foreground hover:bg-primary/20"
                        aria-label="Convidar"
                      >
                        <UserPlus className="size-4" />
                      </button>
                    </div>
                    {inviteMsg && <p className="mt-1 text-xs text-muted-foreground">{inviteMsg}</p>}
                    {pendingInvites.length > 0 && (
                      <div className="mt-3 space-y-1">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Aguardando resposta
                        </div>
                        {pendingInvites.map((inv) => (
                          <div
                            key={inv.id}
                            className="flex items-center justify-between rounded-md border border-white/10 bg-black/20 px-2 py-1 text-xs"
                          >
                            <span className="text-foreground">{inv.user_name ?? "Jogador"}</span>
                            <button
                              type="button"
                              onClick={() => void cancelInvite(inv.id)}
                              className="text-muted-foreground hover:text-destructive"
                            >
                              Cancelar
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </form>
                )}
              </section>

              <section className="rounded-2xl border border-border bg-card/50 p-4">
                <h3 className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-foreground">
                  Mesa
                </h3>
                <ul className="space-y-1.5 text-sm">
                  {members.map((m) => (
                    <li key={m.user_id} className="flex items-center gap-2">
                      {m.role === "gm" ? (
                        <Crown className="size-3.5 text-primary" />
                      ) : (
                        <Users className="size-3.5 text-muted-foreground" />
                      )}
                      <Link
                        to="/perfil/$id"
                        params={{ id: m.user_id }}
                        className="text-foreground hover:text-primary hover:underline"
                      >
                        {m.display_name ?? "Jogador"}
                      </Link>
                      {m.user_id === me && (
                        <span className="text-[10px] text-muted-foreground">(você)</span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            </aside>
          </div>
        )}
      </div>

      {editing && (
        <CampaignForm
          initial={campaign}
          onClose={() => setEditing(false)}
          onSaved={() => qc.invalidateQueries({ queryKey: ["campaign", id] })}
        />
      )}
    </div>
  );
}
