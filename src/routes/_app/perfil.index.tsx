import { createFileRoute } from "@tanstack/react-router";
import { siteUrl } from "@/lib/site-url";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  Camera,
  Check,
  Copy,
  Crown,
  ImagePlus,
  KeyRound,
  Loader2,
  Mail,
  Save,
  ScrollText,
  UserRound,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/use-session";
import { uploadImage } from "@/lib/upload-image";
import { useProfile } from "@/hooks/use-profile";
import { sheetTheme, themeStyle } from "@/lib/themes";
import { ThemeGrid } from "@/components/sheet/ThemeParts";

export const Route = createFileRoute("/_app/perfil/")({
  ssr: false,
  head: () => ({ meta: [{ title: "Perfil — FichaMaker" }] }),
  component: PerfilPage,
});

const input =
  "mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/60 focus:border-primary/50 focus:outline-none";
const lbl = "block text-xs font-semibold uppercase tracking-wider text-muted-foreground";
const BIO_MAX = 400;

function PerfilPage() {
  const { session } = useSession();
  const me = session?.user.id;
  const email = session?.user.email ?? "";
  const qc = useQueryClient();
  const { data: profile, error: profileError, isLoading } = useProfile();

  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [avatar, setAvatar] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [theme, setTheme] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [newEmail, setNewEmail] = useState("");
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
  const [copied, setCopied] = useState(false);
  const avatarRef = useRef<HTMLInputElement>(null);
  const bannerRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!profile) return;
    setName(profile.display_name ?? "");
    setBio(profile.bio ?? "");
    setAvatar(profile.avatar_url ?? null);
    setBanner(profile.banner_url ?? null);
    setTheme(profile.theme ?? undefined);
  }, [profile]);

  const { data: stats } = useQuery({
    queryKey: ["profile-stats", me],
    enabled: !!me,
    queryFn: async () => {
      const count = async (table: "characters" | "documents" | "campaign_members") => {
        const { count } = await supabase
          .from(table)
          .select("*", { count: "exact", head: true })
          .eq("user_id", me!);
        return count ?? 0;
      };
      const [fichas, livros, campanhas] = await Promise.all([
        count("characters"),
        count("documents"),
        count("campaign_members"),
      ]);
      return { fichas, livros, campanhas };
    },
  });
  const { data: playerCode } = useQuery({
    queryKey: ["player-code"],
    queryFn: async () => (await supabase.rpc("my_player_code")).data ?? null,
    retry: false,
  });

  const missing =
    profileError && /column|does not exist|schema cache/i.test((profileError as Error).message);

  async function pick(file: File | undefined, kind: "avatar" | "banner") {
    if (!file) return;
    setBusy(kind);
    setMsg(null);
    try {
      const url = await uploadImage(file, "perfil");
      if (kind === "avatar") setAvatar(url);
      else setBanner(url);
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!me) return;
    const nick = name.trim();
    if (nick.length < 2)
      return setMsg({ ok: false, text: "O apelido precisa de pelo menos 2 letras." });
    setBusy("save");
    setMsg(null);
    const { error } = await supabase.from("profiles").upsert({
      id: me,
      display_name: nick,
      bio: bio.trim() || null,
      avatar_url: avatar,
      banner_url: banner,
      theme: theme ?? null,
      updated_at: new Date().toISOString(),
    });
    if (!error) {
      // O nome também aparece nas campanhas e na conta
      await supabase.from("campaign_members").update({ display_name: nick }).eq("user_id", me);
      await supabase.auth.updateUser({ data: { full_name: nick, avatar_url: avatar } });
      qc.invalidateQueries({ queryKey: ["profile"] });
    }
    setBusy(null);
    setMsg(
      error
        ? {
            ok: false,
            text: /column|schema cache/i.test(error.message)
              ? "Rode o arquivo supabase/perfil.sql no Supabase."
              : error.message,
          }
        : { ok: true, text: "Perfil salvo." },
    );
  }

  async function changeEmail(e: React.FormEvent) {
    e.preventDefault();
    const v = newEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))
      return setMsg({ ok: false, text: "Digite um e-mail válido." });
    setBusy("email");
    const { error } = await supabase.auth.updateUser(
      { email: v },
      { emailRedirectTo: siteUrl("/perfil") },
    );
    setBusy(null);
    setMsg(
      error
        ? { ok: false, text: error.message }
        : {
            ok: true,
            text: `Enviamos um link de confirmação para ${v} (e, dependendo da configuração, também para o e-mail atual). A troca vale depois de confirmar.`,
          },
    );
    if (!error) setNewEmail("");
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    if (pass.length < 8)
      return setMsg({ ok: false, text: "A senha precisa de pelo menos 8 caracteres." });
    if (pass !== pass2) return setMsg({ ok: false, text: "As senhas não conferem." });
    setBusy("pass");
    const { error } = await supabase.auth.updateUser({ password: pass });
    setBusy(null);
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: "Senha alterada." });
    if (!error) {
      setPass("");
      setPass2("");
    }
  }

  if (isLoading)
    return (
      <div className="flex flex-1 items-center justify-center">
        <Loader2 className="size-6 animate-spin text-primary" />
      </div>
    );

  return (
    <div
      className="scrollbar-thin-dark flex-1 overflow-y-auto transition-[background] duration-700"
      style={themeStyle(sheetTheme(theme))}
    >
      {/* Capa */}
      <div className="group relative h-48 overflow-hidden sm:h-60">
        {banner ? (
          <img src={banner} alt="" className="size-full object-cover" />
        ) : (
          <div className="size-full bg-[radial-gradient(circle_at_25%_30%,oklch(0.42_0.17_22/0.55),transparent_55%),linear-gradient(135deg,oklch(0.18_0.02_22),oklch(0.09_0_0))]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/30 to-transparent" />
        <button
          type="button"
          onClick={() => bannerRef.current?.click()}
          className="absolute right-4 top-4 flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/50 px-3 py-1.5 text-xs font-semibold text-foreground opacity-80 backdrop-blur transition-opacity hover:opacity-100"
        >
          {busy === "banner" ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <ImagePlus className="size-3.5" />
          )}{" "}
          Trocar capa
        </button>
        <input
          ref={bannerRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => void pick(e.target.files?.[0], "banner")}
        />
      </div>

      <div className="relative z-10 mx-auto -mt-16 max-w-4xl px-4 pb-12 sm:px-6">
        <div className="relative flex flex-wrap items-end gap-5">
          <button
            type="button"
            onClick={() => avatarRef.current?.click()}
            className="group relative size-32 shrink-0 overflow-hidden rounded-2xl border-4 border-background bg-gradient-to-br from-primary/30 via-card to-card shadow-xl"
            title="Trocar foto"
          >
            {avatar ? (
              <img src={avatar} alt="" className="size-full object-cover" />
            ) : (
              <span className="flex size-full items-center justify-center font-logo text-5xl font-black text-foreground/80">
                {(name || email || "?").slice(0, 1).toUpperCase()}
              </span>
            )}
            <span className="absolute inset-0 flex items-center justify-center bg-black/55 opacity-0 transition-opacity group-hover:opacity-100">
              {busy === "avatar" ? (
                <Loader2 className="size-6 animate-spin text-white" />
              ) : (
                <Camera className="size-6 text-white" />
              )}
            </span>
          </button>
          <input
            ref={avatarRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => void pick(e.target.files?.[0], "avatar")}
          />
          <div className="min-w-0 flex-1 pb-2">
            <h1 className="truncate font-display text-3xl font-bold tracking-wide text-foreground">
              {name || "Seu perfil"}
            </h1>
            <p className="text-sm text-muted-foreground">{email}</p>
          </div>
          <div className="flex gap-2 pb-2">
            {[
              { l: "Fichas", v: stats?.fichas, I: ScrollText },
              { l: "Livros", v: stats?.livros, I: BookOpen },
              { l: "Campanhas", v: stats?.campanhas, I: Crown },
            ].map(({ l, v, I }) => (
              <div
                key={l}
                className="rounded-xl border border-border bg-card/60 px-3 py-2 text-center"
              >
                <div className="flex items-center justify-center gap-1 font-display text-lg font-bold text-foreground">
                  <I className="size-4 text-primary" /> {v ?? "—"}
                </div>
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  {l}
                </div>
              </div>
            ))}
          </div>
        </div>

        {missing && (
          <p className="mt-6 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
            Para salvar bio, foto e capa, rode o arquivo <code>supabase/perfil.sql</code> no
            Supabase (SQL Editor).
          </p>
        )}
        {msg && (
          <p
            className={`mt-6 rounded-xl border px-4 py-3 text-sm animate-rise ${msg.ok ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-100" : "border-destructive/40 bg-destructive/10 text-destructive"}`}
          >
            {msg.text}
          </p>
        )}

        <div className="mt-8 grid gap-6 lg:grid-cols-[1.3fr_1fr]">
          <form
            onSubmit={saveProfile}
            className="animate-rise space-y-4 rounded-2xl border border-border bg-card/50 p-5"
          >
            <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-foreground">
              <UserRound className="size-4 text-primary" /> Perfil
            </h2>
            <label className={lbl}>
              Apelido
              <input
                className={input}
                value={name}
                maxLength={40}
                onChange={(e) => setName(e.target.value)}
                placeholder="Como você aparece nas campanhas"
              />
            </label>
            <label className={lbl}>
              Bio
              <textarea
                className={`${input} min-h-28 resize-y`}
                value={bio}
                maxLength={BIO_MAX}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Quem você é na mesa: mestre, jogador, sistemas favoritos..."
              />
              <span className="mt-1 block text-right text-[10px] font-normal normal-case tracking-normal text-muted-foreground">
                {bio.length}/{BIO_MAX}
              </span>
            </label>
            <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-black/20 px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Código de jogador
                </div>
                <div className="font-display text-lg font-bold tracking-[0.3em] text-foreground">
                  {playerCode ?? "······"}
                </div>
              </div>
              <button
                type="button"
                disabled={!playerCode}
                onClick={() => {
                  void navigator.clipboard.writeText(playerCode ?? "");
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="rounded-lg border border-white/10 p-2 text-muted-foreground hover:text-foreground"
                aria-label="Copiar código"
              >
                {copied ? <Check className="size-4 text-primary" /> : <Copy className="size-4" />}
              </button>
            </div>
            <div>
              <span className={lbl}>Tema do perfil</span>
              <p className="mb-2 mt-0.5 text-[11px] text-muted-foreground">
                Quem abrir seu perfil (nas campanhas) vê com este tema.
              </p>
              <ThemeGrid theme={theme} onChange={setTheme} />
            </div>
            <button
              type="submit"
              disabled={!!busy}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-2.5 text-sm font-semibold text-primary-foreground hover:brightness-110 disabled:opacity-60"
            >
              {busy === "save" ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Save className="size-4" />
              )}{" "}
              Salvar perfil
            </button>
          </form>

          <div className="space-y-6">
            <form
              onSubmit={changeEmail}
              className="animate-rise space-y-3 rounded-2xl border border-border bg-card/50 p-5"
            >
              <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-foreground">
                <Mail className="size-4 text-primary" /> E-mail
              </h2>
              <p className="text-xs text-muted-foreground">
                Atual: <span className="text-foreground">{email}</span>
              </p>
              <input
                className={input}
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="Novo e-mail"
                autoComplete="email"
              />
              <button
                type="submit"
                disabled={!!busy}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-primary/40 bg-primary/10 py-2 text-sm font-semibold text-foreground hover:bg-primary/20 disabled:opacity-60"
              >
                {busy === "email" && <Loader2 className="size-4 animate-spin" />} Trocar e-mail
              </button>
            </form>

            <form
              onSubmit={changePassword}
              className="animate-rise space-y-3 rounded-2xl border border-border bg-card/50 p-5"
            >
              <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-foreground">
                <KeyRound className="size-4 text-primary" /> Senha
              </h2>
              <input
                className={input}
                type="password"
                value={pass}
                onChange={(e) => setPass(e.target.value)}
                placeholder="Nova senha (mín. 8)"
                autoComplete="new-password"
              />
              <input
                className={input}
                type="password"
                value={pass2}
                onChange={(e) => setPass2(e.target.value)}
                placeholder="Repita a nova senha"
                autoComplete="new-password"
              />
              <button
                type="submit"
                disabled={!!busy}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-primary/40 bg-primary/10 py-2 text-sm font-semibold text-foreground hover:bg-primary/20 disabled:opacity-60"
              >
                {busy === "pass" && <Loader2 className="size-4 animate-spin" />} Trocar senha
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
