import { auth, defineMcp } from "@lovable.dev/mcp-js";
import listSheets from "./tools/list-sheets";
import getSheet from "./tools/get-sheet";
import createSheet from "./tools/create-sheet";
import updateSheet from "./tools/update-sheet";
import deleteSheet from "./tools/delete-sheet";
import listDocuments from "./tools/list-documents";
import listCombats from "./tools/list-combats";

const projectRef = import.meta.env["VITE_SUPABASE_PROJECT_ID"] ?? "project-ref-unset";

export default defineMcp({
  name: "vozes-do-projeto",
  title: "Vozes Do Projeto",
  version: "0.2.1",
  instructions:
    "Ferramentas do FichaMaker (RPG de mesa) para assistentes como Claude e ChatGPT: listar, ler, criar, corrigir e excluir fichas do usuário conectado; listar livros da Biblioteca e combates. Para corrigir uma ficha existente, obtenha seu ID com list_sheets, consulte get_sheet e use update_sheet com somente os campos alterados, sem recriar a ficha. Listas alteradas devem ser enviadas completas. Leia os erros de validação e corrija-os antes de salvar; não use allow_errors sem autorização explícita do usuário. Antes de excluir, peça confirmação explícita ao usuário e envie confirm=true com o nome atual em confirm_name. Todas as operações respeitam a identidade e as permissões do usuário conectado.",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
    requireOAuthClientClaim: true,
  }),
  tools: [listSheets, getSheet, createSheet, updateSheet, deleteSheet, listDocuments, listCombats],
});
