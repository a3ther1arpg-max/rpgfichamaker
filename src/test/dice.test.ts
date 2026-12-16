import { describe, expect, it } from "vitest";
import { rollExpression, rollOrdemTest } from "@/lib/dice";

describe("dice", () => {
  it("rolls expressions within range", () => {
    for (let i = 0; i < 50; i++) {
      const r = rollExpression("2d6+3", "x");
      expect(r.total).toBeGreaterThanOrEqual(5);
      expect(r.total).toBeLessThanOrEqual(15);
    }
    expect(rollExpression("1d8+1d6-1", "x").total).not.toBeNull();
    expect(rollExpression("abc", "x").total).toBeNull();
  });

  it("uses highest of N d20 (or lowest of 2 with attribute 0)", () => {
    for (let i = 0; i < 50; i++) {
      const r = rollOrdemTest("Luta", 3, 5);
      expect(r.total).toBeGreaterThanOrEqual(6);
      expect(r.total).toBeLessThanOrEqual(25);
      expect(rollOrdemTest("Luta", 0, 0).total).toBeLessThanOrEqual(20);
    }
  });
});
