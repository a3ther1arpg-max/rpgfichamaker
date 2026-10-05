# FichaMaker — Roadmap

MVP: chat com IA em tópicos + upload de documentos (RAG) + busca web. UI pt-BR, tema preto/bordô.

## Concluído
- [x] Design system preto + bordô/carmesim (fontes Cinzel/Inter)
- [x] Auth: email/senha + Google (conta obrigatória)
- [x] Schema: profiles, threads, messages, documents, document_chunks (pgvector), characters
- [x] Bucket privado de documentos com políticas por usuário
- [x] Chat em tópicos com rotas dedicadas (/chat/$threadId), streaming, histórico no banco
- [x] Agente Gemini com tools: search_documents (RAG), search_web, roll_dice
- [x] Pipeline PDF: upload → extração (unpdf) → chunking → embeddings → pgvector
- [x] Biblioteca com upload de PDF (máx 1GB), categoria e sistema
- [x] Busca web server-side (DuckDuckGo; ponto de integração Tavily em websearch.server.ts)

## Verificação pendente (precisa de conta real)
- [ ] Testar fluxo completo logado: criar tópico, enviar mensagem, upload de PDF, resposta com RAG

## Depois do MVP
- [x] Gerador de fichas/NPCs via IA com validação (Ordem/T20) + ficha visual editável (/fichas)
- [ ] Exportação de fichas em PDF
- [ ] Projetos/campanhas com escopo de documentos e memória
- [ ] Visibilidade de documentos (público/GM/secreto) — coluna já existe, falta enforcement no RAG
- [ ] Documentos compartilháveis entre usuários (hoje são privados por usuário)
- [x] OCR para PDFs digitalizados (Gemini multimodal, até 120 páginas digitalizadas por arquivo)
- [ ] Modos de uso (CHARACTER, NPC, GM, LORE...)
- [x] Citações clicáveis com visualizador de trecho e abertura do PDF na página
