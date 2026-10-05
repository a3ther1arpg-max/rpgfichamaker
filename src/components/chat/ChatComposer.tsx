import { useEffect, useRef, useState } from "react";
import { ArrowUp, Square } from "lucide-react";

export function ChatComposer({
  onSubmit,
  onStop,
  disabled,
  busy,
}: {
  onSubmit: (text: string) => void;
  onStop?: () => void;
  disabled?: boolean;
  busy?: boolean;
}) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!busy) ref.current?.focus();
  }, [busy]);

  function submit() {
    if (!text.trim() || disabled || busy) return;
    onSubmit(text.trim());
    setText("");
  }

  return (
    <div className="flex items-end gap-2 rounded-2xl border border-border bg-card p-2 shadow-lg focus-within:border-primary/60">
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
        placeholder="Descreva o personagem, NPC ou pergunte uma regra..."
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
          className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-40"
          aria-label="Enviar"
        >
          <ArrowUp className="size-4" />
        </button>
      )}
    </div>
  );
}
