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

export type CrisCreature = Record<string, unknown> & { name: string };

let parsed: { at: number; list: CrisCreature[] } | null = null;

/** Todas as criaturas do arquivo do C.R.I.S., já como objetos (cache de 6 h). */
export async function crisCreatures(): Promise<CrisCreature[]> {
  const text = await creaturesFile();
  if (parsed && cache && parsed.at === cache.at) return parsed.list;
  const list: CrisCreature[] = [];
  for (let i = text.indexOf("{isDefault:"); i !== -1;) {
    const r = jsObjectToJson(text, i);
    if (!r) break;
    try {
      const o = JSON.parse(r.json) as CrisCreature;
      if (o && typeof o.name === "string") list.push(o);
    } catch {
      /* bloco com formato inesperado: ignora */
    }
    i = text.indexOf("{isDefault:", r.end);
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
