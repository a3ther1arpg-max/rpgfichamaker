import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertCircle, BookOpen, FileText, Loader2, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { processDocument } from "@/lib/threads.functions";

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

const MAX_SIZE = 1024 * 1024 * 1024; // 1GB

function BibliotecaPage() {
  const queryClient = useQueryClient();
  const processDocumentFn = useServerFn(processDocument);
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [category, setCategory] = useState("rulebook");
  const [system, setSystem] = useState("");

  const { data: documents = [], isLoading } = useQuery({
    queryKey: ["documents"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("documents")
        .select("id, title, system, category, status, page_count, error, created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
    refetchInterval: (query) =>
      query.state.data?.some((d) => d.status === "processing") ? 4000 : false,
  });

  async function handleUpload(file: File) {
    setUploadError(null);
    if (file.type !== "application/pdf") {
      setUploadError("Por enquanto apenas PDFs são suportados.");
      return;
    }
    if (file.size > MAX_SIZE) {
      setUploadError("O arquivo excede o limite de 1GB.");
      return;
    }
    setUploading(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) throw new Error("Sessão expirada. Entre novamente.");
      const path = `${userData.user.id}/${crypto.randomUUID()}.pdf`;
      const { error: uploadError } = await supabase.storage.from("documents").upload(path, file);
      if (uploadError) throw uploadError;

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

      await queryClient.invalidateQueries({ queryKey: ["documents"] });
      // Processamento (extração + embeddings) em segundo plano
      processDocumentFn({ data: { documentId: doc.id } }).catch(() => {});
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Falha no upload.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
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
            <input
              value={system}
              onChange={(e) => setSystem(e.target.value)}
              placeholder="Sistema (ex.: Ordem Paranormal)"
              className="rounded-lg border border-input bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleUpload(file);
            }}
          />
          <button
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-primary/50 bg-primary/5 px-4 py-6 text-sm font-medium text-foreground transition-colors hover:bg-primary/10 disabled:opacity-50"
          >
            {uploading ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4 text-primary" />}
            {uploading ? "Enviando..." : "Enviar PDF (máx. 1GB)"}
          </button>
          {uploadError && <p className="mt-2 text-sm text-destructive">{uploadError}</p>}
        </div>

        <div className="mt-8 space-y-2">
          {isLoading && <p className="text-sm text-muted-foreground">Carregando...</p>}
          {!isLoading && documents.length === 0 && (
            <div className="rounded-xl border border-border bg-card p-8 text-center">
              <BookOpen className="mx-auto mb-3 size-8 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                Sua biblioteca está vazia. Envie um PDF para a IA consultar nas respostas.
              </p>
            </div>
          )}
          {documents.map((doc) => (
            <div key={doc.id} className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3">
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
                  <Loader2 className="size-3.5 animate-spin" /> Processando
                </span>
              )}
              {doc.status === "ready" && <span className="text-xs font-medium text-primary">Pronto</span>}
              {doc.status === "error" && (
                <span className="flex items-center gap-1.5 text-xs text-destructive" title={doc.error ?? ""}>
                  <AlertCircle className="size-3.5" /> Erro
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
