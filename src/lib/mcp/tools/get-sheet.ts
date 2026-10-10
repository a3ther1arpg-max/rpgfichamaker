import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "get_sheet",
  title: "Ver ficha",
  description: "Retorna a ficha completa (atributos, perícias, ataques, inventário) pelo id.",
  inputSchema: { id: z.string().uuid().describe("Id da ficha, vindo de list_sheets.") },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ id }, ctx) => {
    const supabase = supabaseForUser(ctx);
    const { data, error } = await supabase.from("characters").select("id, name, system, kind, data").eq("id", id).maybeSingle();
    if (error) throw new ToolError(error.message);
    if (!data) throw new ToolError("Ficha não encontrada.");
    return { content: [{ type: "text", text: JSON.stringify(data) }] };
  },
});
