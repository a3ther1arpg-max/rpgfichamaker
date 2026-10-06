import { createFileRoute, notFound } from "@tanstack/react-router";
import { getPublicSheet } from "@/lib/share.functions";
import { SheetView } from "@/components/SheetView";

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
        { name: "twitter:card", content: "summary" },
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
  return (
    <div className="min-h-screen bg-background px-4 py-8">
      <SheetView s={data.sheet} />
      <p className="mt-6 text-center text-xs text-muted-foreground">
        Ficha compartilhada via <span className="font-display font-semibold text-primary">FichaMaker</span>
      </p>
    </div>
  );
}
