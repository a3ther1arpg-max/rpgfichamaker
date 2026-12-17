// Imagem do personagem: mostra a foto (ou a inicial) e, se editável, permite trocar.

import { useRef, useState } from "react";
import { Camera, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export function CharacterAvatar({
  name,
  image,
  onChange,
  className = "size-24",
  wrapperClassName = "",
}: {
  name: string;
  image?: string | undefined;
  onChange?: ((url: string | undefined) => void) | undefined;
  className?: string;
  /** classe do contêiner (ex.: "h-full" para a foto ocupar a altura do cartão) */
  wrapperClassName?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setError(null);
    if (!file.type.startsWith("image/")) return setError("Escolha uma imagem.");
    if (file.size > 5 * 1024 * 1024) return setError("Imagem acima de 5 MB.");
    setBusy(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Sessão expirada.");
      const ext = file.type.split("/")[1]?.replace("jpeg", "jpg") ?? "png";
      const path = `${u.user.id}/${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("avatars")
        .upload(path, file, { contentType: file.type });
      if (upErr) throw upErr;
      onChange?.(supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha no envio.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`shrink-0 ${wrapperClassName}`}>
      <button
        type="button"
        disabled={!onChange || busy}
        onClick={() => input.current?.click()}
        className={`group relative block overflow-hidden rounded-xl border border-white/10 bg-gradient-to-br from-primary/20 via-card to-card ${className} ${onChange ? "cursor-pointer" : "cursor-default"}`}
        title={onChange ? "Trocar imagem" : undefined}
      >
        {image ? (
          <img src={image} alt={name} className="size-full object-cover" loading="lazy" />
        ) : (
          <span className="flex size-full items-center justify-center font-logo text-3xl font-black text-foreground/80">
            {(name || "?").slice(0, 1).toUpperCase()}
          </span>
        )}
        {onChange && (
          <span className="absolute inset-0 flex items-center justify-center bg-black/55 opacity-0 transition-opacity group-hover:opacity-100">
            {busy ? (
              <Loader2 className="size-5 animate-spin text-white" />
            ) : (
              <Camera className="size-5 text-white" />
            )}
          </span>
        )}
      </button>
      {onChange && (
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void upload(f);
          }}
        />
      )}
      {error && <p className="mt-1 max-w-24 text-[10px] text-destructive">{error}</p>}
    </div>
  );
}
