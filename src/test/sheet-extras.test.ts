import { describe, expect, it } from "vitest";
import { ritualModes } from "@/lib/ordem/ritual-modes";
import { syncProgression } from "@/lib/ordem/automation";
import { attackForWeapon, gearKind, isConsumable } from "@/lib/ordem/item-mods";
import { normalizeSheet, validateSheet, type Sheet } from "@/lib/sheets";

const base = (patch: Partial<Sheet>): Sheet =>
  normalizeSheet({
    system: "ordem",
    kind: "character",
    name: "T",
    level: 10,
    className: "Ocultista",
    attributes: { AGI: 1, FOR: 1, INT: 2, PRE: 3, VIG: 1 },
    pv: { current: 10, max: 10 },
    defense: 11,
    skills: [],
    abilities: [],
    rituals: [],
    attacks: [],
    inventory: [],
    ...patch,
  });

describe("ritualModes", () => {
  it("reads modes from imported text", () => {
    const m = ritualModes({
      name: "Cicatrização",
      description:
        "Dados — Normal: 3d8+3 · Discente: 5d8+5 · Verdadeiro: 7d8+7\nO alvo recupera 3d8+3 PV.\nDiscente (+2 PE): aumenta a cura para 5d8+5 PV. Requer 2º círculo.\nVerdadeiro (+9 PE): aumenta a cura para 7d8+7 PV.",
    });
    expect(m.map((x) => [x.key, x.damage, x.extra])).toEqual([
      ["normal", "3d8+3", 0],
      ["discente", "5d8+5", 2],
      ["verdadeiro", "7d8+7", 9],
    ]);
  });
  it("only shows the modes that exist", () => {
    expect(
      ritualModes({ name: "X", damage: "2d6", discente: { cost: 2, damage: "3d6" } }).map(
        (m) => m.key,
      ),
    ).toEqual(["normal", "discente"]);
    expect(ritualModes({ name: "Y", description: "Sem dados." })).toHaveLength(1);
    expect(ritualModes({ name: "Y", description: "Sem dados." })[0]!.damage).toBeUndefined();
  });
});

describe("syncProgression", () => {
  it("swaps the origin power when the origin changes", () => {
    const first = base({ origin: "Acadêmico" });
    const a = { ...first, ...syncProgression(first) };
    expect(a.abilities.some((x) => x.name === "Saber é Poder")).toBe(true);
    const b0 = { ...a, origin: "Atleta" };
    const b = { ...b0, ...syncProgression(b0) };
    expect(b.abilities.some((x) => x.name === "Saber é Poder")).toBe(false);
    expect(b.abilities.filter((x) => x.tag === "Origem")).toHaveLength(1);
  });
  it("gives the Grimório item with Grimório Ritualístico", () => {
    const s = base({ trail: "Graduado", level: 40 });
    const out = syncProgression(s)!;
    expect(out.inventory?.some((it) => it.grimoire)).toBe(true);
  });
});

describe("consumables and warnings", () => {
  it("detects consumables by name", () => {
    expect(isConsumable({ name: "Granada de fragmentação" })).toBe(true);
    expect(isConsumable({ name: "Cicatrizante" })).toBe(true);
    expect(isConsumable({ name: "Katana" })).toBe(false);
    expect(isConsumable({ name: "Katana", consumable: true })).toBe(true);
    expect(isConsumable({ name: "Granada incendiária", consumable: false })).toBe(false);
  });
  it("does not complain about extra trained skills", () => {
    const s = base({
      skills: [
        "Ocultismo",
        "Vontade",
        "Ciências",
        "Investigação",
        "Atletismo",
        "Luta",
        "Pontaria",
        "Furtividade",
        "Tática",
        "Religião",
      ].map((name) => ({ name, grade: "Treinado", bonus: 5 })),
    });
    const { issues } = validateSheet(s, { autoFix: false });
    expect(issues.some((i) => /perícias treinadas/.test(i.message))).toBe(false);
  });
});

describe("gear", () => {
  it("recognizes weapons, shields and protections", () => {
    expect(gearKind({ name: "Cajado", category: "Categoria 0" })).toBe("Arma");
    expect(gearKind({ name: "Escudo" })).toBe("Proteção");
    expect(gearKind({ name: "Colete à prova de balas" })).toBe("Proteção");
    expect(gearKind({ name: "Espada Longa Amaldiçoada" })).toBe("Arma");
    expect(gearKind({ name: "Lanterna tática" })).toBe(null);
    expect(gearKind({ name: "Mochila militar", category: "Geral" })).toBe(null);
  });
  it("builds the attack from the book", () => {
    expect(attackForWeapon("Acha")).toMatchObject({ test: "Luta", damage: "1d12", critical: "x3" });
    expect(attackForWeapon("Pistola")).toMatchObject({ test: "Pontaria", damage: "1d12" });
  });
});

describe("Ordem attribute budget", () => {
  it("one attribute at 0 still totals 9 at NEX 5%", async () => {
    const { validateSheet, normalizeSheet } = await import("@/lib/sheets");
    const s = normalizeSheet({
      system: "ordem",
      kind: "character",
      name: "x",
      className: "Combatente",
      level: 5,
      attributes: { AGI: 0, FOR: 3, INT: 1, PRE: 2, VIG: 3 },
    });
    const { issues } = validateSheet(s, { autoFix: false });
    expect(issues.some((i) => /Atributos somam/.test(i.message))).toBe(false);
  });
});

describe("attack formulas and paranormal rules", () => {
  it("rewrites prose attacks as formulas", async () => {
    const { cleanAttack } = await import("@/lib/sheets");
    expect(
      cleanAttack({
        name: "Gadanho",
        test: "2d20+10 (Luta Veterano) +2 (Arma Atroz) = 2d20+12",
        damage: "3d4+8 corte (3d4+3 base +5 Ataque Especial), crítico x5 com Destruidor",
        critical: "Margem 19-20, multiplicador x5",
      }),
    ).toEqual({ test: "Luta", damage: "3d4+8", critical: "19/x5" });
    expect(cleanAttack({ name: "Faca", test: "Luta", damage: "1d4", critical: "19" })).toEqual({
      test: "Luta",
      damage: "1d4",
      critical: "19",
    });
  });
  it("paranormal powers need Transcender; a fighter's rituals need Aprender Ritual", async () => {
    const { normalizeSheet, validateSheet } = await import("@/lib/sheets");
    const s = normalizeSheet({
      system: "ordem",
      kind: "character",
      name: "x",
      className: "Combatente",
      level: 35,
      attributes: { AGI: 1, FOR: 3, INT: 1, PRE: 2, VIG: 3 },
      abilities: [{ name: "Sangue de Ferro" }],
      rituals: [{ name: "Arma Atroz", circle: 1 }],
    });
    const msgs = validateSheet(s)
      .issues.filter((i) => i.level === "erro")
      .map((i) => i.message);
    expect(msgs.some((m) => /Transcender/.test(m))).toBe(true);
    expect(msgs.some((m) => /Aprender Ritual/.test(m))).toBe(true);
  });
});
