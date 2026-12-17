// Ameaças: catálogo de ameaças do C.R.I.S. (lido sob demanda, com crédito e link) e conversão em ficha.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Sheet } from "./sheets";

export type CatalogThreat = {
  name: string;
  slug: string;
  vd: number | null;
  type: string;
  size: string;
  element: string | null;
  secondary: string[];
  image: string | null;
  author: string | null;
  /** coleção do C.R.I.S. ("Ordem Paranormal" = oficial) */
  collection: string;
  official: boolean;
  /** "Realidade" para ameaças oficiais sem elemento (pessoas, animais) */
  realm: string | null;
};

const cap = (t: unknown) =>
  typeof t === "string" && t ? t.charAt(0).toUpperCase() + t.slice(1) : "";
const slugOf = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const SKILL_NAMES: Record<string, string> = {
  perception: "Percepção",
  initiative: "Iniciativa",
  fortitude: "Fortitude",
  reflex: "Reflexos",
  will: "Vontade",
  fight: "Luta",
  aim: "Pontaria",
  stealth: "Furtividade",
  athletics: "Atletismo",
  acrobatics: "Acrobacia",
  intimidation: "Intimidação",
  occultism: "Ocultismo",
  investigation: "Investigação",
};
const ATTR: Record<string, string> = { dex: "AGI", str: "FOR", int: "INT", pre: "PRE", con: "VIG" };

function toSheet(o: Record<string, unknown>): Sheet {
  const attrs = (o["attributes"] ?? {}) as Record<string, number>;
  const attributes: Record<string, number> = { AGI: 0, FOR: 0, INT: 0, PRE: 0, VIG: 0 };
  for (const [k, v] of Object.entries(attrs)) if (ATTR[k]) attributes[ATTR[k]!] = Number(v) || 0;
  const skills = Object.entries(
    (o["skills"] ?? {}) as Record<string, { rollNumber?: number; rollBonus?: number }>,
  ).map(([k, v]) => ({
    name: SKILL_NAMES[k] ?? cap(k),
    grade:
      (v.rollBonus ?? 0) >= 15
        ? "Expert"
        : (v.rollBonus ?? 0) >= 10
          ? "Veterano"
          : (v.rollBonus ?? 0) >= 5
            ? "Treinado"
            : "Destreinado",
    bonus: v.rollBonus ?? 0,
    other: 0,
    ...(v.rollNumber ? { dice: v.rollNumber } : {}),
  }));
  const actions = (Array.isArray(o["actions"]) ? o["actions"] : []) as {
    name?: string;
    type?: string;
    description?: string;
    attacks?: {
      name?: string;
      range?: string;
      criticalMult?: number;
      criticalRange?: number;
      rollNumber?: number;
      rollBonus?: number;
      numberOfAttacks?: number;
      damage?: { value?: string; damageType?: string }[];
    }[];
  }[];
  const attacks = actions.flatMap((a) =>
    (a.attacks ?? []).map((at) => ({
      name: `${cap(String(at.name ?? a.name ?? "Ataque").toLowerCase())}${(at.numberOfAttacks ?? 1) > 1 ? ` (x${at.numberOfAttacks})` : ""}`,
      test: `${at.rollNumber ?? 1}d20+${at.rollBonus ?? 0}`,
      damage: (at.damage ?? [])
        .map((d) => d.value)
        .filter(Boolean)
        .join("+"),
      critical: `${at.criticalRange ?? 20}/x${at.criticalMult ?? 2}`,
      range: at.range ?? "",
    })),
  );
  const strip = (t: unknown) =>
    String(t ?? "")
      .replace(/<[^>]+>/g, "")
      .trim();
  const abilities = [
    ...(
      (Array.isArray(o["powers"]) ? o["powers"] : []) as { name?: string; description?: string }[]
    ).map((p) => ({ name: String(p.name ?? "Habilidade"), description: strip(p.description) })),
    ...actions
      .filter((a) => !a.attacks?.length)
      .map((a) => ({
        name: `${a.name ?? "Ação"}${a.type ? ` (${a.type})` : ""}`,
        description: strip(a.description),
      })),
  ];
  const res = o["resistencias"] as Record<string, number> | undefined;
  const list = (v: unknown) => (Array.isArray(v) ? v.map(String).join(", ") : "");
  const resistances = [
    res && Object.keys(res).length
      ? `Resistências: ${Object.entries(res)
          .map(([k, v]) => `${k} ${v}`)
          .join(", ")}`
      : "",
    (list(o["imunidades"]) || o["imunidadesAditional"]) &&
      `Imunidades: ${[list(o["imunidades"]), typeof o["imunidadesAditional"] === "string" ? o["imunidadesAditional"] : ""].filter(Boolean).join(", ")}`,
    list(o["vulnerabilidades"]) && `Vulnerabilidades: ${list(o["vulnerabilidades"])}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const pd = o["presencaPerturbadora"] as
    { dt?: number; dano?: string; dice?: string; nex?: number } | undefined;
  const img =
    typeof o["sheetPictureURL"] === "string"
      ? o["sheetPictureURL"]
      : typeof o["fullPictureURL"] === "string"
        ? o["fullPictureURL"]
        : undefined;
  const pv = Number(o["pvMax"]) || 0;
  const source = o["source"] as { label?: string } | undefined;
  return {
    system: "ordem",
    kind: "creature",
    name: String(o["name"]),
    level: 5,
    attributes,
    pv: { current: pv, max: pv },
    defense: Number(o["defense"]) || 10,
    displacement: o["movement"] ? `${o["movement"]}m` : undefined,
    skills,
    abilities,
    rituals: [],
    attacks,
    inventory: [],
    vd: typeof o["vd"] === "number" ? o["vd"] : undefined,
    creatureType: cap(o["creatureType"]) || undefined,
    size: cap(o["creatureSize"]) || undefined,
    element: cap(o["element"]) || undefined,
    secondaryElements: Array.isArray(o["secondaryElements"])
      ? (o["secondaryElements"] as string[]).map(cap)
      : undefined,
    resistances: resistances || undefined,
    notes: strip(o["description"]) || undefined,
    presence: pd?.dt
      ? `DT ${pd.dt}${(pd.dice ?? pd.dano) ? ` - ${pd.dice ?? pd.dano} mental` : ""}${pd.nex ? ` (imune a partir de NEX ${pd.nex}%)` : ""}`
      : undefined,
    senses:
      typeof o["perceptionType"] === "string" && o["perceptionType"]
        ? String(o["perceptionType"])
        : undefined,
    sourceNote: `C.R.I.S. — ${String(o["collection"] ?? "Ordem Paranormal")}${o["official"] === false ? " (homebrew)" : " (oficial)"}${source?.label ? ` · autor: ${source.label}` : ""}`,
    imageFull:
      typeof o["fullPictureURL"] === "string" && o["fullPictureURL"]
        ? String(o["fullPictureURL"]).startsWith("http")
          ? String(o["fullPictureURL"])
          : `https://crisordemparanormal.com${o["fullPictureURL"]}`
        : undefined,
    image: img
      ? img.startsWith("http")
        ? img
        : `https://crisordemparanormal.com${img}`
      : undefined,
    sourceUrl: `https://crisordemparanormal.com/ameaca/${slugOf(String(o["name"]))}`,
  };
}

