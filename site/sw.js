// Offline-Betrieb und schneller Start: Beim Öffnen wird nur die Seite selbst (index.html) im Netz geholt. Trägt sie dieselbe
// Fassung (fk-version) wie dieser Speicher, kommen alle übrigen Dateien sofort aus dem Speicher – sonst aus dem Netz. So kommen
// Updates weiter sofort an, ohne bei jedem Start über 50 Dateien einzeln nachzufragen. Ohne Verbindung: alles aus dem Speicher.
// Beim Installieren wird alles frisch vom Server geholt (nicht aus dem HTTP-Cache), damit kein alter Stand eingefroren wird.
const V = "fk-0.48.0";
const FACES = "fk-faces-2";                    // gespeicherte Kartenbilder (wie in ui/scene3d.js)
// three.js liegt in einem eigenen Cache, der nur mit einer neuen three.js-Version wechselt – sonst lüde jedes
// App-Update die Bibliothek neu. Neue three.js-Version → Namen ändern.
// three.min.js: nur die genutzten Teile, verkleinert (590 KB statt 2,1 MB; gepackt 148 statt 419 KB) – Bau siehe vendor/three/BAU.txt
const THREE_C = "fk-three-r187-min";
const THREE_FILES = ["vendor/three/three.min.js", "vendor/three/LICENSE.txt"];
// Pokerräume: große Bilder, ebenfalls in einem eigenen Cache. Neue Bilder → Namen ändern. Videoschleifen und die übrigen Optiken kommen erst beim Spielen dazu.
const RAUM_C = "fk-raum-2";
const RAUM_FILES = ["hof", "keller", "casino"].flatMap(p => [`assets/poker/foto/${p}-quer.webp`, `assets/poker/foto/${p}-hoch.webp`, ...["foto", "comic", "spiel", "trick", "strich"].map(l => `assets/poker/${l}/${p}.webp`)]).concat("assets/poker/story.webp");
const FILES = ["./", "index.html", "manifest.webmanifest", "ui/style.css", "ui/poker.css", "ui/app.js", "ui/shell.js", "ui/home.js", "ui/poker.js", "ui/pokerart.js", "ui/pokerprops.js", "ui/looks.js", "ui/story.js", "engine/story.js", "ui/gauner.js", "ui/ingame.js", "ui/kasse.js", "ui/pokerroom.js", "ui/pokerview.js", "ui/pokerscene.js", "ui/puzzles.js", "ui/meta.js", "ui/pages.js", "ui/settings.js", "ui/table.js", "ui/tableview.js", "ui/tablegl.js", "ui/tablechat.js", "ui/tableanim.js", "ui/online.js", "ui/cardart.js", "ui/fx.js", "ui/sound.js", "ui/soundpacks.js", "ui/i18n.js", "ui/lang/en.js", "ui/recorder.js", "ui/store.js", "ui/modal.js", "ui/avatar.js", "ui/scene3d.js",
  "engine/game.js", "engine/cards.js", "engine/rng.js", "engine/bots.js", "engine/modes.js", "engine/economy.js", "engine/progress.js", "engine/skill.js", "engine/daily.js", "engine/puzzle.js", "engine/quests.js", "engine/review.js", "engine/cosmetics.js", "engine/room.js", "engine/net.js", "engine/link.js", "engine/client.js", "engine/remote.js", "engine/result.js", "engine/poker.js", "engine/pokerbots.js", "engine/pokercast.js", "engine/pokerseat.js",
  "assets/fonts/fredoka-latin.woff2", "assets/fonts/fredoka-latin-ext.woff2", "assets/icon.svg", "assets/icon-192.png", "assets/icon-512.png", "assets/icon-maskable-512.png",
  "assets/LIZENZEN.txt", "assets/fonts/OFL.txt",
  ...["card1", "card2", "card3", "slide1", "slide2", "slide3", "slide4", "shove", "riffle", "chip1", "chip2", "chip3", "clock"].map(n => `assets/sfx/${n}.mp3`)];
