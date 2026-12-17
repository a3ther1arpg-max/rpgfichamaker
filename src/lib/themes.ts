// Temas visuais das fichas (por elemento) e skins de dados.
// O tema troca a cor de destaque (--primary) e põe um fundo com desenhos do elemento.

import type { CSSProperties } from "react";
import type { Element } from "./ordem/types";

const svg = (body: string, size = 160) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 ${size} ${size}'>${body}</svg>`)}")`;

export type SheetTheme = {
  key: Element;
  label: string;
  hint: string;
  accent: string;
  glow: string;
  /** fundo da página da ficha */
  page: string;
  /** fundo do cartão na lista de fichas */
  card: string;
};

// Desenhos de cada elemento (traços finos, transparentes, repetidos)
const PATTERN: Record<Element, string> = {
  // cortes e respingos
  Sangue: svg(
    `<g fill='none' stroke='#c41e2e' stroke-linecap='round' opacity='0.28'><path d='M18 40 L58 26' stroke-width='2.4'/><path d='M24 48 L60 36' stroke-width='1.2'/><path d='M100 120 L140 98' stroke-width='2.6'/><path d='M106 128 L136 112' stroke-width='1'/><path d='M120 30 q6 14 -2 26' stroke-width='1.4'/></g><g fill='#8a0f1c' opacity='0.35'><circle cx='70' cy='92' r='3'/><circle cx='78' cy='98' r='1.6'/><circle cx='30' cy='120' r='2.2'/><ellipse cx='132' cy='60' rx='3' ry='5'/></g>`,
  ),
  // espirais
  Morte: svg(
    `<g fill='none' stroke='#9a9aa2' opacity='0.22' stroke-width='1.2'><path d='M80 80 m0 -4 a4 4 0 1 1 -4 4 a8 8 0 1 1 8 8 a12 12 0 1 1 -12 -12 a16 16 0 1 1 16 16 a20 20 0 1 1 -20 -20 a24 24 0 1 1 24 24'/><path d='M20 20 m0 -3 a3 3 0 1 1 -3 3 a6 6 0 1 1 6 6 a9 9 0 1 1 -9 -9'/><path d='M140 138 m0 -3 a3 3 0 1 1 -3 3 a6 6 0 1 1 6 6 a9 9 0 1 1 -9 -9'/></g>`,
  ),
  // raios e circuitos
  Energia: svg(
    `<g fill='none' stroke='#b46cff' opacity='0.3' stroke-linejoin='round'><path d='M30 10 L18 46 L34 46 L20 84' stroke-width='1.8'/><path d='M120 70 L108 100 L124 100 L110 136' stroke-width='1.4'/></g><g fill='none' stroke='#7c3aed' opacity='0.25' stroke-width='1'><path d='M60 150 V120 H96 V96'/><circle cx='96' cy='92' r='3'/><path d='M140 10 V34 H116'/><circle cx='112' cy='34' r='2.5'/><rect x='54' y='40' width='10' height='10'/></g>`,
  ),
  // símbolos e cálculos
  Conhecimento: svg(
    `<g fill='#d9b44a' opacity='0.22' font-family='serif'><text x='14' y='36' font-size='22'>∑</text><text x='96' y='52' font-size='18'>π</text><text x='50' y='118' font-size='22'>∫</text><text x='120' y='140' font-size='16'>√x</text><text x='128' y='96' font-size='12'>∞</text><text x='20' y='150' font-size='11'>a²+b²</text></g><g fill='none' stroke='#d9b44a' opacity='0.18'><circle cx='78' cy='80' r='22'/><path d='M56 80 H100 M78 58 V102 M62 64 L94 96 M94 64 L62 96'/></g>`,
  ),
  // névoa
  Medo: svg(
    `<g fill='none' stroke='#8fd3e0' opacity='0.18' stroke-width='1.2'><path d='M0 40 C30 30 50 50 80 40 S130 30 160 42'/><path d='M0 100 C40 90 60 112 100 100 S140 92 160 104'/><path d='M0 140 C24 134 44 146 70 140'/></g>`,
  ),
};

