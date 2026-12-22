const CACHE_NAME = "lify-pwa-v9";
const APP_SHELL = [
  "./",
  "./index.html",
  "./style.css?v=stability-step4-v1",
  "./premium.css?v=premium-foundation-v1",
  "./premium-dashboard.css?v=home-dashboard-v1",
  "./premium-v3.css?v=lify-3.0",
  "./shared-members.css?v=members-v1",
  "./js/app.js?v=shared-profile-sync-v1",
  "./js/firebase.js",
  "./manifest.webmanifest",
  "./icon.svg",
  "./offline.html"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key.startsWith("lify-") && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

async function networkFirst(request, fallbackKey) {
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(fallbackKey || request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await caches.match(fallbackKey || request, { ignoreSearch: true });
    if (cached) return cached;
    throw error;
  }
}

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      networkFirst(request, "./index.html")
        .catch(async () => (await caches.match("./offline.html")) || Response.error())
    );
    return;
  }

  const isAppAsset = /\\.(?:css|js|html|webmanifest|svg)$/.test(url.pathname);
  if (isAppAsset) {
    event.respondWith(
      networkFirst(request)
        .catch(() => caches.match(request, { ignoreSearch: true }))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(cached => cached || fetch(request).then(response => {
      if (response && response.ok) {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(request, copy)));
      }
      return response;
    }))
  );
});
