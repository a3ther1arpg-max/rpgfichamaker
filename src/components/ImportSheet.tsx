import { useState } from "react";
import { Portal } from "@/components/Portal";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { FileUp, Link2, Loader2, X } from "lucide-react";
import { importSheet } from "@/lib/import-sheet.functions";

async function pdfToText(file: File) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = (
    await import("pdfjs-dist/build/pdf.worker.min.mjs?url")
  ).default;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const out: string[] = [];
  for (let i = 1; i <= Math.min(pdf.numPages, 30); i++) {
    const page = await pdf.getPage(i);
    const tc = await page.getTextContent();
    out.push(tc.items.map((it) => ("str" in it ? it.str : "")).join(" "));
    // Campos de formulário preenchidos (fichas editáveis)
    const ann = await page.getAnnotations();
    const fields = ann
      .filter(
        (a: { fieldName?: string; fieldValue?: unknown }) =>
          a.fieldName &&
          a.fieldValue !== undefined &&
          a.fieldValue !== "" &&
          a.fieldValue !== "Off",
      )
      .map(
        (a: { fieldName?: string; fieldValue?: unknown }) =>
          `${a.fieldName}: ${String(a.fieldValue)}`,
      );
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
  const [mode, setMode] = useState<"link" | "file">("link");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = useServerFn(importSheet);
  const navigate = useNavigate();
  const qc = useQueryClient();

  async function go() {
    setErr(null);
    if (!url.trim() && !file) return setErr("Cole um link ou escolha um arquivo.");
    setBusy(true);
    try {
      let payload: { url?: string; text?: string; pdfBase64?: string; json?: unknown } = {};
      if (file && /\.json$/i.test(file.name)) {
        if (file.size > 5 * 1024 * 1024) throw new Error("Arquivo JSON grande demais (máx. 5 MB).");
        try {
          payload = { json: JSON.parse(await file.text()) };
        } catch {
          throw new Error("Esse arquivo não é um JSON válido.");
        }
      } else if (file) {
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
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-1.5 rounded-lg border border-border bg-card/60 px-3 py-2 text-sm font-semibold text-foreground transition-colors hover:border-primary/50"
      >
        <FileUp className="size-4 text-primary" /> Importar ficha
      </button>
      {open && (
        <Portal>
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
            onClick={() => !busy && setOpen(false)}
          >
            <div
              className="w-full max-w-lg animate-rise rounded-2xl border border-white/10 bg-card p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="font-logo text-xl font-black text-foreground">Importar ficha</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    A ficha entra como privada. Depois você decide se ela fica pública.
                  </p>
                </div>
                <button
                  onClick={() => setOpen(false)}
                  disabled={busy}
                  aria-label="Fechar"
                  className="rounded-md p-1 text-muted-foreground hover:bg-white/5 hover:text-foreground"
                >
                  <X className="size-4" />
                </button>
              </div>

              <div className="mt-5 grid grid-cols-2 rounded-xl border border-white/10 bg-black/30 p-1 text-sm">
                {(["link", "file"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setMode(m);
                      setErr(null);
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-lg py-2 font-medium transition-colors ${mode === m ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"}`}
                  >
                    {m === "link" ? <Link2 className="size-4" /> : <FileUp className="size-4" />}{" "}
                    {m === "link" ? "Link" : "Arquivo"}
                  </button>
                ))}
              </div>

              {mode === "link" ? (
                <div className="mt-4 space-y-3">
                  <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/30 px-3 focus-within:border-primary/50">
                    <Link2 className="size-4 text-muted-foreground" />
                    <input
                      autoFocus
                      value={url}
                      onChange={(e) => {
                        setUrl(e.target.value);
                        setFile(null);
                      }}
                      placeholder="Cole o link da ficha"
                      className="w-full bg-transparent py-3 text-sm text-foreground focus:outline-none"
                    />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {[
                      ["C.R.I.S.", "Ordem Paranormal", "crisordemparanormal.com/agente/..."],
                      ["Fichas de Nimb", "Tormenta20", "fichasdenimb.com.br/ficha/..."],
                    ].map(([n, sys, ex]) => (
                      <div
                        key={n}
                        className="rounded-xl border border-white/[0.07] bg-black/20 px-3 py-2.5"
                      >
                        <div className="text-xs font-semibold text-foreground">
                          {n} <span className="font-normal text-muted-foreground">· {sys}</span>
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                          {ex}
                        </div>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Outros sites também funcionam: a IA lê a página e monta a ficha.
                  </p>
                </div>
              ) : (
                <label className="mt-4 flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-white/15 px-4 py-8 text-center text-sm text-muted-foreground transition-colors hover:border-primary/50">
                  <FileUp className="size-6 text-primary" />
                  {file ? (
                    <span className="font-medium text-foreground">{file.name}</span>
                  ) : (
                    <span className="font-medium text-foreground">Escolher arquivo</span>
                  )}
                  <span className="text-xs">
                    <b className="text-foreground/80">.json</b> (Foundry/Tormenta20, Fichas de Nimb,
                    FichaMaker) ou <b className="text-foreground/80">.pdf</b>
                  </span>
                  <input
                    type="file"
                    accept=".json,application/json,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      setFile(e.target.files?.[0] ?? null);
                      setUrl("");
                    }}
                  />
                </label>
              )}

              {err && (
                <p className="mt-4 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {err}
                </p>
              )}
              <button
                onClick={go}
                disabled={busy}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground shadow-[0_10px_28px_-10px_var(--crimson-glow)] transition-all hover:brightness-110 disabled:opacity-60"
              >
                {busy ? (
                  <>
                    <Loader2 className="size-4 animate-spin" /> Lendo a ficha...
                  </>
                ) : (
                  "Importar"
                )}
              </button>
            </div>
          </div>
        </Portal>
      )}
    </>
  );
}
