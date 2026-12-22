// Processamento local da base de conhecimento — passo 2: reconhece os registros nas páginas.
// Uso: node scripts/kb-extract.mjs [pasta-do-livro ...]   (depois de scripts/kb-pages.mjs)
// Gera kb-data/json/<livro>.json (formato fichamaker-kb/1) com o texto exato de cada registro,
// a página impressa e os campos que o livro traz de forma regular (custo, execução, categoria...).
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Pasta gerada por kb-pages → livro na base. */
export const BOOKS = {
  "ordem-paranormal-rpg-v1-3-lyfxjj": {
    slug: "ordem-paranormal",
    title: "Ordem Paranormal RPG",
    edition: "v1.3",
    kind: "base",
    // índice remissivo (páginas do PDF) e capítulos por página impressa
    index: [324, 327],
    chapters: [
      [7, 12, "regra_geral", "Introdução"],
      [13, 38, "habilidade", "Criação de Personagens"],
      [39, 50, "pericia", "Perícias"],
      [51, 67, "item", "Equipamento"],
      [68, 95, "regra_combate", "Regras"],
      [96, 109, "regra_geral", "O Outro Lado"],
      [110, 116, "poder", "Poderes Paranormais"],
      [117, 143, "ritual", "Rituais"],
      [144, 152, "maldicao", "Itens Amaldiçoados"],
      [153, 177, "regra_geral", "Mestre"],
      [178, 288, "criatura", "Ameaças"],
      [289, 293, "regra_geral", "Perigos"],
      [294, 309, "npc", "A Ordem e seus Inimigos"],
      [310, 312, "condicao", "Condições"],
    ],
  },
  "sobrevivendo-ao-horror-v1-3-1": {
    slug: "sobrevivendo-ao-horror",
    title: "Sobrevivendo ao Horror",
    edition: "v1.3.1",
    kind: "suplemento",
    // colunas estreitas: a ordem do arquivo (pdftotext -raw) lê melhor
    mode: "raw",
  },
  "arquivos-secretos-01": {
    slug: "arquivos-secretos-01",
    title: "Arquivos Secretos 1",
    kind: "aventura",
  },
  "arquivos-secretos-02": {
    slug: "arquivos-secretos-02",
    title: "Arquivos Secretos 2",
    kind: "aventura",
  },
  "arquivos-secretos-3-v1-1": {
    slug: "arquivos-secretos-03",
    title: "Arquivos Secretos 3",
    edition: "v1.1",
    kind: "aventura",
  },
  "arquivos-secretos-04-v1-0": {
    slug: "arquivos-secretos-04",
    title: "Arquivos Secretos 4",
    edition: "v1.0",
    kind: "aventura",
  },
  "arquivos-secretos-05-v1-0": {
    slug: "arquivos-secretos-05",
    title: "Arquivos Secretos 5",
    edition: "v1.0",
    kind: "aventura",
  },
  "arquivos-secretos-06-v1-0": {
    slug: "arquivos-secretos-06",
    title: "Arquivos Secretos 6",
    edition: "v1.0",
    kind: "aventura",
  },
  "arquivos-secretos-07-v1-0-2": {
    slug: "arquivos-secretos-07",
    title: "Arquivos Secretos 7",
    edition: "v1.0",
    kind: "aventura",
  },
  "arquivos-secretos-09-v1-0": {
    slug: "arquivos-secretos-09",
    title: "Arquivos Secretos 9",
    edition: "v1.0",
    kind: "aventura",
  },
  "arquivos-secretos-11-v1-0": {
    slug: "arquivos-secretos-11",
    title: "Arquivos Secretos 11",
    edition: "v1.0",
    kind: "aventura",
  },
};

const ELEMENTS = ["CONHECIMENTO", "ENERGIA", "MORTE", "SANGUE", "MEDO"];
const ELEMENT_NAME = {
  CONHECIMENTO: "Conhecimento",
  ENERGIA: "Energia",
  MORTE: "Morte",
  SANGUE: "Sangue",
  MEDO: "Medo",
};
const ROMAN = { 0: 0, I: 1, II: 2, III: 3, IV: 4 };
const SMALL = new Set([
  "de",
  "do",
  "da",
  "dos",
  "das",
  "e",
  "o",
  "a",
  "os",
  "as",
  "em",
  "no",
  "na",
  "com",
  "por",
  "para",
  "sem",
]);

