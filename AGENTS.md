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
- Modelos por tarefa (`aiCandidates` em `src/lib/gateway.server.ts`, tudo gratuito): "regras" (chat) usa Gemini primeiro (`GEMINI_MODEL`, padrão Flash) e Kimi/NVIDIA de reserva; "mestre" (combate) usa Kimi/NVIDIA primeiro e Gemini de reserva. Ordem trocável por `AI_ORDER_REGRAS` / `AI_ORDER_MESTRE`; a corrida entre modelos só com `AI_RACE=on`. Troca de modelo só se o anterior falhar antes do primeiro conteúdo.
- Respostas continuam no servidor se o usuário sair (consumeSseStream) e são salvas no onFinish; o chat busca a resposta no banco ao voltar.
- Biblioteca pública: `documents.visibility='public'` é legível por qualquer logado e entra no `match_chunks`; PDFs abrem via `getDocumentUrl` (assina com admin após checar acesso por RLS). Fichas com `public_token` aparecem em "Fichas públicas". Listas próprias filtram por user_id.
- Embeddings: 1024 dimensões (`EMBEDDING_DIMENSIONS` em `src/lib/gateway.server.ts`; coluna `vector(1024)`, função `match_chunks`). Com NVIDIA_API_KEY usa os modelos em `NVIDIA_EMBED_MODELS` (pula os desligados, 404/410); senão Gemini `gemini-embedding-2`. Trocar de modelo exige reindexar tudo (`supabase/reindexar.sql`).
- PDF: lido no navegador (`src/lib/pdf-ingest.ts (não usar sufixo .client: bloqueado no build do servidor)`, pdf.js em worker) porque livros de 100MB+ estouram a memória do servidor; o servidor (`src/lib/documents.functions.ts`) só recebe lotes de texto para embeddings e PDFs pequenos (pdf-lib) de páginas digitalizadas para OCR. Progresso em `documents.progress`.
- Fichas: modelo e regras em `src/lib/sheets.ts` (compartilhado cliente/servidor); a tool `create_character_sheet` valida/corrige e salva em `characters.data`. Citações e fichas de cada resposta ficam em `messages.sources` e voltam como `metadata` da mensagem.
- Busca web: DuckDuckGo HTML scraping em `src/lib/websearch.server.ts` (sem chave). Ponto de integração Tavily: substituir `searchWeb` lendo `process.env.TAVILY_API_KEY`.
- Server functions com auth usam `requireSupabaseAuth` (middleware gerado); `src/start.ts` já registra `attachSupabaseAuth`.
- Rotas autenticadas ficam sob o layout `src/routes/_app.tsx` (ssr: false, gate de sessão client-side).
- Mensagens pendentes da tela inicial passam via sessionStorage (`fichamaker:pending-message`) para a rota do tópico.

- Tempo real: `documents` e `characters` estão na publicação realtime; as telas assinam mudanças e invalidam a query.
- Fichas do chat: a tool `create_character_sheet` só grava quando `save=true` (usuário pediu); senão devolve `draft` e o cartão oferece "Salvar em Fichas".- Embeddings em fila: o navegador só salva trechos sem embedding; `src/routes/api/public/embed-queue.ts` gera embeddings (chave GEMINI_API_KEY primeiro, gateway de reserva — mesmo modelo gemini-embedding-2) via RPCs claim_pending_chunks/set_chunk_embeddings; pg_cron por minuto (header x-queue-token guardado em app_secrets) mantém rodando com a aba fechada. PDFs são lidos um por vez no navegador.

- Combate: estado em `combats.state` (modelo em `src/lib/combat.ts`); a IA altera só via ferramentas em `src/routes/api/combat.ts`, que persistem e o painel recebe por realtime — o painel é a fonte da verdade, não o texto.
- Combate multijogador: `combat_members` + `combats.invite_code`; acesso via `can_view_combat`; `/api/combat` trava pela vez (`Combatant.userId`) e usa o histórico do banco para todos verem o mesmo; sala/entrada/início em `src/lib/combat-room.functions.ts`.
- MCP: servidor em `src/lib/mcp/` (defineMcp, uma ferramenta por arquivo), protegido por OAuth do backend; ferramentas usam o token do usuário (RLS), nunca o admin. Consentimento em `src/routes/[.]lovable.oauth.consent.tsx`; `/auth?next=` devolve ao consentimento.
- Base de conhecimento: tabelas `kb_books`/`kb_sections`/`kb_entries` (+ histórico `kb_changes`) em `supabase/conhecimento.sql`; todo logado lê, só `app_admins` altera (RLS via `is_admin()`). Formato de importação `fichamaker-kb/1` em `src/lib/kb/format.ts`; área do admin em `/admin/conhecimento` (`src/lib/kb.functions.ts`, sempre com o token do usuário). Processamento local: `npm run kb:pages "<pasta dos PDFs>"` gera `kb-data/text/` (fora do git, texto dos livros), o Claude escreve `kb-data/json/*.json` com resumos nas próprias palavras + valores exatos + página, `npm run kb:check` valida e a importação é pela área do admin. O chat consulta a base antes dos PDFs (`src/lib/kb/search.server.ts`, ferramenta `search_knowledge`) e guarda o que foi enviado à IA em `messages.sources.evidence`.
- Livros ligados nas fichas: `Sheet.books` (slugs da base); o livro base vem do compêndio em código, os outros de `kbCatalog` (`src/lib/kb-catalog.functions.ts`, lê `kb_sources` com admin depois da autenticação). `src/lib/kb/catalog.ts` monta trilhas/origens dos suplementos e `syncProgression(s, extra)` as usa na automação; os seletores de poderes/rituais/itens têm o `BooksToggle` no topo.
- Motor do combate (determinístico, independe do modelo): `src/lib/combat.ts` tem posições (metros), ações do turno (`spendAction`), PE por turno (`spendPe`), efeitos com duração (`advanceTurn`) e RD por tipo (`rdAgainst`); `src/lib/ordem/attack-profile.ts` calcula o ataque pela ficha (usado na ficha e no servidor). Em `/api/combat`, `roll_attack` e `use_ability` conferem a ficha e devolvem `blocked` com o motivo; `end_combat` grava `state.summary` (a sessão é o combate).
- Campanha: `campaigns.hide_players` (RLS esconde membros/fichas dos outros jogadores), bloco de notas `campaign_notes` e mapa mental `campaign_boards.data` (os dois só do mestre; `supabase/campanha-so-mestre.sql`; o mapa tem cartões, texto livre, áreas que só se arrastam pelo título e trava geral/por item) (React Flow em `src/components/campaign/MindMap.tsx`) e rolagens dos jogadores `campaign_rolls` (a ficha do dono envia via `src/lib/campaign-rolls.ts`; só o mestre lê). SQL em `supabase/campanha-notas-mapa.sql`.
