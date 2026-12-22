import { describe, expect, it } from "vitest";
import { crisToSheet, htmlToPlain } from "@/lib/cris";
import { normalizeSheet, validateSheet } from "@/lib/sheets";

const sample = {
  name: "Agente Teste",
  className: "Ocultista",
  backgroundName: "Acadêmico",
  nex: "60%",
  attributes: { dex: 0, str: 1, int: 4, pre: 5, con: 1 },
  currentPv: 40,
  maxPv: 96,
  currentPe: 72,
  maxPe: 108,
  currentSan: 35,
  maxSan: 75,
  protectionDefense: 2,
  bonusDefense: 1,
  movement: 9,
  skills: [
    { name: "Ocultismo", attribute: "INT", trainingDegree: "10", bonus: 15, otherBonus: 5 },
    { name: "Acrobacia", attribute: "AGI", trainingDegree: "0", bonus: 0, otherBonus: 0 },
  ],
  powers: [
    { name: "Saber é Poder", description: "<p>Texto do C.R.I.S.</p>" },
    { name: "Grimório Ritualístico (Graduado)", description: "<p>x</p>" },
    { name: "Poder Caseiro", description: "<p>Texto <strong>forte</strong></p>" },
  ],
  rituals: [
    {
      name: "Armadura de Sangue",
      circle: "1",
      element: "Sangue",
      execution: "padrão",
      description: "<p>+5 em Defesa.</p>",
    },
  ],
  inventory: [{ name: "Mochila Militar", category: "I", slots: -2, tag: "Itens Operacionais" }],
  description: { physical: "Alto", personal: "Calmo", history: "<p>Nasceu</p>", goal: "Poder" },
};

describe("crisToSheet", () => {
  it("converts a C.R.I.S. sheet without AI", () => {
    const { sheet, issues } = validateSheet(normalizeSheet(crisToSheet(sample)), {
      autoFix: false,
    });
    expect(sheet.system).toBe("ordem");
    expect(sheet.level).toBe(60);
    expect(sheet.attributes).toEqual({ AGI: 0, FOR: 1, INT: 4, PRE: 5, VIG: 1 });
    expect(sheet.pv).toEqual({ current: 40, max: 96 });
    expect(sheet.defense).toBe(13);
    expect(sheet.skills).toEqual([
      { name: "Ocultismo", attribute: "INT", grade: "Veterano", bonus: 15 },
    ]);
    expect(sheet.rituals[0]).toMatchObject({
      name: "Armadura de Sangue",
      circle: 1,
      cost: "1 PE",
      element: "Sangue",
    });
    // poderes do livro viram a versão do site, com tipo e trilha
    expect(sheet.abilities[0]).toMatchObject({ name: "Saber é Poder", tag: "Origem" });
    expect(sheet.abilities[1]).toMatchObject({ name: "Grimório Ritualístico", tag: "Trilha" });
    expect(sheet.trail).toBe("Graduado");
    expect(sheet.abilities[2]?.description).toBe("Texto forte");
    expect(sheet.inventory[0]).toMatchObject({
      name: "Mochila militar",
      itemCategory: 1,
      category: "Geral",
    });
    expect(sheet.history).toBe("Nasceu");
    expect(issues.filter((i) => i.level === "erro")).toEqual([]);
  });

  it("turns description HTML into plain text", () => {
    expect(htmlToPlain("<p>Um</p><p>Dois &amp; três</p>")).toBe("Um\nDois & três");
  });
});
