/* JasKar Supply service worker.
   - Pages, scripts, styles and data: NETWORK FIRST (visitors always get the newest site; the saved copy is only used when offline).
   - Pictures and fonts: saved copy first, refreshed in the background (fast and saves mobile data).
   - Supabase (login, orders, bookings) and every other website are NEVER touched or saved. */
const VERSION = "jaskar-v1";
const SHELL = ["./", "index.html", "css/style.css", "js/config.js", "js/i18n.js", "js/vendor/supabase.js", "js/api.js", "js/main.js", "products.json", "manifest.json", "assets/logo-white.png", "assets/favicon.png", "assets/mtn.png", "assets/icons/icon-192.png"];

self.addEventListener("install", e => e.waitUntil(
  caches.open(VERSION).then(c => Promise.all(SHELL.map(u => c.add(new Request(u, { cache: "reload" })).catch(() => { })))).then(() => self.skipWaiting())
));
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener("fetch", e => {
  const r = e.request; if (r.method !== "GET") return;
  const u = new URL(r.url), font = u.hostname === "fonts.googleapis.com" || u.hostname === "fonts.gstatic.com";
  if (u.origin !== location.origin && !font) return;            // never touch Supabase or other sites
  if (font || /\.(png|jpe?g|webp|svg|ico|gif)$/i.test(u.pathname)) return e.respondWith(fastThenRefresh(r));
  e.respondWith(networkFirst(r));
});
async function networkFirst(r) {
  const c = await caches.open(VERSION);
  try { const res = await fetch(r, { cache: "no-cache" }); if (res.ok) c.put(r, res.clone()); return res }
  catch (err) {
    const hit = await c.match(r, { ignoreSearch: true }); if (hit) return hit;
    if (r.mode === "navigate") { const home = await c.match("index.html"); if (home) return home }
    throw err;
  }
}
async function fastThenRefresh(r) {
  const c = await caches.open(VERSION), hit = await c.match(r);
  const net = fetch(r).then(res => { if (res.ok || res.type === "opaque") c.put(r, res.clone()); return res }).catch(() => null);
  return hit || (await net) || Response.error();
}
