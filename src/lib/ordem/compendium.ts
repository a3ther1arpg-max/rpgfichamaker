// Compêndio das regras básicas de Ordem Paranormal: origens, classes, trilhas e poderes.
// Os textos são resumos curtos das mecânicas, escritos para o site (consulte o livro para o texto completo).

import type { CompendiumPower, Origin, Trail } from "./types";

export const OP_CLASS_NAMES = ["Combatente", "Especialista", "Ocultista"] as const;

export const ORIGINS: Origin[] = [
  {
    name: "Acadêmico",
    skills: ["Ciências", "Investigação"],
    power: {
      name: "Saber é Poder",
      summary: "Em testes de Intelecto, gaste 2 PE para receber +5.",
    },
  },
  {
    name: "Agente de Saúde",
    skills: ["Intuição", "Medicina"],
    power: {
      name: "Técnica Medicinal",
      summary: "Ao curar alguém, some seu Intelecto aos PV curados.",
    },
  },
  {
    name: "Amnésico",
    skills: [],
    power: {
      name: "Vislumbres do Passado",
      summary:
        "Uma vez por sessão, teste de Intelecto (DT 10) para reconhecer pessoas ou lugares do passado; se passar, ganha 1d4 PE temporários. Perícias: duas à escolha do mestre.",
    },
  },
  {
    name: "Artista",
    skills: ["Artes", "Enganação"],
    power: {
      name: "Magnum Opus",
      summary:
        "Uma vez por missão, alguém em uma cena de interação reconhece sua obra: +5 em testes de Presença e perícias de Presença contra essa pessoa.",
    },
  },
  {
    name: "Atleta",
    skills: ["Acrobacia", "Atletismo"],
    power: {
      name: "110%",
      summary:
        "Em testes de perícia de Força ou Agilidade (exceto Luta e Pontaria), gaste 2 PE para receber +5.",
    },
  },
  {
    name: "Chef",
    skills: ["Fortitude", "Profissão"],
    power: {
      name: "Ingrediente Secreto",
      summary:
        "No interlúdio, ao se alimentar, você e quem comer junto recebem o benefício de dois pratos.",
    },
  },
  {
    name: "Criminoso",
    skills: ["Crime", "Furtividade"],
    power: {
      name: "O Crime Compensa",
      summary:
        "Ao fim da missão, guarde um item encontrado; na próxima, ele não conta no limite de itens por patente.",
    },
  },
  {
    name: "Cultista Arrependido",
    skills: ["Ocultismo", "Religião"],
    power: {
      name: "Traços do Outro Lado",
      summary: "Recebe um poder paranormal à escolha, mas começa com metade da Sanidade da classe.",
    },
  },
  {
    name: "Desgarrado",
    skills: ["Fortitude", "Sobrevivência"],
    power: {
      name: "Calejado",
      summary: "+1 PV para cada 5% de NEX.",
      mods: [{ target: "pvMax", value: 1, scaling: "perNex" }],
    },
  },
  {
    name: "Engenheiro",
    skills: ["Profissão", "Tecnologia"],
    power: {
      name: "Ferramenta Favorita",
      summary: "Um item à escolha (exceto armas) conta como uma categoria abaixo.",
    },
  },
  {
    name: "Executivo",
    skills: ["Diplomacia", "Profissão"],
    power: {
      name: "Processo Otimizado",
      summary: "Em testes estendidos ou ao revisar documentos, gaste 2 PE para receber +5.",
    },
  },
  {
    name: "Investigador",
    skills: ["Investigação", "Percepção"],
    power: {
      name: "Faro para Pistas",
      summary: "Uma vez por cena, ao procurar pistas, gaste 1 PE para receber +5.",
    },
  },
  {
    name: "Lutador",
    skills: ["Luta", "Reflexos"],
    power: { name: "Mão Pesada", summary: "+2 em rolagens de dano com ataques corpo a corpo." },
  },
  {
    name: "Magnata",
    skills: ["Diplomacia", "Pilotagem"],
    power: {
      name: "Patrocinador da Ordem",
      summary: "Seu limite de crédito conta sempre como um acima do atual.",
    },
  },
  {
    name: "Mercenário",
    skills: ["Iniciativa", "Intimidação"],
    power: {
      name: "Posição de Combate",
      summary:
        "No primeiro turno de cada cena de ação, gaste 2 PE para ganhar uma ação de movimento adicional.",
    },
  },
  {
    name: "Militar",
    skills: ["Pontaria", "Tática"],
    power: { name: "Para Bellum", summary: "+2 em rolagens de dano com armas de fogo." },
  },
  {
    name: "Operário",
    skills: ["Fortitude", "Profissão"],
    power: {
      name: "Ferramenta de Trabalho",
      summary:
        "Escolha uma arma simples ou tática ligada à sua profissão: você sabe usá-la e recebe +1 em ataque, dano e margem de ameaça com ela.",
    },
  },
  {
    name: "Policial",
    skills: ["Percepção", "Pontaria"],
    power: { name: "Patrulha", summary: "+2 em Defesa.", mods: [{ target: "defense", value: 2 }] },
  },
  {
    name: "Religioso",
    skills: ["Religião", "Vontade"],
    power: {
      name: "Acalentar",
      summary: "+5 em Religião para acalmar; quem você acalma recupera 1d6 + Presença de Sanidade.",
      mods: [{ target: "skill:Religião", value: 5 }],
    },
  },
  {
    name: "Servidor Público",
    skills: ["Intuição", "Vontade"],
    power: {
      name: "Espírito Cívico",
      summary: "Ao ajudar alguém, gaste 1 PE para aumentar o bônus em +2.",
    },
  },
  {
    name: "Teórico da Conspiração",
    skills: ["Investigação", "Ocultismo"],
    power: { name: "Eu Já Sabia", summary: "Resistência a dano mental igual ao seu Intelecto." },
  },
  {
    name: "T.I.",
    skills: ["Investigação", "Tecnologia"],
    power: {
      name: "Motor de Busca",
      summary:
        "Com acesso à internet, gaste 2 PE para trocar um teste de perícia por Tecnologia (a critério do mestre).",
    },
  },
  {
    name: "Trabalhador Rural",
    skills: ["Adestramento", "Sobrevivência"],
    power: {
      name: "Desbravador",
      summary:
        "Em Adestramento ou Sobrevivência, gaste 2 PE para +5; ignora penalidade de terreno difícil.",
    },
  },
  {
    name: "Trambiqueiro",
    skills: ["Crime", "Enganação"],
    power: {
      name: "Impostor",
      summary: "Uma vez por cena, gaste 2 PE para trocar um teste de perícia por Enganação.",
    },
  },
  {
    name: "Universitário",
    skills: ["Atualidades", "Investigação"],
    power: {
      name: "Dedicação",
      summary:
        "+1 PE, e +1 PE a cada NEX ímpar (15%, 25%...). Seu limite de PE por turno aumenta em 1 (não afeta DT).",
      mods: [{ target: "peTurn", value: 1 }],
    },
  },
  {
    name: "Vítima",
    skills: ["Reflexos", "Vontade"],
    power: {
      name: "Cicatrizes Psicológicas",
      summary: "+1 de Sanidade para cada 5% de NEX.",
      mods: [{ target: "sanMax", value: 1, scaling: "perNex" }],
    },
  },
];

