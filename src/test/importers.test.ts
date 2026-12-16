import { describe, expect, it } from "vitest";
import { jsonToSheet } from "@/lib/importers/json";
import { nimbSheetId } from "@/lib/importers/nimb";

describe("importers", () => {
  it("reads a Fichas de Nimb link id", () => {
    expect(nimbSheetId("https://fichasdenimb.com.br/ficha/69885b34936fab8c1a82c61d")).toBe("69885b34936fab8c1a82c61d");
    expect(nimbSheetId("https://example.com/ficha/1")).toBeNull();
  });

  it("converts a Fichas de Nimb document", () => {
    const s = jsonToSheet({
      data: {
        name: "Thazaras",
        sheetData: {
          nome: "Thazaras",
          nivel: 2,
          atributos: { Força: { value: 4 }, Destreza: { value: 3 } },
          raca: { name: "Lefou" },
          classe: { name: "Lutador", abilities: [{ name: "Briga", text: "1d6" }] },
          pv: 31,
          currentPV: 20,
          pm: 6,
          defesa: 17,
          completeSkills: [{ name: "Luta", halfLevel: 1, training: 2, modAttr: "Força", others: 2 }],
          bag: { equipments: { Arma: [{ nome: "Adaga", dano: "1d4", critico: "19", alcance: "-", damageAttribute: "Força", customSkill: "Luta" }] } },
        },
      },
    })!;
    expect(s.system).toBe("t20");
    expect(s.attributes["FOR"]).toBe(4);
    expect(s.pv).toEqual({ current: 20, max: 31 });
    expect(s.skills[0]).toMatchObject({ name: "Luta", grade: "Treinado", bonus: 9 });
    expect(s.attacks[0]).toMatchObject({ name: "Adaga", test: "Luta +9", damage: "1d4+4", critical: "19" });
    expect(s.abilities.map((a) => a.name)).toContain("Briga");
  });

  it("converts a Foundry (Tormenta20) actor", () => {
    const s = jsonToSheet({
      name: "Ayla",
      type: "character",
      system: {
        atributos: { for: { value: 1 }, des: { value: 3 } },
        attributes: { pv: { value: 12, max: 18 }, pm: { value: 4, max: 4 }, defesa: { value: 16 } },
        pericias: { furt: { treinado: true, atributo: "des", outros: 0 } },
      },
      items: [
        { name: "Ladino", type: "classe", system: { niveis: 3 } },
        { name: "Espada curta", type: "arma", system: { dano: "1d6", criticoM: 19, criticoX: 2 } },
        { name: "Ataque Furtivo", type: "poder", system: { description: { value: "<p>+1d6</p>" } } },
      ],
    })!;
    expect(s).toMatchObject({ system: "t20", name: "Ayla", level: 3, className: "Ladino", defense: 16 });
    expect(s.pv).toEqual({ current: 12, max: 18 });
    expect(s.attacks[0]).toMatchObject({ name: "Espada curta", damage: "1d6", critical: "19/x2" });
    expect(s.abilities[0]).toMatchObject({ name: "Ataque Furtivo", description: "+1d6" });
    expect(s.skills[0]).toMatchObject({ name: "Furtividade", grade: "Treinado" });
  });

  it("accepts a FichaMaker export and rejects unknown JSON", () => {
    expect(jsonToSheet({ system: "ordem", name: "X", attributes: { AGI: 2 } })?.attributes["AGI"]).toBe(2);
    expect(jsonToSheet({ foo: 1 })).toBeNull();
  });
});
