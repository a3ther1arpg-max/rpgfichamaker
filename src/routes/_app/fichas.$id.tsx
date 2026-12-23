import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { Portal } from "@/components/Portal";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  FileDown,
  Globe,
  Minus,
  Pencil,
  Plus,
  Save,
  Share2,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { shareRollsWithCampaigns } from "@/lib/campaign-rolls";
import { Button } from "@/components/ui/button";
import { SheetView } from "@/components/SheetView";
import { OrdemSheet } from "@/components/sheet/OrdemSheet";
import { T20Sheet } from "@/components/sheet/T20Sheet";
import { ThemePicker } from "@/components/sheet/ThemeParts";
import { ThreatView } from "@/components/sheet/ThreatView";
import { sheetTheme, themeStyle } from "@/lib/themes";
import { toggleSheetShare } from "@/lib/share.functions";
import { useIssuesMode, type IssuesMode } from "@/lib/issues-pref";
import {
  ATTRS,
  KIND_LABEL,
  SYSTEM_LABEL,
  OP_NEX_VALUES,
  derivedStats,
  normalizeSheet,
  validateSheet,
  type Sheet,
} from "@/lib/sheets";

export const Route = createFileRoute("/_app/fichas/$id")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Ficha — FichaMaker" },
      { name: "description", content: "Ficha editável de personagem de RPG." },
      { property: "og:title", content: "Ficha — FichaMaker" },
      { property: "og:description", content: "Ficha editável de personagem de RPG." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: async ({ params }) => {
    const { data } = await supabase
      .from("characters")
      .select("id, user_id, data, public_token")
      .eq("id", params.id)
      .maybeSingle();
    if (!data) throw notFound();
    const { data: auth } = await supabase.auth.getSession();
    const uid = auth.session?.user.id;
    let readOnly = data.user_id !== uid;
    // Mestre de uma campanha em que a ficha está vinculada também pode editar
    if (readOnly && uid) {
      const { data: gm } = await supabase.rpc("campaign_character_access", {
        _character: data.id,
        _uid: uid,
        _edit: true,
      });
      if (gm) readOnly = false;
    }
    return {
      id: data.id,
      sheet: normalizeSheet(data.data),
      publicToken: data.public_token,
      readOnly,
      owner: !!uid && data.user_id === uid,
    };
  },
  // Sempre busca a ficha salva ao abrir (sem reaproveitar uma cópia antiga em cache)
  staleTime: 0,
  gcTime: 0,
  preloadStaleTime: 0,
  preloadGcTime: 0,
  component: SheetRoute,
});

const input =
  "min-w-0 w-full rounded-md border border-border bg-input/40 px-2 py-1.5 text-sm text-foreground focus:border-primary focus:outline-none";

