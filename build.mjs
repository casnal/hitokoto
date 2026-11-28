// Bundles src/ into docs/ (the folder GitHub Pages serves) and copies the static files.
import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";

rmSync("docs", { recursive: true, force: true });
mkdirSync("docs", { recursive: true });
cpSync("public", "docs", { recursive: true });
writeFileSync("docs/.nojekyll", "");
await build({
  entryPoints: ["src/app.js"],
  bundle: true,
  format: "esm",
  target: "es2020",
  minify: true,
  outfile: "docs/app.js",
  logLevel: "info",
});
