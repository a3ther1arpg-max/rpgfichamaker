// Grimório Ritualístico: um livro que abre na tela e folheia, uma página por ritual.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { Portal } from "@/components/Portal";
import { RITUALS } from "@/lib/ordem/rituals";
import { RITUAL_COST } from "@/lib/ordem/compendium";
import { asElement, fold } from "@/lib/ordem/automation";
import { ElementIcon } from "./OrdemParts";
import type { CompendiumRitual, Element } from "@/lib/ordem/types";
import type { Ritual } from "@/lib/sheets";
import { ritualModes, type RitualModeKey } from "@/lib/ordem/ritual-modes";

/** Tinta de cada elemento no papel. */
const INK: Record<Element, string> = {
  Sangue: "#8a0f1c",
  Morte: "#2b2b2b",
  Conhecimento: "#8a6a10",
  Energia: "#5b21b6",
  Medo: "#1e5a66",
};

/** Rituais que podem ir no grimório (1º e 2º círculos). */
export const GRIMOIRE_RITUALS = RITUALS.filter((r) => r.circle <= 2);

/** Ritual do livro no formato da ficha (o mesmo que o "Do livro" adiciona). */
export function ritualFromBook(r: CompendiumRitual): Ritual {
  return {
    name: r.name,
    circle: r.circle,
    element: r.elements[0] ?? "Medo",
    cost: `${RITUAL_COST[r.circle]} PE`,
    execution: r.execution,
    ...(/consumir manancial/i.test(r.name) ? { grantsTemp: true } : {}),
    ...(/arma atroz/i.test(r.name)
      ? {
          mods: [
            { target: "attack" as const, value: 2 },
            { target: "critMargin" as const, value: 1 },
          ],
        }
      : {}),
    description: r.summary,
    ...(r.range ? { range: r.range } : {}),
    ...(r.target ? { target: r.target } : {}),
    ...(r.duration ? { duration: r.duration } : {}),
    ...(r.resistance ? { resistance: r.resistance } : {}),
    ...(r.damage ? { damage: r.damage } : {}),
    ...(r.discente
      ? {
          discente: {
            cost: r.discente.cost,
            ...(r.discente.damage ? { damage: r.discente.damage } : {}),
            ...(r.discente.requires ? { requires: r.discente.requires } : {}),
          },
        }
      : {}),
    ...(r.verdadeiro
      ? {
          verdadeiro: {
            cost: r.verdadeiro.cost,
            ...(r.verdadeiro.damage ? { damage: r.verdadeiro.damage } : {}),
            ...(r.verdadeiro.requires ? { requires: r.verdadeiro.requires } : {}),
          },
        }
      : {}),
  };
}

export const findRitual = (name: string) => RITUALS.find((r) => fold(r.name) === fold(name));

const PAPER = "radial-gradient(ellipse at 30% 20%, #efe2c2 0%, #e2cfa3 55%, #cdb27e 100%)";
/** Capas prontas: cor do couro e dos detalhes (moldura, sigilo e título). */
export const COVERS: { key: string; label: string; base: string; trim: string; group: string }[] = [
  { key: "Sangue", label: "Sangue", base: "#7a0f1a", trim: "#e7c77d", group: "Elementos" },
  { key: "Morte", label: "Morte", base: "#2a2a2e", trim: "#c9c9d1", group: "Elementos" },
  { key: "Energia", label: "Energia", base: "#4c1d95", trim: "#d8c4ff", group: "Elementos" },
  {
    key: "Conhecimento",
    label: "Conhecimento",
    base: "#6b4e0a",
    trim: "#f2cf6b",
    group: "Elementos",
  },
  { key: "Medo", label: "Medo", base: "#123a44", trim: "#a5e6f0", group: "Elementos" },
  { key: "couro", label: "Couro", base: "#5a1a1f", trim: "#e7c77d", group: "Cores" },
  { key: "ebano", label: "Ébano", base: "#141414", trim: "#d4af37", group: "Cores" },
  { key: "floresta", label: "Floresta", base: "#1f3d22", trim: "#c8a46a", group: "Cores" },
  { key: "oceano", label: "Oceano", base: "#16345e", trim: "#d6dde8", group: "Cores" },
  { key: "vinho", label: "Vinho", base: "#4a0d2b", trim: "#f0b7c8", group: "Cores" },
  { key: "ferrugem", label: "Ferrugem", base: "#7a3a12", trim: "#f3d29b", group: "Cores" },
  { key: "marfim", label: "Marfim", base: "#d9cfb4", trim: "#4a3418", group: "Cores" },
];

