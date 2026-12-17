import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Portal } from "@/components/Portal";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  BadgeCheck,
  ExternalLink,
  FilePlus2,
  FlaskConical,
  Globe2,
  Link2,
  Loader2,
  Plus,
  ScrollText,
  Search,
  Skull,
  Trash2,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/use-session";
import { normalizeSheet, type Sheet } from "@/lib/sheets";
import { crisThreatSheet, listCrisThreats } from "@/lib/threats.functions";
import { ELEMENT_STYLE, asElement } from "@/lib/ordem/automation";
import { ELEMENTS, type Element } from "@/lib/ordem/types";
import { ElementIcon } from "@/components/sheet/OrdemParts";
import { ThreatView } from "@/components/sheet/ThreatView";

export const Route = createFileRoute("/_app/ameacas")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Ameaças — FichaMaker" },
      {
        name: "description",
        content:
          "Bestiário de Ordem Paranormal: catálogo do C.R.I.S. (oficial e homebrews), suas ameaças e as públicas.",
      },
    ],
  }),
  component: AmeacasPage,
});

type Tab = "cris" | "minhas" | "publicas";
type Filter = Element | "Realidade" | "Todos";
type Card = {
  key: string;
  name: string;
  vd?: number | null;
  type?: string;
  size?: string;
  element?: Element | undefined;
  realm?: string | null;
  image?: string | null;
  author?: string | null;
  collection?: string;
  official?: boolean;
  id?: string;
  mine?: boolean;
  slug?: string;
};

const COLLECTIONS: { key: string; label: string; official: boolean; bg: string }[] = [
  {
    key: "Ordem Paranormal",
    label: "Ordem Paranormal",
    official: true,
    bg: "linear-gradient(135deg, oklch(0.42 0.18 22), oklch(0.18 0.05 22))",
  },
  {
    key: "Toca dos Monstros",
    label: "Toca dos Monstros",
    official: false,
    bg: "linear-gradient(135deg, oklch(0.4 0.16 0), oklch(0.16 0.04 350))",
  },
  {
    key: "Culto da Criação",
    label: "Culto da Criação",
    official: false,
    bg: "linear-gradient(135deg, oklch(0.4 0 0), oklch(0.14 0 0))",
  },
  {
    key: "Marcas Fragmentadas",
    label: "Marcas Fragmentadas",
    official: false,
    bg: "linear-gradient(135deg, oklch(0.35 0.02 270), oklch(0.12 0 0))",
  },
  {
    key: "Comunidade",
    label: "Comunidade",
    official: false,
    bg: "linear-gradient(135deg, oklch(0.42 0.18 300), oklch(0.16 0.06 300))",
  },
];

/** Ordem do C.R.I.S.: Sangue, Morte, Conhecimento, Energia, Medo, Realidade (e sem elemento); dentro de cada um, do VD mais alto ao mais baixo. */
const ELEMENT_ORDER = ["Sangue", "Morte", "Conhecimento", "Energia", "Medo"];
function elementRank(c: Card) {
  if (c.element) return ELEMENT_ORDER.indexOf(c.element);
  return c.realm === "Realidade" ? ELEMENT_ORDER.length : ELEMENT_ORDER.length + 1;
}
function byElementThenVd(a: Card, b: Card) {
  return (
    elementRank(a) - elementRank(b) || (b.vd ?? -1) - (a.vd ?? -1) || a.name.localeCompare(b.name)
  );
}

function AmeacasPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { session } = useSession();
  const me = session?.user.id;
  const [tab, setTab] = useState<Tab>("cris");
  const [collection, setCollection] = useState("Ordem Paranormal");
  const [element, setElement] = useState<Filter>("Todos");
  const [q, setQ] = useState("");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<{ slug: string; sheet: Sheet } | null>(null);
  const listCris = useServerFn(listCrisThreats);
  const getCris = useServerFn(crisThreatSheet);

  const { data: own = [] } = useQuery({
    queryKey: ["threats", "own", me],
    enabled: !!me,
    queryFn: async () => {
      const { data } = await supabase
        .from("characters")
        .select("id, name, data")
        .eq("kind", "creature")
        .eq("user_id", me!)
        .order("updated_at", { ascending: false });
      return (data ?? []).map((c) => ({ id: c.id, sheet: normalizeSheet(c.data), name: c.name }));
    },
  });
  const { data: pub = [] } = useQuery({
    queryKey: ["threats", "public", me],
    enabled: !!me,
    queryFn: async () => {
      const { data } = await supabase
        .from("characters")
        .select("id, name, data")
        .eq("kind", "creature")
        .eq("is_public", true)
        .neq("user_id", me ?? "")
        .limit(300);
      return (data ?? []).map((c) => ({ id: c.id, sheet: normalizeSheet(c.data), name: c.name }));
    },
  });
  const {
    data: cris,
    isLoading: crisLoading,
    error: crisError,
  } = useQuery({
    queryKey: ["threats", "cris"],
    staleTime: 3600_000,
    queryFn: () => listCris(),
  });

  const fromSheet = (c: { id: string; sheet: Sheet; name: string }, mine: boolean): Card => ({
    key: c.id,
    id: c.id,
    name: c.name,
    vd: c.sheet.vd ?? null,
    type: c.sheet.creatureType ?? "",
    size: c.sheet.size ?? "",
    element: asElement(c.sheet.element),
    image: c.sheet.image ?? null,
    mine,
  });

  // Se a aba atual sumiu (ex.: apagou a última ameaça sua), volta para o catálogo
  useEffect(() => {
    if ((tab === "minhas" && own.length === 0) || (tab === "publicas" && pub.length === 0))
      setTab("cris");
  }, [tab, own.length, pub.length]);

  const officialTab = tab === "cris" && collection === "Ordem Paranormal";
  const cards: Card[] = useMemo(() => {
    const base: Card[] =
      tab === "minhas"
        ? own.map((c) => fromSheet(c, true))
        : tab === "publicas"
          ? pub.map((c) => fromSheet(c, false))
          : (cris?.threats ?? [])
              .filter((t) => t.collection === collection)
              .map((t) => ({
                key: `${t.collection}-${t.slug}`,
                slug: t.slug,
                name: t.name,
                vd: t.vd,
                type: t.type,
                size: t.size,
                element: asElement(t.element),
                realm: t.realm,
                image: t.image,
                author: t.author,
                collection: t.collection,
                official: t.official,
              }));
    return base
      .filter(
        (c) =>
          element === "Todos" ||
          (element === "Realidade" ? c.realm === "Realidade" : c.element === element),
      )
      .filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase()))
      .sort((a, b) => (tab === "cris" ? byElementThenVd(a, b) : 0));
  }, [tab, own, pub, cris, collection, element, q]);

  const count = (key: string) => (cris?.threats ?? []).filter((t) => t.collection === key).length;

  async function create(sheet: Partial<Sheet>) {
    if (!me) return;
    const full = {
      ...normalizeSheet({
        system: "ordem",
        kind: "creature",
        name: "Nova ameaça",
        level: 5,
        pv: { current: 20, max: 20 },
        defense: 12,
        attributes: { AGI: 1, FOR: 1, INT: 1, PRE: 1, VIG: 1 },
        ...sheet,
      }),
      ...sheet,
      kind: "creature" as const,
    };
    const { data, error } = await supabase
      .from("characters")
      .insert({
        user_id: me,
        name: full.name,
        system: full.system,
        kind: "creature",
        data: full as never,
      })
      .select("id")
      .single();
    if (error) throw error;
    qc.invalidateQueries({ queryKey: ["threats"] });
    return data.id;
  }

  async function importCris(ref: string) {
    setBusy(ref);
    setErr(null);
    try {
      const { sheet } = await getCris({ data: { ref } });
      const id = await create(sheet);
      if (id) navigate({ to: "/fichas/$id", params: { id } });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  /** Clicar no cartão abre a ficha (as do C.R.I.S. viram uma cópia sua antes). */
  function open(c: Card) {
    if (busy) return;
    if (c.id) navigate({ to: "/fichas/$id", params: { id: c.id } });
    else if (c.slug) void preview(c.slug);
  }

  /** Abre a ficha do C.R.I.S. só para ver (nada é salvo). */
  async function preview(slug: string) {
    setBusy(slug);
    setErr(null);
    try {
      const { sheet } = await getCris({ data: { ref: slug } });
      setViewing({ slug, sheet });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function remove(id: string, name: string) {
    if (!confirm(`Excluir a ameaça "${name}"?`)) return;
    await supabase.from("characters").delete().eq("id", id);
    qc.invalidateQueries({ queryKey: ["threats"] });
  }

  const tabs: { k: Tab; l: string; n?: number }[] = [
    { k: "cris", l: "Catálogo do C.R.I.S." },
    ...(own.length ? [{ k: "minhas" as const, l: "Minhas", n: own.length }] : []),
    ...(pub.length ? [{ k: "publicas" as const, l: "Públicas", n: pub.length }] : []),
  ];
  // Se a aba atual sumiu (ex.: apagou a última ameaça sua), volta para o catálogo
  const filters: Filter[] = [
    "Todos",
    ...ELEMENTS,
    ...(officialTab ? (["Realidade"] as const) : []),
  ];

  return (
    <div className="scrollbar-thin-dark flex-1 overflow-y-auto">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <header className="mb-6 flex flex-wrap items-end gap-4">
          <div className="flex-1">
            <h1 className="flex items-center gap-3 font-display text-3xl font-bold tracking-wide text-foreground">
              <Skull className="size-7 text-primary" /> Ameaças
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Bestiário do C.R.I.S., com o conteúdo oficial de Ordem Paranormal separado dos
              homebrews. Importe para editar e usar nos combates.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-[0_0_24px_-6px_var(--crimson-glow)] hover:brightness-110"
          >
            <Plus className="size-4" /> Criar ameaça
          </button>
        </header>

        {tabs.length > 1 && (
          <div className="mb-5 flex gap-1 border-b border-border">
            {tabs.map((t) => (
              <button
                key={t.k}
                type="button"
                onClick={() => {
                  setTab(t.k);
                  setElement("Todos");
                }}
                className={`relative flex items-center gap-2 px-4 py-2.5 text-sm font-semibold transition-colors ${tab === t.k ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                {t.l}
                {t.n !== undefined && (
                  <span className="rounded-full bg-white/10 px-1.5 text-[10px]">{t.n}</span>
                )}
                {tab === t.k && (
                  <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-primary shadow-[0_0_10px_var(--primary)]" />
                )}
              </button>
            ))}
          </div>
        )}

        {tab === "cris" && (
          <>
            <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {COLLECTIONS.map((c) => {
                const on = collection === c.key;
                return (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => {
                      setCollection(c.key);
                      setElement("Todos");
                    }}
                    style={{ background: c.bg }}
                    className={`relative overflow-hidden rounded-xl border px-3 py-3 text-left transition-all duration-200 hover:-translate-y-0.5 ${on ? "border-primary shadow-[0_0_20px_-4px_var(--crimson-glow)]" : "border-white/10 opacity-75 hover:opacity-100"}`}
                  >
                    <div className="font-display text-sm font-bold uppercase leading-tight tracking-wide text-white drop-shadow">
                      {c.label}
                    </div>
                    <div className="mt-1 flex items-center gap-1 text-[10px] font-semibold text-white/80">
                      {c.official ? (
                        <BadgeCheck className="size-3" />
                      ) : (
                        <FlaskConical className="size-3" />
                      )}
                      {c.official ? "Oficial" : "Homebrew"} · {count(c.key)}
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="mb-4 flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Globe2 className="size-3.5" />
              {collection === "Ordem Paranormal"
                ? "Conteúdo oficial de Ordem Paranormal, lido do C.R.I.S."
                : `Homebrew "${collection}", lido do C.R.I.S. com o crédito dos autores.`}{" "}
              Importar cria uma cópia sua, editável.
            </p>
          </>
        )}

        <div className="mb-4 flex flex-wrap items-center gap-2">
          {filters.map((el) => {
            const on = element === el;
            const st = el !== "Todos" && el !== "Realidade" ? ELEMENT_STYLE[el] : null;
            return (
              <button
                key={el}
                type="button"
                onClick={() => setElement(el)}
                className="flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-all"
                style={
                  on
                    ? st
                      ? {
                          background: st.bg,
                          borderColor: st.border,
                          color: st.color,
                          boxShadow: `0 0 14px ${st.glow}`,
                        }
                      : { borderColor: "var(--primary)", color: "white" }
                    : { borderColor: "oklch(1 0 0 / 0.1)", color: "oklch(0.7 0 0)" }
                }
              >
                {st && <ElementIcon element={el as Element} className="size-3" />} {el}
              </button>
            );
          })}
          <div className="ml-auto flex min-w-48 items-center gap-2 rounded-lg border border-white/10 bg-black/30 px-3 focus-within:border-primary/50">
            <Search className="size-3.5 text-muted-foreground" />
            <input
              className="w-full bg-transparent py-1.5 text-sm focus:outline-none"
              placeholder="Buscar"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        </div>

        {err && <p className="mb-3 text-sm text-destructive">{err}</p>}
        {tab === "cris" && crisLoading && (
          <div className="space-y-2">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-24 animate-pulse rounded-xl border border-border bg-card/40"
              />
            ))}
          </div>
        )}
        {tab === "cris" && crisError && (
          <p className="text-sm text-destructive">
            Não deu para ler o C.R.I.S. agora: {(crisError as Error).message}
          </p>
        )}

        <div className="grid gap-2.5 pb-10 lg:grid-cols-2">
          {cards.map((c, i) => {
            const st = c.element ? ELEMENT_STYLE[c.element] : null;
            return (
              <div
                key={c.key}
                role="button"
                tabIndex={0}
                title="Abrir a ficha"
                onClick={() => open(c)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    open(c);
                  }
                }}
                style={{
                  animationDelay: `${Math.min(i, 14) * 30}ms`,
                  ...(st ? { borderColor: st.border } : {}),
                }}
                className={`group relative flex animate-rise cursor-pointer overflow-hidden rounded-xl border border-border bg-card/70 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_40px_-18px_var(--crimson-glow)] focus-visible:outline-2 focus-visible:outline-primary ${busy && busy === c.slug ? "pointer-events-none opacity-70" : ""}`}
              >
                <div
                  className="pointer-events-none absolute inset-0 opacity-80"
                  style={{
                    background:
                      st?.bg ??
                      "linear-gradient(90deg, oklch(0.25 0.08 22 / 0.35), transparent 70%)",
                  }}
                />
                <div className="relative size-24 shrink-0 overflow-hidden bg-black/40">
                  {c.image ? (
                    <img
                      src={c.image}
                      alt=""
                      loading="lazy"
                      className="size-full object-cover transition-transform duration-500 group-hover:scale-110"
                    />
                  ) : (
                    <Skull className="m-auto mt-7 size-9 text-primary/60" />
                  )}
                </div>
                <div className="relative flex min-w-0 flex-1 items-center gap-4 px-4 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {c.element && <ElementIcon element={c.element} className="size-4 shrink-0" />}
                      <span className="truncate font-display text-base font-bold text-foreground">
                        {c.name}
                      </span>
                      {c.collection && !c.official && (
                        <span className="shrink-0 rounded-full border border-white/15 bg-black/40 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Homebrew
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-semibold text-foreground/85">
                      VD: {c.vd ?? "—"}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {[c.type, c.size].filter(Boolean).join(" - ") || "—"}
                      {c.author && <span> · por {c.author}</span>}
                    </div>
                  </div>
                  {c.mine && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void remove(c.id!, c.name);
                      }}
                      aria-label="Excluir"
                      className="rounded-md p-1.5 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  )}
                  {c.slug && (
                    <a
                      href={`https://crisordemparanormal.com/ameaca/${c.slug}`}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="rounded-md p-1.5 text-muted-foreground opacity-60 hover:text-foreground hover:opacity-100"
                      aria-label="Ver no C.R.I.S."
                      title="Ver no C.R.I.S."
                    >
                      <ExternalLink className="size-4" />
                    </a>
                  )}
                  {busy === c.slug && <Loader2 className="size-5 animate-spin text-primary" />}
                </div>
              </div>
            );
          })}
          {cards.length === 0 && !(tab === "cris" && crisLoading) && (
            <div className="rounded-2xl border border-dashed border-white/15 px-6 py-14 text-center text-sm text-muted-foreground">
              Nada encontrado com esses filtros.
            </div>
          )}
        </div>
      </div>

      {viewing && (
        <Portal>
          <div
            className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm sm:items-center"
            onClick={() => setViewing(null)}
          >
            <div className="my-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
              <div className="mb-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={async () => {
                    const v = viewing;
                    setBusy(v.slug);
                    try {
                      const id = await create(v.sheet);
                      if (id) navigate({ to: "/fichas/$id", params: { id } });
                    } catch (e) {
                      setErr((e as Error).message);
                    } finally {
                      setBusy(null);
                    }
                  }}
                  className="flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/15 px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-primary/25"
                >
                  {busy ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Plus className="size-3.5" />
                  )}{" "}
                  Copiar para minhas ameaças
                </button>
                <button
                  type="button"
                  onClick={() => setViewing(null)}
                  aria-label="Fechar"
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-white/10 hover:text-foreground"
                >
                  <X className="size-5" />
                </button>
              </div>
              <ThreatView s={viewing.sheet} />
            </div>
          </div>
        </Portal>
      )}

      {creating && (
        <CreateThreat
          me={me}
          busy={busy}
          link={link}
          setLink={setLink}
          onClose={() => setCreating(false)}
          onBlank={async () => {
            const id = await create(
              element !== "Todos" && element !== "Realidade" ? { element } : {},
            );
            if (id) navigate({ to: "/fichas/$id", params: { id } });
          }}
          onFromSheet={async (sheet) => {
            const id = await create({ ...sheet, kind: "creature" });
            if (id) navigate({ to: "/fichas/$id", params: { id } });
          }}
          onImport={(ref) => void importCris(ref)}
        />
      )}
    </div>
  );
}

