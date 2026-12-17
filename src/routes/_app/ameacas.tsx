import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Download,
  ExternalLink,
  Globe2,
  Link2,
  Loader2,
  Plus,
  Search,
  Skull,
  Trash2,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/use-session";
import { normalizeSheet, type Sheet } from "@/lib/sheets";
import { crisThreatSheet, listCrisThreats } from "@/lib/threats.functions";
import { ELEMENT_STYLE, asElement } from "@/lib/ordem/automation";
import { ELEMENTS, type Element } from "@/lib/ordem/types";
import { ElementIcon } from "@/components/sheet/OrdemParts";

export const Route = createFileRoute("/_app/ameacas")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Ameaças — FichaMaker" },
      {
        name: "description",
        content:
          "Bestiário de Ordem Paranormal: suas ameaças, as públicas e o catálogo do C.R.I.S.",
      },
    ],
  }),
  component: AmeacasPage,
});

type Card = {
  key: string;
  name: string;
  vd?: number | null;
  type?: string;
  size?: string;
  element?: Element | undefined;
  image?: string | null;
  author?: string | null;
  id?: string;
  mine?: boolean;
  slug?: string;
};

function AmeacasPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { session } = useSession();
  const me = session?.user.id;
  const [tab, setTab] = useState<"minhas" | "publicas" | "cris">("minhas");
  const [element, setElement] = useState<Element | "Todos">("Todos");
  const [q, setQ] = useState("");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const listCris = useServerFn(listCrisThreats);
  const getCris = useServerFn(crisThreatSheet);

  const { data: own = [], isLoading } = useQuery({
    queryKey: ["threats", "own", me],
    enabled: !!me,
    queryFn: async () => {
      const { data } = await supabase
        .from("characters")
        .select("id, user_id, name, data, updated_at")
        .eq("kind", "creature")
        .eq("user_id", me!)
        .order("updated_at", { ascending: false });
      return (data ?? []).map((c) => ({ id: c.id, sheet: normalizeSheet(c.data), name: c.name }));
    },
  });
  const { data: pub = [] } = useQuery({
    queryKey: ["threats", "public"],
    enabled: tab === "publicas",
    queryFn: async () => {
      const { data } = await supabase
        .from("characters")
        .select("id, user_id, name, data")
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
    enabled: tab === "cris",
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

  const cards: Card[] = useMemo(() => {
    const base =
      tab === "minhas"
        ? own.map((c) => fromSheet(c, true))
        : tab === "publicas"
          ? pub.map((c) => fromSheet(c, false))
          : (cris?.threats ?? []).map((t) => ({
              key: t.slug,
              slug: t.slug,
              name: t.name,
              vd: t.vd,
              type: t.type,
              size: t.size,
              element: asElement(t.element),
              image: t.image,
              author: t.author,
            }));
    return base.filter(
      (c) =>
        (element === "Todos" || c.element === element) &&
        (!q || c.name.toLowerCase().includes(q.toLowerCase())),
    );
  }, [tab, own, pub, cris, element, q]);

  async function create(sheet: Partial<Sheet>) {
    if (!me) return;
    const s = normalizeSheet({
      system: "ordem",
      kind: "creature",
      name: "Nova ameaça",
      level: 5,
      pv: { current: 20, max: 20 },
      defense: 12,
      attributes: { AGI: 1, FOR: 1, INT: 1, PRE: 1, VIG: 1 },
      ...sheet,
    });
    const full = { ...s, ...sheet };
    const { data, error } = await supabase
      .from("characters")
      .insert({
        user_id: me,
        name: full.name,
        system: "ordem",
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

  async function remove(id: string, name: string) {
    if (!confirm(`Excluir a ameaça "${name}"?`)) return;
    await supabase.from("characters").delete().eq("id", id);
    qc.invalidateQueries({ queryKey: ["threats"] });
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <header className="mb-6 flex flex-wrap items-end gap-4">
        <div className="flex-1">
          <h1 className="flex items-center gap-3 font-display text-3xl font-bold tracking-wide text-foreground">
            <Skull className="size-7 text-primary" /> Ameaças
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Crie criaturas, use as públicas da comunidade ou traga do C.R.I.S. para usar nos
            combates e no Escudo do Mestre.
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            const id = await create(element !== "Todos" ? { element } : {});
            if (id) navigate({ to: "/fichas/$id", params: { id } });
          }}
          className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-[0_0_24px_-6px_oklch(0.56_0.2_22)] hover:brightness-110"
        >
          <Plus className="size-4" /> Nova ameaça
        </button>
      </header>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (link.trim()) void importCris(link.trim());
        }}
        className="glass mb-6 flex items-center gap-3 rounded-2xl border border-border p-3"
      >
        <Link2 className="ml-1 size-4 shrink-0 text-primary" />
        <input
          className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
          placeholder="Cole um link de ameaça do C.R.I.S. (ex.: crisordemparanormal.com/ameaca/barata)"
          value={link}
          onChange={(e) => setLink(e.target.value)}
        />
        <button
          type="submit"
          disabled={!!busy}
          className="flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-3 py-1.5 text-sm font-semibold text-foreground hover:bg-primary/20"
        >
          {busy === link.trim() ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Download className="size-4" />
          )}{" "}
          Importar
        </button>
      </form>
      {err && <p className="-mt-4 mb-4 text-sm text-destructive">{err}</p>}

      <div className="mb-4 flex gap-1 border-b border-border">
        {(
          [
            ["minhas", "Minhas"],
            ["publicas", "Públicas"],
            ["cris", "Catálogo do C.R.I.S."],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`relative px-4 py-2.5 text-sm font-semibold transition-colors ${tab === k ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}
          >
            {l}
            {tab === k && (
              <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-primary shadow-[0_0_10px_oklch(0.56_0.2_22)]" />
            )}
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(["Todos", ...ELEMENTS] as const).map((el) => {
          const on = element === el;
          const st = el !== "Todos" ? ELEMENT_STYLE[el] : null;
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
                    : { borderColor: "oklch(0.56 0.2 22 / 0.6)", color: "white" }
                  : { borderColor: "oklch(1 0 0 / 0.1)", color: "oklch(0.7 0 0)" }
              }
            >
              {el !== "Todos" && <ElementIcon element={el} className="size-3" />} {el}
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

      {tab === "cris" && (
        <p className="mb-3 flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <Globe2 className="size-3.5" /> Lido na hora do site do C.R.I.S., com o crédito de cada
          autor. Importar cria uma cópia sua, editável.
        </p>
      )}

      {(isLoading || (tab === "cris" && crisLoading)) && (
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

      <div className="space-y-2">
        {cards.map((c, i) => {
          const st = c.element ? ELEMENT_STYLE[c.element] : null;
          return (
            <div
              key={c.key}
              style={{
                animationDelay: `${Math.min(i, 14) * 30}ms`,
                ...(st ? { borderColor: st.border } : {}),
              }}
              className="group relative flex animate-rise overflow-hidden rounded-xl border border-border bg-card/70 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_40px_-18px_oklch(0.56_0.2_22/0.7)]"
            >
              <div
                className="pointer-events-none absolute inset-0 opacity-80"
                style={{
                  background:
                    st?.bg ?? "linear-gradient(90deg, oklch(0.25 0.08 22 / 0.35), transparent 70%)",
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
                  </div>
                  <div className="text-xs font-semibold text-foreground/85">VD: {c.vd ?? "—"}</div>
                  <div className="text-xs text-muted-foreground">
                    {[c.type, c.size].filter(Boolean).join(" - ") || "—"}
                    {c.author && <span> · por {c.author}</span>}
                  </div>
                </div>
                {c.id ? (
                  <div className="flex items-center gap-2">
                    {c.mine && (
                      <button
                        type="button"
                        onClick={() => remove(c.id!, c.name)}
                        aria-label="Excluir"
                        className="rounded-md p-1.5 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    )}
                    <Link
                      to="/fichas/$id"
                      params={{ id: c.id }}
                      className="rounded-md bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground hover:brightness-110"
                    >
                      Ficha
                    </Link>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <a
                      href={`https://crisordemparanormal.com/ameaca/${c.slug}`}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-md p-1.5 text-muted-foreground hover:text-foreground"
                      aria-label="Ver no C.R.I.S."
                    >
                      <ExternalLink className="size-4" />
                    </a>
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={() => void importCris(c.slug!)}
                      className="flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:brightness-110 disabled:opacity-60"
                    >
                      {busy === c.slug ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Download className="size-3.5" />
                      )}{" "}
                      Importar
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {!isLoading && cards.length === 0 && !(tab === "cris" && crisLoading) && (
          <div className="rounded-2xl border border-dashed border-white/15 px-6 py-14 text-center text-sm text-muted-foreground">
            {tab === "minhas"
              ? "Nenhuma ameaça sua ainda. Crie uma ou importe do catálogo do C.R.I.S."
              : "Nada encontrado com esses filtros."}
          </div>
        )}
      </div>
    </div>
  );
}