self.addEventListener("install", e => {
  e.waitUntil(Promise.all([
    caches.open(V).then(async c => { await c.addAll(FILES.map(f => new Request(f, { cache: "reload" }))); await c.put("__zeit", new Response(String(Date.now()))); }),
    ...[[THREE_C, THREE_FILES], [RAUM_C, RAUM_FILES]].map(([n, list]) => caches.open(n).then(async c => { const miss = []; for (const f of list) if (!(await c.match(f))) miss.push(f); await c.addAll(miss); })),
  ]).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== FACES && k !== THREE_C && k !== RAUM_C && k !== CLIENTS).map(k => caches.delete(k)))).then(() => tidy().catch(() => { })).then(() => self.clients.claim()));
});
// Seiten, die aus dem Cache geladen wurden (langsames Netz/offline): ihre Dateien auch aus dem Cache – ein Stand je Seite
// Der Browser beendet einen untätigen Service Worker nach etwa 30 s. Deshalb steht der Merker zusätzlich in einem kleinen Cache – sonst
// ginge nach einer Minute im Menü jede weitere Datei (Poker, 3D, Klänge) wieder zuerst ins Netz.
const CLIENTS = "fk-clients", seen = new Set(), keyOf = id => new Request(`__c/${V}/${id}`);
const fromCache = { add(id) { seen.add(id); return caches.open(CLIENTS).then(c => c.put(keyOf(id), new Response("1"))).catch(() => { }); },
  async has(id) { if (!id) return false; if (seen.has(id)) return true; try { const hit = await (await caches.open(CLIENTS)).match(keyOf(id)); if (hit) seen.add(id); return !!hit; } catch { return false; } } };
// alte Merker: andere Fassung oder Seite längst zu
async function tidy() { const c = await caches.open(CLIENTS), open = new Set((await self.clients.matchAll({ includeUncontrolled: true })).map(x => x.id)); for (const r of await c.keys()) { const [, v, id] = r.url.match(/__c\/([^/]+)\/(.+)$/) || []; if (v !== V || !open.has(id)) await c.delete(r); } }
// Kurz nach einer Veröffentlichung kann ein Zwischenserver einzelne Dateien noch alt ausliefern. Darum wird der Speicher
// frühestens 15 Minuten nach dem Einrichten einmal im Hintergrund komplett nachgeprüft – danach nie wieder für diese Fassung.
async function recheck() {
  const c = await caches.open(V); if (await c.match("__ok")) return;
  const t = +(await (await c.match("__zeit"))?.text() || 0); if (Date.now() - t < 15 * 60e3) return;
  await new Promise(r => setTimeout(r, 6000));                       // der Start geht vor
  const got = await Promise.all(FILES.map(async f => [f, await fetch(new Request(f, { cache: "no-cache" }))]));
  if (!got.every(x => x[1].ok) || !(await (await fetch("sw.js", { cache: "no-cache" })).text()).includes(`"${V}"`)) return;   // inzwischen gibt es eine neuere Fassung
  for (const [f, r] of got) await c.put(f, r);
  await c.put("__ok", new Response("1"));
}
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  // three.js und Pokerräume: aus dem eigenen Cache (ändert sich nur mit dem Cache-Namen)
  const path = new URL(e.request.url).pathname, own = path.includes("/vendor/three/") ? THREE_C : path.includes("/assets/poker/") ? RAUM_C : "";
  if (own) {
    e.respondWith((async () => {
      const c = await caches.open(own), hit = await c.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(e.request); if (res.status === 200) c.put(e.request, res.clone()); return res;
    })());
    return;
  }
  e.respondWith((async () => {
    // Netz zuerst – bei sehr langsamer Verbindung nach 4 s auf den Cache ausweichen (falls vorhanden).
    // Fehlerantwort (z. B. 404/503 während eines Pages-Deploys): lieber die gespeicherte Datei als eine kaputte App.
    // Programmteile nie einzeln mischen: kam die Seite aus dem Cache, kommen auch ihre Skripte daher; sonst warten sie
    // länger aufs Netz (alt und neu gemischt hieße: fehlender Export → weißer Bildschirm).
    const nav = e.request.mode === "navigate", script = e.request.destination === "script";
    const cached = async () => (await (await caches.open(V)).match(e.request, { ignoreSearch: true })) || caches.match(e.request, { ignoreSearch: true });
    if (!nav && await fromCache.has(e.clientId)) { const hit = await cached(); if (hit) return hit; }
    const net = fetch(e.request, { cache: "no-cache" }).then(async res => {
      if (res.ok) {
        const c = await caches.open(V);
        if (nav && e.resultingClientId && (await res.clone().text()).includes(`content="${V}"`)) { fromCache.add(e.resultingClientId); try { e.waitUntil(recheck().catch(() => { })); } catch { /* Antwort kam schon aus dem Speicher */ } }
        c.put(e.request, res.clone()); return res;
      }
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
