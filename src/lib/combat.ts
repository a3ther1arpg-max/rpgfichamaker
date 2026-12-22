// Estado de combate (compartilhado navegador + servidor).
import { normalizeSheet, type Sheet } from "./sheets";

export type Side = "player" | "ally" | "enemy";
export type Pool = { current: number; max: number };

export type Combatant = {
  id: string;
  name: string;
  side: Side;
  sheetId?: string | undefined;
  /** Dono do personagem (jogador que controla na sala). */
  userId?: string | undefined;
  initiative: number | null;
  pv: Pool;
  pe?: Pool | undefined;
  san?: Pool | undefined;
  pm?: Pool | undefined;
  defense: number;
  conditions: string[];
  notes?: string | undefined;
};

export type Threat = { name: string; url?: string | undefined; sheetId?: string | undefined; notes?: string | undefined };

/** Registro de dano, cura, gastos e condições (o "placar" do combate). */
export type LogEntry = { round: number; who: string; kind: "dano" | "cura" | "gasto" | "condicao" | "info"; text: string; at: string };

export type CombatState = {
  status: "setup" | "active" | "ended";
  round: number;
  turn: number; // índice na ordem de iniciativa
  combatants: Combatant[];
  threat?: Threat | undefined;
  scene?: string | undefined;
  log?: LogEntry[] | undefined;
};

const LOG_MAX = 200;

/** Acrescenta ao registro (mantém os últimos 200). */
export function pushLog(state: CombatState, entry: Omit<LogEntry, "round" | "at">) {
  state.log = [...(state.log ?? []), { ...entry, round: state.round, at: new Date().toISOString() }].slice(-LOG_MAX);
}

/** Registra as mudanças de recursos de um combatente. */
export function logDeltas(state: CombatState, c: Combatant, d: { pv?: number | undefined; pe?: number | undefined; san?: number | undefined; pm?: number | undefined }) {
  const parts: [string, number | undefined, Pool | undefined][] = [
    ["PV", d.pv, c.pv],
    ["PE", d.pe, c.pe],
    ["SAN", d.san, c.san],
    ["PM", d.pm, c.pm],
  ];
  for (const [label, delta, pool] of parts) {
    if (!delta || !pool) continue;
    const kind = label === "PV" ? (delta < 0 ? "dano" : "cura") : delta < 0 ? "gasto" : "cura";
    pushLog(state, { who: c.name, kind, text: `${delta > 0 ? "+" : "−"}${Math.abs(delta)} ${label} (${pool.current}/${pool.max})` });
  }
}

export const SIDE_LABEL: Record<Side, string> = { player: "Jogador", ally: "Aliado", enemy: "Inimigo" };

export function newId() {
  return Math.random().toString(36).slice(2, 10);
}

export function emptyState(): CombatState {
  return { status: "setup", round: 0, turn: 0, combatants: [] };
}

function fixPool(p: unknown): Pool | undefined {
  if (p === undefined || p === null) return undefined;
  if (typeof p === "number") return { current: p, max: p };
  if (typeof p !== "object") return undefined;
  const o = p as Record<string, unknown>;
  const max = Number(o["max"] ?? o["current"]) || 0;
  return { current: Number(o["current"] ?? max) || 0, max };
}

export function normalizeState(raw: unknown): CombatState {
  const s = (raw && typeof raw === "object" ? raw : {}) as Partial<CombatState>;
  return {
    status: s.status === "active" || s.status === "ended" ? s.status : "setup",
    round: Number(s.round) || 0,
    turn: Number(s.turn) || 0,
    combatants: Array.isArray(s.combatants)
      ? s.combatants
          .filter((c): c is Combatant => !!c && typeof c === "object")
          .map((c) => ({
            ...c,
            id: String(c.id ?? newId()),
            name: String(c.name ?? "Sem nome"),
            side: c.side === "enemy" || c.side === "ally" || c.side === "player" ? c.side : "enemy",
            pv: fixPool(c.pv) ?? { current: 0, max: 0 },
            pe: fixPool(c.pe),
            san: fixPool(c.san),
            pm: fixPool(c.pm),
            defense: Number(c.defense) || 0,
            conditions: Array.isArray(c.conditions) ? c.conditions.map(String) : [],
          }))
      : [],
    threat: s.threat,
    scene: s.scene,
    log: Array.isArray(s.log) ? s.log.filter((e) => e && typeof e === "object" && typeof e.text === "string").slice(-LOG_MAX) : [],
  };
}

/** Ordem de iniciativa (maior primeiro; sem iniciativa vão ao fim). */
export function turnOrder(state: CombatState): Combatant[] {
  return [...state.combatants].sort((a, b) => (b.initiative ?? -999) - (a.initiative ?? -999));
}

export function currentCombatant(state: CombatState): Combatant | undefined {
  if (state.status !== "active") return undefined;
  const order = turnOrder(state);
  return order[state.turn % Math.max(1, order.length)];
}

export function combatantFromSheet(sheet: Sheet, sheetId: string, side: Side): Combatant {
  return {
    id: newId(),
    name: sheet.name,
    side,
    sheetId,
    initiative: null,
    pv: { ...sheet.pv },
    pe: sheet.pe ? { ...sheet.pe } : undefined,
    san: sheet.san ? { ...sheet.san } : undefined,
    pm: sheet.pm ? { ...sheet.pm } : undefined,
    defense: sheet.defense,
    conditions: [],
  };
}

export { normalizeSheet };