/** O símbolo de dado dos livros sai como "O" no texto: "–O" = –1d20, "+OO" = +2d20, "3O+10" = 3d20+10. */
export function fixDice(t) {
  return (
    t
      .replace(/([+\-–])\s?(\d+)O\b/g, (_, s, n) => `${s}${n}d20`)
      .replace(/([+\-–])(O{1,5})\b/g, (_, s, os) => `${s}${os.length}d20`)
      .replace(/\b(\d+)O([+\-–]\d+)/g, "$1d20$2")
      .replace(/\b(\d+)O\b/g, "$1d20")
      // "Fortitude O+5" / "OO+10": o símbolo sozinho vale 1d20 (dois símbolos, 2d20)
      .replace(
        /(^|[\s(|,])(O{1,5})([+\-–]\d+)/g,
        (_, pre, os, rest) => `${pre}${os.length}d20${rest}`,
      )
      .replace(/\b(\d+)dO\b/g, "$1d20")
  );
}

/** "MARTÍRIO DE SANGUE" → "Martírio de Sangue" (nomes em caixa alta). */
export function titleCase(name) {
  if (/[a-zà-ú]/.test(name) || /^([A-Z]\.)+$/.test(name.trim())) return name.trim();
  return name
    .toLowerCase()
    .split(/\s+/)
    .map((w, i) => (i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

const isHeading = (l) =>
  l.length >= 4 &&
  l.length <= 60 &&
  !/[a-zà-ú]/.test(l) &&
  /[A-ZÀ-Ú]{3}/.test(l) &&
  !/^(CATEGORIA|ITEM|ARMA|PROTEÇÃO)/.test(l);
const isNameLine = (l) =>
  l.length >= 2 &&
  l.length <= 60 &&
  (!/[.:;,]$/.test(l) || /^([A-Z]\.)+$/.test(l)) &&
  /^[A-ZÀ-Ú0-9"“]/.test(l) &&
  l.split(/\s+/).length <= 8;

const RITUAL_HEAD = new RegExp(
  `^((?:${ELEMENTS.join("|")})(?: \\d)?(?:\\s+(?:${ELEMENTS.join("|")}) \\d)*)\\b(.*)$`,
);
const ITEM_HEAD =
  /^(ITEM OPERACIONAL|ITEM PARANORMAL|ITEM AMALDIÇOADO|ARMA|PROTEÇÃO|ACESSÓRIO|MUNIÇÃO|EXPLOSIVO|VEÍCULO)(?:\s+(CONHECIMENTO|ENERGIA|MORTE|SANGUE|MEDO))?(?:\s+CATEGORIA\s+([0IV]+))?\s*\|?\s*(?:([\d,]+)\s+ESPAÇOS?)?\s*$/;

const ITEM_CATEGORY = {
  "ITEM OPERACIONAL": ["item", "Item operacional"],
  "ITEM PARANORMAL": ["item_paranormal", "Item paranormal"],
  "ITEM AMALDIÇOADO": ["maldicao", "Item amaldiçoado"],
  ARMA: ["arma", "Arma"],
  PROTEÇÃO: ["protecao", "Proteção"],
  ACESSÓRIO: ["acessorio", "Acessório"],
  MUNIÇÃO: ["municao", "Munição"],
  EXPLOSIVO: ["item", "Explosivo"],
  VEÍCULO: ["item", "Veículo"],
};

/** Campos de ritual: "Execução: padrão Alcance: toque ..." ou "Execução padrão; Alcance pessoal; ...". */
function ritualFields(text) {
  const keys = ["Execução", "Alcance", "Alvos?", "Área", "Efeito", "Duração", "Resistência"];
  const out = {};
  const re = new RegExp(
    `(${keys.join("|")}):?\\s+(.*?)(?=\\s*(?:;|\\b(?:${keys.join("|")}):?\\s|$))`,
    "g",
  );
  const head = text.slice(0, 500).replace(/\s+/g, " ");
  for (const m of head.matchAll(re)) {
    const k = m[1].startsWith("Alvo")
      ? "target"
      : {
          Execução: "execution",
          Alcance: "range",
          Área: "target",
          Efeito: "target",
          Duração: "duration",
          Resistência: "resistance",
        }[m[1]];
    if (k && !out[k]) out[k] = m[2].replace(/\s+/g, " ").trim().replace(/[;.]$/, "");
  }
  // a resistência termina onde a descrição começa ("Vontade anula Você invade...")
  if (out.resistance)
    out.resistance = out.resistance.replace(/\s+[A-ZÀ-Ú][a-zà-ú]+\s.*$/, "").trim();
  if (out.duration) out.duration = out.duration.replace(/\s+[A-ZÀ-Ú][a-zà-ú]+\s.*$/, "").trim();
  return out;
}

const requirementsOf = (t) =>
  /Pré-requisitos?:\s*([^.]+(?:\.\d+[^.]*)?)\./.exec(t)?.[1]?.trim() ?? null;
const costOf = (t) => /\b(\d+)\s*PE\b/.exec(t)?.[0] ?? null;

const SHORT_OK = new Set(
  "a e o é à ao as os de do da em no na um se ou só já há me te lhe nos eu tu ele vai pé fé pe pv dt rd nv vd ii iv vi ex".split(
    " ",
  ),
);
/** Quanto o texto está picotado: fração de "palavras" curtas que não são palavras de verdade. */
export function garble(text) {
  // dados ("1d6"), números e siglas em maiúsculas (AGI, PV) não contam
  const words = text
    .split(/\s+/)
    .filter((w) => /[a-zà-ú]/i.test(w) && !/\d/.test(w) && !/^[A-ZÀ-Ú]{2,}$/.test(w));
  if (words.length < 30) return 0;
  const bad = words.filter((w) => {
    const x = w.toLowerCase().replace(/[^a-zà-ú]/g, "");
    return x.length > 0 && x.length <= 2 && !SHORT_OK.has(x);
  }).length;
  return bad / words.length;
}

function loadBook(dir, mode) {
  const idx = JSON.parse(readFileSync(join(dir, "index.json"), "utf8"));
  const lines = [];
  // página impressa = página do PDF − deslocamento. O deslocamento de cada página é o mais comum
  // entre as vizinhas (um número de tabela solto não engana a conta).
  const offsets = idx.pages
    .filter((p) => p.printed != null && p.pdf_page - p.printed >= 0)
    .map((p) => [p.pdf_page, p.pdf_page - p.printed]);
  const pageOf = (pdf) => {
    const near = offsets.filter(([pg]) => Math.abs(pg - pdf) <= 6).map(([, o]) => o);
    if (!near.length) return pdf;
    const count = new Map();
    for (const o of near) count.set(o, (count.get(o) ?? 0) + 1);
    const best = [...count.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
    return pdf - best;
  };
  for (const p of idx.pages) {
    const nn = String(p.pdf_page).padStart(4, "0");
    const file = join(dir, `${mode === "raw" ? "r" : "p"}${nn}.txt`);
    if (!existsSync(file)) continue;
    let raw = readFileSync(file, "utf8");
    // página com letras soltas (texto sobreposto no PDF): usa o outro modo, se ele estiver limpo
    const other = join(dir, `${mode === "raw" ? "p" : "r"}${nn}.txt`);
    if (garble(raw) > 0.05 && existsSync(other)) {
      const alt = readFileSync(other, "utf8");
      if (garble(alt) < garble(raw) / 2) raw = alt;
    }
    const ls = raw
      .replace(/\u00ad/g, "")
      .replace(/[\ue000-\uf8ff]/g, " ") // ícones do livro (caracteres de uso privado)
      .split("\n")
      .map((l) => l.replace(/\s+/g, " ").trim());
    for (let l of ls) {
      if (!l || /^\d{1,3}$/.test(l)) continue; // número da página
      // marca d'água do comprador (nome e e-mail) e aviso da editora: nunca entram na base
      if (/[\w.+-]+@[\w-]+\.[\w.]+|@gma|jamboeditora|permitido reproduzir/i.test(l)) continue;
      // marcador de lista do livro (sai como "I "): "I Prato Rápido. ..." → "Prato Rápido. ..."
      if (/^I [A-ZÀ-Ú][a-zà-ú]/.test(l)) l = l.slice(2);
      lines.push({ text: l, pdf: p.pdf_page, page: pageOf(p.pdf_page) });
    }
  }
  // palavra quebrada com hífen no fim da linha: junta com a próxima ("Multifa-" + "cetado.")
  for (let i = lines.length - 2; i >= 0; i--) {
    const a = lines[i].text;
    const b = lines[i + 1].text;
    if (/[a-zà-ú]-$/.test(a) && /^[a-zà-ú]/.test(b) && lines[i].pdf === lines[i + 1].pdf) {
      const [first, ...rest] = b.split(" ");
      lines[i].text = a.slice(0, -1) + first;
      if (rest.length) lines[i + 1].text = rest.join(" ");
      else lines.splice(i + 1, 1);
    }
  }
  // "NEX 40% - Nome do Poder" com o ponto só na linha seguinte: junta as duas
  for (let i = 0; i < lines.length - 1; i++) {
    if (/^NEX \d+%\s*[-–]\s*[^.]{2,60}$/.test(lines[i].text)) {
      lines[i].text = `${lines[i].text} ${lines[i + 1].text}`;
      lines.splice(i + 1, 1);
    }
  }
  return lines;
}

/** Junta linhas de um registro, desfazendo hifenização de quebra de linha. */
function joinText(ls) {
  let out = "";
  for (const l of ls) {
    if (out.endsWith("-") && /^[a-zà-ú]/.test(l)) out = out.slice(0, -1) + l;
    else out += (out ? (/[.!?]$/.test(out) ? "\n" : " ") : "") + l;
  }
  return fixDice(out.trim());
}

/** A linha i é o título de uma trilha: "NEX 10% -" vem logo depois da descrição, sem outro título no meio. */
function trailAhead(lines, i) {
  for (let j = i + 1; j < lines.length && j < i + 45; j++) {
    const x = lines[j].text;
    if (/^NEX 10%\s*[-–]/.test(x)) return true;
    if (isHeading(x) || /^NEX \d+%/.test(x)) return false;
  }
  return false;
}

export function extract(lines) {
  const entries = [];
  let cur = null;
  let context = ""; // último título em caixa alta (capítulo/seção)
  let trail = null; // trilha atual (NEX 10% ...)
  let className = null;

  const close = () => {
    if (!cur) return;
    const text = joinText(cur.lines);
    if (text.length >= 20) {
      const e = { ...cur.entry, source_text: text };
      if (!e.requirements) {
        const r = requirementsOf(text);
        if (r) e.requirements = r;
      }
      if (e.category === "ritual") Object.assign(e, { ...ritualFields(text), ...e });
      // arma descrita em texto: "causa 2d8 pontos de dano de corte ... crítico 19/x2"
      if (e.category === "arma") {
        const flat = text.replace(/\s+/g, " ");
        const dm = /causa (\d+d\d+(?:\s*\+\s*\d+)?) pontos? de dano(?: de ([a-zà-ú]+))?/.exec(flat);
        if (dm && !e.damage) e.damage = `${dm[1].replace(/\s+/g, "")}${dm[2] ? ` ${dm[2]}` : ""}`;
        const cr = /crítico (\d{2}\/x\d|x\d|\d{2})/.exec(flat);
        if (cr && !e.critical) e.critical = cr[1];
      }
      if (e.category === "origem" && !e.data.power) {
        const pw = /Perícias treinadas\.[^.]*\.\s*([A-ZÀ-Ú0-9][^.]{1,50})\./i.exec(
          text.replace(/\n/g, " "),
        );
        if (pw) e.data = { ...e.data, power: pw[1].trim() };
      }
      if ((e.category === "poder" || e.category === "habilidade") && !e.cost) {
        const c = /gastar (?:uma? [^,.]+ e )?(\d+ PE)/.exec(text)?.[1];
        if (c) e.cost = c;
      }
      entries.push(e);
    }
    cur = null;
  };
  const open = (entry, first, at) => {
    close();
    cur = {
      entry: {
        ...entry,
        page: at.page,
        section: context ? titleCase(context) : null,
        data: { ...(entry.data ?? {}), pdf_page: at.pdf },
      },
      lines: first ? [first] : [],
    };
  };

  for (let i = 0; i < lines.length; i++) {
    const L = lines[i];
    const t = L.text;
    const next = lines[i + 1]?.text ?? "";

    const cls = /\b(COMBATENTE|ESPECIALISTA|OCULTISTA)\b/.exec(isHeading(t) ? t : "");
    if (cls) className = titleCase(cls[1]);
    // item com cabeçalho "ITEM OPERACIONAL CATEGORIA II | 1 ESPAÇO" (pode quebrar em duas linhas)
    const headLine = ITEM_HEAD.test(t)
      ? t
      : ITEM_HEAD.test(`${t} ${next}`) && /^CATEGORIA/.test(next)
        ? `${t} ${next}`
        : null;
    if (headLine && i > 0 && isNameLine(lines[i - 1].text)) {
      const m = ITEM_HEAD.exec(headLine);
      const [category, sub] = ITEM_CATEGORY[m[1]];
      // o nome (linha anterior) já entrou no registro anterior: tira de lá
      if (cur && cur.lines.at(-1) === lines[i - 1].text) cur.lines.pop();
      open(
        {
          category,
          subcategory: sub,
          name: titleCase(lines[i - 1].text),
          ...(m[2] ? { element: ELEMENT_NAME[m[2]] } : {}),
          ...(m[3] ? { item_category: ROMAN[m[3]] } : {}),
          ...(m[4] ? { spaces: Number(m[4].replace(",", ".")) } : {}),
        },
        null,
        lines[i - 1],
      );
      if (headLine !== t) i++;
      continue;
    }
    // ritual: nome, depois "ENERGIA 4" / "CONHECIMENTO 1 ENERGIA 1 ..." e os campos
    const rh = RITUAL_HEAD.exec(next);
    if (
      isNameLine(t) &&
      rh &&
      /^\s*(Execução|$)/.test(rh[2] || "") &&
      /Execução/.test(`${next} ${lines[i + 2]?.text ?? ""}`)
    ) {
      const els = [...rh[1].matchAll(new RegExp(`(${ELEMENTS.join("|")})(?: (\\d))?`, "g"))];
      const circle = Number(els.find((x) => x[2])?.[2] ?? 0) || null;
      open(
        {
          category: "ritual",
          name: titleCase(t),
          element: els.map((x) => ELEMENT_NAME[x[1]]).join(" / "),
          ...(circle ? { circle } : {}),
          data: { elements: els.map((x) => ELEMENT_NAME[x[1]]) },
        },
        rh[2]?.trim() || null,
        L,
      );
      i++;
      continue;
    }
    // poder de trilha: "NEX 10% - Mira de Elite. Você recebe..."
    const nx = /^NEX (\d+)%\s*[-–]\s*([^.]{2,60})\.\s*(.*)$/.exec(t);
    if (nx) {
      open(
        {
          category: "habilidade",
          subcategory: trail ? `Trilha: ${trail}` : "Habilidade de trilha",
          name: nx[2].trim(),
          requirements: `NEX ${nx[1]}%`,
          data: {
            nex: Number(nx[1]),
            ...(trail ? { trail } : {}),
            ...(className ? { class: className } : {}),
          },
        },
        nx[3],
        L,
      );
      continue;
    }
    // trilha: título seguido de descrição e, logo depois, "NEX 10% -"
    const titleLike =
      (isHeading(t) &&
        !/^(TRILHAS?|PODERES|HABILIDADES|COMBATENTE|ESPECIALISTA|OCULTISTA)\b/.test(t)) ||
      (isNameLine(t) && t.length <= 30 && next.length > 60);
    if (titleLike && trailAhead(lines, i)) {
      close();
      trail = titleCase(t);
      open(
        { category: "trilha", name: trail, data: { ...(className ? { class: className } : {}) } },
        null,
        L,
      );
      continue;
    }
    // poder em lista: "b Armamento Pesado. Você recebe..."
    const bp = /^b ([A-ZÀ-Ú][^.]{1,60})\.\s+(.*)$/.exec(t);
    if (bp) {
      const ctx = context.toLowerCase();
      const paranormal = /paranormal|conhecimento|energia|morte|sangue|medo/.test(ctx);
      open(
        {
          category: "poder",
          subcategory: context ? titleCase(context) : null,
          name: bp[1].trim(),
          data: {
            ...(paranormal ? { paranormal: true } : {}),
            ...(className && /poderes d[eo]/.test(ctx) ? { class: className } : {}),
          },
        },
        bp[2],
        L,
      );
      continue;
    }
    // poder sem marcador: "Nome" e, logo abaixo, um parágrafo que termina com "Pré-requisito: ..."
    if (
      isNameLine(t) &&
      !isHeading(t) &&
      t.length <= 40 &&
      next.length > 60 &&
      !/Pré-requisito/.test(t) &&
      lines
        .slice(i + 1, i + 4)
        .map((x) => x.text)
        .join(" ")
        .split(/\n/)[0]
        .match(/Pré-requisitos?:/) &&
      !isNameLine(next)
    ) {
      open(
        {
          category: "poder",
          subcategory: context ? titleCase(context) : null,
          name: t,
          data: {},
        },
        null,
        L,
      );
      continue;
    }
    // origem: título, descrição e "Perícias Treinadas. X e Y."
    if (/Perícias treinadas\./i.test(t) && !/^Perícias treinadas [A-ZÀ-Ú]/i.test(t)) {
      // o título da origem é a linha-nome logo antes da descrição (ou da própria linha)
      const inline = !/^Perícias treinadas\./i.test(t);
      let k = inline ? i - 1 : i - 2;
      // título em caixa alta logo acima (livros com colunas estreitas); senão, a linha-nome
      let h = i - 1;
      while (h > 0 && i - h < 16 && !isHeading(lines[h].text)) h--;
      if (h > 0 && i - h < 16 && isHeading(lines[h].text) && !/ORIGENS?/.test(lines[h].text)) k = h;
      else while (k > 0 && i - k < 6 && !isNameLine(lines[k].text)) k--;
      const name = lines[k]?.text;
      if (name && (isNameLine(name) || isHeading(name))) {
        if (cur) {
          const at = cur.lines.lastIndexOf(name);
          if (at >= 0) cur.lines = cur.lines.slice(0, at);
        }
        const desc = lines.slice(k + 1, i).map((x) => x.text);
        const all = [...desc, t].join(" ");
        const sk = /Perícias treinadas\.\s*([^.]+)\.\s*(?:([^.]{2,50})\.)?/i.exec(all);
        const skills = sk?.[1]
          ?.split(/,\s*|\s+e\s+/)
          .map((x) => x.trim())
          .filter(Boolean);
        open(
          {
            category: "origem",
            name: titleCase(name),
            data: { ...(skills ? { skills } : {}), ...(sk?.[2] ? { power: sk[2].trim() } : {}) },
          },
          null,
          lines[k],
        );
        cur.lines.push(...desc, t);
        continue;
      }
    }
    if (isHeading(t)) {
      close();
      context = t;
      continue;
    }
    if (cur) cur.lines.push(t);
  }
  close();
  return entries;
}

// ---------- passada guiada pelo índice remissivo ----------
const TAG_CATEGORY = {
  condição: "condicao",
  origem: "origem",
  trilha: "trilha",
  perícia: "pericia",
  ação: "regra_combate",
  maldição: "maldicao",
  aliado: "npc",
  atributo: "atributo",
  patente: "progressao",
  "faixa etária": "regra_geral",
  elemento: "regra_geral",
  "habilidade de arma": "regra_geral",
  classe: "classe",
};

/** Lê o índice: "Aprender Ritual....114", "agarrado (condição)....310", "Artista Marcial... 25, 29". */
export function parseIndex(text) {
  const flat = text.replace(/\n+/g, " ").replace(/\s+/g, " ");
  const out = [];
  const re =
    /([A-Za-zÀ-ú"“][^.\d]{1,70}?)\s*(?:\(([^)]+)\))?\s*\.{2,}\s*(\d{1,3}(?:\s*,\s*\d{1,3})*)/g;
  for (const m of flat.matchAll(re)) {
    let name = m[1].trim();
    // letra da seção grudada: "SSaber Ampliado", "Ddama de Sangue"
    if (
      name.length > 2 &&
      name[0].toLowerCase() === name[1].toLowerCase() &&
      /^[A-ZÀ-Ú]/.test(name)
    )
      name = name.slice(1);
    name = name.replace(/^de arma\)\s*/, "");
    if (name.length < 2) continue;
    out.push({
      name,
      tag: m[2]?.trim() ?? null,
      pages: m[3].split(",").map((x) => Number(x.trim())),
    });
  }
  return out;
}

const fold = (s) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Acha no livro o trecho de cada nome do índice que ainda não virou registro. */
export function indexPass(lines, book, have) {
  const items = parseIndex(
    lines
      .filter((l) => l.pdf >= book.index[0] && l.pdf <= book.index[1])
      .map((l) => l.text)
      .join("\n"),
  );
  const chapterOf = (page) => book.chapters.find(([a, b]) => page >= a && page <= b);
  const byPage = new Map();
  lines.forEach((l, i) => {
    if (!byPage.has(l.page)) byPage.set(l.page, []);
    byPage.get(l.page).push(i);
  });
  const known = new Set(items.map((x) => fold(x.name)));
  const startsWithKnown = (txt) => {
    const f = fold(txt.split(/\.\s/)[0] ?? txt);
    return known.has(f);
  };
  const out = [];
  for (const it of items) {
    const key = fold(it.name);
    if (have.has(key)) continue;
    const page = it.pages[0];
    const ch = chapterOf(page);
    if (!ch) continue;
    const proper = /^[A-ZÀ-Ú]/.test(it.name);
    // nomes comuns (minúsculos) só quando têm tipo ou estão em capítulos de coisas nomeadas
    if (!proper && !it.tag && !["item", "maldicao", "criatura", "npc", "condicao"].includes(ch[2]))
      continue;
    const category = (it.tag && TAG_CATEGORY[it.tag]) || ch[2];
    if (it.tag && !TAG_CATEGORY[it.tag]) continue;
    // o título: linha igual ao nome, ou parágrafo "Nome. texto" (na página do índice ou ±1)
    // prefere a ocorrência com texto corrido logo depois (e não a linha de uma tabela)
    const prose = (s) => !!s && s.length > 40 && /[a-zà-ú]{3}/.test(s);
    let start = -1;
    let fallback = -1;
    for (const p of [page, page + 1, page - 1, page + 2]) {
      for (const i of byPage.get(p) ?? []) {
        const tx = lines[i].text;
        const f = fold(tx);
        const own =
          f === key ||
          (f.startsWith(`${key} `) && f.slice(key.length).trim().split(" ").length <= 2); // "ACROBACIA (AGI) CARGA"
        const para = fold(tx.split(/\.\s/)[0] ?? "") === key && /\.\s/.test(tx);
        if (!own && !para) continue;
        if (
          (para && prose(tx)) ||
          (own && (prose(lines[i + 1]?.text) || prose(lines[i + 2]?.text)))
        ) {
          start = i;
          break;
        }
        if (fallback < 0) fallback = i;
      }
      if (start >= 0) break;
    }
    if (start < 0) start = fallback;
    if (start < 0) continue;
    const first = lines[start].text;
    const inline = fold(first) !== key;
    const body = inline ? [first.slice(first.indexOf(".") + 1).trim()] : [];
    for (let j = start + 1; j < lines.length && j < start + 80; j++) {
      const tx = lines[j].text;
      if (isHeading(tx) && category !== "criatura") break;
      if (startsWithKnown(tx) && fold(tx) !== key) break;
      body.push(tx);
      if (body.join(" ").length > 4500) break;
    }
    const text = joinText(body);
    if (text.length < 25) continue;
    have.add(key);
    out.push({
      category,
      subcategory: it.tag ?? ch[3],
      name: proper ? it.name : it.name.charAt(0).toUpperCase() + it.name.slice(1),
      page: lines[start].page,
      section: ch[3],
      requirements: requirementsOf(text),
      data: { pdf_page: lines[start].pdf, via: "indice" },
      source_text: text,
    });
  }
  return out;
}

// ---------- parágrafos "Nome. texto" (equipamento, maldições, regras) ----------
const NOT_NAME = new Set(
  "você se em o a os as um uma para por quando este esta estes estas isso isto caso ao aos no na nos nas além exemplo assim porém mas e ou com sem cada todo toda todos todas seu sua seus suas ele ela eles elas nesse nessa neste nesta depois antes então já também apenas mesmo durante sempre normalmente geralmente".split(
    " ",
  ),
);
const PARA = /^([A-ZÀ-Ú][\wÀ-ú'’()-]*(?: [\wÀ-ú'’()-]+){0,4})\. (.{25,})$/;

function contextCategory(base, ctx) {
  const c = fold(ctx);
  if (base === "item") {
    if (/municao/.test(c)) return "municao";
    if (/modificac/.test(c)) return "modificacao";
    if (/paranorma/.test(c)) return "item_paranormal";
    if (/protec|armadura|escudo/.test(c)) return "protecao";
    if (/\barmas?\b|corpo a corpo|disparo|fogo/.test(c)) return "arma";
    return "item";
  }
  if (base === "maldicao")
    return /itens amaldicoados|amaldicoad/.test(c) && !/maldicoes/.test(c)
      ? "item_paranormal"
      : "maldicao";
  return base;
}

export function paragraphPass(lines, book, have) {
  const out = [];
  let ctx = "";
  let cur = null;
  const close = () => {
    if (!cur) return;
    const text = joinText(cur.body);
    if (text.length >= 25) {
      have.add(fold(cur.name));
      out.push({
        category: cur.category,
        subcategory: titleCase(cur.ctx || cur.chapter),
        name: cur.name,
        page: cur.page,
        section: cur.chapter,
        requirements: requirementsOf(text),
        data: { pdf_page: cur.pdf, via: "paragrafo" },
        source_text: text,
      });
    }
    cur = null;
  };
  for (const l of lines) {
    const ch = book.chapters.find(([a, b]) => l.page >= a && l.page <= b);
    const base = ch?.[2];
    if (!ch || !["item", "maldicao", "regra_combate", "regra_geral", "condicao"].includes(base)) {
      close();
      continue;
    }
    if (isHeading(l.text)) {
      close();
      ctx = l.text;
      continue;
    }
    const m = PARA.exec(l.text);
    const first = m?.[1].split(" ")[0].toLowerCase();
    // nome de verdade: sem números, sem palavras inteiras em caixa alta (títulos/tabelas)
    const goodName =
      m && !NOT_NAME.has(first) && !/\d/.test(m[1]) && !/\b[A-ZÀ-Ú]{3,}\b/.test(m[1]);
    if (goodName && !have.has(fold(m[1]))) {
      close();
      cur = {
        name: m[1],
        category: contextCategory(base, ctx),
        ctx,
        chapter: ch[3],
        page: l.page,
        pdf: l.pdf,
        body: [m[2]],
      };
      continue;
    }
    if (m && have.has(fold(m[1]))) {
      close(); // já existe (veio por outro caminho): não emenda no anterior
      continue;
    }
    if (cur) {
      cur.body.push(l.text);
      if (cur.body.join(" ").length > 3500) close();
    }
  }
  close();
  return out;
}

// ---------- tabelas de equipamento (versão com colunas, lNNNN.txt) ----------
const COLS = {
  categoria: "item_category",
  dano: "damage",
  critico: "critical",
  alcance: "range",
  tipo: "damage_type",
  espacos: "spaces",
  espaco: "spaces",
  defesa: "defense",
  efeito: "effect",
  elemento: "element",
};
const isGroup = (n) =>
  / – | - /.test(n) ||
  /^(armas|protecoes|modificacoes|municoes|acessorios|itens|explosivos|equipamentos)\b/.test(
    fold(n),
  );
const CELL_CAT = /^(0|I|II|III|IV|—)$/;

/**
 * Lê uma tabela "Nome | Categoria | ...". No PDF os nomes ficam desalinhados das linhas de valores,
 * mas na mesma ordem: junta o n-ésimo nome com a n-ésima linha. Só aceita se as contagens baterem.
 */
export function parseTable(layoutText) {
  const rows = layoutText.split("\n");
  const hi = rows.findIndex(
    (r) =>
      /Categoria/.test(r) &&
      r.trim().split(/\s+/).length >= 3 &&
      r
        .trim()
        .split(/\s+/)
        .every((w) => /^[A-ZÀ-Ú]/.test(w)),
  );
  if (hi < 0) return null;
  const title =
    rows
      .slice(0, hi)
      .reverse()
      .find((r) => /TABELA/.test(r))
      ?.trim() ?? "";
  const header = rows[hi].trim().split(/\s+/); // colunas são palavras únicas
  const keys = header.slice(1).map((h) => COLS[fold(h)] ?? null);
  if (!keys.includes("item_category")) return null;
  const n = header.length - 1;
  const catAt = keys.indexOf("item_category"); // a coluna Categoria nem sempre é a primeira
  const names = [];
  const data = [];
  for (const r of rows.slice(hi + 1)) {
    if (!r.trim() || /^\s*\d{1,3}\s*$/.test(r)) continue;
    if (/TABELA/.test(r)) break; // começou outra tabela
    const cells = r.trim().split(/\s{2,}/);
    const flat = cells.join(" ").replace(/\s+/g, " ");
    // linha com valores no fim: os últimos n campos (o 1º deles é a categoria)
    if (cells.length >= n && CELL_CAT.test(cells[cells.length - n + catAt])) {
      data.push(cells.slice(cells.length - n));
      const head = cells
        .slice(0, cells.length - n)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      // nome quebrado: "Componentes" / "ritualísticos de (elemento)  0  1" → junta com o pendente
      if (head && /^[a-zà-ú(]/.test(head) && names.length === data.length)
        names[names.length - 1] += ` ${head}`;
      else if (head && !isGroup(head)) names.push(head);
    } else if (isHeading(cells[0]) || /:/.test(flat)) {
      break; // título em caixa alta ou texto ao lado: a tabela acabou
    } else if (isGroup(flat) || / – /.test(flat)) {
      // título de grupo ("Corpo a Corpo – Duas Mãos"): ignora
    } else if (
      cells.length <= 2 &&
      /^[a-zà-ú(]/.test(cells[0]) &&
      names.length &&
      cells[0].length <= 40
    ) {
      // continuação do nome da linha anterior ("Emissor de  II 1" / "pulsos paranormais")
      names[names.length - 1] += ` ${cells[0]}`;
    } else if (cells.length <= 2 && /^[A-ZÀ-Ú]/.test(cells[0]) && cells[0].length <= 40) {
      names.push(cells[0]);
    } else break; // texto corrido: fim da tabela
  }
  if (!names.length || names.length !== data.length)
    return { title, ok: false, names: names.length, rows: data.length };
  return {
    title,
    ok: true,
    items: names.map((name, i) => {
      const o = { name };
      keys.forEach((k, j) => {
        const v = data[i][j];
        if (!k || v === "—" || v == null) return;
        o[k] = k === "item_category" ? ROMAN[v] : k === "spaces" ? Number(v.replace(",", ".")) : v;
      });
      return o;
    }),
  };
}

export function tablePass(dir, entries, lines) {
  const report = [];
  const byName = new Map(entries.map((e) => [fold(e.name), e]));
  const pageOfPdf = new Map(lines.map((l) => [l.pdf, l.page]));
  for (const f of readdirSync(dir).filter((x) => /^l\d{4}\.txt$/.test(x))) {
    const txt = readFileSync(join(dir, f), "utf8");
    if (!/TABELA/.test(txt) || !/Categoria/.test(txt)) continue;
    // uma página pode ter mais de uma tabela: lê cada bloco "TABELA ..." separado
    const blocks = txt.split(/(?=^.*TABELA ?\d)/m).filter((x) => /TABELA/.test(x));
    for (const raw of blocks) {
      // tabela ao lado de uma coluna de texto: lê só a partir da coluna onde ela começa
      const first = raw.split("\n").find((l) => /TABELA/.test(l)) ?? "";
      const col = first.search(/TABELA/);
      const block =
        col > 20
          ? raw
              .split("\n")
              .map((l) => l.slice(Math.max(0, col - 2)))
              .join("\n")
          : raw;
      if (/PATENTE|ORIGENS|PERÍCIAS|DIFICULDADE|URGÊNCIA|ESPECTRO|NOMES/.test(first)) continue;
      const tb = parseTable(block);
      if (!tb) continue;
      const pdf = Number(f.slice(1, 5));
      if (!tb.ok) {
        report.push(`${f} ${tb.title}: ${tb.names} nomes x ${tb.rows} linhas — conferir à mão`);
        continue;
      }
      const t = fold(tb.title);
      const cat = /municao/.test(t)
        ? "municao"
        : /protec/.test(t)
          ? "protecao"
          : /modificac/.test(t)
            ? "modificacao"
            : /amaldicoad/.test(t)
              ? "maldicao"
              : /paranorma/.test(t)
                ? "item_paranormal"
                : /arma/.test(t)
                  ? "arma"
                  : "item";
      for (const it of tb.items) {
        let { name, damage_type, defense, ...stats } = it;
        const isAmmo = /^(balas|flechas|cartuchos|foguete|virotes|dardos|combustivel)/.test(
          fold(name),
        );
        // "Leve" / "Pesada" na tabela de proteções = "Proteção Leve" / "Proteção Pesada"
        if (cat === "protecao" && /^(leve|pesada)$/.test(fold(name))) name = `Proteção ${name}`;
        const extra = {
          ...(damage_type ? { damage_type } : {}),
          ...(defense ? { defense } : {}),
          table: titleCase(tb.title),
        };
        const e = byName.get(fold(name));
        const kind = isAmmo ? "municao" : cat;
        if (e) {
          for (const [k, v] of Object.entries(stats)) if (e[k] == null) e[k] = v;
          if (isAmmo) e.category = "municao";
          if (["item", "regra_geral"].includes(e.category) && cat !== "item") e.category = cat;
          e.data = { ...e.data, ...extra };
        } else {
          const row = Object.entries({ ...stats, ...extra })
            .map(([k, v]) => `${k}: ${v}`)
            .join("; ");
          const ne = {
            category: kind,
            subcategory: titleCase(tb.title.replace(/^TABELA ?[\d.]+: ?/, "")),
            name,
            page: pageOfPdf.get(pdf) ?? pdf,
            section: titleCase(tb.title),
            ...stats,
            data: { pdf_page: pdf, via: "tabela", ...extra },
            source_text: `${name} — ${row}`,
          };
          entries.push(ne);
          byName.set(fold(name), ne);
        }
      }
      report.push(`${f} ${tb.title}: ${tb.items.length} linhas`);
    }
  }
  return report;
}

// ---------- fichas de criatura ("VD 60", Defesa, PV, ações...) ----------
const ELEM_WORDS = /^(CONHECIMENTO|ENERGIA|MORTE|SANGUE|MEDO|REALIDADE|PARANORMAL)$/;
/** linha da ficha que não é o nome: elementos, tipo e tamanho, presença perturbadora */
const STAT_LINE =
  /(CRIATURA|PESSOA|ANIMAL)\s+(MINÚSCULO|PEQUENO|MÉDIO|GRANDE|ENORME|COLOSSAL)|^PRESENÇA|^(CONHECIMENTO|ENERGIA|MORTE|SANGUE|MEDO|REALIDADE)(\s|$)|^(PADRÃO|MOVIMENTO|LIVRE|REAÇÃO|COMPLETA|AÇÕES|TESTE|DANO|SENTIDOS|DEFESA|PERÍCIAS|RESISTÊNCIAS|IMUNIDADES|VULNERABILIDADES|DESLOCAMENTO|ATRIBUTOS|ENIGMA|PONTOS|FORTITUDE|REFLEXOS|VONTADE|INICIATIVA|PERCEPÇÃO)\b|^(AGI|FOR|INT|PRE|VIG) -?\d/i;

/** Campos da ficha de uma criatura, lidos do texto exato. */
export function creatureStats(text) {
  const flat = text.replace(/\s+/g, " ");
  const num = (re) => {
    const m = re.exec(flat);
    return m ? Number(m[1]) : null;
  };
  const str = (re) => re.exec(flat)?.[1]?.trim() ?? null;
  const at = (k) => {
    const m = new RegExp(`\\b${k} (-?\\d+)\\b`).exec(flat);
    return m ? Number(m[1]) : null;
  };
  const attrVals = {
    AGI: at("AGI"),
    FOR: at("FOR"),
    INT: at("INT"),
    PRE: at("PRE"),
    VIG: at("VIG"),
  };
  const attrs = Object.values(attrVals).every((v) => v !== null) ? attrVals : null;
  const attacks = [
    ...flat.matchAll(
      /(?:AGREDIR|ATAQUE)?\s*([A-ZÀ-Ú][A-ZÀ-Ú ]{2,40}?)\s+(Corpo a corpo|[A-ZÀ-Ú][a-zà-ú]+ \(\d+m\)|À distância[^T]*?)(?: x(\d))?\s+TESTE ([^|]+?)\s*\|\s*DANO ([^A-Z]*?(?:[a-zà-ú]+)?)(?=\s+[A-ZÀ-Ú]{3,}|$)/g,
    ),
  ].map((m) => ({
    name: titleCase(m[1].trim()),
    reach: m[2].trim(),
    ...(m[3] ? { times: Number(m[3]) } : {}),
    test: m[4].trim(),
    damage: m[5].trim(),
  }));
  const size = /\b(MINÚSCULO|PEQUENO|MÉDIO|GRANDE|ENORME|COLOSSAL)\b/.exec(flat)?.[1];
  const kind = /\b(CRIATURA|PESSOA|ANIMAL|SER)\b/.exec(flat)?.[1];
  return {
    vd: num(/\bVD (\d+)/),
    defense: num(/DEFESA (\d+)/i),
    pv: num(/(?:PONTOS DE VIDA|\bPV) (\d+)/),
    pv_hurt: num(/(\d+) machucad|Machucado (\d+)/i) ?? num(/Machucado (\d+)/i),
    size: size ? titleCase(size) : null,
    type: kind ? titleCase(kind) : null,
    presence: str(/PRESENÇA PERTURBADORA (.+?)(?= SENTIDOS| DEFESA|$)/),
    senses: str(/SENTIDOS (.+?)(?= INICIATIVA| DEFESA|$)/),
    initiative: str(/INICIATIVA (\S+)/),
    fortitude: str(/FORTITUDE (\S+)/i),
    reflexes: str(/REFLEXOS (\S+)/i),
    will: str(/VONTADE (\S+)/i),
    resistances: str(/RESISTÊNCIAS (.+?)(?= VULNERABILIDADES| IMUNIDADES| ATRIBUTOS|$)/),
    vulnerabilities: str(/VULNERABILIDADES (.+?)(?= IMUNIDADES| RESISTÊNCIAS| ATRIBUTOS|$)/),
    immunities: str(/IMUNIDADES (.+?)(?= VULNERABILIDADES| RESISTÊNCIAS| ATRIBUTOS|$)/),
    attributes: attrs,
    displacement: str(/DESLOCAMENTO (.+?)(?= [A-ZÀ-Ú]{4,}|$)/),
    attacks,
  };
}

/** Corrige um nome embaralhado pelo índice do livro: o nome do índice mais parecido na mesma página. */
export function indexNameFixer(lines, book) {
  if (!book.index) return null;
  const items = parseIndex(
    lines
      .filter((l) => l.pdf >= book.index[0] && l.pdf <= book.index[1])
      .map((l) => l.text)
      .join("\n"),
  );
  const grams = (s) => {
    const f = ` ${fold(s)} `;
    const g = new Set();
    for (let i = 0; i < f.length - 2; i++) g.add(f.slice(i, i + 3));
    return g;
  };
  const sim = (a, b) => {
    const A = grams(a);
    const B = grams(b);
    let n = 0;
    for (const x of A) if (B.has(x)) n++;
    return n / Math.max(A.size, B.size);
  };
  return (name, page) => {
    if (items.some((it) => fold(it.name) === fold(name))) return name;
    let best = null;
    for (const it of items)
      if (it.pages.some((p) => Math.abs(p - page) <= 1)) {
        const s = sim(it.name, name);
        if (!best || s > best.s) best = { s, name: it.name };
      }
    return best && best.s >= 0.3 ? best.name.charAt(0).toUpperCase() + best.name.slice(1) : name;
  };
}

export function creaturePass(lines, entries, kind = "criatura", fixName = null) {
  const starts = [];
  for (let i = 0; i < lines.length; i++) {
    if (!/(^|\s)VD \d+(\s|$)/.test(lines[i].text) || lines[i].text.length > 60) continue;
    // a linha do VD pode ser a do tipo ("PESSOA MÉDIO VD 80"): o nome vem antes dela
    // nome: título em caixa alta logo acima (pulando a linha do elemento)
    const prevVd = starts.length ? starts[starts.length - 1].vd : -1;
    const look = (win) => {
      let k = i - 1;
      while (
        k > prevVd + 1 &&
        i - k <= win &&
        (STAT_LINE.test(lines[k].text) || !isHeading(lines[k].text))
      )
        k--;
      return k > prevVd &&
        i - k <= win &&
        isHeading(lines[k].text) &&
        !STAT_LINE.test(lines[k].text)
        ? k
        : -1;
    };
    let k = look(6);
    if (k < 0) k = look(14);
    if (k >= 0) {
      // título em duas linhas ("COMANDANTE" / "MERCENÁRIO"): junta
      let top = k;
      while (
        top > 0 &&
        k - top < 2 &&
        isHeading(lines[top - 1].text) &&
        !STAT_LINE.test(lines[top - 1].text) &&
        lines[top - 1].text.length <= 25
      )
        top--;
      starts.push({ at: top, nameEnd: k, vd: i });
    }
  }
  const byName = new Map(entries.map((e, j) => [fold(e.name), j]));
  let added = 0;
  starts.forEach((s, n) => {
    const end = n + 1 < starts.length ? starts[n + 1].at : Math.min(lines.length, s.at + 120);
    const body = lines.slice(s.nameEnd + 1, Math.min(end, s.at + 160)).map((l) => l.text);
    const text = joinText(body).slice(0, 8000);
    let name = titleCase(
      lines
        .slice(s.at, s.nameEnd + 1)
        .map((l) => l.text)
        .join(" "),
    );
    // frase de destaque antes do nome ("Você não deve... Osangue de Iabo") e palavras de tipo/elemento
    name = name.split(/\.\s+/).pop().trim();
    name = name
      .replace(
        /\b(Energia|Conhecimento|Sangue|Morte|Medo)\b(?=\s+(Energia|Conhecimento|Sangue|Morte|Medo|Criatura|Pessoa)\b)/g,
        "",
      )
      .replace(
        /\s+(Energia|Conhecimento|Sangue|Morte|Medo)?\s*(criatura|pessoa|animal)\s+(minúsculo|pequeno|médio|grande|enorme|colossal)\s*$/i,
        "",
      )
      .replace(/\s+/g, " ")
      .trim();
    if (fixName) name = fixName(name || lines[s.at].text, lines[s.at].page);
    const stats = creatureStats(text);
    // variante numa linha à parte entre o nome e o VD ("ZUMBI DE SANGUE" / "BESTIAL")
    const variant = lines
      .slice(s.nameEnd + 1, s.vd)
      .map((l) => l.text)
      .filter((x) => isHeading(x) && !STAT_LINE.test(x) && x.length <= 20);
    if (variant.length) name = `${name} ${titleCase(variant.join(" "))}`;
    const elements = lines
      .slice(s.nameEnd + 1, s.vd)
      .flatMap((l) => l.text.match(/\b(CONHECIMENTO|ENERGIA|MORTE|SANGUE|MEDO)\b/g) ?? [])
      .map(titleCase);
    const e = {
      category: kind,
      subcategory: elements.join(" / ") || null,
      name,
      page: lines[s.at].page,
      section: "Ameaças",
      element: elements.join(" / ") || null,
      damage: stats.attacks[0]?.damage ?? null,
      data: {
        pdf_page: lines[s.at].pdf,
        via: "ficha",
        ...Object.fromEntries(
          Object.entries(stats).filter(([, v]) => v != null && !(Array.isArray(v) && !v.length)),
        ),
      },
      source_text: text,
    };
    let j = byName.get(fold(name));
    // já existe uma ficha com esse nome: é uma variante — título completo dela ou o VD no nome
    if (j != null && entries[j].data?.via === "ficha") {
      const top = titleCase(lines[s.at].text);
      e.name = !byName.has(fold(top)) ? top : `${name} (VD ${stats.vd})`;
      j = byName.get(fold(e.name));
    }
    if (j != null)
      entries[j] = { ...entries[j], ...e, category: entries[j].category === "npc" ? "npc" : kind };
    else {
      entries.push(e);
      byName.set(fold(e.name), entries.length - 1);
      added++;
    }
  });
  return { found: starts.length, added };
}

// ---------- execução ----------
if (process.argv[1] && process.argv[1].endsWith("kb-extract.mjs")) {
  const root = "kb-data/text";
  const wanted = process.argv.slice(2);
  mkdirSync("kb-data/json", { recursive: true });
  for (const dir of readdirSync(root)) {
    if (wanted.length && !wanted.includes(dir)) continue;
    const book = BOOKS[dir];
    if (!book || !existsSync(join(root, dir, "index.json"))) continue;
    const lines = loadBook(join(root, dir), book.mode);
    const entries = extract(lines);
    if (book.index) {
      const have = new Set(entries.map((e) => fold(e.name)));
      entries.push(...indexPass(lines, book, have));
      entries.push(...paragraphPass(lines, book, have));
    }
    for (const r of tablePass(join(root, dir), entries, lines)) console.log("   tabela", r);
    // fichas de criatura: sempre na leitura normal (o modo -raw embaralha a ficha)
    const statLines = book.mode === "raw" ? loadBook(join(root, dir)) : lines;
    const cr = creaturePass(statLines, entries, "criatura", indexNameFixer(statLines, book));
    if (cr.found) console.log(`   fichas de criatura: ${cr.found} (${cr.added} novas)`);
    // mesmo nome e categoria no mesmo livro: junta (ex.: errata no fim do livro fica de fora)
    const seen = new Set();
    const unique = entries.filter((e) => {
      const k = `${e.category}|${e.name.toLowerCase()}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    const { index: _i, chapters, mode: _m, ...meta } = book;
    const sections = (chapters ?? []).map(([a, b, , title]) => ({
      title,
      page_start: a,
      page_end: b,
    }));
    const file = {
      format: "fichamaker-kb/1",
      book: { system: "ordem", ...meta },
      sections,
      entries: unique,
    };
    if (!unique.length) {
      console.log(`${book.title}: nenhum registro de regra (só aventura)`);
      continue;
    }
    writeFileSync(join("kb-data/json", `${book.slug}.json`), JSON.stringify(file, null, 1));
    const by = {};
    for (const e of unique) by[e.category] = (by[e.category] ?? 0) + 1;
    console.log(`${book.title}: ${unique.length} registros`, by);
  }
}