export const SHEET_THEMES: Record<Element, SheetTheme> = {
  Sangue: {
    key: "Sangue",
    label: "Sangue",
    hint: "Carne, cortes e vermelho vivo",
    accent: "oklch(0.58 0.22 25)",
    glow: "oklch(0.58 0.22 25 / 40%)",
    page: `${PATTERN.Sangue}, radial-gradient(ellipse at 15% 0%, oklch(0.32 0.13 22 / 0.55), transparent 55%), radial-gradient(ellipse at 90% 100%, oklch(0.26 0.1 15 / 0.5), transparent 50%), linear-gradient(180deg, oklch(0.13 0.03 20), oklch(0.09 0.02 20))`,
    card: `${PATTERN.Sangue}, linear-gradient(135deg, oklch(0.3 0.13 22 / 0.7), oklch(0.13 0.03 20) 70%)`,
  },
  Morte: {
    key: "Morte",
    label: "Morte",
    hint: "Espirais, lodo e decomposição",
    accent: "oklch(0.78 0.01 270)",
    glow: "oklch(0.75 0 0 / 30%)",
    page: `${PATTERN.Morte}, radial-gradient(ellipse at 50% -10%, oklch(0.24 0.01 270 / 0.7), transparent 60%), linear-gradient(180deg, oklch(0.08 0 0), oklch(0.05 0 0))`,
    card: `${PATTERN.Morte}, linear-gradient(135deg, oklch(0.22 0.01 270 / 0.8), oklch(0.08 0 0) 70%)`,
  },
  Energia: {
    key: "Energia",
    label: "Energia",
    hint: "Caos, eletricidade e tecnologia",
    accent: "oklch(0.66 0.22 305)",
    glow: "oklch(0.66 0.22 305 / 40%)",
    page: `${PATTERN.Energia}, radial-gradient(ellipse at 85% 0%, oklch(0.34 0.16 305 / 0.5), transparent 55%), radial-gradient(ellipse at 0% 100%, oklch(0.28 0.14 280 / 0.4), transparent 50%), linear-gradient(180deg, oklch(0.12 0.03 300), oklch(0.08 0.02 300))`,
    card: `${PATTERN.Energia}, linear-gradient(135deg, oklch(0.32 0.15 305 / 0.7), oklch(0.12 0.03 300) 70%)`,
  },
  Conhecimento: {
    key: "Conhecimento",
    label: "Conhecimento",
    hint: "Saber, sigilos e cálculos",
    accent: "oklch(0.8 0.14 85)",
    glow: "oklch(0.8 0.14 85 / 35%)",
    page: `${PATTERN.Conhecimento}, radial-gradient(ellipse at 20% 0%, oklch(0.36 0.09 85 / 0.45), transparent 55%), linear-gradient(180deg, oklch(0.13 0.02 85), oklch(0.09 0.01 85))`,
    card: `${PATTERN.Conhecimento}, linear-gradient(135deg, oklch(0.36 0.09 85 / 0.6), oklch(0.13 0.02 85) 70%)`,
  },
  Medo: {
    key: "Medo",
    label: "Medo",
    hint: "Névoa fria, ciano e cinza",
    accent: "oklch(0.78 0.08 210)",
    glow: "oklch(0.78 0.08 210 / 35%)",
    page: `${PATTERN.Medo}, radial-gradient(ellipse at 50% 0%, oklch(0.32 0.04 220 / 0.55), transparent 60%), linear-gradient(180deg, oklch(0.13 0.015 230), oklch(0.09 0.01 230))`,
    card: `${PATTERN.Medo}, linear-gradient(135deg, oklch(0.32 0.05 215 / 0.65), oklch(0.13 0.015 230) 70%)`,
  },
};

export function sheetTheme(key?: string | null): SheetTheme | null {
  return key && key in SHEET_THEMES ? SHEET_THEMES[key as Element] : null;
}

/** Estilo do container: troca a cor de destaque do site dentro da ficha e põe o fundo do elemento. */
export function themeStyle(t: SheetTheme | null): CSSProperties | undefined {
  if (!t) return undefined;
  return {
    ["--primary" as string]: t.accent,
    ["--crimson-glow" as string]: t.glow,
    ["--ring" as string]: t.accent,
    backgroundImage: t.page,
    backgroundAttachment: "fixed",
  };
}

// ---------------- Skins de dados ----------------

export type DiceSkin = {
  key: string;
  label: string;
  group: "Cores" | "Elementos";
  fill: string;
  stroke: string;
  text: string;
  element?: Element;
};

export const DICE_SKINS: DiceSkin[] = [
  {
    key: "ametista",
    label: "Ametista",
    group: "Cores",
    fill: "#7b2fd1",
    stroke: "#b07cff",
    text: "#fff",
  },
  {
    key: "esmeralda",
    label: "Esmeralda",
    group: "Cores",
    fill: "#7ee6a0",
    stroke: "#c4f7d4",
    text: "#0b2a17",
  },
  {
    key: "lapis",
    label: "Lápis-lazúli",
    group: "Cores",
    fill: "#1554d1",
    stroke: "#6c9cff",
    text: "#fff",
  },
  {
    key: "obsidiana",
    label: "Obsidiana",
    group: "Cores",
    fill: "#111114",
    stroke: "#3b3b44",
    text: "#e6e6ea",
  },
  {
    key: "quartzo",
    label: "Quartzo",
    group: "Cores",
    fill: "#f4f4f6",
    stroke: "#ffffff",
    text: "#1a1a1f",
  },
  { key: "rubi", label: "Rubi", group: "Cores", fill: "#e5164f", stroke: "#ff7a9c", text: "#fff" },
  {
    key: "conhecimento",
    label: "Conhecimento",
    group: "Elementos",
    fill: "#d9a514",
    stroke: "#ffe08a",
    text: "#2a1d00",
    element: "Conhecimento",
  },
  {
    key: "energia",
    label: "Energia",
    group: "Elementos",
    fill: "#8b3bdc",
    stroke: "#d2a8ff",
    text: "#fff",
    element: "Energia",
  },
  {
    key: "morte",
    label: "Morte",
    group: "Elementos",
    fill: "#0c0c0e",
    stroke: "#e8e8ea",
    text: "#e8e8ea",
    element: "Morte",
  },
  {
    key: "sangue",
    label: "Sangue",
    group: "Elementos",
    fill: "#8d0f1c",
    stroke: "#e2414f",
    text: "#fff",
    element: "Sangue",
  },
  {
    key: "medo",
    label: "Medo",
    group: "Elementos",
    fill: "#16224a",
    stroke: "#9fd8ea",
    text: "#d9f3fa",
    element: "Medo",
  },
];

export function diceSkin(key?: string | null): DiceSkin | null {
  return DICE_SKINS.find((d) => d.key === key) ?? null;
}
