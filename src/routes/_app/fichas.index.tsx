import { cardBg, sheetTheme } from "@/lib/themes";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useSession } from "@/hooks/use-session";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Copy, Globe, Lock, Plus, Search, Settings, Trash2 } from "lucide-react";
import { ImportSheetButton } from "@/components/ImportSheet";
import { CharacterAvatar } from "@/components/sheet/CharacterAvatar";
import { supabase } from "@/integrations/supabase/client";
import { KIND_LABEL, normalizeSheet, validateSheet, type Sheet, type SystemId } from "@/lib/sheets";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export const Route = createFileRoute("/_app/fichas/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Fichas — FichaMaker" },
      { name: "description", content: "Suas fichas de personagens, NPCs e criaturas de RPG." },
      { property: "og:title", content: "Fichas — FichaMaker" },
      {
        property: "og:description",
        content: "Suas fichas de personagens, NPCs e criaturas de RPG.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FichasPage,
});

type Row = {
  id: string;
  user_id: string;
  name: string;
  data: unknown;
  created_at: string;
  updated_at: string;
  is_public: boolean;
};

const SYSTEMS: { k: SystemId; l: string }[] = [
  { k: "ordem", l: "Ordem Paranormal" },
  { k: "t20", l: "Tormenta20" },
  { k: "outro", l: "Outros" },
];

function FichasPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { session } = useSession();
  const me = session?.user.id;

  // Se supabase/compartilhamento.sql ainda não rodou, não existe is_public: cai para a lista simples.
  const { data, isLoading } = useQuery({
    queryKey: ["characters"],
    queryFn: async () => {
      const full = await supabase
        .from("characters")
        .select("id, user_id, name, data, created_at, updated_at, is_public")
        .neq("kind", "creature")
        .order("updated_at", { ascending: false });
      if (!full.error) return { rows: full.data as Row[], sharing: true };
      const basic = await supabase
        .from("characters")
        .select("id, user_id, name, data, created_at, updated_at")
        .neq("kind", "creature")
        .order("updated_at", { ascending: false });
      if (basic.error) throw basic.error;
      return { rows: basic.data.map((r) => ({ ...r, is_public: false })) as Row[], sharing: false };
    },
  });
  const rows = useMemo(() => data?.rows ?? [], [data]);
  const sharing = data?.sharing ?? false;

  // Atualização em tempo real (fichas criadas pelo chat aparecem na hora)
  useEffect(() => {
    const channel = supabase
      .channel("characters-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "characters" }, () => {
        queryClient.invalidateQueries({ queryKey: ["characters"] });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient]);

  const [system, setSystem] = useState<SystemId>("ordem");
  const [scope, setScope] = useState<"mine" | "public">("mine");
  const [query, setQuery] = useState("");

  const parsed = useMemo(
    () => rows.map((r) => ({ row: r, sheet: normalizeSheet(r.data) })),
    [rows],
  );
  const inScope = parsed.filter(({ row }) =>
    scope === "mine" ? row.user_id === me : row.is_public,
  );
  const counts = Object.fromEntries(
    SYSTEMS.map((x) => [x.k, inScope.filter((p) => p.sheet.system === x.k).length]),
  ) as Record<SystemId, number>;
  const list = inScope.filter(
    ({ row, sheet }) =>
      sheet.system === system && (!query || row.name.toLowerCase().includes(query.toLowerCase())),
  );

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["characters"] });

  async function remove(id: string, name: string) {
    if (!confirm(`Excluir a ficha "${name}"? Esta ação não pode ser desfeita.`)) return;
    queryClient.setQueryData(["characters"], (old: typeof data) =>
      old ? { ...old, rows: old.rows.filter((r) => r.id !== id) } : old,
    );
    const { error } = await supabase.from("characters").delete().eq("id", id);
    if (error) alert(`Falha ao excluir: ${error.message}`);
    void refresh();
  }

  async function togglePublic(r: Row) {
    queryClient.setQueryData(["characters"], (old: typeof data) =>
      old
        ? {
            ...old,
            rows: old.rows.map((x) => (x.id === r.id ? { ...x, is_public: !r.is_public } : x)),
          }
        : old,
    );
    const { error } = await supabase
      .from("characters")
      .update({ is_public: !r.is_public })
      .eq("id", r.id);
    if (error) alert(`Não foi possível mudar: ${error.message}`);
    void refresh();
  }

  async function duplicate(r: Row, sheet: Sheet) {
    if (!me) return;
    const name = r.user_id === me ? `${sheet.name} (cópia)` : sheet.name;
    const { data: row, error } = await supabase
      .from("characters")
      .insert({
        user_id: me,
        name,
        system: sheet.system,
        kind: sheet.kind,
        data: { ...sheet, name } as never,
      })
      .select("id")
      .single();
    if (error) return alert(`Não foi possível duplicar: ${error.message}`);
    await refresh();
    navigate({ to: "/fichas/$id", params: { id: row.id } });
  }

  async function create(sys: SystemId) {
    if (!me) return;
    const { sheet } = validateSheet(
      normalizeSheet({
        system: sys,
        name: "Novo personagem",
        className: sys === "ordem" ? "Combatente" : "Guerreiro",
      }),
    );
    const { data: row, error } = await supabase
      .from("characters")
      .insert({
        user_id: me,
        name: sheet.name,
        system: sys,
        kind: "character",
        data: sheet as never,
      })
      .select("id")
      .single();
    if (!error && row) navigate({ to: "/fichas/$id", params: { id: row.id } });
  }

  const visibleSystems = SYSTEMS.filter((x) => x.k !== "outro" || counts.outro > 0);

  return (
    <div className="scrollbar-thin-dark flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-6xl px-5 py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-primary/80">
              Personagens
            </p>
            <h1 className="mt-1 font-logo text-3xl font-black tracking-tight text-foreground md:text-4xl">
              Fichas
            </h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <ImportSheetButton />
            <DropdownMenu>
              <DropdownMenuTrigger className="flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-sm font-semibold text-primary-foreground shadow-[0_8px_24px_-10px_var(--crimson-glow)] transition-all hover:brightness-110">
                <Plus className="size-4" /> Nova ficha{" "}
                <ChevronDown className="size-3.5 opacity-80" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem onClick={() => create("ordem")}>
                  Ordem Paranormal
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => create("t20")}>Tormenta20</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Sistema */}
        <div className="mt-8 flex flex-wrap gap-2">
          {visibleSystems.map((x) => (
            <button
              key={x.k}
              onClick={() => setSystem(x.k)}
              className={`rounded-full border px-4 py-1.5 text-sm font-medium transition-colors ${
                system === x.k
                  ? "border-primary/60 bg-primary/10 text-foreground"
                  : "border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              {x.l} <span className="ml-1 text-xs text-muted-foreground">{counts[x.k]}</span>
            </button>
          ))}
        </div>

        {/* Escopo + busca */}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <div className="flex rounded-lg border border-border bg-black/20 p-0.5 text-sm">
            {(["mine", "public"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setScope(t)}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${scope === t ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                {t === "mine" ? <Lock className="size-3.5" /> : <Globe className="size-3.5" />}
                {t === "mine" ? "Minhas fichas" : "Públicas"}
              </button>
            ))}
          </div>
          <div className="flex min-w-48 flex-1 items-center gap-2 rounded-lg border border-border bg-black/20 px-3 focus-within:border-primary/40">
            <Search className="size-4 text-muted-foreground" />
            <input
              className="w-full bg-transparent py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
              placeholder="Buscar ficha"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <span className="text-sm font-semibold text-foreground">
            {scope === "mine" ? "Fichas" : "Públicas"}:{" "}
            <span className="text-primary">{list.length}</span>
          </span>
        </div>

        {isLoading && (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-32 animate-pulse rounded-2xl border border-border bg-card/40"
              />
            ))}
          </div>
        )}
        {!isLoading && list.length === 0 && (
          <div className="mt-6 rounded-2xl border border-dashed border-border px-6 py-14 text-center">
            <p className="text-sm text-muted-foreground">
              {scope === "mine"
                ? query
                  ? "Nenhuma ficha com esse nome."
                  : "Nenhuma ficha deste sistema ainda. Importe uma ou crie em branco."
                : sharing
                  ? "Nenhuma ficha pública deste sistema ainda. Use ⚙ → Tornar pública em uma ficha sua."
                  : "Para ter fichas públicas, rode supabase/compartilhamento.sql no Supabase."}
            </p>
          </div>
        )}

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map(({ row: r, sheet: s }, i) => {
            const own = r.user_id === me;
            const subtitle =
              s.system === "ordem"
                ? [s.className, `NEX ${s.level}%`].filter(Boolean).join(" · ")
                : s.system === "t20"
                  ? [[s.race, s.className].filter(Boolean).join(" "), `Nível ${s.level}`]
                      .filter(Boolean)
                      .join(" · ")
                  : `${KIND_LABEL[s.kind]} · Nível ${s.level}`;
            return (
              <div
                key={r.id}
                style={{
                  animationDelay: `${Math.min(i, 12) * 35}ms`,
                  ...(sheetTheme(s.theme)
                    ? {
                        ...cardBg(sheetTheme(s.theme)),
                        borderColor: sheetTheme(s.theme)!.accent,
                        ["--primary" as string]: sheetTheme(s.theme)!.accent,
                        ["--crimson-glow" as string]: sheetTheme(s.theme)!.glow,
                      }
                    : {}),
                }}
                className="group relative flex animate-rise overflow-hidden rounded-2xl border border-border bg-card/70 hover-crimson"
              >
                <Link to="/fichas/$id" params={{ id: r.id }} className="flex shrink-0">
                  <CharacterAvatar
                    name={s.name}
                    image={s.image}
                    wrapperClassName="flex"
                    className="min-h-32 w-28 rounded-none border-0 border-r border-white/[0.06]"
                  />
                </Link>
                <div className="flex min-w-0 flex-1 flex-col p-4">
                  <div className="flex items-start gap-2">
                    <Link to="/fichas/$id" params={{ id: r.id }} className="min-w-0 flex-1">
                      <h3 className="truncate text-lg font-semibold leading-tight text-foreground">
                        {s.name}
                      </h3>
                      <p className="mt-0.5 truncate text-xs font-medium text-muted-foreground">
                        {subtitle}
                      </p>
                    </Link>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-white/5 hover:text-foreground"
                        aria-label={`Opções de ${s.name}`}
                      >
                        <Settings className="size-4" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-48">
                        {own && sharing && (
                          <DropdownMenuItem onClick={() => togglePublic(r)}>
                            {r.is_public ? <Lock /> : <Globe />}{" "}
                            {r.is_public ? "Tornar privada" : "Tornar pública"}
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onClick={() => duplicate(r, s)}>
                          <Copy /> {own ? "Duplicar" : "Copiar para minhas fichas"}
                        </DropdownMenuItem>
                        {own && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              className="text-destructive focus:text-destructive [&_svg]:!text-destructive"
                              onClick={() => remove(r.id, r.name)}
                            >
                              <Trash2 /> Excluir
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  <p className="mt-2 text-[11px] text-muted-foreground/80">
                    Registrada em {new Date(r.created_at).toLocaleDateString("pt-BR")}
                  </p>
                  <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                    {r.is_public ? (
                      <span className="flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-foreground">
                        <Globe className="size-3 text-primary" /> Pública
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                        <Lock className="size-3" /> Privada
                      </span>
                    )}
                    <Link
                      to="/fichas/$id"
                      params={{ id: r.id }}
                      className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-all hover:brightness-110"
                    >
                      Acessar ficha
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <p className="mt-16 border-t border-border pt-5 text-center text-xs leading-relaxed text-muted-foreground/80">
          Hoje as fichas completas são de Ordem Paranormal e Tormenta20. Quer outro sistema
          disponível? Entre em contato com o dono do site pelo{" "}
          <a href="/#feedback" className="text-primary hover:underline">
            formulário de feedback
          </a>
          .
        </p>
      </div>
    </div>
  );
}
