// Dado de 20 lados em 3D (CSS) que cai na tela e para na face do resultado,
// e os cartões de resultado que deslizam no canto inferior direito.

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { diceSkin } from "@/lib/themes";
import { dice3dEnabled, onRoll, type RollEvent } from "@/lib/roll-events";
import { DiceHex } from "@/components/sheet/ThemeParts";

// ---------- geometria do icosaedro ----------

type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: V) => mul(a, 1 / Math.hypot(...a));

const EDGE = 64; // px
const H = (EDGE * Math.sqrt(3)) / 2;

type Face = { n: number; e1: V; e2: V; normal: V; c: V; shade: number };

function buildFaces(): Face[] {
  const p = (1 + Math.sqrt(5)) / 2;
  const verts: V[] = [];
  for (const a of [-1, 1])
    for (const b of [-1, 1]) verts.push([0, a, b * p], [a, b * p, 0], [b * p, 0, a]);
  const tris: [V, V, V][] = [];
  const near = (a: V, b: V) => Math.abs(Math.hypot(...sub(a, b)) - 2) < 1e-6;
  for (let i = 0; i < 12; i++)
    for (let j = i + 1; j < 12; j++)
      for (let k = j + 1; k < 12; k++)
        if (near(verts[i]!, verts[j]!) && near(verts[j]!, verts[k]!) && near(verts[i]!, verts[k]!))
          tris.push([verts[i]!, verts[j]!, verts[k]!]);
  const scale = EDGE / 2;
  const light = unit([-0.35, -0.6, 0.75]);
  const faces = tris.map(([A, B0, C0]) => {
    const c = mul(add(add(A, B0), C0), 1 / 3);
    let B = B0;
    let C = C0;
    // A no topo do triângulo; B à direita e C à esquerda, com a normal para fora
    let e1 = unit(sub(B, C));
    let e2 = unit(sub(mul(add(B, C), 0.5), A));
    if (dot(cross(e1, e2), c) < 0) {
      [B, C] = [C, B];
      e1 = unit(sub(B, C));
      e2 = unit(sub(mul(add(B, C), 0.5), A));
    }
    const normal = cross(e1, e2);
    return {
      n: 0,
      e1,
      e2,
      normal,
      c: mul(c, scale),
      shade: 0.6 + 0.4 * Math.max(0, dot(normal, light)),
    };
  });
  // números: faces opostas somam 21, como num d20 de verdade
  let next = 1;
  for (const f of faces) {
    if (f.n) continue;
    const opp = faces.find((g) => !g.n && g !== f && dot(g.normal, f.normal) < -0.99);
    f.n = next;
    if (opp) opp.n = 21 - next;
    next++;
  }
  return faces;
}

const FACES = buildFaces();

const faceTransform = (f: Face) =>
  `matrix3d(${[...f.e1, 0, ...f.e2, 0, ...f.normal, 0, ...f.c, 1].map((x) => +x.toFixed(5)).join(",")})`;

/** Ângulos de rotateX/Y/Z que deixam a face de frente para quem olha. */
function eulerFor(f: Face) {
  // R tem como linhas e1, e2 e a normal; R = Rx(a)·Ry(b)·Rz(c)
  const m02 = f.e1[2];
  const m12 = f.e2[2];
  const m22 = f.normal[2];
  const m01 = f.e1[1];
  const m00 = f.e1[0];
  const b = Math.asin(Math.max(-1, Math.min(1, m02)));
  const a = Math.atan2(-m12, m22);
  const c = Math.atan2(-m01, m00);
  const deg = (r: number) => (r * 180) / Math.PI;
  return { a: deg(a), b: deg(b), c: deg(c) };
}

// ---------- componentes ----------

