// Modos de conjuração de um ritual (Normal, Discente, Verdadeiro) com os dados de cada um.
// Usa os campos da ficha e, quando faltam (fichas importadas), lê o texto do efeito.

import type { Ritual } from "../sheets";

export type RitualModeKey = "normal" | "discente" | "verdadeiro";
export type RitualMode = {
  key: RitualModeKey;
  label: string;
  /** PE a mais que o custo normal */
  extra: number;
  damage?: string | undefined;
  text?: string | undefined;
  requires?: string | undefined;
};

const DICE = /(\d+d\d+(?:\s*[+-]\s*\d+(?!d))?)/i;
const clean = (d?: string) => d?.replace(/\s+/g, "");

/** Trecho do texto que fala do modo, ex.: "Discente (+2 PE): aumenta a cura para 5d8+5 PV." */
function section(text: string, word: "Discente" | "Verdadeiro") {
  const re = new RegExp(
    `${word}\\s*(?:\\(\\s*\\+?\\s*(\\d+)\\s*PE\\s*\\))?\\s*[:—–-]\\s*([^\\n]*?)(?=(?:Discente|Verdadeiro)\\s*(?:\\(|:)|\\n|$)`,
    "i",
  );
  const m = re.exec(text);
  if (!m) return null;
  return { extra: m[1] ? Number(m[1]) : undefined, body: m[2]!.trim() };
}

/** Modos disponíveis do ritual, na ordem Normal → Discente → Verdadeiro. */
export function ritualModes(r: Ritual): RitualMode[] {
  const text = r.description ?? "";
  // linha "Dados — Normal: 3d8+3 · Discente: 5d8+5 · Verdadeiro: 7d8+7" (importação do C.R.I.S.)
  const diceLine = /Dados\s*—\s*([^\n]+)/i.exec(text)?.[1] ?? "";
  const fromLine = (w: string) =>
    clean(new RegExp(`${w}:\\s*${DICE.source}`, "i").exec(diceLine)?.[1]);
  const beforeModes = text.split(/\n?\s*(?:Discente|Verdadeiro)\s*(?:\(|:)/i)[0] ?? text;

  const normalDamage =
    clean(r.damage) ||
    fromLine("Normal") ||
    clean(DICE.exec(beforeModes.replace(/Dados\s*—[^\n]*/i, ""))?.[1]);
  const modes: RitualMode[] = [{ key: "normal", label: "Normal", extra: 0, damage: normalDamage }];

  for (const [key, word, fallbackCost] of [
    ["discente", "Discente", 2],
    ["verdadeiro", "Verdadeiro", 5],
  ] as const) {
    const v = r[key];
    const sec = section(text.replace(/Dados\s*—[^\n]*/i, ""), word);
    const lineDmg = fromLine(word);
    if (!v && !sec && !lineDmg) continue;
    modes.push({
      key,
      label: word,
      extra: v?.cost ?? sec?.extra ?? fallbackCost,
      damage: clean(v?.damage) || lineDmg || clean(DICE.exec(sec?.body ?? "")?.[1]),
      text: v?.text ?? sec?.body,
      requires: v?.requires ?? /Requer\s+([^.]+)/i.exec(sec?.body ?? "")?.[1]?.trim(),
    });
  }
  return modes;
}
