// Agrupa as etapas da IA (buscas, rolagens, ferramentas) de uma resposta numa linha recolhível,
// para não encher o chat. Enquanto alguma etapa roda, mostra só a atual.

import { useState, type ReactNode } from "react";
import { ChevronDown, Loader2, Wrench } from "lucide-react";

export type ToolLike = Record<string, unknown>;

export function isToolPart(p: { type: string }) {
  return p.type.startsWith("tool-");
}

export function ToolGroup({
  parts,
  labels,
  renderDetail,
  summary,
}: {
  parts: ToolLike[];
  labels: Record<string, string>;
  renderDetail: (part: ToolLike, i: number) => ReactNode;
  /** resumo curto opcional (ex.: "2 rolagens · 1 ataque") */
  summary?: string;
}) {
  const [open, setOpen] = useState(false);
  if (parts.length === 0) return null;
  const running = parts.find(
    (p) => p["state"] !== "output-available" && p["state"] !== "output-error",
  );
  const name = (p: ToolLike) => String(p["type"] ?? "").replace("tool-", "");
  const head = running
    ? `${labels[name(running)] ?? name(running)}...`
    : summary || `${parts.length} etapa${parts.length > 1 ? "s" : ""} da IA`;
  return (
    <div className="my-1.5">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="inline-flex items-center gap-2 rounded-full border border-border bg-card/70 px-3 py-1 text-xs text-muted-foreground transition-colors hover:border-white/20 hover:text-foreground"
        aria-expanded={open}
      >
        {running ? (
          <Loader2 className="size-3.5 animate-spin text-primary" />
        ) : (
          <Wrench className="size-3.5 text-primary" />
        )}
        {head}
        <ChevronDown className={`size-3.5 transition-transform ${open ? "" : "-rotate-90"}`} />
      </button>
      {open && (
        <div className="mt-1.5 space-y-1 border-l border-white/10 pl-3 animate-rise">
          {parts.map((p, i) => renderDetail(p, i))}
        </div>
      )}
    </div>
  );
}
