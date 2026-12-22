// Como mostrar os avisos de regras nas fichas: painel no topo, só um botão no cabeçalho, ou nada.
import { useEffect, useState } from "react";

export type IssuesMode = "panel" | "mini" | "off";
const KEY = "fm:issues-mode";
const EVENT = "fm:issues-mode";

export function issuesMode(): IssuesMode {
  if (typeof window === "undefined") return "panel";
  const v = window.localStorage.getItem(KEY);
  return v === "mini" || v === "off" ? v : "panel";
}

export function setIssuesMode(mode: IssuesMode) {
  window.localStorage.setItem(KEY, mode);
  window.dispatchEvent(new CustomEvent(EVENT));
}

export function useIssuesMode(): [IssuesMode, (m: IssuesMode) => void] {
  const [mode, setMode] = useState<IssuesMode>(issuesMode);
  useEffect(() => {
    const on = () => setMode(issuesMode());
    window.addEventListener(EVENT, on);
    window.addEventListener("storage", on);
    return () => {
      window.removeEventListener(EVENT, on);
      window.removeEventListener("storage", on);
    };
  }, []);
  return [mode, setIssuesMode];
}
