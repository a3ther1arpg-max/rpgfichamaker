// Conversão direta de uma ficha do Fichas de Nimb (Tormenta20) para o formato do FichaMaker.
// API pública: GET https://fichas-backend.fly.dev/api/sheets/<id> → { data: { name, image, sheetData } }.

import type { Attack, DiaryEntry, Item, Named, Ritual, Sheet, Skill } from "../sheets";

type Raw = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const num = (v: unknown, f = 0) => {
  const n = typeof v === "number" ? v : Number.parseFloat(str(v));
  return Number.isFinite(n) ? n : f;
};
const list = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter((x): x is Raw => !!x && typeof x === "object") : []);
const obj = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {});
const clean = <T,>(o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== "")) as T;

export const T20_ATTR_ABBR: Record<string, string> = {
  forca: "FOR",
  destreza: "DES",
  constituicao: "CON",
  inteligencia: "INT",
  sabedoria: "SAB",
  carisma: "CAR",
};
const fold = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
export const attrAbbr = (name: string) => T20_ATTR_ABBR[fold(name)] ?? (name.slice(0, 3).toUpperCase() || "INT");

/** Id da ficha num link do Fichas de Nimb (ou null). */
export function nimbSheetId(url: string): string | null {
  return /fichasdenimb\.com\.br\/ficha\/([a-f0-9]{24})/i.exec(url)?.[1] ?? null;
}

const power = (p: Raw): Named => clean<Named>({ name: str(p["name"]) || "Poder", description: str(p["description"]) || str(p["text"]) || undefined });

