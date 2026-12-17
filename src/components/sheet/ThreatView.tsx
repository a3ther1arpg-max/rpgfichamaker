// Ficha de ameaça "compartilhada" (só leitura), no estilo do C.R.I.S.:
// Status, Combate e Descrição, mostrando apenas o que a ameaça tem. Os dados podem ser rolados.

import { useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Dices,
  Skull,
} from "lucide-react";
import type { Sheet } from "@/lib/sheets";
import { rollExpression, rollOrdemTest, type RollResult } from "@/lib/dice";
import { ELEMENT_STYLE, asElement } from "@/lib/ordem/automation";
import { ElementIcon } from "./OrdemParts";
import { DiceHex } from "./ThemeParts";

const ATTR_ORDER = ["AGI", "FOR", "INT", "PRE", "VIG"];
const SKILL_ATTR: Record<string, string> = {
  Percepção: "PRE",
  Iniciativa: "AGI",
  Fortitude: "VIG",
  Reflexos: "AGI",
  Vontade: "PRE",
  Luta: "FOR",
  Pontaria: "AGI",
  Furtividade: "AGI",
  Atletismo: "FOR",
  Acrobacia: "AGI",
  Intimidação: "PRE",
  Ocultismo: "INT",
  Investigação: "INT",
};

/** "6d20+45" → teste de Ordem (fica com o maior d20). Outras expressões rolam normalmente. */
function rollTestText(label: string, test: string): RollResult {
  const m = /^\s*(\d+)d20\s*([+-]\s*\d+)?\s*$/i.exec(test);
  if (m) return rollOrdemTest(label, Number(m[1]), Number((m[2] ?? "0").replace(/\s+/g, "")));
  return rollExpression(test.replace(/\s+/g, ""), label);
}

