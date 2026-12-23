import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import ReactMarkdown from "react-markdown";
import { BookOpen, Eye, EyeOff, FileText, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { missingTable } from "@/components/campaign/shared";

type Note = {
  id: string;
  title: string;
  content: string;
  shared: boolean;
  updated_at: string;
};

/** Bloco de notas da campanha: páginas do mestre, com opção de mostrar uma página aos jogadores. */
export function CampaignNotes({ campaignId, isGm }: { campaignId: string; isGm: boolean }) {
  const qc = useQueryClient();
  const key = ["campaign-notes", campaignId];
  const {
    data: notes = [],
    error,
    isLoading,
  } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("campaign_notes")
        .select("id, title, content, shared, updated_at")
        .eq("campaign_id", campaignId)
        .order("created_at");
      if (error) throw error;
      return data as Note[];
    },
  });
  const [openId, setOpenId] = useState<string | null>(null);
  const current = notes.find((n) => n.id === openId) ?? notes[0] ?? null;

  useEffect(() => {
    const ch = supabase
      .channel(`campaign-notes-${campaignId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "campaign_notes",
          filter: `campaign_id=eq.${campaignId}`,
        },
        () => {
          // o mestre edita localmente; só recarrega a lista para os jogadores
          if (!isGm) void qc.invalidateQueries({ queryKey: key });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId, isGm, qc]);

  async function create() {
    const { data, error } = await supabase
      .from("campaign_notes")
      .insert({ campaign_id: campaignId, title: "Nova página" })
      .select("id, title, content, shared, updated_at")
      .single();
    if (error) return alert(error.message);
    qc.setQueryData<Note[]>(key, (old) => [...(old ?? []), data as Note]);
    setOpenId(data.id);
  }
  async function remove(n: Note) {
    if (!confirm(`Apagar a página "${n.title}"?`)) return;
    await supabase.from("campaign_notes").delete().eq("id", n.id);
    qc.setQueryData<Note[]>(key, (old) => (old ?? []).filter((x) => x.id !== n.id));
    setOpenId(null);
  }
  function patchLocal(id: string, patch: Partial<Note>) {
    qc.setQueryData<Note[]>(key, (old) =>
      (old ?? []).map((x) => (x.id === id ? { ...x, ...patch } : x)),
    );
  }

  if (isLoading)
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="size-5 animate-spin text-primary" />
      </div>
    );
  if (error)
    return (
      <p className="rounded-2xl border border-dashed border-white/15 px-6 py-10 text-center text-sm text-muted-foreground">
        {missingTable(error)
          ? "Rode o arquivo supabase/campanha-notas-mapa.sql no Supabase para ativar o bloco de notas."
          : (error as Error).message}
      </p>
    );

  return (
    <div className="grid min-h-[60vh] gap-4 md:grid-cols-[230px_1fr]">
      <aside className="space-y-1.5">
        {isGm && (
          <button
            type="button"
            onClick={() => void create()}
            className="mb-2 flex w-full items-center justify-center gap-2 rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm font-semibold text-foreground hover:bg-primary/20"
          >
            <Plus className="size-4" /> Nova página
          </button>
        )}
        {notes.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => setOpenId(n.id)}
            className={`flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors ${current?.id === n.id ? "border-primary/50 bg-primary/10 text-foreground" : "border-transparent text-muted-foreground hover:bg-white/5 hover:text-foreground"}`}
          >
            <FileText className="size-3.5 shrink-0" />
            <span className="min-w-0 flex-1 truncate">{n.title || "Sem título"}</span>
            {isGm && n.shared && (
              <Eye className="size-3 shrink-0 text-primary" aria-label="Visível aos jogadores" />
            )}
          </button>
        ))}
        {notes.length === 0 && (
          <p className="px-2 py-4 text-xs text-muted-foreground">
            {isGm ? "Nenhuma página ainda." : "O mestre ainda não compartilhou nenhuma anotação."}
          </p>
        )}
      </aside>
      {current ? (
        <NoteEditor
          key={current.id}
          note={current}
          isGm={isGm}
          onLocal={(p) => patchLocal(current.id, p)}
          onDelete={() => void remove(current)}
        />
      ) : (
        <div className="flex items-center justify-center rounded-2xl border border-dashed border-white/15 text-sm text-muted-foreground">
          <BookOpen className="mr-2 size-4" /> Crie uma página para começar.
        </div>
      )}
    </div>
  );
}

function NoteEditor({
  note,
  isGm,
  onLocal,
  onDelete,
}: {
  note: Note;
  isGm: boolean;
  onLocal: (p: Partial<Note>) => void;
  onDelete: () => void;
}) {
  const [title, setTitle] = useState(note.title);
  const [content, setContent] = useState(note.content);
  const [reading, setReading] = useState(!isGm || note.content.length > 0);
  const [saving, setSaving] = useState<"idle" | "saving" | "saved">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<Partial<Note>>({});

  // jogadores recebem as mudanças do mestre
  useEffect(() => {
    if (!isGm) {
      setTitle(note.title);
      setContent(note.content);
    }
  }, [isGm, note.title, note.content]);

  function save(patch: Partial<Note>) {
    onLocal(patch);
    pending.current = { ...pending.current, ...patch };
    setSaving("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 700);
  }
  async function flush() {
    const p = pending.current;
    pending.current = {};
    if (!Object.keys(p).length) return;
    const { error } = await supabase
      .from("campaign_notes")
      .update({ ...p, updated_at: new Date().toISOString() })
      .eq("id", note.id);
    setSaving(error ? "idle" : "saved");
    if (error) alert(error.message);
  }
  // salva o que faltou ao trocar de página ou sair
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      void flush();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return (
    <section className="flex min-h-[60vh] flex-col overflow-hidden rounded-2xl border border-border bg-[linear-gradient(180deg,oklch(0.17_0.01_40/0.9),oklch(0.12_0.005_40/0.95))] shadow-[0_20px_60px_-30px_black]">
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 px-4 py-2.5">
        {isGm ? (
          <input
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              save({ title: e.target.value });
            }}
            placeholder="Título da página"
            className="min-w-0 flex-1 bg-transparent font-display text-xl font-bold text-foreground outline-none placeholder:text-muted-foreground/50"
          />
        ) : (
          <h2 className="min-w-0 flex-1 truncate font-display text-xl font-bold text-foreground">
            {title}
          </h2>
        )}
        {isGm && (
          <>
            <span className="text-[10px] text-muted-foreground">
              {saving === "saving" ? "Salvando…" : saving === "saved" ? "Salvo" : ""}
            </span>
            <button
              type="button"
              onClick={() => setReading((r) => !r)}
              className="flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-xs text-muted-foreground hover:text-foreground"
            >
              {reading ? <Pencil className="size-3" /> : <BookOpen className="size-3" />}
              {reading ? "Editar" : "Ler"}
            </button>
            <button
              type="button"
              onClick={() => save({ shared: !note.shared })}
              title={note.shared ? "Os jogadores podem ler esta página" : "Só você vê esta página"}
              className={`flex items-center gap-1 rounded-md border px-2 py-1 text-xs ${note.shared ? "border-primary/50 bg-primary/15 text-foreground" : "border-white/10 text-muted-foreground hover:text-foreground"}`}
            >
              {note.shared ? <Eye className="size-3" /> : <EyeOff className="size-3" />}
              {note.shared ? "Jogadores veem" : "Só o mestre"}
            </button>
            <button
              type="button"
              onClick={onDelete}
              className="rounded-md p-1.5 text-muted-foreground hover:text-destructive"
              aria-label="Apagar página"
            >
              <Trash2 className="size-3.5" />
            </button>
          </>
        )}
      </div>
      {reading ? (
        <div
          className="scrollbar-thin-dark flex-1 space-y-3 overflow-y-auto px-6 py-5 text-sm leading-relaxed text-foreground/90 [&_a]:text-primary [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-primary/50 [&_blockquote]:pl-3 [&_blockquote]:italic [&_h1]:font-display [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:text-foreground [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-foreground [&_h3]:font-semibold [&_h3]:text-foreground [&_hr]:border-white/10 [&_li]:ml-5 [&_ol]:list-decimal [&_strong]:text-foreground [&_ul]:list-disc"
          onDoubleClick={() => isGm && setReading(false)}
        >
          {content.trim() ? (
            <ReactMarkdown>{content}</ReactMarkdown>
          ) : (
            <p className="text-muted-foreground">Página vazia.</p>
          )}
        </div>
      ) : (
        <textarea
          autoFocus
          value={content}
          onChange={(e) => {
            setContent(e.target.value);
            save({ content: e.target.value });
          }}
          placeholder={
            "Escreva livremente…\n\n# Título\n## Subtítulo\n- lista\n**negrito**, *itálico*"
          }
          className="scrollbar-thin-dark flex-1 resize-none bg-[repeating-linear-gradient(transparent,transparent_27px,oklch(1_0_0/0.04)_28px)] bg-transparent px-6 py-5 font-mono text-sm leading-7 text-foreground outline-none placeholder:text-muted-foreground/40"
        />
      )}
    </section>
  );
}
