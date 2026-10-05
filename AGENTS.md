<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

# AGENTS.md

## Arquitetura
- Chat streaming: rota de servidor `src/routes/api/chat.ts` (não createServerFn) — precisa de stream; auth via bearer token verificado com supabaseAdmin.
- Modelo de chat: `google/gemini-3.8-flash` via Lovable AI Gateway (Chat Completions, provider `createOpenAICompatible` name "lovable") — o usuário pediu Gemini explicitamente.
- Embeddings: `google/gemini-embedding-2` com 1536 dimensões; coluna `document_chunks.embedding vector(1536)` e função `match_chunks`. Não mudar dimensões sem re-embedar tudo.
- PDF: extração com `unpdf` em `src/lib/rag.server.ts` (compatível com Worker); OCR de PDFs digitalizados não implementado — documentos sem texto selecionável falham com mensagem clara.
- Busca web: DuckDuckGo HTML scraping em `src/lib/websearch.server.ts` (sem chave). Ponto de integração Tavily: substituir `searchWeb` lendo `process.env.TAVILY_API_KEY`.
- Server functions com auth usam `requireSupabaseAuth` (middleware gerado); `src/start.ts` já registra `attachSupabaseAuth`.
- Rotas autenticadas ficam sob o layout `src/routes/_app.tsx` (ssr: false, gate de sessão client-side).
- Mensagens pendentes da tela inicial passam via sessionStorage (`fichamaker:pending-message`) para a rota do tópico.
