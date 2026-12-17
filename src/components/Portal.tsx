// Renderiza janelas por cima da página inteira (fora de containers com transform/desfoque,
// que prendem elementos "fixed" e travam a rolagem).
import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";

export function Portal({ children, lockScroll = true }: { children: ReactNode; lockScroll?: boolean }) {
  useEffect(() => {
    if (!lockScroll) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [lockScroll]);
  if (typeof document === "undefined") return null;
  return createPortal(children, document.body);
}
