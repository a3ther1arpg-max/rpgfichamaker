import { createFileRoute } from "@tanstack/react-router";
import { streamText, tool, convertToModelMessages, stepCountIs, type UIMessage } from "ai";
import { z } from "zod";

const SYSTEM_PROMPT = `Você é o FichaMaker, um assistente de IA especializado em RPG de mesa (tabletop RPG). Você responde SEMPRE em português brasileiro.

Você é um agente: use suas ferramentas ativamente antes de responder.
- Use search_documents para consultar os livros e documentos que o usuário enviou (regras, classes, habilidades, equipamentos, lore). Esta é a fonte de maior prioridade.
- Use search_web quando a informação não estiver nos documentos ou quando o usuário pedir algo de um sistema sem documentos enviados.
- Use roll_dice quando o usuário pedir rolagens de dados.

Hierarquia de fontes:
1. Documentos enviados pelo usuário (maior prioridade)
2. Regras oficiais
3. Fontes oficiais na internet
4. Fontes secundárias confiáveis
5. Seu conhecimento geral (menor prioridade — deixe claro quando usar)

Você é system-agnostic: suporta Ordem Paranormal, Tormenta20, D&D, Pathfinder e qualquer sistema. Identifique o sistema na mensagem do usuário (ex.: "NEX 50%" indica Ordem Paranormal; "nível 8" com raças como elfo indica D&D/Tormenta20).

Ao criar personagens, NPCs ou criaturas:
- Gere ficha completa: nome, conceito, aparência, personalidade, história, atributos, perícias, habilidades, poderes, equipamento, defesa, PV, recursos, ataques, fraquezas.
- Explique suas escolhas ("escolhi esta origem porque...").
- Valide a ficha: pré-requisitos, limites de nível/NEX, pontos disponíveis, incompatibilidades. Se encontrar erro, corrija e explique.
- Formate a ficha em markdown com seções claras.

Citações: sempre indique a origem das informações:
- [📖 Nome do Documento — p. X] para trechos dos PDFs do usuário
- [🌐 Fonte: nome do site] para buscas web
- Deixe claro quando algo é criação sua (homebrew).

Nunca finja que uma informação veio de um documento se não veio. Se as fontes conflitarem, avise o usuário e diga qual usou.`;

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Auth: verificar bearer token do usuário
        const authHeader = request.headers.get("authorization");
        const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
        if (!token) return new Response("Não autorizado", { status: 401 });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: userData, error: authError } = await supabaseAdmin.auth.getUser(token);
        if (authError || !userData.user) return new Response("Não autorizado", { status: 401 });
        const userId = userData.user.id;

        const body = (await request.json()) as { messages: UIMessage[]; threadId: string };
        const { messages, threadId } = body;
        if (!threadId || !Array.isArray(messages) || messages.length === 0) {
          return new Response("Requisição inválida", { status: 400 });
        }

        // Verificar posse do tópico
        const { data: thread } = await supabaseAdmin
          .from("threads")
          .select("id")
          .eq("id", threadId)
          .eq("user_id", userId)
          .maybeSingle();
        if (!thread) return new Response("Tópico não encontrado", { status: 404 });

        // Salvar a mensagem do usuário (última)
        const lastUserMessage = [...messages].reverse().find((m) => m.role === "user");
        const userText = lastUserMessage?.parts
          ?.filter((p): p is { type: "text"; text: string } => p.type === "text")
          .map((p) => p.text)
          .join("\n");
        if (lastUserMessage && userText) {
          await supabaseAdmin.from("messages").insert({
            thread_id: threadId,
            role: "user",
            content: userText,
          });
        }

        const { createGatewayProvider, embedTexts, CHAT_MODEL } = await import("@/lib/gateway.server");
        const { searchWeb } = await import("@/lib/websearch.server");
        const gateway = createGatewayProvider();
        const modelMessages = await convertToModelMessages(messages);

        const result = streamText({
          model: gateway(CHAT_MODEL),
          system: SYSTEM_PROMPT,
          messages: modelMessages,
          stopWhen: stepCountIs(8),
          tools: {
            search_documents: tool({
              description:
                "Busca trechos relevantes nos documentos/PDFs que o usuário enviou (livros de regras, suplementos, homebrew, lore). Use antes de responder perguntas sobre regras, classes, habilidades, equipamentos ou lore.",
              inputSchema: z.object({
                query: z.string().describe("O que buscar nos documentos, em linguagem natural"),
              }),
              execute: async ({ query }) => {
                const [embedding] = await embedTexts([query]);
                const { data, error } = await supabaseAdmin.rpc("match_chunks", {
                  query_embedding: JSON.stringify(embedding),
                  match_count: 6,
                  p_user_id: userId,
                });
                if (error) return { results: [], note: `Erro na busca: ${error.message}` };
                if (!data || data.length === 0) {
                  return { results: [], note: "Nenhum trecho relevante encontrado nos documentos do usuário." };
                }
                return {
                  results: data.map((r: { title: string; page: number | null; content: string; similarity: number }) => ({
                    source: `${r.title}${r.page ? ` — p. ${r.page}` : ""}`,
                    content: r.content,
                    similarity: Math.round(r.similarity * 100) / 100,
                  })),
                };
              },
            }),
            search_web: tool({
              description:
                "Pesquisa na internet por regras, classes, raças, criaturas, habilidades, equipamentos, lore e terminologia de RPG quando os documentos do usuário não têm a informação.",
              inputSchema: z.object({
                query: z.string().describe("Consulta de busca específica e contextual"),
              }),
              execute: async ({ query }) => {
                try {
                  const results = await searchWeb(query);
                  if (results.length === 0) return { results: [], note: "Nenhum resultado encontrado." };
                  return { results };
                } catch (error) {
                  return { results: [], note: error instanceof Error ? error.message : "Busca falhou" };
                }
              },
            }),
            roll_dice: tool({
              description: "Rola dados no formato XdY+Z (ex.: 2d6+3, 1d20).",
              inputSchema: z.object({
                expression: z.string().describe("Expressão de dados, ex.: 2d6+3"),
              }),
              execute: async ({ expression }) => {
                const match = expression.trim().match(/^(\d{1,2})d(\d{1,3})([+-]\d{1,3})?$/i);
                if (!match || !match[1] || !match[2]) return { error: "Expressão inválida. Use o formato XdY+Z, ex.: 2d6+3." };
                const count = parseInt(match[1], 10);
                const sides = parseInt(match[2], 10);
                const modifier = match[3] ? parseInt(match[3], 10) : 0;
                const rolls = Array.from({ length: count }, () => 1 + Math.floor(Math.random() * sides));
                const total = rolls.reduce((a, b) => a + b, 0) + modifier;
                return { expression, rolls, modifier, total };
              },
            }),
          },
        });

        return result.toUIMessageStreamResponse({
          originalMessages: messages,
          onFinish: async ({ responseMessage }) => {
            const text = responseMessage.parts
              .filter((p): p is { type: "text"; text: string } => p.type === "text")
              .map((p) => p.text)
              .join("\n");
            if (text) {
              const { error } = await supabaseAdmin.from("messages").insert({
                thread_id: threadId,
                role: "assistant",
                content: text,
              });
              if (error) console.error("Falha ao salvar resposta:", error.message);
              await supabaseAdmin
                .from("threads")
                .update({ updated_at: new Date().toISOString() })
                .eq("id", threadId);
            }
          },
        });
      },
    },
  },
});
