// Painéis da mesa de combate: ordem de turnos + registro de dano, e a ficha do jogador com ações rápidas.

import { ExternalLink, HeartPulse, Minus, Plus, Shield, Skull, Sparkles, Swords, Zap } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { SIDE_LABEL, currentCombatant, logDeltas, turnOrder, type Combatant, type CombatState, type LogEntry, type Pool } from "@/lib/combat";
import type { Sheet } from "@/lib/sheets";
import { CharacterAvatar } from "@/components/sheet/CharacterAvatar";

const SIDE_STYLE: Record<Combatant["side"], { chip: string; bar: string }> = {
  player: { chip: "border-white/15 text-foreground", bar: "from-[oklch(0.62_0.02_20)] to-[oklch(0.85_0.01_20)]" },
  ally: { chip: "border-emerald-500/30 text-emerald-300", bar: "from-emerald-700 to-emerald-400" },
  enemy: { chip: "border-primary/40 text-primary", bar: "from-[oklch(0.42_0.17_22)] to-[oklch(0.6_0.2_22)]" },
};

function MiniBar({ label, pool, gradient }: { label: string; pool?: Pool | undefined; gradient: string }) {
  if (!pool) return null;
  const pct = pool.max ? Math.max(0, Math.min(100, (pool.current / pool.max) * 100)) : 0;
  return (
    <div className="flex items-center gap-2 text-[10px]">
      <span className="w-7 font-semibold text-muted-foreground">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/5">
        <div className={`h-full rounded-full bg-gradient-to-r ${gradient} transition-[width] duration-500`} style={{ width: `${pct}%` }} />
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
        <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Turnos</h2>
        <span className="rounded-full border border-white/10 px-2.5 py-0.5 text-[11px] font-medium text-foreground">
          {state.status === "setup" ? "Preparando" : state.status === "ended" ? "Encerrado" : `Rodada ${state.round}`}
        </span>
      </div>

      {state.threat && (
        <div className="rounded-xl border border-primary/25 bg-primary/[0.06] px-3 py-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-primary/90">Ameaça</div>
          <div className="truncate text-sm font-semibold text-foreground">{state.threat.name}</div>
        </div>
      )}

      <ol className="space-y-2">
        {order.length === 0 && <li className="rounded-xl border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">Ninguém no combate ainda.</li>}
        {order.map((c, i) => {
          const down = c.pv.current <= 0;
          const active = cur?.id === c.id;
          const mine = !!me && c.userId === me;
          const lost = c.pv.max - c.pv.current;
          return (
            <li
              key={c.id}
              className={`relative rounded-xl border p-3 transition-all ${
                active ? "border-primary/60 bg-primary/[0.08] shadow-[0_0_24px_-10px_var(--crimson-glow)]" : "border-border bg-card/60"
              } ${down ? "opacity-55" : ""}`}
            >
              {active && <span className="absolute -left-px top-3 bottom-3 w-0.5 rounded-full bg-primary" />}
              <div className="flex items-center gap-2">
                <span className={`flex size-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold tabular-nums ${active ? "bg-primary text-primary-foreground" : "bg-white/5 text-foreground"}`}>
                  {c.initiative ?? i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 truncate text-sm font-semibold text-foreground">
                    {down && <Skull className="size-3.5 shrink-0 text-destructive" />}
                    <span className="truncate">{c.name}</span>
                    {mine && <span className="shrink-0 rounded bg-white/10 px-1 text-[9px] font-medium text-muted-foreground">você</span>}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                    <span className={`rounded-full border px-1.5 ${SIDE_STYLE[c.side].chip}`}>{SIDE_LABEL[c.side]}</span>
                    <span className="flex items-center gap-0.5">
                      <Shield className="size-3" /> {c.defense}
                    </span>
                    {lost > 0 && <span className="text-primary/90">−{lost} PV</span>}
                  </div>
                </div>
                {canEdit && (
                  <div className="flex flex-col">
                    <button onClick={() => adjust(c.id, 1)} className="rounded p-0.5 text-muted-foreground hover:bg-white/5 hover:text-foreground" aria-label={`Curar 1 PV de ${c.name}`}>
                      <Plus className="size-3" />
                    </button>
                    <button onClick={() => adjust(c.id, -1)} className="rounded p-0.5 text-muted-foreground hover:bg-white/5 hover:text-foreground" aria-label={`Tirar 1 PV de ${c.name}`}>
                      <Minus className="size-3" />
                    </button>
                  </div>
                )}
              </div>
              <div className="mt-2 space-y-1">
                <MiniBar label="PV" pool={c.pv} gradient={SIDE_STYLE[c.side].bar} />
                <MiniBar label="SAN" pool={c.san} gradient="from-[oklch(0.32_0.12_300)] to-[oklch(0.5_0.16_300)]" />
                <MiniBar label="PE" pool={c.pe} gradient="from-[oklch(0.5_0.13_60)] to-[oklch(0.7_0.15_65)]" />
                <MiniBar label="PM" pool={c.pm} gradient="from-[oklch(0.45_0.12_240)] to-[oklch(0.66_0.14_240)]" />
              </div>
              {c.conditions.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {c.conditions.map((x) => (
                    <span key={x} className="rounded-full border border-sky-400/30 bg-sky-400/10 px-2 py-0.5 text-[10px] text-sky-200">
                      {x}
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
                <span className="w-6 shrink-0 text-[10px] tabular-nums text-muted-foreground/70">R{e.round}</span>
                <span className="min-w-0 truncate text-foreground/90">{e.who}</span>
                <span className={`ml-auto shrink-0 font-semibold tabular-nums ${LOG_STYLE[e.kind]}`}>{e.text}</span>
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
}: {
  combatant?: Combatant | undefined;
  sheet?: Sheet | undefined;
  sheetId?: string | undefined;
  onAction: (text: string) => void;
}) {
  if (!combatant || !sheet) {
    return (
      <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-xs text-muted-foreground">
        Sua ficha aparece aqui quando você tiver um personagem no combate.
      </div>
    );
  }
  const ordem = sheet.system === "ordem";
  const trained = sheet.skills.filter((s) => (s.bonus ?? 0) > 0).sort((a, b) => (b.bonus ?? 0) - (a.bonus ?? 0)).slice(0, 8);
  const quick = "rounded-lg border border-white/10 bg-black/20 px-2.5 py-1.5 text-left text-xs text-foreground transition-colors hover:border-primary/50 hover:bg-primary/[0.06]";

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <CharacterAvatar name={sheet.name} image={sheet.image} className="size-14" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-base font-semibold text-foreground">{sheet.name}</div>
          <div className="truncate text-xs text-muted-foreground">
            {ordem ? [sheet.className, `NEX ${sheet.level}%`].filter(Boolean).join(" · ") : [sheet.race, sheet.className, `Nível ${sheet.level}`].filter(Boolean).join(" · ")}
          </div>
        </div>
        {sheetId && (
          <Link to="/fichas/$id" params={{ id: sheetId }} target="_blank" className="rounded-md p-1.5 text-muted-foreground hover:bg-white/5 hover:text-foreground" title="Abrir ficha completa">
            <ExternalLink className="size-4" />
          </Link>
        )}
      </div>

      <div className="space-y-1.5 rounded-xl border border-border bg-card/60 p-3">
        <MiniBar label="PV" pool={combatant.pv} gradient="from-[oklch(0.42_0.17_22)] to-[oklch(0.6_0.2_22)]" />
        <MiniBar label="SAN" pool={combatant.san} gradient="from-[oklch(0.32_0.12_300)] to-[oklch(0.5_0.16_300)]" />
        <MiniBar label="PE" pool={combatant.pe} gradient="from-[oklch(0.5_0.13_60)] to-[oklch(0.7_0.15_65)]" />
        <MiniBar label="PM" pool={combatant.pm} gradient="from-[oklch(0.45_0.12_240)] to-[oklch(0.66_0.14_240)]" />
        <div className="flex items-center gap-3 pt-1 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <Shield className="size-3.5" /> Defesa <b className="text-foreground">{combatant.defense}</b>
          </span>
          {sheet.displacement && <span>Desl. {sheet.displacement}</span>}
        </div>
      </div>

      <div className="grid grid-cols-5 gap-1.5 text-center">
        {Object.entries(sheet.attributes).map(([k, v]) => (
          <button key={k} onClick={() => onAction(`Faço um teste de ${k}`)} className="rounded-lg border border-white/10 bg-black/20 py-1.5 transition-colors hover:border-primary/50" title={`Teste de ${k}`}>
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
            {sheet.attacks.map((a) => (
              <button key={a.name} onClick={() => onAction(`Ataco com ${a.name} `)} className={quick}>
                <span className="font-medium">{a.name}</span>
                <span className="ml-1 text-muted-foreground">{[a.test, a.damage].filter(Boolean).join(" · ")}</span>
              </button>
            ))}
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
              <button key={r.name} onClick={() => onAction(`${ordem ? "Conjuro" : "Lanço"} ${r.name} em `)} className={quick}>
                <span className="font-medium">{r.name}</span>
                <span className="ml-1 text-muted-foreground">{[r.circle ? `${r.circle}º` : "", r.cost].filter(Boolean).join(" · ")}</span>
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
              <button key={s.name} onClick={() => onAction(`Faço um teste de ${s.name}`)} className="rounded-full border border-white/10 bg-black/20 px-2.5 py-1 text-[11px] text-foreground transition-colors hover:border-primary/50">
                {s.name} <span className="text-muted-foreground">+{s.bonus}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section>
        <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Outras ações</h3>
        <div className="flex flex-wrap gap-1.5">
          {[
            ["Esquivar / defender", "Fico na defensiva e me preparo para esquivar"],
            ["Mover", "Me movo até "],
            ["Usar item", "Uso o item "],
            ["Observar", "Observo o ambiente e os inimigos"],
          ].map(([l, t]) => (
            <button key={l} onClick={() => onAction(t!)} className="rounded-full border border-white/10 bg-black/20 px-2.5 py-1 text-[11px] text-foreground transition-colors hover:border-primary/50">
              {l}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
