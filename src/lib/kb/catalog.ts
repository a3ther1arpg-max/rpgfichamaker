// Conteúdo da base de conhecimento usado na criação de fichas (livros ligados em cada ficha).
// Compartilhado cliente/servidor: tipos e a montagem de trilhas e origens dos suplementos.

export type KbBookInfo = { slug: string; title: string; kind: string; system: string };

export type KbCatalogEntry = {
  id: string;
  book: string; // slug
  bookTitle: string;
  category: string;
  subcategory: string | null;
  name: string;
  page: number | null;
  requirements: string | null;
  cost: string | null;
  execution: string | null;
  range: string | null;
  target: string | null;
  duration: string | null;
  resistance: string | null;
  element: string | null;
  circle: number | null;
  damage: string | null;
  critical: string | null;
  itemCategory: number | null;
  spaces: number | null;
  data: { [k: string]: string | number | boolean | null | string[] };
  /** texto do livro (para a descrição na ficha) */
  text: string;
};

/** O livro base já está no compêndio do site; os ligáveis são os outros. */
export const BASE_BOOK = "ordem-paranormal";

/** Nome curto do livro, para etiquetas ("AS 3", "SaH"). */
export function bookShort(title: string) {
  const as = /Arquivos Secretos (\d+)/i.exec(title);
  if (as) return `AS ${Number(as[1])}`;
  if (/sobrevivendo/i.test(title)) return "SaH";
  return title;
}

/** Trilhas dos livros ligados, no formato da automação da ficha. */
export function catalogTrails(entries: KbCatalogEntry[]) {
  const trails = entries.filter((e) => e.category === "trilha");
  return trails.map((t) => ({
    name: t.name,
    className: typeof t.data["class"] === "string" ? (t.data["class"] as string) : "",
    book: t.bookTitle,
    powers: entries
      .filter((e) => e.category === "habilidade" && e.data["trail"] === t.name)
      .map((e) => ({
        name: e.name,
        nex: typeof e.data["nex"] === "number" ? (e.data["nex"] as number) : 99,
        summary: e.text,
      }))
      .sort((a, b) => a.nex - b.nex),
  }));
}
export type CatalogTrail = ReturnType<typeof catalogTrails>[number];

/** Origens dos livros ligados: perícias e o poder (o texto do poder sai da própria origem). */
export function catalogOrigins(entries: KbCatalogEntry[]) {
  return entries
    .filter((e) => e.category === "origem")
    .map((o) => {
      const powerName = typeof o.data["power"] === "string" ? (o.data["power"] as string) : null;
      const flat = o.text.replace(/\s+/g, " ");
      const at = powerName ? flat.indexOf(`${powerName}.`) : -1;
      return {
        name: o.name,
        book: o.bookTitle,
        skills: Array.isArray(o.data["skills"]) ? (o.data["skills"] as string[]) : [],
        power: {
          name: powerName ?? `Poder de ${o.name}`,
          summary: at >= 0 ? flat.slice(at + powerName!.length + 1).trim() : flat,
        },
      };
    });
}
export type CatalogOrigin = ReturnType<typeof catalogOrigins>[number];
