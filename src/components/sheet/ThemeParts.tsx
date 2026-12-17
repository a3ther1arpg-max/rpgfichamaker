// Dado hexagonal com skin, e o seletor de tema/skin da ficha.

import { useState } from "react";
import { createPortal } from "react-dom";
import { Palette, X } from "lucide-react";
import { DICE_SKINS, SHEET_THEMES, diceSkin, type DiceSkin } from "@/lib/themes";
import { ELEMENTS, type Element } from "@/lib/ordem/types";
import { ElementIcon } from "./OrdemParts";

export function DiceHex({
  skin,
  value,
  className = "size-12",
  spin,
}: {
  skin?: string | null | undefined;
  value?: number | string | null;
  className?: string;
  spin?: boolean;
}) {
  const d: DiceSkin = diceSkin(skin) ?? {
    key: "",
    label: "",
    group: "Cores",
    fill: "oklch(0.56 0.2 22)",
    stroke: "oklch(0.75 0.17 22)",
    text: "#fff",
  };
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center ${className} ${spin ? "animate-[fm-dice_0.55s_ease-out]" : ""}`}
    >
      <svg
        viewBox="0 0 100 100"
        className="absolute inset-0 size-full drop-shadow-[0_0_10px_rgba(0,0,0,0.6)]"
        aria-hidden
      >
        <polygon
          points="50,4 92,27 92,73 50,96 8,73 8,27"
          fill={d.fill}
          stroke={d.stroke}
          strokeWidth="4"
        />
        <polygon
          points="50,18 80,35 80,65 50,82 20,65 20,35"
          fill="none"
          stroke={d.stroke}
          strokeOpacity="0.35"
          strokeWidth="2"
        />
      </svg>
      {d.element && value == null ? (
        <ElementIcon element={d.element} className="relative size-1/2" />
      ) : (
        <span className="relative font-display text-sm font-bold" style={{ color: d.text }}>
          {value ?? ""}
        </span>
      )}
    </span>
  );
}

export function ThemePicker({
  theme,
  dice,
  onChange,
}: {
  theme?: string | undefined;
  dice?: string | undefined;
  onChange: (p: { theme?: string | undefined; diceSkin?: string | undefined }) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = theme && theme in SHEET_THEMES ? SHEET_THEMES[theme as Element] : null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm text-foreground hover:border-primary"
        title="Tema da ficha e skin dos dados"
      >
        {current ? (
          <ElementIcon element={current.key} className="size-4" />
        ) : (
          <Palette className="size-4 text-primary" />
        )}
        Tema
      </button>
      {open &&
        typeof document !== "undefined" &&
        // Portal: a barra do topo tem desfoque e cortava a janela
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
            onClick={() => setOpen(false)}
          >
            <div
              className="animate-rise flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[oklch(0.13_0_0)] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-border px-5 py-4">
                <div>
                  <h3 className="font-display text-lg font-bold text-foreground">Tema da ficha</h3>
                  <p className="text-xs text-muted-foreground">
                    Muda o fundo, os detalhes e as cores desta ficha (e o cartão dela em Fichas).
                    Salva sozinho.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Fechar"
                  className="rounded-md p-1.5 text-muted-foreground hover:bg-white/10 hover:text-foreground"
                >
                  <X className="size-5" />
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-5">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => onChange({ theme: undefined })}
                    className={`h-24 rounded-xl border p-3 text-left transition-all hover:-translate-y-0.5 ${!theme ? "border-[oklch(0.56_0.2_22)] shadow-[0_0_18px_oklch(0.56_0.2_22/0.4)]" : "border-white/10"} bg-[linear-gradient(135deg,oklch(0.25_0.08_22/0.5),oklch(0.12_0_0)_70%)]`}
                  >
                    <div className="text-sm font-bold text-foreground">Padrão</div>
                    <div className="text-[11px] text-muted-foreground">
                      Preto com detalhes vermelhos
                    </div>
                  </button>
                  {ELEMENTS.map((el: Element) => {
                    const t = SHEET_THEMES[el];
                    const on = theme === el;
                    return (
                      <button
                        key={el}
                        type="button"
                        onClick={() => onChange({ theme: el })}
                        style={{
                          backgroundImage: t.card,
                          borderColor: on ? t.accent : undefined,
                          boxShadow: on ? `0 0 20px ${t.glow}` : undefined,
                        }}
                        className="h-24 rounded-xl border border-white/10 p-3 text-left transition-all hover:-translate-y-0.5"
                      >
                        <div
                          className="flex items-center gap-1.5 text-sm font-bold"
                          style={{ color: t.accent }}
                        >
                          <ElementIcon element={el} className="size-4" /> {t.label}
                        </div>
                        <div className="text-[11px] text-foreground/70">{t.hint}</div>
                      </button>
                    );
                  })}
                </div>

                <h3 className="mb-3 mt-6 font-display text-lg font-bold text-foreground">
                  Skin dos dados
                </h3>
                {(["Cores", "Elementos"] as const).map((g) => (
                  <div key={g} className="mb-4">
                    <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {g}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {DICE_SKINS.filter((d) => d.group === g).map((d) => (
                        <button
                          key={d.key}
                          type="button"
                          onClick={() => onChange({ diceSkin: dice === d.key ? undefined : d.key })}
                          className={`flex w-24 flex-col items-center gap-1.5 rounded-xl border bg-white/[0.03] px-2 py-3 transition-all hover:-translate-y-0.5 ${dice === d.key ? "border-primary bg-primary/10" : "border-white/10"}`}
                        >
                          <DiceHex skin={d.key} className="size-10" />
                          <span className="text-[11px] text-foreground/80">{d.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex justify-end border-t border-border px-5 py-3">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:brightness-110"
                >
                  Concluir
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
