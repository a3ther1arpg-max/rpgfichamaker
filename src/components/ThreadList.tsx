// Lista de conversas do menu lateral: busca, fixadas, pastas, favoritas e arquivadas.

import { Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Archive,
  ArchiveRestore,
  ChevronDown,
  Folder,
  FolderOpen,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Search,
  Star,
  StarOff,
  Trash2,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { deleteThread } from "@/lib/threads.functions";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type Thread = {
  id: string;
  title: string;
  updated_at: string;
  pinned: boolean;
  favorite: boolean;
  archived: boolean;
  folder_id: string | null;
};
type FolderRow = { id: string; name: string };

const FOLDERS_KEY = "fichamaker:open-folders";

export function ThreadList({ activeId, onNavigate }: { activeId?: string | undefined; onNavigate: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const deleteThreadFn = useServerFn(deleteThread);
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [openFolders, setOpenFolders] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem(FOLDERS_KEY) ?? "{}") as Record<string, boolean>;
    } catch {
      return {};
    }
  });

  // Se o SQL de organização (supabase/conversas.sql) ainda não rodou, cai para a lista simples.
  const { data } = useQuery({
    queryKey: ["threads"],
    queryFn: async () => {
      const full = await supabase
        .from("threads")
        .select("id, title, updated_at, pinned, favorite, archived, folder_id")
        .order("updated_at", { ascending: false });
      if (!full.error) {
        const folders = await supabase.from("thread_folders").select("id, name").order("name");
        return { threads: full.data as Thread[], folders: (folders.data ?? []) as FolderRow[], organized: true };
      }
      const basic = await supabase.from("threads").select("id, title, updated_at").order("updated_at", { ascending: false });
      if (basic.error) throw basic.error;
      return {
        threads: basic.data.map((t) => ({ ...t, pinned: false, favorite: false, archived: false, folder_id: null })),
        folders: [] as FolderRow[],
        organized: false,
      };
    },
  });
  const threads = useMemo(() => data?.threads ?? [], [data]);
  const folders = data?.folders ?? [];
  const organized = data?.organized ?? false;

  const refresh = () => qc.invalidateQueries({ queryKey: ["threads"] });

  async function patch(id: string, values: Partial<Pick<Thread, "pinned" | "favorite" | "archived" | "folder_id" | "title">>) {
    // Atualização otimista: a lista muda na hora
    qc.setQueryData(["threads"], (old: typeof data) =>
      old ? { ...old, threads: old.threads.map((t) => (t.id === id ? { ...t, ...values } : t)) } : old,
    );
    await supabase.from("threads").update(values).eq("id", id);
    void refresh();
  }

  async function remove(id: string) {
    if (!confirm("Excluir esta conversa? Isso não pode ser desfeito.")) return;
    await deleteThreadFn({ data: { threadId: id } });
    await refresh();
    if (activeId === id) navigate({ to: "/chat" });
  }

  async function createFolder(moveThreadId?: string) {
    const name = prompt("Nome da pasta:")?.trim();
    if (!name) return;
    const { data: user } = await supabase.auth.getUser();
    if (!user.user) return;
    const { data: folder, error } = await supabase.from("thread_folders").insert({ name: name.slice(0, 60), user_id: user.user.id }).select("id").single();
    if (error) return alert(`Não foi possível criar a pasta: ${error.message}`);
    toggleFolder(folder.id, true);
    if (moveThreadId) await patch(moveThreadId, { folder_id: folder.id });
    else await refresh();
  }

  async function renameFolder(f: FolderRow) {
    const name = prompt("Novo nome da pasta:", f.name)?.trim();
    if (!name) return;
    await supabase.from("thread_folders").update({ name: name.slice(0, 60) }).eq("id", f.id);
    await refresh();
  }

  async function deleteFolder(f: FolderRow) {
    if (!confirm(`Excluir a pasta "${f.name}"? As conversas dela voltam para a lista.`)) return;
    await supabase.from("thread_folders").delete().eq("id", f.id);
    await refresh();
  }

  function toggleFolder(id: string, open?: boolean) {
    setOpenFolders((prev) => {
      const next = { ...prev, [id]: open ?? !prev[id] };
      localStorage.setItem(FOLDERS_KEY, JSON.stringify(next));
      return next;
    });
  }

  const q = query.trim().toLowerCase();
  const visible = useMemo(() => threads.filter((t) => !q || t.title.toLowerCase().includes(q)), [threads, q]);
  const active = visible.filter((t) => !t.archived);
  const pinned = active.filter((t) => t.pinned);
  const loose = active.filter((t) => !t.pinned && !t.folder_id);
  const archived = visible.filter((t) => t.archived);

  const row = (t: Thread) => (
    <ThreadRow
      key={t.id}
      t={t}
      active={activeId === t.id}
      organized={organized}
      folders={folders}
      renaming={renaming === t.id}
      onNavigate={onNavigate}
      onRenameStart={() => setRenaming(t.id)}
      onRenameEnd={async (title) => {
        setRenaming(null);
        if (title && title !== t.title) await patch(t.id, { title: title.slice(0, 120) });
      }}
      onPatch={(v) => patch(t.id, v)}
      onRemove={() => remove(t.id)}
      onNewFolder={() => createFolder(t.id)}
    />
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mx-3 mb-2 mt-4 flex items-center gap-2 rounded-lg border border-border bg-black/20 px-2.5 focus-within:border-primary/40">
        <Search className="size-3.5 text-muted-foreground" />
        <input
          className="w-full bg-transparent py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
          placeholder="Buscar conversas"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button onClick={() => setQuery("")} aria-label="Limpar busca" className="text-muted-foreground hover:text-foreground">
            <X className="size-3.5" />
          </button>
        )}
      </div>

      <div className="scrollbar-thin-dark min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {pinned.length > 0 && (
          <>
            <SectionLabel>Fixadas</SectionLabel>
            <div className="space-y-0.5">{pinned.map(row)}</div>
          </>
        )}

        {organized && (folders.length > 0 || !q) && (
          <SectionLabel
            action={
              <button onClick={() => createFolder()} className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground" title="Nova pasta" aria-label="Nova pasta">
                <FolderPlus className="size-3.5" />
              </button>
            }
          >
            Pastas
          </SectionLabel>
        )}
        {folders.map((f) => {
          const items = active.filter((t) => t.folder_id === f.id && !t.pinned);
          if (q && items.length === 0) return null;
          const open = !!openFolders[f.id] || !!q;
          return (
            <div key={f.id}>
              <div className="group flex items-center rounded-lg hover:bg-accent">
                <button onClick={() => toggleFolder(f.id)} className="flex min-w-0 flex-1 items-center gap-2 px-3 py-1.5 text-sm text-muted-foreground group-hover:text-foreground">
                  {open ? <FolderOpen className="size-3.5 shrink-0 text-primary/80" /> : <Folder className="size-3.5 shrink-0" />}
                  <span className="truncate">{f.name}</span>
                  <span className="text-[10px] text-muted-foreground/70">{items.length}</span>
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger className="mr-1 rounded p-1 text-muted-foreground opacity-0 hover:text-foreground group-hover:opacity-100 data-[state=open]:opacity-100" aria-label={`Opções da pasta ${f.name}`}>
                    <MoreHorizontal className="size-3.5" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-44">
                    <DropdownMenuItem onClick={() => renameFolder(f)}>
                      <Pencil /> Renomear
                    </DropdownMenuItem>
                    <DropdownMenuItem className="text-destructive focus:text-destructive [&_svg]:!text-destructive" onClick={() => deleteFolder(f)}>
                      <Trash2 /> Excluir pasta
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              {open && (
                <div className="ml-3 space-y-0.5 border-l border-border pl-2">
                  {items.length === 0 ? <p className="px-3 py-1.5 text-xs text-muted-foreground/70">Pasta vazia</p> : items.map(row)}
                </div>
              )}
            </div>
          );
        })}

        <SectionLabel>Conversas</SectionLabel>
        <div className="space-y-0.5">
          {loose.map(row)}
          {threads.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground">Nenhuma conversa ainda.</p>}
          {threads.length > 0 && visible.length === 0 && <p className="px-3 py-2 text-xs text-muted-foreground">Nada encontrado.</p>}
        </div>

        {archived.length > 0 && (
          <div className="mt-3">
            <button onClick={() => setShowArchived(!showArchived)} className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground">
              <Archive className="size-3.5" /> Arquivadas ({archived.length})
              <ChevronDown className={`ml-auto size-3.5 transition-transform ${showArchived ? "" : "-rotate-90"}`} />
            </button>
            {showArchived && <div className="mt-0.5 space-y-0.5 opacity-80">{archived.map(row)}</div>}
          </div>
        )}

        {!organized && threads.length > 0 && (
          <p className="mt-4 px-3 text-[10px] leading-relaxed text-muted-foreground/70">
            Para usar pastas, fixar e arquivar, rode supabase/conversas.sql no Supabase.
          </p>
        )}
      </div>
    </div>
  );
}

