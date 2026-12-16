// Rolagens de dados no navegador (fichas).

export type RollResult = { label: string; detail: string; total: number | null };

const d = (sides: number) => 1 + Math.floor(Math.random() * sides);

/**
 * Teste de Ordem Paranormal: rola tantos d20 quanto o atributo e fica com o maior.
 * Atributo 0: rola 2d20 e fica com o menor. Soma o bônus da perícia.
 */
export function rollOrdemTest(name: string, attribute: number, bonus: number): RollResult {
  const count = attribute > 0 ? Math.min(attribute, 10) : 2;
  const dice = Array.from({ length: count }, () => d(20));
  const pick = attribute > 0 ? Math.max(...dice) : Math.min(...dice);
  const sign = bonus >= 0 ? "+" : "−";
  return {
    label: `${name} — ${attribute > 0 ? `${count}d20 (maior)` : "2d20 (menor)"}${bonus ? ` ${sign} ${Math.abs(bonus)}` : ""}`,
    detail: `[${dice.join(", ")}] → ${pick}${bonus ? ` ${sign} ${Math.abs(bonus)}` : ""}`,
    total: pick + bonus,
  };
}

/** Rola uma expressão como "2d6+3", "1d8+1d6+2" ou "1d20-1". Até 50 dados por termo. */
export function rollExpression(expr: string, label: string): RollResult {
  const clean = expr.replace(/\s+/g, "").toLowerCase();
  const terms = clean.match(/[+-]?[^+-]+/g);
  if (!terms || !/^[+-]?(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*$/.test(clean)) {
    return { label, detail: `Expressão inválida: ${expr}. Use algo como 2d6+3.`, total: null };
  }
  let total = 0;
  const parts: string[] = [];
  for (const t of terms) {
    const sign = t.startsWith("-") ? -1 : 1;
    const body = t.replace(/^[+-]/, "");
    const m = /^(\d*)d(\d+)$/.exec(body);
    if (m) {
      const n = Math.min(Number(m[1] || 1), 50);
      const sides = Math.max(1, Math.min(Number(m[2]), 1000));
      const rolls = Array.from({ length: n }, () => d(sides));
      total += sign * rolls.reduce((a, b) => a + b, 0);
      parts.push(`${sign < 0 ? "−" : ""}${n}d${sides}[${rolls.join(", ")}]`);
    } else {
      total += sign * Number(body);
      parts.push(`${sign < 0 ? "−" : "+"}${body}`);
    }
  }
  return { label: `${label}`, detail: parts.join(" "), total };
}