/** Cores da capa: uma capa pronta (chave) ou cor livre (#hex) com detalhes próprios. */
export function coverColors(color?: string, trim?: string) {
  const c = COVERS.find((x) => x.key === color);
  return {
    base: c?.base ?? (color?.startsWith("#") ? color : "#5a1a1f"),
    trim: trim ?? c?.trim ?? "#e7c77d",
  };
}

const leather = (base: string) =>
  `radial-gradient(ellipse at 40% 35%, color-mix(in oklab, ${base}, white 10%) 0%, ${base} 55%, color-mix(in oklab, ${base}, black 60%) 100%)`;

function Page({ side, children }: { side: "left" | "right"; children?: ReactNode }) {
  return (
    <div
      className="absolute inset-0 overflow-hidden p-[7%] text-[#2b1a0e]"
      style={{
        background: PAPER,
        boxShadow:
          side === "right"
            ? "inset 18px 0 24px -14px rgba(60,30,10,.55)"
            : "inset -18px 0 24px -14px rgba(60,30,10,.55)",
        borderRadius: side === "right" ? "0 6px 6px 0" : "6px 0 0 6px",
      }}
    >
      {children}
    </div>
  );
}

function RitualPage({
  r,
  n,
  onCast,
}: {
  r: CompendiumRitual;
  n: number;
  onCast?: ((r: CompendiumRitual, mode: RitualModeKey) => void) | undefined;
}) {
  const modes = ritualModes(ritualFromBook(r));
  const el = asElement(r.elements[0]);
  const color = el ? INK[el] : "#5a1a1f";
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-[#6b4a2a]/40 pb-1.5">
        <span className="text-[10px] uppercase tracking-[0.2em] text-[#6b4a2a]">
          {r.circle}º círculo · {RITUAL_COST[r.circle]} PE
        </span>
        {el && (
          <span style={{ color }} className="drop-shadow-[0_0_1px_#0008]">
            <ElementIcon element={el} className="size-5" />
          </span>
        )}
      </div>
      <h3 className="mt-2 font-display text-[clamp(15px,2.4vw,22px)] font-bold leading-tight">
        {r.name}
      </h3>
      <div className="text-[10px] italic text-[#6b4a2a]">{r.elements.join(" / ")}</div>
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10.5px] leading-snug">
        {(
          [
            ["Execução", r.execution],
            ["Alcance", r.range],
            ["Alvo", r.target],
            ["Duração", r.duration],
            ["Resistência", r.resistance],
            ["Dados", r.damage],
          ] as const
        )
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k}>
              <dt className="inline font-semibold">{k}: </dt>
              <dd className="inline">{v}</dd>
            </div>
          ))}
      </dl>
      <p className="mt-2 min-h-0 overflow-y-auto font-serif [scrollbar-width:none] text-[clamp(11px,1.6vw,13.5px)] leading-relaxed first-letter:float-left first-letter:mr-1 first-letter:font-display first-letter:text-3xl first-letter:leading-none first-letter:text-[#5a1a1f]">
        {r.summary}
      </p>
      <div className="mt-auto space-y-1 text-[10.5px] leading-snug">
        {r.discente && (
          <p>
            <b>Discente (+{r.discente.cost} PE):</b>{" "}
            {[
              r.discente.damage,
              r.discente.summary,
              r.discente.requires && `Requer ${r.discente.requires}`,
            ]
              .filter(Boolean)
              .join(" · ") || "versão ampliada."}
          </p>
        )}
        {r.verdadeiro && (
          <p>
            <b>Verdadeiro (+{r.verdadeiro.cost} PE):</b>{" "}
            {[
              r.verdadeiro.damage,
              r.verdadeiro.summary,
              r.verdadeiro.requires && `Requer ${r.verdadeiro.requires}`,
            ]
              .filter(Boolean)
              .join(" · ") || "versão máxima."}
          </p>
        )}
        {onCast && (
          <div
            className="flex flex-wrap items-center justify-center gap-1.5 border-t border-[#6b4a2a]/30 pt-1.5"
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
          >
            {modes.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => onCast(r, m.key)}
                title={m.damage ? `Conjurar e rolar ${m.damage}` : `Conjurar (${m.label})`}
                className="rounded-md border border-[#6b4a2a]/60 bg-[#5a1a1f]/10 px-2 py-0.5 text-[10.5px] font-semibold text-[#3a1a0a] transition-colors hover:bg-[#5a1a1f] hover:text-[#f3e3c0]"
              >
                {m.key === "normal" ? "Conjurar" : m.label}
                {m.extra ? ` +${m.extra}` : ""}
                {m.damage ? ` · ${m.damage}` : ""}
              </button>
            ))}
          </div>
        )}
        <div className="pt-1 text-center text-[10px] text-[#6b4a2a]">— {n} —</div>
      </div>
    </div>
  );
}

