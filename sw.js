// QuotaWatch v2.0.0 纯后端版：缓存名随版本变化，旧缓存激活时清理。
// 只拦截同源 GET：用户自填的 API 查询（OpenRouter / OpenAI-compatible）
// 永远直达网络，绝不进缓存；导航请求离线时回退到缓存的首页。
const CACHE = "quota-watch-v2.0.0";
const ASSETS = ["./", "index.html", "styles.css", "app.js", "logic.js", "manifest.webmanifest", "icon.svg"];
self.addEventListener("install", (event) => event.waitUntil(
  caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
));
self.addEventListener("activate", (event) => event.waitUntil(
  caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
    .then(() => self.clients.claim())
));
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // API 永不缓存，数据以 SQLite 为准
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request).catch(() => {
      if (event.request.mode === "navigate") return caches.match("index.html");
      throw new Error("offline");
    }))
  );
});
