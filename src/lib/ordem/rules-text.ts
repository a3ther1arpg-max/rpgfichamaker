// Resumo das regras de criação de Ordem Paranormal para o prompt das IAs (conferido no livro básico).
import { CLASS_FEATURES, ORIGINS, TRAILS } from "./compendium";

export const OP_CLASS_SKILLS: Record<string, { fixed: string[]; choose: number; text: string }> = {
  Combatente: {
    fixed: [],
    choose: 3,
    text: "Luta OU Pontaria + Fortitude OU Reflexos + (1 + Intelecto) à escolha = 3 + INT",
  },
  Especialista: { fixed: [], choose: 7, text: "(7 + Intelecto) à escolha" },
  Ocultista: {
    fixed: ["Ocultismo", "Vontade"],
    choose: 5,
    text: "Ocultismo e Vontade + (3 + Intelecto) à escolha = 5 + INT",
  },
  Mundano: { fixed: [], choose: 1, text: "(1 + Intelecto) à escolha" },
  Sobrevivente: { fixed: [], choose: 1, text: "(1 + Intelecto) à escolha" },
};

export function ordemRulesText() {
  const origins = ORIGINS.map(
    (o) =>
      `${o.name} (${o.skills.length ? o.skills.join(" e ") : "2 à escolha do mestre"}; poder ${o.power.name})`,
  ).join("; ");
  const trails = Object.keys(CLASS_FEATURES)
    .map(
      (c) =>
        `${c}: ${TRAILS.filter((t) => t.className === c)
          .map((t) => `${t.name} [${t.powers.map((p) => `${p.nex}% ${p.name}`).join(", ")}]`)
          .join("; ")}`,
    )
    .join("\n");
  return `
REGRAS DE CRIAÇÃO — ORDEM PARANORMAL (livro básico; use estes números, não invente):
- Atributos: todos começam em 1; distribua 4 pontos; pode reduzir UM atributo a 0 para ganhar +1 ponto; máximo 3 na criação. +1 em NEX 20%, 50%, 80% e 95% (máximo 5).
- Classes (PV / PE / SAN iniciais e por NEX):
  Combatente: PV 20+VIG (+4+VIG por NEX), PE 2+PRE (+2+PRE), SAN 12 (+3). Proficiências: armas simples, táticas e proteções leves.
  Especialista: PV 16+VIG (+3+VIG), PE 3+PRE (+3+PRE), SAN 16 (+4). Proficiências: armas simples e proteções leves.
  Ocultista: PV 12+VIG (+2+VIG), PE 4+PRE (+4+PRE), SAN 20 (+5). Proficiências: armas simples.
- Perícias treinadas na criação = 2 da ORIGEM + as da CLASSE:
  Combatente: ${OP_CLASS_SKILLS["Combatente"]!.text}. Especialista: ${OP_CLASS_SKILLS["Especialista"]!.text}. Ocultista: ${OP_CLASS_SKILLS["Ocultista"]!.text}.
  Se a classe der uma perícia que a origem já deu, escolha outra (não se perde perícia). Exemplo: Especialista com INT 3 e origem Investigador = 2 + 10 = 12 perícias treinadas.
- Treinado +5, Veterano +10 (NEX 35%), Expert +15 (NEX 70%). Grau de Treinamento em NEX 35% e 70%: Combatente 2+INT perícias, Especialista 5+INT, Ocultista 3+INT (as do Ocultista: confira no livro).
- Trilha escolhida em NEX 10%; poderes da trilha em 10%, 40%, 65% e 99%. Poder de classe em 15%, 30%, 45%, 60%, 75%, 90%. Versatilidade em 50%.
- Limite de PE por turno = NEX/5 (5% = 1). DT de rituais = 10 + limite de PE + Presença. Defesa = 10 + AGI (+ proteções).
- Carga: 5 espaços por ponto de Força (Força 0 = 2); acima disso fica sobrecarregado (–5 em perícias com penalidade de carga, –3m de deslocamento); nunca passe do dobro.
- Patentes e itens por categoria (I/II/III/IV): Recruta 2/0/0/0 (crédito baixo), Operador 3/1/0/0 (médio), Agente especial 3/2/1/0 (médio), Oficial de operações 3/3/2/1 (alto), Agente de elite 3/3/3/2 (ilimitado). Itens de categoria 0 não contam. Na criação o agente é Recruta, salvo indicação do mestre.
- Proteção leve +5 Defesa (cat. I, 2 espaços), pesada +10 (cat. II, 5 espaços), escudo +2 (cat. I, 2 espaços).
- Origens: ${origins}.
- Trilhas por classe:
${trails}
- Antes de entregar uma ficha: refaça as contas (atributos, PV/PE/SAN, quantidade de perícias treinadas, poderes pelo NEX) e confira se a trilha é da classe escolhida. Chame create_character_sheet e corrija TODO "erro" e "aviso" que ela devolver antes de mostrar o resultado.`;
}
