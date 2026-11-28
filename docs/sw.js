// Service worker for ひとこと英会話.
// App files: always ask the network for the newest copy; the cache is only the offline fallback.
// Web fonts: serve from cache at once and refresh in the background.
const VERSION = "20261128-1740";
const CACHE = "hitokoto-app-" + VERSION;
const FONT_CACHE = "hitokoto-fonts";
const SHELL = ["./", "./index.html", "./styles.css", "./app.js", "./manifest.webmanifest",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-maskable-512.png"];
const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))));
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith("hitokoto-") && n !== CACHE && n !== FONT_CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (FONT_HOSTS.includes(url.hostname)) {
    e.respondWith((async () => {
      const cache = await caches.open(FONT_CACHE);
      const hit = await cache.match(req);
      const fresh = fetch(req).then((res) => { if (res.ok || res.type === "opaque") cache.put(req, res.clone()); return res; }).catch(() => null);
      if (hit) { e.waitUntil(fresh); return hit; }
      return (await fresh) || Response.error();
    })());
    return;
  }

  if (url.origin !== self.location.origin) return;   // the Claude API and anything else: straight to the network, never cached

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      // "no-cache" makes the browser check with the server instead of trusting its 10-minute HTTP cache.
      const res = await fetch(new Request(req, { cache: "no-cache" }));
      if (res.ok) cache.put(req, res.clone());
      return res;
    } catch {
      return (await cache.match(req, { ignoreSearch: true })) || (req.mode === "navigate" ? await cache.match("./index.html") : null) || Response.error();
    }
  })());
});
