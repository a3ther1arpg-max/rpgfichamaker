// Confere os arquivos gerados localmente em kb-data/json (se existirem) antes de importar.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateKbFile } from "@/lib/kb/format";

const dir = "kb-data/json";
const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")) : [];

describe.skipIf(files.length === 0)("kb-data files", () => {
  for (const f of files)
    it(f, () => {
      const r = validateKbFile(JSON.parse(readFileSync(join(dir, f), "utf8")));
      if (!r.ok) throw new Error(r.errors.join("\n"));
      if (r.warnings.length) console.warn(`${f}:\n  ${r.warnings.join("\n  ")}`);
      expect(r.file.entries.length).toBeGreaterThan(0);
    });
});