/** Rolagem com expressões como 2d6+1d4+3, 1d20-1, 3d20kh1 (maior). */
export function rollExpression(expression: string) {
  const expr = expression.replace(/\s+/g, "").toLowerCase();
  if (!expr) return { error: "Expressão vazia" };
  const terms = expr.match(/[+-]?[^+-]+/g) ?? [];
  let total = 0;
  const detail: string[] = [];
  for (const t of terms) {
    const sign = t.startsWith("-") ? -1 : 1;
    const body = t.replace(/^[+-]/, "");
    const m = body.match(/^(\d{0,2})d(\d{1,3})(k[hl]\d{0,2})?$/);
    if (m) {
      const count = Math.min(30, parseInt(m[1] || "1", 10));
      const sides = parseInt(m[2]!, 10);
      const rolls = Array.from({ length: count }, () => 1 + Math.floor(Math.random() * sides));
      let kept = rolls;
      if (m[3]) {
        const n = parseInt(m[3].slice(2) || "1", 10);
        const sorted = [...rolls].sort((a, b) => (m[3]!.startsWith("kh") ? b - a : a - b));
        kept = sorted.slice(0, n);
      }
      const sum = kept.reduce((a, b) => a + b, 0);
      total += sign * sum;
      detail.push(`${sign < 0 ? "-" : ""}${body}[${rolls.join(",")}${m[3] ? ` → ${kept.join(",")}` : ""}]`);
    } else if (/^\d+$/.test(body)) {
      total += sign * parseInt(body, 10);
      detail.push(`${sign < 0 ? "-" : "+"}${body}`);
    } else return { error: `Termo inválido: ${t}` };
  }
  return { expression, total, detail: detail.join(" ") };
}

// ---------------- Testes e ataques pelas regras do sistema ----------------

const d = (sides: number) => 1 + Math.floor(Math.random() * sides);

export type TestRoll = { dice: number[]; kept: number; bonus: number; total: number; rule: string };

/**
 * Teste. Ordem Paranormal: rola tantos d20 quanto o atributo e fica com o MAIOR; atributo 0 (ou menor)
 * rola 2d20 e fica com o MENOR. Tormenta20/outros: 1d20 + bônus (o bônus já inclui o atributo).
 */
export function rollTest(system: string, attribute: number, bonus: number): TestRoll {
  if (system === "ordem") {
    const n = attribute > 0 ? Math.min(attribute, 10) : 2;
    const dice = Array.from({ length: n }, () => d(20));
    const kept = attribute > 0 ? Math.max(...dice) : Math.min(...dice);
    return { dice, kept, bonus, total: kept + bonus, rule: attribute > 0 ? `${n}d20 (maior)` : "2d20 (menor, atributo 0)" };
  }
  const kept = d(20);
  return { dice: [kept], kept, bonus, total: kept + bonus, rule: "1d20" };
}

export type DamageRoll = { expression: string; dice: number[]; diceTotal: number; flat: number; multiplier: number; total: number; error?: string };

/** Dano: no crítico os DADOS são multiplicados (rola mais dados), o bônus fixo não. Ex.: "2d12+3" com ×4 → 8d12 + 3. */
export function rollDamage(expression: string, multiplier = 1): DamageRoll {
  const expr = expression.replace(/\s+/g, "").toLowerCase();
  const terms = expr.match(/[+-]?[^+-]+/g) ?? [];
  const dice: number[] = [];
  let diceTotal = 0;
  let flat = 0;
  for (const t of terms) {
    const sign = t.startsWith("-") ? -1 : 1;
    const body = t.replace(/^[+-]/, "");
    const m = /^(\d{0,2})d(\d{1,3})$/.exec(body);
    if (m) {
      const count = Math.min(80, Number(m[1] || 1) * Math.max(1, multiplier));
      const rolls = Array.from({ length: count }, () => d(Number(m[2])));
      dice.push(...rolls);
      diceTotal += sign * rolls.reduce((a, b) => a + b, 0);
    } else if (/^\d+$/.test(body)) flat += sign * Number(body);
    else return { expression, dice, diceTotal: 0, flat: 0, multiplier, total: 0, error: `Termo inválido: ${t}` };
  }
  return { expression, dice, diceTotal, flat, multiplier, total: Math.max(0, diceTotal + flat) };
}

export type AttackRoll = {
  test: TestRoll;
  hit: boolean | null;
  critical: boolean;
  critRange: number;
  critMultiplier: number;
  damage: DamageRoll | null;
};

/**
 * Ataque: teste do sistema contra a Defesa; crítico quando o dado escolhido fica na margem de ameaça
 * (ex.: 17 → 17, 18, 19 ou 20) e o ataque acerta. No crítico os DADOS de dano são multiplicados.
 */
export function rollAttack(o: {
  system: string;
  attribute: number;
  bonus: number;
  defense?: number | undefined;
  critRange?: number | undefined;
  critMultiplier?: number | undefined;
  damage?: string | undefined;
}): AttackRoll {
  const test = rollTest(o.system, o.attribute, o.bonus);
  const critRange = Math.max(2, Math.min(20, o.critRange ?? 20));
  const critMultiplier = Math.max(2, o.critMultiplier ?? 2);
  const hit = o.defense === undefined ? null : test.total >= o.defense;
  const critical = test.kept >= critRange && hit !== false;
  const damage = o.damage && hit !== false ? rollDamage(o.damage, critical ? critMultiplier : 1) : null;
  return { test, hit, critical, critRange, critMultiplier, damage };
}
