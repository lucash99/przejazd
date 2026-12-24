// Isolate the cache from other Pages projects on the same origin.
const prefix = "pollanki:" + self.registration.scope + ":";
const current = prefix + "v4";
const assets = [
  "./", "index.html", "style.css", "icon.svg", "icon-180.png", "icon-192.png",
  "icon-512.png", "manifest.webmanifest", "krakow.webp", "map.svg", "lipowskiego.svg",
  "dm-sans.woff2", "dm-sans-ext.woff2", "timetable.js", "planner.js", "realtime.js", "app.js",
  "leaflet/leaflet.css", "leaflet/leaflet.js", "train-map.js"
];
const paths = new Set(assets.map(path => new URL(path, self.registration.scope).href));
self.addEventListener("install", event => {
  event.waitUntil(caches.open(current).then(cache => cache.addAll(assets)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(prefix) && key !== current)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const request = event.request;
  const asset = request.url.split("#")[0];
  if (request.method !== "GET" || !paths.has(asset)) return;
  event.respondWith((async () => {
    const cache = await caches.open(current);
    try {
      const response = await fetch(request, {cache: "no-cache"});
      if (!response.ok) throw new Error("HTTP " + response.status);
      await cache.put(asset, response.clone()).catch(() => {});
      return response;
    } catch {
      return (await cache.match(asset)) || Response.error();
    }
  })());
});
