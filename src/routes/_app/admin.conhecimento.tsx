import { createFileRoute } from "@tanstack/react-router";
import { Portal } from "@/components/Portal";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  BookMarked,
  FileUp,
  Loader2,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import {
  amIAdmin,
  kbDeleteEntry,
  kbGetSource,
  kbImport,
  kbListEntries,
  kbOverview,
  kbSaveEntry,
  kbSetBookStatus,
} from "@/lib/kb.functions";
import {
  KB_CATEGORIES,
  KB_CATEGORY_KEYS,
  validateKbFile,
  type KbEntryInput,
} from "@/lib/kb/format";

export const Route = createFileRoute("/_app/admin/conhecimento")({
  ssr: false,
  head: () => ({ meta: [{ title: "Base de conhecimento — FichaMaker" }] }),
  component: AdminKnowledge,
});

type Book = {
  id: string;
  slug: string;
  title: string;
  system: string;
  edition: string | null;
  kind: string;
  status: string;
};
type Row = KbEntryInput & {
  id: string;
  book_id: string;
  kb_books: { slug: string; title: string };
  incomplete: string[];
};

const field =
  "w-full rounded-lg border border-border bg-black/30 px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none";

function AdminKnowledge() {
  const check = useServerFn(amIAdmin);
  const { data: me, isLoading } = useQuery({ queryKey: ["kb", "admin"], queryFn: () => check() });
  if (isLoading)
    return (
      <div className="flex flex-1 items-center justify-center text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  // Para quem não é administrador a página não existe (o banco também recusa os dados).
  if (!me?.admin)
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
        Página não encontrada.
      </div>
    );
  return <AdminPanel />;
}

