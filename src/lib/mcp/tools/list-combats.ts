import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "list_combats",
  title: "Listar combates",
  description: "Lista os combates que o usuário criou ou participa, com status.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    const supabase = supabaseForUser(ctx);
    const { data, error } = await supabase
      .from("combats")
      .select("id, title, system, status, updated_at")
      .order("updated_at", { ascending: false })
      .limit(50);
    if (error) throw new ToolError(error.message);
    const combats = (data ?? []).map((c) => ({
      id: String(c.id), title: String(c.title), system: String(c.system), status: String(c.status), updated_at: String(c.updated_at),
    }));
    return { content: [{ type: "text", text: JSON.stringify(combats) }], structuredContent: { combats } };
  },
});
