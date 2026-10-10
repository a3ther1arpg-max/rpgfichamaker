import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";
import { fail, ok, prepareSheet } from "./sheet-common";

export default defineTool({
  name: "create_sheet",
  title: "Criar ficha",
  description:
    "Cria uma nova ficha para o usuário conectado. 'sheet' segue o formato de get_sheet (system, kind, name, level, className, attributes, pv, pe, san, pm, defense, skills, abilities, rituals, attacks, inventory...). Valida pelas regras do sistema; erros bloqueiam o salvamento, a não ser que allow_errors=true.",
  inputSchema: {
    sheet: z.record(z.string(), z.unknown()).describe("Dados da ficha no formato de get_sheet.data."),
    apply_rules: z.boolean().optional().describe("Corrigir automaticamente PV/PE/SAN/PM pelas regras (padrão true)."),
    allow_errors: z.boolean().optional().describe("Salvar mesmo com erros de validação (padrão false)."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async ({ sheet: raw, apply_rules, allow_errors }, ctx) => {
    const userId = ctx.getUserId();
    if (!ctx.isAuthenticated() || !userId) return fail("Não autenticado.");
    const { sheet, issues, errors } = prepareSheet(raw, apply_rules ?? true);
    if (errors.length && !allow_errors) return fail("A ficha tem erros de validação; nada foi salvo.", { issues });
    const supabase = supabaseForUser(ctx);
    const { data, error } = await supabase
      .from("characters")
      .insert({ user_id: userId, name: sheet.name, system: sheet.system, kind: sheet.kind, data: sheet })
      .select("id, name, system, kind")
      .single();
    if (error) return fail(error.message);
    return ok({ sheet: { ...data, data: sheet }, issues });
  },
});
