import { cpSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const reactPdf = createRequire(require.resolve("react-pdf/package.json"));
const source = dirname(reactPdf.resolve("pdfjs-dist/package.json"));
const target = join(root, "public", "pdfjs");

mkdirSync(target, { recursive: true });

for (const name of ["cmaps", "standard_fonts"]) {
  cpSync(join(source, name), join(target, name), { recursive: true });
  console.log(`copied pdfjs ${name}`);
}
