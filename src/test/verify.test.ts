import { describe, expect, it } from "vitest";
import { claimedNames, verificationNote } from "@/lib/kb/verify.server";

describe("answer verification", () => {
  it("picks the names the answer presents as book content", () => {
    const text = `No **Ordem Paranormal RPG**, o limite de PE...
1. Amuleto de Foco
**O que faz:** Este item permite...
2. Anel de Energia
3. Modificação: "Bateria Externa"
**Emulsificante Químico** O medicamento ganha um efeito adicional.`;
    const names = claimedNames(text);
    expect(names).toContain("Amuleto de Foco");
    expect(names).toContain("Anel de Energia");
    expect(names).toContain("Bateria Externa");
    expect(names).toContain("Emulsificante Químico");
    expect(names).not.toContain("Ordem Paranormal RPG");
    expect(names).not.toContain("O que faz");
  });
  it("writes a warning note", () => {
    expect(verificationNote(["Anel de Energia"])).toMatch(/não confirmada/);
  });
});