/** Habilidades que cada classe recebe automaticamente. */
export const CLASS_FEATURES: Record<string, { nex: number; name: string; summary: string }[]> = {
  Combatente: [
    {
      nex: 5,
      name: "Ataque Especial",
      summary:
        "Ao atacar, gaste 2 PE para +5 no ataque ou no dano. Cresce com o NEX: 25% (3 PE, +10), 55% (4 PE, +15), 85% (5 PE, +20); cada +5 vai para ataque ou dano.",
    },
    {
      nex: 50,
      name: "Versatilidade",
      summary: "Escolha um poder de combatente ou o primeiro poder de outra trilha de combatente.",
    },
  ],
  Especialista: [
    {
      nex: 5,
      name: "Eclético",
      summary: "Gaste 2 PE para ter os benefícios de ser treinado numa perícia.",
    },
    {
      nex: 5,
      name: "Perito",
      summary:
        "Em duas perícias treinadas (exceto Luta e Pontaria), gaste 2 PE para +1d6. Cresce: 25% (3 PE, +1d8), 55% (4 PE, +1d10), 85% (5 PE, +1d12).",
    },
    {
      nex: 40,
      name: "Engenhosidade",
      summary:
        "Com Eclético, +2 PE para os benefícios de veterano; em NEX 75%, +4 PE para os de expert.",
    },
    {
      nex: 50,
      name: "Versatilidade",
      summary:
        "Escolha um poder de especialista ou o primeiro poder de outra trilha de especialista.",
    },
  ],
  Ocultista: [
    {
      nex: 5,
      name: "Escolhido pelo Outro Lado",
      summary:
        "Conjura rituais: 1º círculo; 2º em NEX 25%, 3º em 55%, 4º em 85%. Começa com três rituais de 1º círculo e aprende um novo a cada NEX.",
    },
    {
      nex: 50,
      name: "Versatilidade",
      summary: "Escolha um poder de ocultista ou o primeiro poder de outra trilha de ocultista.",
    },
  ],
  // Personagens de NEX 0% (livro base, p. 171): sem progressão; no NEX 5% vira uma das 3 classes.
  Mundano: [
    {
      nex: 0,
      name: "Empenho",
      summary: "Ao fazer um teste de perícia, pode gastar 1 PE para receber +2 nesse teste.",
    },
  ],
  // Sobrevivendo ao Horror, p. 30: aqui "nex" é o ESTÁGIO (1 a 5), não o NEX.
  Sobrevivente: [
    {
      nex: 1,
      name: "Empenho",
      summary: "Ao fazer um teste de perícia, pode gastar 1 PE para receber +2 nesse teste.",
    },
    {
      nex: 3,
      name: "Aumento de Atributo",
      summary: "No 3º estágio, +1 em um atributo à escolha (no máximo 3).",
    },
    {
      nex: 5,
      name: "Cicatrizado",
      summary:
        "Escolha um perigo paranormal de um elemento que já enfrentou: –1d20 em testes de resistência contra ele. Uma vez por sessão, como reação, sacrifique 1 PV permanente para ignorar um dano mental ou gasto de PE, ou 1 PE permanente para reduzir um dano físico à metade.",
    },
  ],
};