/** Criar ameaça: ficha em branco, a partir de uma ficha sua ou por link do C.R.I.S. */
function CreateThreat({
  me,
  busy,
  link,
  setLink,
  onClose,
  onBlank,
  onFromSheet,
  onImport,
}: {
  me: string | undefined;
  busy: string | null;
  link: string;
  setLink: (v: string) => void;
  onClose: () => void;
  onBlank: () => Promise<void>;
  onFromSheet: (s: Sheet) => Promise<void>;
  onImport: (ref: string) => void;
}) {
  const [picking, setPicking] = useState(false);
  const { data: sheets = [], isLoading } = useQuery({
    queryKey: ["my-sheets-for-threat", me],
    enabled: picking && !!me,
    queryFn: async () => {
      const { data } = await supabase
        .from("characters")
        .select("id, name, data")
        .eq("user_id", me!)
        .neq("kind", "creature")
        .order("updated_at", { ascending: false });
      return (data ?? []).map((c) => ({ id: c.id, name: c.name, sheet: normalizeSheet(c.data) }));
    },
  });
  const option =
    "flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-left transition-all hover:-translate-y-0.5 hover:border-primary/50";
  return (
    <Portal>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        onClick={onClose}
      >
        <div
          className="animate-rise w-full max-w-lg rounded-2xl border border-white/10 bg-[oklch(0.13_0_0)] p-5 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-display text-lg font-bold text-foreground">Criar ameaça</h3>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="size-5" />
            </button>
          </div>
          {!picking ? (
            <div className="space-y-2">
              <button type="button" onClick={() => void onBlank()} className={option}>
                <FilePlus2 className="size-5 text-primary" />
                <span>
                  <span className="block text-sm font-semibold text-foreground">Ficha nova</span>
                  <span className="text-xs text-muted-foreground">
                    Começa do zero: VD, elemento, atributos, ataques e habilidades.
                  </span>
                </span>
              </button>
              <button type="button" onClick={() => setPicking(true)} className={option}>
                <ScrollText className="size-5 text-primary" />
                <span>
                  <span className="block text-sm font-semibold text-foreground">
                    Usar uma ficha minha
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Copia um personagem ou NPC seu como ameaça (a ficha original fica intacta).
                  </span>
                </span>
              </button>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (link.trim()) onImport(link.trim());
                }}
                className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2"
              >
                <Link2 className="ml-1 size-4 shrink-0 text-primary" />
                <input
                  className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
                  placeholder="Ou cole o link de uma ameaça do C.R.I.S."
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                />
                <button
                  type="submit"
                  disabled={!!busy}
                  className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-primary/20"
                >
                  {busy ? <Loader2 className="size-4 animate-spin" /> : "Importar"}
                </button>
              </form>
            </div>
          ) : (
            <div>
              <button
                type="button"
                onClick={() => setPicking(false)}
                className="mb-2 text-xs text-muted-foreground hover:text-foreground"
              >
                ← Voltar
              </button>
              <div className="max-h-80 space-y-1.5 overflow-y-auto">
                {isLoading && <Loader2 className="mx-auto my-6 size-5 animate-spin text-primary" />}
                {!isLoading && sheets.length === 0 && (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    Você ainda não tem fichas.
                  </p>
                )}
                {sheets.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => void onFromSheet(s.sheet)}
                    className="flex w-full items-center justify-between rounded-lg border border-white/10 px-3 py-2 text-left text-sm text-foreground hover:border-primary/50"
                  >
                    <span className="truncate">{s.name}</span>
                    <span className="text-[11px] text-muted-foreground">
                      {s.sheet.className ?? s.sheet.system}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </Portal>
  );
}
