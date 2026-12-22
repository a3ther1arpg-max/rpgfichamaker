// Processamento local da base de conhecimento — passo 1: texto dos livros, página por página.
// Uso: node scripts/kb-pages.mjs "C:\caminho\dos\PDFs"   (precisa do pdftotext e do Python com pypdf)
// Gera em kb-data/text/<livro>/, para cada página N do PDF:
//   pNNNN.txt  ordem de leitura (cada coluna junta)
//   rNNNN.txt  ordem do arquivo (melhor em livros de colunas estreitas)
//   lNNNN.txt  modo tabela (linhas e colunas alinhadas)
// e index.json com a página impressa de cada uma. A pasta kb-data/ fica fora do git.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const dir = process.argv[2];
if (!dir || !existsSync(dir)) {
  console.error('Informe a pasta dos PDFs: node scripts/kb-pages.mjs "C:\\...\\PDFs Ordem"');
  process.exit(1);
}
const slugOf = (name) =>
  basename(name, ".pdf")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Número de páginas do PDF (pypdf). */
const pageCount = (pdf) =>
  Number(
    execFileSync("python", [
      "-P",
      "-c",
      "import sys,pypdf;print(len(pypdf.PdfReader(sys.argv[1]).pages))",
      pdf,
    ])
      .toString()
      .trim(),
  );

/** Texto de uma página (numeração real do PDF, sem depender das quebras de página). */
const pageText = (pdf, n, mode) =>
  execFileSync(
    "pdftotext",
    ["-q", "-enc", "UTF-8", ...(mode ? [mode] : []), "-f", String(n), "-l", String(n), pdf, "-"],
    {
      maxBuffer: 64 * 1024 * 1024,
    },
  )
    .toString("utf8")
    .replace(/\f/g, "");

const out = "kb-data/text";
for (const f of readdirSync(dir).filter((n) => n.toLowerCase().endsWith(".pdf"))) {
  const pdf = join(dir, f);
  const slug = slugOf(f);
  const target = join(out, slug);
  const indexFile = join(target, "index.json");
  if (existsSync(indexFile) && statSync(indexFile).mtimeMs > statSync(pdf).mtimeMs) {
    console.log(`= ${slug} (já processado)`);
    continue;
  }
  mkdirSync(target, { recursive: true });
  const total = pageCount(pdf);
  const index = [];
  for (let n = 1; n <= total; n++) {
    const nn = String(n).padStart(4, "0");
    const body = pageText(pdf, n, null).trim();
    if (!body) continue;
    writeFileSync(join(target, `p${nn}.txt`), body);
    writeFileSync(join(target, `r${nn}.txt`), pageText(pdf, n, "-raw"));
    writeFileSync(join(target, `l${nn}.txt`), pageText(pdf, n, "-table"));
    // página impressa: número sozinho numa linha, perto do fim
    const printed = body
      .split("\n")
      .slice(-4)
      .map((l) => l.trim())
      .find((l) => /^\d{1,3}$/.test(l));
    index.push({ pdf_page: n, printed: printed ? Number(printed) : null, chars: body.length });
  }
  writeFileSync(indexFile, JSON.stringify({ file: f, slug, total, pages: index }, null, 1));
  console.log(`+ ${slug}: ${index.length} de ${total} páginas com texto`);
}
