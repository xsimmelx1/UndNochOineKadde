// Offline-Betrieb: Netz zuerst (damit Updates sofort ankommen), Cache als Rückfall ohne Verbindung.
// Beim Installieren wird alles frisch vom Server geholt (nicht aus dem HTTP-Cache), damit kein alter Stand eingefroren wird.
const V = "fk-0.44.0";
const FACES = "fk-faces-2";                    // gespeicherte Kartenbilder (wie in ui/scene3d.js)
// three.js liegt in einem eigenen Cache, der nur mit einer neuen three.js-Version wechselt – sonst lüde jedes
// App-Update die Bibliothek neu. Neue three.js-Version → Namen ändern.
// three.min.js: nur die genutzten Teile, verkleinert (590 KB statt 2,1 MB; gepackt 148 statt 419 KB) – Bau siehe vendor/three/BAU.txt
const THREE_C = "fk-three-r187-min";
const THREE_FILES = ["vendor/three/three.min.js", "vendor/three/LICENSE.txt"];
const FILES = ["./", "index.html", "manifest.webmanifest", "ui/style.css", "ui/poker.css", "ui/app.js", "ui/shell.js", "ui/home.js", "ui/poker.js", "ui/pokerart.js", "ui/puzzles.js", "ui/meta.js", "ui/pages.js", "ui/settings.js", "ui/table.js", "ui/tableview.js", "ui/tablegl.js", "ui/tablechat.js", "ui/tableanim.js", "ui/online.js", "ui/cardart.js", "ui/fx.js", "ui/sound.js", "ui/soundpacks.js", "ui/i18n.js", "ui/lang/en.js", "ui/recorder.js", "ui/store.js", "ui/modal.js", "ui/avatar.js", "ui/scene3d.js",
  "engine/game.js", "engine/cards.js", "engine/rng.js", "engine/bots.js", "engine/modes.js", "engine/economy.js", "engine/progress.js", "engine/skill.js", "engine/daily.js", "engine/puzzle.js", "engine/quests.js", "engine/review.js", "engine/cosmetics.js", "engine/room.js", "engine/net.js", "engine/link.js", "engine/client.js", "engine/remote.js", "engine/result.js", "engine/poker.js", "engine/pokerbots.js", "engine/pokerseat.js",
  "assets/fonts/fredoka-latin.woff2", "assets/fonts/fredoka-latin-ext.woff2", "assets/icon.svg", "assets/icon-192.png", "assets/icon-512.png", "assets/icon-maskable-512.png",
  "assets/LIZENZEN.txt", "assets/fonts/OFL.txt",
  ...["card1", "card2", "card3", "slide1", "slide2", "slide3", "slide4", "shove", "riffle", "chip1", "chip2", "chip3", "clock"].map(n => `assets/sfx/${n}.mp3`)];
self.addEventListener("install", e => {
  e.waitUntil(Promise.all([
    caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))),
    caches.open(THREE_C).then(async c => { const miss = []; for (const f of THREE_FILES) if (!(await c.match(f))) miss.push(f); await c.addAll(miss); }),
  ]).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== FACES && k !== THREE_C).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Seiten, die aus dem Cache geladen wurden (langsames Netz/offline): ihre Dateien auch aus dem Cache – ein Stand je Seite
const fromCache = new Set();
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  // three.js: aus dem eigenen Cache (ändert sich nur mit dem Cache-Namen)
  if (new URL(e.request.url).pathname.includes("/vendor/three/")) {
    e.respondWith((async () => {
      const c = await caches.open(THREE_C), hit = await c.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(e.request); if (res.ok) c.put(e.request, res.clone()); return res;
    })());
    return;
  }
  e.respondWith((async () => {
    // Netz zuerst – bei sehr langsamer Verbindung nach 4 s auf den Cache ausweichen (falls vorhanden).
    // Fehlerantwort (z. B. 404/503 während eines Pages-Deploys): lieber die gespeicherte Datei als eine kaputte App.
    // Programmteile nie einzeln mischen: kam die Seite aus dem Cache, kommen auch ihre Skripte daher; sonst warten sie
    // länger aufs Netz (alt und neu gemischt hieße: fehlender Export → weißer Bildschirm).
    const nav = e.request.mode === "navigate", script = e.request.destination === "script";
    const cached = () => caches.match(e.request, { ignoreSearch: true });
    if (!nav && fromCache.has(e.clientId)) { const hit = await cached(); if (hit) return hit; }
    const net = fetch(e.request, { cache: "no-cache" }).then(async res => {
      if (res.ok) { const c = await caches.open(V); c.put(e.request, res.clone()); return res; }
      const hit = await cached(); if (hit && nav && e.resultingClientId) fromCache.add(e.resultingClientId);
      return hit || res;
    });
    net.catch(() => {});
    try {
      // Skripte einer frischen Seite: länger aufs Netz warten (10 s), erst dann Cache – und ab da die ganze Seite aus dem Cache
      const slow = new Promise(r => setTimeout(r, script ? 10000 : 4000)).then(async () => {
        const hit = await cached(); if (!hit) return net;
        if (nav && e.resultingClientId) fromCache.add(e.resultingClientId);
        if (script && e.clientId) fromCache.add(e.clientId);
        return hit;
      });
      return await Promise.race([net, slow]);
    } catch {
      if (nav && e.resultingClientId) fromCache.add(e.resultingClientId);
      return (await cached()) || (nav ? caches.match("index.html") : Response.error());
    }
  })());
});
