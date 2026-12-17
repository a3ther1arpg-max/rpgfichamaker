import { getDocumentUrl } from "@/lib/public-docs.functions";
import { showDocument } from "@/lib/document-files";
import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, ChevronDown, ExternalLink, Loader2, Save, ScrollText } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { KIND_LABEL, SYSTEM_LABEL, type SheetKind, type SystemId } from "@/lib/sheets";

export type Citation = {
  document_id?: string;
  title?: string;
  page?: number | null;
  source: string;
  content: string;
};
export type SheetRef = {
  id?: string;
  draft?: Record<string, unknown>;
  name: string;
  system: SystemId;
  kind: SheetKind;
  level: number;
  issues?: { level: string; message: string }[];
};

/** Junta citações e fichas a partir das ferramentas (ao vivo) ou da metadata salva (histórico). */
export function collectExtras(parts: Record<string, unknown>[], metadata: unknown) {
  const citations: Citation[] = [];
  const sheets: SheetRef[] = [];
  for (const p of parts) {
    const out = p["output"] as Record<string, unknown> | undefined;
    if (p["state"] !== "output-available" || !out) continue;
    if (p["type"] === "tool-search_documents")
      citations.push(...((out["results"] as Citation[]) ?? []));
    if (p["type"] === "tool-create_character_sheet" && (out["id"] || out["draft"]))
      sheets.push(out as unknown as SheetRef);
  }
  const meta = metadata as { citations?: Citation[]; sheets?: SheetRef[] } | undefined;
  if (citations.length === 0 && meta?.citations) citations.push(...meta.citations);
  if (sheets.length === 0 && meta?.sheets) sheets.push(...meta.sheets);
  // dedup por documento+página+início do trecho
  const seen = new Set<string>();
  const uniq = citations.filter((c) => {
    const k = `${c.document_id}-${c.page}-${c.content.slice(0, 40)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { citations: uniq, sheets };
}

export function SheetCards({ sheets, threadId }: { sheets: SheetRef[]; threadId?: string }) {
  if (sheets.length === 0) return null;
  return (
    <div className="mt-3 space-y-2">
      {sheets.map((s, i) => (
        <SheetCard key={s.id ?? `draft-${i}-${s.name}`} sheet={s} threadId={threadId} />
      ))}
    </div>
  );
}

function SheetCard({ sheet: s, threadId }: { sheet: SheetRef; threadId?: string | undefined }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const errors = s.issues?.filter((i) => i.level === "erro").length ?? 0;
  const fixes = s.issues?.filter((i) => i.level === "correção").length ?? 0;

  // Rascunho já salvo antes (mesmo nome, mesmo tópico)?
  const { data: existingId } = useQuery({
    queryKey: ["draft-saved", threadId, s.name],
    enabled: !s.id && !!threadId,
    queryFn: async () => {
      const { data } = await supabase
        .from("characters")
        .select("id")
        .eq("thread_id", threadId!)
        .eq("name", s.name)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return data?.id ?? null;
    },
  });
  const id = s.id ?? savedId ?? existingId ?? null;

  async function save() {
    if (!s.draft) return;
    setSaving(true);
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return setSaving(false);
    const { data, error } = await supabase
      .from("characters")
      .insert({
        user_id: u.user.id,
        thread_id: threadId ?? null,
        name: s.name,
        system: s.system,
        kind: s.kind,
        data: s.draft as never,
      })
      .select("id")
      .single();
    setSaving(false);
    if (error || !data) return alert(`Falha ao salvar: ${error?.message ?? ""}`);
    setSavedId(data.id);
    queryClient.invalidateQueries({ queryKey: ["characters"] });
    navigate({ to: "/fichas/$id", params: { id: data.id } });
  }

  const body = (
    <>
      <ScrollText className="size-6 shrink-0 text-primary" />
      <div className="min-w-0 flex-1">
        <div className="truncate font-display font-semibold text-foreground">{s.name}</div>
        <div className="text-xs text-muted-foreground">
          {KIND_LABEL[s.kind] ?? "Ficha"} · {SYSTEM_LABEL[s.system] ?? s.system} ·{" "}
          {s.system === "ordem" ? `NEX ${s.level}%` : `Nível ${s.level}`}
          {fixes > 0 && ` · ${fixes} correção(ões)`}
          {errors > 0 && <span className="text-destructive"> · {errors} erro(s)</span>}
        </div>
      </div>
    </>
  );

  if (id) {
    return (
      <Link
        to="/fichas/$id"
        params={{ id }}
        className="flex items-center gap-3 rounded-xl border border-primary/40 bg-card px-4 py-3 transition-colors hover:border-primary hover:bg-accent"
      >
        {body}
        <span className="text-xs font-semibold text-primary">Salva · Abrir ficha →</span>
      </Link>
    );
  }
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3">
      {body}
      <button
        onClick={save}
        disabled={saving || !s.draft}
        className="flex shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
      >
        {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
        Salvar em Fichas
      </button>
    </div>
  );
}

export function CitationList({ citations }: { citations: Citation[] }) {
  const [open, setOpen] = useState<Citation | null>(null);
  const [expanded, setExpanded] = useState(false);
  if (citations.length === 0) return null;

  async function openPdf(c: Citation) {
    if (!c.document_id) return;
    const w = window.open("", "_blank");
    try {
      const { urls } = await getDocumentUrl({ data: { id: c.document_id } });
      await showDocument(w, urls, c.page ?? 1);
    } catch {
      w?.close(); /* sem acesso */
    }
  }

  // Agrupa por livro e mostra as páginas; a lista fica fechada até o usuário abrir.
  const unique = citations.filter(
    (c, i) => citations.findIndex((x) => x.source === c.source && x.content === c.content) === i,
  );
  const books = [
    ...new Set(unique.map((c) => c.title ?? c.source.split(" —")[0]!.split(" - p")[0]!)),
  ];
  const pages = [
    ...new Set(unique.map((c) => c.page).filter((p): p is number => typeof p === "number")),
  ].sort((a, b) => a - b);

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        className="inline-flex max-w-full items-center gap-2 rounded-full border border-border bg-card/70 px-3 py-1 text-xs text-muted-foreground transition-colors hover:border-white/20 hover:text-foreground"
      >
        <BookOpen className="size-3.5 shrink-0 text-primary" />
        <span className="truncate">
          {unique.length} fonte{unique.length > 1 ? "s" : ""} ·{" "}
          {books.length === 1 ? books[0] : `${books.length} livros`}
          {pages.length > 0 &&
            ` · pág. ${pages.slice(0, 6).join(", ")}${pages.length > 6 ? "…" : ""}`}
        </span>
        <ChevronDown
          className={`size-3.5 shrink-0 transition-transform ${expanded ? "" : "-rotate-90"}`}
        />
      </button>
      {expanded && (
        <div className="mt-2 flex flex-wrap gap-1.5 animate-rise">
          {unique.map((c, i) => (
            <button
              key={i}
              onClick={() => setOpen(c)}
              className="flex items-center gap-1.5 rounded-full border border-border bg-secondary/60 px-2.5 py-1 text-xs text-foreground transition-colors hover:border-primary"
            >
              <BookOpen className="size-3 text-primary" />
              <span className="max-w-[220px] truncate">{c.page ? `pág. ${c.page}` : c.source}</span>
            </button>
          ))}
        </div>
      )}
      <Dialog open={!!open} onOpenChange={(v) => !v && setOpen(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-display">{open?.source}</DialogTitle>
          </DialogHeader>
          <blockquote className="scrollbar-thin-dark max-h-[55vh] overflow-y-auto border-l-2 border-primary pl-4 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
            {open?.content}
          </blockquote>
          {open?.document_id && (
            <button
              onClick={() => open && openPdf(open)}
              className="flex w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
            >
              <ExternalLink className="size-4" /> Abrir o PDF{" "}
              {open.page ? `na página ${open.page}` : ""}
            </button>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
