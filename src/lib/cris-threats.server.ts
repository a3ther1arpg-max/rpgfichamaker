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
async function creaturesFile(): Promise<string> {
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
  for (let i = text.indexOf("{isDefault:"); i !== -1; i = text.indexOf("{isDefault:", i + 1)) starts.push(i);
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
