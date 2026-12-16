import { createFileRoute, Link, Outlet, useNavigate, useParams } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BookOpen, Dices, ScrollText, Swords, LogOut, MessageSquarePlus, Menu, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/use-session";
import { createThread, deleteThread } from "@/lib/threads.functions";

export const Route = createFileRoute("/_app")({
  ssr: false,
  component: AppLayout,
});

function AppLayout() {
  const { session, loading } = useSession();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!loading && !session) navigate({ to: "/auth" });
  }, [loading, session, navigate]);

  if (loading || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Dices className="size-7 animate-spin text-primary [animation-duration:1.6s]" />
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-72 transform border-r border-sidebar-border bg-sidebar/95 backdrop-blur transition-transform duration-300 md:static md:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <Sidebar onNavigate={() => setMobileOpen(false)} email={session.user.email ?? ""} />
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm md:hidden" onClick={() => setMobileOpen(false)} />
      )}
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-2 border-b border-border px-4 py-3 md:hidden">
          <button onClick={() => setMobileOpen(true)} aria-label="Abrir menu" className="text-foreground">
            <Menu className="size-5" />
          </button>
          <span className="font-display text-sm font-bold tracking-[0.12em] text-foreground">FICHAMAKER</span>
        </div>
        <Outlet />
      </main>
    </div>
  );
}

function Sidebar({ onNavigate, email }: { onNavigate: () => void; email: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const params = useParams({ strict: false }) as { threadId?: string };
  const createThreadFn = useServerFn(createThread);
  const deleteThreadFn = useServerFn(deleteThread);

  const { data: threads = [] } = useQuery({
    queryKey: ["threads"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("threads")
        .select("id, title, updated_at")
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  async function newThread() {
    const thread = await createThreadFn({ data: {} });
    await queryClient.invalidateQueries({ queryKey: ["threads"] });
    onNavigate();
    navigate({ to: "/chat/$threadId", params: { threadId: thread.id } });
  }

  async function removeThread(id: string) {
    await deleteThreadFn({ data: { threadId: id } });
    await queryClient.invalidateQueries({ queryKey: ["threads"] });
    if (params.threadId === id) navigate({ to: "/chat" });
  }

  const navItem =
    "group relative flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground";
  const navActive = {
    className:
      "bg-accent !text-foreground before:absolute before:left-0 before:top-1/2 before:h-5 before:w-0.5 before:-translate-y-1/2 before:rounded-full before:bg-primary",
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-5 pb-4 pt-5">
        <Link to="/chat" onClick={onNavigate} className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-lg border border-primary/30 bg-primary/10">
            <Dices className="size-4.5 text-primary" />
          </span>
          <span className="font-display text-base font-bold tracking-[0.12em] text-sidebar-foreground">FICHAMAKER</span>
        </Link>
        <button onClick={onNavigate} className="text-muted-foreground md:hidden" aria-label="Fechar menu">
          <X className="size-5" />
        </button>
      </div>

      <div className="space-y-0.5 px-3">
        <button
          onClick={newThread}
          className="mb-2 flex w-full items-center gap-3 rounded-lg border border-border bg-card px-3 py-2.5 text-sm font-medium text-foreground transition-all hover-crimson"
        >
          <MessageSquarePlus className="size-4 text-primary" /> Nova conversa
        </button>
        <Link to="/biblioteca" onClick={onNavigate} className={navItem} activeProps={navActive}>
          <BookOpen className="size-4" /> Biblioteca
        </Link>
        <Link to="/fichas" onClick={onNavigate} className={navItem} activeProps={navActive}>
          <ScrollText className="size-4" /> Fichas
        </Link>
        <Link to="/combates" onClick={onNavigate} className={navItem} activeProps={navActive}>
          <Swords className="size-4" /> Combates
        </Link>
      </div>

      <div className="mx-5 mt-5 mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/70">
        Conversas
        <span className="h-px flex-1 bg-border" />
      </div>
      <div className="scrollbar-thin-dark flex-1 space-y-0.5 overflow-y-auto px-3 pb-3">
        {threads.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground">Nenhuma conversa ainda.</p>}
        {threads.map((t) => {
          const active = params.threadId === t.id;
          return (
            <div
              key={t.id}
              className={`group relative flex items-center rounded-lg transition-colors hover:bg-accent ${active ? "bg-accent" : ""}`}
            >
              {active && <span className="absolute left-0 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-full bg-primary" />}
              <Link
                to="/chat/$threadId"
                params={{ threadId: t.id }}
                onClick={onNavigate}
                className={`min-w-0 flex-1 truncate px-3 py-2 text-sm ${active ? "text-foreground" : "text-muted-foreground group-hover:text-foreground"}`}
              >
                {t.title}
              </Link>
              <button
                onClick={() => removeThread(t.id)}
                className="mr-1 p-1.5 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100"
                aria-label="Excluir conversa"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-3 border-t border-sidebar-border px-4 py-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold uppercase text-foreground">
          {email.slice(0, 1) || "?"}
        </span>
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{email}</span>
        <button
          onClick={() => supabase.auth.signOut()}
          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          aria-label="Sair"
          title="Sair"
        >
          <LogOut className="size-4" />
        </button>
      </div>
    </div>
  );
}
