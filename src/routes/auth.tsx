import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { siteUrl } from "@/lib/site-url";
import { useEffect, useState } from "react";
import { ArrowLeft, BookOpen, Download, Eye, EyeOff, MessageSquare, Swords } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Logo, LogoMark } from "@/components/Logo";
import { oauthReturnPath } from "@/lib/oauth-return-path";

const NEXT_KEY = "fichamaker:auth-next";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Entrar — FichaMaker" },
      {
        name: "description",
        content: "Acesse o FichaMaker, sua plataforma de IA para RPG de mesa.",
      },
    ],
  }),
  validateSearch: (
    s: Record<string, unknown>,
  ): { next?: string | undefined; mode?: "login" | "signup" | "reset" | undefined } => ({
    next: s["next"] === undefined ? undefined : oauthReturnPath(s["next"]),
    mode:
      s["mode"] === "signup" || s["mode"] === "reset" || s["mode"] === "login"
        ? s["mode"]
        : undefined,
  }),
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

type Mode = "login" | "signup" | "forgot" | "reset";

function AuthPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const next = search.next ?? "/";
  const [mode, setMode] = useState<Mode>(search.mode ?? "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unconfirmed, setUnconfirmed] = useState(false);

  useEffect(() => {
    if (next !== "/") sessionStorage.setItem(NEXT_KEY, next);
    // No modo "reset" a sessão vem do link de recuperação: fica aqui para definir a senha nova.
    if (search.mode === "reset") return;
    const go = () => {
      const target = oauthReturnPath(sessionStorage.getItem(NEXT_KEY) ?? next);
      sessionStorage.removeItem(NEXT_KEY);
      if (target !== "/") window.location.assign(target);
      else navigate({ to: "/chat" });
    };
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") {
        setMode("reset");
        return;
      }
      if (session) go();
    });
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) go();
    });
    return () => sub.subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate]);

  function switchMode(m: Mode) {
    setMode(m);
    setError(null);
    setMessage(null);
    setUnconfirmed(false);
  }

  function confirmRedirect() {
    return siteUrl(next === "/" ? "/auth" : `/auth?next=${encodeURIComponent(next)}`);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);
    setUnconfirmed(false);
    try {
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: confirmRedirect() },
        });
        if (error) throw error;
        setMessage(
          "Conta criada! Abra o link que enviamos para o seu e-mail para confirmar o cadastro.",
        );
      } else if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: siteUrl("/auth?mode=reset"),
        });
        if (error) throw error;
        setMessage(
          "Se existir uma conta com este e-mail, enviamos um link para criar uma senha nova.",
        );
      } else {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        setMessage("Senha alterada! Entrando...");
        setTimeout(() => navigate({ to: "/chat" }), 900);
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
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: confirmRedirect() },
    });
    setLoading(false);
    if (error) setError(authErrorMessage(error));
    else {
      setUnconfirmed(false);
      setMessage("Enviamos um novo link de confirmação para o seu e-mail.");
    }
  }

  const titles: Record<Mode, [string, string]> = {
    login: ["Bem-vindo de volta", "Entre para continuar suas fichas e conversas."],
    signup: ["Crie sua conta", "Grátis. Só precisa de e-mail e senha."],
    forgot: ["Esqueceu a senha?", "Mandamos um link para você criar uma nova."],
    reset: ["Crie uma senha nova", "Escolha a senha que vai usar daqui pra frente."],
  };
  const submitLabel: Record<Mode, string> = {
    login: "Entrar",
    signup: "Criar conta",
    forgot: "Enviar link",
    reset: "Salvar senha",
  };
  const input =
    "w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-sm text-foreground transition-colors placeholder:text-muted-foreground/70 focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-ring/20";

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      {/* Painel da marca (telas grandes) */}
      <aside className="relative hidden overflow-hidden border-r border-white/[0.06] lg:block">
        <div className="absolute inset-0 [background:radial-gradient(40rem_26rem_at_20%_0%,oklch(0.56_0.2_22/16%),transparent_70%)]" />
        <div className="absolute inset-0 opacity-40 [background-image:linear-gradient(oklch(1_0_0/4%)_1px,transparent_1px),linear-gradient(90deg,oklch(1_0_0/4%)_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_at_top_left,black_25%,transparent_70%)]" />
        <LogoMark className="absolute -bottom-24 -right-24 size-[28rem] opacity-[0.05]" />
        <div className="relative flex h-full flex-col p-12">
          <Link to="/" className="w-fit">
            <Logo size="size-9" text="text-2xl" />
          </Link>
          <div className="my-auto max-w-md">
            <h2 className="font-logo text-4xl font-black leading-tight text-foreground">
              A mesa inteira, <span className="text-primary">organizada</span>.
            </h2>
            <p className="mt-4 text-muted-foreground">
              Fichas, livros e um mestre com IA que conhece seus personagens.
            </p>
            <ul className="mt-10 space-y-5">
              {[
                [MessageSquare, "Chat que lê suas fichas e seus livros"],
                [Download, "Importação direta do C.R.I.S."],
                [BookOpen, "Biblioteca de PDFs de qualquer tamanho"],
                [Swords, "Combates online narrados por IA"],
              ].map(([Icon, text]) => {
                const I = Icon as typeof MessageSquare;
                return (
                  <li
                    key={text as string}
                    className="flex items-center gap-3 text-sm text-foreground/85"
                  >
                    <span className="flex size-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04]">
                      <I className="size-4 text-primary" />
                    </span>
                    {text as string}
                  </li>
                );
              })}
            </ul>
          </div>
          <p className="text-xs text-muted-foreground">© {new Date().getFullYear()} FichaMaker</p>
        </div>
      </aside>

      {/* Formulário */}
      <main className="relative flex items-center justify-center px-5 py-12">
        <Link
          to="/"
          className="absolute left-5 top-5 flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> Início
        </Link>
        <div className="w-full max-w-sm animate-rise">
          <div className="mb-8 lg:hidden">
            <Logo size="size-9" text="text-2xl" />
          </div>
          <h1 className="font-logo text-3xl font-black tracking-tight text-foreground">
            {titles[mode][0]}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">{titles[mode][1]}</p>

          {(mode === "login" || mode === "signup") && (
            <div className="mt-8 grid grid-cols-2 rounded-xl border border-white/10 bg-black/30 p-1 text-sm">
              {(["login", "signup"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => switchMode(m)}
                  className={`rounded-lg py-2 font-medium transition-colors ${mode === m ? "bg-secondary text-foreground shadow" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {m === "login" ? "Entrar" : "Criar conta"}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-3">
            {mode !== "reset" && (
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-muted-foreground">
                  E-mail
                </span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seu@email.com"
                  className={input}
                />
              </label>
            )}
            {mode !== "forgot" && (
              <label className="block">
                <span className="mb-1.5 flex items-center justify-between text-xs font-medium text-muted-foreground">
                  {mode === "reset" ? "Senha nova" : "Senha"}
                  {mode === "login" && (
                    <button
                      type="button"
                      onClick={() => switchMode("forgot")}
                      className="text-xs text-muted-foreground hover:text-primary"
                    >
                      Esqueci a senha
                    </button>
                  )}
                </span>
                <span className="relative block">
                  <input
                    type={show ? "text" : "password"}
                    required
                    minLength={6}
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo de 6 caracteres"
                    className={`${input} pr-11`}
                  />
                  <button
                    type="button"
                    onClick={() => setShow(!show)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    aria-label={show ? "Esconder senha" : "Mostrar senha"}
                  >
                    {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </span>
              </label>
            )}

            {error && (
              <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}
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
            {message && (
              <p className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-sm text-foreground">
                {message}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="mt-2 w-full rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground shadow-[0_10px_28px_-10px_var(--crimson-glow)] transition-all hover:brightness-110 active:scale-[0.99] disabled:opacity-50"
            >
              {loading ? "Aguarde..." : submitLabel[mode]}
            </button>
          </form>

          {(mode === "forgot" || mode === "reset") && (
            <button
              type="button"
              onClick={() => switchMode("login")}
              className="mt-5 text-sm text-muted-foreground hover:text-foreground"
            >
              ← Voltar para entrar
            </button>
          )}
          {mode === "signup" && (
            <p className="mt-6 text-xs leading-relaxed text-muted-foreground">
              Ao criar a conta você recebe um e-mail de confirmação. Confira também a caixa de spam.
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
