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
  version: "0.2.0",
  instructions:
    "Ferramentas do FichaMaker (RPG de mesa): listar, ler, criar, corrigir (update_sheet mescla alterações sem recriar) e excluir fichas do usuário; listar livros da Biblioteca e combates. Antes de excluir, peça confirmação ao usuário.",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
    requireOAuthClientClaim: true,
  }),
  tools: [listSheets, getSheet, createSheet, updateSheet, deleteSheet, listDocuments, listCombats],
});
