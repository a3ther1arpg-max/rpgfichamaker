import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Dices } from "lucide-react";
import { oauthReturnPath } from "@/lib/oauth-return-path";

const NEXT_KEY = "fichamaker:auth-next";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Entrar — FichaMaker" },
      { name: "description", content: "Acesse o FichaMaker, sua plataforma de IA para RPG de mesa." },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { next?: string | undefined } => ({ next: s['next'] === undefined ? undefined : oauthReturnPath(s['next']) }),
  component: AuthPage,
});

function authErrorMessage(err: unknown): string {
  const code = (err as { code?: string } | null)?.code;
  switch (code) {
    case "invalid_credentials":
      return "E-mail ou senha incorretos.";
    case "email_not_confirmed":
      return "Confirme seu e-mail antes de entrar. Procure o link na caixa de entrada (ou no spam).";
    case "user_already_exists":
    case "email_exists":
      return "Já existe uma conta com este e-mail. Tente entrar.";
    case "weak_password":
      return "Senha fraca. Use pelo menos 6 caracteres.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Muitas tentativas. Aguarde alguns minutos e tente de novo.";
  }
  return err instanceof Error && err.message ? err.message : "Algo deu errado. Tente novamente.";
}

function AuthPage() {
  const navigate = useNavigate();
  const next = Route.useSearch().next ?? "/";
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (next !== "/") sessionStorage.setItem(NEXT_KEY, next);
    const go = () => {
      const target = oauthReturnPath(sessionStorage.getItem(NEXT_KEY) ?? next);
      sessionStorage.removeItem(NEXT_KEY);
      if (target !== "/") window.location.assign(target);
      else navigate({ to: "/chat" });
    };
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) go();
    });
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) go();
    });
    return () => sub.subscription.unsubscribe();
  }, [navigate]);

  const [unconfirmed, setUnconfirmed] = useState(false);

  function confirmRedirect() {
    return new URL(next === "/" ? "/auth" : `/auth?next=${encodeURIComponent(next)}`, window.location.origin).href;
  }

  async function handleEmail(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);
    setUnconfirmed(false);
    try {
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: confirmRedirect() },
        });
        if (error) throw error;
        setMessage("Conta criada! Abra o link que enviamos para o seu e-mail para confirmar o cadastro.");
      }
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === "email_not_confirmed") setUnconfirmed(true);
      setError(authErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function resendConfirmation() {
    setLoading(true);
    setError(null);
    const { error } = await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: confirmRedirect() } });
    setLoading(false);
    if (error) setError(authErrorMessage(error));
    else {
      setUnconfirmed(false);
      setMessage("Enviamos um novo link de confirmação para o seu e-mail.");
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
            <Dices className="size-7" />
          </div>
          <h1 className="font-display text-3xl font-bold text-glow-crimson text-foreground">FichaMaker</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Seu mestre de jogo com IA para qualquer sistema de RPG
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-6 shadow-2xl">
          <h2 className="mb-4 text-center text-sm font-medium text-muted-foreground">
            {mode === "login" ? "Entre com seu e-mail e senha" : "Crie sua conta com e-mail e senha"}
          </h2>

          <form onSubmit={handleEmail} className="space-y-3">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="seu@email.com"
              className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Senha (mín. 6 caracteres)"
              className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
            {error && <p className="text-sm text-destructive">{error}</p>}
            {unconfirmed && (
              <button
                type="button"
                onClick={resendConfirmation}
                disabled={loading}
                className="text-sm text-primary underline-offset-4 hover:underline disabled:opacity-50"
              >
                Reenviar e-mail de confirmação
              </button>
            )}
            {message && <p className="text-sm text-primary">{message}</p>}
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
            >
              {loading ? "Aguarde..." : mode === "login" ? "Entrar" : "Criar conta"}
            </button>
          </form>

          <button
            type="button"
            onClick={() => {
              setMode(mode === "login" ? "signup" : "login");
              setError(null);
              setMessage(null);
              setUnconfirmed(false);
            }}
            className="mt-4 w-full text-center text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            {mode === "login" ? "Não tem conta? Cadastre-se" : "Já tem conta? Entre"}
          </button>
        </div>
      </div>
    </div>
  );
}