function AdminPanel() {
  const qc = useQueryClient();
  const overview = useServerFn(kbOverview);
  const list = useServerFn(kbListEntries);
  const setStatus = useServerFn(kbSetBookStatus);
  const del = useServerFn(kbDeleteEntry);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [book, setBook] = useState("");
  const [filter, setFilter] = useState<"all" | "incomplete" | "duplicates">("all");
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [importing, setImporting] = useState(false);

  const { data: ov } = useQuery({ queryKey: ["kb", "overview"], queryFn: () => overview() });
  const books = (ov?.books ?? []) as unknown as Book[];
  const { data: entries, isFetching } = useQuery({
    queryKey: ["kb", "entries", q, category, book, filter, page],
    queryFn: () =>
      list({ data: { q, category: category || null, book: book || null, filter, page } }),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["kb"] });

  return (
    <div className="scrollbar-thin-dark flex-1 overflow-y-auto">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <header className="mb-6 flex flex-wrap items-end gap-4">
          <div className="flex-1">
            <h1 className="flex items-center gap-3 font-display text-3xl font-bold tracking-wide text-foreground">
              <BookMarked className="size-7 text-primary" /> Base de conhecimento
            </h1>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
              <ShieldCheck className="size-4 text-primary" /> Área do administrador. Os registros
              alimentam a IA e a criação de fichas.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setImporting(true)}
            className="flex items-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm text-foreground hover:border-primary"
          >
            <FileUp className="size-4 text-primary" /> Importar arquivos
          </button>
          <button
            type="button"
            disabled={books.length === 0}
            onClick={() => setEditing("new")}
            className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:brightness-110 disabled:opacity-50"
          >
            <Plus className="size-4" /> Novo registro
          </button>
        </header>

        <section className="mb-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {books.map((b) => {
            const c = ov?.counts[b.id] ?? {};
            const total = Object.values(c).reduce((a, n) => a + n, 0);
            return (
              <div key={b.id} className="rounded-xl border border-border bg-card/50 p-3">
                <div className="flex items-start gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setBook(book === b.slug ? "" : b.slug);
                      setPage(0);
                    }}
                    className={`min-w-0 flex-1 text-left font-semibold ${book === b.slug ? "text-primary" : "text-foreground hover:text-primary"}`}
                  >
                    {b.title}
                    <span className="block text-[11px] font-normal text-muted-foreground">
                      {b.kind} · {b.system}
                      {b.edition ? ` · ${b.edition}` : ""} · {total} registros
                    </span>
                  </button>
                  <select
                    aria-label={`Status de ${b.title}`}
                    className="rounded border border-white/10 bg-black/40 px-1.5 py-1 text-[11px] text-foreground"
                    value={b.status}
                    onChange={async (e) => {
                      await setStatus({ data: { id: b.id, status: e.target.value as "pendente" } });
                      refresh();
                    }}
                  >
                    {["pendente", "extraindo", "importado", "revisado"].map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {Object.entries(c).map(([k, n]) => (
                    <span
                      key={k}
                      className="rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-muted-foreground"
                    >
                      {KB_CATEGORIES[k as keyof typeof KB_CATEGORIES] ?? k}: {n}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
          {books.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Nenhum livro ainda. Importe um arquivo JSON gerado pelo processamento local.
            </p>
          )}
        </section>

        <div className="mb-3 flex flex-wrap gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
            <input
              className={`${field} pl-9`}
              placeholder="Buscar pelo nome"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(0);
              }}
            />
          </div>
          <select
            className={`${field} w-auto`}
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(0);
            }}
          >
            <option value="">Todas as categorias</option>
            {KB_CATEGORY_KEYS.map((k) => (
              <option key={k} value={k}>
                {KB_CATEGORIES[k]}
              </option>
            ))}
          </select>
          <select
            className={`${field} w-auto`}
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value as typeof filter);
              setPage(0);
            }}
          >
            <option value="all">Todos</option>
            <option value="incomplete">Incompletos</option>
            <option value="duplicates">Repetidos entre livros</option>
          </select>
        </div>

        <div className="overflow-hidden rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-black/30 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Nome</th>
                <th className="px-3 py-2">Categoria</th>
                <th className="px-3 py-2">Livro · página</th>
                <th className="px-3 py-2">Efeito</th>
                <th className="w-20 px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {((entries?.rows ?? []) as unknown as Row[]).map((e) => (
                <tr key={e.id} className="border-t border-white/5 align-top">
                  <td className="px-3 py-2 font-semibold text-foreground">
                    {e.name}
                    {e.incomplete.length > 0 && (
                      <span
                        className="ml-1 inline-flex items-center gap-0.5 text-[10px] font-normal text-amber-300/90"
                        title={`Sem: ${e.incomplete.join(", ")}`}
                      >
                        <AlertTriangle className="size-3" /> incompleto
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {KB_CATEGORIES[e.category]}
                    {e.subcategory ? ` · ${e.subcategory}` : ""}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {e.kb_books.title}
                    {e.page != null ? ` · p. ${e.page}` : ""}
                  </td>
                  <td className="max-w-md px-3 py-2 text-foreground/85">
                    {[
                      e.cost && `Custo: ${e.cost}`,
                      e.damage && `Dano ${e.damage}`,
                      e.effect ?? e.summary,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        aria-label={`Editar ${e.name}`}
                        className="p-1 text-muted-foreground hover:text-primary"
                        onClick={() => setEditing(e)}
                      >
                        <Pencil className="size-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Excluir ${e.name}`}
                        className="p-1 text-muted-foreground hover:text-destructive"
                        onClick={async () => {
                          if (!confirm(`Excluir "${e.name}" da base? Fica guardado no histórico.`))
                            return;
                          await del({ data: { id: e.id } });
                          refresh();
                        }}
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {entries && entries.rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">
                    {isFetching ? "Carregando..." : "Nenhum registro."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {entries && entries.total > entries.size && (
          <div className="mt-3 flex items-center justify-center gap-3 text-sm">
            <button
              type="button"
              disabled={page === 0}
              onClick={() => setPage(page - 1)}
              className="rounded border border-border px-3 py-1 disabled:opacity-40"
            >
              Anterior
            </button>
            <span className="text-muted-foreground">
              {page + 1} / {Math.ceil(entries.total / entries.size)}
            </span>
            <button
              type="button"
              disabled={(page + 1) * entries.size >= entries.total}
              onClick={() => setPage(page + 1)}
              className="rounded border border-border px-3 py-1 disabled:opacity-40"
            >
              Próxima
            </button>
          </div>
        )}
      </div>

      {editing && (
        <EntryEditor
          books={books}
          row={editing === "new" ? null : editing}
          defaultBook={books.find((b) => b.slug === book)?.id ?? books[0]?.id ?? ""}
          onClose={(changed) => {
            setEditing(null);
            if (changed) refresh();
          }}
        />
      )}
      {importing && (
        <ImportDialog
          onClose={(changed) => {
            setImporting(false);
            if (changed) refresh();
          }}
        />
      )}
    </div>
  );
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Portal>
      <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4">
        <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-border bg-card shadow-2xl">
          <div className="flex items-center border-b border-border px-5 py-3">
            <h2 className="font-display text-lg font-bold text-foreground">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              className="ml-auto text-muted-foreground hover:text-foreground"
              aria-label="Fechar"
            >
              <X className="size-5" />
            </button>
          </div>
          <div className="scrollbar-thin-dark overflow-y-auto p-5">{children}</div>
        </div>
      </div>
    </Portal>
  );
}

const TEXT_FIELDS: [keyof KbEntryInput, string][] = [
  ["subcategory", "Subcategoria"],
  ["section", "Seção / capítulo"],
  ["cost", "Custo"],
  ["requirements", "Requisitos"],
  ["execution", "Execução"],
  ["range", "Alcance"],
  ["target", "Alvo"],
  ["duration", "Duração"],
  ["resistance", "Resistência"],
  ["element", "Elemento"],
  ["damage", "Dano"],
  ["critical", "Crítico"],
];

function EntryEditor({
  books,
  row,
  defaultBook,
  onClose,
}: {
  books: Book[];
  row: Row | null;
  defaultBook: string;
  onClose: (changed: boolean) => void;
}) {
  const save = useServerFn(kbSaveEntry);
  const getSource = useServerFn(kbGetSource);
  const [source, setSource] = useState<string | null>(null);
  const [sourceEdited, setSourceEdited] = useState(false);
  useEffect(() => {
    if (row) void getSource({ data: { id: row.id } }).then((r) => setSource(r.text));
  }, [row, getSource]);
  const [bookId, setBookId] = useState(row?.book_id ?? defaultBook);
  const [e, setE] = useState<KbEntryInput>(() =>
    row
      ? (Object.fromEntries(
          Object.entries(row).filter(
            ([k]) =>
              ![
                "id",
                "book_id",
                "kb_books",
                "incomplete",
                "dedupe_key",
                "search",
                "created_at",
                "updated_at",
                "updated_by",
              ].includes(k),
          ),
        ) as KbEntryInput)
      : { category: "item", name: "" },
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const put = (patch: Partial<KbEntryInput>) => setE((x) => ({ ...x, ...patch }));
  const str = (v: string) => (v.trim() ? v : null);
  const num = (v: string) => (v.trim() === "" ? null : Number(v));

  return (
    <Modal title={row ? `Editar — ${row.name}` : "Novo registro"} onClose={() => onClose(false)}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-muted-foreground sm:col-span-2">
          Nome
          <input className={field} value={e.name} onChange={(x) => put({ name: x.target.value })} />
        </label>
        <label className="text-xs text-muted-foreground">
          Livro
          <select className={field} value={bookId} onChange={(x) => setBookId(x.target.value)}>
            {books.map((b) => (
              <option key={b.id} value={b.id}>
                {b.title}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-muted-foreground">
          Categoria
          <select
            className={field}
            value={e.category}
            onChange={(x) => put({ category: x.target.value as KbEntryInput["category"] })}
          >
            {KB_CATEGORY_KEYS.map((k) => (
              <option key={k} value={k}>
                {KB_CATEGORIES[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-muted-foreground">
          Página
          <input
            className={field}
            type="number"
            value={e.page ?? ""}
            onChange={(x) => put({ page: num(x.target.value) })}
          />
        </label>
        <label className="text-xs text-muted-foreground">
          Categoria do item (0–4) / círculo do ritual
          <div className="flex gap-2">
            <input
              className={field}
              type="number"
              placeholder="categoria"
              value={e.item_category ?? ""}
              onChange={(x) => put({ item_category: num(x.target.value) })}
            />
            <input
              className={field}
              type="number"
              placeholder="círculo"
              value={e.circle ?? ""}
              onChange={(x) => put({ circle: num(x.target.value) })}
            />
            <input
              className={field}
              type="number"
              step="0.5"
              placeholder="espaços"
              value={e.spaces ?? ""}
              onChange={(x) => put({ spaces: num(x.target.value) })}
            />
          </div>
        </label>
        {TEXT_FIELDS.map(([k, l]) => (
          <label key={k} className="text-xs text-muted-foreground">
            {l}
            <input
              className={field}
              value={(e[k] as string | null | undefined) ?? ""}
              onChange={(x) => put({ [k]: str(x.target.value) })}
            />
          </label>
        ))}
        <label className="text-xs text-muted-foreground sm:col-span-2">
          Efeito (regra, com os números exatos)
          <textarea
            className={`${field} min-h-[80px]`}
            value={e.effect ?? ""}
            onChange={(x) => put({ effect: str(x.target.value) })}
          />
        </label>
        <label className="text-xs text-muted-foreground sm:col-span-2">
          Resumo
          <textarea
            className={`${field} min-h-[60px]`}
            value={e.summary ?? ""}
            onChange={(x) => put({ summary: str(x.target.value) })}
          />
        </label>
        <label className="text-xs text-muted-foreground sm:col-span-2">
          Texto exato do livro (só a IA e o administrador veem)
          <textarea
            className={`${field} min-h-[120px] font-mono text-xs`}
            value={source ?? ""}
            onChange={(x) => {
              setSource(x.target.value);
              setSourceEdited(true);
            }}
          />
        </label>
        <label className="text-xs text-muted-foreground sm:col-span-2">
          O livro não informa (separado por vírgula)
          <input
            className={field}
            value={(e.missing ?? []).join(", ")}
            onChange={(x) =>
              put({
                missing: x.target.value
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
          />
        </label>
      </div>
      {err && <p className="mt-3 text-sm text-destructive">{err}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button
          type="button"
          onClick={() => onClose(false)}
          className="rounded-lg px-4 py-2 text-sm text-muted-foreground hover:text-foreground"
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={busy || !e.name.trim() || !bookId}
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              await save({
                data: {
                  id: row?.id ?? null,
                  book_id: bookId,
                  entry: sourceEdited ? { ...e, source_text: source?.trim() || null } : e,
                },
              });
              onClose(true);
            } catch (x) {
              setErr(x instanceof Error ? x.message : String(x));
            } finally {
              setBusy(false);
            }
          }}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
        >
          {busy ? "Salvando..." : "Salvar"}
        </button>
      </div>
    </Modal>
  );
}

type ImportFile = {
  name: string;
  raw: unknown;
  check: ReturnType<typeof validateKbFile>;
  status: "pronto" | "importando" | "feito" | "erro";
  message?: string;
};

/** Importa vários arquivos da base de uma vez (um livro por arquivo), em sequência. */
function ImportDialog({ onClose }: { onClose: (changed: boolean) => void }) {
  const run = useServerFn(kbImport);
  const [files, setFiles] = useState<ImportFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(false);
  const put = (i: number, patch: Partial<ImportFile>) =>
    setFiles((list) => list.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  const valid = files.filter((f) => f.check.ok && f.status !== "feito");

  async function importAll() {
    setBusy(true);
    for (let i = 0; i < files.length; i++) {
      const f = files[i]!;
      if (!f.check.ok || f.status === "feito") continue;
      put(i, { status: "importando" });
      try {
        const r = await run({ data: { file: f.raw } });
        if (r.ok) {
          setChanged(true);
          put(i, {
            status: "feito",
            message: `${r.entries} registros${r.removed ? `, ${r.removed} antigos removidos` : ""}`,
          });
        } else put(i, { status: "erro", message: r.errors.join("; ") });
      } catch (x) {
        put(i, { status: "erro", message: x instanceof Error ? x.message : String(x) });
      }
    }
    setBusy(false);
  }

  return (
    <Modal title="Importar arquivos da base" onClose={() => onClose(changed)}>
      <p className="mb-3 text-sm text-muted-foreground">
        Escolha um ou vários arquivos JSON (<code>fichamaker-kb/1</code>), um por livro. Importar um
        livro de novo substitui os registros dele (os antigos ficam no histórico).
      </p>
      <input
        type="file"
        multiple
        accept="application/json,.json"
        disabled={busy}
        className="text-sm text-foreground"
        onChange={async (e) => {
          const list = [...(e.target.files ?? [])];
          const read = await Promise.all(
            list.map(async (f) => {
              let raw: unknown;
              try {
                raw = JSON.parse(await f.text());
              } catch {
                raw = { invalid: true };
              }
              return { name: f.name, raw, check: validateKbFile(raw), status: "pronto" as const };
            }),
          );
          setFiles(read);
        }}
      />
      {files.length > 0 && (
        <ul className="mt-3 space-y-2 text-sm">
          {files.map((f, i) => (
            <li key={f.name} className="rounded-lg border border-border bg-black/20 p-2">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-semibold text-foreground">
                  {f.check.ok ? f.check.file.book.title : f.name}
                  {f.check.ok && (
                    <span className="ml-2 font-normal text-muted-foreground">
                      {f.check.file.entries.length} registros
                    </span>
                  )}
                </span>
                <span
                  className={`text-xs ${f.status === "feito" ? "text-primary" : f.status === "erro" || !f.check.ok ? "text-destructive" : "text-muted-foreground"}`}
                >
                  {!f.check.ok
                    ? "com erros"
                    : f.status === "importando"
                      ? "importando..."
                      : f.status === "feito"
                        ? `importado (${f.message})`
                        : f.status === "erro"
                          ? "falhou"
                          : "pronto"}
                </span>
              </div>
              {!f.check.ok && (
                <ul className="mt-1 list-disc pl-5 text-xs text-foreground/80">
                  {f.check.errors.slice(0, 5).map((x, k) => (
                    <li key={k}>{x}</li>
                  ))}
                </ul>
              )}
              {f.status === "erro" && <p className="mt-1 text-xs text-destructive">{f.message}</p>}
              {f.check.ok && f.check.warnings.length > 0 && (
                <details className="mt-1 text-xs">
                  <summary className="cursor-pointer text-amber-200/90">
                    {f.check.warnings.length} avisos
                  </summary>
                  <ul className="mt-1 max-h-32 list-disc overflow-y-auto pl-5 text-foreground/80">
                    {f.check.warnings.map((x, k) => (
                      <li key={k}>{x}</li>
                    ))}
                  </ul>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
      {files.length > 0 && (
        <button
          type="button"
          disabled={busy || valid.length === 0}
          onClick={importAll}
          className="mt-3 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
        >
          {busy
            ? "Importando..."
            : `Importar ${valid.length} arquivo${valid.length === 1 ? "" : "s"}`}
        </button>
      )}
    </Modal>
  );
}
