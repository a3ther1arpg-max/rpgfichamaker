// Navegador: abre PDFs da Biblioteca, inclusive os guardados em partes no Supabase Storage.

/** Baixa todas as partes de um PDF (ou o arquivo inteiro) e devolve um único arquivo. */
export async function fetchDocument(urls: string[]): Promise<Blob> {
  const parts: Blob[] = [];
  for (const url of urls) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Falha ao baixar o arquivo (${res.status}).`);
    parts.push(await res.blob());
  }
  return new Blob(parts, { type: "application/pdf" });
}

/**
 * Leva uma janela (aberta antes, no clique, para não ser bloqueada) até o PDF.
 * Arquivos em partes são juntados no navegador e abertos como blob.
 */
export async function showDocument(w: Window | null, urls: string[], page?: number) {
  const hash = page ? `#page=${page}` : "";
  if (urls.length === 1) {
    if (w) w.location.href = `${urls[0]}${hash}`;
    return;
  }
  if (w) w.document.body.textContent = "Carregando o PDF...";
  const blob = await fetchDocument(urls);
  if (w) w.location.href = `${URL.createObjectURL(blob)}${hash}`;
}
