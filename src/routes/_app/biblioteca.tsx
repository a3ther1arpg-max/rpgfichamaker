import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  BookOpen,
  ExternalLink,
  FileText,
  Globe,
  Loader2,
  Lock,
  MoreVertical,
  RotateCw,
  Send,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { useSession } from "@/hooks/use-session";
import {
  createDocumentUpload,
  deleteDocumentFile,
  getDocumentUrl,
} from "@/lib/public-docs.functions";
import { supabase } from "@/integrations/supabase/client";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { detectBook } from "@/lib/detect-book";
import {
  ingestPdf,
  isIngesting,
  pumpEmbeddingQueue,
  useIngestJobs,
  useQueueStatus,
} from "@/lib/pdf-ingest";
import { fetchDocument, showDocument } from "@/lib/document-files";

export const Route = createFileRoute("/_app/biblioteca")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Biblioteca — FichaMaker" },
      { name: "description", content: "Seus livros de regras, suplementos e documentos de RPG." },
      { property: "og:title", content: "Biblioteca — FichaMaker" },
      {
        property: "og:description",
        content: "Seus livros de regras, suplementos e documentos de RPG.",
      },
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

type Picked = {
  id: string;
  file: File;
  system: string | null;
  category: string | null;
  detecting: boolean;
  guessed?: boolean;
};

const SYSTEMS = [
  "Ordem Paranormal",
  "Tormenta20",
  "D&D 5e",
  "Pathfinder",
  "Call of Cthulhu",
  "Outro",
];

function groupBySystem<T extends { system: string | null }>(list: T[]) {
  const map = new Map<string, T[]>();
  for (const d of list) {
    const k = d.system?.trim() || "Sem sistema";
    map.set(k, [...(map.get(k) ?? []), d]);
  }
  return [...map.entries()].sort((a, b) =>
    a[0] === "Sem sistema" ? 1 : b[0] === "Sem sistema" ? -1 : a[0].localeCompare(b[0]),
  );
}

const MAX_SIZE = 1024 * 1024 * 1024; // 1GB
// Limite por arquivo do Supabase Storage no plano grátis é 50 MB. Sem a R2, PDFs maiores
// são guardados em partes de 45 MB e juntados de novo no navegador para abrir.
const STORAGE_MAX_SIZE = 50 * 1024 * 1024;
const PART_SIZE = 45 * 1024 * 1024;

