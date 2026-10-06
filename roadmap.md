# FichaMaker — Roadmap

MVP: chat com IA em tópicos + upload de documentos (RAG) + busca web. UI pt-BR, tema preto/bordô.

## Concluído
- [x] Design system preto + bordô/carmesim (fontes Cinzel/Inter)
- [x] Auth: email/senha + Google (conta obrigatória)
- [x] Schema: profiles, threads, messages, documents, document_chunks (pgvector), characters
- [x] Bucket privado de documentos com políticas por usuário
- [x] Chat em tópicos com rotas dedicadas (/chat/$threadId), streaming, histórico no banco
- [x] Agente Gemini com tools: search_documents (RAG), search_web, roll_dice
- [x] Pipeline PDF no navegador (pdf.js) → lotes paralelos de embeddings → pgvector; suporta livros grandes; botão Enviar, Reprocessar/Retomar, excluir, barra de progresso
- [x] Biblioteca com upload de PDF (máx 1GB), categoria e sistema
- [x] Busca web server-side (DuckDuckGo; ponto de integração Tavily em websearch.server.ts)

## Verificação pendente (precisa de conta real)
- [x] Upload + leitura + OCR testados logado
- [ ] Reprocessar os 2 livros grandes do usuário (precisa da aba dele aberta)

## Depois do MVP
- [x] Gerador de fichas/NPCs via IA com validação (Ordem/T20) + ficha visual editável (/fichas)
- [x] Exportação de fichas em PDF + link público
- [x] Biblioteca pública e fichas públicas; livros e fichas agrupados por sistema
- [x] IA usa a chave Gemini do usuário; respostas continuam fora da aba
- [ ] Projetos/campanhas com escopo de documentos e memória
- [ ] Visibilidade de documentos (público/GM/secreto) — coluna já existe, falta enforcement no RAG
- [x] Documentos compartilháveis entre usuários (botão Público/Privado)
- [x] OCR para PDFs digitalizados (Gemini multimodal, até 400 páginas digitalizadas por arquivo)
- [x] Atualização em tempo real da Biblioteca e das Fichas
- [x] Excluir fichas; fichas do chat salvas só quando pedido (ou pelo botão "Salvar em Fichas")
- [ ] Modos de uso (CHARACTER, NPC, GM, LORE...)
- [x] Citações clicáveis com visualizador de trecho e abertura do PDF na página
- [ ] Combate multijogador: convite por link, sala de espera (cada jogador escolhe sua ficha), iniciar → iniciativa; chat só libera na vez do jogador; IA joga NPCs/ameaça
