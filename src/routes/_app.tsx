import { createFileRoute, Link, Outlet, useNavigate, useParams } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  BookOpen,
  Crown,
  Dices,
  ScrollText,
  Skull,
  Swords,
  LogOut,
  MessageSquarePlus,
  Menu,
  Trash2,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Logo } from "@/components/Logo";
import { ThreadList } from "@/components/ThreadList";
import { useSession } from "@/hooks/use-session";
import { useProfile } from "@/hooks/use-profile";
import { Notifications } from "@/components/Notifications";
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
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-2 border-b border-border px-4 py-3 md:hidden">
          <button
            onClick={() => setMobileOpen(true)}
            aria-label="Abrir menu"
            className="text-foreground"
          >
            <Menu className="size-5" />
          </button>
          <Logo size="size-6" text="text-base" />
        </div>
        <Outlet />
      </main>
    </div>
  );
}

function Sidebar({ onNavigate, email }: { onNavigate: () => void; email: string }) {
  const { data: profile } = useProfile();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const params = useParams({ strict: false }) as { threadId?: string };
  const createThreadFn = useServerFn(createThread);
  const deleteThreadFn = useServerFn(deleteThread);

  async function newThread() {
    const thread = await createThreadFn({ data: {} });
    await queryClient.invalidateQueries({ queryKey: ["threads"] });
    onNavigate();
    navigate({ to: "/chat/$threadId", params: { threadId: thread.id } });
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
          <Logo size="size-8" text="text-lg" />
        </Link>
        <span className="flex-1" />
        <Notifications />
        <button
          onClick={onNavigate}
          className="ml-1 text-muted-foreground md:hidden"
          aria-label="Fechar menu"
        >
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
        <Link to="/campanhas" onClick={onNavigate} className={navItem} activeProps={navActive}>
          <Crown className="size-4" /> Campanhas
        </Link>
        <Link to="/ameacas" onClick={onNavigate} className={navItem} activeProps={navActive}>
          <Skull className="size-4" /> Ameaças
        </Link>
        <Link to="/combates" onClick={onNavigate} className={navItem} activeProps={navActive}>
          <Swords className="size-4" /> Combates
        </Link>
      </div>

      <ThreadList activeId={params.threadId} onNavigate={onNavigate} />

      <div className="flex items-center gap-3 border-t border-sidebar-border px-4 py-3">
        <Link
          to="/perfil"
          onClick={onNavigate}
          className="group flex min-w-0 flex-1 items-center gap-3"
          title="Meu perfil"
        >
          <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary text-xs font-semibold uppercase text-foreground ring-1 ring-white/10 transition group-hover:ring-primary/60">
            {profile?.avatar_url ? (
              <img src={profile.avatar_url} alt="" className="size-full object-cover" />
            ) : (
              (profile?.display_name ?? email).slice(0, 1) || "?"
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-semibold text-foreground">
              {profile?.display_name ?? "Meu perfil"}
            </span>
            <span className="block truncate text-[10px] text-muted-foreground">{email}</span>
          </span>
        </Link>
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