function SectionLabel({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-1 mt-4 flex items-center gap-2 px-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/70 first:mt-1">
      {children}
      <span className="h-px flex-1 bg-border" />
      {action}
    </div>
  );
}

function ThreadRow({
  t,
  active,
  organized,
  folders,
  renaming,
  onNavigate,
  onRenameStart,
  onRenameEnd,
  onPatch,
  onRemove,
  onNewFolder,
}: {
  t: Thread;
  active: boolean;
  organized: boolean;
  folders: FolderRow[];
  renaming: boolean;
  onNavigate: () => void;
  onRenameStart: () => void;
  onRenameEnd: (title: string | null) => void;
  onPatch: (v: Partial<Thread>) => void;
  onRemove: () => void;
  onNewFolder: () => void;
}) {
  const [draft, setDraft] = useState(t.title);
  return (
    <div className={`group relative flex items-center rounded-lg transition-colors hover:bg-accent ${active ? "bg-accent" : ""}`}>
      {active && <span className="absolute left-0 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-full bg-primary" />}
      {renaming ? (
        <input
          autoFocus
          className="m-1 w-full rounded-md border border-primary/40 bg-black/40 px-2 py-1 text-sm text-foreground focus:outline-none"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={(e) => e.target.select()}
          onBlur={() => onRenameEnd(draft.trim() || null)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onRenameEnd(draft.trim() || null);
            if (e.key === "Escape") onRenameEnd(null);
          }}
        />
      ) : (
        <Link
          to="/chat/$threadId"
          params={{ threadId: t.id }}
          onClick={onNavigate}
          onDoubleClick={(e) => {
            e.preventDefault();
            setDraft(t.title);
            onRenameStart();
          }}
          className={`flex min-w-0 flex-1 items-center gap-1.5 px-3 py-2 text-sm ${active ? "text-foreground" : "text-muted-foreground group-hover:text-foreground"}`}
        >
          {t.favorite && <Star className="size-3 shrink-0 fill-amber-400/90 text-amber-400/90" />}
          <span className="truncate">{t.title}</span>
        </Link>
      )}
      {!renaming && (
        <DropdownMenu>
          <DropdownMenuTrigger
            className="mr-1 rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-white/10 hover:text-foreground group-hover:opacity-100 data-[state=open]:opacity-100"
            aria-label={`Opções de ${t.title}`}
          >
            <MoreHorizontal className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-52">
            {organized && (
              <>
                <DropdownMenuItem onClick={() => onPatch({ pinned: !t.pinned })}>
                  {t.pinned ? <PinOff /> : <Pin />} {t.pinned ? "Desafixar" : "Fixar"}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onPatch({ favorite: !t.favorite })}>
                  {t.favorite ? <StarOff /> : <Star />} {t.favorite ? "Remover dos favoritos" : "Favoritar"}
                </DropdownMenuItem>
              </>
            )}
            <DropdownMenuItem
              onClick={() => {
                setDraft(t.title);
                onRenameStart();
              }}
            >
              <Pencil /> Renomear
            </DropdownMenuItem>
            {organized && (
              <>
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <Folder className="size-4 text-muted-foreground" /> Mover para pasta
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="w-48">
                    {folders.map((f) => (
                      <DropdownMenuItem key={f.id} disabled={t.folder_id === f.id} onClick={() => onPatch({ folder_id: f.id })}>
                        <Folder /> {f.name}
                      </DropdownMenuItem>
                    ))}
                    {folders.length > 0 && <DropdownMenuSeparator />}
                    <DropdownMenuItem onClick={onNewFolder}>
                      <FolderPlus /> Nova pasta...
                    </DropdownMenuItem>
                    {t.folder_id && (
                      <DropdownMenuItem onClick={() => onPatch({ folder_id: null })}>
                        <X /> Tirar da pasta
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
                <DropdownMenuItem onClick={() => onPatch({ archived: !t.archived, pinned: false })}>
                  {t.archived ? <ArchiveRestore /> : <Archive />} {t.archived ? "Desarquivar" : "Arquivar"}
                </DropdownMenuItem>
              </>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-destructive focus:text-destructive [&_svg]:!text-destructive" onClick={onRemove}>
              <Trash2 /> Excluir
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
