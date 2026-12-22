// Janela "Aparência do site": temas prontos, cores próprias, degradê, fundo e barra lateral.

import { useEffect, useRef, useState } from "react";
import { Check, ImagePlus, Loader2, Palette, RotateCcw, X } from "lucide-react";
import { Portal } from "@/components/Portal";
import { uploadImage } from "@/lib/upload-image";
import {
  THEME_PRESETS,
  applySiteTheme,
  pageBackground,
  saveSiteTheme,
  sidebarBackground,
  themeColors,
  type SiteTheme,
} from "@/lib/site-theme";
import { dice3dEnabled, setDice3d } from "@/lib/roll-events";
import { useIssuesMode } from "@/lib/issues-pref";

function ImageField({
  label,
  value,
  folder,
  onChange,
}: {
  label: string;
  value?: string | undefined;
  folder: string;
  onChange: (url: string | undefined) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  return (
    <div>
      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
      <div className="flex items-center gap-2">
        <div
          className="size-12 shrink-0 rounded-lg border border-white/10 bg-black/40 bg-cover bg-center"
          style={value ? { backgroundImage: `url("${value}")` } : undefined}
        />
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs text-foreground hover:border-primary"
        >
          {busy ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <ImagePlus className="size-3.5" />
          )}
          Enviar imagem
        </button>
        {value && (
          <button
            type="button"
            onClick={() => onChange(undefined)}
            className="text-xs text-muted-foreground hover:text-destructive"
          >
            Tirar
          </button>
        )}
        <input
          ref={input}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setBusy(true);
            setError("");
            try {
              onChange(await uploadImage(f, folder));
            } catch (err) {
              setError(err instanceof Error ? err.message : "Não foi possível enviar.");
            } finally {
              setBusy(false);
            }
          }}
        />
      </div>
      <input
        className="mt-1.5 w-full border-b border-white/10 bg-transparent py-1 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none"
        placeholder="ou cole o link de uma imagem (https://...)"
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value.trim() || undefined)}
      />
      {error && <p className="mt-1 text-[11px] text-destructive">{error}</p>}
    </div>
  );
}

