// Rolagens da ficha viram um evento global: o dado 3D cai na tela e o resultado
// desliza no canto inferior direito (vale mesmo com a ficha rolada para baixo).

export type RollEvent = {
  /** nome da rolagem (arma, perícia, ritual) */
  title: string;
  /** dado de d20 que valeu (mostrado no dado 3D) */
  d20?: number | undefined;
  /** total do teste de ataque */
  attack?: number | null | undefined;
  /** total do dano */
  damage?: number | null | undefined;
  /** total de uma rolagem comum (perícia, dano solto, cura) */
  total?: number | null | undefined;
  crit?: boolean | undefined;
  detail?: string | undefined;
  skin?: string | undefined;
};

const NAME = "fm:roll";

export function emitRoll(e: RollEvent) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<RollEvent>(NAME, { detail: e }));
}

export function onRoll(fn: (e: RollEvent) => void) {
  const h = (ev: Event) => fn((ev as CustomEvent<RollEvent>).detail);
  window.addEventListener(NAME, h);
  return () => window.removeEventListener(NAME, h);
}

const KEY_3D = "fm:dice3d";
/** Animação 3D ligada? (padrão: sim; respeita "reduzir movimento" do sistema) */
export function dice3dEnabled() {
  if (typeof window === "undefined") return false;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
  return localStorage.getItem(KEY_3D) !== "off";
}
export function setDice3d(on: boolean) {
  localStorage.setItem(KEY_3D, on ? "on" : "off");
}