function Die3D({
  value,
  crit,
  skin,
  onLanded,
}: {
  value: number;
  crit: boolean;
  skin?: string | undefined;
  onLanded: () => void;
}) {
  const spinRef = useRef<HTMLDivElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);
  const sk = diceSkin(skin);
  const fill = sk?.fill ?? "oklch(0.56 0.2 22)";
  const stroke = sk?.stroke ?? "oklch(0.75 0.17 22)";
  const text = sk?.text ?? "#fff";

  useEffect(() => {
    const face = FACES.find((f) => f.n === Math.max(1, Math.min(20, value))) ?? FACES[0]!;
    const { a, b, c } = eulerFor(face);
    const end = `rotateX(${a}deg) rotateY(${b}deg) rotateZ(${c}deg)`;
    const start = `rotateX(${a + 900 + Math.random() * 180}deg) rotateY(${b - 540 - Math.random() * 180}deg) rotateZ(${c + 360}deg)`;
    const spin = spinRef.current?.animate([{ transform: start }, { transform: end }], {
      duration: 1150,
      easing: "cubic-bezier(.15,.65,.25,1)",
      fill: "forwards",
    });
    const dx = (Math.random() - 0.5) * 30;
    dropRef.current?.animate(
      [
        { transform: `translate(${dx}vw, -70vh) scale(.6)`, opacity: 0 },
        { transform: `translate(${dx / 3}vw, 0) scale(1.05)`, opacity: 1, offset: 0.55 },
        { transform: `translate(${dx / 6}vw, -6vh) scale(1)`, offset: 0.72 },
        { transform: "translate(0, 0) scale(1)", opacity: 1 },
      ],
      { duration: 1150, easing: "ease-out", fill: "forwards" },
    );
    const t = setTimeout(onLanded, 1150);
    return () => {
      clearTimeout(t);
      spin?.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <div ref={dropRef} className="relative" style={{ width: 130, height: 130, perspective: 900 }}>
      <div
        className={`absolute inset-0 rounded-full blur-2xl transition-opacity duration-500 ${crit ? "bg-emerald-400/50" : "bg-primary/30"}`}
      />
      <div ref={spinRef} className="absolute inset-0" style={{ transformStyle: "preserve-3d" }}>
        {FACES.map((f) => (
          <div
            key={f.n}
            className="absolute flex items-end justify-center"
            style={{
              left: `calc(50% - ${EDGE / 2}px)`,
              top: `calc(50% - ${(2 * H) / 3}px)`,
              width: EDGE,
              height: H,
              transformOrigin: `${EDGE / 2}px ${(2 * H) / 3}px`,
              transform: faceTransform(f),
              backfaceVisibility: "hidden",
              clipPath: "polygon(50% 0, 100% 100%, 0 100%)",
              background: `linear-gradient(160deg, ${stroke}, ${fill})`,
              filter: `brightness(${f.shade})`,
            }}
          >
            <span
              className="mb-[13px] font-display text-[19px] font-bold leading-none"
              style={{ color: text, textShadow: "0 1px 2px rgba(0,0,0,.6)" }}
            >
              {f.n}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

type Toast = RollEvent & { id: number };

function ResultCard({ t, onClose }: { t: Toast; onClose: () => void }) {
  const pair = t.attack != null || t.damage != null;
  return (
    <div
      className={`pointer-events-auto w-72 animate-[fm-slide-in_.35s_ease-out] rounded-xl border bg-card/95 p-3 shadow-[0_12px_40px_-12px_rgba(0,0,0,.9)] backdrop-blur ${t.crit ? "border-emerald-400/70" : "border-primary/60"}`}
    >
      <div className="flex items-start gap-3">
        <DiceHex skin={t.skin} value={t.d20 ?? null} className="mt-1 size-10" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-foreground">{t.title}</div>
          {pair ? (
            <div className="mt-1 flex items-center gap-4">
              {t.attack != null && (
                <div className="text-center">
                  <div
                    className={`font-display text-2xl font-bold ${t.crit ? "text-emerald-400" : "text-foreground"}`}
                  >
                    {t.attack}
                  </div>
                  <div className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                    Ataque
                  </div>
                </div>
              )}
              {t.attack != null && t.damage != null && <div className="h-8 w-px bg-white/15" />}
              {t.damage != null && (
                <div className="text-center">
                  <div
                    className={`font-display text-2xl font-bold ${t.crit ? "text-emerald-400" : "text-foreground"}`}
                  >
                    {t.damage}
                  </div>
                  <div className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                    {t.crit ? "Dano crítico" : "Dano"}
                  </div>
                </div>
              )}
            </div>
          ) : (
            t.total != null && (
              <div
                className={`font-display text-2xl font-bold ${t.crit ? "text-emerald-400" : "text-foreground"}`}
              >
                {t.total}
              </div>
            )
          )}
          {t.detail && (
            <div className="mt-0.5 line-clamp-2 text-[10px] text-muted-foreground">{t.detail}</div>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-muted-foreground hover:text-foreground"
          aria-label="Fechar"
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}

/** Fica no layout do app: escuta as rolagens e mostra dado + resultado. */
export function DiceRoller() {
  const [die, setDie] = useState<(RollEvent & { id: number }) | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const idRef = useRef(0);

  const push = (e: RollEvent) => {
    const id = ++idRef.current;
    setToasts((l) => [...l.slice(-3), { ...e, id }]);
    setTimeout(() => setToasts((l) => l.filter((x) => x.id !== id)), 7000);
  };

  useEffect(
    () =>
      onRoll((e) => {
        if (e.d20 && dice3dEnabled()) setDie({ ...e, id: ++idRef.current });
        else push(e);
      }),
    [],
  );

  return (
    <>
      {die && (
        <div className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center">
          <Die3D
            key={die.id}
            value={die.d20!}
            crit={!!die.crit}
            skin={die.skin}
            onLanded={() => {
              push(die);
              const id = die.id;
              setTimeout(() => setDie((d) => (d?.id === id ? null : d)), 700);
            }}
          />
        </div>
      )}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[71] flex flex-col items-end gap-2">
        {toasts.map((t) => (
          <ResultCard
            key={t.id}
            t={t}
            onClose={() => setToasts((l) => l.filter((x) => x.id !== t.id))}
          />
        ))}
      </div>
    </>
  );
}
