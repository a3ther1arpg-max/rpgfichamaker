import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, ScrollText, Trash2 } from "lucide-react";
import { ImportSheetButton } from "@/components/ImportSheet";
import { supabase } from "@/integrations/supabase/client";
import { KIND_LABEL, SYSTEM_LABEL, normalizeSheet, validateSheet, type SystemId } from "@/lib/sheets";

export const Route = createFileRoute("/_app/fichas/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Fichas — FichaMaker" },
      { name: "description", content: "Suas fichas de personagens, NPCs e criaturas de RPG." },
      { property: "og:title", content: "Fichas — FichaMaker" },
      { property: "og:description", content: "Suas fichas de personagens, NPCs e criaturas de RPG." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FichasPage,
});

function FichasPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["characters"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("characters")
        .select("id, name, system, kind, data, updated_at")
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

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

  async function remove(id: string, name: string) {
    if (!confirm(`Excluir a ficha "${name}"? Esta ação não pode ser desfeita.`)) return;
    queryClient.setQueryData(["characters"], (old: typeof rows | undefined) => old?.filter((r) => r.id !== id));
    const { error } = await supabase.from("characters").delete().eq("id", id);
    if (error) alert(`Falha ao excluir: ${error.message}`);
    queryClient.invalidateQueries({ queryKey: ["characters"] });
  }

  async function create(system: SystemId) {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    const { sheet } = validateSheet(
      normalizeSheet({ system, name: "Novo personagem", className: system === "ordem" ? "Combatente" : "Guerreiro" }),
    );
    const { data, error } = await supabase
      .from("characters")
      .insert({ user_id: u.user.id, name: sheet.name, system, kind: "character", data: sheet as never })
      .select("id")
      .single();
    if (!error && data) navigate({ to: "/fichas/$id", params: { id: data.id } });
  }

  return (
    <div className="scrollbar-thin-dark flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-4xl px-4 py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold text-foreground text-glow-crimson">Fichas</h1>
            <p className="mt-1 text-sm text-muted-foreground">Peça uma ficha no chat ou crie uma em branco.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <ImportSheetButton />
            <button onClick={() => create("ordem")} className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
              <Plus className="size-4" /> Ordem Paranormal
            </button>
            <button onClick={() => create("t20")} className="flex items-center gap-1.5 rounded-lg border border-primary px-3 py-2 text-sm font-semibold text-primary hover:bg-accent">
              <Plus className="size-4" /> Tormenta20
            </button>
          </div>
        </div>

        <div className="mt-8 grid gap-3 sm:grid-cols-2">
          {isLoading && <p className="text-sm text-muted-foreground">Carregando...</p>}
          {!isLoading && rows.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma ficha ainda.</p>}
          {rows.map((r) => {
            const s = normalizeSheet(r.data);
            return (
              <div key={r.id} className="group flex items-center gap-2 rounded-xl border border-border bg-card pr-2 transition-colors hover:border-primary">
              <Link to="/fichas/$id" params={{ id: r.id }} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3">
                <ScrollText className="size-6 shrink-0 text-primary" />
                <div className="min-w-0">
                  <div className="truncate font-display font-semibold text-foreground">{r.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {KIND_LABEL[s.kind]} · {SYSTEM_LABEL[s.system]} · {s.system === "ordem" ? `NEX ${s.level}%` : `Nível ${s.level}`}
                    {s.className ? ` · ${s.className}` : ""}
                  </div>
                </div>
              </Link>
              <button
                onClick={() => remove(r.id, r.name)}
                className="shrink-0 rounded-md p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-destructive"
                aria-label={`Excluir ${r.name}`}
                title="Excluir ficha"
              >
                <Trash2 className="size-4" />
              </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
