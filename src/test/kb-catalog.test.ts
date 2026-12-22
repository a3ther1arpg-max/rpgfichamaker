import { describe, expect, it } from "vitest";
import { bookShort, catalogOrigins, catalogTrails, type KbCatalogEntry } from "@/lib/kb/catalog";
import { syncProgression } from "@/lib/ordem/automation";
import { normalizeSheet } from "@/lib/sheets";

const base = (p: Partial<KbCatalogEntry>): KbCatalogEntry => ({
  id: p.name ?? "x",
  book: "sobrevivendo-ao-horror",
  bookTitle: "Sobrevivendo ao Horror",
  category: "poder",
  subcategory: null,
  name: "x",
  page: 10,
  requirements: null,
  cost: null,
  execution: null,
  range: null,
  target: null,
  duration: null,
  resistance: null,
  element: null,
  circle: null,
  damage: null,
  critical: null,
  itemCategory: null,
  spaces: null,
  data: {},
  text: "",
  ...p,
});

const entries = [
  base({ category: "trilha", name: "Agente Secreto", data: { class: "Combatente" } }),
  base({
    category: "habilidade",
    name: "Carteirada",
    data: { trail: "Agente Secreto", nex: 10 },
    text: "Escolha uma perícia.",
  }),
  base({
    category: "habilidade",
    name: "O Sorriso",
    data: { trail: "Agente Secreto", nex: 40 },
    text: "Sorria.",
  }),
  base({
    category: "origem",
    name: "Astronauta",
    data: { skills: ["Ciências", "Fortitude"], power: "Acostumado ao Extremo" },
    text: "Você foi ao espaço. Perícias treinadas. Ciências e Fortitude. Acostumado ao Extremo. Você recebe +5.",
  }),
];

describe("knowledge catalog for sheets", () => {
  it("builds supplement trails and origins", () => {
    const tr = catalogTrails(entries);
    expect(tr[0]!.className).toBe("Combatente");
    expect(tr[0]!.powers.map((p) => p.nex)).toEqual([10, 40]);
    const og = catalogOrigins(entries)[0]!;
    expect(og.power.name).toBe("Acostumado ao Extremo");
    expect(og.power.summary).toBe("Você recebe +5.");
    expect(bookShort("Arquivos Secretos 3")).toBe("AS 3");
  });
  it("automation adds supplement trail powers up to the NEX and the origin power", () => {
    const s = normalizeSheet({
      system: "ordem",
      kind: "character",
      name: "x",
      className: "Combatente",
      level: 15,
      trail: "Agente Secreto",
      origin: "Astronauta",
      attributes: { AGI: 1, FOR: 1, INT: 1, PRE: 1, VIG: 1 },
    });
    const out = syncProgression(s, {
      trails: catalogTrails(entries),
      origins: catalogOrigins(entries),
    });
    const names = (out?.abilities ?? []).map((a) => a.name);
    expect(names).toContain("Carteirada");
    expect(names).not.toContain("O Sorriso"); // NEX 40%
    expect(names).toContain("Acostumado ao Extremo");
  });
});
