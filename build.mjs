// Bundles src/ into docs/ (the folder GitHub Pages serves) and copies the static files.
import { build } from "esbuild";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

rmSync("docs", { recursive: true, force: true });
mkdirSync("docs", { recursive: true });
cpSync("public", "docs", { recursive: true });
writeFileSync("docs/.nojekyll", "");

// One stamp per build: shown in Settings, and it names the service worker's cache so old files are dropped.
const now = new Date(Date.now() + 9 * 3600 * 1000).toISOString();          // Japan time
const BUILD = now.slice(0, 10).replaceAll("-", "") + "-" + now.slice(11, 16).replace(":", "");
writeFileSync("docs/sw.js", readFileSync("public/sw.js", "utf8").replaceAll("__BUILD__", BUILD));
await build({
  entryPoints: ["src/app.js"],
  bundle: true,
  format: "esm",
  target: "es2020",
  minify: true,
  define: { __BUILD__: JSON.stringify(BUILD) },
  outfile: "docs/app.js",
  logLevel: "info",
});
