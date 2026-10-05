/** Busca web server-side via DuckDuckGo (sem chave de API). */

export type WebResult = { title: string; url: string; snippet: string };

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/<[^>]+>/g, "");
}

export async function searchWeb(query: string, maxResults = 6): Promise<WebResult[]> {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const response = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
      Accept: "text/html",
    },
  });
  if (!response.ok) throw new Error(`Busca web falhou (${response.status})`);
  const html = await response.text();

  const results: WebResult[] = [];
  const blockRegex = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>)?/g;
  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(html)) && results.length < maxResults) {
    let href = decodeEntities(match[1] ?? "");
    // DDG envolve links em redirect: extrair uddg
    const uddg = href.match(/uddg=([^&]+)/);
    if (uddg?.[1]) href = decodeURIComponent(uddg[1]);
    results.push({
      title: decodeEntities(match[2] ?? "").trim(),
      url: href,
      snippet: decodeEntities(match[3] ?? "").trim(),
    });
  }
  return results;
}
