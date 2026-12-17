// Ameaças oficiais do C.R.I.S. (ex.: https://crisordemparanormal.com/ameaca/barata).
// Elas vêm embutidas no site num arquivo de dados (assets/creatures-*.js). O arquivo é tratado
// SÓ como texto: localizamos o bloco da criatura e devolvemos o conteúdo legível para a IA.
// Nenhum código do C.R.I.S. é executado.

const BASE = "https://crisordemparanormal.com";
const UA = { "User-Agent": "Mozilla/5.0 FichaMaker" };
let cache: { at: number; text: string } | null = null;

const fold = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export function crisThreatSlug(url: string): string | null {
  return /crisordemparanormal\.com\/ameaca\/([^/?#]+)/i.exec(url)?.[1] ?? null;
}

/** Baixa (e guarda por 6 h) o arquivo de criaturas oficiais do C.R.I.S. */
export async function creaturesFile(): Promise<string> {
  if (cache && Date.now() - cache.at < 6 * 3600_000) return cache.text;
  const html = await (await fetch(`${BASE}/ameaca/x`, { headers: UA })).text();
  const main = /src="(\/assets\/index-[\w-]+\.js)"/.exec(html)?.[1];
  if (!main) throw new Error("Não achei o código do C.R.I.S.");
  const index = await (await fetch(`${BASE}${main}`, { headers: UA })).text();
  const file = /assets\/creatures-[\w-]+\.js/.exec(index)?.[0];
  if (!file) throw new Error("Não achei a lista de ameaças do C.R.I.S.");
  const res = await fetch(`${BASE}/${file}`, { headers: UA });
  if (!res.ok) throw new Error(`C.R.I.S. respondeu ${res.status}`);
  const text = await res.text();
  cache = { at: Date.now(), text };
  return text;
}

/** Texto legível da ficha de uma ameaça oficial, ou null se não for um link de ameaça oficial encontrada. */
export async function readCrisThreat(url: string): Promise<string | null> {
  const slug = crisThreatSlug(url);
  if (!slug) return null;
  const want = fold(decodeURIComponent(slug));
  const text = await creaturesFile();

  // Cada criatura começa com "{isDefault:" — corta o arquivo nesses pontos e acha a do nome pedido.
  const starts: number[] = [];
  for (let i = text.indexOf("{isDefault:"); i !== -1; i = text.indexOf("{isDefault:", i + 1))
    starts.push(i);
  for (let k = 0; k < starts.length; k++) {
    const block = text.slice(starts[k], starts[k + 1] ?? Math.min(text.length, starts[k]! + 12000));
    const name = /name:"([^"]+)"/.exec(block)?.[1];
    if (!name || fold(name) !== want) continue;
    const readable = block
      .slice(0, 12000)
      .replace(/<\/p>|<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/!0\b/g, "true")
      .replace(/!1\b/g, "false")
      .replace(/\\u([0-9a-f]{4})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
    return `FICHA OFICIAL DA AMEAÇA "${name}" NO C.R.I.S. (dados do site; pvMax = PV, defense = Defesa, vd = valor de desafio, skills.*.rollNumber = dados e rollBonus = bônus, attributes dex=AGI str=FOR int=INT pre=PRE con=VIG, resistencias/vulnerabilidades/imunidades, powers = habilidades, actions/attacks = ataques):\n${readable}`;
  }
  return null;
}

/**
 * Converte um objeto literal de JavaScript (como os do arquivo de criaturas) em JSON, sem executar nada:
 * põe aspas nas chaves, troca !0/!1 por true/false e corta no fechamento do objeto.
 */
export function jsObjectToJson(src: string, start: number): { json: string; end: number } | null {
  let out = "";
  let depth = 0;
  let i = start;
  let inStr: string | null = null;
  while (i < src.length) {
    const ch = src[i]!;
    if (inStr) {
      if (ch === "\\") {
        const nx = src[i + 1] ?? "";
        // Escapes válidos em JSON passam; os outros viram o caractere literal
        if (/["\\/bfnrtu]/.test(nx)) out += ch + nx;
        else if (nx === "'") out += "'";
        else out += nx;
        i += 2;
        continue;
      }
      if (ch === inStr) {
        out += '"';
        inStr = null;
      } else if (ch === '"') out += '\\"';
      else if (ch === "\n") out += "\\n";
      else if (ch === "\r") out += "";
      else if (ch === "\t") out += " ";
      else out += ch;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      inStr = ch;
      out += '"';
      i++;
      continue;
    }
    if (ch === "{" || ch === "[") depth++;
    if (ch === "}" || ch === "]") {
      depth--;
      out += ch;
      i++;
      if (depth === 0) return { json: out, end: i };
      continue;
    }
    if (ch === "!" && (src[i + 1] === "0" || src[i + 1] === "1")) {
      out += src[i + 1] === "0" ? "true" : "false";
      i += 2;
      continue;
    }
    const id = /^[A-Za-z_$][\w$]*/.exec(src.slice(i, i + 64));
    if (id) {
      const after = src[i + id[0].length];
      const prev = out.trimEnd().slice(-1);
      if (after === ":" && (prev === "{" || prev === ",")) out += `"${id[0]}"`;
      else if (id[0] === "void") {
        out += "null";
        i += 6; // "void 0"
        continue;
      } else out += id[0];
      i += id[0].length;
      continue;
    }
    out += ch;
    i++;
  }
  return null;
}

export type CrisCreature = Record<string, unknown> & {
  name: string;
  /** coleção no C.R.I.S.: "Ordem Paranormal" (oficial) ou um homebrew */
  collection: string;
  official: boolean;
};

/** Listas declaradas no topo de um arquivo do site ("const n=[...],e=[...]"), já como JSON. */
function topLevelArrays(text: string): Map<string, unknown[]> {
  const out = new Map<string, unknown[]>();
  let depth = 0;
  let inStr: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (inStr) {
      if (c === "\\") i++;
      else if (c === inStr) inStr = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      inStr = c;
      continue;
    }
    if (c === "{" || c === "[" || c === "(") depth++;
    else if (c === "}" || c === "]" || c === ")") depth--;
    else if (depth === 0 && (c === "," || c === ";")) {
      const m = /^[,;]\s*(?:const\s+)?([A-Za-z_$][\w$]*)\s*=\s*\[(?!\.\.\.)/.exec(
        text.slice(i, i + 48),
      );
      if (!m) continue;
      const start = text.indexOf("[", i);
      const r = jsObjectToJson(text, start);
      if (!r) continue;
      try {
        const arr = JSON.parse(r.json) as unknown;
        if (Array.isArray(arr)) out.set(m[1]!, arr);
      } catch {
        /* lista com formato inesperado */
      }
      i = r.end - 1;
    }
  }
  return out;
}

/** Nome do arquivo de dados (assets/<prefixo>-*.js) citado no código principal do C.R.I.S. */
async function assetFile(prefix: string): Promise<string | null> {
  const html = await (await fetch(`${BASE}/ameacas`, { headers: UA })).text();
  const main = /src="(\/assets\/index-[\w-]+\.js)"/.exec(html)?.[1];
  if (!main) return null;
  const index = await (await fetch(`${BASE}${main}`, { headers: UA })).text();
  const file = new RegExp(`assets/${prefix}-[\\w-]+\\.js`).exec(index)?.[0];
  if (!file) return null;
  const res = await fetch(`${BASE}/${file}`, { headers: UA });
  return res.ok ? res.text() : null;
}

const isCreature = (o: unknown): o is Record<string, unknown> & { name: string } =>
  !!o &&
  typeof o === "object" &&
  typeof (o as { name?: unknown }).name === "string" &&
  ("pvMax" in (o as object) || "vd" in (o as object));

let parsed: { at: number; list: CrisCreature[] } | null = null;

/**
 * Todas as ameaças do C.R.I.S., separadas por coleção (cache de 6 h):
 * oficiais de Ordem Paranormal (por elemento + Realidade) e os homebrews
 * (Toca dos Monstros, Culto da Criação, Marcas Fragmentadas, Comunidade).
 */
export async function crisCreatures(): Promise<CrisCreature[]> {
  const text = await creaturesFile();
  if (parsed && cache && parsed.at === cache.at) return parsed.list;
  const arrays = topLevelArrays(text);
  // export{l as A,e as B,...}: o nome exportado diz qual lista é qual
  const exp = /export\{([^}]+)\}/.exec(text)?.[1] ?? "";
  const alias = new Map(
    exp
      .split(",")
      .map((p) => p.trim().split(/\s+as\s+/) as [string, string])
      .map(([v, a]) => [a ?? v, v]),
  );
  const byExport = (e: string) => arrays.get(alias.get(e) ?? "") ?? [];
  const list: CrisCreature[] = [];
  const add = (
    items: unknown[],
    collection: string,
    official: boolean,
    extra: Record<string, unknown> = {},
  ) => {
    for (const o of items)
      if (isCreature(o) && !list.some((x) => x.name === o.name && x.collection === collection))
        list.push({ ...o, ...extra, collection, official });
  };
  // Oficiais por elemento (B=Sangue, D=Morte, K=Conhecimento, E=Energia, F=Medo) e Realidade (R)
  for (const e of ["K", "E", "D", "B", "F"]) add(byExport(e), "Ordem Paranormal", true);
  add(byExport("R"), "Ordem Paranormal", true, { realm: "Realidade" });
  add(byExport("T"), "Toca dos Monstros", false);
  add(byExport("c"), "Comunidade", false);
  // Coleções que ficam em outros arquivos
  for (const [prefix, collection] of [
    ["cultoDaCriacaoContent", "Culto da Criação"],
    ["marcasFragmentadas", "Marcas Fragmentadas"],
  ] as const) {
    try {
      const t = await assetFile(prefix);
      if (t)
        for (const arr of topLevelArrays(t).values())
          add(arr.filter(isCreature), collection, false);
    } catch {
      /* coleção indisponível agora */
    }
  }
  // Se o formato mudar e nada for separado, cai no método antigo (tudo junto, como "Ordem Paranormal")
  if (list.length === 0) {
    for (let i = text.indexOf("{isDefault:"); i !== -1;) {
      const r = jsObjectToJson(text, i);
      if (!r) break;
      try {
        const o = JSON.parse(r.json) as unknown;
        if (isCreature(o)) list.push({ ...o, collection: "Ordem Paranormal", official: true });
      } catch {
        /* ignora */
      }
      i = text.indexOf("{isDefault:", r.end);
    }
  }
  parsed = { at: cache?.at ?? Date.now(), list };
  return list;
}

export const crisImage = (path: unknown) =>
  typeof path === "string" && path
    ? path.startsWith("http")
      ? path
      : `${BASE}${path}`
    : undefined;