/** Classes de NEX 0% (pessoas comuns): Mundano (livro base) e Sobrevivente (Sobrevivendo ao Horror). */
export const NEX0_CLASSES = ["Mundano", "Sobrevivente"] as const;
export const isNex0Class = (className?: string) => /mundano|sobrevivente/i.test(className ?? "");
export const isSurvivor = (className?: string) => /sobrevivente/i.test(className ?? "");

export const TRAILS: Trail[] = [
  // Combatente
  {
    name: "Aniquilador",
    className: "Combatente",
    powers: [
      {
        nex: 10,
        name: "A Favorita",
        summary: "Escolha uma arma favorita: a categoria dela é reduzida em I.",
      },
      {
        nex: 40,
        name: "Técnica Secreta",
        summary:
          "Categoria da favorita reduzida em II. Ao atacar com ela, gaste 2 PE por efeito: Amplo (atinge um alvo adjacente extra) ou Destruidor (+1 no multiplicador de crítico).",
      },
      {
        nex: 65,
        name: "Técnica Sublime",
        summary:
          "Novos efeitos para a Técnica Secreta: Letal (+2 na margem de ameaça, ou +5 escolhendo duas vezes) e Perfurante (ignora até 5 de resistência a dano).",
      },
      {
        nex: 99,
        name: "Máquina de Matar",
        summary:
          "Categoria da favorita reduzida em III, +2 na margem de ameaça e um dado de dano extra do mesmo tipo.",
      },
    ],
  },
  {
    name: "Comandante de Campo",
    className: "Combatente",
    powers: [
      {
        nex: 10,
        name: "Inspirar Confiança",
        summary:
          "Reação e 2 PE: um aliado em alcance curto rola de novo um teste que acabou de fazer.",
      },
      {
        nex: 40,
        name: "Estrategista",
        summary:
          "Ação padrão e 1 PE por aliado (até seu Intelecto) em alcance curto: no próximo turno, eles ganham uma ação de movimento extra.",
      },
      {
        nex: 65,
        name: "Brecha na Guarda",
        summary:
          "Uma vez por rodada, quando um aliado causa dano a um inimigo em alcance curto, reação e 2 PE para você ou outro aliado atacar o mesmo inimigo. Alcance das outras habilidades vira médio.",
      },
      {
        nex: 99,
        name: "Oficial Comandante",
        summary:
          "Ação padrão e 5 PE: cada aliado que você vê em alcance médio ganha uma ação padrão extra no próximo turno.",
      },
    ],
  },
  {
    name: "Guerreiro",
    className: "Combatente",
    powers: [
      {
        nex: 10,
        name: "Técnica Letal",
        summary: "+2 na margem de ameaça com ataques corpo a corpo.",
      },
      {
        nex: 40,
        name: "Revidar",
        summary: "Ao bloquear um ataque, reação e 2 PE para atacar em corpo a corpo quem o atacou.",
      },
      {
        nex: 65,
        name: "Força Opressora",
        summary:
          "Ao acertar em corpo a corpo, 1 PE para derrubar ou empurrar como ação livre (+5 no empurrão a cada 10 de dano causado).",
      },
      {
        nex: 99,
        name: "Potência Máxima",
        summary: "Com Ataque Especial em corpo a corpo, todos os bônus numéricos são dobrados.",
      },
    ],
  },
  {
    name: "Operações Especiais",
    className: "Combatente",
    powers: [
      {
        nex: 10,
        name: "Iniciativa Aprimorada",
        summary: "+5 em Iniciativa e uma ação de movimento extra na primeira rodada.",
        mods: [{ target: "skill:Iniciativa", value: 5 }],
      },
      {
        nex: 40,
        name: "Ataque Extra",
        summary: "Uma vez por rodada, ao atacar, gaste 2 PE para fazer um ataque adicional.",
      },
      {
        nex: 65,
        name: "Surto de Adrenalina",
        summary: "Uma vez por rodada, gaste 5 PE para uma ação padrão ou de movimento extra.",
      },
      {
        nex: 99,
        name: "Sempre Alerta",
        summary: "Ganha uma ação padrão extra no início de cada cena de combate.",
      },
    ],
  },
  {
    name: "Tropa de Choque",
    className: "Combatente",
    powers: [
      {
        nex: 10,
        name: "Casca Grossa",
        summary: "+1 PV para cada 5% de NEX; ao bloquear, soma seu Vigor à resistência a dano.",
        mods: [{ target: "pvMax", value: 1, scaling: "perNex" }],
      },
      {
        nex: 40,
        name: "Cai Dentro",
        summary:
          "Quando um oponente em alcance curto ataca um aliado, reação e 1 PE: ele faz Vontade (DT Vig) ou precisa atacar você.",
      },
      {
        nex: 65,
        name: "Duro de Matar",
        summary:
          "Ao sofrer dano não paranormal, reação e 2 PE para reduzi-lo à metade (dano paranormal também a partir de NEX 85%).",
      },
      {
        nex: 99,
        name: "Inquebrável",
        summary:
          "Machucado: +5 na Defesa e resistência a dano 5. Morrendo, segue agindo em vez de ficar indefeso.",
      },
    ],
  },
  // Especialista
  {
    name: "Atirador de Elite",
    className: "Especialista",
    powers: [
      {
        nex: 10,
        name: "Mira de Elite",
        summary: "Proficiência com armas de fogo de balas longas; soma Intelecto ao dano com elas.",
      },
      {
        nex: 40,
        name: "Disparo Letal",
        summary:
          "Ao mirar, gaste 1 PE para +2 na margem de ameaça do próximo ataque até o fim do seu próximo turno.",
      },
      {
        nex: 65,
        name: "Disparo Impactante",
        summary:
          "Ao atacar com arma de fogo, gaste 2 PE para fazer uma manobra (derrubar, desarmar, empurrar ou quebrar) em vez de causar dano.",
      },
      {
        nex: 99,
        name: "Atirar para Matar",
        summary: "Acertos críticos com arma de fogo causam dano máximo, sem rolar.",
      },
    ],
  },
  {
    name: "Infiltrador",
    className: "Especialista",
    powers: [
      {
        nex: 10,
        name: "Ataque Furtivo",
        summary:
          "Uma vez por rodada, contra alvo desprevenido ou flanqueado, gaste 1 PE para +1d6 de dano (+2d6 em NEX 40%, +3d6 em 65%, +4d6 em 99%).",
      },
      {
        nex: 40,
        name: "Gatuno",
        summary: "+5 em Atletismo e Crime; anda o deslocamento normal escondido sem penalidade.",
        mods: [
          { target: "skill:Atletismo", value: 5 },
          { target: "skill:Crime", value: 5 },
        ],
      },
      {
        nex: 65,
        name: "Assassinar",
        summary:
          "Movimento e 3 PE para analisar um alvo: o próximo Ataque Furtivo nele dobra os dados extras e pode deixá-lo inconsciente ou morrendo (Fortitude DT Agi evita).",
      },
      {
        nex: 99,
        name: "Sombra Fugaz",
        summary:
          "Gaste 3 PE para não sofrer penalidade em Furtividade após atacar ou agir de forma chamativa.",
      },
    ],
  },
  {
    name: "Médico de Campo",
    className: "Especialista",
    powers: [
      {
        nex: 10,
        name: "Paramédico",
        summary:
          "Ação padrão e 2 PE para curar 2d10 PV de você ou aliado adjacente (+1d10 por +1 PE em NEX 40%, 65% e 99%). Requer treino em Medicina e kit.",
      },
      {
        nex: 40,
        name: "Equipe de Trauma",
        summary:
          "Ação padrão e 2 PE para remover uma condição negativa (exceto morrendo) de um aliado adjacente.",
      },
      {
        nex: 65,
        name: "Resgate",
        summary:
          "Uma vez por rodada, aproxima-se como ação livre de um aliado machucado; ao tratá-lo, ambos recebem +5 na Defesa até seu próximo turno.",
      },
      {
        nex: 99,
        name: "Reanimação",
        summary:
          "Uma vez por cena, ação completa e 10 PE para trazer de volta um personagem que morreu na cena (exceto dano massivo).",
      },
    ],
  },
  {
    name: "Negociador",
    className: "Especialista",
    powers: [
      {
        nex: 10,
        name: "Eloquência",
        summary:
          "Ação completa e 1 PE por alvo: Diplomacia, Enganação ou Intimidação contra Vontade deixa os alvos fascinados enquanto você se concentra.",
      },
      {
        nex: 40,
        name: "Discurso Motivador",
        summary:
          "Ação padrão e 4 PE: você e aliados em alcance curto ganham +1d20 em perícias até o fim da cena (8 PE para +2d20 a partir de NEX 65%).",
      },
      {
        nex: 65,
        name: "Eu Conheço um Cara",
        summary: "Uma vez por missão, peça um favor à sua rede de contatos (a critério do mestre).",
      },
      {
        nex: 99,
        name: "Truque de Mestre",
        summary:
          "Gaste 5 PE para imitar uma habilidade que viu um aliado usar na cena, pagando os custos dela.",
      },
    ],
  },
  {
    name: "Técnico",
    className: "Especialista",
    powers: [
      {
        nex: 10,
        name: "Inventário Otimizado",
        summary: "Soma Intelecto à Força para calcular a capacidade de carga.",
      },
      {
        nex: 40,
        name: "Remendão",
        summary:
          "Ação completa e 1 PE para remover a condição quebrado de um equipamento; equipamentos gerais têm categoria reduzida em I.",
      },
      {
        nex: 65,
        name: "Improvisar",
        summary:
          "Ação completa e 2 PE (+2 PE por categoria) para improvisar um equipamento geral até o fim da cena.",
      },
      {
        nex: 99,
        name: "Preparado para Tudo",
        summary: "Movimento e 3 PE por categoria para tirar da bolsa qualquer item (exceto armas).",
      },
    ],
  },
  // Ocultista
  {
    name: "Conduíte",
    className: "Ocultista",
    powers: [
      {
        nex: 10,
        name: "Ampliar Ritual",
        summary: "+2 PE para aumentar o alcance de um ritual em um passo ou dobrar a área.",
      },
      {
        nex: 40,
        name: "Acelerar Ritual",
        summary: "Uma vez por rodada, +4 PE para conjurar um ritual como ação livre.",
      },
      {
        nex: 65,
        name: "Anular Ritual",
        summary:
          "Quando alvo de um ritual, gaste PE igual ao custo dele e vença um teste oposto de Ocultismo para anulá-lo.",
      },
      { nex: 99, name: "Canalizar o Medo", summary: "Aprende o ritual Canalizar o Medo." },
    ],
  },
  {
    name: "Flagelador",
    className: "Ocultista",
    powers: [
      {
        nex: 10,
        name: "Poder do Flagelo",
        summary:
          "Pode pagar o custo de rituais com PV (2 PV por PE); esses PV só voltam com descanso.",
      },
      {
        nex: 40,
        name: "Abraçar a Dor",
        summary: "Ao sofrer dano não paranormal, reação e 2 PE para reduzi-lo à metade.",
      },
      {
        nex: 65,
        name: "Absorver Agonia",
        summary:
          "Ao derrubar inimigos a 0 PV com um ritual, ganha PE temporários iguais ao círculo dele.",
      },
      { nex: 99, name: "Medo Tangível", summary: "Aprende o ritual Medo Tangível." },
    ],
  },
  {
    name: "Graduado",
    className: "Ocultista",
    powers: [
      {
        nex: 10,
        name: "Saber Ampliado",
        summary: "Aprende um ritual de 1º círculo e mais um a cada novo círculo, fora do limite.",
      },
      {
        nex: 40,
        name: "Grimório Ritualístico",
        summary:
          "Grimório com rituais de 1º e 2º círculos iguais ao seu Intelecto; ler um exige ação completa. Ocupa 1 espaço.",
      },
      {
        nex: 65,
        name: "Rituais Eficientes",
        summary: "+5 na DT para resistir a todos os seus rituais.",
        mods: [{ target: "dt", value: 5 }],
      },
      { nex: 99, name: "Conhecendo o Medo", summary: "Aprende o ritual Conhecendo o Medo." },
    ],
  },
  {
    name: "Intuitivo",
    className: "Ocultista",
    powers: [
      {
        nex: 10,
        name: "Mente Sã",
        summary: "Resistência paranormal +5 (+5 em testes contra efeitos paranormais).",
      },
      {
        nex: 40,
        name: "Presença Poderosa",
        summary:
          "Soma Presença ao limite de PE por turno, só para conjurar rituais (não afeta DT).",
      },
      {
        nex: 65,
        name: "Inabalável",
        summary:
          "Resistência a dano mental e paranormal 10; ao passar em Vontade contra dano paranormal que reduz à metade, não sofre dano.",
      },
      { nex: 99, name: "Presença do Medo", summary: "Aprende o ritual Presença do Medo." },
    ],
  },
  {
    name: "Lâmina Paranormal",
    className: "Ocultista",
    powers: [
      {
        nex: 10,
        name: "Lâmina Maldita",
        summary:
          "Aprende Amaldiçoar Arma (ou +1 PE para conjurá-lo como movimento) e pode atacar com Ocultismo usando a arma amaldiçoada.",
      },
      {
        nex: 40,
        name: "Gladiador Paranormal",
        summary:
          "Ao acertar em corpo a corpo, ganha 2 PE temporários (máximo por cena igual ao limite de PE).",
      },
      {
        nex: 65,
        name: "Conjuração Marcial",
        summary:
          "Uma vez por rodada, ao conjurar ritual de ação padrão, 2 PE para um ataque corpo a corpo como ação livre.",
      },
      { nex: 99, name: "Lâmina do Medo", summary: "Aprende o ritual Lâmina do Medo." },
    ],
  },
  // Sobrevivente (Sobrevivendo ao Horror, p. 31): "nex" = estágio (2º e 4º)
  {
    name: "Durão",
    className: "Sobrevivente",
    powers: [
      { nex: 2, name: "Durão", summary: "+4 PV; ao subir para o 3º estágio, mais +2 PV." },
      {
        nex: 4,
        name: "Pancada Forte",
        summary:
          "Ao atacar, pode gastar 1 PE para +1d20 no teste de ataque. Se virar combatente, perde isto, mas o Ataque Especial custa –1 PE.",
      },
    ],
  },
  {
    name: "Esperto",
    className: "Sobrevivente",
    powers: [
      { nex: 2, name: "Esperto", summary: "Fica treinado em uma perícia adicional à escolha." },
      {
        nex: 4,
        name: "Entendido",
        summary:
          "Escolha duas perícias treinadas (exceto Luta e Pontaria): ao testá-las, pode gastar 1 PE para somar +1d4. Se virar especialista, perde isto, mas o Perito custa –1 PE.",
      },
    ],
  },
  {
    name: "Esotérico",
    className: "Sobrevivente",
    powers: [
      {
        nex: 2,
        name: "Esotérico",
        summary:
          "Ação padrão e 1 PE: sente energias paranormais em alcance curto (o mestre diz o que você percebe).",
      },
      {
        nex: 4,
        name: "Iniciado",
        summary:
          "Aprende e pode conjurar um ritual de 1º círculo. Se virar ocultista, ele se soma aos três rituais de Escolhido pelo Outro Lado.",
      },
    ],
  },
];

