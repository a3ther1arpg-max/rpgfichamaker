import { describe, expect, it } from "vitest";
import { KB_FORMAT, kbDedupeKey, kbIncomplete, validateKbFile } from "@/lib/kb/format";
import { kbCategoriesFor, kbTerms } from "@/lib/kb/search.server";

const file = (entries: unknown[]) => ({
  format: KB_FORMAT,
  book: { slug: "arquivos-secretos-03", title: "Arquivos Secretos 3", kind: "suplemento" },
  sections: [{ title: "Itens", page_start: 100, page_end: 115 }],
  entries,
});

describe("knowledge base format", () => {
  it("accepts a valid file and keeps exact values", () => {
    const r = validateKbFile(
      file([
        {
          category: "item",
          subcategory: "Item operacional",
          name: "Paçoca",
          page: 112,
          item_category: 0,
          spaces: 0.5,
          effect: "Uma vez por dia, ao comer: recupera 1d8+1 PV, PE e SAN (a critério do mestre).",
        },
      ]),
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.file.entries[0]!.effect).toContain("1d8+1");
      expect(r.warnings).toEqual([]);
    }
  });
  it("rejects unknown categories and a wrong format tag", () => {
    expect(validateKbFile(file([{ category: "foo", name: "x" }])).ok).toBe(false);
    expect(validateKbFile({ ...file([]), format: "outro" }).ok).toBe(false);
  });
  it("warns about duplicates, missing page and incomplete fields", () => {
    const r = validateKbFile(
      file([
        {
          category: "arma",
          name: "Faca",
          page: 50,
          damage: "1d4",
          critical: "19",
          item_category: 0,
          spaces: 1,
        },
        {
          category: "arma",
          name: "faca",
          page: 50,
          damage: "1d4",
          critical: "19",
          item_category: 0,
          spaces: 1,
        },
        { category: "ritual", name: "Luz" },
      ]),
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.warnings.some((w) => /repete/.test(w))).toBe(true);
      expect(r.warnings.some((w) => /sem página/.test(w))).toBe(true);
      expect(r.warnings.some((w) => /Luz" sem element/.test(w))).toBe(true);
    }
  });
  it("missing marks a field as known absent, not incomplete", () => {
    expect(kbIncomplete({ category: "poder", name: "X", missing: ["effect"] })).toEqual([]);
    expect(kbIncomplete({ category: "poder", name: "X" })).toEqual(["effect"]);
  });
  it("dedupe key ignores accents and case", () => {
    expect(kbDedupeKey("b", "item", "Paçoca")).toBe(kbDedupeKey("b", "item", "PACOCA"));
  });
});

describe("knowledge search terms", () => {
  it("expands rule synonyms and keeps short rule acronyms", () => {
    const t = kbTerms("quais itens restauravam PE?");
    expect(t).toContain("recupera");
    expect(t).toContain("pe");
    expect(t).not.toContain("quais");
  });
  it("guesses categories from the question", () => {
    expect(kbCategoriesFor("quais itens restauram PE")).toContain("item");
    expect(kbCategoriesFor("rituais de sangue")).toEqual(["ritual"]);
    expect(kbCategoriesFor("o que é NEX")).toEqual([]);
  });
});

describe("item category in the question", () => {
  it("reads arabic and roman numerals", async () => {
    const { itemCategoryIn } = await import("@/lib/kb/search.server");
    expect(itemCategoryIn("Quais melhores armas categoria 1?")).toBe(1);
    expect(itemCategoryIn("itens de categoria II")).toBe(2);
    expect(itemCategoryIn("arma cat. 0")).toBe(0);
    expect(itemCategoryIn("qual a categoria de um ritual")).toBeNull();
  });
});
