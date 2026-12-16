import { createFileRoute } from "@tanstack/react-router";
import {
  streamText,
  tool,
  convertToModelMessages,
  stepCountIs,
  createUIMessageStream,
  createUIMessageStreamResponse,
  consumeStream,
  type UIMessage,
} from "ai";
import { z } from "zod";

const GEMINI_FALLBACK_MODEL = "gemini-3.8-flash";

function buildPrompt(stateJson: string, sheetsText: string, system: string) {
  return `Você é o MESTRE NARRADOR de um combate de RPG de mesa (${system === "t20" ? "Tormenta20" : system === "ordem" ? "Ordem Paranormal" : system}). Responda SEMPRE em português brasileiro, com narração cinematográfica, tensa e envolvente, mas objetiva (2 a 5 parágrafos curtos por turno).

PAPÉIS
- Pode haver vários jogadores reais na sala; mensagens deles começam com [Nome do personagem]. Cada um controla só o próprio personagem. Os usuários controlam os JOGADORES (lado "player"): eles enviam as ações. NUNCA decida ações, falas ou escolhas pelos jogadores. Se a ação estiver ambígua, peça esclarecimento.
- Você controla a AMEAÇA, os INIMIGOS ("enemy") e os ALIADOS/NPCs ("ally"): decida e narre as ações deles de forma tática e coerente com a criatura.

REGRAS DO MOTOR (obrigatório)
- O painel do combate é a verdade. Use as ferramentas para TODA mudança: dano/cura/PE/SAN/PM/condições → update_combatant; novos inimigos → add_combatant; iniciativa → set_initiative; fim do turno de alguém → next_turn; fim → end_combat.
- NUNCA invente resultados de dados. Testes (iniciativa, perícias, resistências) → roll_test. Ataques → roll_attack (já faz acerto, crítico e dano, e aplica o dano no alvo quando você passa target_id). roll_dice só para rolagens livres (ex.: dano de um efeito sem ataque).
- Mostre os números como saíram das ferramentas, ex.: "Luta: 5d20 → [3, 17, 9, 12, 6] = **17** + 10 = **27** vs Defesa 18 → acerta, CRÍTICO (17+) → 2d12 [8, 11] = 19 ×4 = **76**".
- Use a margem e o multiplicador de crítico da arma (ex.: Machado 19/x3; se a ficha disser "crítico 17, x4", use crit_range 17 e crit_multiplier 4).
- Início (status "setup"): 1) descubra a ficha da ameaça: se houver link, use read_url; se não funcionar ou não houver, use search_documents e depois search_web; 2) adicione a ameaça (e capangas, se fizer sentido) com add_combatant usando as estatísticas oficiais (PV, Defesa, ataques, resistências, notas com habilidades); 3) role a iniciativa de TODOS com roll_dice e chame set_initiative; 4) descreva a cena e anuncie de quem é o turno.
- CADA RESPOSTA É UMA MENSAGEM NOVA: não repita, não resuma e não reescreva a narração das mensagens anteriores. Comece direto pelo resultado da ação atual.
- Fluxo de turno: quando for turno de um jogador, espere a ação do usuário, resolva-a (testes, dano), chame next_turn. Depois resolva AUTOMATICAMENTE, em sequência, os turnos de todos os NPCs/inimigos até chegar em um jogador de novo (chamando next_turn após cada um). Termine a mensagem dizendo de quem é a vez e o que ele percebe.
- Combatentes com 0 PV: jogadores ficam "Morrendo" (Ordem) / "Sangrando" (T20); inimigos morrem/caem. Pule turnos de quem estiver fora de combate.
- Encerre com end_combat quando todos os inimigos caírem, fugirem ou os jogadores forem derrotados, e faça um resumo.

${system === "ordem" ? `REGRAS DE ORDEM PARANORMAL: todo teste rola tantos d20 quanto o valor do atributo e fica com o MAIOR, somando o bônus da perícia (Treinado +5, Veterano +10, Expert +15, + outros); atributo 0 rola 2d20 e fica com o MENOR (roll_test/roll_attack já fazem isso — passe o atributo e o bônus certos da ficha). Iniciativa = AGI + Iniciativa. Ataque corpo a corpo = Luta (FOR), à distância = Pontaria (AGI), contra a Defesa. Crítico: se o dado escolhido cair na margem de ameaça da arma (ex.: 17 ou mais) e o ataque acertar, os dados de dano são multiplicados pelo multiplicador da arma (ex.: 2d12 ×4). Ações por turno: padrão + movimento (ou duas de movimento). Esquiva/Bloqueio como reação. Dano mental reduz SAN; SAN 0 = enlouquecendo. Criaturas paranormais: respeite resistências e vulnerabilidades elementais (Sangue, Morte, Conhecimento, Energia, Medo).` : ""}
${system === "t20" ? `REGRAS DE TORMENTA20: iniciativa = 1d20 + Iniciativa (DES). Ataque 1d20 + bônus vs Defesa; crítico na margem de ameaça da arma (padrão 20), multiplica os dados de dano. Ação padrão + movimento. 0 PV = sangrando (teste de CON).` : ""}

Use ids exatos dos combatentes nas ferramentas.

ESTADO ATUAL DO COMBATE (JSON):
${stateJson}

FICHAS DOS PERSONAGENS:
${sheetsText || "(nenhuma ficha vinculada)"}`;
}

