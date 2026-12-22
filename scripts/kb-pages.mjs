// Processamento local da base de conhecimento — passo 1: texto dos livros, página por página.
// Uso: node scripts/kb-pages.mjs "C:\caminho\dos\PDFs"   (precisa do pdftotext, que vem com o Git)
// Gera kb-data/text/<livro>/pNNNN.txt (página do PDF) e kb-data/text/<livro>/index.json com a
// página impressa de cada uma. A pasta kb-data/ fica fora do git (texto dos livros).
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, writeFileSync, existsSync, statSync } from "node:fs";
import { join, basename } from "node:path";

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
  // modo padrão (ordem de leitura): mantém cada coluna junta, ao contrário de -layout
  const text = execFileSync("pdftotext", ["-enc", "UTF-8", pdf, "-"], {
    maxBuffer: 512 * 1024 * 1024,
  }).toString("utf8");
  const pages = text.split("\f");
  // ordem do arquivo (melhor em livros de colunas estreitas): rNNNN.txt
  execFileSync("pdftotext", ["-enc", "UTF-8", "-raw", pdf, "-"], { maxBuffer: 512 * 1024 * 1024 })
    .toString("utf8")
    .split("\f")
    .forEach((p, i) => {
      if (p.trim()) writeFileSync(join(target, `r${String(i + 1).padStart(4, "0")}.txt`), p);
    });
  // versão com colunas preservadas (tabelas): lNNNN.txt
  const layout = execFileSync("pdftotext", ["-enc", "UTF-8", "-layout", pdf, "-"], {
    maxBuffer: 512 * 1024 * 1024,
  })
    .toString("utf8")
    .split("\f");
  layout.forEach((p, i) => {
    if (p.trim()) writeFileSync(join(target, `l${String(i + 1).padStart(4, "0")}.txt`), p);
  });
  const index = [];
  pages.forEach((p, i) => {
    const body = p.trim();
    if (!body) return;
    const n = String(i + 1).padStart(4, "0");
    writeFileSync(join(target, `p${n}.txt`), body);
    // página impressa: número sozinho numa linha, perto do fim
    const printed = body
      .split("\n")
      .slice(-4)
      .map((l) => l.trim())
      .find((l) => /^\d{1,3}$/.test(l));
    index.push({ pdf_page: i + 1, printed: printed ? Number(printed) : null, chars: body.length });
  });
  writeFileSync(indexFile, JSON.stringify({ file: f, slug, pages: index }, null, 1));
  console.log(`+ ${slug}: ${index.length} páginas`);
}
