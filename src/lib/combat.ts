// Estado de combate (compartilhado navegador + servidor).
import { derivedStats, normalizeSheet, type Sheet } from "./sheets";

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
  /** posição no campo, em metros (x, y) */
  pos?: { x: number; y: number } | undefined;
  /** deslocamento por ação de movimento, em metros */
  speed?: number | undefined;
  /** resistências a dano por tipo ("Balístico", "todos"...) */
  rd?: { value: number; type: string }[] | undefined;
  /** efeitos com duração em rodadas (diminui no começo do turno de quem tem o efeito) */
  effects?: { name: string; rounds: number }[] | undefined;
  /** o que já gastou no turno atual */
  used?: TurnUse | undefined;
  /** limite de PE por turno (Ordem) */
  peLimit?: number | undefined;
};

/** Ações do turno (Ordem/T20): 1 padrão, 1 movimento, reações; completa = padrão + movimento. */
export type TurnUse = { standard: boolean; move: boolean; reactions: number; pe: number };
export const freshUse = (): TurnUse => ({ standard: false, move: false, reactions: 0, pe: 0 });

export type Threat = { name: string; url?: string | undefined; sheetId?: string | undefined; notes?: string | undefined };

/** Registro de dano, cura, gastos e condições (o "placar" do combate). */
export type LogEntry = { round: number; who: string; kind: "dano" | "cura" | "gasto" | "condicao" | "info"; text: string; at: string };

export type CombatState = {
  status: "setup" | "active" | "ended";
  /** resumo do fim da sessão (o combate é a sessão) */
  summary?: string | undefined;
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
            pos:
              c.pos && Number.isFinite(Number(c.pos.x)) && Number.isFinite(Number(c.pos.y))
                ? { x: Number(c.pos.x), y: Number(c.pos.y) }
                : undefined,
            effects: Array.isArray(c.effects)
              ? c.effects.filter((e) => e && typeof e.name === "string").map((e) => ({ name: e.name, rounds: Number(e.rounds) || 0 }))
              : undefined,
            used: c.used && typeof c.used === "object" ? { ...freshUse(), ...c.used } : undefined,
          }))
      : [],
    threat: s.threat,
    scene: s.scene,
    summary: typeof s.summary === "string" ? s.summary : undefined,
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
  const speed = Number(/(\d+(?:[.,]\d+)?)/.exec(sheet.displacement ?? "")?.[1]?.replace(",", ".")) || 9;
  return {
    speed,
    ...(sheet.damageResist?.length ? { rd: sheet.damageResist.map((r) => ({ ...r })) } : {}),
    ...(sheet.system === "ordem" && derivedStats(sheet).peLimit ? { peLimit: derivedStats(sheet).peLimit! } : {}),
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

// ---------- posições, ações do turno, efeitos e resistências (motor determinístico) ----------

/** Distância em metros entre dois combatentes (null se algum não tem posição). */
export function distance(a: Combatant, b: Combatant): number | null {
  if (!a.pos || !b.pos) return null;
  return Math.round(Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y) * 10) / 10;
}

/** Faixa de alcance pela distância (nomes de Ordem Paranormal). */
export function rangeBand(m: number) {
  if (m <= 1.5) return "corpo a corpo";
  if (m <= 9) return "curto";
  if (m <= 18) return "médio";
  if (m <= 36) return "longo";
  if (m <= 90) return "extremo";
  return "fora de alcance";
}

/** Resistência do alvo a um tipo de dano ("todos"/"dano"/vazio valem para qualquer tipo). */
export function rdAgainst(c: Combatant, damageType?: string | null): number {
  const f = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const type = f(damageType ?? "");
  let best = 0;
  for (const r of c.rd ?? []) {
    const rt = f(r.type);
    const general = !rt.trim() || /\b(todos?|geral|dano)\b/.test(rt);
    if (general || (type && (rt.includes(type) || type.includes(rt)))) best = Math.max(best, r.value);
  }
  return best;
}

/** Tenta gastar uma ação no turno; devolve o motivo se não puder. */
export function spendAction(c: Combatant, action: "padrão" | "movimento" | "completa" | "reação" | "livre"): string | null {
  const u = (c.used ??= freshUse());
  if (action === "livre") return null;
  if (action === "reação") {
    if (u.reactions >= 1) return `${c.name} já usou a reação nesta rodada.`;
    u.reactions += 1;
    return null;
  }
  if (action === "completa") {
    if (u.standard || u.move) return `${c.name} já usou ação neste turno; ação completa exige o turno inteiro.`;
    u.standard = true;
    u.move = true;
    return null;
  }
  if (action === "padrão") {
    if (u.standard) {
      // a ação padrão pode ser trocada por movimento, não o contrário
      return `${c.name} já usou a ação padrão neste turno.`;
    }
    u.standard = true;
    return null;
  }
  // movimento: pode usar a padrão como segundo movimento
  if (!u.move) u.move = true;
  else if (!u.standard) u.standard = true;
  else return `${c.name} já usou as ações de movimento deste turno.`;
  return null;
}

/** Gasto de PE respeitando o que tem e o limite por turno (Ordem). */
export function spendPe(c: Combatant, cost: number): string | null {
  if (!cost) return null;
  const pe = c.pe;
  if (!pe) return `${c.name} não tem PE.`;
  if (pe.current < cost) return `${c.name} tem ${pe.current} PE, precisa de ${cost}.`;
  const u = (c.used ??= freshUse());
  if (c.peLimit && u.pe + cost > c.peLimit)
    return `${c.name} só pode gastar ${c.peLimit} PE por turno (já gastou ${u.pe}).`;
  pe.current -= cost;
  u.pe += cost;
  return null;
}

/**
 * Passa o turno: zera as ações de quem começa o turno e diminui a duração dos efeitos dele
 * (os que chegam a 0 acabam). Pula quem está fora de combate. Devolve os efeitos encerrados.
 */
export function advanceTurn(state: CombatState): { ended: string[]; skipped: string[] } {
  const order = turnOrder(state);
  const n = Math.max(1, order.length);
  const skipped: string[] = [];
  for (let guard = 0; guard < n; guard++) {
    state.turn += 1;
    if (state.turn >= n) {
      state.turn = 0;
      state.round += 1;
    }
    const c = order[state.turn];
    if (!c || c.pv.current > 0 || c.side === "player") break; // jogador caído ainda faz o turno (morrendo)
    skipped.push(c.name);
  }
  const cur = order[state.turn];
  const ended: string[] = [];
  if (cur) {
    cur.used = freshUse();
    if (cur.effects?.length) {
      cur.effects = cur.effects
        .map((e) => ({ ...e, rounds: e.rounds - 1 }))
        .filter((e) => {
          if (e.rounds > 0) return true;
          ended.push(e.name);
          return false;
        });
      cur.conditions = cur.conditions.filter((x) => !ended.includes(x));
    }
  }
  return { ended, skipped };
}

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
