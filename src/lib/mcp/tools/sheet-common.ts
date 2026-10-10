import { normalizeSheet, validateSheet, type Issue, type Sheet } from "../../sheets";

/** Normaliza e valida; retorna a ficha pronta para salvar e os problemas encontrados. */
export function prepareSheet(raw: unknown, applyRules: boolean): { sheet: Sheet; issues: Issue[]; errors: Issue[] } {
  const normalized = normalizeSheet(raw);
  const { sheet, issues } = validateSheet(normalized, { autoFix: applyRules });
  return { sheet, issues, errors: issues.filter((i) => i.level === "erro") };
}

export function fail(message: string, extra: Record<string, unknown> = {}) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify({ ok: false, message, ...extra }) }],
    structuredContent: { ok: false, message, ...extra },
    isError: true,
  };
}

export function ok(payload: Record<string, unknown>) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify({ ok: true, ...payload }) }],
    structuredContent: { ok: true, ...payload },
  };
}