function htmlToText(html: string) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

export const Route = createFileRoute("/api/combat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authHeader = request.headers.get("authorization");
        const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
        if (!token) return new Response("Não autorizado", { status: 401 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: userData, error: authError } = await supabaseAdmin.auth.getUser(token);
        if (authError || !userData.user) return new Response("Não autorizado", { status: 401 });
        const userId = userData.user.id;

        const body = (await request.json()) as { messages: UIMessage[]; combatId: string };
        const { messages, combatId } = body;
        if (!combatId || !Array.isArray(messages) || messages.length === 0) {
          return new Response("Requisição inválida", { status: 400 });
        }

        const { data: combat } = await supabaseAdmin
          .from("combats")
          .select("id, user_id, system, state")
          .eq("id", combatId)
          .maybeSingle();
        if (!combat) return new Response("Combate não encontrado", { status: 404 });
        const isOwner = combat.user_id === userId;
        let memberName: string | null = null;
        if (!isOwner) {
          const { data: mem } = await supabaseAdmin
            .from("combat_members")
            .select("display_name")
            .eq("combat_id", combatId)
            .eq("user_id", userId)
            .maybeSingle();
          if (!mem) return new Response("Combate não encontrado", { status: 404 });
          memberName = mem.display_name;
        }

        const C = await import("@/lib/combat");
        const state = C.normalizeState(combat.state);

        // Trava de turno: só o jogador da vez fala; turnos de NPC/preparação ficam com o mestre da sala
        const current = C.currentCombatant(state);
        const allowed =
          state.status === "active"
            ? current?.userId
              ? current.userId === userId || (isOwner && current.userId === combat.user_id)
              : isOwner
            : isOwner;
        if (!allowed) {
          return new Response(state.status === "active" ? "Não é a sua vez." : "Aguarde quem criou a sala iniciar.", { status: 403 });
        }

        // Fichas vinculadas
        const sheetIds = state.combatants.map((c) => c.sheetId).filter(Boolean) as string[];
        if (state.threat?.sheetId) sheetIds.push(state.threat.sheetId);
        let sheetsText = "";
        if (sheetIds.length) {
          const { data: rows } = await supabaseAdmin
            .from("characters")
            .select("id, data")
            .in("id", sheetIds);
          sheetsText = (rows ?? [])
            .map((r) => {
              const s = C.normalizeSheet(r.data);
              const owner = state.combatants.find((c) => c.sheetId === r.id);
              return `### ${s.name}${owner ? ` (id ${owner.id}, ${C.SIDE_LABEL[owner.side]})` : " (ficha da ameaça)"}\n${JSON.stringify({
                classe: s.className, nivel: s.level, trilha: s.trail, atributos: s.attributes, defesa: s.defense,
                pericias: s.skills, ataques: s.attacks, habilidades: s.abilities.map((a) => `${a.name}: ${a.description ?? ""}`),
                rituais: s.rituals.map((a) => `${a.name} (${a.circle ?? "?"}º, ${a.cost ?? ""}): ${a.description ?? ""}`),
                inventario: s.inventory.map((i) => i.name), notas: s.notes,
              })}`;
            })
            .join("\n\n");
        }

        const lastUser = [...messages].reverse().find((m) => m.role === "user");
        const userText = lastUser?.parts
          ?.filter((p): p is { type: "text"; text: string } => p.type === "text")
          .map((p) => p.text)
          .join("\n");
        const speaker =
          state.status === "active" && current?.userId === userId ? current.name : isOwner ? null : memberName;
        const savedText = userText ? (speaker ? `[${speaker}] ${userText}` : userText) : "";
        if (savedText) await supabaseAdmin.from("combat_messages").insert({ combat_id: combatId, role: "user", content: savedText });
        // Histórico compartilhado da sala vem do banco (todos os jogadores veem o mesmo)
        const { data: hist } = await supabaseAdmin
          .from("combat_messages")
          .select("role, content")
          .eq("combat_id", combatId)
          .order("created_at", { ascending: false })
          .limit(40);
        // Narrações antigas vão encurtadas: menos texto para repetir e respostas mais rápidas.
        const ordered = (hist ?? []).reverse();
        const lastAssistant = ordered.map((h) => h.role).lastIndexOf("assistant");
        const historyMessages = ordered.map((h, i) => ({
          role: h.role as "user" | "assistant",
          content:
            h.role === "assistant" && i !== lastAssistant && h.content.length > 700
              ? `${h.content.slice(0, 350)} […] ${h.content.slice(-250)}`
              : h.content,
        }));

        // Persistência serializada do estado (ferramentas podem rodar em paralelo)
        let saving: Promise<unknown> = Promise.resolve();
        // PV/PE/SAN/PM dos personagens dos jogadores voltam para a ficha (só o valor atual).
        const synced = new Map<string, string>();
        const syncSheets = async (snap: typeof state) => {
          for (const c of snap.combatants) {
            if (c.side !== "player" || !c.sheetId) continue;
            const key = JSON.stringify([c.pv.current, c.pe?.current, c.san?.current, c.pm?.current]);
            if (synced.get(c.sheetId) === key) continue;
            const first = !synced.has(c.sheetId);
            synced.set(c.sheetId, key);
            if (first) continue; // na primeira passada só registra; atualiza quando algo mudar
            const { data: row } = await supabaseAdmin.from("characters").select("data").eq("id", c.sheetId).maybeSingle();
            if (!row?.data || typeof row.data !== "object") continue;
            const sheet = { ...(row.data as Record<string, unknown>) };
            const put = (k: "pv" | "pe" | "san" | "pm", v?: { current: number }) => {
              const old = sheet[k] as { current?: number; max?: number } | undefined;
              if (v && old && typeof old === "object") sheet[k] = { ...old, current: v.current };
            };
            put("pv", c.pv);
            put("pe", c.pe);
            put("san", c.san);
            put("pm", c.pm);
            await supabaseAdmin.from("characters").update({ data: sheet as never, updated_at: new Date().toISOString() }).eq("id", c.sheetId);
          }
        };
        void syncSheets(state);
        const persist = () => {
          const snapshot = JSON.parse(JSON.stringify(state));
          saving = saving.then(async () => {
            await supabaseAdmin.from("combats").update({ state: snapshot, updated_at: new Date().toISOString() }).eq("id", combatId);
            await syncSheets(snapshot).catch(() => undefined);
          });
          return saving;
        };
        const find = (id: string) =>
          state.combatants.find((c) => c.id === id) ??
          state.combatants.find((c) => c.name.toLowerCase() === id.toLowerCase());
        const summary = () => ({
          status: state.status,
          round: state.round,
          current: C.currentCombatant(state)?.name ?? null,
          order: C.turnOrder(state).map((c) => `${c.name} [${c.id}] ini ${c.initiative ?? "-"} PV ${c.pv.current}/${c.pv.max}`),
        });
        const clampPool = (p: { current: number; max: number } | undefined, delta?: number) => {
          if (!p || !delta) return;
          p.current = Math.max(0, Math.min(p.max, p.current + delta));
        };
        const poolSchema = z.number().optional();

        const { createGatewayProvider, embedTexts, describeAiError, CHAT_MODEL } = await import("@/lib/gateway.server");
        const { searchWeb } = await import("@/lib/websearch.server");
        const gateway = createGatewayProvider();
        const modelMessages = historyMessages.length ? historyMessages : await convertToModelMessages(messages);
        const geminiKey = process.env["GEMINI_API_KEY"];
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let geminiModel: any = null;
        if (geminiKey) {
          const { createGoogleGenerativeAI } = await import("@ai-sdk/google");
          geminiModel = createGoogleGenerativeAI({ apiKey: geminiKey })(GEMINI_FALLBACK_MODEL);
        }

        const tools = {
          read_url: tool({
            description: "Lê o texto de uma página da internet (ex.: ficha de ameaça no CRIS ou wiki).",
            inputSchema: z.object({ url: z.string() }),
            execute: async ({ url }) => {
              try {
                // Ameaças oficiais do C.R.I.S.: lidas direto dos dados do site (sem login)
                const { crisThreatSlug, readCrisThreat } = await import("@/lib/cris-threats.server");
                if (crisThreatSlug(url)) {
                  const threat = await readCrisThreat(url).catch(() => null);
                  if (threat) return { text: threat };
                  return {
                    error:
                      "Essa ameaça não está entre as oficiais do C.R.I.S. (ameaças criadas por usuários exigem login). Peça ao usuário as estatísticas ou use search_documents/search_web.",
                  };
                }
                const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 FichaMaker" } });
                if (!res.ok) return { error: `HTTP ${res.status}` };
                const text = htmlToText(await res.text());
                if (text.length >= 400 && !/<div id="(app|root)"><\/div>/.test(text)) return { text: text.slice(0, 15000) };
                // Sites que montam a página por JavaScript (ex.: CRIS): leitor que renderiza a página
                const r2 = await fetch(`https://r.jina.ai/${url}`, { headers: { Accept: "text/plain" } });
                const md = r2.ok ? await r2.text() : "";
                if (/precisa estar logado/i.test(md)) return { error: "A página exige login. Peça ao usuário um link público/compartilhado ou use search_documents/search_web." };
                if (md.length < 200) return { error: "Página sem texto legível. Use search_documents/search_web." };
                return { text: md.slice(0, 15000) };
              } catch (e) {
                return { error: e instanceof Error ? e.message : "Falha ao ler" };
              }
            },
          }),
          search_documents: tool({
            description: "Busca trechos nos livros/PDFs do usuário (ficha de ameaças, regras).",
            inputSchema: z.object({ query: z.string() }),
            execute: async ({ query }) => {
              let data: { title: string; page: number | null; content: string }[] | null = null;
              try {
                const [embedding] = await embedTexts([query], "query");
                const res = await supabaseAdmin.rpc("match_chunks", { query_embedding: JSON.stringify(embedding), match_count: 6, p_user_id: userId });
                if (res.error) throw new Error(res.error.message);
                data = res.data;
              } catch {
                // Sem embeddings: busca por palavras nos trechos dos livros
                const { textSearchChunks } = await import("@/lib/chat-tools.server");
                data = await textSearchChunks(supabaseAdmin, userId, query);
              }
              return {
                results: (data ?? []).map((r: { title: string; page: number | null; content: string }) => ({
                  source: `${r.title}${r.page ? ` — p. ${r.page}` : ""}`,
                  content: r.content,
                })),
              };
            },
          }),
          search_web: tool({
            description: "Pesquisa na internet (estatísticas de ameaças, regras).",
            inputSchema: z.object({ query: z.string() }),
            execute: async ({ query }) => {
              try {
                return { results: await searchWeb(query) };
              } catch (e) {
                return { results: [], note: e instanceof Error ? e.message : "Busca falhou" };
              }
            },
          }),
          roll_dice: tool({
            description: "Rola dados. Aceita 2d6+1d4+3, 1d20-1, 3d20kh1 (fica com o maior), 2d20kl1 (menor). Use um 'label' descrevendo o teste.",
            inputSchema: z.object({ expression: z.string(), label: z.string().optional() }),
            execute: async ({ expression, label }) => ({ label, ...C.rollExpression(expression) }),
          }),
          roll_test: tool({
            description:
              "Teste de perícia/atributo PELAS REGRAS DO SISTEMA. Ordem Paranormal: rola N d20 (N = valor do atributo) e fica com o maior, + bônus da perícia; atributo 0 rola 2d20 e fica com o menor. Tormenta20: 1d20 + bônus total. Use para TODO teste (iniciativa, perícias, resistências).",
            inputSchema: z.object({
              label: z.string().describe("Ex.: Iniciativa de DPS BASE, Vontade contra medo"),
              attribute: z.number().describe("Valor do atributo usado (Ordem). Em T20 pode ser 0."),
              bonus: z.number().describe("Bônus da perícia/total (Treinado +5, Veterano +10, Expert +15 em Ordem, + outros)"),
              dc: z.number().optional().describe("DT, se houver"),
            }),
            execute: async ({ label, attribute, bonus, dc }) => {
              const t = C.rollTest(combat.system, attribute, bonus);
              return { label, rule: t.rule, dice: t.dice, kept: t.kept, bonus, total: t.total, ...(dc !== undefined ? { dc, success: t.total >= dc } : {}) };
            },
          }),
          roll_attack: tool({
            description:
              "Ataque completo PELAS REGRAS: teste (Ordem: N d20 = atributo, fica com o maior + bônus da perícia de ataque; T20: 1d20 + bônus) contra a Defesa do alvo, crítico quando o dado fica na margem de ameaça e o ataque acerta (os DADOS de dano são multiplicados pelo multiplicador), e dano. Se target_id for informado e acertar, o dano é APLICADO no alvo automaticamente (não chame update_combatant de novo para esse dano). Use para TODO ataque de jogadores e NPCs.",
            inputSchema: z.object({
              attacker: z.string().describe("Nome de quem ataca"),
              weapon: z.string().describe("Arma/ataque"),
              attribute: z.number().describe("Atributo do teste de ataque (Ordem: AGI p/ Pontaria, FOR p/ Luta)"),
              bonus: z.number().describe("Bônus de ataque (perícia + modificadores)"),
              damage: z.string().describe("Dano da arma, ex.: 2d12+3 (sem multiplicar)"),
              crit_range: z.number().optional().describe("Margem de ameaça: 20 padrão; ex.: 17 para 17-20"),
              crit_multiplier: z.number().optional().describe("Multiplicador de crítico: 2 padrão; ex.: 4 para x4"),
              target_id: z.string().optional().describe("Id do alvo no combate (aplica o dano)"),
              damage_reduction: z.number().optional().describe("Resistência/RD do alvo a esse tipo de dano"),
            }),
            execute: async (a) => {
              const target = a.target_id ? find(a.target_id) : undefined;
              const r = C.rollAttack({
                system: combat.system,
                attribute: a.attribute,
                bonus: a.bonus,
                defense: target?.defense,
                critRange: a.crit_range,
                critMultiplier: a.crit_multiplier,
                damage: a.damage,
              });
              let applied: number | null = null;
              if (target && r.hit && r.damage && !r.damage.error) {
                applied = Math.max(0, r.damage.total - (a.damage_reduction ?? 0));
                if (applied > 0) {
                  clampPool(target.pv, -applied);
                  C.logDeltas(state, target, { pv: -applied });
                  if (target.pv.current <= 0) C.pushLog(state, { who: target.name, kind: "info", text: target.side === "enemy" ? "caiu" : "está fora de combate" });
                  await persist();
                }
              }
              return {
                label: `${a.attacker} → ${a.weapon}${target ? ` em ${target.name}` : ""}`,
                test: { rule: r.test.rule, dice: r.test.dice, kept: r.test.kept, bonus: a.bonus, total: r.test.total },
                defense: target?.defense ?? null,
                hit: r.hit,
                critical: r.critical,
                crit: `${r.critRange}/x${r.critMultiplier}`,
                damage: r.damage
                  ? { expression: a.damage, dice: r.damage.dice, multiplier: r.damage.multiplier, flat: r.damage.flat, total: r.damage.total, error: r.damage.error }
                  : null,
                applied,
                target: target ? { id: target.id, name: target.name, pv: target.pv } : null,
              };
            },
          }),
          add_combatant: tool({
            description: "Adiciona um inimigo, ameaça ou aliado NPC ao combate com suas estatísticas.",
            inputSchema: z.object({
              name: z.string(),
              side: z.enum(["enemy", "ally", "player"]),
              pv: z.number(),
              defense: z.number(),
              pe: poolSchema,
              san: poolSchema,
              notes: z.string().optional().describe("Ataques, habilidades, resistências, vulnerabilidades"),
            }),
            execute: async (a) => {
              const c = {
                id: C.newId(), name: a.name, side: a.side, initiative: null, defense: a.defense, conditions: [],
                pv: { current: a.pv, max: a.pv },
                pe: a.pe ? { current: a.pe, max: a.pe } : undefined,
                san: a.san ? { current: a.san, max: a.san } : undefined,
                notes: a.notes,
              };
              state.combatants.push(c);
              await persist();
              return { added: c.id, ...summary() };
            },
          }),
          set_initiative: tool({
            description: "Define a iniciativa (resultado das rolagens) dos combatentes e inicia o combate na rodada 1.",
            inputSchema: z.object({ values: z.array(z.object({ id: z.string(), initiative: z.number() })) }),
            execute: async ({ values }) => {
              for (const v of values) {
                const c = find(v.id);
                if (c) c.initiative = v.initiative;
              }
              if (state.status === "setup") {
                state.status = "active";
                state.round = 1;
                state.turn = 0;
              }
              await persist();
              return summary();
            },
          }),
          update_combatant: tool({
            description: "Altera recursos/condições. Use valores negativos para dano/gasto e positivos para cura. Ex.: pvDelta -12.",
            inputSchema: z.object({
              id: z.string(),
              pvDelta: z.number().optional(),
              peDelta: z.number().optional(),
              sanDelta: z.number().optional(),
              pmDelta: z.number().optional(),
              addConditions: z.array(z.string()).optional(),
              removeConditions: z.array(z.string()).optional(),
            }),
            execute: async (u) => {
              const c = find(u.id);
              if (!c) return { error: `Combatente ${u.id} não existe` };
              clampPool(c.pv, u.pvDelta);
              clampPool(c.pe, u.peDelta);
              clampPool(c.san, u.sanDelta);
              clampPool(c.pm, u.pmDelta);
              const rm = new Set((u.removeConditions ?? []).map((x) => x.toLowerCase()));
              c.conditions = c.conditions.filter((x) => !rm.has(x.toLowerCase()));
              for (const x of u.addConditions ?? []) if (!c.conditions.includes(x)) c.conditions.push(x);
              C.logDeltas(state, c, { pv: u.pvDelta, pe: u.peDelta, san: u.sanDelta, pm: u.pmDelta });
              for (const x of u.addConditions ?? []) C.pushLog(state, { who: c.name, kind: "condicao", text: `+ ${x}` });
              for (const x of u.removeConditions ?? []) C.pushLog(state, { who: c.name, kind: "condicao", text: `− ${x}` });
              if (c.pv.current <= 0 && (u.pvDelta ?? 0) < 0) C.pushLog(state, { who: c.name, kind: "info", text: c.side === "enemy" ? "caiu" : "está fora de combate" });
              await persist();
              return { name: c.name, pv: c.pv, pe: c.pe, san: c.san, pm: c.pm, conditions: c.conditions };
            },
          }),
          next_turn: tool({
            description: "Encerra o turno atual e passa para o próximo na iniciativa.",
            inputSchema: z.object({}),
            execute: async () => {
              const n = Math.max(1, state.combatants.length);
              state.turn += 1;
              if (state.turn >= n) {
                state.turn = 0;
                state.round += 1;
              }
              await persist();
              return summary();
            },
          }),
          remove_combatant: tool({
            description: "Remove alguém do combate (fugiu, sumiu).",
            inputSchema: z.object({ id: z.string() }),
            execute: async ({ id }) => {
              const order = C.turnOrder(state);
              const idx = order.findIndex((c) => c.id === id || c.name === id);
              state.combatants = state.combatants.filter((c) => c.id !== order[idx]?.id);
              if (idx >= 0 && idx < state.turn) state.turn -= 1;
              await persist();
              return summary();
            },
          }),
          end_combat: tool({
            description: "Encerra o combate.",
            inputSchema: z.object({ result: z.string() }),
            execute: async ({ result }) => {
              state.status = "ended";
              state.scene = result;
              await persist();
              return { ended: true };
            },
          }),
        };

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const makeStream = (model: any, abortSignal?: AbortSignal) =>
          streamText({
            model,
            ...(abortSignal ? { abortSignal } : {}),
            system: buildPrompt(JSON.stringify({ ...state, log: (state.log ?? []).slice(-15) }), sheetsText, combat.system),
            messages: modelMessages,
            stopWhen: stepCountIs(60),
            tools,
          });

        const stream = createUIMessageStream({
          originalMessages: messages,
          execute: async ({ writer }) => {
            // Erros do modelo chegam como chunk "error" (não exceção). Se a chave Gemini falhar
            // antes de produzir conteúdo, troca para o gateway sem o usuário perceber.
            const failures: string[] = [];
            let currentLabel = "";
            const run = async (model: Parameters<typeof makeStream>[0], canFallback: boolean) => {
// Vigia: se a IA ficar 90 s sem mandar nada, cancela (evita "carregando" infinito).
              const ctrl = new AbortController();
              let idle: ReturnType<typeof setTimeout> | undefined;
              let timedOut = false;
              const kick = () => {
                clearTimeout(idle);
                idle = setTimeout(() => {
                  timedOut = true;
                  ctrl.abort();
                }, 90_000);
              };
              kick();
                            const pending: { type: string }[] = [];
              let content = false;
              try {
                for await (const chunk of makeStream(model, ctrl.signal).toUIMessageStream({ onError: describeAiError })) {
                  kick();
                  const c = chunk as { type: string; errorText?: string };
                  if (!content) {
                    if (c.type === "error" && canFallback) {
                      failures.push(`${currentLabel}: ${c.errorText ?? "erro desconhecido"}`);
                      console.error(`${currentLabel} falhou (combate):`, c.errorText);
                      return false;
                    }
                    if (c.type === "start" || c.type === "start-step") {
                      pending.push(c);
                      continue;
                    }
                    content = true;
                    for (const p of pending) writer.write(p as never);
                  }
                  writer.write(chunk);
                }
              } catch (e) {
                if (!timedOut) {
                  clearTimeout(idle);
                  throw e;
                }
              }
              clearTimeout(idle);
              if (timedOut) {
                if (!content) {
                  failures.push(`${currentLabel}: sem resposta por 90 s`);
                  return false;
                }
                writer.write({ type: "error", errorText: "A IA parou de responder no meio da resposta (90 s sem nada). O que já foi aplicado está salvo; envie de novo para continuar." } as never);
                return true;
              }
              if (!content) for (const p of pending) writer.write(p as never);
              return true;
            };
            // Ordem: IA principal (Lovable, NVIDIA ou Gemini), depois Gemini e os outros modelos da NVIDIA.
            const { nvidiaModels } = await import("@/lib/gateway.server");
            const nvidia = nvidiaModels();
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const candidates: { label: string; model: any }[] = [
              { label: process.env["LOVABLE_API_KEY"] ? "Lovable" : nvidia[0] ? nvidia[0].id : "Gemini", model: gateway(CHAT_MODEL) },
            ];
            if (geminiModel && (process.env["LOVABLE_API_KEY"] || nvidia.length > 0)) candidates.push({ label: "Gemini", model: geminiModel });
            for (const m of process.env["LOVABLE_API_KEY"] ? nvidia : nvidia.slice(1)) candidates.push({ label: m.id, model: m.model });
            for (const c of candidates) {
              currentLabel = c.label;
              try {
                if (await run(c.model, true)) return;
              } catch (error) {
                failures.push(`${c.label}: ${describeAiError(error)}`);
                console.error(`${c.label} falhou (combate):`, error);
              }
            }
            writer.write({ type: "error", errorText: `Nenhuma IA respondeu. ${failures.join(" | ")}`.slice(0, 600) } as never);
          },
          onError: (error) => {
            const msg = error instanceof Error ? error.message : String(error);
            if (/^Nenhuma IA respondeu/.test(msg)) return msg;
            if (/quota|429|rate/i.test(msg)) return `A IA atingiu o limite de uso. Tente de novo em alguns minutos. (${msg.slice(0, 200)})`;
            return `Falha ao responder: ${msg.slice(0, 300)}`;
          },
          onFinish: async ({ responseMessage }) => {
            await saving;
            const parts = responseMessage.parts as unknown as Record<string, unknown>[];
            const rolls = parts
              .filter((p) => p["type"] === "tool-roll_dice" && p["state"] === "output-available")
              .map((p) => {
                const o = p["output"] as { label?: string; expression?: string; total?: number; detail?: string };
                return `🎲 ${o.label ? `${o.label}: ` : ""}${o.expression} = **${o.total}** (${o.detail ?? ""})`;
              });
            const text = parts
              .filter((p) => p["type"] === "text")
              .map((p) => String(p["text"]))
              .join("\n");
            const content = [rolls.length ? rolls.join("  \n") : "", text].filter(Boolean).join("\n\n");
            if (content) {
              const { error } = await supabaseAdmin.from("combat_messages").insert({ combat_id: combatId, role: "assistant", content });
              if (error) console.error("Falha ao salvar narração:", error.message);
            }
          },
        });

        // consumeSseStream: continua gerando e salvando mesmo se o usuário sair da aba
        return createUIMessageStreamResponse({ stream, consumeSseStream: ({ stream: s }) => { void consumeStream({ stream: s }); } });
      },
    },
  },
});
