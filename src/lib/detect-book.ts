// Detecta o sistema e o tipo de um PDF pelo nome do arquivo e pelo texto das primeiras páginas.
// Roda no navegador (pdf.js), sem IA: rápido e de graça. O usuário pode corrigir depois.

const fold = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const SYSTEM_KEYS: { system: string; words: (string | RegExp)[] }[] = [
  {
    system: "Ordem Paranormal",
    words: [
      "ordem paranormal",
      "ordo realitas",
      "outro lado",
      /\bnex\b/,
      "membrana",
      "sobrevivendo ao horror",
      "cellbit",
      "ritual",
      "paranormal",
      "agente",
    ],
  },
  {
    system: "Tormenta20",
    words: [
      "tormenta",
      "arton",
      /\bt20\b/,
      "deuses maiores",
      "panteao",
      "valkaria",
      "lefeu",
      "jambo",
      "ameacas de arton",
      "herois de arton",
    ],
  },
  {
    system: "D&D 5e",
    words: [
      "dungeons",
      "dragons",
      /\bd&d\b/,
      "dungeon master",
      "forgotten realms",
      "player's handbook",
      "livro do jogador",
      "wizards of the coast",
    ],
  },
  { system: "Pathfinder", words: ["pathfinder", "golarion", "paizo"] },
  {
    system: "Call of Cthulhu",
    words: ["cthulhu", "chaosium", "lovecraft", "mythos", "investigator"],
  },
];

const CATEGORY_KEYS: { category: string; words: (string | RegExp)[] }[] = [
  {
    category: "bestiary",
    words: [
      "bestiario",
      "ameacas",
      "monstros",
      "criaturas",
      "monster manual",
      "manual dos monstros",
      "bestiary",
    ],
  },
  { category: "sheet", words: ["ficha de personagem", "ficha do agente", "character sheet"] },
  {
    category: "homebrew",
    words: ["homebrew", "fan made", "feito por fa", "nao oficial", "conteudo de fa"],
  },
  {
    category: "lore",
    words: ["cenario", "lore", "historia de", "guia do mundo", "atlas", "cronicas"],
  },
  {
    category: "supplement",
    words: [
      "suplemento",
      "expansao",
      "herois de",
      "guia de",
      "sobrevivendo ao horror",
      "compendio",
      "arsenal",
    ],
  },
  {
    category: "rulebook",
    words: [
      "livro basico",
      "livro de regras",
      "regras basicas",
      "core rulebook",
      "player's handbook",
      "livro do jogador",
      "capitulo 1",
      "criacao de personagem",
    ],
  },
];

function score(text: string, words: (string | RegExp)[]) {
  let n = 0;
  for (const w of words) {
    if (typeof w === "string") {
      let i = text.indexOf(w);
      let c = 0;
      while (i !== -1 && c < 20) {
        c++;
        i = text.indexOf(w, i + w.length);
      }
      n += c;
    } else n += Math.min(20, (text.match(new RegExp(w.source, "g")) ?? []).length);
  }
  return n;
}

export type BookGuess = { system: string | null; category: string | null; pages: number | null };

/** Lê até 8 páginas (as primeiras) e chuta sistema e tipo. Nunca lança erro. */
export async function detectBook(file: File): Promise<BookGuess> {
  const name = fold(file.name.replace(/[_\-.]+/g, " "));
  let text = "";
  let pages: number | null = null;
  try {
    const pdfjs = await import("pdfjs-dist");
    const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    // Só o começo do arquivo já basta na maioria dos PDFs; se falhar, lê o arquivo inteiro.
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    pages = pdf.numPages;
    const n = Math.min(8, pdf.numPages);
    const parts = await Promise.all(
      Array.from({ length: n }, async (_, i) => {
        const page = await pdf.getPage(i + 1);
        const c = await page.getTextContent();
        page.cleanup();
        return c.items.map((it) => ("str" in it ? it.str : "")).join(" ");
      }),
    );
    text = fold(parts.join(" "));
    void pdf.loadingTask.destroy();
  } catch {
    /* PDF sem texto ou protegido: usa só o nome */
  }
  // O nome do arquivo vale mais que o texto
  const all = `${name} ${name} ${name} ${text}`;
  const sys = SYSTEM_KEYS.map((s) => ({ s: s.system, n: score(all, s.words) })).sort(
    (a, b) => b.n - a.n,
  )[0]!;
  const cat = CATEGORY_KEYS.map((c) => ({ c: c.category, n: score(all, c.words) })).sort(
    (a, b) => b.n - a.n,
  )[0]!;
  return {
    system: sys.n >= 2 ? sys.s : null,
    category: cat.n >= 1 ? cat.c : pages && pages > 150 ? "rulebook" : null,
    pages,
  };
}
