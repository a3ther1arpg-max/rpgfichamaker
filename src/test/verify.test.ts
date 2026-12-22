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

describe("answer verification ignores descriptive headings", () => {
  it("keeps entity names, skips headings", () => {
    const names = claimedNames(
      `1. Como funciona o bloqueio\n2. Regras de combate\n**Dedicação** dá +1 no limite.\n3. Presença Poderosa: soma a Presença`,
    );
    expect(names).toContain("Dedicação");
    expect(names).toContain("Presença Poderosa");
    expect(names).not.toContain("Como funciona o bloqueio");
    expect(names).not.toContain("Regras de combate");
  });
});

describe("emphasis is not a name", () => {
  it("ignores bold emphasis phrases", () => {
    const names = claimedNames(
      "**Sem Transcender, sem rituais**. Use **Arma Atroz** e **Golpe de Sorte**. **Não pode** fazer isso.",
    );
    expect(names).toEqual(["Arma Atroz", "Golpe de Sorte"]);
  });
});
