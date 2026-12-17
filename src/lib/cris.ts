// Conversão direta de uma ficha do C.R.I.S. (Ordem Paranormal) para o formato do FichaMaker.
// Não usa IA: os dados do C.R.I.S. já vêm estruturados (Firestore público, coleção "characters").

import type { Attack, Item, Named, Ritual, Sheet, Skill } from "./sheets";
import { adoptCompendium } from "./ordem/adopt";

type Raw = Record<string, unknown>;

const str = (v: unknown) =>
  typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
const num = (v: unknown, fallback = 0) => {
  const n = typeof v === "number" ? v : Number.parseFloat(str(v));
  return Number.isFinite(n) ? n : fallback;
};
const list = (v: unknown): Raw[] =>
  Array.isArray(v) ? v.filter((x): x is Raw => !!x && typeof x === "object") : [];

/** Texto simples a partir do HTML das descrições do C.R.I.S. */
export function htmlToPlain(html: unknown): string {
  return str(html)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|li|h\d)>/gi, "\n")
    .replace(/<li>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const ATTR_MAP: Record<string, string> = {
  dex: "AGI",
  str: "FOR",
  int: "INT",
  pre: "PRE",
  con: "VIG",
};
const GRADE: Record<string, string> = { "5": "Treinado", "10": "Veterano", "15": "Expert" };
const RITUAL_COST: Record<number, string> = { 1: "1 PE", 2: "3 PE", 3: "6 PE", 4: "10 PE" };

/** Remove campos undefined (o projeto usa exactOptionalPropertyTypes). */
function clean<T>(o: Record<string, unknown>): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

function joinParts(parts: (string | false | undefined)[], sep = "\n") {
  return parts.filter((p): p is string => !!p && p.trim() !== "").join(sep);
}

function ritualOf(r: Raw): Ritual {
  const circle = num(r["circle"], 0) || undefined;
  const header = joinParts(
    [
      str(r["execution"]) && `Execução: ${str(r["execution"])}`,
      str(r["range"]) && `Alcance: ${str(r["range"])}`,
      str(r["target"]) && `Alvo: ${str(r["target"])}`,
      str(r["area"]) && `Área: ${str(r["area"])}`,
      str(r["duration"]) && `Duração: ${str(r["duration"])}`,
      str(r["save"]) && `Resistência: ${str(r["save"])}`,
    ],
    " · ",
  );
  const dice = joinParts(
    [
      str(r["normalDice"]) && `Normal: ${str(r["normalDice"])}`,
      str(r["discenteDice"]) && `Discente: ${str(r["discenteDice"])}`,
      str(r["verdadeiroDice"]) && `Verdadeiro: ${str(r["verdadeiroDice"])}`,
    ],
    " · ",
  );
  const version = (k: string) => (str(r[k]) ? { damage: str(r[k]) } : undefined);
  return clean<Ritual>({
    name: str(r["name"]) || "Ritual",
    circle,
    cost: circle ? RITUAL_COST[circle] : undefined,
    element: str(r["element"]) || undefined,
    execution: str(r["execution"]) || undefined,
    range: str(r["range"]) || undefined,
    target: str(r["target"]) || str(r["area"]) || undefined,
    duration: str(r["duration"]) || undefined,
    resistance: str(r["save"]) || undefined,
    damage: str(r["normalDice"]) || undefined,
    discente: version("discenteDice"),
    verdadeiro: version("verdadeiroDice"),
    description: joinParts([
      header,
      dice && `Dados — ${dice}`,
      htmlToPlain(r["description"]) || htmlToPlain(r["effect"]),
    ]),
  });
}

function attackOf(a: Raw): Attack | null {
  const name = str(a["name"]);
  if (!name) return null;
  const damage = str(a["damage"]) || str(a["damageDice"]) || str(a["dice"]);
  const extra = str(a["extraDamage"]) || str(a["bonusDamage"]);
  return clean<Attack>({
    name,
    test: str(a["skill"]) || str(a["test"]) || undefined,
    damage: joinParts([damage, extra], " + ") || undefined,
    critical:
      joinParts(
        [
          str(a["critical"]) || str(a["criticalRange"]),
          str(a["criticalMultiplier"]) && `x${str(a["criticalMultiplier"]).replace(/^x/i, "")}`,
        ],
        "/",
      ) || undefined,
    range: str(a["range"]) || undefined,
  });
}

function itemOf(i: Raw): Item {
  const category = str(i["category"]);
  const mods = list(i["mods"])
    .map((m) => str(m["name"]))
    .filter(Boolean);
  const roman: Record<string, number> = {
    "0": 0,
    I: 1,
    II: 2,
    III: 3,
    IV: 4,
    "1": 1,
    "2": 2,
    "3": 3,
    "4": 4,
  };
  return clean<Item>({
    name: str(i["name"]) || "Item",
    quantity: num(i["quantity"], 1) || 1,
    weight: num(i["slots"], 0),
    itemCategory: roman[category.toUpperCase()] || undefined,
    category:
      category && category !== "0"
        ? `Categoria ${category}`
        : category === "0"
          ? "Categoria 0"
          : undefined,
    notes:
      joinParts(
        [
          str(i["tag"]),
          str(i["element"]) && `Elemento: ${str(i["element"])}`,
          mods.length > 0 && `Modificações: ${mods.join(", ")}`,
          i["equipped"] === true && "Equipado",
          htmlToPlain(i["description"]),
        ],
        " · ",
      ) || undefined,
  });
}

/** Converte o documento bruto do C.R.I.S. (já sem o formato do Firestore) numa ficha. */
export function crisToSheet(d: Raw): Sheet {
  const attrsRaw = (d["attributes"] ?? {}) as Raw;
  const attributes: Record<string, number> = { AGI: 0, FOR: 0, INT: 0, PRE: 0, VIG: 0 };
  for (const [k, v] of Object.entries(attrsRaw)) {
    const key = ATTR_MAP[k.toLowerCase()];
    if (key) attributes[key] = num(v);
  }

  const skills: Skill[] = list(d["skills"])
    .filter(
      (s) => num(s["trainingDegree"]) > 0 || num(s["bonus"]) !== 0 || num(s["otherBonus"]) !== 0,
    )
    .map((s) =>
      clean<Skill>({
        name: str(s["name"]),
        attribute: str(s["attribute"]).toUpperCase() || undefined,
        grade: GRADE[str(s["trainingDegree"])] ?? "Destreinado",
        bonus: num(s["bonus"], num(s["trainingDegree"]) + num(s["otherBonus"])),
      }),
    );

  const abilities: Named[] = list(d["powers"]).map((p) =>
    clean<Named>({
      name: str(p["name"]) || "Poder",
      description: htmlToPlain(p["description"]) || undefined,
    }),
  );

  const attacks = list(d["attacks"])
    .map(attackOf)
    .filter((a): a is Attack => a !== null);
  const desc = (d["description"] ?? {}) as Raw;
  const nex = num(str(d["nex"]).replace("%", ""), 5);

  const defense = 10 + attributes["AGI"]! + num(d["protectionDefense"]) + num(d["bonusDefense"]);

  const notes = joinParts([
    str(d["player"]) && `Jogador: ${str(d["player"])}`,
    str(desc["goal"]) && `Objetivo: ${str(desc["goal"])}`,
    str(d["proficiencies"]) && `Proficiências: ${str(d["proficiencies"])}`,
    str(d["resistances"]) && `Resistências: ${str(d["resistances"])}`,
    num(d["peTurn"]) > 0 && `Limite de PE por turno: ${num(d["peTurn"])}`,
    num(d["ritualsDc"]) > 0 && `DT de rituais: ${num(d["ritualsDc"])}`,
    str(d["creditsLimit"]) && `Limite de crédito: ${str(d["creditsLimit"])}`,
    htmlToPlain(desc["anotation"]),
    "Importada do C.R.I.S.",
  ]);

  return adoptCompendium({
    system: "ordem",
    kind: "character",
    name: str(d["name"]) || "Ficha importada",
    concept: undefined,
    level: nex,
    className: str(d["className"]) || str(d["statsClass"]) || undefined,
    trail: str(d["trail"]) || str(d["trailName"]) || undefined,
    origin: str(d["backgroundName"]) || undefined,
    patent: str(d["patent"]) || undefined,
    attributes,
    pv: { current: num(d["currentPv"]), max: num(d["maxPv"]) },
    pe: { current: num(d["currentPe"]), max: num(d["maxPe"]) },
    san: { current: num(d["currentSan"]), max: num(d["maxSan"]) },
    defense,
    displacement: num(d["movement"]) > 0 ? `${num(d["movement"])}m` : undefined,
    skills,
    abilities,
    rituals: list(d["rituals"]).map(ritualOf),
    attacks,
    inventory: list(d["inventory"]).map(itemOf),
    appearance: htmlToPlain(desc["physical"]) || undefined,
    personality: htmlToPlain(desc["personal"]) || undefined,
    history: htmlToPlain(desc["history"]) || undefined,
    notes: notes || undefined,
    image: /^https?:\/\//.test(str(d["sheetPictureURL"])) ? str(d["sheetPictureURL"]) : undefined,
  });
}
