import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, BookOpen, ExternalLink, FileText, Globe, Loader2, Lock, RotateCw, Send, Trash2, Upload, X } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { useSession } from "@/hooks/use-session";
import { createDocumentUpload, deleteDocumentFile, getDocumentUrl } from "@/lib/public-docs.functions";
import { supabase } from "@/integrations/supabase/client";
import { ingestPdf, isIngesting, pumpEmbeddingQueue, useIngestJobs } from "@/lib/pdf-ingest";
import { fetchDocument, showDocument } from "@/lib/document-files";

export const Route = createFileRoute("/_app/biblioteca")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Biblioteca — FichaMaker" },
      { name: "description", content: "Seus livros de regras, suplementos e documentos de RPG." },
      { property: "og:title", content: "Biblioteca — FichaMaker" },
      { property: "og:description", content: "Seus livros de regras, suplementos e documentos de RPG." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: BibliotecaPage,
});

const CATEGORIES = [
  { value: "rulebook", label: "Livro de regras" },
  { value: "supplement", label: "Suplemento" },
  { value: "bestiary", label: "Bestiário" },
  { value: "lore", label: "Lore / Cenário" },
  { value: "homebrew", label: "Homebrew" },
  { value: "sheet", label: "Ficha de personagem" },
  { value: "other", label: "Outro" },
];

const SYSTEMS = ["Ordem Paranormal", "Tormenta20", "D&D 5e", "Pathfinder", "Call of Cthulhu", "Outro"];

function groupBySystem<T extends { system: string | null }>(list: T[]) {
  const map = new Map<string, T[]>();
  for (const d of list) {
    const k = d.system?.trim() || "Sem sistema";
    map.set(k, [...(map.get(k) ?? []), d]);
  }
  return [...map.entries()].sort((a, b) => (a[0] === "Sem sistema" ? 1 : b[0] === "Sem sistema" ? -1 : a[0].localeCompare(b[0])));
}

const MAX_SIZE = 1024 * 1024 * 1024; // 1GB
// Limite por arquivo do Supabase Storage no plano grátis é 50 MB. Sem a R2, PDFs maiores
// são guardados em partes de 45 MB e juntados de novo no navegador para abrir.
const STORAGE_MAX_SIZE = 50 * 1024 * 1024;
const PART_SIZE = 45 * 1024 * 1024;

function formatSize(bytes: number) {
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;
}

