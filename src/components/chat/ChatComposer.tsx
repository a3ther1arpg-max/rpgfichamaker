import { useEffect, useRef, useState } from "react";
import { ArrowUp, Square } from "lucide-react";

export function ChatComposer({
  onSubmit,
  onStop,
  disabled,
  busy,
  placeholder = "Descreva o personagem, NPC ou pergunte uma regra...",
  prefill,
}: {
  onSubmit: (text: string) => void;
  onStop?: () => void;
  disabled?: boolean;
  busy?: boolean;
  placeholder?: string;
  /** Texto sugerido (ex.: ação rápida do combate). Muda o campo sempre que o objeto muda. */
  prefill?: { text: string } | null;
}) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!prefill) return;
    setText(prefill.text);
    requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  }, [prefill]);

  useEffect(() => {
    if (!busy) ref.current?.focus();
  }, [busy]);

  function submit() {
    if (!text.trim() || disabled || busy) return;
    onSubmit(text.trim());
    setText("");
  }

  return (
    <div className="glass flex items-end gap-2 rounded-2xl p-2 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.8)] transition-all focus-within:border-primary/40 focus-within:shadow-[0_0_0_1px_var(--crimson-glow),0_20px_50px_-20px_rgba(0,0,0,0.8)]">
      <textarea
        ref={ref}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            submit();
          }
        }}
        rows={1}
        placeholder={placeholder}
        className="scrollbar-thin-dark max-h-48 min-h-[44px] flex-1 resize-none bg-transparent px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
      />
      {busy ? (
        <button
          onClick={onStop}
          className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-secondary-foreground transition-colors hover:bg-accent"
          aria-label="Parar"
        >
          <Square className="size-4" />
        </button>
      ) : (
        <button
          onClick={submit}
          disabled={!text.trim() || disabled}
          className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-[0_6px_20px_-6px_var(--crimson-glow)] transition-all hover:brightness-110 active:scale-95 disabled:bg-secondary disabled:text-muted-foreground disabled:shadow-none"
          aria-label="Enviar"
        >
          <ArrowUp className="size-4" />
        </button>
      )}
    </div>
  );
}
