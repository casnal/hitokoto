import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

// One stamp per build (Japan time), shown in Settings.
const now = new Date(Date.now() + 9 * 3600 * 1000).toISOString();
const BUILD = now.slice(0, 10).replaceAll("-", "") + "-" + now.slice(11, 16).replace(":", "");

export default defineConfig({
  base: "./",                       // served from a sub-path on GitHub Pages
  define: { __BUILD__: JSON.stringify(BUILD) },
  build: { outDir: "dist", emptyOutDir: true, target: "es2022" },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "prompt",       // the app decides when to switch: at once when idle, with a banner mid-conversation
      includeAssets: ["icons/*.png"],
      workbox: {
        globPatterns: ["**/*.{js,css,html,png,webmanifest}"],
        cleanupOutdatedCaches: true,
        navigateFallback: "index.html",
        runtimeCaching: [{
          urlPattern: ({ url }) => url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com",
          handler: "StaleWhileRevalidate",
          options: { cacheName: "hitokoto-fonts" },
        }],
      },
      manifest: {
        id: "./", name: "ひとこと英会話", short_name: "ひとこと",
        description: "AIと英語で話して、間違いをノートにためる自分用の英会話練習アプリ",
        lang: "ja", dir: "ltr", start_url: "./", scope: "./", display: "standalone", orientation: "portrait",
        background_color: "#EEF2F6", theme_color: "#17796A", categories: ["education"],
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
        shortcuts: [
          { name: "まちがいノート", short_name: "ノート", url: "./#notes", icons: [{ src: "icons/icon-192.png", sizes: "192x192" }] },
          { name: "言い直し", short_name: "言い直し", url: "./#retry", icons: [{ src: "icons/icon-192.png", sizes: "192x192" }] },
        ],
      },
    }),
  ],
  test: { include: ["test/**/*.test.ts"] },
});
