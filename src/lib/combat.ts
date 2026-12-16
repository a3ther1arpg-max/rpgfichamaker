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