export function SiteThemeDialog({ value, onClose }: { value: SiteTheme; onClose: () => void }) {
  const [t, setT] = useState<SiteTheme>(value);
  const [saving, setSaving] = useState(false);
  const [dice3d, setD3] = useState(dice3dEnabled());
  const [issueMode, setIssueMode] = useIssuesMode();
  const { accent, accent2 } = themeColors(t);

  // prévia ao vivo (volta ao salvo se fechar sem salvar)
  useEffect(() => applySiteTheme(t), [t]);
  const cancel = () => {
    applySiteTheme(value);
    onClose();
  };
  const patch = (p: Partial<SiteTheme>) => setT((x) => ({ ...x, ...p }));

  return (
    <Portal>
      <div
        className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        onClick={cancel}
      >
        <div
          className="animate-rise max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mb-4 flex items-center gap-2">
            <Palette className="size-5 text-primary" />
            <h2 className="flex-1 font-display text-lg font-bold text-foreground">
              Aparência do site
            </h2>
            <button
              type="button"
              onClick={cancel}
              className="text-muted-foreground hover:text-foreground"
              aria-label="Fechar"
            >
              <X className="size-5" />
            </button>
          </div>

          {/* prévia */}
          <div className="mb-5 flex h-28 overflow-hidden rounded-xl border border-white/10">
            <div
              className="w-1/4 border-r border-white/10 p-2"
              style={{ background: sidebarBackground(t) ?? "var(--sidebar)" }}
            >
              <div className="mb-1.5 h-2 w-3/4 rounded bg-white/20" />
              <div
                className="mb-1 h-1.5 w-2/3 rounded"
                style={{ background: accent ?? "var(--primary)" }}
              />
              <div className="mb-1 h-1.5 w-1/2 rounded bg-white/10" />
              <div className="h-1.5 w-3/5 rounded bg-white/10" />
            </div>
            <div
              className="flex flex-1 items-center justify-center gap-3"
              style={{ background: pageBackground(t) ?? "var(--background)" }}
            >
              <span
                className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white"
                style={{ background: accent ?? "var(--primary)" }}
              >
                Botão
              </span>
              <span
                className="rounded-lg border px-3 py-1.5 text-xs text-foreground"
                style={{ borderColor: accent ?? "var(--primary)" }}
              >
                Detalhe
              </span>
            </div>
          </div>

          <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Temas prontos
          </h3>
          <div className="mb-5 grid grid-cols-3 gap-2 sm:grid-cols-4">
            {THEME_PRESETS.map((p) => {
              const on = (t.preset ?? "carmesim") === p.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => patch({ preset: p.key, accent: undefined, accent2: undefined })}
                  className={`relative overflow-hidden rounded-xl border p-2 text-left transition-all ${on ? "border-primary ring-1 ring-primary" : "border-white/10 hover:border-white/30"}`}
                >
                  <div
                    className="mb-1.5 h-8 rounded-md"
                    style={{
                      background: p.accent2
                        ? `linear-gradient(120deg, ${p.accent}, ${p.accent2})`
                        : p.accent,
                    }}
                  />
                  <div className="truncate text-[11px] font-medium text-foreground">{p.label}</div>
                  {on && <Check className="absolute right-2 top-2 size-4 text-white drop-shadow" />}
                </button>
              );
            })}
          </div>

          <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Personalizado
          </h3>
          <div className="mb-5 flex flex-wrap items-center gap-4 rounded-xl border border-white/10 bg-black/20 p-3">
            <label className="flex items-center gap-2 text-xs text-foreground">
              <input
                type="color"
                value={accent ?? "#c8303f"}
                onChange={(e) =>
                  patch({ preset: "custom", accent: e.target.value, accent2: accent2 })
                }
                className="size-8 cursor-pointer rounded border-0 bg-transparent"
              />
              Cor dos detalhes
            </label>
            <label className="flex items-center gap-2 text-xs text-foreground">
              <input
                type="checkbox"
                className="accent-[var(--primary)]"
                checked={!!accent2}
                onChange={(e) =>
                  patch({
                    preset: "custom",
                    accent: accent ?? "#c8303f",
                    accent2: e.target.checked ? "#1e3a8a" : undefined,
                  })
                }
              />
              Degradê
            </label>
            {accent2 && (
              <label className="flex items-center gap-2 text-xs text-foreground">
                <input
                  type="color"
                  value={accent2}
                  onChange={(e) =>
                    patch({
                      preset: "custom",
                      accent: accent ?? "#c8303f",
                      accent2: e.target.value,
                    })
                  }
                  className="size-8 cursor-pointer rounded border-0 bg-transparent"
                />
                Segunda cor
              </label>
            )}
          </div>

          <div className="mb-5 grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <ImageField
                label="Imagem de fundo"
                folder="tema"
                value={t.bgImage}
                onChange={(v) => patch({ bgImage: v })}
              />
              {t.bgImage && (
                <label className="block text-[11px] text-muted-foreground">
                  Escurecer: {t.bgDim ?? 55}%
                  <input
                    type="range"
                    min={0}
                    max={90}
                    value={t.bgDim ?? 55}
                    onChange={(e) => patch({ bgDim: Number(e.target.value) })}
                    className="w-full accent-[var(--primary)]"
                  />
                </label>
              )}
            </div>
            <div className="space-y-2">
              <ImageField
                label="Barra lateral: imagem"
                folder="tema"
                value={t.sidebarImage}
                onChange={(v) => patch({ sidebarImage: v })}
              />
              <label className="flex items-center gap-2 text-xs text-foreground">
                <input
                  type="checkbox"
                  className="accent-[var(--primary)]"
                  checked={!!t.sidebarColor}
                  onChange={(e) =>
                    patch({ sidebarColor: e.target.checked ? "#141414" : undefined })
                  }
                />
                Cor fixa na barra
                {t.sidebarColor && (
                  <input
                    type="color"
                    value={t.sidebarColor}
                    onChange={(e) => patch({ sidebarColor: e.target.value })}
                    className="size-7 cursor-pointer rounded border-0 bg-transparent"
                  />
                )}
              </label>
            </div>
          </div>

          <label className="mb-5 flex items-center gap-2 text-xs text-foreground">
            <input
              type="checkbox"
              className="accent-[var(--primary)]"
              checked={dice3d}
              onChange={(e) => {
                setD3(e.target.checked);
                setDice3d(e.target.checked);
              }}
            />
            Animação 3D do dado ao rolar
          </label>

          <label className="mb-5 flex items-center gap-2 text-xs text-foreground">
            Avisos de regras nas fichas
            <select
              className="ml-auto rounded border border-white/10 bg-black/40 px-2 py-1 text-xs text-foreground focus:border-primary focus:outline-none"
              value={issueMode}
              onChange={(e) => setIssueMode(e.target.value as "panel" | "mini" | "off")}
            >
              <option value="panel">No topo da ficha</option>
              <option value="mini">Minimizados (botão no topo)</option>
              <option value="off">Não mostrar</option>
            </select>
          </label>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setT({})}
              className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="size-3.5" /> Voltar ao padrão
            </button>
            <span className="flex-1" />
            <button
              type="button"
              onClick={cancel}
              className="rounded-lg px-4 py-2 text-sm text-muted-foreground hover:text-foreground"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                try {
                  await saveSiteTheme(t);
                  onClose();
                } finally {
                  setSaving(false);
                }
              }}
              className="flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:brightness-110 disabled:opacity-60"
            >
              {saving && <Loader2 className="size-4 animate-spin" />} Salvar
            </button>
          </div>
        </div>
      </div>
    </Portal>
  );
}
