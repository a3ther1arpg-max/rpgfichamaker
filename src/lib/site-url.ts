/**
 * Endereço público do site para links de e-mail (confirmação, troca de senha/e-mail).
 * Usa sempre o endereço oficial, para que um link criado a partir de um endereço de teste
 * da Vercel (que pede login da Vercel) ou do localhost não vá parar no lugar errado.
 */
export function siteUrl(path = "/"): string {
  const official = (import.meta.env["VITE_SITE_URL"] as string | undefined)?.replace(/\/+$/, "");
  const here = typeof window !== "undefined" ? window.location.origin : "";
  const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(here);
  const base = local || !official ? here : official;
  return new URL(path, base || official || "https://rpgfichamake.vercel.app").href;
}
