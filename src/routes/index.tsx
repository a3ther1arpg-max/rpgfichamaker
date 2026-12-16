import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowRight, BookOpen, Check, Dices, Download, Link2, MessageSquare, ScrollText, Send, Sparkles, Swords, Users } from "lucide-react";
import { Logo, LogoMark } from "@/components/Logo";
import { useSession } from "@/hooks/use-session";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "FichaMaker — Fichas, livros e um mestre de RPG com IA" },
      {
        name: "description",
        content:
          "Crie e gerencie fichas de Ordem Paranormal e Tormenta20, importe do C.R.I.S., guarde seus livros e jogue combates online narrados por IA.",
      },
      { property: "og:title", content: "FichaMaker — Fichas e mestre de RPG com IA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: Landing,
});

const FEATURES = [
  {
    icon: MessageSquare,
    title: "Mestre de RPG com IA",
    text: "Pergunte regras, peça NPCs e criaturas, role dados. A IA consulta seus livros e suas fichas antes de responder.",
  },
  {
    icon: ScrollText,
    title: "Fichas completas e vivas",
    text: "Ordem Paranormal no estilo C.R.I.S. e Tormenta20: atributos, perícias, rituais e inventário, com rolagem num clique e salvamento automático.",
  },
  {
    icon: Download,
    title: "Importe do C.R.I.S.",
    text: "Cole o link da sua ficha e ela vem inteira — atributos, perícias, rituais, poderes e itens. Também aceita PDF.",
  },
  {
    icon: BookOpen,
    title: "Biblioteca de livros",
    text: "Envie os PDFs dos seus livros de regras e suplementos, de qualquer tamanho. Abra quando quiser e deixe a IA usar como fonte.",
  },
  {
    icon: Swords,
    title: "Combates online",
    text: "Monte a cena, chame os jogadores por um link e deixe a IA narrar a ameaça, rolar os dados e aplicar dano e sanidade.",
  },
  {
    icon: Link2,
    title: "Compartilhe e conecte",
    text: "Gere um link público da ficha para o mestre e use suas fichas direto no Claude pelo conector MCP.",
  },
];

const STEPS = [
  { n: "01", title: "Crie sua conta", text: "Só e-mail e senha. Leva um minuto." },
  { n: "02", title: "Traga seus personagens", text: "Importe do C.R.I.S., crie em branco ou peça para a IA montar." },
  { n: "03", title: "Jogue", text: "Use a ficha na mesa, consulte regras e rode combates com a IA." },
];

