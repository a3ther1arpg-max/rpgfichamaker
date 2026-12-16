import { describe, expect, it } from "vitest";
import { keywordsOf } from "@/lib/search.server";

describe("keywordsOf", () => {
  it("drops filler words and keeps the important ones", () => {
    expect(keywordsOf("O que o livro fala sobre o ritual Armadura de Sangue?")).toEqual(["ritual", "armadura", "sangue"]);
  });
  it("puts explicit keywords first and removes duplicates", () => {
    expect(keywordsOf("custo do ritual", ["Armadura de Sangue", "ritual"])).toEqual(["armadura de sangue", "ritual", "custo"]);
  });
});
