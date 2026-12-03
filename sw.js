// L'Annexe : garde l'app sur le téléphone pour qu'elle s'ouvre sans réseau.
// Seule la page d'accueil est gardée ; l'adresse de la Bibliothèque est toujours redemandée.
const VERSION = "annexe-3";
const COQUILLE = ["./", "index.html", "manifest.webmanifest",
  "icones/icone-192.png", "icones/icone-512.png", "icones/icone-maskable-512.png",
  "icones/apple-touch-icon.png", "icones/favicon.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(COQUILLE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((cles) => Promise.all(cles.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Cache d'abord (hors ligne garanti), puis rafraîchit en douce quand le réseau est là.
self.addEventListener("fetch", (e) => {
  const req = e.request;
  const u = new URL(req.url);
  if (req.method !== "GET" || u.origin !== self.location.origin || u.pathname.endsWith("adresse.json")) return;
  e.respondWith(caches.open(VERSION).then(async (c) => {
    const cle = req.mode === "navigate" ? "index.html" : req;
    const garde = await c.match(cle, { ignoreSearch: true });
    const frais = fetch(req).then((r) => {
      if (r && r.ok && r.type === "basic") c.put(cle, r.clone());
      return r;
    }).catch(() => garde);
    return garde || frais;
  }));
});
