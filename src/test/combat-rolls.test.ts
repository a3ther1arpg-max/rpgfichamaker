import { describe, expect, it } from "vitest";
import { rollAttack, rollDamage, rollTest } from "@/lib/combat";

describe("combat rolls", () => {
  it("Ordem test rolls attribute d20 and keeps the highest", () => {
    for (let i = 0; i < 100; i++) {
      const r = rollTest("ordem", 5, 10);
      expect(r.dice).toHaveLength(5);
      expect(r.kept).toBe(Math.max(...r.dice));
      expect(r.total).toBe(r.kept + 10);
    }
  });
  it("Ordem test with attribute 0 rolls 2d20 and keeps the lowest", () => {
    const r = rollTest("ordem", 0, 0);
    expect(r.dice).toHaveLength(2);
    expect(r.kept).toBe(Math.min(...r.dice));
  });
  it("critical rolls the damage dice multiplied (not the flat bonus)", () => {
    const r = rollDamage("2d12+3", 4);
    expect(r.dice).toHaveLength(8);
    expect(r.total).toBe(r.diceTotal + 3);
    expect(r.total).toBeGreaterThanOrEqual(2 * 4 + 3);
    expect(r.total).toBeLessThanOrEqual(24 * 4 + 3);
  });
  it("attack crits when the kept die is in the threat range and it hits", () => {
    let crits = 0;
    for (let i = 0; i < 300; i++) {
      const a = rollAttack({ system: "ordem", attribute: 5, bonus: 10, defense: 15, critRange: 17, critMultiplier: 4, damage: "2d12" });
      expect(a.hit).toBe(a.test.total >= 15);
      expect(a.critical).toBe(a.test.kept >= 17 && a.hit === true);
      if (a.critical) {
        crits++;
        expect(a.damage!.multiplier).toBe(4);
        expect(a.damage!.dice).toHaveLength(8);
        expect(a.damage!.total).toBe(a.damage!.diceTotal);
      }
      if (!a.hit) expect(a.damage).toBeNull();
    }
    expect(crits).toBeGreaterThan(0);
  });
});
