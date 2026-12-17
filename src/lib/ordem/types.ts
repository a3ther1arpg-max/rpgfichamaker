// Tipos do compêndio e das automações da ficha de Ordem Paranormal.
// Compartilhado entre navegador e servidor (sem dependências).

export type Element = "Conhecimento" | "Energia" | "Morte" | "Sangue" | "Medo";
export const ELEMENTS: Element[] = ["Conhecimento", "Energia", "Morte", "Sangue", "Medo"];

/** Categorias de poderes, na mesma ordem do C.R.I.S. */
export type AbilityTag = "Geral" | "Classe" | "Trilha" | "Origem" | "Paranormal";
export const ABILITY_TAGS: { key: AbilityTag; label: string }[] = [
  { key: "Geral", label: "Poderes Gerais" },
  { key: "Classe", label: "Poderes de Classe" },
  { key: "Trilha", label: "Poderes de Trilha" },
  { key: "Origem", label: "Poderes de Origem" },
  { key: "Paranormal", label: "Poderes Paranormais" },
];

/**
 * Alvos de uma modificação automática.
 * "skill:<Perícia>" mira uma perícia; "attr:<AGI|FOR|INT|PRE|VIG>" mira um atributo.
 */
export type ModTarget =
  | "defense"
  | "dt"
  | "attack"
  | "damage"
  | "critMargin"
  | "critMult"
  | "resistances"
  | "allSkills"
  | "pvMax"
  | "peMax"
  | "sanMax"
  | "peTurn"
  | "displacement"
  | "spaces"
  | "ritualCost"
  | "pvAttr"
  | "peAttr"
  | "dtAttr"
  | `skill:${string}`
  | `attr:${string}`;

export type Modifier = {
  target: ModTarget;
  value: number;
  /** "flat" soma uma vez; "perNex" multiplica pelo nível de NEX (NEX/5). */
  scaling?: "flat" | "perNex";
  /** Troca de atributo (alvos pvAttr/peAttr/dtAttr): qual atributo passa a ser usado no cálculo. */
  attr?: string | undefined;
};

/** Alvos que trocam o atributo de um cálculo em vez de somar um número. */
export const SWAP_TARGETS = ["pvAttr", "peAttr", "dtAttr"] as const;
export type SwapTarget = (typeof SWAP_TARGETS)[number];
export const isSwap = (t: string): t is SwapTarget =>
  (SWAP_TARGETS as readonly string[]).includes(t);
export const ATTR_NAMES: Record<string, string> = {
  AGI: "Agilidade",
  FOR: "Força",
  INT: "Intelecto",
  PRE: "Presença",
  VIG: "Vigor",
};

export const MOD_TARGETS: { key: ModTarget; label: string }[] = [
  { key: "defense", label: "Defesa" },
  { key: "dt", label: "DT (rituais e habilidades)" },
  { key: "attack", label: "Acerto (testes de ataque)" },
  { key: "damage", label: "Dano (rolagens de dano)" },
  { key: "critMargin", label: "Margem de ameaça" },
  { key: "critMult", label: "Multiplicador de crítico" },
  { key: "resistances", label: "Testes de resistência" },
  { key: "allSkills", label: "Todas as perícias" },
  { key: "pvMax", label: "PV máximo" },
  { key: "peMax", label: "PE máximo" },
  { key: "sanMax", label: "Sanidade máxima" },
  { key: "peTurn", label: "Limite de PE por turno" },
  { key: "displacement", label: "Deslocamento (m)" },
  { key: "spaces", label: "Espaços de inventário" },
  { key: "ritualCost", label: "Custo de rituais (PE)" },
  { key: "peAttr", label: "Atributo usado no cálculo de PE" },
  { key: "dtAttr", label: "Atributo usado na DT" },
  { key: "pvAttr", label: "Atributo usado no cálculo de PV" },
  { key: "attr:AGI", label: "Agilidade" },
  { key: "attr:FOR", label: "Força" },
  { key: "attr:INT", label: "Intelecto" },
  { key: "attr:PRE", label: "Presença" },
  { key: "attr:VIG", label: "Vigor" },
];

export type CompendiumPower = {
  name: string;
  tag: AbilityTag;
  /** resumo curto do efeito (escrito para o site, não o texto do livro) */
  summary: string;
  cost?: string;
  prereq?: string;
  element?: Element;
  mods?: Modifier[];
  /** classe dona do poder (poderes de classe) */
  className?: string;
};

export type Trail = {
  name: string;
  className: string;
  /** poderes por NEX: 10, 40, 65, 99 */
  powers: { nex: number; name: string; summary: string; mods?: Modifier[] }[];
};

export type Origin = {
  name: string;
  skills: string[];
  power: { name: string; summary: string; mods?: Modifier[] };
};

export type RitualVersion = { cost: number; requires?: string; damage?: string; summary?: string };
export type CompendiumRitual = {
  name: string;
  elements: Element[];
  circle: number;
  execution: string;
  range?: string;
  target?: string;
  duration?: string;
  resistance?: string;
  damage?: string;
  summary: string;
  discente?: RitualVersion;
  verdadeiro?: RitualVersion;
};

export type ItemKind = "Arma" | "Munição" | "Proteção" | "Geral" | "Amaldiçoado" | "Modificação";
export type CompendiumItem = {
  name: string;
  kind: ItemKind;
  category: number; // 0 a IV
  spaces: number;
  summary?: string;
  element?: Element;
  // armas
  damage?: string;
  critical?: string;
  range?: string;
  damageType?: string;
  group?: string;
  mods?: Modifier[];
};
