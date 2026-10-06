import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { FileUp, Link2, Loader2, X } from "lucide-react";
import { importSheet } from "@/lib/import-sheet.functions";

async function pdfToText(file: File) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const out: string[] = [];
  for (let i = 1; i <= Math.min(pdf.numPages, 30); i++) {
    const page = await pdf.getPage(i);
    const tc = await page.getTextContent();
    out.push(tc.items.map((it) => ("str" in it ? it.str : "")).join(" "));
    // Campos de formulário preenchidos (fichas editáveis)
    const ann = await page.getAnnotations();
    const fields = ann
      .filter((a: { fieldName?: string; fieldValue?: unknown }) => a.fieldName && a.fieldValue !== undefined && a.fieldValue !== "" && a.fieldValue !== "Off")
      .map((a: { fieldName?: string; fieldValue?: unknown }) => `${a.fieldName}: ${String(a.fieldValue)}`);
    if (fields.length) out.push("CAMPOS DO FORMULÁRIO:\n" + fields.join("\n"));
  }
  return out.join("\n\n");
}

function toBase64(buf: ArrayBuffer) {
  let s = "";
  const b = new Uint8Array(buf);
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

export function ImportSheetButton() {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = useServerFn(importSheet);
  const navigate = useNavigate();
  const qc = useQueryClient();

  async function go() {
    setErr(null);
    if (!url.trim() && !file) return setErr("Cole um link ou escolha um PDF.");
    setBusy(true);
    try {
      let payload: { url?: string; text?: string; pdfBase64?: string } = {};
      if (file) {
        const text = await pdfToText(file);
        payload = { text };
        if (file.size <= 8 * 1024 * 1024) payload.pdfBase64 = toBase64(await file.arrayBuffer());
      } else payload = { url: url.trim() };
      const res = await run({ data: { ...payload, save: true } });
      qc.invalidateQueries({ queryKey: ["characters"] });
      setOpen(false);
      navigate({ to: "/fichas/$id", params: { id: res.id } });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Falha ao importar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button onClick={() => setOpen(true)} className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-semibold text-foreground hover:border-primary hover:bg-accent">
        <FileUp className="size-4" /> Importar ficha
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4" onClick={() => !busy && setOpen(false)}>
          <div className="w-full max-w-md space-y-4 rounded-xl border border-border bg-card p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-foreground">Importar ficha</h2>
              <button onClick={() => setOpen(false)} disabled={busy} aria-label="Fechar" className="text-muted-foreground hover:text-foreground"><X className="size-4" /></button>
            </div>
            <label className="block text-xs text-muted-foreground">
              Link do C.R.I.S. (ou outra página com a ficha)
              <div className="mt-1 flex items-center gap-2 rounded-lg border border-border bg-background px-3">
                <Link2 className="size-4 text-muted-foreground" />
                <input value={url} onChange={(e) => { setUrl(e.target.value); setFile(null); }} placeholder="https://crisordemparanormal.com/..." className="w-full bg-transparent py-2 text-sm text-foreground focus:outline-none" />
              </div>
            </label>
            <div className="text-center text-xs text-muted-foreground">ou</div>
            <label className="flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-dashed border-border px-3 py-5 text-sm text-muted-foreground hover:border-primary">
              <FileUp className="size-5 text-primary" />
              {file ? <span className="text-foreground">{file.name}</span> : "Escolher PDF da ficha (Tormenta20, Ordem...)"}
              <input type="file" accept="application/pdf" className="hidden" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setUrl(""); }} />
            </label>
            {err && <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{err}</p>}
            <button onClick={go} disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60">
              {busy ? <><Loader2 className="size-4 animate-spin" /> Lendo a ficha...</> : "Importar"}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