function Section({
  title,
  children,
  action,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between border-b border-primary/30 pb-2">
        <h2 className="font-display text-sm font-bold uppercase tracking-widest text-primary">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Field({
  label,
  value,
  onChange,
  area,
}: {
  label: string;
  value?: string | undefined;
  onChange: (v: string) => void;
  area?: boolean;
}) {
  return (
    <label className="block">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      {area ? (
        <textarea
          className={`${input} min-h-20`}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input className={input} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  );
}

function Pool({
  label,
  pool,
  expected,
  onChange,
}: {
  label: string;
  pool: { current: number; max: number };
  expected: number | null;
  onChange: (p: { current: number; max: number }) => void;
}) {
  return (
    <div className="rounded-lg border border-border bg-secondary/40 p-3 text-center">
      <div className="text-[11px] font-bold uppercase tracking-widest text-primary">{label}</div>
      <div className="mt-1 flex items-center justify-center gap-1">
        <input
          type="number"
          className={`${input} w-16 text-center`}
          value={pool.current}
          onChange={(e) => onChange({ ...pool, current: Number(e.target.value) })}
        />
        <span className="text-muted-foreground">/</span>
        <input
          type="number"
          className={`${input} w-16 text-center`}
          value={pool.max}
          onChange={(e) => onChange({ ...pool, max: Number(e.target.value) })}
        />
      </div>
      {expected !== null && expected !== pool.max && (
        <div className="mt-1 text-[11px] text-destructive">Regras: {expected}</div>
      )}
    </div>
  );
}

type IssueList = { level: string; message: string }[];

function IssueItems({ issues }: { issues: IssueList }) {
  return (
    <ul className="space-y-1 text-sm text-foreground/85">
      {issues.map((i, k) => (
        <li key={k}>
          <span className="font-semibold uppercase text-amber-300/90">{i.level}:</span> {i.message}
        </li>
      ))}
    </ul>
  );
}

/** Painel de avisos no topo da ficha: abre/fecha, minimiza para o cabeçalho ou some. */
function IssuesPanel({ issues, onMode }: { issues: IssueList; onMode: (m: IssuesMode) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-4 py-2.5">
      <div className="flex items-center gap-2 text-sm text-amber-200/90">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <AlertTriangle className="size-4 shrink-0" /> {issues.length} observaç
          {issues.length === 1 ? "ão" : "ões"} pelas regras
          <span className="ml-auto text-xs text-muted-foreground">{open ? "ocultar" : "ver"}</span>
        </button>
        <button
          type="button"
          onClick={() => onMode("mini")}
          className="rounded px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-white/5 hover:text-foreground"
          title="Minimizar: os avisos ficam só num botão no topo"
        >
          <Minus className="size-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onMode("off")}
          className="rounded px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-white/5 hover:text-foreground"
          title="Não mostrar avisos (reative em Aparência do site)"
        >
          <X className="size-3.5" />
        </button>
      </div>
      {open && (
        <div className="mt-2">
          <IssueItems issues={issues} />
        </div>
      )}
    </div>
  );
}

/** Avisos minimizados: um botão pequeno no cabeçalho que abre a lista. */
function IssuesButton({ issues, onMode }: { issues: IssueList; onMode: (m: IssuesMode) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1 rounded-lg border border-amber-500/30 px-2 py-1.5 text-xs text-amber-200/90 hover:border-amber-400"
        title="Avisos de regras"
      >
        <AlertTriangle className="size-3.5" /> {issues.length}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-40 mt-2 w-80 max-w-[90vw] rounded-xl border border-amber-500/25 bg-card p-3 shadow-xl">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-amber-200/90">
            <AlertTriangle className="size-3.5" /> Avisos de regras
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="ml-auto text-muted-foreground hover:text-foreground"
              aria-label="Fechar"
            >
              <X className="size-3.5" />
            </button>
          </div>
          <div className="max-h-72 overflow-y-auto">
            <IssueItems issues={issues} />
          </div>
          <div className="mt-3 flex gap-3 border-t border-white/10 pt-2 text-[11px]">
            <button
              type="button"
              className="text-primary hover:underline"
              onClick={() => onMode("panel")}
            >
              Mostrar no topo da ficha
            </button>
            <button
              type="button"
              className="ml-auto text-muted-foreground hover:text-foreground"
              onClick={() => onMode("off")}
            >
              Não mostrar mais
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

type ListKey = "skills" | "abilities" | "rituals" | "attacks" | "inventory";

/** Recria a página a cada ficha (o estado local é inicializado a partir do loader). */
function SheetRoute() {
  const { id } = Route.useLoaderData();
  return <SheetPage key={id} />;
}

function SheetPage() {
  const loaded = Route.useLoaderData();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [s, setS] = useState<Sheet>(loaded.sheet);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [token, setToken] = useState<string | null>(loaded.publicToken);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const toggleShare = useServerFn(toggleSheetShare);
  const shareUrl = token ? `${window.location.origin}/ficha/${token}` : null;

  const { issues } = useMemo(() => validateSheet(s, { autoFix: false }), [s]);
  const [issueMode, setIssueMode] = useIssuesMode();
  const issuesBtn =
    issueMode === "mini" && issues.length > 0 ? (
      <IssuesButton issues={issues} onMode={setIssueMode} />
    ) : null;
  const d = useMemo(() => derivedStats(s), [s]);
  const isOrdem = s.system === "ordem";

  const dirty = useRef(false);
  const readOnly = loaded.readOnly;
  // rolagens do dono da ficha aparecem para o mestre das campanhas em que ela está
  const nameRef = useRef(s.name);
  nameRef.current = s.name;
  useEffect(() => {
    if (!loaded.owner) return;
    return shareRollsWithCampaigns(loaded.id, () => nameRef.current);
  }, [loaded.id, loaded.owner]);
  const [editThreat, setEditThreat] = useState(false);
  const set = (patch: Partial<Sheet>) => {
    // Ficha pública de outra pessoa: dá para mexer (rolar, testar), mas nada é salvo.
    if (!readOnly) dirty.current = true;
    setSaved(false);
    setS((prev) => ({ ...prev, ...patch }));
  };
  const setList = <K extends ListKey>(key: K, list: Sheet[K]) =>
    set({ [key]: list } as Partial<Sheet>);
  const updateItem = <K extends ListKey>(key: K, i: number, patch: Record<string, unknown>) =>
    setList(
      key,
      (s[key] as unknown[]).map((x, j) =>
        j === i ? { ...(x as object), ...patch } : x,
      ) as Sheet[K],
    );
  const removeItem = <K extends ListKey>(key: K, i: number) =>
    setList(key, (s[key] as unknown[]).filter((_, j) => j !== i) as Sheet[K]);
  const addItem = <K extends ListKey>(key: K) =>
    setList(key, [...(s[key] as unknown[]), { name: "" }] as Sheet[K]);

  async function save() {
    dirty.current = false;
    setSaving(true);
    const { error } = await supabase
      .from("characters")
      .update({
        name: s.name,
        system: s.system,
        kind: s.kind,
        data: s as never,
        updated_at: new Date().toISOString(),
      })
      .eq("id", loaded.id);
    setSaving(false);
    if (!error) {
      setSaved(true);
      qc.invalidateQueries({ queryKey: ["characters"] });
    }
  }
  // Salvamento automático: 0,9 s depois da última alteração.
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    if (!dirty.current) return;
    const t = setTimeout(() => void saveRef.current(), 900);
    return () => clearTimeout(t);
  }, [s]);

  async function copyToMine() {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    const { data: row, error } = await supabase
      .from("characters")
      .insert({
        user_id: u.user.id,
        name: s.name,
        system: s.system,
        kind: s.kind,
        data: loaded.sheet as never,
      })
      .select("id")
      .single();
    if (error) return alert(`Não foi possível copiar: ${error.message}`);
    qc.invalidateQueries({ queryKey: ["characters"] });
    navigate({ to: "/fichas/$id", params: { id: row.id } });
  }

  async function remove() {
    if (!confirm("Excluir esta ficha?")) return;
    await supabase.from("characters").delete().eq("id", loaded.id);
    qc.invalidateQueries({ queryKey: ["characters"] });
    navigate({ to: "/fichas" });
  }

  async function changeShare(enable: boolean) {
    setShareBusy(true);
    try {
      const r = await toggleShare({ data: { id: loaded.id, enable } });
      setToken(r.token);
      if (!enable) setShareOpen(false);
    } finally {
      setShareBusy(false);
    }
  }
  async function copyLink() {
    if (!shareUrl) return;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const listEditor = (
    key: ListKey,
    cols: { k: string; label: string; w?: string; num?: boolean }[],
  ) => (
    <div className="space-y-2">
      {(s[key] as Record<string, unknown>[]).map((row, i) => (
        <div
          key={i}
          className="relative grid min-w-0 grid-cols-2 gap-2 border-b border-border pb-3 pr-9 last:border-b-0"
        >
          {cols.map((c) => {
            const multiline = c.k === "name" || c.k === "description" || c.k === "notes";
            const value = (row[c.k] as string | number | undefined) ?? "";
            return (
              <label key={c.k} className={`min-w-0 ${multiline ? "col-span-2" : ""}`}>
                <span className="mb-1 block text-xs font-medium text-muted-foreground">
                  {c.label}
                </span>
                {multiline ? (
                  <textarea
                    rows={c.k === "name" ? 2 : 3}
                    placeholder={c.label}
                    className={`${input} resize-y leading-relaxed`}
                    value={value}
                    onChange={(e) => updateItem(key, i, { [c.k]: e.target.value })}
                  />
                ) : (
                  <input
                    placeholder={c.label}
                    type={c.num ? "number" : "text"}
                    className={input}
                    value={value}
                    onChange={(e) =>
                      updateItem(key, i, { [c.k]: c.num ? Number(e.target.value) : e.target.value })
                    }
                  />
                )}
              </label>
            );
          })}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => removeItem(key, i)}
            className="absolute right-0 top-5 size-8 text-muted-foreground hover:text-destructive"
            aria-label={`Remover ${String(row["name"] || "registro")}`}
            title="Remover registro"
          >
            <X className="size-4" />
          </Button>
        </div>
      ))}
      {(s[key] as unknown[]).length === 0 && (
        <p className="text-sm text-muted-foreground">Nada aqui ainda.</p>
      )}
    </div>
  );
  const addBtn = (key: ListKey) => (
    <button
      onClick={() => addItem(key)}
      className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
    >
      <Plus className="size-3.5" /> Adicionar
    </button>
  );

  const theme = sheetTheme(s.theme);
  return (
    <div
      className="scrollbar-thin-dark flex-1 overflow-y-auto transition-[background] duration-700"
      style={themeStyle(theme)}
    >
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-background/80 px-4 py-3 backdrop-blur">
        <Link
          to="/fichas"
          className="text-muted-foreground hover:text-foreground"
          aria-label="Voltar"
        >
          <ArrowLeft className="size-5" />
        </Link>
        <span className="truncate font-display font-semibold text-foreground">{s.name}</span>
        {readOnly ? (
          <div className="ml-auto flex gap-2">
            {issuesBtn}
            <span className="hidden items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs text-foreground sm:flex">
              <Globe className="size-3.5 text-primary" /> Ficha pública de outro jogador ·
              alterações não são salvas
            </span>
            <button
              onClick={copyToMine}
              className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground hover:brightness-110"
            >
              <Copy className="size-4" /> Copiar para minhas fichas
            </button>
          </div>
        ) : (
          <div className="ml-auto flex gap-2">
            {issuesBtn}
            {s.kind === "creature" && (
              <button
                onClick={() => setEditThreat(!editThreat)}
                className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm text-foreground hover:border-primary"
                title={editThreat ? "Ver como ficha compartilhada" : "Editar todos os campos"}
              >
                <Pencil className="size-4 text-primary" /> {editThreat ? "Ver ficha" : "Editar"}
              </button>
            )}
            <ThemePicker theme={s.theme} dice={s.diceSkin} onChange={(p) => set(p)} />
            <button
              onClick={() => setShareOpen(true)}
              className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm text-foreground hover:border-primary"
              title="Gerar link público da ficha"
            >
              <Share2 className="size-4 text-primary" /> Compartilhar
            </button>
            <button
              onClick={() => window.print()}
              className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm text-foreground hover:border-primary"
              title="Exportar a ficha em PDF"
            >
              <FileDown className="size-4 text-primary" /> PDF
            </button>
            <button
              onClick={() => set(validateSheet(s).sheet)}
              className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm text-foreground hover:border-primary"
              title="Recalcula PV, PE, SAN e PM pelas regras"
            >
              <Wand2 className="size-4 text-primary" /> Aplicar regras
            </button>
            <button
              onClick={save}
              disabled={saving}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors disabled:opacity-60 ${saved ? "border border-border text-muted-foreground" : "bg-primary text-primary-foreground hover:brightness-110"}`}
              title="As alterações são salvas automaticamente"
            >
              {saved ? <Check className="size-4" /> : <Save className="size-4" />}{" "}
              {saved ? "Salvo" : saving ? "Salvando..." : "Salvar"}
            </button>
            <button
              onClick={remove}
              className="p-1.5 text-muted-foreground hover:text-destructive"
              aria-label="Excluir ficha"
            >
              <Trash2 className="size-4" />
            </button>
          </div>
        )}
      </div>

      {s.kind === "creature" && !editThreat ? (
        <div className="px-4 py-6">
          <ThreatView s={s} onPv={readOnly ? undefined : (pv) => set({ pv })} />
        </div>
      ) : isOrdem || s.system === "t20" ? (
        <div
          className={`mx-auto w-full space-y-4 px-4 py-6 ${isOrdem ? "max-w-[1500px]" : "max-w-[1280px]"}`}
        >
          {issueMode === "panel" && issues.length > 0 && (
            <IssuesPanel issues={issues} onMode={setIssueMode} />
          )}
          {isOrdem ? (
            <OrdemSheet s={s} set={set} readOnly={readOnly} />
          ) : (
            <T20Sheet s={s} set={set} readOnly={readOnly} />
          )}
        </div>
      ) : (
        <div className="mx-auto w-full max-w-5xl space-y-4 px-4 py-6">
          <div className="rounded-xl border border-border bg-card p-5">
            <input
              className="w-full bg-transparent font-display text-3xl font-bold text-foreground focus:outline-none"
              value={s.name}
              onChange={(e) => set({ name: e.target.value })}
            />
            <div className="mt-1 text-xs uppercase tracking-widest text-muted-foreground">
              {KIND_LABEL[s.kind]} · {SYSTEM_LABEL[s.system]}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
              <label className="block">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {isOrdem ? "NEX" : "Nível"}
                </span>
                {isOrdem ? (
                  <select
                    className={input}
                    value={s.level}
                    onChange={(e) => set({ level: Number(e.target.value) })}
                  >
                    {OP_NEX_VALUES.map((n) => (
                      <option key={n} value={n}>
                        {n}%
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="number"
                    min={1}
                    max={20}
                    className={input}
                    value={s.level}
                    onChange={(e) => set({ level: Number(e.target.value) })}
                  />
                )}
              </label>
              <Field label="Classe" value={s.className} onChange={(v) => set({ className: v })} />
              {isOrdem ? (
                <Field label="Trilha" value={s.trail} onChange={(v) => set({ trail: v })} />
              ) : (
                <Field label="Raça" value={s.race} onChange={(v) => set({ race: v })} />
              )}
              <Field label="Origem" value={s.origin} onChange={(v) => set({ origin: v })} />
              {isOrdem ? (
                <Field label="Patente" value={s.patent} onChange={(v) => set({ patent: v })} />
              ) : (
                <Field label="Divindade" value={s.deity} onChange={(v) => set({ deity: v })} />
              )}
              <Field label="Conceito" value={s.concept} onChange={(v) => set({ concept: v })} />
              <Field
                label="Deslocamento"
                value={s.displacement}
                onChange={(v) => set({ displacement: v })}
              />
              <label className="block">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Tipo
                </span>
                <select
                  className={input}
                  value={s.kind}
                  onChange={(e) => set({ kind: e.target.value as Sheet["kind"] })}
                >
                  <option value="character">Personagem</option>
                  <option value="npc">NPC</option>
                  <option value="creature">Criatura</option>
                </select>
              </label>
            </div>
          </div>

          {issues.length > 0 && (
            <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4">
              <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-destructive">
                <AlertTriangle className="size-4" /> Validação pelas regras
              </div>
              <ul className="space-y-1 text-sm text-foreground">
                {issues.map((i, k) => (
                  <li key={k}>
                    <span className="font-semibold uppercase text-primary">{i.level}:</span>{" "}
                    {i.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-[1fr_2fr]">
            <Section title="Atributos">
              <div className="grid grid-cols-3 gap-2 md:grid-cols-2 lg:grid-cols-3">
                {ATTRS[s.system].map((a) => (
                  <div
                    key={a.key}
                    className="rounded-full border-2 border-primary/60 bg-secondary/40 p-2 text-center"
                  >
                    <div className="text-[10px] font-bold uppercase tracking-widest text-primary">
                      {a.key}
                    </div>
                    <input
                      type="number"
                      className="w-full bg-transparent text-center font-display text-2xl font-bold text-foreground focus:outline-none"
                      value={s.attributes[a.key] ?? 0}
                      onChange={(e) =>
                        set({ attributes: { ...s.attributes, [a.key]: Number(e.target.value) } })
                      }
                    />
                    <div className="text-[10px] text-muted-foreground">{a.label}</div>
                  </div>
                ))}
              </div>
            </Section>
            <Section title="Recursos">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <Pool label="PV" pool={s.pv} expected={d.pv} onChange={(pv) => set({ pv })} />
                {isOrdem && s.pe && (
                  <Pool label="PE" pool={s.pe} expected={d.pe} onChange={(pe) => set({ pe })} />
                )}
                {isOrdem && s.san && (
                  <Pool
                    label="Sanidade"
                    pool={s.san}
                    expected={d.san}
                    onChange={(san) => set({ san })}
                  />
                )}
                {!isOrdem && s.pm && (
                  <Pool label="PM" pool={s.pm} expected={d.pm} onChange={(pm) => set({ pm })} />
                )}
                <div className="rounded-lg border border-border bg-secondary/40 p-3 text-center">
                  <div className="text-[11px] font-bold uppercase tracking-widest text-primary">
                    Defesa
                  </div>
                  <input
                    type="number"
                    className={`${input} mx-auto mt-1 w-16 text-center`}
                    value={s.defense}
                    onChange={(e) => set({ defense: Number(e.target.value) })}
                  />
                  {d.defense !== null && (
                    <div className="mt-1 text-[11px] text-muted-foreground">Base: {d.defense}</div>
                  )}
                </div>
              </div>
              {d.peLimit !== null && (
                <p className="mt-3 text-xs text-muted-foreground">
                  Limite de PE por turno: {d.peLimit}
                </p>
              )}
            </Section>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Section title="Perícias" action={addBtn("skills")}>
              {listEditor("skills", [
                { k: "name", label: "Perícia" },
                { k: "attribute", label: "Atr.", w: "w-16" },
                { k: "grade", label: isOrdem ? "Grau" : "Treino", w: "w-28" },
                { k: "bonus", label: "Bônus", w: "w-16", num: true },
              ])}
            </Section>
            <Section title="Ataques" action={addBtn("attacks")}>
              {listEditor("attacks", [
                { k: "name", label: "Arma" },
                { k: "test", label: "Teste", w: "w-20" },
                { k: "damage", label: "Dano", w: "w-20" },
                { k: "critical", label: "Crítico", w: "w-20" },
              ])}
            </Section>
          </div>

          <Section title="Habilidades e poderes" action={addBtn("abilities")}>
            {listEditor("abilities", [
              { k: "name", label: "Nome", w: "w-48" },
              { k: "description", label: "Descrição" },
            ])}
          </Section>
          <Section title={isOrdem ? "Rituais" : "Magias"} action={addBtn("rituals")}>
            {listEditor("rituals", [
              { k: "name", label: "Nome", w: "w-40" },
              { k: "circle", label: "Círculo", w: "w-20", num: true },
              { k: "cost", label: isOrdem ? "PE" : "PM", w: "w-16" },
              { k: "description", label: "Efeito" },
            ])}
          </Section>
          <Section title="Inventário" action={addBtn("inventory")}>
            {listEditor("inventory", [
              { k: "name", label: "Item" },
              { k: "quantity", label: "Qtd", w: "w-16", num: true },
              { k: "category", label: "Categoria", w: "w-24" },
              { k: "notes", label: "Notas" },
            ])}
          </Section>

          <Section title="Interpretação">
            <div className="grid gap-3 md:grid-cols-2">
              <Field
                area
                label="Aparência"
                value={s.appearance}
                onChange={(v) => set({ appearance: v })}
              />
              <Field
                area
                label="Personalidade"
                value={s.personality}
                onChange={(v) => set({ personality: v })}
              />
              <Field
                area
                label="História"
                value={s.history}
                onChange={(v) => set({ history: v })}
              />
              <Field area label="Anotações" value={s.notes} onChange={(v) => set({ notes: v })} />
            </div>
          </Section>
        </div>
      )}

      {shareOpen && (
        <Portal>
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
            onClick={() => setShareOpen(false)}
          >
            <div
              className="w-full max-w-md rounded-xl border border-border bg-card p-5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-foreground">
                  Compartilhar ficha
                </h2>
                <button
                  onClick={() => setShareOpen(false)}
                  className="text-muted-foreground hover:text-foreground"
                  aria-label="Fechar"
                >
                  <X className="size-5" />
                </button>
              </div>
              {shareUrl ? (
                <>
                  <p className="text-sm text-muted-foreground">
                    Qualquer pessoa com este link vê a ficha (somente leitura), sem precisar de
                    conta.
                  </p>
                  <div className="mt-3 flex gap-2">
                    <input
                      readOnly
                      className={`${input} flex-1`}
                      value={shareUrl}
                      onFocus={(e) => e.target.select()}
                    />
                    <button
                      onClick={copyLink}
                      className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                    >
                      {copied ? <Check className="size-4" /> : <Copy className="size-4" />}{" "}
                      {copied ? "Copiado" : "Copiar"}
                    </button>
                  </div>
                  <button
                    onClick={() => changeShare(false)}
                    disabled={shareBusy}
                    className="mt-3 text-xs text-destructive hover:underline disabled:opacity-60"
                  >
                    Desativar link
                  </button>
                </>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">
                    Gere um link público para mostrar esta ficha a outras pessoas. Você pode
                    desativar quando quiser.
                  </p>
                  <button
                    onClick={() => changeShare(true)}
                    disabled={shareBusy}
                    className="mt-3 flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
                  >
                    <Share2 className="size-4" /> {shareBusy ? "Gerando..." : "Gerar link público"}
                  </button>
                </>
              )}
            </div>
          </div>
        </Portal>
      )}

      <div className="sheet-print-only">
        <SheetView s={s} />
      </div>
    </div>
  );
}