const sharedClassPowers = (className: string): CompendiumPower[] => [
  {
    name: "Transcender",
    tag: "Classe",
    className,
    summary:
      "Recebe um poder paranormal, mas não ganha Sanidade neste aumento de NEX. Pode escolher várias vezes.",
  },
  {
    name: "Treinamento em Perícia",
    tag: "Classe",
    className,
    summary:
      "Torna-se treinado em duas perícias (veterano a partir de NEX 35%, expert a partir de 70%). Pode escolher várias vezes.",
  },
];

export const CLASS_POWERS: CompendiumPower[] = [
  // Combatente
  ...[
    { name: "Armamento Pesado", summary: "Proficiência com armas pesadas.", prereq: "For 2" },
    {
      name: "Artista Marcial",
      summary:
        "Ataques desarmados causam 1d6 de dano letal e são ágeis (1d8 em NEX 35%, 1d10 em 70%).",
    },
    {
      name: "Ataque de Oportunidade",
      summary:
        "Quando alguém sai voluntariamente de um espaço adjacente, reação e 1 PE para atacá-lo em corpo a corpo.",
    },
    {
      name: "Combater com Duas Armas",
      summary:
        "Com duas armas (uma leve), agredir permite dois ataques, um com cada, com –1d20 nos ataques até o próximo turno.",
      prereq: "Agi 3, treinado em Luta ou Pontaria",
    },
    {
      name: "Combate Defensivo",
      summary:
        "Ao agredir, pode sofrer –1d20 nos ataques para ganhar +5 na Defesa até o próximo turno.",
      prereq: "Int 2",
    },
    {
      name: "Golpe Demolidor",
      summary: "Ao quebrar ou atacar objetos, 1 PE para dois dados extras de dano.",
      prereq: "For 2, treinado em Luta",
    },
    {
      name: "Golpe Pesado",
      summary: "Armas corpo a corpo causam um dado de dano extra do mesmo tipo.",
    },
    {
      name: "Incansável",
      summary:
        "Uma vez por cena, 2 PE para uma ação de investigação extra usando Força ou Agilidade.",
    },
    {
      name: "Presteza Atlética",
      summary:
        "Ao facilitar a investigação, 1 PE para usar Força ou Agilidade; se passar, o próximo aliado ganha +1d20.",
    },
    { name: "Proteção Pesada", summary: "Proficiência com proteções pesadas.", prereq: "NEX 30%" },
    {
      name: "Reflexos Defensivos",
      summary: "+2 em Defesa e em testes de resistência.",
      prereq: "Agi 2",
      mods: [
        { target: "defense", value: 2 },
        { target: "resistances", value: 2 },
      ],
    },
    {
      name: "Saque Rápido",
      summary:
        "Saca ou guarda itens como ação livre; recarrega uma arma de disparo por rodada como ação livre.",
      prereq: "treinado em Iniciativa",
    },
    {
      name: "Segurar o Gatilho",
      summary:
        "Ao acertar com arma de fogo, pode atacar de novo o mesmo alvo pagando 2 PE por ataque já feito no turno.",
      prereq: "NEX 60%",
    },
    {
      name: "Sentido Tático",
      summary:
        "Movimento e 2 PE: bônus igual ao Intelecto em Defesa e resistências até o fim da cena.",
      prereq: "Int 2, treinado em Percepção e Tática",
    },
    {
      name: "Tanque de Guerra",
      summary: "Com proteção pesada, a Defesa e a resistência a dano dela aumentam em +2.",
      prereq: "Proteção Pesada",
    },
    {
      name: "Tiro Certeiro",
      summary:
        "Com armas de disparo, soma Agilidade ao dano e ignora a penalidade contra alvos em corpo a corpo.",
      prereq: "treinado em Pontaria",
    },
    {
      name: "Tiro de Cobertura",
      summary:
        "Ação padrão e 1 PE: Pontaria contra Vontade; se vencer, o alvo não sai do lugar e sofre –5 em ataques até seu próximo turno.",
    },
  ].map((p) => ({ ...p, tag: "Classe" as const, className: "Combatente" })),
  ...sharedClassPowers("Combatente"),
  // Especialista
  ...[
    {
      name: "Artista Marcial",
      summary:
        "Ataques desarmados causam 1d6 de dano letal e são ágeis (1d8 em NEX 35%, 1d10 em 70%).",
    },
    {
      name: "Balística Avançada",
      summary: "Proficiência com armas táticas de fogo e +2 no dano com armas de fogo.",
    },
    {
      name: "Conhecimento Aplicado",
      summary: "Em perícias (exceto Luta e Pontaria), 2 PE para usar Intelecto como atributo-base.",
      prereq: "Int 2",
    },
    {
      name: "Hacker",
      summary: "+5 em Tecnologia para invadir sistemas; hackear leva só uma ação completa.",
      prereq: "treinado em Tecnologia",
      mods: [{ target: "skill:Tecnologia", value: 5 }],
    },
    {
      name: "Mãos Rápidas",
      summary: "1 PE para fazer um teste de Crime como ação livre.",
      prereq: "Agi 3, treinado em Crime",
    },
    {
      name: "Mochila de Utilidades",
      summary: "Um item (exceto armas) conta como uma categoria abaixo e ocupa 1 espaço a menos.",
    },
    {
      name: "Movimento Tático",
      summary: "1 PE para ignorar terreno difícil e escalada até o fim do turno.",
      prereq: "treinado em Atletismo",
    },
    {
      name: "Na Trilha Certa",
      summary: "Ao achar uma pista, 1 PE para +1d20 no próximo teste (cumulativo).",
    },
    {
      name: "Nerd",
      summary: "Uma vez por cena, 2 PE e Atualidades (DT 20) para uma informação útil na cena.",
    },
    {
      name: "Ninja Urbano",
      summary: "Proficiência com armas táticas corpo a corpo e de disparo; +2 no dano com elas.",
    },
    {
      name: "Pensamento Ágil",
      summary: "Uma vez por rodada na investigação, 2 PE para procurar pistas de novo.",
    },
    {
      name: "Perito em Explosivos",
      summary: "Soma Intelecto à DT dos seus explosivos e exclui alvos da explosão.",
    },
    {
      name: "Primeira Impressão",
      summary: "+2d20 no primeiro teste de Diplomacia, Enganação, Intimidação ou Intuição da cena.",
    },
  ].map((p) => ({ ...p, tag: "Classe" as const, className: "Especialista" })),
  ...sharedClassPowers("Especialista"),
  // Ocultista
  ...[
    {
      name: "Camuflar Ocultismo",
      summary: "Esconde sigilos; +2 PE para conjurar sem componentes nem gestos.",
    },
    {
      name: "Criar Selo",
      summary: "Fabrica selos de rituais que conhece (máximo igual à Presença).",
    },
    {
      name: "Envolto em Mistério",
      summary: "+5 em Enganação e Intimidação contra quem não é treinado em Ocultismo.",
    },
    {
      name: "Especialista em Elemento",
      summary: "+2 na DT dos seus rituais de um elemento escolhido.",
    },
    {
      name: "Ferramentas Paranormais",
      summary:
        "Reduz em I a categoria de um item paranormal e ativa itens paranormais sem pagar PE.",
    },
    {
      name: "Fluxo de Poder",
      summary: "Mantém dois rituais sustentados com uma única ação livre.",
      prereq: "NEX 60%",
    },
    {
      name: "Guiado pelo Paranormal",
      summary: "Uma vez por cena, 2 PE para uma ação de investigação extra.",
    },
    {
      name: "Identificação Paranormal",
      summary: "+10 em Ocultismo para identificar criaturas, objetos ou rituais.",
    },
    {
      name: "Improvisar Componentes",
      summary: "Uma vez por cena, Investigação (DT 15) para achar componentes de um elemento.",
    },
    {
      name: "Intuição Paranormal",
      summary: "Ao facilitar investigação, soma Intelecto ou Presença.",
    },
    {
      name: "Mestre em Elemento",
      summary: "Rituais de um elemento custam –1 PE.",
      prereq: "Especialista em Elemento, NEX 45%",
    },
    {
      name: "Ritual Potente",
      summary: "Soma Intelecto ao dano ou à cura dos seus rituais.",
      prereq: "Int 2",
    },
    { name: "Ritual Predileto", summary: "Um ritual que você conhece custa –1 PE." },
    {
      name: "Tatuagem Ritualística",
      summary: "Rituais pessoais que têm você como alvo custam –1 PE.",
    },
  ].map((p) => ({ ...p, tag: "Classe" as const, className: "Ocultista" })),
  ...sharedClassPowers("Ocultista"),
];

