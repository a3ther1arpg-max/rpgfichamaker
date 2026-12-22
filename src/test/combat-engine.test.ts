import { describe, expect, it } from "vitest";
import {
  advanceTurn,
  distance,
  freshUse,
  rangeBand,
  rdAgainst,
  spendAction,
  spendPe,
  type Combatant,
  type CombatState,
} from "@/lib/combat";
import { attackProfile, rangeMeters } from "@/lib/ordem/attack-profile";
import { normalizeSheet } from "@/lib/sheets";

const cb = (o: Partial<Combatant>): Combatant => ({
  id: o.name ?? "x",
  name: "x",
  side: "enemy",
  initiative: 10,
  pv: { current: 10, max: 10 },
  defense: 10,
  conditions: [],
  ...o,
});

describe("combat engine", () => {
  it("distance and range bands", () => {
    const a = cb({ name: "a", pos: { x: 0, y: 0 } });
    const b = cb({ name: "b", pos: { x: 6, y: 8 } });
    expect(distance(a, b)).toBe(10);
    expect(rangeBand(1.5)).toBe("corpo a corpo");
    expect(rangeBand(10)).toBe("médio");
    expect(rangeMeters("Curto")).toBe(9);
    expect(rangeMeters(undefined)).toBe(1.5);
  });
  it("damage resistance by type", () => {
    const c = cb({
      rd: [
        { value: 5, type: "Balístico" },
        { value: 2, type: "todos" },
      ],
    });
    expect(rdAgainst(c, "balístico")).toBe(5);
    expect(rdAgainst(c, "corte")).toBe(2);
  });
  it("action economy: one standard, move, one reaction", () => {
    const c = cb({ used: freshUse() });
    expect(spendAction(c, "padrão")).toBeNull();
    expect(spendAction(c, "padrão")).toMatch(/já usou a ação padrão/);
    expect(spendAction(c, "movimento")).toBeNull();
    expect(spendAction(c, "movimento")).toMatch(/movimento/);
    expect(spendAction(c, "reação")).toBeNull();
    expect(spendAction(c, "reação")).toMatch(/reação/);
    const d = cb({ used: freshUse() });
    expect(spendAction(d, "movimento")).toBeNull();
    expect(spendAction(d, "completa")).toMatch(/completa/);
  });
  it("PE: available and per-turn limit", () => {
    const c = cb({ pe: { current: 3, max: 5 }, peLimit: 2, used: freshUse() });
    expect(spendPe(c, 4)).toMatch(/tem 3 PE/);
    expect(spendPe(c, 2)).toBeNull();
    expect(c.pe!.current).toBe(1);
    expect(spendPe(c, 1)).toMatch(/2 PE por turno/);
  });
  it("advancing the turn resets actions, ticks effects and skips fallen enemies", () => {
    const state: CombatState = {
      status: "active",
      round: 1,
      turn: 0,
      combatants: [
        cb({ name: "A", initiative: 30, side: "player" }),
        cb({ name: "B", initiative: 20, pv: { current: 0, max: 10 } }),
        cb({
          name: "C",
          initiative: 10,
          effects: [{ name: "Armadura de Sangue", rounds: 1 }],
          conditions: ["Armadura de Sangue"],
          used: { standard: true, move: true, reactions: 1, pe: 2 },
        }),
      ],
    };
    const r = advanceTurn(state);
    expect(r.skipped).toEqual(["B"]);
    const c = state.combatants[2]!;
    expect(state.turn).toBe(2);
    expect(c.used).toEqual(freshUse());
    expect(r.ended).toEqual(["Armadura de Sangue"]);
    expect(c.conditions).toEqual([]);
  });
});

describe("attack profile from the sheet", () => {
  it("skill dice, bonuses, crit and damage come from the sheet", () => {
    const s = normalizeSheet({
      system: "ordem",
      kind: "character",
      name: "x",
      className: "Combatente",
      level: 5,
      attributes: { AGI: 1, FOR: 4, INT: 1, PRE: 1, VIG: 2 },
      skills: [{ name: "Luta", attribute: "FOR", grade: "Treinado", bonus: 5 }],
      attacks: [
        {
          name: "Machado",
          test: "Luta",
          damage: "1d8",
          critical: "20/x3",
          attackBonus: 2,
          damageAttr: "FOR",
          damageBonus: 1,
        },
      ],
    });
    const p = attackProfile(s, s.attacks[0]!);
    expect(p).toMatchObject({
      label: "Luta",
      attribute: 4,
      bonus: 7,
      dice: "1d8",
      fixed: "5",
      critRange: 20,
      critMultiplier: 3,
      rangeMeters: 1.5,
    });
  });
});