export function ThreatView({
  s,
  onPv,
}: {
  s: Sheet;
  onPv?: ((pv: Sheet["pv"]) => void) | undefined;
}) {
  const [tab, setTab] = useState<"status" | "combate" | "descricao">("status");
  const [pvLocal, setPvLocal] = useState(s.pv);
  const [roll, setRoll] = useState<RollResult | null>(null);
  const [rk, setRk] = useState(0);
  const pv = onPv ? s.pv : pvLocal;
  const setPv = (p: Sheet["pv"]) => (onPv ? onPv(p) : setPvLocal(p));
  const el = asElement(s.element);
  const st = el ? ELEMENT_STYLE[el] : null;
  const show = (r: RollResult) => {
    setRoll(r);
    setRk((k) => k + 1);
  };
  const pct = pv.max > 0 ? Math.max(0, Math.min(100, (pv.current / pv.max) * 100)) : 0;
  const bump = (d: number) =>
    setPv({ ...pv, current: Math.max(0, Math.min(pv.max, pv.current + d)) });
  const attrs = ATTR_ORDER.filter((k) => s.attributes[k] !== undefined);
  const hasAttrs = attrs.some((k) => (s.attributes[k] ?? 0) !== 0);
  const powers = s.abilities.filter((a) => a.name);
  const lbl = "text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground";
  const btn = "flex size-7 items-center justify-center rounded-md text-white/85 hover:bg-white/10";

  return (
    <div
      className="mx-auto w-full max-w-md overflow-hidden rounded-2xl border bg-card/80 shadow-[0_20px_60px_-25px_rgba(0,0,0,0.9)] animate-rise"
      style={{ borderColor: st?.border ?? "oklch(0.56 0.2 22 / 0.5)" }}
    >
      {/* Cabeçalho */}
      <div
        className="relative flex h-32 items-end overflow-hidden"
        style={{
          background: st?.bg ?? "linear-gradient(135deg, oklch(0.3 0.12 22 / 0.6), transparent)",
        }}
      >
        {s.image && (
          <img
            src={s.image}
            alt=""
            className="absolute left-0 top-0 h-full w-36 object-cover [mask-image:linear-gradient(90deg,#000_60%,transparent)]"
          />
        )}
        <div className="relative ml-36 min-w-0 pb-4 pr-4">
          <div className="flex items-center gap-1.5">
            {el && <ElementIcon element={el} className="size-4 shrink-0" />}
            <h2 className="truncate font-display text-lg font-bold text-foreground">{s.name}</h2>
          </div>
          {s.vd !== undefined && (
            <div className="text-xs font-bold text-foreground">VD: {s.vd}</div>
          )}
          {(s.creatureType || s.size) && (
            <div className="text-xs text-foreground/80">
              {[s.creatureType, s.size].filter(Boolean).join(" - ")}
            </div>
          )}
        </div>
      </div>

      <div className="space-y-4 p-4">
        {/* Vida */}
        <div className="relative flex h-9 items-center overflow-hidden rounded-lg border border-white/10 bg-black/40">
          <div
            className="absolute inset-y-0 left-0 transition-[width] duration-500"
            style={{
              width: `${pct}%`,
              background: "linear-gradient(90deg, oklch(0.42 0.17 22), oklch(0.56 0.2 22))",
            }}
          />
          <div className="relative z-10 flex w-full items-center justify-between px-1">
            <div className="flex">
              <button type="button" className={btn} onClick={() => bump(-5)} aria-label="PV −5">
                <ChevronsLeft className="size-4" />
              </button>
              <button type="button" className={btn} onClick={() => bump(-1)} aria-label="PV −1">
                <ChevronLeft className="size-4" />
              </button>
            </div>
            <span className="font-display text-sm font-bold text-white drop-shadow">
              {pv.current} / {pv.max}
            </span>
            <div className="flex">
              <button type="button" className={btn} onClick={() => bump(1)} aria-label="PV +1">
                <ChevronRight className="size-4" />
              </button>
              <button type="button" className={btn} onClick={() => bump(5)} aria-label="PV +5">
                <ChevronsRight className="size-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="flex justify-center gap-1">
          {(
            [
              ["status", "Status"],
              ["combate", "Combate"],
              ["descricao", "Descrição"],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`rounded-md px-3 py-1 text-xs font-semibold uppercase tracking-wider transition-colors ${tab === k ? "bg-primary/15 text-foreground ring-1 ring-primary/60" : "text-muted-foreground hover:text-foreground"}`}
            >
              {l}
            </button>
          ))}
        </div>

        {roll && (
          <div
            key={rk}
            className="animate-rise flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/[0.07] px-3 py-2"
          >
            <DiceHex
              value={roll.total !== null && roll.total < 1000 ? roll.total : null}
              className="size-10"
              spin
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs text-muted-foreground">{roll.label}</div>
              <div className="truncate text-xs text-foreground/80">{roll.detail}</div>
            </div>
          </div>
        )}

        {tab === "status" && (
          <div className="space-y-4">
            {hasAttrs && (
              <div className="grid grid-cols-5 text-center">
                {attrs.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => show(rollOrdemTest(k, s.attributes[k] ?? 0, 0))}
                    className="rounded-md py-1 hover:bg-white/5"
                    title={`Rolar ${k}`}
                  >
                    <div className="text-[11px] font-semibold text-muted-foreground">{k}</div>
                    <div className="font-display text-xl text-foreground">{s.attributes[k]}</div>
                  </button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-2 text-center">
              <div>
                <div className={lbl}>Defesa</div>
                <div className="font-display text-xl text-foreground">{s.defense}</div>
              </div>
              {s.displacement && (
                <div>
                  <div className={lbl}>Deslocamento</div>
                  <div className="font-display text-xl text-foreground">{s.displacement}</div>
                </div>
              )}
            </div>
            {s.skills.length > 0 && (
              <div>
                <h3 className="mb-1.5 text-center font-display text-base text-foreground">
                  Perícias
                </h3>
                <div className="divide-y divide-white/5 rounded-lg border border-white/10">
                  {s.skills.map((sk) => {
                    const dice =
                      sk.dice ??
                      Math.max(1, s.attributes[sk.attribute ?? SKILL_ATTR[sk.name] ?? "AGI"] ?? 1);
                    const bonus = sk.bonus ?? 0;
                    return (
                      <button
                        key={sk.name}
                        type="button"
                        onClick={() => show(rollOrdemTest(sk.name, dice, bonus))}
                        className="flex w-full items-center justify-between px-3 py-1.5 text-xs hover:bg-white/5"
                      >
                        <span className="font-semibold uppercase tracking-wide text-foreground/90">
                          {sk.name}
                        </span>
                        <span className="flex items-center gap-1.5 text-foreground">
                          {dice}d20{bonus ? `${bonus > 0 ? "+" : ""}${bonus}` : ""}{" "}
                          <Dices className="size-3.5 text-primary" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {s.senses && (
              <div>
                <h3 className="font-display text-base text-foreground">Sentidos</h3>
                <p className="text-xs uppercase text-foreground/85">{s.senses}</p>
              </div>
            )}
            {s.resistances && (
              <div>
                <h3 className="font-display text-base text-foreground">Resistências</h3>
                <p className="whitespace-pre-wrap text-xs text-foreground/85">
                  {s.resistances.split(" · ").join("\n")}
                </p>
              </div>
            )}
            {(s.secondaryElements?.length ?? 0) > 0 && (
              <div>
                <h3 className="font-display text-base text-foreground">Elementos secundários</h3>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {s.secondaryElements!.map((e) => {
                    const se = asElement(e);
                    return (
                      <span
                        key={e}
                        className="flex items-center gap-1 rounded-full border border-white/10 px-2 py-0.5 text-[11px] text-foreground/85"
                      >
                        {se && <ElementIcon element={se} className="size-3" />} {e}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "combate" && (
          <div className="space-y-4">
            {s.presence && (
              <div>
                <div className={lbl}>Presença perturbadora</div>
                <div className="text-sm text-foreground">{s.presence}</div>
              </div>
            )}
            {s.attacks.length > 0 && (
              <div>
                <h3 className="mb-1.5 font-display text-base text-foreground">Ações</h3>
                <div className="space-y-1.5">
                  {s.attacks.map((a, i) => (
                    <div
                      key={i}
                      className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">{a.name}</span>
                        <span className="text-muted-foreground">
                          {[a.range, a.critical && `crít. ${a.critical}`]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-2">
                        {a.test && (
                          <button
                            type="button"
                            onClick={() => show(rollTestText(`${a.name} — ataque`, a.test!))}
                            className="flex items-center gap-1 rounded-md border border-white/10 px-2 py-0.5 hover:border-primary/50"
                          >
                            <Dices className="size-3 text-primary" /> {a.test}
                          </button>
                        )}
                        {a.damage && (
                          <button
                            type="button"
                            onClick={() =>
                              show(
                                rollExpression(
                                  a.damage!.split("/")[0]!.replace(/\s+/g, ""),
                                  `${a.name} — dano`,
                                ),
                              )
                            }
                            className="flex items-center gap-1 rounded-md border border-white/10 px-2 py-0.5 hover:border-primary/50"
                          >
                            <Skull className="size-3 text-primary" /> {a.damage}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {powers.length > 0 && (
              <div>
                <h3 className="mb-1.5 font-display text-base text-foreground">Poderes</h3>
                <div className="space-y-1.5">
                  {powers.map((p, i) => (
                    <details
                      key={i}
                      className="group rounded-lg border border-white/10 bg-black/20 px-3 py-2"
                    >
                      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold text-foreground">
                        <ChevronDown className="size-4 -rotate-90 text-primary transition-transform group-open:rotate-0" />{" "}
                        {p.name}
                      </summary>
                      {p.description && (
                        <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-foreground/80">
                          {p.description}
                        </p>
                      )}
                    </details>
                  ))}
                </div>
              </div>
            )}
            {!s.presence && s.attacks.length === 0 && powers.length === 0 && (
              <p className="py-4 text-center text-sm text-muted-foreground">
                Sem ações registradas.
              </p>
            )}
          </div>
        )}

        {tab === "descricao" && (
          <div className="space-y-3">
            {(s.imageFull ?? s.image) && (
              <img
                src={s.imageFull ?? s.image}
                alt={s.name}
                className="mx-auto max-h-96 rounded-lg object-contain"
              />
            )}
            {s.notes ? (
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/85">
                {s.notes}
              </p>
            ) : (
              <p className="text-center text-sm text-muted-foreground">Sem descrição.</p>
            )}
            {(s.sourceNote || s.sourceUrl) && (
              <p className="text-[11px] text-muted-foreground">
                Fonte: {s.sourceNote ?? "C.R.I.S."}{" "}
                {s.sourceUrl && (
                  <a
                    href={s.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-primary hover:underline"
                  >
                    ver original
                  </a>
                )}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
