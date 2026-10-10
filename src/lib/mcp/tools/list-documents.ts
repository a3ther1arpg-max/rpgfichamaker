import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "list_documents",
  title: "Listar livros",
  description: "Lista os livros e documentos do usuário na Biblioteca, com status de processamento.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    const supabase = supabaseForUser(ctx);
    const { data, error } = await supabase
      .from("documents")
      .select("id, title, status, visibility, created_at")
      .eq("user_id", ctx.getUserId() ?? "")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new ToolError(error.message);
    const documents = (data ?? []).map((d) => ({
      id: String(d.id), title: String(d.title), status: String(d.status), visibility: String(d.visibility), created_at: String(d.created_at),
    }));
    return { content: [{ type: "text", text: JSON.stringify(documents) }], structuredContent: { documents } };
  },
});
