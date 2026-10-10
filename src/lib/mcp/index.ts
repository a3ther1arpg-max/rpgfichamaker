import { auth, defineMcp } from "@lovable.dev/mcp-js";
import listSheets from "./tools/list-sheets";
import getSheet from "./tools/get-sheet";
import listDocuments from "./tools/list-documents";
import listCombats from "./tools/list-combats";

const projectRef = import.meta.env["VITE_SUPABASE_PROJECT_ID"] ?? "project-ref-unset";

export default defineMcp({
  name: "vozes-do-projeto",
  title: "Vozes Do Projeto",
  version: "0.1.0",
  instructions:
    "Ferramentas do FichaMaker (RPG de mesa): listar e ler as fichas de personagem do usuário, listar os livros da Biblioteca e os combates.",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
    requireOAuthClientClaim: true,
  }),
  tools: [listSheets, getSheet, listDocuments, listCombats],
});
