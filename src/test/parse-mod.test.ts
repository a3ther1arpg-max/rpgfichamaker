import { describe, expect, it } from "vitest";
import { parseMods } from "@/lib/ordem/parse-mod";
import { attrSwaps, derivedStats, normalizeSheet } from "@/lib/sheets";

describe("parseMods", () => {
  it("troca de atributo do PE", () => {
    expect(parseMods("Atributo de agilidade troca calculo de pe")).toEqual([
      { target: "peAttr", value: 0, attr: "AGI" },
    ]);
  });
  it("vigor no lugar de presença em PE e DT", () => {
    expect(parseMods("Usa Vigor no lugar de Presença para PE e DT")).toEqual([
      { target: "peAttr", value: 0, attr: "VIG" },
      { target: "dtAttr", value: 0, attr: "VIG" },
    ]);
  });
  it("troca presença por intelecto na DT", () => {
    expect(parseMods("troca Presença por Intelecto na DT")).toEqual([
      { target: "dtAttr", value: 0, attr: "INT" },
    ]);
  });
  it("bônus numéricos", () => {
    expect(parseMods("+2 em Defesa, +1 em Luta e Pontaria; -1 DT")).toEqual([
      { target: "defense", value: 2 },
      { target: "skill:Luta", value: 1 },
      { target: "skill:Pontaria", value: 1 },
      { target: "dt", value: -1 },
    ]);
  });
  it("por NEX, margem, limite de PE e atributo", () => {
    expect(parseMods("+1 PV por NEX")).toEqual([{ target: "pvMax", value: 1, scaling: "perNex" }]);
    expect(parseMods("+2 na margem de ameaça")).toEqual([{ target: "critMargin", value: 2 }]);
    expect(parseMods("+1 no limite de PE")).toEqual([{ target: "peTurn", value: 1 }]);
    expect(parseMods("+1 Força")).toEqual([{ target: "attr:FOR", value: 1 }]);
  });
});

describe("attrSwaps", () => {
  it("PE e DT passam a usar Vigor", () => {
    const s = normalizeSheet({
      system: "ordem",
      kind: "character",
      className: "Ocultista",
      level: 5,
      attributes: { AGI: 1, FOR: 1, INT: 1, PRE: 1, VIG: 3 },
      abilities: [
        {
          name: "Ser Escarificado",
          mods: [
            { target: "peAttr", value: 0, attr: "VIG" },
            { target: "dtAttr", value: 0, attr: "VIG" },
          ],
        },
      ],
    });
    expect(attrSwaps(s)).toEqual({ pv: "VIG", pe: "VIG", dt: "VIG" });
    // Ocultista: 4 PE + atributo no NEX 5%
    expect(derivedStats(s).pe).toBe(4 + 3);
  });
});

describe("modificações de itens", () => {
  it("cada item só aceita as do seu tipo", async () => {
    const { itemSlots, upgradesFor, weaponEffect, categoryStep } = await import(
      "@/lib/ordem/item-mods"
    );
    expect(itemSlots({ name: "Katana" })).toEqual(["melee"]);
    expect(itemSlots({ name: "Pistola" })).toEqual(["firearm"]);
    expect(itemSlots({ name: "Proteção leve" })).toEqual(["protection"]);
    expect(itemSlots({ name: "Vestimenta" })).toEqual(["accessory"]);
    expect(itemSlots({ name: "Corda" })).toEqual([]);
    const melee = upgradesFor(["melee"], "mod").map((u) => u.name);
    expect(melee).toContain("Perigosa");
    expect(melee).not.toContain("Mira Laser");
    expect(upgradesFor(["protection"], "curse").every((u) => u.slots.includes("protection"))).toBe(
      true,
    );
    const w = weaponEffect([
      { name: "Certeira", kind: "mod" },
      { name: "Perigosa", kind: "mod" },
      { name: "Lancinante", kind: "curse" },
    ]);
    expect(w).toMatchObject({ attack: 2, critMargin: 2, extra: [{ dice: "1d8", mult: true }] });
    expect(categoryStep([], "curse")).toBe(2);
    expect(categoryStep([{ name: "Erosiva", kind: "curse" }], "curse")).toBe(1);
  });
});