export function nimbToSheet(doc: Raw): Sheet {
  const s = obj(doc["sheetData"]);
  const attrsRaw = obj(s["atributos"]);
  const attributes: Record<string, number> = { FOR: 0, DES: 0, CON: 0, INT: 0, SAB: 0, CAR: 0 };
  for (const [k, v] of Object.entries(attrsRaw)) attributes[attrAbbr(k)] = num(obj(v)["value"], num(v));

  const skills: Skill[] = list(s["completeSkills"])
    .filter((k) => num(k["training"]) > 0 || num(k["others"]) !== 0)
    .map((k) => {
      const attribute = attrAbbr(str(k["modAttr"]));
      const other = num(k["others"]);
      return clean<Skill>({
        name: str(k["name"]),
        attribute,
        grade: num(k["training"]) > 0 ? "Treinado" : "Destreinado",
        other,
        bonus: num(k["halfLevel"]) + (attributes[attribute] ?? 0) + num(k["training"]) + other,
      });
    });
  const skillTotal = (name: string) => {
    const k = list(s["completeSkills"]).find((x) => fold(str(x["name"])) === fold(name));
    return k ? num(k["halfLevel"]) + (attributes[attrAbbr(str(k["modAttr"]))] ?? 0) + num(k["training"]) + num(k["others"]) : 0;
  };

  const bag = obj(obj(s["bag"])["equipments"]);
  const inventory: Item[] = [];
  const attacks: Attack[] = [];
  for (const [group, items] of Object.entries(bag)) {
    for (const it of list(items)) {
      const name = str(it["customDisplayName"]) || str(it["nome"]);
      if (!name) continue;
      inventory.push(
        clean<Item>({
          name,
          quantity: num(it["quantity"], 1) || 1,
          weight: num(it["spaces"]),
          category: group,
          notes:
            [
              str(it["descricao"]),
              it["defenseBonus"] !== undefined && `Defesa +${num(it["defenseBonus"])}`,
              it["armorPenalty"] !== undefined && `Penalidade ${num(it["armorPenalty"])}`,
            ]
              .filter(Boolean)
              .join(" · ") || undefined,
        }),
      );
      if (fold(group) === "arma") {
        const ranged = /curto|medio|longo/i.test(fold(str(it["alcance"])));
        const skill = str(it["customSkill"]) || (ranged ? "Pontaria" : "Luta");
        const atk = skillTotal(skill) + num(it["atkBonus"]);
        const dmgAttr = str(it["damageAttribute"]);
        const dmgMod = dmgAttr && fold(dmgAttr) !== "nenhum" ? (attributes[attrAbbr(dmgAttr)] ?? 0) : 0;
        const crit = str(it["critico"]);
        attacks.push(
          clean<Attack>({
            name,
            test: `${skill} ${atk >= 0 ? "+" : ""}${atk}`,
            damage: `${str(it["dano"]) || "1d4"}${dmgMod ? `${dmgMod > 0 ? "+" : ""}${dmgMod}` : ""}`,
            critical: /^\d+$/.test(crit) && Number(crit) < 10 ? `x${crit}` : crit || undefined,
            range: [str(it["tipo"]), str(it["alcance"]) !== "-" ? str(it["alcance"]) : ""].filter(Boolean).join(" · ") || undefined,
          }),
        );
      }
    }
  }

  const raca = obj(s["raca"]);
  const classe = obj(s["classe"]);
  const origin = obj(s["origin"]);
  const devoto = obj(s["devoto"]);
  const abilities: Named[] = [
    ...list(raca["abilities"]),
    ...list(classe["abilities"]),
    ...list(s["classPowers"]),
    ...list(s["generalPowers"]),
    ...list(origin["powers"]),
    ...list(devoto["poderes"]),
    ...list(s["customPowers"]),
    ...list(s["customGrantedPowers"]),
  ].map(power);

  const rituals: Ritual[] = list(s["spells"]).map((sp) =>
    clean<Ritual>({
      name: str(sp["nome"]) || str(sp["name"]) || "Magia",
      circle: num(sp["circulo"] ?? sp["circle"], 0) || undefined,
      element: str(sp["school"]) || str(sp["escola"]) || undefined,
      cost: sp["manaExpense"] !== undefined ? `${num(sp["manaExpense"])} PM` : str(sp["custo"]) || undefined,
      description: [str(sp["execucao"]) && `Execução: ${str(sp["execucao"])}`, str(sp["alcance"]) && `Alcance: ${str(sp["alcance"])}`, str(sp["duracao"]) && `Duração: ${str(sp["duracao"])}`, str(sp["description"]) || str(sp["descricao"])]
        .filter(Boolean)
        .join("\n"),
    }),
  );

  const journal = obj(s["journal"]);
  const diary: DiaryEntry[] = list(journal["nodes"])
    .filter((n) => str(n["id"]) !== "personagem" && str(n["title"]))
    .map((n) => clean<DiaryEntry>({ title: str(n["title"]), text: str(n["body"]) || undefined, date: str(n["createdAt"]).slice(0, 10) || undefined }));

  const sizeName = str(obj(s["customSize"])["name"]) || str(obj(s["size"])["name"]);
  const levels = list(s["classLevels"]);
  const classNames = [...new Set(levels.map((l) => str(l["className"])).filter(Boolean))];
  const image = str(s["imageUrl"]) || str(doc["image"]);

  return {
    system: "t20",
    kind: s["isThreat"] === true ? "creature" : "character",
    name: str(s["nome"]) || str(doc["name"]) || "Ficha importada",
    level: num(s["nivel"], 1) || 1,
    race: str(raca["name"]) || undefined,
    className: classNames.length > 1 ? classNames.join(" / ") : str(classe["name"]) || undefined,
    origin: str(origin["name"]) || undefined,
    deity: str(obj(devoto["divindade"])["name"]) || undefined,
    gender: str(s["sexo"]) || undefined,
    size: sizeName || undefined,
    image: /^https?:\/\//.test(image) ? image : undefined,
    attributes,
    pv: { current: num(s["currentPV"], num(s["pv"])), max: num(s["pv"]) + num(s["bonusPV"]) },
    pm: { current: num(s["currentPM"], num(s["pm"])), max: num(s["pm"]) + num(s["bonusPM"]) },
    defense: num(s["defesa"], 10),
    displacement: s["displacement"] !== undefined ? `${num(s["displacement"])}m` : undefined,
    skills,
    abilities,
    rituals,
    attacks,
    inventory,
    proficiencies: (Array.isArray(s["customProficiencias"]) ? (s["customProficiencias"] as unknown[]).map(String) : []).filter(Boolean),
    diary,
    notes: [str(s["notes"]), num(s["dinheiro"]) ? `Dinheiro: T$ ${num(s["dinheiro"])}` : ""].filter(Boolean).join("\n") || undefined,
    history: str(doc["description"]) || undefined,
  };
}
