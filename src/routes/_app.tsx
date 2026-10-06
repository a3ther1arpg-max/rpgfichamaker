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
        <Dices className="size-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-72 transform border-r border-sidebar-border bg-sidebar transition-transform md:static md:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <Sidebar onNavigate={() => setMobileOpen(false)} email={session.user.email ?? ""} />
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-30 bg-background/70 md:hidden" onClick={() => setMobileOpen(false)} />
      )}
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-2 border-b border-border px-4 py-3 md:hidden">
          <button onClick={() => setMobileOpen(true)} aria-label="Abrir menu" className="text-foreground">
            <Menu className="size-5" />
          </button>
          <span className="font-display font-bold text-foreground">FichaMaker</span>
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

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-4 py-4">
        <Link to="/chat" onClick={onNavigate} className="flex items-center gap-2">
          <Dices className="size-6 text-primary" />
          <span className="font-display text-lg font-bold text-glow-crimson text-sidebar-foreground">FichaMaker</span>
        </Link>
        <button onClick={onNavigate} className="text-muted-foreground md:hidden" aria-label="Fechar menu">
          <X className="size-5" />
        </button>
      </div>

      <div className="space-y-1 px-3">
        <button
          onClick={newThread}
          className="flex w-full items-center gap-2 rounded-lg bg-primary px-3 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
        >
          <MessageSquarePlus className="size-4" /> Nova conversa
        </button>
        <Link
          to="/biblioteca"
          onClick={onNavigate}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-sm text-sidebar-foreground transition-colors hover:bg-accent"
          activeProps={{ className: "bg-accent" }}
        >
          <BookOpen className="size-4" /> Biblioteca
        </Link>
        <Link
          to="/fichas"
          onClick={onNavigate}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-sm text-sidebar-foreground transition-colors hover:bg-accent"
          activeProps={{ className: "bg-accent" }}
        >
          <ScrollText className="size-4" /> Fichas
        </Link>
        <Link
          to="/combates"
          onClick={onNavigate}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-sm text-sidebar-foreground transition-colors hover:bg-accent"
          activeProps={{ className: "bg-accent" }}
        >
          <Swords className="size-4" /> Combates
        </Link>
      </div>

      <div className="mt-4 px-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Conversas</div>
      <div className="scrollbar-thin-dark mt-2 flex-1 space-y-0.5 overflow-y-auto px-3">
        {threads.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground">Nenhuma conversa ainda.</p>}
        {threads.map((t) => (
          <div
            key={t.id}
            className={`group flex items-center rounded-lg transition-colors hover:bg-accent ${
              params.threadId === t.id ? "bg-accent" : ""
            }`}
          >
            <Link
              to="/chat/$threadId"
              params={{ threadId: t.id }}
              onClick={onNavigate}
              className="min-w-0 flex-1 truncate px-3 py-2 text-sm text-sidebar-foreground"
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
        ))}
      </div>

      <div className="flex items-center justify-between border-t border-sidebar-border px-4 py-3">
        <span className="truncate text-xs text-muted-foreground">{email}</span>
        <button
          onClick={() => supabase.auth.signOut()}
          className="text-muted-foreground transition-colors hover:text-foreground"
          aria-label="Sair"
        >
          <LogOut className="size-4" />
        </button>
      </div>
    </div>
  );
}
