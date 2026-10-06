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

export type CombatState = {
  status: "setup" | "active" | "ended";
  round: number;
  turn: number; // índice na ordem de iniciativa
  combatants: Combatant[];
  threat?: Threat | undefined;
  scene?: string | undefined;
};

export const SIDE_LABEL: Record<Side, string> = { player: "Jogador", ally: "Aliado", enemy: "Inimigo" };

export function newId() {
  return Math.random().toString(36).slice(2, 10);
}

export function emptyState(): CombatState {
  return { status: "setup", round: 0, turn: 0, combatants: [] };
}

export function normalizeState(raw: unknown): CombatState {
  const s = (raw && typeof raw === "object" ? raw : {}) as Partial<CombatState>;
  return {
    status: s.status === "active" || s.status === "ended" ? s.status : "setup",
    round: Number(s.round) || 0,
    turn: Number(s.turn) || 0,
    combatants: Array.isArray(s.combatants) ? s.combatants.map((c) => ({ ...c, conditions: c.conditions ?? [] })) : [],
    threat: s.threat,
    scene: s.scene,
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
