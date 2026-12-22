// Painéis da mesa de combate: ordem de turnos + registro de dano, e a ficha do jogador com ações rápidas.

import { useState } from "react";
import {
  Backpack,
  BookOpen,
  ExternalLink,
  HeartPulse,
  Map as MapIcon,
  Minus,
  Plus,
  Shield,
  Skull,
  Sparkles,
  Swords,
  X,
  Zap,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import {
  SIDE_LABEL,
  currentCombatant,
  distance,
  logDeltas,
  rangeBand,
  turnOrder,
  type Combatant,
  type CombatState,
  type LogEntry,
  type Pool,
} from "@/lib/combat";
import { attackProfile } from "@/lib/ordem/attack-profile";
import { Portal } from "@/components/Portal";
import { OrdemSheet } from "@/components/sheet/OrdemSheet";
import type { Sheet } from "@/lib/sheets";
import { CharacterAvatar } from "@/components/sheet/CharacterAvatar";

const SIDE_STYLE: Record<Combatant["side"], { chip: string; bar: string }> = {
  player: {
    chip: "border-white/15 text-foreground",
    bar: "from-[oklch(0.62_0.02_20)] to-[oklch(0.85_0.01_20)]",
  },
  ally: { chip: "border-emerald-500/30 text-emerald-300", bar: "from-emerald-700 to-emerald-400" },
  enemy: {
    chip: "border-primary/40 text-primary",
    bar: "from-[oklch(0.42_0.17_22)] to-[oklch(0.6_0.2_22)]",
  },
};

function MiniBar({
  label,
  pool,
  gradient,
}: {
  label: string;
  pool?: Pool | undefined;
  gradient: string;
}) {
  if (!pool) return null;
  const pct = pool.max ? Math.max(0, Math.min(100, (pool.current / pool.max) * 100)) : 0;
  return (
    <div className="flex items-center gap-2 text-[10px]">
      <span className="w-7 font-semibold text-muted-foreground">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/5">
        <div
          className={`h-full rounded-full bg-gradient-to-r ${gradient} transition-[width] duration-500`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="w-12 text-right tabular-nums text-foreground/85">
        {pool.current}/{pool.max}
      </span>
    </div>
  );
}

const LOG_STYLE: Record<LogEntry["kind"], string> = {
  dano: "text-primary",
  cura: "text-emerald-400",
  gasto: "text-amber-300",
  condicao: "text-sky-300",
  info: "text-muted-foreground",
};

/** Coluna de turnos: rodada, quem está na vez, ordem de iniciativa e registro de dano. */
export function TurnTracker({
  state,
  me,
  canEdit,
  onSave,
}: {
  state: CombatState;
  me?: string | undefined;
  canEdit: boolean;
  onSave: (next: CombatState) => void;
}) {
  const order = turnOrder(state);
  const cur = currentCombatant(state);

  function adjust(id: string, delta: number) {
    const next = structuredClone(state);
    const c = next.combatants.find((x) => x.id === id);
    if (!c) return;
    const before = c.pv.current;
    c.pv.current = Math.max(0, Math.min(c.pv.max, c.pv.current + delta));
    if (c.pv.current !== before) logDeltas(next, c, { pv: c.pv.current - before });
    onSave(next);
  }

  const log = [...(state.log ?? [])].reverse().slice(0, 40);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          Turnos
        </h2>
        <span className="rounded-full border border-white/10 px-2.5 py-0.5 text-[11px] font-medium text-foreground">
          {state.status === "setup"
            ? "Preparando"
            : state.status === "ended"
              ? "Encerrado"
              : `Rodada ${state.round}`}
        </span>
      </div>

      {state.threat && (
        <div className="rounded-xl border border-primary/25 bg-primary/[0.06] px-3 py-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-primary/90">
            Ameaça
          </div>
          <div className="truncate text-sm font-semibold text-foreground">{state.threat.name}</div>
        </div>
      )}

      {state.combatants.some((c) => c.pos) && <PositionMap state={state} me={me} />}

      <ol className="space-y-2">
        {order.length === 0 && (
          <li className="rounded-xl border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
            Ninguém no combate ainda.
          </li>
        )}
        {order.map((c, i) => {
          const down = c.pv.current <= 0;
          const active = cur?.id === c.id;
          const mine = !!me && c.userId === me;
          const lost = c.pv.max - c.pv.current;
          return (
            <li
              key={c.id}
              className={`relative rounded-xl border p-3 transition-all ${
                active
                  ? "border-primary/60 bg-primary/[0.08] shadow-[0_0_24px_-10px_var(--crimson-glow)]"
                  : "border-border bg-card/60"
              } ${down ? "opacity-55" : ""}`}
            >
              {active && (
                <span className="absolute -left-px top-3 bottom-3 w-0.5 rounded-full bg-primary" />
              )}
              <div className="flex items-center gap-2">
                <span
                  className={`flex size-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold tabular-nums ${active ? "bg-primary text-primary-foreground" : "bg-white/5 text-foreground"}`}
                >
                  {c.initiative ?? i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 truncate text-sm font-semibold text-foreground">
                    {down && <Skull className="size-3.5 shrink-0 text-destructive" />}
                    <span className="truncate">{c.name}</span>
                    {mine && (
                      <span className="shrink-0 rounded bg-white/10 px-1 text-[9px] font-medium text-muted-foreground">
                        você
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                    <span className={`rounded-full border px-1.5 ${SIDE_STYLE[c.side].chip}`}>
                      {SIDE_LABEL[c.side]}
                    </span>
                    <span className="flex items-center gap-0.5">
                      <Shield className="size-3" /> {c.defense}
                    </span>
                    {lost > 0 && <span className="text-primary/90">−{lost} PV</span>}
                  </div>
                </div>
                {canEdit && (
                  <div className="flex flex-col">
                    <button
                      onClick={() => adjust(c.id, 1)}
                      className="rounded p-0.5 text-muted-foreground hover:bg-white/5 hover:text-foreground"
                      aria-label={`Curar 1 PV de ${c.name}`}
                    >
                      <Plus className="size-3" />
                    </button>
                    <button
                      onClick={() => adjust(c.id, -1)}
                      className="rounded p-0.5 text-muted-foreground hover:bg-white/5 hover:text-foreground"
                      aria-label={`Tirar 1 PV de ${c.name}`}
                    >
                      <Minus className="size-3" />
                    </button>
                  </div>
                )}
              </div>
              <div className="mt-2 space-y-1">
                <MiniBar label="PV" pool={c.pv} gradient={SIDE_STYLE[c.side].bar} />
                <MiniBar
                  label="SAN"
                  pool={c.san}
                  gradient="from-[oklch(0.32_0.12_300)] to-[oklch(0.5_0.16_300)]"
                />
                <MiniBar
                  label="PE"
                  pool={c.pe}
                  gradient="from-[oklch(0.5_0.13_60)] to-[oklch(0.7_0.15_65)]"
                />
                <MiniBar
                  label="PM"
                  pool={c.pm}
                  gradient="from-[oklch(0.45_0.12_240)] to-[oklch(0.66_0.14_240)]"
                />
              </div>
              {(c.conditions.length > 0 || (c.effects?.length ?? 0) > 0) && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {c.conditions
                    .filter((x) => !c.effects?.some((e) => e.name === x))
                    .map((x) => (
                      <span
                        key={x}
                        className="rounded-full border border-sky-400/30 bg-sky-400/10 px-2 py-0.5 text-[10px] text-sky-200"
                      >
                        {x}
                      </span>
                    ))}
                  {c.effects?.map((e) => (
                    <span
                      key={e.name}
                      className="rounded-full border border-violet-400/30 bg-violet-400/10 px-2 py-0.5 text-[10px] text-violet-200"
                      title="Rodadas restantes"
                    >
                      {e.name} · {e.rounds}r
                    </span>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ol>

      <div>
        <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          <HeartPulse className="size-3.5 text-primary" /> Registro
        </h3>
        {log.length === 0 ? (
          <p className="text-xs text-muted-foreground">Dano, cura e condições aparecem aqui.</p>
        ) : (
          <ul className="space-y-1 text-xs">
            {log.map((e, i) => (
              <li key={`${e.at}-${i}`} className="flex items-baseline gap-2 animate-rise">
                <span className="w-6 shrink-0 text-[10px] tabular-nums text-muted-foreground/70">
                  R{e.round}
                </span>
                <span className="min-w-0 truncate text-foreground/90">{e.who}</span>
                <span
                  className={`ml-auto shrink-0 font-semibold tabular-nums ${LOG_STYLE[e.kind]}`}
                >
                  {e.text}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** Coluna da ficha do jogador: recursos (do combate), atributos e ações rápidas que preenchem o campo de ação. */
export function MySheetPanel({
  combatant,
  sheet,
  sheetId,
  onAction,
  state,
}: {
  combatant?: Combatant | undefined;
  sheet?: Sheet | undefined;
  sheetId?: string | undefined;
  onAction: (text: string) => void;
  state?: CombatState | undefined;
}) {
  const [full, setFull] = useState(false);
  if (!combatant || !sheet) {
    return (
      <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-xs text-muted-foreground">
        Sua ficha aparece aqui quando você tiver um personagem no combate.
      </div>
    );
  }
  const ordem = sheet.system === "ordem";
  const trained = sheet.skills
    .filter((s) => (s.bonus ?? 0) > 0)
    .sort((a, b) => (b.bonus ?? 0) - (a.bonus ?? 0))
    .slice(0, 8);
  const quick =
    "rounded-lg border border-white/10 bg-black/20 px-2.5 py-1.5 text-left text-xs text-foreground transition-colors hover:border-primary/50 hover:bg-primary/[0.06]";

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <CharacterAvatar name={sheet.name} image={sheet.image} className="size-14" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-base font-semibold text-foreground">{sheet.name}</div>
          <div className="truncate text-xs text-muted-foreground">
            {ordem
              ? [sheet.className, `NEX ${sheet.level}%`].filter(Boolean).join(" · ")
              : [sheet.race, sheet.className, `Nível ${sheet.level}`].filter(Boolean).join(" · ")}
          </div>
        </div>
        {ordem && (
          <button
            type="button"
            onClick={() => setFull(true)}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-white/5 hover:text-foreground"
            title="Ver a ficha completa sem sair do combate"
          >
            <BookOpen className="size-4" />
          </button>
        )}
        {sheetId && (
          <Link
            to="/fichas/$id"
            params={{ id: sheetId }}
            target="_blank"
            className="rounded-md p-1.5 text-muted-foreground hover:bg-white/5 hover:text-foreground"
            title="Abrir a ficha em outra aba"
          >
            <ExternalLink className="size-4" />
          </Link>
        )}
      </div>

      <div className="space-y-1.5 rounded-xl border border-border bg-card/60 p-3">
        <MiniBar
          label="PV"
          pool={combatant.pv}
          gradient="from-[oklch(0.42_0.17_22)] to-[oklch(0.6_0.2_22)]"
        />
        <MiniBar
          label="SAN"
          pool={combatant.san}
          gradient="from-[oklch(0.32_0.12_300)] to-[oklch(0.5_0.16_300)]"
        />
        <MiniBar
          label="PE"
          pool={combatant.pe}
          gradient="from-[oklch(0.5_0.13_60)] to-[oklch(0.7_0.15_65)]"
        />
        <MiniBar
          label="PM"
          pool={combatant.pm}
          gradient="from-[oklch(0.45_0.12_240)] to-[oklch(0.66_0.14_240)]"
        />
        <div className="flex items-center gap-3 pt-1 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <Shield className="size-3.5" /> Defesa{" "}
            <b className="text-foreground">{combatant.defense}</b>
          </span>
          {sheet.displacement && <span>Desl. {sheet.displacement}</span>}
          {combatant.peLimit ? (
            <span>
              PE/turno {combatant.used?.pe ?? 0}/{combatant.peLimit}
            </span>
          ) : null}
        </div>
        {state?.status === "active" && currentCombatant(state)?.id === combatant.id && (
          <div className="flex flex-wrap gap-1 pt-1">
            {[
              ["Padrão", combatant.used?.standard],
              ["Movimento", combatant.used?.move],
              ["Reação", (combatant.used?.reactions ?? 0) > 0],
            ].map(([l, done]) => (
              <span
                key={l as string}
                className={`rounded-full border px-2 py-0.5 text-[10px] ${done ? "border-white/10 text-muted-foreground line-through" : "border-primary/40 bg-primary/10 text-foreground"}`}
              >
                {l as string}
              </span>
            ))}
          </div>
        )}
        {(combatant.rd?.length ?? 0) > 0 && (
          <div className="pt-1 text-[11px] text-muted-foreground">
            RD: {combatant.rd!.map((r) => `${r.value} ${r.type || "geral"}`).join(", ")}
          </div>
        )}
        {(combatant.conditions.length > 0 || (combatant.effects?.length ?? 0) > 0) && (
          <div className="flex flex-wrap gap-1 pt-1">
            {combatant.conditions
              .filter((x) => !combatant.effects?.some((e) => e.name === x))
              .map((x) => (
                <span
                  key={x}
                  className="rounded-full border border-sky-400/30 bg-sky-400/10 px-2 py-0.5 text-[10px] text-sky-200"
                >
                  {x}
                </span>
              ))}
            {combatant.effects?.map((e) => (
              <span
                key={e.name}
                className="rounded-full border border-violet-400/30 bg-violet-400/10 px-2 py-0.5 text-[10px] text-violet-200"
              >
                {e.name} · {e.rounds}r
              </span>
            ))}
          </div>
        )}
        {state && combatant.pos && (
          <div className="space-y-0.5 pt-1 text-[11px] text-muted-foreground">
            {state.combatants
              .filter((o) => o.id !== combatant.id && o.pos)
              .map((o) => {
                const d = distance(combatant, o)!;
                return (
                  <div key={o.id} className="flex justify-between gap-2">
                    <span className={o.side === "enemy" ? "text-primary/90" : "text-foreground/80"}>
                      {o.name}
                    </span>
                    <span>
                      {d} m · {rangeBand(d)}
                    </span>
                  </div>
                );
              })}
          </div>
        )}
      </div>

      <div className="grid grid-cols-5 gap-1.5 text-center">
        {Object.entries(sheet.attributes).map(([k, v]) => (
          <button
            key={k}
            onClick={() => onAction(`Faço um teste de ${k}`)}
            className="rounded-lg border border-white/10 bg-black/20 py-1.5 transition-colors hover:border-primary/50"
            title={`Teste de ${k}`}
          >
            <div className="font-display text-base font-bold text-foreground">{v}</div>
            <div className="text-[9px] font-bold tracking-wider text-muted-foreground">{k}</div>
          </button>
        ))}
      </div>

      {sheet.attacks.length > 0 && (
        <section>
          <h3 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            <Swords className="size-3.5 text-primary" /> Ataques
          </h3>
          <div className="grid gap-1.5">
            {sheet.attacks.map((a) => {
              const p = ordem ? attackProfile(sheet, a) : null;
              const info = p
                ? [
                    p.testExpression ??
                      `${p.attribute > 0 ? p.attribute : 2}d20 ${p.label}${p.bonus ? ` ${p.bonus > 0 ? "+" : ""}${p.bonus}` : ""}`,
                    `${p.dice}${p.fixed ? `+${p.fixed}` : ""}`,
                    `${p.critRange}/x${p.critMultiplier}`,
                    p.range,
                  ]
                : [a.test, a.damage];
              return (
                <button
                  key={a.name}
                  onClick={() => onAction(`Ataco com ${a.name} `)}
                  className={quick}
                >
                  <span className="font-medium">{a.name}</span>
                  <span className="ml-1 text-muted-foreground">
                    {info.filter(Boolean).join(" · ")}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {sheet.rituals.length > 0 && (
        <section>
          <h3 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            <Sparkles className="size-3.5 text-primary" /> {ordem ? "Rituais" : "Magias"}
          </h3>
          <div className="grid gap-1.5">
            {sheet.rituals.slice(0, 10).map((r) => (
              <button
                key={r.name}
                onClick={() => onAction(`${ordem ? "Conjuro" : "Lanço"} ${r.name} em `)}
                className={quick}
              >
                <span className="font-medium">{r.name}</span>
                <span className="ml-1 text-muted-foreground">
                  {[r.circle ? `${r.circle}º` : "", r.cost].filter(Boolean).join(" · ")}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {sheet.abilities.length > 0 && (
        <section>
          <h3 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            <Zap className="size-3.5 text-primary" /> Habilidades e poderes
          </h3>
          <div className="grid gap-1.5">
            {sheet.abilities.map((a) => (
              <button
                key={a.name}
                onClick={() => onAction(`Uso ${a.name} `)}
                className={quick}
                title={a.description ?? ""}
              >
                <span className="font-medium">{a.name}</span>
                {a.cost && <span className="ml-1 text-muted-foreground">{a.cost}</span>}
                {a.uses && (
                  <span className="ml-1 text-muted-foreground">
                    ({a.uses.current}/{a.uses.max})
                  </span>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      {sheet.inventory.length > 0 && (
        <section>
          <h3 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            <Backpack className="size-3.5 text-primary" /> Inventário
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {sheet.inventory.map((it, i) => (
              <button
                key={`${it.name}-${i}`}
                onClick={() => onAction(`Uso ${it.name} `)}
                className="rounded-full border border-white/10 bg-black/20 px-2.5 py-1 text-[11px] text-foreground transition-colors hover:border-primary/50"
                title={it.notes ?? ""}
              >
                {it.name}
                {it.quantity && it.quantity > 1 ? ` x${it.quantity}` : ""}
                {it.consumable ? " · usar" : ""}
              </button>
            ))}
          </div>
        </section>
      )}

      {trained.length > 0 && (
        <section>
          <h3 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            <Zap className="size-3.5 text-primary" /> Perícias
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {trained.map((s) => (
              <button
                key={s.name}
                onClick={() => onAction(`Faço um teste de ${s.name}`)}
                className="rounded-full border border-white/10 bg-black/20 px-2.5 py-1 text-[11px] text-foreground transition-colors hover:border-primary/50"
              >
                {s.name} <span className="text-muted-foreground">+{s.bonus}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section>
        <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          Outras ações
        </h3>
        <div className="flex flex-wrap gap-1.5">
          {[
            ["Esquivar / defender", "Fico na defensiva e me preparo para esquivar"],
            ["Mover", "Me movo até "],
            ["Usar item", "Uso o item "],
            ["Observar", "Observo o ambiente e os inimigos"],
          ].map(([l, t]) => (
            <button
              key={l}
              onClick={() => onAction(t!)}
              className="rounded-full border border-white/10 bg-black/20 px-2.5 py-1 text-[11px] text-foreground transition-colors hover:border-primary/50"
            >
              {l}
            </button>
          ))}
        </div>
      </section>

      {full && (
        <Portal>
          <div
            className="fixed inset-0 z-[70] flex items-stretch justify-center bg-black/75 p-2 sm:p-6"
            onClick={() => setFull(false)}
          >
            <div
              className="scrollbar-thin-dark relative w-full max-w-[1500px] overflow-y-auto rounded-2xl border border-border bg-background p-4"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setFull(false)}
                className="absolute right-3 top-3 z-10 rounded-md p-1.5 text-muted-foreground hover:bg-white/10 hover:text-foreground"
                aria-label="Fechar ficha"
              >
                <X className="size-5" />
              </button>
              <p className="mb-3 text-xs text-muted-foreground">
                Ficha completa (somente leitura). PV, PE e SAN do combate aparecem na coluna ao
                lado; para agir, descreva a ação na narração.
              </p>
              <OrdemSheet
                s={{
                  ...sheet,
                  pv: { ...sheet.pv, current: combatant.pv.current },
                  ...(sheet.pe && combatant.pe
                    ? { pe: { ...sheet.pe, current: combatant.pe.current } }
                    : {}),
                  ...(sheet.san && combatant.san
                    ? { san: { ...sheet.san, current: combatant.san.current } }
                    : {}),
                }}
                set={() => undefined}
                readOnly
              />
            </div>
          </div>
        </Portal>
      )}
    </div>
  );
}

/** Mapa simples das posições (metros). Cada ponto é um combatente; o quadriculado é de 1,5 m. */
function PositionMap({ state, me }: { state: CombatState; me?: string | undefined }) {
  const placed = state.combatants.filter((c) => c.pos);
  const xs = placed.map((c) => c.pos!.x);
  const ys = placed.map((c) => c.pos!.y);
  const pad = 3;
  const minX = Math.min(...xs) - pad;
  const minY = Math.min(...ys) - pad;
  const w = Math.max(12, Math.max(...xs) + pad - minX);
  const h = Math.max(9, Math.max(...ys) + pad - minY);
  const cur = currentCombatant(state);
  return (
    <div className="rounded-xl border border-border bg-black/30 p-2">
      <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        <MapIcon className="size-3" /> Posições{" "}
        <span className="ml-auto font-normal normal-case tracking-normal">
          {Math.round(w)} × {Math.round(h)} m
        </span>
      </div>
      <svg
        viewBox={`${minX} ${minY} ${w} ${h}`}
        className="h-40 w-full"
        role="img"
        aria-label="Mapa das posições"
      >
        <defs>
          <pattern id="fm-grid" width="1.5" height="1.5" patternUnits="userSpaceOnUse" x={0} y={0}>
            <path
              d="M 1.5 0 L 0 0 0 1.5"
              fill="none"
              stroke="oklch(1 0 0 / 0.06)"
              strokeWidth="0.05"
            />
          </pattern>
        </defs>
        <rect x={minX} y={minY} width={w} height={h} fill="url(#fm-grid)" />
        {placed.map((c) => {
          const color =
            c.side === "enemy"
              ? "var(--primary)"
              : c.side === "ally"
                ? "oklch(0.75 0.15 155)"
                : "oklch(0.92 0 0)";
          const down = c.pv.current <= 0;
          return (
            <g key={c.id} opacity={down ? 0.35 : 1}>
              {cur?.id === c.id && (
                <circle
                  cx={c.pos!.x}
                  cy={c.pos!.y}
                  r={1.1}
                  fill="none"
                  stroke={color}
                  strokeWidth={0.12}
                />
              )}
              <circle
                cx={c.pos!.x}
                cy={c.pos!.y}
                r={0.7}
                fill={color}
                stroke={c.userId && c.userId === me ? "white" : "none"}
                strokeWidth={0.12}
              />
              <text
                x={c.pos!.x}
                y={c.pos!.y - 1.1}
                textAnchor="middle"
                fontSize={0.9}
                fill="oklch(0.85 0 0)"
              >
                {c.name.split(" ")[0]}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