function BibliotecaPage() {
  const queryClient = useQueryClient();
  const jobs = useIngestJobs();
  const fileRef = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [category, setCategory] = useState("rulebook");
  const [system, setSystem] = useState("Ordem Paranormal");
  const [tab, setTab] = useState<"mine" | "public">("mine");
  const { session } = useSession();
  const userId = session?.user.id;
  const openDoc = useServerFn(getDocumentUrl);
  const prepareUpload = useServerFn(createDocumentUpload);
  const deleteFile = useServerFn(deleteDocumentFile);

  const { data: documents = [], isLoading } = useQuery({
    queryKey: ["documents"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("documents")
        .select("id, user_id, visibility, title, system, category, status, progress, page_count, error, storage_path, created_at, extracted")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const mine = documents.filter((d) => d.user_id === userId);
  const publicDocs = documents.filter((d) => d.visibility === "public" && d.status === "ready");

  async function toggleVisibility(id: string, isPublic: boolean) {
    const { error } = await supabase.from("documents").update({ visibility: isPublic ? "private" : "public" }).eq("id", id);
    if (error) alert(`Não foi possível mudar: ${error.message}`);
    queryClient.invalidateQueries({ queryKey: ["documents"] });
  }

  async function open(id: string) {
    const w = window.open("", "_blank");
    try {
      const { urls } = await openDoc({ data: { id } });
      await showDocument(w, urls);
    } catch (e) {
      w?.close();
      alert((e as Error).message);
    }
  }

  // Atualização em tempo real
  useEffect(() => {
    const channel = supabase
      .channel("documents-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "documents" }, () => {
        queryClient.invalidateQueries({ queryKey: ["documents"] });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient]);

  // Continua a indexação em segundo plano de documentos já lidos
  const hasIndexing = mine.some((d) => d.status === "processing" && d.extracted);
  useEffect(() => {
    if (hasIndexing) void pumpEmbeddingQueue();
  }, [hasIndexing]);

  function pick(list: FileList | null | undefined) {
    setUploadError(null);
    const files = Array.from(list ?? []);
    if (fileRef.current) fileRef.current.value = "";
    const ok: File[] = [];
    for (const file of files) {
      if (file.type !== "application/pdf") setUploadError(`"${file.name}" não é PDF e foi ignorado.`);
      else if (file.size > MAX_SIZE) setUploadError(`"${file.name}" excede o limite de 1GB.`);
      else ok.push(file);
    }
    setSelected((prev) => [...prev, ...ok]);
  }

  async function send() {
    if (selected.length === 0) return;
    const files = selected;
    setUploading(true);
    setUploadError(null);
    setSelected([]);
    await Promise.all(files.map((f) => sendOne(f)));
    setUploading(false);
  }

  async function sendOne(file: File) {
    try {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) throw new Error("Sessão expirada. Entre novamente.");
      const path = `${userData.user.id}/${crypto.randomUUID()}.pdf`;

      const { data: doc, error: insertError } = await supabase
        .from("documents")
        .insert({
          user_id: userData.user.id,
          title: file.name.replace(/\.pdf$/i, ""),
          system: system || null,
          category,
          storage_path: path,
        })
        .select("id")
        .single();
      if (insertError) throw insertError;

      const markFailed = async (message: string) => {
        await supabase.from("documents").update({ status: "error", error: `Falha no envio: ${message}` }).eq("id", doc.id);
      };

      // Cloudflare R2 (sem limite de 50 MB), quando configurada no servidor
      const { url: r2Url } = await prepareUpload({ data: { id: doc.id } });
      if (r2Url) {
        // Envio do arquivo e leitura do texto acontecem ao mesmo tempo
        const upload = fetch(r2Url, { method: "PUT", body: file, headers: { "Content-Type": "application/pdf" } }).then(async (res) => {
          if (!res.ok) {
            await markFailed(`servidor de arquivos respondeu ${res.status}`);
            throw new Error(`Falha no envio de "${file.name}" (${res.status}).`);
          }
        });
        void ingestPdf(doc.id, file);
        await upload;
        return;
      }

      if (file.size > STORAGE_MAX_SIZE) {
        // Grande demais para um arquivo só no Supabase Storage: envia em partes de 45 MB.
        const count = Math.ceil(file.size / PART_SIZE);
        const { error: pathError } = await supabase
          .from("documents")
          .update({ storage_path: `${path}#parts=${count}` })
          .eq("id", doc.id);
        if (pathError) throw pathError;
        const upload = (async () => {
          for (let i = 0; i < count; i++) {
            const part = file.slice(i * PART_SIZE, (i + 1) * PART_SIZE);
            const { error } = await supabase.storage
              .from("documents")
              .upload(`${path}.part${i}`, part, { contentType: "application/octet-stream" });
            if (error) {
              await markFailed(`parte ${i + 1} de ${count}: ${error.message}`);
              throw error;
            }
          }
        })();
        void ingestPdf(doc.id, file);
        await upload;
        return;
      }

      const upload = supabase.storage
        .from("documents")
        .upload(path, file, { contentType: "application/pdf" })
        .then(async ({ error }) => {
          if (error) {
            await markFailed(error.message);
            throw error;
          }
        });
      void ingestPdf(doc.id, file);
      await upload;
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Falha no upload.");
    }
  }

  async function reprocess(id: string) {
    let data: Blob | null = null;
    try {
      const { urls } = await openDoc({ data: { id } });
      data = await fetchDocument(urls);
    } catch {
      data = null;
    }
    if (!data) {
      await supabase.from("documents").update({ status: "error", error: "Arquivo não encontrado. Envie o PDF novamente." }).eq("id", id);
      return;
    }
    void ingestPdf(id, data);
  }

  async function remove(id: string) {
    if (!confirm("Excluir este documento da biblioteca?")) return;
    try {
      await deleteFile({ data: { id } });
    } catch (e) {
      alert(`Não foi possível excluir o arquivo: ${(e as Error).message}`);
      return;
    }
    await supabase.from("documents").delete().eq("id", id);
    queryClient.invalidateQueries({ queryKey: ["documents"] });
  }

  return (
    <div className="scrollbar-thin-dark flex-1 overflow-y-auto px-4 py-8">
      <div className="mx-auto w-full max-w-3xl">
        <h1 className="font-display text-2xl font-bold text-glow-crimson text-foreground">Biblioteca</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Envie livros de regras, suplementos e homebrews. A IA consulta estes documentos antes de responder.
        </p>

        <div className="mt-6 rounded-2xl border border-border bg-card p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-lg border border-input bg-background px-3 py-2.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
            <select
              value={system}
              onChange={(e) => setSystem(e.target.value)}
              className="rounded-lg border border-input bg-background px-3 py-2.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              {SYSTEMS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf"
            multiple
            className="hidden"
            onChange={(e) => pick(e.target.files)}
          />
          {selected.length > 0 ? (
            <div className="mt-3 space-y-2 rounded-lg border border-primary/50 bg-primary/5 px-4 py-3">
              {selected.map((f, i) => (
                <div key={i} className="flex items-center gap-3">
                  <FileText className="size-5 shrink-0 text-primary" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">{f.name}</p>
                    <p className="text-xs text-muted-foreground">{formatSize(f.size)}</p>
                  </div>
                  <button
                    onClick={() => setSelected((prev) => prev.filter((_, j) => j !== i))}
                    disabled={uploading}
                    className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                    aria-label="Remover arquivo"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              ))}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                  className="rounded-lg border border-border px-3 py-2 text-sm text-foreground hover:border-primary"
                >
                  Adicionar mais
                </button>
                <button
                  onClick={send}
                  disabled={uploading}
                  className="flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {uploading ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                  Enviar {selected.length > 1 ? `${selected.length} arquivos` : ""}
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                pick(e.dataTransfer.files);
              }}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-primary/50 bg-primary/5 px-4 py-6 text-sm font-medium text-foreground transition-colors hover:bg-primary/10 disabled:opacity-50"
            >
              {uploading ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4 text-primary" />}
              {uploading ? "Enviando arquivo..." : "Escolher PDFs (vários de uma vez, máx. 1GB cada)"}
            </button>
          )}
          {uploadError && <p className="mt-2 text-sm text-destructive">{uploadError}</p>}
          <p className="mt-2 text-xs text-muted-foreground">
            A leitura do PDF acontece nesta aba (um por vez). Depois que a barra passa de 40%, a indexação continua no servidor — pode fechar a aba.
          </p>
        </div>

        <div className="mt-8 flex gap-2 border-b border-border">
          {(["mine", "public"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === t ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
            >
              {t === "mine" ? `Meus livros (${mine.length})` : `Biblioteca pública (${publicDocs.length})`}
            </button>
          ))}
        </div>

        {tab === "public" && (
          <div className="mt-4 space-y-6">
            <p className="text-xs text-muted-foreground">Livros que a comunidade deixou públicos. A IA também consulta estes livros.</p>
            {publicDocs.length === 0 && <p className="text-sm text-muted-foreground">Nenhum livro público ainda.</p>}
            {groupBySystem(publicDocs).map(([sys, list]) => (
              <section key={sys}>
                <h2 className="mb-2 font-display text-lg font-semibold text-primary">{sys}</h2>
                <div className="space-y-2">
                  {list.map((doc) => (
                    <div key={doc.id} className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3">
                      <FileText className="size-5 shrink-0 text-primary" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">{doc.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {CATEGORIES.find((c) => c.value === doc.category)?.label}
                          {doc.page_count ? ` · ${doc.page_count} páginas` : ""}
                          {doc.user_id === userId ? " · seu" : ""}
                        </p>
                      </div>
                      <button onClick={() => open(doc.id)} className="flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-foreground hover:border-primary">
                        <ExternalLink className="size-3.5" /> Abrir
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        <div className={`mt-4 space-y-6 ${tab === "mine" ? "" : "hidden"}`}>
          {isLoading && <p className="text-sm text-muted-foreground">Carregando...</p>}
          {!isLoading && mine.length === 0 && (
            <div className="rounded-xl border border-border bg-card p-8 text-center">
              <BookOpen className="mx-auto mb-3 size-8 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                Sua biblioteca está vazia. Envie um PDF para a IA consultar nas respostas.
              </p>
            </div>
          )}
          {groupBySystem(mine).map(([sys, list]) => (
          <section key={sys}>
          <h2 className="mb-2 font-display text-lg font-semibold text-primary">{sys}</h2>
          <div className="space-y-2">
          {list.map((doc) => {
            const job = jobs[doc.id];
            const active = !!job || isIngesting(doc.id);
            const progress = Math.round(job?.progress ?? doc.progress ?? 0);
            const stalled = doc.status === "processing" && !active && !doc.extracted;
            return (
              <div key={doc.id} className="rounded-xl border border-border bg-card px-4 py-3">
                <div className="flex items-center gap-3">
                  <FileText className="size-5 shrink-0 text-primary" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">{doc.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {CATEGORIES.find((c) => c.value === doc.category)?.label}
                      {doc.system ? ` · ${doc.system}` : ""}
                      {doc.page_count ? ` · ${doc.page_count} páginas` : ""}
                    </p>
                  </div>
                  {doc.status === "processing" && (
                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Loader2 className="size-3.5 animate-spin" /> {progress}%
                    </span>
                  )}
                  {doc.status === "ready" && <span className="text-xs font-medium text-primary">Pronto</span>}
                  {doc.status === "error" && (
                    <span className="flex items-center gap-1.5 text-xs text-destructive">
                      <AlertCircle className="size-3.5" /> Erro
                    </span>
                  )}
                  {(doc.status === "error" || stalled) && (
                    <button
                      onClick={() => reprocess(doc.id)}
                      className="flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-foreground hover:border-primary"
                    >
                      <RotateCw className="size-3.5" /> {stalled ? "Retomar" : "Reprocessar"}
                    </button>
                  )}
                  {doc.status !== "error" && (
                    <button
                      onClick={() => toggleVisibility(doc.id, doc.visibility === "public")}
                      title={doc.visibility === "public" ? "Público — clique para tornar privado" : "Privado — clique para publicar"}
                      className={`flex items-center gap-1 rounded-md border px-2 py-1 text-xs ${doc.visibility === "public" ? "border-primary text-primary" : "border-border text-muted-foreground hover:border-primary"}`}
                    >
                      {doc.visibility === "public" ? <Globe className="size-3.5" /> : <Lock className="size-3.5" />}
                      {doc.visibility === "public" ? "Público" : "Privado"}
                    </button>
                  )}
                  {!active && (
                    <button
                      onClick={() => remove(doc.id)}
                      className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-destructive"
                      aria-label="Excluir documento"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>
                {doc.status === "processing" && (
                  <div className="mt-2.5">
                    <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                      <div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${progress}%` }} />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {job?.phase ??
                        (stalled
                          ? "Leitura interrompida — clique em Retomar."
                          : doc.extracted
                            ? "Indexando em segundo plano — pode fechar a aba."
                            : "Lendo em outra aba...")}
                    </p>
                  </div>
                )}
                {doc.error && <p className={`mt-1.5 text-xs ${doc.status === "error" ? "text-destructive" : "text-muted-foreground"}`}>{doc.error}</p>}
              </div>
            );
          })}
          </div>
          </section>
          ))}
        </div>
      </div>
    </div>
  );
}