function formatSize(bytes: number) {
  return bytes > 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.ceil(bytes / 1024)} KB`;
}

function BibliotecaPage() {
  const queryClient = useQueryClient();
  const jobs = useIngestJobs();
  const queue = useQueueStatus();
  const fileRef = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<Picked[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  // "" = detectar automaticamente pelo nome e pelas primeiras páginas
  const [category, setCategory] = useState("");
  const [system, setSystem] = useState("");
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
        .select(
          "id, user_id, visibility, title, system, category, status, progress, page_count, error, storage_path, created_at, extracted",
        )
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const mine = documents.filter((d) => d.user_id === userId);
  const publicDocs = documents.filter((d) => d.visibility === "public" && d.status === "ready");

  async function toggleVisibility(id: string, isPublic: boolean) {
    const { error } = await supabase
      .from("documents")
      .update({ visibility: isPublic ? "private" : "public" })
      .eq("id", id);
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
    if (!hasIndexing) return;
    void pumpEmbeddingQueue();
    // Se a fila parar (rede, tempo esgotado), recomeça sozinha enquanto houver livro indexando.
    const timer = setInterval(() => void pumpEmbeddingQueue(), 30_000);
    return () => clearInterval(timer);
  }, [hasIndexing]);

  function pick(list: FileList | null | undefined) {
    setUploadError(null);
    const files = Array.from(list ?? []);
    if (fileRef.current) fileRef.current.value = "";
    const ok: File[] = [];
    for (const file of files) {
      if (file.type !== "application/pdf")
        setUploadError(`"${file.name}" não é PDF e foi ignorado.`);
      else if (file.size > MAX_SIZE) setUploadError(`"${file.name}" excede o limite de 1GB.`);
      else ok.push(file);
    }
    const items: Picked[] = ok.map((file) => ({
      id: crypto.randomUUID(),
      file,
      system: system || null,
      category: category || null,
      detecting: !system || !category,
    }));
    setSelected((prev) => [...prev, ...items]);
    for (const it of items) {
      if (!it.detecting) continue;
      void detectBook(it.file).then((g) =>
        setSelected((prev) =>
          prev.map((p) =>
            p.id === it.id
              ? {
                  ...p,
                  detecting: false,
                  system: p.system ?? g.system ?? "Outro",
                  category: p.category ?? g.category ?? "other",
                  guessed: true,
                }
              : p,
          ),
        ),
      );
    }
  }

  async function send() {
    if (selected.length === 0) return;
    const files = selected;
    setUploading(true);
    setUploadError(null);
    setSelected([]);
    await Promise.all(
      files.map((f) =>
        sendOne(f.file, f.system ?? (system || null), f.category ?? (category || "other")),
      ),
    );
    setUploading(false);
  }

  async function sendOne(file: File, system: string | null, category: string) {
    try {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) throw new Error("Sessão expirada. Entre novamente.");
      const path = `${userData.user.id}/${crypto.randomUUID()}.pdf`;

      const { data: doc, error: insertError } = await supabase
        .from("documents")
        .insert({
          user_id: userData.user.id,
          title: file.name.replace(/\.pdf$/i, ""),
          system,
          category,
          storage_path: path,
        })
        .select("id")
        .single();
      if (insertError) throw insertError;

      const markFailed = async (message: string) => {
        await supabase
          .from("documents")
          .update({ status: "error", error: `Falha no envio: ${message}` })
          .eq("id", doc.id);
      };

      // Cloudflare R2 (sem limite de 50 MB), quando configurada no servidor
      const { url: r2Url } = await prepareUpload({ data: { id: doc.id } });
      if (r2Url) {
        // Envio do arquivo e leitura do texto acontecem ao mesmo tempo
        const upload = fetch(r2Url, {
          method: "PUT",
          body: file,
          headers: { "Content-Type": "application/pdf" },
        }).then(async (res) => {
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
        // Partes enviadas 3 por vez (bem mais rápido que uma a uma).
        const upload = (async () => {
          let next = 0;
          const worker = async () => {
            while (next < count) {
              const i = next++;
              const part = file.slice(i * PART_SIZE, (i + 1) * PART_SIZE);
              const { error } = await supabase.storage
                .from("documents")
                .upload(`${path}.part${i}`, part, {
                  contentType: "application/octet-stream",
                  upsert: true,
                });
              if (error) {
                await markFailed(`parte ${i + 1} de ${count}: ${error.message}`);
                throw error;
              }
            }
          };
          await Promise.all(Array.from({ length: Math.min(3, count) }, worker));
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

  function reprocess(id: string) {
    // O andamento aparece na hora ("Baixando o arquivo"); o download e a leitura seguem na fila.
    ingestPdf(id, async () => {
      const { urls } = await openDoc({ data: { id } });
      return fetchDocument(urls);
    });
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

  const select =
    "rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-foreground focus:border-primary/50 focus:outline-none [&>option]:bg-card";

  const bookCard = (doc: (typeof documents)[number], mineDoc: boolean, i: number) => {
    const job = jobs[doc.id];
    const active = !!job || isIngesting(doc.id);
    const progress = Math.round(job?.progress ?? doc.progress ?? 0);
    const stalled = doc.status === "processing" && !active && !doc.extracted;
    const isPublic = doc.visibility === "public";
    const category = CATEGORIES.find((c) => c.value === doc.category)?.label;
    return (
      <div
        key={doc.id}
        style={{ animationDelay: `${Math.min(i, 12) * 35}ms` }}
        className="group flex animate-rise overflow-hidden rounded-2xl border border-border bg-card/70 hover-crimson"
      >
        {/* "Capa" do livro */}
        <div className="relative flex w-20 shrink-0 flex-col items-center justify-center border-r border-white/[0.06] bg-gradient-to-br from-primary/25 via-[oklch(0.16_0.02_20)] to-black">
          <span className="absolute inset-y-0 left-1.5 w-px bg-white/10" />
          <BookOpen className="size-6 text-foreground/80" />
          <span className="mt-2 px-1 text-center text-[9px] font-semibold uppercase leading-tight tracking-wider text-foreground/60">
            {doc.system ?? "Livro"}
          </span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col p-4">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-foreground">
                {doc.title}
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                {category}
                {doc.page_count ? ` · ${doc.page_count} páginas` : ""}
                {!mineDoc && doc.user_id === userId ? " · seu" : ""}
              </p>
            </div>
            {doc.status === "ready" && !active && (
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                Pronto
              </span>
            )}
            {(doc.status === "processing" || active) && (
              <span className="flex items-center gap-1 rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-muted-foreground">
                <Loader2 className="size-3 animate-spin" /> {progress}%
              </span>
            )}
            {doc.status === "error" && !active && (
              <span className="flex items-center gap-1 rounded-full border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-[10px] text-destructive">
                <AlertCircle className="size-3" /> Erro
              </span>
            )}
          </div>

          {(doc.status === "processing" || active) && (
            <div className="mt-3">
              <div className="h-1 overflow-hidden rounded-full bg-white/5">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-500"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {job?.phase ??
                  (stalled
                    ? "Leitura interrompida — clique em Retomar."
                    : doc.extracted
                      ? (queue.message ??
                        "Indexando — mantenha a Biblioteca aberta para ir mais rápido.")
                      : "Lendo em outra aba...")}
              </p>
            </div>
          )}
          {doc.error && !active && (
            <p
              className={`mt-2 text-[11px] ${doc.status === "error" ? "text-destructive" : "text-muted-foreground"}`}
            >
              {doc.error}
            </p>
          )}

          <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
            {mineDoc && doc.status !== "error" ? (
              <button
                onClick={() => toggleVisibility(doc.id, isPublic)}
                title={
                  isPublic
                    ? "Público: todos os usuários e a IA de todos veem. Clique para tornar privado."
                    : "Privado: só você e a sua IA veem. Clique para publicar."
                }
                className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${isPublic ? "border-primary/40 bg-primary/10 text-foreground" : "border-white/10 text-muted-foreground hover:text-foreground"}`}
              >
                {isPublic ? <Globe className="size-3 text-primary" /> : <Lock className="size-3" />}
                {isPublic ? "Público" : "Privado"}
              </button>
            ) : (
              isPublic && (
                <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                  <Globe className="size-3" /> Público
                </span>
              )
            )}
            <span className="flex-1" />
            {mineDoc && !active && (doc.status === "error" || stalled) && (
              <button
                onClick={() => reprocess(doc.id)}
                className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-foreground hover:bg-white/5"
              >
                <RotateCw className="size-3.5" /> {stalled ? "Retomar" : "Reprocessar"}
              </button>
            )}
            {mineDoc && !active && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  className="rounded-md p-1.5 text-muted-foreground hover:bg-white/5 hover:text-foreground"
                  aria-label="Mais opções do livro"
                  title="Mais opções"
                >
                  <MoreVertical className="size-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onSelect={() => {
                      if (
                        doc.status !== "ready" ||
                        confirm(
                          "Reprocessar este livro? Ele será lido e indexado de novo do zero (o arquivo continua salvo).",
                        )
                      )
                        reprocess(doc.id);
                    }}
                  >
                    <RotateCw className="size-3.5" /> Reprocessar
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={() => void remove(doc.id)}
                    className="text-destructive focus:text-destructive"
                  >
                    <Trash2 className="size-3.5" /> Excluir
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            <button
              onClick={() => open(doc.id)}
              className="flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-all hover:brightness-110"
            >
              <ExternalLink className="size-3.5" /> Abrir
            </button>
          </div>
        </div>
      </div>
    );
  };

  const shown = tab === "mine" ? mine : publicDocs;

  return (
    <div className="scrollbar-thin-dark flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-6xl px-5 py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-primary/80">
              Livros e suplementos
            </p>
            <h1 className="mt-1 font-logo text-3xl font-black tracking-tight text-foreground md:text-4xl">
              Biblioteca
            </h1>
            <p className="mt-2 max-w-xl text-sm text-muted-foreground">
              Envie os PDFs dos seus livros. A IA consulta os seus livros e todos os livros públicos
              antes de responder.
            </p>
          </div>
        </div>

        {/* Envio */}
        <div className="mt-8 rounded-2xl border border-border bg-card/60 p-5">
          <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className={select}
              aria-label="Categoria"
            >
              <option value="">✨ Tipo: detectar automaticamente</option>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
            <select
              value={system}
              onChange={(e) => setSystem(e.target.value)}
              className={select}
              aria-label="Sistema"
            >
              <option value="">✨ Sistema: detectar automaticamente</option>
              {SYSTEMS.map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs text-muted-foreground">
              <Lock className="size-3.5" /> Entra como privado
            </div>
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
            <div className="mt-3 space-y-2 rounded-xl border border-primary/30 bg-primary/[0.04] px-4 py-3">
              {selected.map((f, i) => (
                <div key={f.id} className="flex flex-wrap items-center gap-3 animate-rise">
                  <FileText className="size-5 shrink-0 text-primary" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">{f.file.name}</p>
                    <p className="text-xs text-muted-foreground">{formatSize(f.file.size)}</p>
                  </div>
                  {f.detecting ? (
                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Loader2 className="size-3.5 animate-spin text-primary" /> Identificando o
                      livro...
                    </span>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      {f.guessed && (
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-primary">
                          auto
                        </span>
                      )}
                      <select
                        aria-label="Sistema do arquivo"
                        className="rounded-md border border-white/10 bg-black/40 px-2 py-1 text-xs text-foreground focus:border-primary/50 focus:outline-none [&>option]:bg-card"
                        value={f.system ?? "Outro"}
                        onChange={(e) =>
                          setSelected((prev) =>
                            prev.map((p) =>
                              p.id === f.id ? { ...p, system: e.target.value, guessed: false } : p,
                            ),
                          )
                        }
                      >
                        {SYSTEMS.map((x) => (
                          <option key={x} value={x}>
                            {x}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Tipo do arquivo"
                        className="rounded-md border border-white/10 bg-black/40 px-2 py-1 text-xs text-foreground focus:border-primary/50 focus:outline-none [&>option]:bg-card"
                        value={f.category ?? "other"}
                        onChange={(e) =>
                          setSelected((prev) =>
                            prev.map((p) =>
                              p.id === f.id
                                ? { ...p, category: e.target.value, guessed: false }
                                : p,
                            ),
                          )
                        }
                      >
                        {CATEGORIES.map((c) => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <button
                    onClick={() => setSelected((prev) => prev.filter((_, j) => j !== i))}
                    disabled={uploading}
                    className="rounded-md p-1.5 text-muted-foreground hover:bg-white/5 hover:text-foreground"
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
                  className="rounded-lg border border-white/10 px-3 py-2 text-sm text-foreground hover:border-primary/50"
                >
                  Adicionar mais
                </button>
                <button
                  onClick={send}
                  disabled={uploading || selected.some((f) => f.detecting)}
                  className="flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-[0_8px_24px_-10px_var(--crimson-glow)] hover:brightness-110 disabled:opacity-50"
                >
                  {uploading ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Send className="size-4" />
                  )}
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
              className="mt-3 flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 px-4 py-8 text-sm text-muted-foreground transition-colors hover:border-primary/50 hover:bg-primary/[0.03] disabled:opacity-50"
            >
              {uploading ? (
                <Loader2 className="size-6 animate-spin text-primary" />
              ) : (
                <Upload className="size-6 text-primary" />
              )}
              <span className="font-medium text-foreground">
                {uploading ? "Enviando arquivo..." : "Arraste PDFs aqui ou clique para escolher"}
              </span>
              <span className="text-xs">Vários de uma vez, de qualquer tamanho</span>
            </button>
          )}
          {uploadError && <p className="mt-2 text-sm text-destructive">{uploadError}</p>}
          <p className="mt-3 text-[11px] text-muted-foreground">
            A leitura do PDF acontece nesta aba. Depois dos 40%, a indexação segue no servidor; com
            a Biblioteca aberta ela anda bem mais rápido.
          </p>
        </div>

        {/* Abas */}
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <div className="flex rounded-lg border border-border bg-black/20 p-0.5 text-sm">
            {(["mine", "public"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${tab === t ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                {t === "mine" ? <Lock className="size-3.5" /> : <Globe className="size-3.5" />}
                {t === "mine"
                  ? `Meus livros (${mine.length})`
                  : `Biblioteca pública (${publicDocs.length})`}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {tab === "mine"
              ? "Privados: só você e a sua IA usam. Públicos: todos os usuários e a IA de todos."
              : "Livros que a comunidade publicou. A IA de todos consulta estes livros."}
          </p>
        </div>

        {isLoading && (
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-32 animate-pulse rounded-2xl border border-border bg-card/40"
              />
            ))}
          </div>
        )}
        {!isLoading && shown.length === 0 && (
          <div className="mt-5 rounded-2xl border border-dashed border-border px-6 py-14 text-center">
            <BookOpen className="mx-auto mb-3 size-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              {tab === "mine"
                ? "Sua biblioteca está vazia. Envie um PDF para a IA consultar nas respostas."
                : "Nenhum livro público ainda."}
            </p>
          </div>
        )}
        {groupBySystem(shown).map(([sys, list]) => (
          <section key={sys} className="mt-8">
            <div className="mb-3 flex items-center gap-3">
              <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-foreground">
                {sys}
              </h2>
              <span className="h-px flex-1 bg-border" />
              <span className="text-xs text-muted-foreground">{list.length}</span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((doc, i) => bookCard(doc, tab === "mine", i))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