function Landing() {
  const { session } = useSession();
  const loggedIn = !!session;

  return (
    <div className="h-screen overflow-y-auto scroll-smooth scrollbar-thin-dark">
      {/* ---------- Topo ---------- */}
      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-background/70 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-5">
          <Link to="/" className="shrink-0">
            <Logo size="size-8" text="text-xl" />
          </Link>
          <nav className="hidden items-center gap-6 text-sm text-muted-foreground md:flex">
            <a href="#funcionalidades" className="transition-colors hover:text-foreground">Funcionalidades</a>
            <a href="#como-funciona" className="transition-colors hover:text-foreground">Como funciona</a>
            <a href="#feedback" className="transition-colors hover:text-foreground">Feedback</a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {loggedIn ? (
              <Link to="/chat" className="flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-[0_8px_24px_-8px_var(--crimson-glow)] transition-all hover:brightness-110">
                Abrir o app <ArrowRight className="size-4" />
              </Link>
            ) : (
              <>
                <Link to="/auth" className="rounded-lg px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-white/5">
                  Entrar
                </Link>
                <Link
                  to="/auth"
                  search={{ mode: "signup" }}
                  className="hidden rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-[0_8px_24px_-8px_var(--crimson-glow)] transition-all hover:brightness-110 sm:block"
                >
                  Criar conta
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* ---------- Hero ---------- */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 [background:radial-gradient(50rem_24rem_at_50%_-5%,oklch(0.56_0.2_22/14%),transparent_70%)]" />
        <div className="pointer-events-none absolute inset-0 opacity-[0.35] [background-image:linear-gradient(oklch(1_0_0/4%)_1px,transparent_1px),linear-gradient(90deg,oklch(1_0_0/4%)_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_75%)]" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-5 pb-20 pt-16 lg:grid-cols-[1.05fr_1fr] lg:pt-24">
          <div className="animate-rise">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs text-muted-foreground">
              <Sparkles className="size-3.5 text-primary" /> Ordem Paranormal · Tormenta20 · e mais
            </span>
            <h1 className="mt-6 font-logo text-4xl font-black leading-[1.05] tracking-tight text-foreground sm:text-5xl lg:text-6xl">
              Suas fichas, seus livros e um <span className="text-primary">mestre com IA</span> num só lugar.
            </h1>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              O FichaMaker cria, guarda e organiza fichas de RPG de mesa, importa seus personagens do C.R.I.S., lê os seus livros e narra combates online
              para o seu grupo.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <CtaLink loggedIn={loggedIn}
                className="group flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-[0_12px_32px_-10px_var(--crimson-glow)] transition-all hover:brightness-110"
              >
                {loggedIn ? "Abrir o FichaMaker" : "Começar grátis"}
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              </CtaLink>
              <a href="#funcionalidades" className="rounded-xl border border-white/10 px-5 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-white/5">
                Ver o que tem
              </a>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted-foreground">
              {["Grátis", "Importa do C.R.I.S.", "Salva sozinho"].map((t) => (
                <span key={t} className="flex items-center gap-1.5">
                  <Check className="size-3.5 text-primary" /> {t}
                </span>
              ))}
            </div>
          </div>

          <HeroPreview />
        </div>
      </section>

      {/* ---------- Funcionalidades ---------- */}
      <section id="funcionalidades" className="scroll-mt-20 border-t border-white/[0.06]">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <SectionTitle kicker="Funcionalidades" title="Tudo que a sua mesa precisa" text="Do primeiro personagem ao combate final — sem planilha, sem caderno perdido." />
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f, i) => (
              <div
                key={f.title}
                style={{ animationDelay: `${i * 60}ms` }}
                className="group animate-rise rounded-2xl border border-white/[0.07] bg-card/60 p-6 hover-crimson"
              >
                <span className="flex size-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] transition-colors group-hover:border-primary/40 group-hover:bg-primary/10">
                  <f.icon className="size-5 text-foreground transition-colors group-hover:text-primary" />
                </span>
                <h3 className="mt-5 text-base font-semibold text-foreground">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- Como funciona ---------- */}
      <section id="como-funciona" className="scroll-mt-20 border-t border-white/[0.06] bg-black/20">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <SectionTitle kicker="Como funciona" title="Em três passos você já está jogando" />
          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {STEPS.map((s) => (
              <div key={s.n} className="relative rounded-2xl border border-white/[0.07] p-6">
                <span className="font-logo text-4xl font-black text-white/[0.08]">{s.n}</span>
                <h3 className="mt-2 text-lg font-semibold text-foreground">{s.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{s.text}</p>
                <span className="absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-primary/60 to-transparent" />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- Feedback ---------- */}
      <section id="feedback" className="scroll-mt-20 border-t border-white/[0.06]">
        <div className="mx-auto grid max-w-6xl gap-12 px-5 py-20 lg:grid-cols-[1fr_1.1fr]">
          <div>
            <SectionTitle
              left
              kicker="Feedback"
              title="Ajude a melhorar o FichaMaker"
              text="Achou um bug, sente falta de algo ou tem uma ideia? Conta pra gente. Toda mensagem é lida."
            />
            <ul className="mt-8 space-y-3 text-sm text-muted-foreground">
              {["Sugestões de funcionalidades", "Problemas e bugs", "Sistemas de RPG que você quer ver aqui"].map((t) => (
                <li key={t} className="flex items-center gap-2">
                  <span className="size-1.5 rounded-full bg-primary" /> {t}
                </li>
              ))}
            </ul>
          </div>
          <FeedbackForm userId={session?.user.id ?? null} />
        </div>
      </section>

      {/* ---------- Chamada final + rodapé ---------- */}
      <section className="border-t border-white/[0.06]">
        <div className="mx-auto max-w-6xl px-5 py-16">
          <div className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-card/60 px-8 py-12 text-center">
            <div className="pointer-events-none absolute inset-0 [background:radial-gradient(30rem_12rem_at_50%_0%,oklch(0.56_0.2_22/16%),transparent_70%)]" />
            <LogoMark className="relative mx-auto size-12" />
            <h2 className="relative mt-5 font-logo text-3xl font-black text-foreground">Sua próxima sessão começa aqui.</h2>
            <CtaLink loggedIn={loggedIn}
              className="relative mt-7 inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground shadow-[0_12px_32px_-10px_var(--crimson-glow)] transition-all hover:brightness-110"
            >
              {loggedIn ? "Abrir o FichaMaker" : "Criar minha conta"} <ArrowRight className="size-4" />
            </CtaLink>
          </div>
        </div>
        <footer className="border-t border-white/[0.06]">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-xs text-muted-foreground">
            <Logo size="size-6" text="text-sm" />
            <span>Feito para mesas de RPG. Ordem Paranormal e Tormenta20 pertencem aos seus autores.</span>
          </div>
        </footer>
      </section>
    </div>
  );
}

/** Leva ao app (logado) ou à criação de conta. */
function CtaLink({ loggedIn, className, children }: { loggedIn: boolean; className: string; children: React.ReactNode }) {
  return loggedIn ? (
    <Link to="/chat" className={className}>
      {children}
    </Link>
  ) : (
    <Link to="/auth" search={{ mode: "signup" }} className={className}>
      {children}
    </Link>
  );
}

function SectionTitle({ kicker, title, text, left }: { kicker: string; title: string; text?: string; left?: boolean }) {
  return (
    <div className={left ? "" : "mx-auto max-w-2xl text-center"}>
      <p className="text-xs font-semibold uppercase tracking-[0.25em] text-primary">{kicker}</p>
      <h2 className="mt-3 font-logo text-3xl font-black tracking-tight text-foreground sm:text-4xl">{title}</h2>
      {text && <p className="mt-4 text-muted-foreground">{text}</p>}
    </div>
  );
}

/** Prévia ilustrativa: um pedaço de ficha + uma conversa com a IA. */
function HeroPreview() {
  const attrs = [
    ["AGI", 2],
    ["FOR", 1],
    ["INT", 3],
    ["PRE", 2],
    ["VIG", 1],
  ] as const;
  return (
    <div className="relative mx-auto w-full max-w-md animate-rise [animation-delay:120ms] lg:max-w-none">
      <div className="absolute -inset-6 rounded-[2rem] bg-primary/10 blur-3xl" />
      <div className="relative rounded-2xl border border-white/10 bg-card/80 p-5 shadow-[0_40px_100px_-40px_rgba(0,0,0,0.9)] backdrop-blur">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 font-logo text-lg font-black text-foreground">A</span>
          <div>
            <div className="text-sm font-semibold text-foreground">Agente Arthur</div>
            <div className="text-xs text-muted-foreground">Ocultista · NEX 35%</div>
          </div>
          <span className="ml-auto rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-muted-foreground">Ordem Paranormal</span>
        </div>
        <div className="mt-5 grid grid-cols-5 gap-2">
          {attrs.map(([k, v]) => (
            <div key={k} className="rounded-xl border border-white/10 bg-black/30 py-2 text-center">
              <div className="font-display text-xl font-bold text-foreground">{v}</div>
              <div className="text-[9px] font-bold tracking-widest text-muted-foreground">{k}</div>
            </div>
          ))}
        </div>
        <div className="mt-4 space-y-2">
          {[
            ["Vida", 72, "from-[oklch(0.42_0.17_22)] to-[oklch(0.56_0.2_22)]", "18/25"],
            ["Sanidade", 55, "from-[oklch(0.32_0.12_300)] to-[oklch(0.45_0.16_300)]", "22/40"],
            ["Esforço", 80, "from-[oklch(0.5_0.13_60)] to-[oklch(0.66_0.15_65)]", "12/15"],
          ].map(([l, pct, grad, val]) => (
            <div key={l as string}>
              <div className="mb-1 flex justify-between text-[10px] uppercase tracking-wider text-muted-foreground">
                <span>{l}</span>
                <span className="text-foreground/80">{val}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-black/40">
                <div className={`h-full rounded-full bg-gradient-to-r ${grad}`} style={{ width: `${pct}%` }} />
              </div>
            </div>
          ))}
        </div>
        <div className="mt-5 space-y-2.5 border-t border-white/[0.06] pt-4 text-[13px]">
          <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-secondary px-3 py-2 text-foreground">Rola Ocultismo pro Arthur</div>
          <div className="flex gap-2">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-md border border-primary/30 bg-primary/10">
              <Dices className="size-3 text-primary" />
            </span>
            <div className="text-foreground/85">
              3d20 → <b className="text-foreground">17</b> + 10 = <b className="text-primary">27</b>. O símbolo na parede começa a fazer sentido…
            </div>
          </div>
        </div>
      </div>
      <div className="absolute -bottom-5 -left-4 hidden items-center gap-2 rounded-xl border border-white/10 bg-card/90 px-3 py-2 text-xs text-foreground shadow-xl backdrop-blur sm:flex">
        <Users className="size-4 text-primary" /> 4 jogadores no combate
      </div>
    </div>
  );
}

const KINDS = [
  { k: "sugestao", l: "Sugestão" },
  { k: "bug", l: "Bug" },
  { k: "elogio", l: "Elogio" },
  { k: "outro", l: "Outro" },
] as const;

function FeedbackForm({ userId }: { userId: string | null }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<(typeof KINDS)[number]["k"]>("sugestao");
  const [message, setMessage] = useState("");
  const [trap, setTrap] = useState(""); // campo invisível contra robôs
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (trap || message.trim().length < 3) return;
    setState("sending");
    const { error } = await supabase.from("feedback").insert({ name: name.trim() || null, kind, message: message.trim(), user_id: userId });
    if (error) {
      setState("error");
      setError(error.message);
      return;
    }
    setState("sent");
    setMessage("");
  }

  if (state === "sent") {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-card/60 p-10 text-center animate-rise">
        <span className="flex size-12 items-center justify-center rounded-full border border-primary/40 bg-primary/10">
          <Check className="size-6 text-primary" />
        </span>
        <h3 className="mt-4 text-lg font-semibold text-foreground">Valeu pelo feedback!</h3>
        <p className="mt-1 text-sm text-muted-foreground">Sua mensagem chegou. Ela ajuda a decidir o que vem a seguir.</p>
        <button type="button" onClick={() => setState("idle")} className="mt-5 text-sm font-semibold text-primary hover:underline">
          Enviar outra
        </button>
      </div>
    );
  }

  const input =
    "w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-sm text-foreground transition-colors placeholder:text-muted-foreground/70 focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-ring/20";
  return (
    <form onSubmit={submit} className="space-y-4 rounded-2xl border border-white/[0.08] bg-card/60 p-6">
      <div className="flex flex-wrap gap-2">
        {KINDS.map((k) => (
          <button
            key={k.k}
            type="button"
            onClick={() => setKind(k.k)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
              kind === k.k ? "border-primary/60 bg-primary/10 text-foreground" : "border-white/10 text-muted-foreground hover:text-foreground"
            }`}
          >
            {k.l}
          </button>
        ))}
      </div>
      <input className={input} placeholder="Seu nome (opcional)" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
      <textarea
        className={`${input} min-h-36 resize-y`}
        placeholder="O que podemos melhorar?"
        required
        minLength={3}
        maxLength={2000}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
      />
      <input tabIndex={-1} autoComplete="off" aria-hidden className="hidden" value={trap} onChange={(e) => setTrap(e.target.value)} />
      {state === "error" && <p className="text-sm text-destructive">Não foi possível enviar agora. {error}</p>}
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground">{message.length}/2000</span>
        <button
          type="submit"
          disabled={state === "sending" || message.trim().length < 3}
          className="flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-[0_10px_28px_-10px_var(--crimson-glow)] transition-all hover:brightness-110 disabled:opacity-50"
        >
          <Send className="size-4" /> {state === "sending" ? "Enviando..." : "Enviar feedback"}
        </button>
      </div>
    </form>
  );
}
