import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useState } from "react";
import { Eye } from "lucide-react";
import { getPublicSheet } from "@/lib/share.functions";
import { SheetView } from "@/components/SheetView";
import { Logo } from "@/components/Logo";
import { OrdemSheet } from "@/components/sheet/OrdemSheet";
import { T20Sheet } from "@/components/sheet/T20Sheet";
import type { Sheet } from "@/lib/sheets";

export const Route = createFileRoute("/ficha/$token")({
  loader: async ({ params }) => {
    const data = await getPublicSheet({ data: { token: params.token } });
    if (!data) throw notFound();
    return data;
  },
  head: ({ loaderData }) => {
    const name = loaderData?.name ?? "Ficha";
    const desc = `Ficha de ${name} — ${loaderData?.system === "t20" ? "Tormenta20" : "Ordem Paranormal"} no FichaMaker.`;
    return {
      meta: [
        { title: `${name} — FichaMaker` },
        { name: "description", content: desc },
        { property: "og:title", content: `${name} — FichaMaker` },
        { property: "og:description", content: desc },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: loaderData?.sheet.image ? "summary_large_image" : "summary" },
        ...(loaderData?.sheet.image ? [{ property: "og:image", content: loaderData.sheet.image }] : []),
      ],
    };
  },
  notFoundComponent: () => (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <p className="text-sm text-muted-foreground">Ficha não encontrada ou o link foi desativado.</p>
    </div>
  ),
  component: PublicSheetPage,
});

function PublicSheetPage() {
  const data = Route.useLoaderData();
  // Quem vê o link pode mexer (rolar dados, testar), mas nada é salvo.
  const [s, setS] = useState<Sheet>(data.sheet);
  const set = (patch: Partial<Sheet>) => setS((prev) => ({ ...prev, ...patch }));
  const full = s.system === "ordem" || s.system === "t20";

  return (
    <div className="h-screen overflow-y-auto scrollbar-thin-dark">
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-background/75 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-[1500px] items-center gap-3 px-4">
          <Link to="/">
            <Logo size="size-7" text="text-lg" />
          </Link>
          <span className="hidden items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs text-muted-foreground sm:flex">
            <Eye className="size-3.5 text-primary" /> Ficha compartilhada · alterações não são salvas
          </span>
          <Link
            to="/auth"
            search={{ mode: "signup" }}
            className="ml-auto rounded-lg bg-primary px-3.5 py-1.5 text-sm font-semibold text-primary-foreground shadow-[0_8px_24px_-10px_var(--crimson-glow)] transition-all hover:brightness-110"
          >
            Criar minha ficha
          </Link>
        </div>
      </header>
      <main className={`mx-auto w-full px-4 py-6 ${s.system === "ordem" ? "max-w-[1500px]" : "max-w-[1280px]"}`}>
        {full ? s.system === "ordem" ? <OrdemSheet s={s} set={set} readOnly /> : <T20Sheet s={s} set={set} readOnly /> : <SheetView s={s} />}
      </main>
      <p className="pb-10 pt-4 text-center text-xs text-muted-foreground">
        Ficha compartilhada via{" "}
        <Link to="/" className="font-semibold text-primary hover:underline">
          FichaMaker
        </Link>
      </p>
    </div>
  );
}
