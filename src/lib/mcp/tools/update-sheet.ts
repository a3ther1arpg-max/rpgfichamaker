import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";
import { fail, ok, prepareSheet } from "./sheet-common";

export default defineTool({
  name: "update_sheet",
  title: "Atualizar ficha",
  description:
    "Atualiza uma ficha existente do usuário pelo id. 'changes' é mesclado sobre os dados atuais (campos omitidos são mantidos; listas como skills/inventory são substituídas inteiras, então envie a lista completa). Valida antes de salvar; erros bloqueiam o salvamento, a não ser que allow_errors=true.",
  inputSchema: {
    id: z.string().uuid().describe("Id da ficha, vindo de list_sheets."),
    changes: z.record(z.string(), z.unknown()).describe("Campos a alterar, no formato de get_sheet.data."),
    apply_rules: z.boolean().optional().describe("Corrigir automaticamente PV/PE/SAN/PM pelas regras (padrão false)."),
    allow_errors: z.boolean().optional().describe("Salvar mesmo com erros de validação (padrão false)."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ id, changes, apply_rules, allow_errors }, ctx) => {
    const userId = ctx.getUserId();
    if (!ctx.isAuthenticated() || !userId) return fail("Não autenticado.");
    const supabase = supabaseForUser(ctx);
    const { data: row, error: readErr } = await supabase
      .from("characters")
      .select("id, data, system, kind, name")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();
    if (readErr) return fail(readErr.message);
    if (!row) return fail("Ficha não encontrada ou não pertence a você.");
    const current = (row.data && typeof row.data === "object" ? row.data : {}) as Record<string, unknown>;
    const merged = { system: row.system, kind: row.kind, name: row.name, ...current, ...changes };
    const { sheet, issues, errors } = prepareSheet(merged, apply_rules ?? false);
    if (errors.length && !allow_errors) return fail("A ficha tem erros de validação; nada foi salvo.", { issues });
    const { data, error } = await supabase
      .from("characters")
      .update({ name: sheet.name, system: sheet.system, kind: sheet.kind, data: sheet, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", userId)
      .select("id, name, system, kind")
      .maybeSingle();
    if (error) return fail(error.message);
    if (!data) return fail("Não foi possível salvar a ficha.");
    return ok({ sheet: { ...data, data: sheet }, issues });
  },
});