function Sigil({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <svg
      viewBox="0 0 100 100"
      className={className}
      style={style}
      fill="none"
      stroke="currentColor"
    >
      <circle cx="50" cy="50" r="44" strokeWidth="1.5" />
      <circle cx="50" cy="50" r="36" strokeWidth="0.8" strokeDasharray="3 3" />
      <path d="M50 10 L84 70 L16 70 Z" strokeWidth="1.4" />
      <path d="M50 90 L16 30 L84 30 Z" strokeWidth="1.4" />
      <circle cx="50" cy="50" r="9" strokeWidth="1.4" />
    </svg>
  );
}

export function GrimoireBook({
  title,
  rituals,
  owner,
  color,
  trim,
  onCast,
  onClose,
}: {
  onCast?: ((r: CompendiumRitual, mode: RitualModeKey) => void) | undefined;
  color?: string | undefined;
  trim?: string | undefined;
  title?: string | undefined;
  rituals: string[];
  owner?: string | undefined;
  onClose: () => void;
}) {
  const list = rituals.map(findRitual).filter((r): r is CompendiumRitual => !!r);
  // Folha 0 = capa (verso: folha de rosto). Depois, cada folha tem 2 páginas de ritual.
  const leaves = 1 + Math.ceil(list.length / 2);
  const [flipped, setFlipped] = useState(0);
  const [entered, setEntered] = useState(false);
  const drag = useRef<number | null>(null);
  const name = title?.trim() || "Grimório";
  const cover = coverColors(color, trim);
  const LEATHER = leather(cover.base);

  const next = () => setFlipped((f) => Math.min(leaves, f + 1));
  const prev = () => setFlipped((f) => Math.max(0, f - 1));

  useEffect(() => {
    const t = setTimeout(() => setEntered(true), 20);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") next();
      if (e.key === "ArrowLeft") prev();
    };
    window.addEventListener("keydown", key);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", key);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const open = flipped > 0;
  const atEnd = flipped >= leaves;

  const front = (i: number): ReactNode =>
    i === 0 ? (
      <div
        className="absolute inset-0 flex flex-col items-center justify-center gap-4 rounded-r-md border-l-4 border-black/40 p-6 text-center"
        style={{
          background: LEATHER,
          boxShadow: `inset 0 0 0 6px color-mix(in oklab, ${cover.base}, black 50%), inset 0 0 0 8px ${cover.trim}, inset 0 0 40px #000`,
        }}
      >
        <Sigil className="size-1/2 opacity-80" style={{ color: cover.trim }} />
        <div
          className="font-display text-[clamp(18px,3.4vw,30px)] font-bold tracking-wide drop-shadow-[0_2px_4px_#0009]"
          style={{ color: cover.trim }}
        >
          {name}
        </div>
        <div
          className="text-[10px] uppercase tracking-[0.3em] opacity-70"
          style={{ color: cover.trim }}
        >
          clique para abrir
        </div>
      </div>
    ) : (
      <Page side="right">
        {list[(i - 1) * 2] && (
          <RitualPage r={list[(i - 1) * 2]!} n={(i - 1) * 2 + 1} onCast={onCast} />
        )}
      </Page>
    );

  const back = (i: number): ReactNode =>
    i === 0 ? (
      <Page side="left">
        <div className="flex h-full flex-col items-center justify-center text-center">
          <Sigil className="size-20 text-[#6b4a2a]/60" />
          <div className="mt-3 font-display text-xl font-bold">{name}</div>
          {owner && <div className="mt-1 text-xs italic text-[#6b4a2a]">de {owner}</div>}
          <div className="mt-4 text-[11px] text-[#6b4a2a]">
            {list.length
              ? `${list.length} ritual${list.length > 1 ? "is" : ""} escrito${list.length > 1 ? "s" : ""}`
              : "Nenhum ritual escrito ainda. Edite o item para escolher os rituais."}
          </div>
        </div>
      </Page>
    ) : (
      <Page side="left">
        {list[(i - 1) * 2 + 1] ? (
          <RitualPage r={list[(i - 1) * 2 + 1]!} n={(i - 1) * 2 + 2} onCast={onCast} />
        ) : (
          <div className="flex h-full items-center justify-center font-display text-lg italic text-[#6b4a2a]/70">
            Fim
          </div>
        )}
      </Page>
    );

  return (
    <Portal>
      <div
        className={`fixed inset-0 z-[80] flex items-center justify-center bg-black/75 backdrop-blur-sm transition-opacity duration-300 ${entered ? "opacity-100" : "opacity-0"}`}
        onClick={onClose}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full bg-black/50 p-2 text-white/80 hover:text-white"
          aria-label="Fechar grimório"
        >
          <X className="size-5" />
        </button>
        <div
          className="relative select-none"
          style={{
            width: "min(84vw, 760px)",
            aspectRatio: "2 / 1.42",
            perspective: 2200,
            transform: `translateX(${open ? 0 : "-25%"}) scale(${entered ? 1 : 0.6}) rotateX(${entered ? 0 : 30}deg)`,
            transition: "transform .8s cubic-bezier(.2,.8,.2,1)",
          }}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => (drag.current = e.clientX)}
          onPointerUp={(e) => {
            const start = drag.current;
            drag.current = null;
            if (start === null) return;
            const dx = e.clientX - start;
            if (Math.abs(dx) > 40) return dx < 0 ? next() : prev();
            const box = e.currentTarget.getBoundingClientRect();
            if (e.clientX > box.left + box.width / 2) next();
            else prev();
          }}
        >
          {/* sombra do livro */}
          <div className="absolute -bottom-6 left-[8%] right-[8%] h-8 rounded-[50%] bg-black/60 blur-xl" />
          {/* contracapa (direita) quando aberto */}
          {open && (
            <div
              className="absolute bottom-0 right-0 top-0 w-1/2 rounded-r-md"
              style={{ background: LEATHER, transform: "translateX(6px) translateY(4px)" }}
            />
          )}
          {open && (
            <div
              className="absolute bottom-0 left-0 top-0 w-1/2 rounded-l-md"
              style={{ background: LEATHER, transform: "translateX(-6px) translateY(4px)" }}
            />
          )}
          {Array.from({ length: leaves }, (_, i) => {
            const isFlipped = i < flipped;
            return (
              <div
                key={i}
                className="absolute bottom-0 right-0 top-0 w-1/2 cursor-pointer"
                style={{
                  transformStyle: "preserve-3d",
                  transformOrigin: "left center",
                  transform: `rotateY(${isFlipped ? -180 : 0}deg)`,
                  transition: "transform .9s cubic-bezier(.45,.05,.25,1)",
                  zIndex: isFlipped ? i + 1 : leaves - i + 1,
                }}
              >
                <div className="absolute inset-0" style={{ backfaceVisibility: "hidden" }}>
                  {front(i)}
                </div>
                <div
                  className="absolute inset-0"
                  style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)" }}
                >
                  {back(i)}
                </div>
              </div>
            );
          })}
        </div>
        <div className="pointer-events-none absolute bottom-5 left-0 right-0 text-center text-xs text-white/60">
          Clique na página ou arraste para folhear · Esc fecha
        </div>
      </div>
    </Portal>
  );
}
