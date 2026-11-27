// The production build injects the cache name, files and HTML digest.
const scope = self.registration.scope;
const index = new URL("index.html", scope).href;
const assets = new Set(FILES.map((file) => new URL(file, scope).href));

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const html = await fetch(index, { cache: "reload" });
    if (!html.ok) throw new Error("Could not cache Pocket Receipt HTML");
    const digest = await crypto.subtle.digest("SHA-256", await html.clone().arrayBuffer());
    const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    // A CDN may return the old HTML while the new worker is already visible.
    if (hash !== INDEX_HASH) throw new Error("Pocket Receipt HTML is from another release");
    const cache = await caches.open(CACHE);
    await cache.addAll([...assets].filter((url) => url !== index).map((url) => new Request(url, { cache: "reload" })));
    await cache.put(index, html);
  })());
});

// Let open app tabs finish before activating a new shell and deleting the old one.
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith("pocket-receipt-") && key !== CACHE)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  url.search = "";
  const appNavigation = request.mode === "navigate" && (url.href === scope || url.href === index);
  if (!appNavigation && !assets.has(request.url)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(appNavigation ? index : request)) ?? fetch(request);
  })());
});
