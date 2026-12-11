// Offline-Betrieb: Netz zuerst (damit Updates sofort ankommen), Cache als Rückfall ohne Verbindung.
// Beim Installieren wird alles frisch vom Server geholt (nicht aus dem HTTP-Cache), damit kein alter Stand eingefroren wird.
const V = "fk-0.28.0";
const FACES = "fk-faces-2";                    // gespeicherte Kartenbilder (wie in ui/scene3d.js)
const FILES = ["./", "index.html", "manifest.webmanifest", "ui/style.css", "ui/app.js", "ui/table.js", "ui/online.js", "ui/cardart.js", "ui/fx.js", "ui/sound.js", "ui/recorder.js", "ui/store.js", "ui/modal.js", "ui/avatar.js", "ui/scene3d.js", "vendor/three/three.module.js", "vendor/three/three.core.js", "vendor/three/LICENSE.txt",
  "engine/game.js", "engine/cards.js", "engine/rng.js", "engine/bots.js", "engine/modes.js", "engine/economy.js", "engine/progress.js", "engine/skill.js", "engine/daily.js", "engine/puzzle.js", "engine/quests.js", "engine/review.js", "engine/cosmetics.js", "engine/room.js", "engine/net.js", "engine/link.js", "engine/client.js", "engine/remote.js",
  "assets/fonts/fredoka-latin.woff2", "assets/fonts/fredoka-latin-ext.woff2", "assets/icon.svg", "assets/icon-192.png", "assets/icon-512.png", "assets/icon-maskable-512.png",
  "assets/LIZENZEN.txt", "assets/fonts/OFL.txt",
  ...["card1", "card2", "card3", "slide1", "slide2", "slide3", "slide4", "shove", "riffle", "chip1", "chip2", "chip3", "clock"].map(n => `assets/sfx/${n}.mp3`)];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== FACES).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    // Netz zuerst – aber bei sehr langsamer Verbindung nach 4 s auf den Cache ausweichen (falls vorhanden)
    const net = fetch(e.request, { cache: "no-cache" }).then(async res => { if (res.ok) { const c = await caches.open(V); c.put(e.request, res.clone()); } return res; });
    net.catch(() => {});
    try {
      const slow = new Promise(r => setTimeout(r, 4000)).then(async () => (await caches.match(e.request, { ignoreSearch: true })) || net);
      return await Promise.race([net, slow]);
    } catch {
      return (await caches.match(e.request, { ignoreSearch: true })) || (e.request.mode === "navigate" ? caches.match("index.html") : Response.error());
    }
  })());
});
