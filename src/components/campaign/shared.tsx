// Peças compartilhadas das telas de Campanhas.
import { useRef, useState } from "react";
import { Portal } from "@/components/Portal";
import { ImagePlus, Loader2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { uploadImage } from "@/lib/upload-image";
import type { Sheet } from "@/lib/sheets";

export type CampaignCharacter = { id: string; user_id: string; name: string; sheet: Sheet };

export const SYSTEM_NAMES: Record<string, string> = {
  ordem: "Ordem Paranormal",
  t20: "Tormenta20",
  outro: "Outro sistema",
};

const input =
  "mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/60 focus:border-primary/50 focus:outline-none [&>option]:bg-card";

export function missingTable(err: unknown) {
  const e = err as { message?: string; code?: string } | null;
  const m = e?.message ?? "";
  // Só "tabela/função não existe": outros erros (ex.: permissão) aparecem como são
  return (
    e?.code === "42P01" ||
    e?.code === "PGRST205" ||
    e?.code === "PGRST202" ||
    /does not exist|schema cache/i.test(m)
  );
}

/** Criar ou editar campanha: nome, sistema, descrição e capa. */
export function CampaignForm({
  initial,
  onClose,
  onSaved,
}: {
  initial?: {
    id: string;
    name: string;
    description: string | null;
    cover_url: string | null;
    system: string;
  };
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [system, setSystem] = useState(initial?.system ?? "ordem");
  const [cover, setCover] = useState<string | null>(initial?.cover_url ?? null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  async function pickCover(f?: File) {
    if (!f) return;
    setBusy(true);
    setErr(null);
    try {
      setCover(await uploadImage(f, "campanhas"));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setErr("Dê um nome à campanha.");
    setBusy(true);
    setErr(null);
    const row = {
      name: name.trim(),
      description: description.trim() || null,
      system,
      cover_url: cover,
      updated_at: new Date().toISOString(),
    };
    const res = initial
      ? await supabase.from("campaigns").update(row).eq("id", initial.id).select("id").single()
      : await supabase.from("campaigns").insert(row).select("id").single();
    setBusy(false);
    if (res.error)
      return setErr(
        missingTable(res.error)
          ? "Rode o arquivo supabase/campanhas.sql no Supabase primeiro."
          : res.error.message,
      );
    onSaved(res.data.id);
    onClose();
  }

  return (
    <Portal>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        onClick={onClose}
      >
        <form
          onSubmit={save}
          onClick={(e) => e.stopPropagation()}
          className="animate-rise w-full max-w-lg overflow-hidden rounded-2xl border border-white/10 bg-[oklch(0.13_0_0)] shadow-2xl"
        >
          <button
            type="button"
            onClick={() => file.current?.click()}
            className="group relative block aspect-[16/7] w-full overflow-hidden border-b border-border"
          >
            {cover ? (
              <img src={cover} alt="" className="size-full object-cover" />
            ) : (
              <div className="size-full bg-[radial-gradient(circle_at_30%_20%,oklch(0.4_0.16_22/0.5),transparent_60%),linear-gradient(135deg,oklch(0.18_0.02_22),oklch(0.1_0_0))]" />
            )}
            <span className="absolute inset-0 flex items-center justify-center gap-2 bg-black/40 text-sm font-semibold text-foreground opacity-80 transition-opacity group-hover:opacity-100">
              {busy ? (
                <Loader2 className="size-5 animate-spin" />
              ) : (
                <ImagePlus className="size-5" />
              )}{" "}
              {cover ? "Trocar capa" : "Escolher capa"}
            </span>
          </button>
          <input
            ref={file}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => void pickCover(e.target.files?.[0])}
          />
          <div className="space-y-4 p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-foreground">
                {initial ? "Editar campanha" : "Nova campanha"}
              </h3>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar"
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="size-5" />
              </button>
            </div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Nome
              <input
                className={input}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: O Segredo na Ilha"
                autoFocus
              />
            </label>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Sistema
              <select className={input} value={system} onChange={(e) => setSystem(e.target.value)}>
                {Object.entries(SYSTEM_NAMES).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Descrição
              <textarea
                className={`${input} min-h-24 resize-y`}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Premissa, tom, regras da mesa..."
              />
            </label>
            {err && <p className="text-sm text-destructive">{err}</p>}
            <button
              type="submit"
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-2.5 text-sm font-semibold text-primary-foreground hover:brightness-110 disabled:opacity-60"
            >
              {busy && <Loader2 className="size-4 animate-spin" />}{" "}
              {initial ? "Salvar" : "Criar campanha"}
            </button>
          </div>
        </form>
      </div>
    </Portal>
  );
}

export function MiniBar({
  label,
  pool,
  color,
}: {
  label: string;
  pool: { current: number; max: number };
  color: string;
}) {
  const pct = pool.max > 0 ? Math.max(0, Math.min(100, (pool.current / pool.max) * 100)) : 0;
  return (
    <div className="flex items-center gap-2 text-[10px]">
      <span className="w-7 font-semibold text-muted-foreground">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/5">
        <div
          className="h-full rounded-full transition-[width] duration-500"
          style={{ width: `${pct}%`, background: color }}
        />
      </div>
      <span className="w-12 text-right font-semibold text-foreground">
        {pool.current}/{pool.max}
      </span>
    </div>
  );
}
