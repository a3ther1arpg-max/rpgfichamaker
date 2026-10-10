import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";
import { fail, ok } from "./sheet-common";

export default defineTool({
  name: "delete_sheet",
  title: "Excluir ficha",
  description:
    "Exclui permanentemente uma ficha do usuário. Peça confirmação ao usuário antes. Exige confirm=true e confirm_name igual ao nome atual da ficha.",
  inputSchema: {
    id: z.string().uuid().describe("Id da ficha."),
    confirm: z.boolean().describe("Precisa ser true, após o usuário confirmar a exclusão."),
    confirm_name: z.string().describe("Nome exato da ficha, para confirmar."),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ id, confirm, confirm_name }, ctx) => {
    const userId = ctx.getUserId();
    if (!ctx.isAuthenticated() || !userId) return fail("Não autenticado.");
    if (confirm !== true) return fail("Exclusão não confirmada (confirm deve ser true).");
    const supabase = supabaseForUser(ctx);
    const { data: row, error: readErr } = await supabase
      .from("characters")
      .select("id, name")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();
    if (readErr) return fail(readErr.message);
    if (!row) return fail("Ficha não encontrada ou não pertence a você.");
    if (confirm_name.trim() !== String(row.name).trim()) {
      return fail(`confirm_name não confere com o nome da ficha ("${row.name}").`);
    }
    const { data, error } = await supabase.from("characters").delete().eq("id", id).eq("user_id", userId).select("id");
    if (error) return fail(error.message);
    if (!data?.length) return fail("Não foi possível excluir a ficha.");
    return ok({ deleted: { id, name: row.name } });
  },
});
