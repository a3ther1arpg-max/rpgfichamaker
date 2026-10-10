import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "list_sheets",
  title: "Listar fichas",
  description: "Lista as fichas de personagem, NPC e criatura do usuário conectado.",
  inputSchema: {
    system: z.enum(["ordem", "t20", "outro"]).optional().describe("Filtrar por sistema."),
    limit: z.number().int().min(1).max(100).optional().describe("Máximo de fichas (padrão 50)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ system, limit }, ctx) => {
    const supabase = supabaseForUser(ctx);
    let q = supabase
      .from("characters")
      .select("id, name, system, kind, updated_at")
      .eq("user_id", ctx.getUserId() ?? "")
      .order("updated_at", { ascending: false })
      .limit(limit ?? 50);
    if (system) q = q.eq("system", system);
    const { data, error } = await q;
    if (error) throw new ToolError(error.message);
    const sheets = (data ?? []).map((r) => ({
      id: String(r.id), name: String(r.name), system: String(r.system), kind: String(r.kind), updated_at: String(r.updated_at),
    }));
    return { content: [{ type: "text", text: JSON.stringify(sheets) }], structuredContent: { sheets } };
  },
});