export const listCrisThreats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async (): Promise<{ threats: CatalogThreat[] }> => {
    const { crisCreatures, crisImage } = await import("./cris-threats.server");
    const list = await crisCreatures();
    return {
      threats: list.map((o) => ({
        name: o.name,
        slug: slugOf(o.name),
        vd: typeof o["vd"] === "number" ? o["vd"] : null,
        type: cap(o["creatureType"]),
        size: cap(o["creatureSize"]),
        element: o["element"] ? cap(o["element"]) : null,
        secondary: Array.isArray(o["secondaryElements"])
          ? (o["secondaryElements"] as string[]).map(cap)
          : [],
        image: crisImage(o["sheetPictureURL"] ?? o["fullPictureURL"]) ?? null,
        author: (o["source"] as { label?: string } | undefined)?.label ?? null,
        collection: o.collection,
        official: o.official,
        realm: typeof o["realm"] === "string" ? o["realm"] : null,
      })),
    };
  });

/** Ficha de uma ameaça do C.R.I.S. (por link ou nome), pronta para salvar como ameaça do usuário. */
export const crisThreatSheet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ref: z.string().min(1).max(300) }).parse(d))
  .handler(async ({ data }): Promise<{ sheet: Sheet }> => {
    const { crisCreatures, crisThreatSlug } = await import("./cris-threats.server");
    const want = slugOf(decodeURIComponent(crisThreatSlug(data.ref) ?? data.ref));
    const found = (await crisCreatures()).find((o) => slugOf(o.name) === want);
    if (!found) throw new Error("Ameaça não encontrada no C.R.I.S. Confira o link.");
    return { sheet: toSheet(found) };
  });