export const PARANORMAL_POWERS: CompendiumPower[] = [
  {
    name: "Aprender Ritual",
    tag: "Paranormal",
    summary:
      "Aprende um ritual de 1º círculo (2º a partir de NEX 45%, 3º a partir de 75%) e pode trocar um que já conhece. Conta como poder do elemento do ritual.",
  },
  {
    name: "Resistir a Elemento",
    tag: "Paranormal",
    summary: "Resistência 10 contra um elemento escolhido. Afinidade: 20.",
  },
  // Conhecimento
  {
    name: "Expansão de Conhecimento",
    tag: "Paranormal",
    element: "Conhecimento",
    prereq: "Conhecimento 1",
    summary: "Aprende um poder de outra classe. Afinidade: um segundo.",
  },
  {
    name: "Percepção Paranormal",
    tag: "Paranormal",
    element: "Conhecimento",
    summary: "Ao procurar pistas, rola de novo um dado abaixo de 10. Afinidade: até dois dados.",
  },
  {
    name: "Precognição",
    tag: "Paranormal",
    element: "Conhecimento",
    prereq: "Conhecimento 1",
    summary: "+2 em Defesa e testes de resistência. Afinidade: imune a desprevenido.",
    mods: [
      { target: "defense", value: 2 },
      { target: "resistances", value: 2 },
    ],
  },
  {
    name: "Sensitivo",
    tag: "Paranormal",
    element: "Conhecimento",
    summary:
      "+5 em Diplomacia, Intimidação e Intuição. Afinidade: oponentes sofrem –1d20 em testes opostos dessas perícias.",
    mods: [
      { target: "skill:Diplomacia", value: 5 },
      { target: "skill:Intimidação", value: 5 },
      { target: "skill:Intuição", value: 5 },
    ],
  },
  {
    name: "Visão do Oculto",
    tag: "Paranormal",
    element: "Conhecimento",
    summary: "+5 em Percepção e enxerga no escuro. Afinidade: ignora camuflagem.",
    mods: [{ target: "skill:Percepção", value: 5 }],
  },
  // Energia
  {
    name: "Afortunado",
    tag: "Paranormal",
    element: "Energia",
    summary:
      "Uma vez por rolagem, rola de novo um 1 em dados que não sejam d20. Afinidade: também um 1 no d20.",
  },
  {
    name: "Campo Protetor",
    tag: "Paranormal",
    element: "Energia",
    prereq: "Energia 1",
    summary:
      "Ao se esquivar, 1 PE para +5 em Defesa. Afinidade: +5 em Reflexos e evita todo o dano ao passar.",
  },
  {
    name: "Causalidade Fortuita",
    tag: "Paranormal",
    element: "Energia",
    summary: "DT para procurar pistas –5 até achar uma. Afinidade: sempre –5.",
  },
  {
    name: "Golpe de Sorte",
    tag: "Paranormal",
    element: "Energia",
    prereq: "Energia 1",
    summary: "+1 na margem de ameaça dos ataques. Afinidade: +1 no multiplicador de crítico.",
    mods: [{ target: "critMargin", value: 1 }],
  },
  {
    name: "Manipular Entropia",
    tag: "Paranormal",
    element: "Energia",
    prereq: "Energia 1",
    summary:
      "2 PE para outro ser em alcance curto rolar de novo um dado de um teste. Afinidade: todos os dados que você escolher.",
  },
  // Morte
  {
    name: "Encarar a Morte",
    tag: "Paranormal",
    element: "Morte",
    summary: "Em cenas de ação, limite de PE +1 (não afeta DT). Afinidade: +2 (total +3).",
    mods: [{ target: "peTurn", value: 1 }],
  },
  {
    name: "Escapar da Morte",
    tag: "Paranormal",
    element: "Morte",
    prereq: "Morte 1",
    summary:
      "Uma vez por cena, dano que o levaria a 0 PV o deixa com 1 PV. Afinidade: evita o dano todo.",
  },
  {
    name: "Potencial Aprimorado",
    tag: "Paranormal",
    element: "Morte",
    summary: "+1 PE por NEX. Afinidade: +2 PE por NEX.",
    mods: [{ target: "peMax", value: 1, scaling: "perNex" }],
  },
  {
    name: "Potencial Reaproveitado",
    tag: "Paranormal",
    element: "Morte",
    summary:
      "Uma vez por rodada, ao passar num teste de resistência, ganha 2 PE temporários. Afinidade: 3.",
  },
  {
    name: "Surto Temporal",
    tag: "Paranormal",
    element: "Morte",
    prereq: "Morte 2",
    summary: "Uma vez por cena, 3 PE para uma ação padrão extra. Afinidade: uma vez por turno.",
  },
  // Sangue
  {
    name: "Anatomia Insana",
    tag: "Paranormal",
    element: "Sangue",
    prereq: "Sangue 2",
    summary: "50% de chance de ignorar dano extra de crítico e ataque furtivo. Afinidade: imune.",
  },
  {
    name: "Arma de Sangue",
    tag: "Paranormal",
    element: "Sangue",
    summary:
      "Movimento e 2 PE: arma natural leve de 1d6 de Sangue; 1 PE para um ataque extra com ela ao agredir. Afinidade: permanente e 1d10.",
  },
  {
    name: "Sangue de Ferro",
    tag: "Paranormal",
    element: "Sangue",
    summary: "+2 PV por NEX. Afinidade: +5 em Fortitude e imune a venenos e doenças.",
    mods: [{ target: "pvMax", value: 2, scaling: "perNex" }],
  },
  {
    name: "Sangue Fervente",
    tag: "Paranormal",
    element: "Sangue",
    prereq: "Sangue 2",
    summary: "Machucado: +1 em Agilidade ou Força. Afinidade: +2.",
  },
  {
    name: "Sangue Vivo",
    tag: "Paranormal",
    element: "Sangue",
    prereq: "Sangue 1",
    summary:
      "Na primeira vez machucado na cena, cura acelerada 2 (até metade dos PV). Afinidade: 5.",
  },
];

