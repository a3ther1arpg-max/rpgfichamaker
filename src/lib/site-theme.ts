// Aparência do site escolhida por cada conta: cor de destaque, degradês, fundo e barra lateral.
// Fica nos metadados do usuário (Supabase Auth) e numa cópia local para carregar sem piscar.

import { supabase } from "@/integrations/supabase/client";

export type SiteTheme = {
  /** tema pronto escolhido (ou "custom") */
  preset?: string | undefined;
  /** cor de destaque (botões, detalhes, brilho) */
  accent?: string | undefined;
  /** segunda cor: com ela, o fundo e a barra ganham degradê */
  accent2?: string | undefined;
  /** imagem de fundo da página */
  bgImage?: string | undefined;
  /** escurecer a imagem de fundo (0 a 90) */
  bgDim?: number | undefined;
  /** fundo da barra lateral: cor fixa ou imagem */
  sidebarColor?: string | undefined;
  sidebarImage?: string | undefined;
};

export type ThemePreset = { key: string; label: string; accent: string; accent2?: string };

export const THEME_PRESETS: ThemePreset[] = [
  { key: "carmesim", label: "Carmesim (padrão)", accent: "#c8303f" },
  { key: "sangue", label: "Sangue", accent: "#e0243a", accent2: "#5a0710" },
  { key: "morte", label: "Morte", accent: "#b9b9c2", accent2: "#2b2b33" },
  { key: "energia", label: "Energia", accent: "#a855f7", accent2: "#3b0764" },
  { key: "conhecimento", label: "Conhecimento", accent: "#e3b341", accent2: "#4a3407" },
  { key: "medo", label: "Medo", accent: "#7dd3e0", accent2: "#0b2a33" },
  { key: "oceano", label: "Oceano", accent: "#38bdf8", accent2: "#1e3a8a" },
  { key: "floresta", label: "Floresta", accent: "#4ade80", accent2: "#14532d" },
  { key: "por-do-sol", label: "Pôr do sol", accent: "#fb923c", accent2: "#9d174d" },
  { key: "aurora", label: "Aurora", accent: "#2dd4bf", accent2: "#7c3aed" },
  { key: "neon", label: "Neon", accent: "#f0abfc", accent2: "#0ea5e9" },
  { key: "ouro", label: "Ouro velho", accent: "#d4a14a", accent2: "#3b2a12" },
];

const LOCAL = "fm:site-theme";

export function readLocalTheme(): SiteTheme {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(LOCAL) ?? "{}") as SiteTheme;
  } catch {
    return {};
  }
}

/** Cores efetivas do tema (preset + escolhas próprias). */
export function themeColors(t: SiteTheme) {
  const p = THEME_PRESETS.find((x) => x.key === t.preset);
  const accent = t.accent || p?.accent;
  const accent2 = t.preset === "custom" ? t.accent2 : (t.accent2 ?? p?.accent2);
  return { accent, accent2 };
}

/** Aplica as cores no documento (variáveis CSS usadas pelo site inteiro). */
export function applySiteTheme(t: SiteTheme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement.style;
  const { accent } = themeColors(t);
  if (accent) {
    root.setProperty("--primary", accent);
    root.setProperty("--ring", `color-mix(in oklab, ${accent} 70%, transparent)`);
    root.setProperty("--crimson-glow", `color-mix(in oklab, ${accent} 35%, transparent)`);
  } else {
    root.removeProperty("--primary");
    root.removeProperty("--ring");
    root.removeProperty("--crimson-glow");
  }
}

/** Fundo da página (imagem e/ou degradê). */
export function pageBackground(t: SiteTheme): string | undefined {
  const { accent, accent2 } = themeColors(t);
  const dim = Math.max(0, Math.min(90, t.bgDim ?? 55)) / 100;
  const layers: string[] = [];
  if (t.bgImage) {
    layers.push(
      `linear-gradient(rgba(0,0,0,${dim}), rgba(0,0,0,${dim}))`,
      `url("${t.bgImage}") center / cover no-repeat fixed`,
    );
  } else if (accent2 && accent) {
    layers.push(
      `radial-gradient(ellipse at 85% -10%, color-mix(in oklab, ${accent} 22%, transparent), transparent 55%)`,
      `radial-gradient(ellipse at 0% 110%, color-mix(in oklab, ${accent2} 45%, transparent), transparent 60%)`,
      "var(--background)",
    );
  }
  return layers.length ? layers.join(", ") : undefined;
}

/** Fundo da barra lateral. */
export function sidebarBackground(t: SiteTheme): string | undefined {
  const { accent, accent2 } = themeColors(t);
  if (t.sidebarImage)
    return `linear-gradient(rgba(0,0,0,.6), rgba(0,0,0,.75)), url("${t.sidebarImage}") center / cover no-repeat`;
  if (t.sidebarColor) return t.sidebarColor;
  if (accent2 && accent)
    return `linear-gradient(180deg, color-mix(in oklab, ${accent2} 55%, #0a0a0a), #0b0b0b 70%)`;
  return undefined;
}

export async function saveSiteTheme(t: SiteTheme) {
  localStorage.setItem(LOCAL, JSON.stringify(t));
  window.dispatchEvent(new Event("fm:site-theme"));
  await supabase.auth.updateUser({ data: { site_theme: t } });
}

/** Tema da conta (metadados) ou o salvo neste navegador. */
export function themeFromUser(meta: Record<string, unknown> | undefined): SiteTheme | null {
  const t = meta?.["site_theme"];
  return t && typeof t === "object" ? (t as SiteTheme) : null;
}
