# FichaMaker — Roadmap

MVP aprovado: chat com IA em tópicos + upload de documentos (RAG) + busca web desde o início.

## Em andamento
- [ ] Design system: preto + bordô/carmesim, UI em pt-BR
- [ ] Auth (email/senha + Google)
- [ ] Schema: profiles, projects, documents, document_chunks (pgvector), threads, messages, characters
- [ ] Storage bucket privado para PDFs
- [ ] Chat em tópicos com rotas dedicadas (/chat/$threadId), streaming, histórico no banco
- [ ] Server fn de chat: google/gemini-3.8-flash via AI Gateway, tools search_documents + search_web
- [ ] Pipeline PDF: upload → extração de texto (unpdf) → chunking → embeddings (google/gemini-embedding-2) → pgvector
- [ ] Busca web server-side (DuckDuckGo, sem chave; ponto de integração Tavily documentado)

## Depois do MVP
- [ ] Gerador de fichas/NPCs com validação e ficha visual editável
- [ ] Projetos/campanhas com escopo de documentos e memória
- [ ] Visibilidade de documentos (público/GM/secreto)
- [ ] Modos de uso (CHARACTER, NPC, GM, LORE...)
- [ ] Exportação de fichas (PDF/PNG/JSON)
- [ ] Citações clicáveis com visualizador de trecho