export const ALL_POWERS: CompendiumPower[] = [
  ...ORIGINS.map((o) => ({
    name: o.power.name,
    tag: "Origem" as const,
    summary: `${o.power.summary} (Origem: ${o.name})`,
    ...(o.power.mods ? { mods: o.power.mods } : {}),
  })),
  ...CLASS_POWERS,
  ...TRAILS.flatMap((t) =>
    t.powers.map((p) => ({
      name: p.name,
      tag: "Trilha" as const,
      className: t.className,
      summary: `${p.summary} (${t.name}, NEX ${p.nex}%)`,
      ...(p.mods ? { mods: p.mods } : {}),
    })),
  ),
  ...PARANORMAL_POWERS,
];

/** Custo base de um ritual pelo círculo. */
export const RITUAL_COST: Record<number, number> = { 1: 1, 2: 3, 3: 6, 4: 10 };

export const PATENTS = [
  { name: "Recruta", pp: 0, credit: "Baixo", limits: [2, 0, 0, 0] },
  { name: "Operador", pp: 20, credit: "Médio", limits: [3, 1, 0, 0] },
  { name: "Agente especial", pp: 50, credit: "Médio", limits: [3, 2, 1, 0] },
  { name: "Oficial de operações", pp: 100, credit: "Alto", limits: [3, 3, 2, 1] },
  { name: "Agente de elite", pp: 200, credit: "Ilimitado", limits: [3, 3, 3, 2] },
];
