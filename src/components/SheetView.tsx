import { ATTRS, KIND_LABEL, SYSTEM_LABEL, type Sheet } from "@/lib/sheets";

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="sheet-block rounded-xl border border-border bg-card p-4">
      <h2 className="mb-3 border-b border-primary/30 pb-2 font-display text-sm font-bold uppercase tracking-widest text-primary">{title}</h2>
      {children}
    </section>
  );
}

function PoolView({ label, pool }: { label: string; pool: { current: number; max: number } }) {
  return (
    <div className="rounded-lg border border-border bg-secondary/40 p-3 text-center">
      <div className="text-[11px] font-bold uppercase tracking-widest text-primary">{label}</div>
      <div className="mt-1 font-display text-xl font-bold text-foreground">
        {pool.current} <span className="text-sm text-muted-foreground">/ {pool.max}</span>
      </div>
    </div>
  );
}

/** Visualização somente leitura da ficha — usada no link público e na impressão em PDF. */
export function SheetView({ s }: { s: Sheet }) {
  const isOrdem = s.system === "ordem";
  const info: [string, string | undefined][] = [
    [isOrdem ? "NEX" : "Nível", isOrdem ? `${s.level}%` : String(s.level)],
    ["Classe", s.className],
    [isOrdem ? "Trilha" : "Raça", isOrdem ? s.trail : s.race],
    ["Origem", s.origin],
    [isOrdem ? "Patente" : "Divindade", isOrdem ? s.patent : s.deity],
    ["Conceito", s.concept],
    ["Deslocamento", s.displacement],
  ];
  return (
    <div className="sheet-view mx-auto w-full max-w-4xl space-y-4">
      <header className="rounded-xl border border-primary/40 bg-card p-5">
        <h1 className="font-display text-3xl font-bold text-foreground text-glow-crimson">{s.name}</h1>
        <div className="mt-1 text-xs uppercase tracking-widest text-muted-foreground">
          {KIND_LABEL[s.kind]} · {SYSTEM_LABEL[s.system]}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          {info
            .filter(([, v]) => v)
            .map(([label, v]) => (
              <div key={label}>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</div>
                <div className="text-sm text-foreground">{v}</div>
              </div>
            ))}
        </div>
      </header>

      <div className="grid gap-4 md:grid-cols-[1fr_2fr]">
        <Block title="Atributos">
          <div className="grid grid-cols-3 gap-2">
            {ATTRS[s.system].map((a) => (
              <div key={a.key} className="rounded-full border-2 border-primary/60 bg-secondary/40 p-2 text-center">
                <div className="text-[10px] font-bold uppercase tracking-widest text-primary">{a.key}</div>
                <div className="font-display text-2xl font-bold text-foreground">{s.attributes[a.key] ?? 0}</div>
                <div className="text-[10px] text-muted-foreground">{a.label}</div>
              </div>
            ))}
          </div>
        </Block>
        <Block title="Recursos">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <PoolView label="PV" pool={s.pv} />
            {isOrdem && s.pe && <PoolView label="PE" pool={s.pe} />}
            {isOrdem && s.san && <PoolView label="Sanidade" pool={s.san} />}
            {!isOrdem && s.pm && <PoolView label="PM" pool={s.pm} />}
            <div className="rounded-lg border border-border bg-secondary/40 p-3 text-center">
              <div className="text-[11px] font-bold uppercase tracking-widest text-primary">Defesa</div>
              <div className="mt-1 font-display text-xl font-bold text-foreground">{s.defense}</div>
            </div>
          </div>
        </Block>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Block title="Perícias">
          {s.skills.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma.</p>}
          <ul className="space-y-1 text-sm">
            {s.skills.map((sk, i) => (
              <li key={i} className="flex flex-wrap items-baseline gap-2 border-b border-border pb-1 last:border-b-0">
                <span className="font-semibold text-foreground">{sk.name}</span>
                <span className="text-xs text-muted-foreground">
                  {[sk.attribute, sk.grade, sk.bonus ? `+${sk.bonus}` : null].filter(Boolean).join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        </Block>
        <Block title="Ataques">
          {s.attacks.length === 0 && <p className="text-sm text-muted-foreground">Nenhum.</p>}
          <ul className="space-y-1 text-sm">
            {s.attacks.map((a, i) => (
              <li key={i} className="flex flex-wrap items-baseline gap-2 border-b border-border pb-1 last:border-b-0">
                <span className="font-semibold text-foreground">{a.name}</span>
                <span className="text-xs text-muted-foreground">
                  {[a.test, a.damage && `Dano ${a.damage}`, a.critical && `Crít ${a.critical}`, a.range].filter(Boolean).join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        </Block>
      </div>

      <Block title="Habilidades e poderes">
        {s.abilities.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma.</p>}
        <ul className="space-y-2 text-sm">
          {s.abilities.map((ab, i) => (
            <li key={i}>
              <span className="font-semibold text-foreground">{ab.name}</span>
              {ab.description && <p className="text-muted-foreground">{ab.description}</p>}
            </li>
          ))}
        </ul>
      </Block>

      <Block title={isOrdem ? "Rituais" : "Magias"}>
        {s.rituals.length === 0 && <p className="text-sm text-muted-foreground">Nenhum.</p>}
        <ul className="space-y-2 text-sm">
          {s.rituals.map((r, i) => (
            <li key={i}>
              <span className="font-semibold text-foreground">{r.name}</span>
              <span className="ml-2 text-xs text-muted-foreground">
                {[r.circle && `${r.circle}º círculo`, r.element, r.cost && `Custo ${r.cost}`].filter(Boolean).join(" · ")}
              </span>
              {r.description && <p className="text-muted-foreground">{r.description}</p>}
            </li>
          ))}
        </ul>
      </Block>

      <Block title="Inventário">
        {s.inventory.length === 0 && <p className="text-sm text-muted-foreground">Vazio.</p>}
        <ul className="space-y-1 text-sm">
          {s.inventory.map((it, i) => (
            <li key={i} className="flex flex-wrap items-baseline gap-2 border-b border-border pb-1 last:border-b-0">
              <span className="font-semibold text-foreground">{it.name}</span>
              <span className="text-xs text-muted-foreground">
                {[it.quantity && `x${it.quantity}`, it.category, it.notes].filter(Boolean).join(" · ")}
              </span>
            </li>
          ))}
        </ul>
      </Block>

      {(s.appearance || s.personality || s.history || s.notes) && (
        <Block title="Interpretação">
          <div className="grid gap-3 text-sm md:grid-cols-2">
            {(
              [
                ["Aparência", s.appearance],
                ["Personalidade", s.personality],
                ["História", s.history],
                ["Anotações", s.notes],
              ] as [string, string | undefined][]
            )
              .filter(([, v]) => v)
              .map(([label, v]) => (
                <div key={label}>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</div>
                  <p className="whitespace-pre-wrap text-foreground">{v}</p>
                </div>
              ))}
          </div>
        </Block>
      )}
    </div>
  );
}
