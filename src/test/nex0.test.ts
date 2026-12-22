import { describe, expect, it } from "vitest";
import { derivedStats, normalizeSheet, validateSheet } from "@/lib/sheets";
import { syncProgression } from "@/lib/ordem/automation";

const sheet = (o: Record<string, unknown>) =>
  normalizeSheet({
    system: "ordem",
    kind: "character",
    name: "x",
    attributes: { AGI: 1, FOR: 1, INT: 2, PRE: 2, VIG: 2 },
    ...o,
  });

describe("NEX 0% classes", () => {
  it("Mundano: 8+VIG PV, 1+PRE PE, 8 SAN, PE limit 1, NEX 0", () => {
    const s = sheet({ className: "Mundano", level: 0 });
    expect(derivedStats(s)).toMatchObject({ pv: 10, pe: 3, san: 8, peLimit: 1 });
    const { issues } = validateSheet(s, { autoFix: false });
    expect(issues.some((i) => /NEX/.test(i.message))).toBe(false);
    // 3 pontos em vez de 4: 1+1+2+2+2 = 8 é o total certo
    expect(issues.some((i) => /Atributos somam/.test(i.message))).toBe(false);
  });
  it("Mundano with NEX 5% is corrected to 0%", () => {
    const { sheet: fixed } = validateSheet(sheet({ className: "Mundano", level: 5 }));
    expect(fixed.level).toBe(0);
  });
  it("Sobrevivente grows by stage, Durão adds PV", () => {
    expect(derivedStats(sheet({ className: "Sobrevivente", level: 0, stage: 1 }))).toMatchObject({
      pv: 10,
      pe: 4,
      san: 8,
      peLimit: 1,
    });
    // estágio 3: +2 PV, +1 PE, +2 SAN por estágio; Durão +4 e +2
    expect(
      derivedStats(sheet({ className: "Sobrevivente", level: 0, stage: 3, trail: "Durão" })),
    ).toMatchObject({ pv: 10 + 4 + 6, pe: 6, san: 12 });
  });
  it("Sobrevivente gets stage abilities and trail powers by stage", () => {
    const out = syncProgression(
      sheet({ className: "Sobrevivente", level: 0, stage: 2, trail: "Esperto" }),
    );
    const names = (out?.abilities ?? []).map((a) => a.name);
    expect(names).toContain("Empenho");
    expect(names).toContain("Esperto");
    expect(names).not.toContain("Entendido");
    expect(names).not.toContain("Aumento de Atributo");
  });
});

describe("Transcender and Sanity", () => {
  it("each Transcender takes away that NEX's Sanity gain", () => {
    const base = { className: "Combatente", level: 35 };
    expect(derivedStats(sheet(base)).san).toBe(12 + 6 * 3);
    expect(derivedStats(sheet({ ...base, abilities: [{ name: "Transcender" }] })).san).toBe(
      12 + 5 * 3,
    );
    expect(
      derivedStats(
        sheet({
          ...base,
          abilities: [{ name: "Transcender" }, { name: "Transcender (Golpe de Sorte)" }],
        }),
      ).san,
    ).toBe(12 + 4 * 3);
  });
});
