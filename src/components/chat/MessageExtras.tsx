import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { BookOpen, ExternalLink, ScrollText } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { KIND_LABEL, SYSTEM_LABEL, type SheetKind, type SystemId } from "@/lib/sheets";

export type Citation = { document_id?: string; title?: string; page?: number | null; source: string; content: string };
export type SheetRef = { id: string; name: string; system: SystemId; kind: SheetKind; level: number; issues?: { level: string; message: string }[] };

/** Junta citações e fichas a partir das ferramentas (ao vivo) ou da metadata salva (histórico). */
export function collectExtras(parts: Record<string, unknown>[], metadata: unknown) {
  const citations: Citation[] = [];
  const sheets: SheetRef[] = [];
  for (const p of parts) {
    const out = p["output"] as Record<string, unknown> | undefined;
    if (p["state"] !== "output-available" || !out) continue;
    if (p["type"] === "tool-search_documents") citations.push(...((out["results"] as Citation[]) ?? []));
    if (p["type"] === "tool-create_character_sheet" && out["id"]) sheets.push(out as unknown as SheetRef);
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

export function SheetCards({ sheets }: { sheets: SheetRef[] }) {
  if (sheets.length === 0) return null;
  return (
    <div className="mt-3 space-y-2">
      {sheets.map((s) => {
        const errors = s.issues?.filter((i) => i.level === "erro").length ?? 0;
        const fixes = s.issues?.filter((i) => i.level === "correção").length ?? 0;
        return (
          <Link
            key={s.id}
            to="/fichas/$id"
            params={{ id: s.id }}
            className="flex items-center gap-3 rounded-xl border border-primary/40 bg-card px-4 py-3 transition-colors hover:border-primary hover:bg-accent"
          >
            <ScrollText className="size-6 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-display font-semibold text-foreground">{s.name}</div>
              <div className="text-xs text-muted-foreground">
                {KIND_LABEL[s.kind] ?? "Ficha"} · {SYSTEM_LABEL[s.system] ?? s.system} · {s.system === "ordem" ? `NEX ${s.level}%` : `Nível ${s.level}`}
                {fixes > 0 && ` · ${fixes} correção(ões)`}
                {errors > 0 && <span className="text-destructive"> · {errors} erro(s)</span>}
              </div>
            </div>
            <span className="text-xs font-semibold text-primary">Abrir ficha →</span>
          </Link>
        );
      })}
    </div>
  );
}

export function CitationList({ citations }: { citations: Citation[] }) {
  const [open, setOpen] = useState<Citation | null>(null);
  if (citations.length === 0) return null;

  async function openPdf(c: Citation) {
    if (!c.document_id) return;
    const { data: doc } = await supabase.from("documents").select("storage_path").eq("id", c.document_id).maybeSingle();
    if (!doc) return;
    const { data } = await supabase.storage.from("documents").createSignedUrl(doc.storage_path, 3600);
    if (data?.signedUrl) window.open(`${data.signedUrl}#page=${c.page ?? 1}`, "_blank", "noopener");
  }

  return (
    <div className="mt-3">
      <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Fontes dos seus documentos</div>
      <div className="flex flex-wrap gap-1.5">
        {citations.map((c, i) => (
          <button
            key={i}
            onClick={() => setOpen(c)}
            className="flex items-center gap-1.5 rounded-full border border-border bg-secondary/60 px-2.5 py-1 text-xs text-foreground transition-colors hover:border-primary"
          >
            <BookOpen className="size-3 text-primary" />
            <span className="max-w-[220px] truncate">{c.source}</span>
          </button>
        ))}
      </div>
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
              <ExternalLink className="size-4" /> Abrir o PDF {open.page ? `na página ${open.page}` : ""}
            </button>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
