/* 入口的殼層快取。改預載清單或加密資料格式時把 CACHE 版本號加一。 */
const CACHE = "portal-v11";
const ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./progress.js",
  "./cloud.js",
  "./apps.enc.json",
  "./manifest.webmanifest",
  "./favicon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
  "./fx/",
  "./fx/index.html",
  "./fx/styles.css",
  "./fx/app.js",
  "./fx/copy.js",
  "./fx/favicon.svg",
  "./fx/poster.jpg",
  "./fx/lesson-en.zh-TW.vtt",
  "./fx/lesson-en.en.vtt",
  "./fx/lesson-en.id.vtt",
  "./fx/lesson-en.ja.vtt",
  "./fx/lesson-zh.zh-TW.vtt",
  "./fx/lesson-zh.en.vtt",
  "./fx/lesson-zh.id.vtt",
  "./fx/lesson-zh.ja.vtt",
  "./rates/",
  "./rates/index.html",
  "./rates/styles.css",
  "./rates/app.js",
  "./rates/copy.js",
  "./rates/favicon.svg",
  "./rates/poster.jpg",
  "./rates/lesson-en.zh-TW.vtt",
  "./rates/lesson-en.en.vtt",
  "./rates/lesson-en.id.vtt",
  "./rates/lesson-en.ja.vtt",
  "./rates/lesson-zh.zh-TW.vtt",
  "./rates/lesson-zh.en.vtt",
  "./rates/lesson-zh.id.vtt",
  "./rates/lesson-zh.ja.vtt",
  "./learn/",
  "./learn/index.html",
  "./learn/styles.css",
  "./learn/app.js",
  "./learn/catalog.js",
  "./learn/copy.js",
  "./learn/i18n.js",
  "./learn/favicon.svg",
];

function isAuthCdn(url) {
  const host = url.hostname;
  return (
    host === "www.gstatic.com" ||
    host === "apis.google.com" ||
    host === "accounts.google.com" ||
    host.endsWith(".googleapis.com") ||
    host.endsWith(".firebaseapp.com") ||
    host.endsWith(".firebaseio.com")
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (isAuthCdn(url) || url.origin !== self.location.origin) return;
  if (url.pathname.endsWith(".mp4")) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        const fresh = await fetch(request);
        if (fresh && fresh.ok) cache.put(request, fresh.clone());
        return fresh;
      } catch (error) {
        const cached = await cache.match(request);
        if (cached) return cached;
        if (request.mode === "navigate") {
          if (url.pathname.includes("/fx")) {
            return (await cache.match("./fx/index.html")) || (await cache.match("./fx/"));
          }
          if (url.pathname.includes("/rates")) {
            return (await cache.match("./rates/index.html")) || (await cache.match("./rates/"));
          }
          if (url.pathname.includes("/learn")) {
            return (await cache.match("./learn/index.html")) || (await cache.match("./learn/"));
          }
          return (await cache.match("./index.html")) || (await cache.match("./"));
        }
        throw error;
      }
    })()
  );
});
