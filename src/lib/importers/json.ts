// Importação de arquivos .json: ficha exportada pelo FichaMaker, ator do Foundry (sistema Tormenta20),
// documento do Fichas de Nimb ou do C.R.I.S. Devolve null se não reconhecer o formato.

import { crisToSheet } from "../cris";
import { normalizeSheet, type Attack, type Item, type Named, type Ritual, type Sheet, type Skill } from "../sheets";
import { attrAbbr, nimbToSheet } from "./nimb";

type Raw = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const num = (v: unknown, f = 0) => {
  const n = typeof v === "number" ? v : Number.parseFloat(str(v));
  return Number.isFinite(n) ? n : f;
};
const obj = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {});
const list = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter((x): x is Raw => !!x && typeof x === "object") : []);
const clean = <T,>(o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== "")) as T;
const plain = (html: unknown) =>
  str(html)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
/** Primeiro valor numérico encontrado entre caminhos "a.b.c". */
const pick = (o: Raw, ...paths: string[]) => {
  for (const p of paths) {
    const v = p.split(".").reduce<unknown>((acc, k) => obj(acc)[k], o);
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return undefined;
};

const T20_SKILL_NAMES = [
  "Acrobacia", "Adestramento", "Atletismo", "Atuação", "Cavalgar", "Conhecimento", "Cura", "Diplomacia", "Enganação", "Fortitude",
  "Furtividade", "Guerra", "Iniciativa", "Intimidação", "Intuição", "Investigação", "Jogatina", "Ladinagem", "Luta", "Misticismo",
  "Nobreza", "Ofício", "Percepção", "Pilotagem", "Pontaria", "Reflexos", "Religião", "Sobrevivência", "Vontade",
];
const fold = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const skillName = (key: string, label?: string) => label || T20_SKILL_NAMES.find((n) => fold(n).startsWith(fold(key).slice(0, 4))) || key;

/** Ator do Foundry VTT (sistema Tormenta20) → ficha. */
export function foundryToSheet(actor: Raw): Sheet {
  const sys = obj(actor["system"] ?? actor["data"]);
  const items = list(actor["items"]);
  const attributes: Record<string, number> = { FOR: 0, DES: 0, CON: 0, INT: 0, SAB: 0, CAR: 0 };
  for (const [k, v] of Object.entries(obj(sys["atributos"]))) {
    const a = obj(v);
    attributes[attrAbbr(k.length <= 3 ? { for: "Força", des: "Destreza", con: "Constituição", int: "Inteligência", sab: "Sabedoria", car: "Carisma" }[k] ?? k : k)] = num(a["mod"] ?? a["value"], num(v));
  }
  const classes = items.filter((i) => str(i["type"]) === "classe");
  const level = num(pick(sys, "attributes.nivel.value", "attributes.nivel", "nivel"), 0) || classes.reduce((t, c) => t + num(pick(obj(c["system"]), "niveis", "nivel"), 1), 0) || 1;

  const skills: Skill[] = [];
  for (const [k, v] of Object.entries(obj(sys["pericias"]))) {
    const p = obj(v);
    const trained = p["treinado"] === true || num(p["treino"]) > 0;
    const other = num(p["outros"] ?? p["bonus"]);
    if (!trained && !other) continue;
    const attribute = attrAbbr(str(p["atributo"]) || "int");
    skills.push(clean<Skill>({ name: skillName(k, str(p["label"])), attribute, grade: trained ? "Treinado" : "Destreinado", other, bonus: num(p["value"] ?? p["total"]) || undefined }));
  }

  const abilities: Named[] = [];
  const rituals: Ritual[] = [];
  const attacks: Attack[] = [];
  const inventory: Item[] = [];
  for (const it of items) {
    const t = str(it["type"]);
    const s = obj(it["system"] ?? it["data"]);
    const name = str(it["name"]);
    const description = plain(pick(s, "description.value", "description", "descricao.value", "descricao"));
    if (!name || t === "classe") continue;
    if (t === "poder") abilities.push(clean<Named>({ name, description: description || undefined }));
    else if (t === "magia")
      rituals.push(clean<Ritual>({ name, circle: num(pick(s, "circulo", "circle"), 0) || undefined, element: str(pick(s, "escola", "school")) || undefined, cost: str(pick(s, "custo", "ativacao.custo")) || undefined, description }));
    else if (t === "arma") {
      const dano = str(pick(s, "dano", "dano.formula", "damage"));
      const critM = str(pick(s, "criticoM", "critico.margem"));
      const critX = str(pick(s, "criticoX", "critico.multiplicador"));
      attacks.push(
        clean<Attack>({
          name,
          test: str(pick(s, "pericia", "atq.pericia")) || undefined,
          damage: dano || undefined,
          critical: [critM && critM !== "20" ? critM : "", critX ? `x${critX.replace(/^x/i, "")}` : ""].filter(Boolean).join("/") || undefined,
          range: [str(pick(s, "tipo", "damageType")), str(pick(s, "alcance", "range"))].filter(Boolean).join(" · ") || undefined,
        }),
      );
      inventory.push(clean<Item>({ name, quantity: num(s["qtd"] ?? s["quantidade"], 1) || 1, category: "Arma", weight: num(s["espacos"] ?? s["peso"], 0) || undefined }));
    } else inventory.push(clean<Item>({ name, quantity: num(s["qtd"] ?? s["quantidade"], 1) || 1, category: t || undefined, weight: num(s["espacos"] ?? s["peso"], 0) || undefined, notes: description || undefined }));
  }

  const pv = obj(pick(sys, "attributes.pv", "pv"));
  const pm = obj(pick(sys, "attributes.pm", "pm"));
  const det = obj(sys["detalhes"]);
  const img = str(actor["img"]);
  return normalizeSheet({
    system: "t20",
    kind: str(actor["type"]) === "npc" ? "creature" : "character",
    name: str(actor["name"]) || "Ficha importada",
    level,
    className: classes.map((c) => str(c["name"])).filter(Boolean).join(" / ") || undefined,
    race: str(pick(det, "raca.value", "raca")) || items.find((i) => str(i["type"]) === "raca")?.["name"],
    origin: str(pick(det, "origem.value", "origem")) || undefined,
    deity: str(pick(det, "divindade.value", "divindade")) || undefined,
    image: /^https?:\/\//.test(img) ? img : undefined,
    attributes,
    pv: { current: num(pv["value"]), max: num(pv["max"], num(pv["value"])) },
    pm: { current: num(pm["value"]), max: num(pm["max"], num(pm["value"])) },
    defense: num(pick(sys, "attributes.defesa.value", "attributes.defesa", "defesa"), 10),
    displacement: pick(sys, "attributes.movement.walk", "attributes.deslocamento.value") !== undefined ? `${num(pick(sys, "attributes.movement.walk", "attributes.deslocamento.value"))}m` : undefined,
    skills,
    abilities,
    rituals,
    attacks,
    inventory,
    history: plain(pick(det, "biography.value", "biografia.value", "biografia")) || undefined,
  });
}

/** Reconhece o formato do JSON e converte. */
export function jsonToSheet(raw: unknown): Sheet | null {
  const o = obj(raw);
  // Fichas de Nimb (resposta da API ou só o sheetData)
  if (o["sheetData"]) return nimbToSheet(o);
  if (o["data"] && obj(o["data"])["sheetData"]) return nimbToSheet(obj(o["data"]));
  if (o["atributos"] && o["completeSkills"]) return nimbToSheet({ sheetData: o });
  // Foundry VTT: ator com "system"/"data" e lista de "items"
  if (Array.isArray(o["items"]) && (o["system"] || o["data"]) && o["name"]) return foundryToSheet(o);
  // C.R.I.S.
  if (o["nex"] !== undefined && o["attributes"] && (o["skills"] || o["rituals"])) return normalizeSheet(crisToSheet(o));
  // Ficha do próprio FichaMaker
  if (o["system"] && o["attributes"] && o["name"]) return normalizeSheet(o);
  return null;
}
