// Echte 3D-Tischszene (three.js, WebGL): eine Kamera über einem runden Tisch.
// Ablage und Ziehstapel liegen auf der Platte, die Mitspieler halten ihre Karten stehend vor sich.
// Perspektive, Überdeckung und Schatten ergeben sich aus der Szene – nichts wird je Element nachgestellt.
// Die eigene Hand, Avatare und Knöpfe bleiben flaches HTML darüber (wie im Vorbild).
import * as THREE from "../vendor/three/three.min.js";
import { cardSvg, BACK_SVG, BACK_KEY, BACK_DEFS, PAL } from "./cardart.js";
import { MAT_COLORS } from "../engine/cosmetics.js";

const CW = 0.6, CH = 0.9;                       // Kartenmaß in Szenen-Einheiten (2:3)
const R = 5.8;                                  // Tischradius (reicht wie im Vorbild über den Bildrand)
const RS = 5.2;                                 // Radius, auf dem die Mitspieler sitzen
const MID_Z = -1.1;                             // Ablage liegt etwas hinter der Tischmitte (vorn ist Platz für die eigene Hand)
const DEFS = (BACK_DEFS.match(/<defs>([\s\S]*)<\/defs>/) || [, ""])[1];

// ---------- Texturen ----------
const texCache = new Map();
// Ein SVG als Bild sieht das Seiten-CSS nicht: Schrift (als data-URL) und Ziffern-Stil kommen direkt hinein
const STYLE = fetch(new URL("../assets/fonts/fredoka-latin.woff2", import.meta.url)).then(r => r.blob())
  .then(b => new Promise(res => { const f = new FileReader(); f.onload = () => res(f.result); f.readAsDataURL(b); }))
  .then(url => `<style>@font-face{font-family:Fredoka;src:url(${url}) format("woff2");font-weight:300 700}.cd-t{font-family:Fredoka,system-ui,sans-serif;font-weight:700;fill:#fff;text-anchor:middle;stroke:#141414;stroke-width:3.6px;stroke-linejoin:round;paint-order:stroke}</style>`)
  .catch(() => "");
async function svgToCanvas(svg, w = 384, h = 576) {
  const style = await STYLE;
  let s = svg.replace("<svg ", `<svg width="${w}" height="${h}" `);
  s = s.includes("<defs>") ? s.replace("<defs>", style + "<defs>" + DEFS) : s.replace(/(<svg[^>]*>)/, `$1${style}<defs>${DEFS}</defs>`);
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => { const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").drawImage(img, 0, 0, w, h); res(c); };
    img.onerror = rej;
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(s);
  });
}
export function canvasTex(canvas, renderer) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}
// Unbewegliche Teile (Raum, Möbel, Tisch, Sessel) zu wenigen Stücken je Material zusammenfassen: gleiches Bild,
// aber statt ~300 Einzelteilen nur ein paar Dutzend Zeichenaufrufe je Bild – das entlastet schwache Geräte stark.
// Teile mit mehreren Materialien, gespiegelte Teile oder solche mit eigener Zeichenreihenfolge bleiben einzeln.
// Materialien, die sich nur in der Farbe unterscheiden (Bücher, Blumen, Polster …), landen im selben Topf: die Farbe wandert
// in die Eckpunkte (vertexColors) – ein Zeichenaufruf statt einem je Farbe (71 → 38 unbewegliche Teile in der Stube)
// (Vergleich über die Eigenschaften selbst – material.toJSON() würde jede Textur als PNG kodieren: ~0,7 s)
const SIG_SKIP = new Set(["uuid", "name", "color", "id", "version", "userData", "_listeners", "type"]);
const matSig = m => {
  if (m.vertexColors) return m.uuid;
  let out = m.type;
  for (const k of Object.keys(m)) {
    if (SIG_SKIP.has(k)) continue;
    const v = m[k];
    if (v == null || typeof v === "number" || typeof v === "boolean" || typeof v === "string") out += `|${k}=${v}`;
    else if (v.isColor) out += `|${k}=${v.getHexString()}`;
    else if (v.isTexture) out += `|${k}=${v.uuid}`;
    else if (typeof v.toArray === "function") out += `|${k}=${v.toArray().join(",")}`;
    else if (typeof v !== "function") out += `|${k}=?${Object.prototype.toString.call(v)}`;
  }
  return out;
};
export function bake(roots, into) {
  into.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(into.matrixWorld).invert(), buckets = new Map(), m4 = new THREE.Matrix4(), sigs = new Map();
  for (const root of roots) {
    root.updateMatrixWorld(true);
    root.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || !o.visible || o.renderOrder || o.matrixWorld.determinant() === 0) return;
      const g = o.geometry, names = Object.keys(g.attributes).sort();
      if (g.morphAttributes && Object.keys(g.morphAttributes).length) return;
      if (names.some(n => g.attributes[n].isInterleavedBufferAttribute)) return;
      if (g.attributes.color) return;                                // hat schon eigene Eckfarben: so lassen
      const sig = sigs.get(o.material) ?? sigs.set(o.material, matSig(o.material)).get(o.material);
      const k = `${sig}|${o.castShadow}|${o.receiveShadow}|${names.join(",")}`;
      (buckets.get(k) || buckets.set(k, []).get(k)).push(o);
    });
  }
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    const multi = list.some(o => o.material !== list[0].material);    // verschiedene Farben → Eckfarben
    const geos = list.map(o => { const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); g.applyMatrix4(m4.multiplyMatrices(inv, o.matrixWorld));
      // gespiegelt (negative Skalierung): Umlaufsinn der Dreiecke umdrehen, sonst zeigten die Flächen nach innen
      if (m4.determinant() < 0) for (const a of Object.values(g.attributes)) { const k = a.itemSize, arr = a.array; for (let t = 0; t < a.count; t += 3) for (let j = 0; j < k; j++) { const x = arr[(t + 1) * k + j]; arr[(t + 1) * k + j] = arr[(t + 2) * k + j]; arr[(t + 2) * k + j] = x; } }
      if (multi) { const c = o.material.color || new THREE.Color(1, 1, 1), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute("color", new THREE.BufferAttribute(a, 3)); }
      return g; });
    const merged = new THREE.BufferGeometry();
    for (const name of Object.keys(geos[0].attributes)) {
      const a0 = geos[0].attributes[name], size = a0.itemSize, arr = new Float32Array(geos.reduce((n, g) => n + g.attributes[name].count * size, 0));
      let off = 0; for (const g of geos) { const a = g.attributes[name].array; arr.set(a, off); off += a.length; }
      merged.setAttribute(name, new THREE.BufferAttribute(arr, size, a0.normalized));
    }
    merged.computeBoundingSphere();
    let mat = list[0].material;
    if (multi) { mat = mat.clone(); mat.vertexColors = true; mat.color?.setRGB(1, 1, 1); }
    const m = new THREE.Mesh(merged, mat); m.castShadow = list[0].castShadow; m.receiveShadow = list[0].receiveShadow; into.add(m);
    for (const o of list) o.parent?.remove(o);
    geos.forEach(g => g.dispose());
  }
  // leer gewordene Gruppen entfernen, alles Übrige als unbeweglich markieren (spart das Neurechnen der Matrizen je Bild)
  const prune = o => { for (const c of [...o.children]) prune(c); if (o !== into && !roots.includes(o) && o.isGroup && !o.children.length) o.parent?.remove(o); };
  roots.forEach(prune);
  for (const o of [into, ...roots]) o.traverse(x => { x.updateMatrix(); x.matrixAutoUpdate = false; });
  into.updateMatrixWorld(true);
}

// Kartenbilder: eine SVG-Karte zu rastern kostet 50–400 ms am Stück (auf dem Handy mehr) – das Spiel stünde so lange still.
// Darum wird jedes Bild nur einmal je Gerät gerastert und als PNG im Cache-Speicher abgelegt; danach dekodiert der
// Browser es im Hintergrund (createImageBitmap), der Hauptfaden kopiert es nur noch (~1 ms).
const FACES = "fk-faces-2", faceCache = new Map();   // Nummer erhöhen, wenn sich die Kartenzeichnung ändert (alter Speicher wird dann gelöscht)
const hashStr = s => { let h = 5381, g = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h = (h * 33) ^ c; g = (g * 31) ^ c; } return (h >>> 0).toString(36) + (g >>> 0).toString(36) + s.length.toString(36); };
// Kartenbild als PNG im Cache ablegen (nächster Start lädt es statt neu zu rastern). Das PNG-Kodieren kostet je Bild
// 30–60 ms – auf dem Haupt-Thread waren das Ruckler mitten im Spiel. Deshalb in einem kleinen Hintergrund-Thread
// (OffscreenCanvas); ohne den (alte Browser) nur im echten Leerlauf.
let faceWorker;
function storeFace(key, c) {
  if (faceWorker === undefined) {
    faceWorker = null;
    try {
      if (typeof OffscreenCanvas !== "undefined" && window.Worker && window.createImageBitmap) {
        const src = `onmessage = async e => { const { key, bm, store } = e.data; try { const oc = new OffscreenCanvas(bm.width, bm.height); oc.getContext("2d").drawImage(bm, 0, 0); bm.close();
          const b = await oc.convertToBlob({ type: "image/png" }); await (await caches.open(store)).put(key, new Response(b, { headers: { "content-type": "image/png" } })); } catch (x) { } };`;
        faceWorker = new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
      }
    } catch { faceWorker = null; }
  }
  if (faceWorker) { createImageBitmap(c).then(bm => faceWorker.postMessage({ key: new URL(key, location.href).href, bm, store: FACES }, [bm])).catch(() => { }); return; }
  (window.requestIdleCallback || (f => setTimeout(f, 3000)))(() => { try { c.toBlob(b => { if (b) caches.open(FACES).then(cs => cs.put(key, new Response(b, { headers: { "content-type": "image/png" } }))).catch(() => { }); }, "image/png"); } catch { } });
}
export async function faceCanvas(svg, w = 384, h = 576) {
  const key = `faces/${hashStr(svg)}${w === 384 ? "" : "-" + w}.png`;
  if (faceCache.has(key)) return faceCache.get(key);
  const p = (async () => {
    try {
      const r = await (await caches.open(FACES)).match(key);
      if (r) { const bm = await createImageBitmap(await r.blob()); const c = document.createElement("canvas"); c.width = bm.width; c.height = bm.height; c.getContext("2d").drawImage(bm, 0, 0); bm.close?.(); return c; }
    } catch { /* kein Cache-Speicher (z. B. privat) – dann eben rastern */ }
    const c = await svgToCanvas(svg, w, h);
    storeFace(key, c);
    return c;
  })();
  faceCache.set(key, p); p.catch(() => faceCache.delete(key));
  return p;
}
// Texturen sind für alle Szenen dieselben, auf der Grafikkarte liegen sie aber je Renderer (neue Szene nach Kulissenwechsel):
// merken, welcher Renderer welches Bild schon hat – sonst lud die neue Szene jedes Bild erst mitten im Flug hoch (Ruckler)
const uploaded = new WeakMap();
export function upload(t, renderer) { let s = uploaded.get(t); if (!s) uploaded.set(t, s = new WeakSet()); if (!s.has(renderer)) { renderer.initTexture(t); s.add(renderer); } }
const hasUpload = (t, renderer) => !!uploaded.get(t)?.has(renderer);
async function cardTex(key, svg, renderer) {
  if (!texCache.has(key)) {
    const p = faceCanvas(svg).then(c => { const t = canvasTex(c, renderer); upload(t, renderer); return t; });
    // fehlgeschlagen (z. B. Bild unter Speicherdruck nicht dekodiert): nicht für immer merken – sonst lud die Karte nie wieder
    texCache.set(key, p); p.catch(() => { if (texCache.get(key) === p) texCache.delete(key); });
  }
  return texCache.get(key);
}
// Hintergrundarbeit im Menü (Kartenbilder, Tisch vorbauen) nur, wenn gerade niemand tippt: seit 1,2 s keine Eingabe und
// der Browser im Leerlauf. Vorher wurde ein Schritt spätestens nach 1,5–2 s erzwungen – mitten ins Tippen (Menü ruckelte).
let lastInput = 0;
if (typeof window !== "undefined") for (const t of ["pointerdown", "keydown", "wheel", "touchstart"]) addEventListener(t, () => { lastInput = performance.now(); }, { capture: true, passive: true });
export const quiet = (hurry = () => false) => new Promise(res => {
  const ric = window.requestIdleCallback || (f => setTimeout(f, 50));
  const step = () => { if (hurry()) return res();
    if (document.querySelector(".pk")) return addEventListener("hashchange", () => setTimeout(step, 600), { once: true });   // am Pokertisch nie im Hintergrund bauen
    const wait = lastInput + 1200 - performance.now(); if (wait > 0) return setTimeout(step, wait + 20); ric(() => (performance.now() - lastInput < 1200 && !hurry() ? step() : res())); };
  step();
});
// Vorrat anlegen, solange nichts läuft (Lobby): je Karte ein Bild, dazwischen Ruhe abwarten. Bereits gespeicherte kosten fast nichts.
export async function warmFaces(cards, busy = () => false) {
  const seen = new Set(), idle = () => quiet(busy);
  for (const c of cards) {
    const svg = cardSvg(c), k = hashStr(svg); if (seen.has(k)) continue; seen.add(k);
    await idle(); if (busy()) return false;
    await faceCanvas(svg).catch(() => { });
  }
  return true;
}

// Holzplatte (Bretter mit Maserung), Filz, Rasen, Boden – alles zur Laufzeit gezeichnet
export function paint(w, h, fn) { const c = document.createElement("canvas"); c.width = w; c.height = h; fn(c.getContext("2d"), w, h); return c; }
export const rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(7);
// Große Flächen: ein Viertel zeichnen und viermal gespiegelt auflegen (¼ der Arbeit; bei 1–3 Pixel großen Punkten nicht zu sehen).
// Die übersprungenen Zufallszahlen werden trotzdem gezogen – alles, was danach gezeichnet wird, bleibt, wie es war.
export function noise(g, w, h, n, a, col) {
  if (n >= 20000 && w >= 1024) {
    const t = paint(w / 2, h / 2, q => dots(q, w / 2, h / 2, n >> 2, a, col)); for (let i = (n - (n >> 2)) * 6; i > 0; i--) rnd();
    for (const sx of [1, -1]) for (const sy of [1, -1]) { g.save(); g.translate(sx < 0 ? w : 0, sy < 0 ? h : 0); g.scale(sx, sy); g.drawImage(t, 0, 0); g.restore(); }
    return;
  }
  dots(g, w, h, n, a, col);
}
function dots(g, w, h, n, a, col) { for (let i = 0; i < n; i++) { g.fillStyle = col(rnd()); g.globalAlpha = a * rnd(); g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2); } g.globalAlpha = 1; }
// Filz: viele kurze, ungeordnete Fasern in hell und dunkel
export function felt(g, w, h, hi, lo) {
  g.lineWidth = 1; g.lineCap = "round";
  for (let k = 0; k < 14000; k++) { const x = rnd() * w, y = rnd() * h, a = rnd() * 7, l = 2 + rnd() * 4;
    g.strokeStyle = k % 2 ? hi : lo; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
}
export const SURF = {
  wiese: () => paint(1024, 1024, (g, w, h) => {
    const planks = 11, pw = w / planks;
    for (let i = 0; i < planks; i++) {
      const l = 50 + (i * 37 % 9) - 4;
      g.fillStyle = `hsl(28 ${38 + (i * 13 % 7)}% ${l}%)`; g.fillRect(i * pw, 0, pw, h);
      for (let k = 0; k < 26; k++) { g.strokeStyle = `rgba(90,50,20,${0.05 + rnd() * 0.08})`; g.lineWidth = 1 + rnd() * 2; g.beginPath();
        const x = i * pw + rnd() * pw; g.moveTo(x, 0); g.bezierCurveTo(x + (rnd() - .5) * 18, h * .33, x + (rnd() - .5) * 18, h * .66, x + (rnd() - .5) * 10, h); g.stroke(); }
      g.fillStyle = "rgba(60,30,10,.45)"; g.fillRect(i * pw, 0, 2.5, h);
    }
    noise(g, w, h, 9000, .08, v => v > .5 ? "#fff" : "#000");
    // Details: Astlöcher mit Jahresringen, feine Poren, ein paar Kratzer und ein blasser Glasrand (benutzter Tisch)
    for (let k = 0; k < 7; k++) {
      const x = rnd() * w, y = rnd() * h, rx = 6 + rnd() * 10, ry = rx * (2.2 + rnd() * 1.5);
      for (let j = 5; j >= 0; j--) { g.strokeStyle = `rgba(70,35,12,${.12 + (5 - j) * .03})`; g.lineWidth = 1.4; g.beginPath(); g.ellipse(x, y, rx * (1 + j * .55), ry * (1 + j * .35), 0, 0, 7); g.stroke(); }
      g.fillStyle = "rgba(60,28,8,.45)"; g.beginPath(); g.ellipse(x, y, rx * .6, ry * .5, 0, 0, 7); g.fill();
    }
    for (let k = 0; k < 2200; k++) { g.fillStyle = "rgba(50,22,6,.22)"; g.fillRect(rnd() * w, rnd() * h, 1, 3 + rnd() * 5); }
    g.lineCap = "round";
    for (let k = 0; k < 16; k++) { const x = rnd() * w, y = rnd() * h, a = rnd() * 7, l = 20 + rnd() * 60;
      g.strokeStyle = `rgba(255,236,205,${.1 + rnd() * .12})`; g.lineWidth = .8; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a + .3) * l / 2, y + Math.sin(a + .3) * l / 2, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
    g.strokeStyle = "rgba(80,40,12,.13)"; g.lineWidth = 5; g.beginPath(); g.arc(w * .78, h * .3, 34, .4, 5.9); g.stroke();
    g.lineWidth = 2; g.beginPath(); g.arc(w * .78, h * .3, 30, 1, 5); g.stroke();
    const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); r.addColorStop(0, "rgba(255,240,210,.25)"); r.addColorStop(1, "rgba(60,30,10,.25)"); g.fillStyle = r; g.fillRect(0, 0, w, h);
  }),
  arena: () => paint(1024, 1024, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); r.addColorStop(0, "#4a9bff"); r.addColorStop(.7, "#2466d0"); r.addColorStop(1, "#173f8f");
    g.fillStyle = r; g.fillRect(0, 0, w, h); noise(g, w, h, 40000, .12, v => v > .5 ? "#bfe0ff" : "#0b2a66");
    felt(g, w, h, "rgba(200,230,255,.09)", "rgba(5,20,60,.12)");
    g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 6; g.beginPath(); g.arc(w / 2, h / 2, w * .46, 0, 7); g.stroke();
  }),
  nacht: () => paint(1024, 1024, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); r.addColorStop(0, "#3a9a66"); r.addColorStop(.7, "#1f6a44"); r.addColorStop(1, "#124029");
    g.fillStyle = r; g.fillRect(0, 0, w, h); noise(g, w, h, 40000, .12, v => v > .5 ? "#b8f0cc" : "#06301a");
    felt(g, w, h, "rgba(190,255,215,.09)", "rgba(0,30,12,.12)");
  }),
};
export const GROUND = {
  wiese: () => paint(512, 512, (g, w, h) => { g.fillStyle = "#4f9e43"; g.fillRect(0, 0, w, h); noise(g, w, h, 30000, .35, v => v > .6 ? "#7cc760" : v > .3 ? "#3b8434" : "#2f6e2a"); }),
  arena: () => paint(512, 512, (g, w, h) => { g.fillStyle = "#24202e"; g.fillRect(0, 0, w, h); noise(g, w, h, 20000, .2, v => v > .5 ? "#3a3448" : "#14111b"); }),
  nacht: () => paint(512, 512, (g, w, h) => { g.fillStyle = "#3a2a20"; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 64) { g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(0, y, w, 3); } noise(g, w, h, 20000, .15, v => v > .5 ? "#5a4030" : "#1c120c"); }),
};
SURF.stube = SURF.wiese;
// Dielenboden: Eichenbretter mit versetzten Stößen und Maserung
GROUND.stube = () => paint(1024, 1024, (g, w, h) => {
  const rows = 8, rh = h / rows;
  for (let r = 0; r < rows; r++) {
    let x = -((r * 397) % 500);
    while (x < w) {
      const len = 380 + rnd() * 320, l = 38 + rnd() * 6;
      g.fillStyle = `hsl(${27 + rnd() * 5} ${28 + rnd() * 8}% ${l}%)`; g.fillRect(x, r * rh, len, rh);
      for (let k = 0; k < 9; k++) { g.strokeStyle = `rgba(60,30,12,${.06 + rnd() * .1})`; g.lineWidth = 1 + rnd() * 1.5; g.beginPath();
        const y = r * rh + rnd() * rh; g.moveTo(x, y); g.bezierCurveTo(x + len * .3, y + (rnd() - .5) * 10, x + len * .7, y + (rnd() - .5) * 10, x + len, y + (rnd() - .5) * 6); g.stroke(); }
      g.fillStyle = "rgba(40,20,8,.55)"; g.fillRect(x, r * rh, 2, rh);
      x += len;
    }
    g.fillStyle = "rgba(40,20,8,.5)"; g.fillRect(0, r * rh, w, 2);
  }
  noise(g, w, h, 20000, .06, v => v > .5 ? "#fff" : "#000");
});
const RIM = { wiese: 0x7a4a26, arena: 0x1a1a22, nacht: 0x4a2a16 };

// Kartenkante (Papierschichten) für den Stapel
const edgeTex = r => canvasTex(paint(64, 64, (g, w, h) => { for (let y = 0; y < h; y += 4) { g.fillStyle = "#f4f6fb"; g.fillRect(0, y, w, 2.6); g.fillStyle = "#b4bccd"; g.fillRect(0, y + 2.6, w, 1.4); } }), r);


// ---------- Karte als Körper: abgerundete Platte mit Dicke, Bild oben und unten, Papierkante rundum ----------
// Die Ecken sind echte Geometrie (Radius wie in der Kartenzeichnung, 8 von 100), dadurch glatt statt gezackt.
const CT = 0.012, CR = CW * 0.08;
const cardShape = (() => {
  const s = new THREE.Shape(), w = CW / 2, h = CH / 2, r = CR, P = Math.PI;
  s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.absarc(w - r, -h + r, r, -P / 2, 0, false);
  s.lineTo(w, h - r); s.absarc(w - r, h - r, r, 0, P / 2, false);
  s.lineTo(-w + r, h); s.absarc(-w + r, h - r, r, P / 2, P, false);
  s.lineTo(-w, -h + r); s.absarc(-w + r, -h + r, r, P, P * 1.5, false);
  return s;
})();
const cardUV = {                                   // Bild genau einmal über die Fläche, Kante ohne Bild
  generateTopUV: (g, v, a, b, c) => [a, b, c].map(i => new THREE.Vector2(v[i * 3] / CW + .5, v[i * 3 + 1] / CH + .5)),
  generateSideWallUV: () => [0, 1, 2, 3].map(() => new THREE.Vector2()),
};
const cardGeo = new THREE.ExtrudeGeometry(cardShape, { depth: CT, bevelEnabled: false, curveSegments: 4, UVGenerator: cardUV }).translate(0, 0, -CT / 2);
export const edgeMat = new THREE.MeshStandardMaterial({ color: 0xf2efe8, roughness: .6 });
// Karte mit zwei verschiedenen Seiten (Bild oben, Rückseite unten) für Flüge, bei denen sie sich umdreht:
// die Deckflächen liegen in einer Gruppe, erst die untere, dann die obere – hier auf Material 2 und 0 aufgeteilt
export const card2Geo = (() => { const g = cardGeo.clone(), [lid, ...rest] = cardGeo.groups, h = lid.count / 2; g.clearGroups();
  g.addGroup(lid.start, h, 2); g.addGroup(lid.start + h, h, 0); rest.forEach(r => g.addGroup(r.start, r.count, r.materialIndex)); return g; })();
const cardMats = new Map();
function cardMat(map) {
  if (!cardMats.has(map)) cardMats.set(map, new THREE.MeshPhysicalMaterial({ map, alphaTest: .5, roughness: .55, metalness: 0, clearcoat: .2, clearcoatRoughness: .4, envMapIntensity: .35 }));
  return cardMats.get(map);
}
export function cardMesh(face) {
  const g = new THREE.Group(), m = new THREE.Mesh(cardGeo, [cardMat(face), edgeMat]);
  m.castShadow = m.receiveShadow = true; g.add(m);
  return g;
}

// Weiche Normalen für nicht indizierte Geometrie (ExtrudeGeometry): Ecken an gleicher Stelle teilen sich eine Normale,
// sonst wirken Rundungen gestuft (jede Fase hart schattiert)
function smoothNormals(geo) {
  const p = geo.attributes.position, acc = new Map(), key = i => (Math.round(p.getX(i) * 1e3) * 65536 + Math.round(p.getY(i) * 1e3)) * 65536 + Math.round(p.getZ(i) * 1e3);   // eine Zahl statt Text: vielfach schneller
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i + 2 < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    c.sub(b); a.sub(b); c.cross(a);                       // Flächennormale, nach Fläche gewichtet
    for (let k = 0; k < 3; k++) { const kk = key(i + k); const v = acc.get(kk); if (v) v.add(c); else acc.set(kk, c.clone()); }
  }
  const n = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const v = acc.get(key(i)).clone().normalize(); n[i * 3] = v.x; n[i * 3 + 1] = v.y; n[i * 3 + 2] = v.z; }
  geo.setAttribute("normal", new THREE.BufferAttribute(n, 3));
  return geo;
}
// Kissen: Kugel zu einem gewölbten Polster verformt (je Achse eigene „Eckigkeit“: klein = kastig, 1 = rund)
export function pillow(w, h, d, mat, ex = .3, ey = .3, ez = .75) {
  const g = new THREE.SphereGeometry(1, 48, 32), p = g.attributes.position, f = (v, k) => Math.sign(v) * Math.pow(Math.abs(v), k);
  for (let i = 0; i < p.count; i++) p.setXYZ(i, f(p.getX(i), ex) * w / 2, f(p.getY(i), ey) * h / 2, f(p.getZ(i), ez) * d / 2);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m;
}

// Kontaktschatten: weicher dunkler Fleck auf dem Boden unter Möbeln (statt teurer Umgebungsverdeckung)
let blobTex = null, edgeShadeTex = null;
export function contact(parent, x, y, z, w, d, op = .5) {
  if (!blobTex) {
    blobTex = new THREE.CanvasTexture(paint(128, 128, (g, s) => { const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      r.addColorStop(0, "rgba(0,0,0,1)"); r.addColorStop(.45, "rgba(0,0,0,.75)"); r.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = r; g.fillRect(0, 0, s, s); }));
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: blobTex, color: 0x000000, transparent: true, opacity: op, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.renderOrder = 1; parent.add(m); return m;
}
// senkrechter Verlauf (unten dunkel → oben klar) für Ecken zwischen Wand und Boden bzw. Abdunklung nach oben
export function shade(parent, w, h, op, flip) {
  if (!edgeShadeTex) edgeShadeTex = new THREE.CanvasTexture(paint(4, 128, (g, w2, h2) => { const l = g.createLinearGradient(0, h2, 0, 0); l.addColorStop(0, "rgba(0,0,0,1)"); l.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = l; g.fillRect(0, 0, w2, h2); }));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: edgeShadeTex, color: 0x000000, transparent: true, opacity: op, depthWrite: false }));
  if (flip) m.rotation.z = Math.PI; m.renderOrder = 1; parent.add(m); return m;
}

// Abgerundeter Quader (für Sessel, Kissen)
const boxGeo = new Map();                             // gleiche Maße → gleiche Form (allein 38 Wandpaneele): nur einmal rechnen
export function rbox(w, h, d, r, mat) {
  const k = `${w},${h},${d},${r}`; let geo = boxGeo.get(k); if (!geo) boxGeo.set(k, geo = rboxGeo(w, h, d, r));
  const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; return m;
}
function rboxGeo(w, h, d, r) {
  const s = new THREE.Shape(), x = -w / 2 + r, y = -h / 2 + r, iw = w - 2 * r, ih = h - 2 * r;
  s.moveTo(x, y - r); s.lineTo(x + iw, y - r); s.quadraticCurveTo(x + iw + r, y - r, x + iw + r, y); s.lineTo(x + iw + r, y + ih);
  s.quadraticCurveTo(x + iw + r, y + ih + r, x + iw, y + ih + r); s.lineTo(x, y + ih + r); s.quadraticCurveTo(x - r, y + ih + r, x - r, y + ih); s.lineTo(x - r, y); s.quadraticCurveTo(x - r, y - r, x, y - r);
  const geo = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.01, d - 2 * r), bevelEnabled: true, bevelSize: r, bevelThickness: r, bevelSegments: 4, curveSegments: 6 });
  geo.translate(0, 0, -(d - 2 * r) / 2); return smoothNormals(geo);
}

// Je Kulisse: Raumfarben (für die Spiegelungen), Sessel, Boden, Licht
const LOOK = {
  wiese: { wall: 0x9fd6ff, floor: 0x4f9e43, chair: 0xd9a441, rim: 0x7a4a26, sun: 0xfff1d6, hemi: [0xdff1ff, 0x5a7a40], fog: 0x6fae5a },
  arena: { wall: 0x2a2440, floor: 0x24202e, chair: 0xc8323a, rim: 0x16161c, sun: 0xeef4ff, hemi: [0xbcd2ff, 0x2a2238], fog: 0x1a1724 },
  stube: { wall: 0xd8c8ac, floor: 0x8a5a34, chair: 0x3b6b4f, rim: 0x5a3519, sun: 0xfff3e6, hemi: [0xf4f6ff, 0x5a4434], fog: 0x1c140f },
  nacht: { wall: 0x2a1c14, floor: 0x3a2a20, chair: 0x1f6f6a, rim: 0x4a2a16, sun: 0xffd9a0, hemi: [0xffe2b8, 0x2a1a10], fog: 0x1a120c },
};

// Spiegelungen: kleiner Ersatzraum mit hellen Lampenflächen als Umgebungskarte
export function makeEnv(renderer, L) {
  const es = new THREE.Scene();
  es.add(new THREE.Mesh(new THREE.BoxGeometry(30, 16, 30), new THREE.MeshBasicMaterial({ color: L.wall, side: THREE.BackSide })));
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshBasicMaterial({ color: L.floor })); fl.rotation.x = -Math.PI / 2; fl.position.y = -7.9; es.add(fl);
  const panel = (w, h, pos, rot, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffffff).multiplyScalar(k), side: THREE.DoubleSide })); m.position.copy(pos); m.rotation.set(...rot); es.add(m); };
  panel(10, 10, new THREE.Vector3(0, 7.9, 0), [Math.PI / 2, 0, 0], 3);
  panel(8, 5, new THREE.Vector3(0, 3, 14.9), [0, Math.PI, 0], 2);
  panel(6, 4, new THREE.Vector3(-14.9, 3, -3), [0, Math.PI / 2, 0], 1.5);
  const pm = new THREE.PMREMGenerator(renderer), env = pm.fromScene(es, 0.04).texture; pm.dispose(); return env;
}

// Spielmatte (Sammlung): runde Filzmatte unter Ablage und Stapel, mit Steppnaht
function playMat(canvas, mat) {
  const c = MAT_COLORS[mat]; if (!c) return canvas;
  const g = canvas.getContext("2d"), w = canvas.width, cx = w / 2, cy = (1 - (Math.abs(MID_Z) / R + 1) / 2) * w, r = w * .3;
  g.save(); g.beginPath(); g.arc(cx, cy, r, 0, 7); g.clip();
  const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r); gr.addColorStop(0, c[0]); gr.addColorStop(1, c[1]); g.fillStyle = gr; g.fillRect(cx - r, cy - r, 2 * r, 2 * r);
  g.lineWidth = 1; g.lineCap = "round";
  for (let k = 0; k < 5000; k++) { const a = rnd() * 7, d = Math.sqrt(rnd()) * r, x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d, b = rnd() * 7, l = 2 + rnd() * 3;
    g.strokeStyle = k % 2 ? "rgba(255,255,255,.08)" : "rgba(0,0,0,.12)"; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * l, y + Math.sin(b) * l); g.stroke(); }
  g.restore();
  g.strokeStyle = "rgba(0,0,0,.35)"; g.lineWidth = w * .006; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke();
  g.strokeStyle = "rgba(255,255,255,.45)"; g.lineWidth = w * .0025; g.setLineDash([w * .008, w * .006]); g.beginPath(); g.arc(cx, cy, r - w * .012, 0, 7); g.stroke(); g.setLineDash([]);
  return canvas;
}
// Zeichen in der Tischmitte (unter der Ablage): Kreislinien und die vier Kaskaden-Winkel, ganz dezent
function emblem(canvas, theme) {
  const g = canvas.getContext("2d"), w = canvas.width, cx = w / 2, cy = (1 - (Math.abs(MID_Z) / R + 1) / 2) * w;
  const ink = theme === "wiese" || theme === "stube" ? "rgba(70,35,10,.22)" : "rgba(255,255,255,.16)";
  // Einlege-Arbeit nahe der Kante: helles Band mit zwei feinen dunklen Linien (Holz) bzw. feine Goldlinie (Filz)
  const wood = theme === "wiese" || theme === "stube";
  if (wood) {
    g.strokeStyle = "rgba(255,228,180,.35)"; g.lineWidth = w * .012; g.beginPath(); g.arc(w / 2, w / 2, w * .465, 0, 7); g.stroke();
    g.strokeStyle = "rgba(60,25,6,.45)"; g.lineWidth = w * .0022; for (const rr of [.4585, .4715]) { g.beginPath(); g.arc(w / 2, w / 2, w * rr, 0, 7); g.stroke(); }
  } else if (theme === "nacht") { g.strokeStyle = "rgba(232,196,110,.5)"; g.lineWidth = w * .003; g.beginPath(); g.arc(w / 2, w / 2, w * .465, 0, 7); g.stroke(); }
  g.strokeStyle = ink; g.lineWidth = w * .006; g.beginPath(); g.arc(cx, cy, w * .2, 0, 7); g.stroke();
  g.lineWidth = w * .003; g.beginPath(); g.arc(cx, cy, w * .215, 0, 7); g.stroke();
  g.lineCap = "round"; g.lineJoin = "round"; g.lineWidth = w * .022;
  for (let i = 0; i < 4; i++) { const y = cy - w * .06 + i * w * .04; g.beginPath(); g.moveTo(cx - w * .055, y); g.lineTo(cx, y + w * .03); g.lineTo(cx + w * .055, y); g.stroke(); }
  return canvas;
}

// Clubsessel (eigenes Modell), Bezug und Füße je Kulisse
export function clubChair({ velvet, velvetDark, footMat }) {
  const c = new THREE.Group(), add = (m, x, y, z) => { m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; c.add(m); return m; };
  // Füße
  for (const [x, z] of [[-1.8, 1.4], [1.8, 1.4], [-1.8, -1.4], [1.8, -1.4]]) add(new THREE.Mesh(new THREE.CylinderGeometry(.13, .08, .4, 14), footMat), x, .2, z);
  // Sockel mit dunklem Keder oben
  add(rbox(4.5, 1.05, 3.7, .3, velvet), 0, .4 + .52, 0);
  const welt = add(rbox(4.56, .12, 3.76, .06, velvetDark), 0, 1.45, 0);
  // Sitzkissen (leicht nach vorn überstehend)
  add(pillow(2.95, .72, 3.0, velvet, .28, .8, .28), 0, 1.8, .45);
  // Rückenlehne: Bogen hinter dem Sitz, aus einem Ringsegment hochgezogen
  const r1 = 1.62, r2 = 2.08, A = 1.25, sh = new THREE.Shape();
  sh.absarc(0, 0, r2, Math.PI / 2 - A, Math.PI / 2 + A, false); sh.absarc(0, 0, r1, Math.PI / 2 + A, Math.PI / 2 - A, true);
  const bg = new THREE.ExtrudeGeometry(sh, { depth: 2.75, bevelEnabled: true, bevelSize: .14, bevelThickness: .14, bevelSegments: 4, curveSegments: 40 });
  bg.rotateX(-Math.PI / 2);
  // Lehne fällt nach vorn zu den Armlehnen hin ab (Höhe je Winkel), statt seitlich flach abgeschnitten zu enden
  const BH = 2.89, AH = 2.0, ease = x => x * x * (3 - 2 * x);
  const topAt = th => BH - (BH - AH) * ease(Math.min(1, Math.max(0, (Math.abs(th) - .4) / (A - .4))));
  const bp = bg.attributes.position;
  for (let i = 0; i < bp.count; i++) { const x = bp.getX(i), z = bp.getZ(i), y = bp.getY(i); bp.setY(i, Math.max(0, y) * topAt(Math.atan2(x, -z)) / BH + Math.min(0, y)); }
  smoothNormals(bg);
  const back = new THREE.Group(); back.position.set(0, 1.4, .25); back.rotation.x = -.06; c.add(back);
  const bm = new THREE.Mesh(bg, velvet); bm.castShadow = bm.receiveShadow = true; back.add(bm);
  // Wulst oben entlang der Lehnenkante bis auf die Armlehnen
  const rm = (r1 + r2) / 2, pts = [];
  for (let i = 0; i <= 24; i++) { const th = -A + i / 24 * 2 * A; pts.push(new THREE.Vector3(Math.sin(th) * rm, topAt(th) - .05, -Math.cos(th) * rm)); }
  const roll = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, .3, 14, false), velvet); roll.castShadow = true; back.add(roll);
  for (const e of [pts[0], pts[24]]) { const cap = new THREE.Mesh(new THREE.SphereGeometry(.3, 14, 10), velvet); cap.position.copy(e); back.add(cap); }
  // loses Rückenkissen, leicht nach hinten gelehnt
  const cush = pillow(2.9, 2.15, .85, velvet, .3, .3, .8); cush.position.set(0, 1.5, -(r1 - .14) + .45); cush.rotation.x = -.12; back.add(cush);
  // Rollarmlehnen: Wange + liegende Rolle, vorn mit Zierscheibe
  for (const sx of [-1, 1]) {
    add(rbox(.85, 1.5, 3.3, .3, velvet), sx * 1.85, 1.45 + .62, .1);
    const arm = add(new THREE.Mesh(new THREE.CylinderGeometry(.56, .56, 3.5, 28), velvet), sx * 1.95, 2.95, .2); arm.rotation.x = Math.PI / 2;
    const disc = add(new THREE.Mesh(new THREE.CylinderGeometry(.59, .59, .06, 28), velvetDark), sx * 1.95, 2.95, 1.96); disc.rotation.x = Math.PI / 2;
    add(new THREE.Mesh(new THREE.SphereGeometry(.07, 10, 8), footMat), sx * 1.95, 2.95, 2.0);
  }
  contact(c, 0, .1, -.1, 5.6, 5, .6);
  return c;
}

// ---------- Szene ----------
// Plätze der Mitspieler mit Winkel (0 = gegenüber, negativ = links, positiv = rechts)
export const SEAT_ANGLE = { top: 0, left: -60, right: 60, "top-left": -28, "top-right": 28 };
// Reihe je Platz etwas versetzt (seitlich nach vorn). Gegenüber steht der Fächer mittig hinter dem Spielerbild – wie gehaltene
// Karten; vorher stand er rechts daneben wie eine Wand (Nutzer: „gegenüber mit komischer Hand“)
// gegenüber: Fächer rechts neben dem Bild (das Bild liegt als HTML über der Szene und verdeckte Karten dahinter; links liegt der Ziehstapel)
const SEAT_SHIFT = { top: 1.7, left: -1.2, right: 1.2, "top-left": 0, "top-right": 0 };
export const FLOOR = -4.8;                               // Boden liegt eine Tischhöhe tiefer

// Szene zwischen zwei Partien aufheben statt wegwerfen: Neubau kostet Texturen, Geometrie und vor allem das Übersetzen
// aller Grafik-Programme (auf Handys Sekunden). Gleiches Thema, gleiche Matte, gleicher Kartenrücken → dieselbe Szene,
// nur die partiebezogenen Teile (Fächer, Sessel, Ablage, Fächer-Auslage) werden beim Parken geleert.
let parked = null, building = null, hurry = false, dropOther = null;
export const onDropOther = f => { dropOther = f; };                    // am Handy nur eine große Szene im Grafikspeicher: der Pokertisch meldet sich hier an
const sceneKey = opts => [opts.theme || "wiese", opts.mat || "none", BACK_KEY, JSON.stringify(opts.cam || {})].join("|");
export async function dropParked() { while (building) { hurry = true; try { await building; } catch { } } hurry = false; if (parked) { parked.S._destroy(); parked = null; } }
export async function createScene(host, opts = {}) {
  const key = sceneKey(opts);
  while (building) { hurry = true; try { await building; } catch { } }   // läuft gerade der Vorbau aus der Lobby: ohne Pausen fertig bauen, dann übernehmen
  hurry = false;
  if (parked) {
    const p = parked; parked = null;
    if (p.key === key && !p.S.renderer.getContext().isContextLost()) { p.S._revive(host, opts); return p.S; }
    p.S._destroy();
  }
  const S = await buildScene(host, opts); S._key = key; return S;
}
// In der Lobby (Leerlauf) den Tisch schon einmal bauen und parken: sonst hält die erste Partie nach dem Start
// der App beim Aufbau an (auf Handys Sekunden). Gleicher Schlüssel schon geparkt → nichts zu tun.
export async function prebuildScene(opts = {}) {
  const key = sceneKey(opts);
  if (building || parked?.key === key) return false;
  // zwischen den großen Schritten im Leerlauf weitermachen: Antippen in der Lobby bleibt flüssig
  const pause = () => hurry ? new Promise(r => setTimeout(r, 0)) : quiet(() => hurry);
  building = (async () => { const S = await buildScene(document.createElement("div"), { ...opts, pause }); S._key = key; S.dispose(); })();
  try { await building; return true; } finally { building = null; }
}
// Kartenbilder schon in der Lobby auf die Grafikkarte des geparkten Tischs laden (je Bild in einer Ruhepause).
// Vorher geschah das im Spiel, während du am Zug warst – genau dort ruckelte es (Nutzer: „wenn ich dran bin, laggt's“).
// Bricht ab, sobald ein Tisch aufgeht (busy) oder kein Tisch mehr geparkt ist; beim nächsten Mal geht es dort weiter.
export async function warmTextures(cards, busy = () => false) {
  const seen = new Set();
  for (const c of cards) {
    const key = `${c.k}:${c.c}:${c.v}:${c.c2 ?? ""}`; if (seen.has(key)) continue; seen.add(key);
    const r = parked?.S.renderer; if (!r || busy()) return false;
    const had = texCache.get(key), t0 = had && await had.catch(() => null);
    if (t0 && hasUpload(t0, r)) continue;
    await quiet(busy); const r2 = parked?.S.renderer; if (busy() || r2 !== r || r.getContext().isContextLost()) return false;
    try { upload(await cardTex(key, cardSvg(c), r), r); } catch { }
  }
  return true;
}
async function buildScene(host, { theme = "wiese", mat = "none", cam = {}, onSlow = null, onResize = null, onLost = null, pause = () => new Promise(r => setTimeout(r, 0)) } = {}) {
  const L = LOOK[theme] || LOOK.wiese;
  // Kantenglättung (MSAA, 4 Proben je Bildpunkt) kostet bei 2-facher Auflösung viel Speicher und Bandbreite in jedem Bild;
  // auf Handys mit sehr dichtem Bildschirm (über 2,2) wird das Bild ohnehin hochskaliert – dort bringt sie kaum etwas
  const DENSE = !!window.matchMedia?.("(pointer: coarse)").matches && (window.devicePixelRatio || 1) > 2.2;
  const renderer = new THREE.WebGLRenderer({ antialias: !DENSE, alpha: false });
  renderer.debug.checkShaderErrors = false;
  window.__fkInfo = renderer.info;                    // für Ruckel-Messungen (tools/lagtest.mjs): Zeichenaufrufe, Grafikprogramme
  const DEBUG = (() => { try { return !!localStorage.getItem("fk:gldebug"); } catch { return false; } })();           // Fehlerprüfung würde auf jedes Programm warten (Sekunden beim Start)
  // Höchstens 2-fache Auflösung (Handys haben oft 3×: kaum sichtbar schärfer, aber über doppelt so viele Bildpunkte).
  // Fest 1,5 am Handy machte die Karten in der Tischmitte sichtbar unscharf; zu langsame Geräte senken selbst ab (watch).
  const COARSE = !!window.matchMedia?.("(pointer: coarse)").matches; if (COARSE) dropOther?.();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.VSMShadowMap;
  // Handy/Tablet (Finger statt Maus): Schattenbilder halb so groß (¼ der Arbeit je Neuberechnung nach jeder gelandeten Karte –
  // auf Handy-Grafikchips waren das spürbare Hänger), Weichzeichnung im gleichen Verhältnis kleiner: sieht fast gleich aus
  const LOWSH = COARSE, SM = LOWSH ? 1024 : 2048, SR = LOWSH ? .5 : 1, SB = n => LOWSH ? Math.ceil(n / 2) : n;
  // Schatten kosten in jedem Bild zwei weitere Durchgänge über die ganze Szene: nur neu rechnen, wenn sich am Tisch etwas ändert
  renderer.shadowMap.autoUpdate = false;
  // Mehrere Änderungen kurz hintereinander (Austeilen: jeder Fächer wächst Karte für Karte) teilen sich eine Neuberechnung,
  // höchstens etwa zehnmal pro Sekunde – sonst kostet jede Karte ein langes Bild
  let shadowDue = false, shadowAt = 0;
  // Zeichen-Takt: in Bewegung jedes Bild, in Ruhe gar keins – er schläft (rest), bis ihn eine Änderung weckt (wake).
  // Vorher drehten sich Ring und Zeiger in Ruhe mit 12–20 Bildern/s weiter: das sparte Rechenzeit, sah aber wie Ruckeln aus,
  // am längsten während du überlegst (Nutzer: „es laggt, wenn ich am Zug bin“). Jede neue Bewegung muss wake() rufen.
  let loop = null, live = false, raf = 0, nap = 0, calm = 0;
  const frame = t => { raf = 0; loop(t); if (live && !nap && !raf) raf = requestAnimationFrame(frame); };
  const stopLoop = () => { live = false; cancelAnimationFrame(raf); clearTimeout(nap); raf = nap = 0; };
  // Das Handy kann den Grafikspeicher leeren (App gewechselt): dann gleich auf den flachen Tisch, statt schwarz stehen zu bleiben
  let dead = false; renderer.domElement.addEventListener("webglcontextlost", () => { if (dead || !live) return; stopLoop(); finishAll(); setTimeout(() => onLost?.(), 0); });
  const startLoop = () => { stopLoop(); live = true; raf = requestAnimationFrame(frame); };
  const wake = () => { calm = 0; if (nap) { clearTimeout(nap); nap = 0; if (live && !raf) raf = requestAnimationFrame(frame); } };
  // zwei Sicherheitsbilder, danach ganz schlafen (nap = -1), bis wake() kommt
  const rest = ms => { clearTimeout(nap); if (ms > 100 && ++calm > 2) { nap = -1; return; } nap = setTimeout(() => { nap = 0; if (live && !raf) raf = requestAnimationFrame(frame); }, ms); };
  const reshadow = () => { shadowDue = true; wake(); };
  // Lichter, die nur Unbewegliches beschatten (Fensterlicht der Stube: Sessel, Regal, Lampe): ihr Schattenbild wird nur neu
  // gerechnet, wenn sich daran etwas ändert (Sessel kommen/gehen) – nicht nach jeder Karte (halbiert die Schattenarbeit)
  const fixedShadows = [], refixShadows = () => { for (const l of fixedShadows) l.shadow.needsUpdate = true; reshadow(); };
  host.appendChild(renderer.domElement);
  renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";

  const scene = new THREE.Scene();
  await pause(); scene.environment = makeEnv(renderer, L); scene.environmentIntensity = .55; await pause();
  scene.fog = theme === "stube" ? new THREE.Fog(L.fog, 30, 70) : new THREE.Fog(L.fog, 22, 48);
  scene.background = new THREE.Color(L.fog);
  const camera = new THREE.PerspectiveCamera(cam.fov ?? 38, 1, 0.1, 100);
  const camPos = new THREE.Vector3(cam.x ?? 0, cam.y ?? 8.0, cam.z ?? 5.8), camAt = new THREE.Vector3(cam.ax ?? 0, cam.ay ?? 0, cam.at ?? -1.1);
  camera.position.copy(camPos); camera.lookAt(camAt);

  // Licht: Himmelslicht + Hauptlicht schräg von vorn oben mit weichen Schatten (+ Lampe bei Nacht, Spot in der Arena)
  scene.add(new THREE.HemisphereLight(L.hemi[0], L.hemi[1], theme === "nacht" ? .55 : theme === "stube" ? .2 : .85));
  const sun = new THREE.DirectionalLight(L.sun, theme === "nacht" ? 1.0 : 1.7);
  sun.position.set(2.5, 12, 5); sun.castShadow = true;
  sun.shadow.mapSize.set(SM, SM); Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.01; sun.shadow.radius = 7 * SR; sun.shadow.blurSamples = SB(16);
  scene.add(sun);
  if (theme === "nacht") { const lamp = new THREE.PointLight(0xffc27a, 60, 18, 1.6); lamp.position.set(0, 7, -1.5); scene.add(lamp); }
  if (theme === "arena") { const sp = new THREE.SpotLight(0xbfd8ff, 120, 30, .55, .6, 1.4); sp.position.set(0, 14, 2); sp.target.position.set(0, 0, -1.3); scene.add(sp, sp.target); }
  if (theme === "stube") {
    scene.environmentIntensity = .25;
    // Deckenlampe: warmer Lichtkegel auf den Tisch, zum Raum hin fällt das Licht ab
    // Sie ist hier das Hauptlicht mit Schatten (leicht von vorn rechts, damit Karten einen sichtbaren Schatten werfen);
    // die gerichtete „Sonne“ würde den ganzen Raum gleich hell machen und bleibt nur als Hauch.
    sun.intensity = .12; sun.castShadow = false;
    const ceil = new THREE.SpotLight(0xffe2bc, 820, 50, .5, .85, 2); ceil.position.set(2, 15, 3.5); ceil.target.position.set(0, 0, -1.6); scene.add(ceil, ceil.target);
    ceil.castShadow = true; ceil.shadow.mapSize.set(SM, SM); ceil.shadow.bias = -.0006; ceil.shadow.normalBias = .01; ceil.shadow.radius = 6 * SR; ceil.shadow.blurSamples = SB(16);
    ceil.shadow.camera.near = 6; ceil.shadow.camera.far = 30;
    // Fensterlicht von links: kühl, schwach, wirft Schatten im ganzen Raum (Sessel, Regal, Lampe)
    const win = new THREE.DirectionalLight(0xd2e2ff, .35); win.position.set(-18, 13, 4); win.target.position.set(2, FLOOR, -7);
    win.castShadow = true; win.shadow.mapSize.set(SM, SM); Object.assign(win.shadow.camera, { left: -26, right: 26, top: 22, bottom: -22, near: 1, far: 70 });
    win.shadow.bias = -.0008; win.shadow.normalBias = .02; win.shadow.radius = 6 * SR; win.shadow.blurSamples = SB(12); scene.add(win, win.target);
    win.shadow.autoUpdate = false; win.shadow.needsUpdate = true; fixedShadows.push(win);
  }

  // Boden mit Teppich bzw. Rasen
  const gt = canvasTex(GROUND[theme](), renderer); gt.wrapS = gt.wrapT = THREE.RepeatWrapping; gt.repeat.setScalar(theme === "stube" ? 18 : 12);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ map: gt, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = FLOOR; ground.receiveShadow = true; scene.add(ground);
  await pause();
  if (theme === "stube") {
    // Wohnzimmer: gemusterter Teppich mit Fransen, Wände mit Vertäfelung und Tapete, Bücherregal, Sideboard, Stehlampe
    const rugTex = canvasTex(paint(1024, 1024, (g, w, h) => {
      g.fillStyle = "#7c3326"; g.fillRect(0, 0, w, h);
      const band = (m, wd, col) => { g.strokeStyle = col; g.lineWidth = wd; g.strokeRect(m, m, w - 2 * m, h - 2 * m); };
      band(30, 44, "#e6d6b4"); band(74, 30, "#263552"); band(96, 6, "#e6d6b4"); band(120, 16, "#a3523a");
      const dia = (x, y, s, fill, stroke) => { g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s, y); g.lineTo(x, y + s); g.lineTo(x - s, y); g.closePath(); g.fillStyle = fill; g.fill(); if (stroke) { g.strokeStyle = stroke; g.lineWidth = 3; g.stroke(); } };
      for (let s = 80; s < w - 80; s += 28) { dia(s, 74, 7, "#e6d6b4"); dia(s, h - 74, 7, "#e6d6b4"); dia(74, s, 7, "#e6d6b4"); dia(w - 74, s, 7, "#e6d6b4"); }
      g.save(); g.beginPath(); g.rect(132, 132, w - 264, h - 264); g.clip();
      for (let j = 0; j < 14; j++) for (let i = 0; i < 14; i++) { const x = 132 + 32 + i * 64, y = 132 + 32 + j * 64; dia(x, y, 24, "#5e2219", "#c98a5a"); dia(x, y, 6, "#e6d6b4"); }
      g.restore();
      noise(g, w, h, 70000, .14, v => v > .5 ? "#fff" : "#000");
    }), renderer);
    const RW = 28, RD = 23, RZ = -2.5;
    const rug = new THREE.Mesh(new THREE.BoxGeometry(RW, .08, RD), new THREE.MeshStandardMaterial({ map: rugTex, bumpMap: rugTex, bumpScale: 1.5, roughness: 1 }));
    rug.position.set(0, FLOOR + .04, RZ); rug.receiveShadow = true; scene.add(rug);
    const fr = canvasTex(paint(512, 32, (g, w, h) => { for (let x = 0; x < w; x += 4) { g.fillStyle = rnd() > .5 ? "#efe3c6" : "#d9c9a6"; g.fillRect(x, 0, 2, h * (.75 + rnd() * .25)); } }), renderer);
    for (const sx of [-1, 1]) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(RD, .7), new THREE.MeshStandardMaterial({ map: fr, alphaTest: .4, roughness: 1, side: THREE.DoubleSide }));
      f.rotation.set(-Math.PI / 2, 0, sx * Math.PI / 2); f.position.set(sx * (RW / 2 + .34), FLOOR + .03, RZ); scene.add(f);
    }
    // Wände
    const wallTex = canvasTex(paint(512, 512, (g, w, h) => {
      g.fillStyle = "#6f8496"; g.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 64) { g.fillStyle = "rgba(255,255,255,.06)"; g.fillRect(x, 0, 30, h); }
      for (let y = 0; y < h; y += 64) for (let x = 0; x < w; x += 64) {
        const ox = x + 47 + ((y / 64) % 2 ? 0 : 0), oy = y + 32 + ((x / 64) % 2 ? 32 : 0);
        g.fillStyle = "rgba(240,230,200,.16)"; g.beginPath(); g.ellipse(ox, oy, 6, 11, .5, 0, 7); g.fill(); g.beginPath(); g.ellipse(ox - 9, oy + 6, 4, 8, -.6, 0, 7); g.fill();
      }
      noise(g, w, h, 15000, .06, v => v > .5 ? "#fff" : "#000");
    }), renderer);
    wallTex.wrapS = wallTex.wrapT = THREE.RepeatWrapping;
    const cream = new THREE.MeshStandardMaterial({ color: 0xefe6d2, roughness: .7 }), creamDark = new THREE.MeshStandardMaterial({ color: 0xe2d6bd, roughness: .7 });
    const darkWood = new THREE.MeshPhysicalMaterial({ color: 0x4a2e1c, roughness: .5, clearcoat: .3 });
    function wall(len, x, z, ry) {
      const wg = new THREE.Group(); wg.position.set(x, FLOOR, z); wg.rotation.y = ry; scene.add(wg);
      const wt = wallTex.clone(); wt.repeat.set(len / 6, 16 / 6); wt.needsUpdate = true;
      const paper = new THREE.Mesh(new THREE.PlaneGeometry(len, 16), new THREE.MeshStandardMaterial({ map: wt, roughness: .9 })); paper.position.y = 4 + 8; wg.add(paper);
      const wains = new THREE.Mesh(new THREE.BoxGeometry(len, 4, .3), cream); wains.position.set(0, 2, .15); wains.receiveShadow = true; wg.add(wains);
      for (let px = -len / 2 + 1.8; px < len / 2 - 1.2; px += 3.2) { const pnl = rbox(2.6, 2.3, .14, .05, creamDark); pnl.position.set(px + 1.3, 2.1, .32); wg.add(pnl); }
      const railM = new THREE.Mesh(new THREE.BoxGeometry(len, .25, .5), cream); railM.position.set(0, 4.05, .25); wg.add(railM);
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(len, .6, .45), darkWood); skirt.position.set(0, .3, .22); wg.add(skirt);
      // Ecke Wand/Boden dunkler, Wand nach oben hin dunkler (Licht kommt von unten aus dem Raum)
      const fs = shade(wg, len, 2.2, .35); fs.rotation.x = -Math.PI / 2; fs.rotation.z = Math.PI; fs.position.set(0, .03, 1.5);
      const up = shade(wg, len, 12, .55, true); up.position.set(0, 4.3 + 6, .03);
    }
    await pause(); wall(50, 0, -17, 0); wall(44, -22, 5, Math.PI / 2); wall(44, 22, 5, -Math.PI / 2); await pause();
    // Bücherregal (rechts hinten)
    const shelf = new THREE.Group(); shelf.position.set(9.5, FLOOR, -16.1); scene.add(shelf); contact(shelf, 0, .06, .3, 8.4, 3, .55);
    const SW = 7, SH = 10, SD = 1.4;
    for (const [w, h, d, x, y, z] of [[.25, SH, SD, -SW / 2, SH / 2, 0], [.25, SH, SD, SW / 2, SH / 2, 0], [SW + .25, .3, SD + .1, 0, SH, 0], [SW, SH, .1, 0, SH / 2, -SD / 2 + .05]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), darkWood); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; shelf.add(b);
    }
    const bookCols = [0x8c2f2a, 0x2f4f6f, 0xc9a24a, 0x3f6b45, 0x6a3d6e, 0xd8cfb8, 0xb86a35, 0x24303f].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: .7 }));
    for (let s = 0; s < 5; s++) {
      const y = .3 + s * 2; const b = new THREE.Mesh(new THREE.BoxGeometry(SW, .14, SD), darkWood); b.position.set(0, y, 0); b.receiveShadow = true; shelf.add(b);
      let x = -SW / 2 + .2;
      while (x < SW / 2 - .5) {
        if (rnd() < .08) { x += .5 + rnd() * .6; continue; }
        const bw = .2 + rnd() * .22, bh = 1.15 + rnd() * .55, bd = .9 + rnd() * .3;
        const bk = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), bookCols[Math.floor(rnd() * bookCols.length)]);
        bk.position.set(x + bw / 2, y + .07 + bh / 2, .05); if (rnd() < .1) { bk.rotation.z = -.25; bk.position.x += .2; x += .25; }
        bk.castShadow = true; shelf.add(bk); x += bw + .02;
      }
    }
    // Sideboard (links hinten) mit Tischlampe und Vase
    await pause(); const sb = new THREE.Group(); sb.position.set(-9.5, FLOOR, -16); scene.add(sb);
    const body = rbox(7, 3, 1.6, .08, darkWood); body.position.y = .5 + 1.5; sb.add(body); contact(sb, 0, .06, .2, 8.4, 3, .55);
    for (const x of [-3.2, 3.2]) for (const z of [-.6, .6]) { const lg = new THREE.Mesh(new THREE.CylinderGeometry(.1, .06, .5, 10), darkWood); lg.position.set(x, .25, z); sb.add(lg); }
    const brass = new THREE.MeshStandardMaterial({ color: 0xc8a04a, metalness: .8, roughness: .3 });
    const doorM = new THREE.MeshPhysicalMaterial({ color: 0x6a4228, roughness: .45, clearcoat: .3 });
    for (const x of [-2.25, 0, 2.25]) { const d = rbox(2.1, 2.6, .08, .03, doorM); d.position.set(x, 2, .82); sb.add(d); const kn = new THREE.Mesh(new THREE.SphereGeometry(.08, 10, 8), brass); kn.position.set(x + .8, 2.1, .9); sb.add(kn); }
    const lampBase = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [.5, 0], [.55, .1], [.6, .6], [.35, 1.3], [.12, 1.5], [.08, 2.2], [0, 2.2]].map(([x, y]) => new THREE.Vector2(x, y)), 24), new THREE.MeshStandardMaterial({ color: 0x2f5d6e, roughness: .3 }));
    lampBase.position.set(-2, 3.5, 0); lampBase.castShadow = true; sb.add(lampBase);
    const shadeMat = new THREE.MeshStandardMaterial({ color: 0xf3e4c4, emissive: 0xffc98a, emissiveIntensity: .95, roughness: .9, side: THREE.DoubleSide });
    const sh1 = new THREE.Mesh(new THREE.CylinderGeometry(.6, .95, .9, 28, 1, true), shadeMat); sh1.position.set(-2, 3.5 + 2.4, 0); sb.add(sh1);
    const vase = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [.3, 0], [.45, .5], [.3, 1.1], [.18, 1.4], [.22, 1.5], [0, 1.5]].map(([x, y]) => new THREE.Vector2(x, y)), 24), new THREE.MeshStandardMaterial({ color: 0xe9e2d4, roughness: .35 }));
    vase.position.set(1.8, 3.5, 0); vase.castShadow = true; sb.add(vase);
    const tl1 = new THREE.PointLight(0xffc98a, 30, 14, 2); tl1.position.set(-2, 3.5 + 2.2, .6); sb.add(tl1);
    // Stehlampe (links) mit warmem Licht
    await pause(); const fl = new THREE.Group(); fl.position.set(-14.5, FLOOR, -9); scene.add(fl);
    const fb = new THREE.Mesh(new THREE.CylinderGeometry(.9, 1, .2, 32), brass); fb.position.y = .1; fl.add(fb); contact(fl, 0, .06, 0, 2.8, 2.8, .45);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.08, .08, 9.4, 12), brass); pole.position.y = 4.8; fl.add(pole);
    const sh2 = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.55, 1.6, 32, 1, true), shadeMat); sh2.position.y = 9.6; fl.add(sh2);
    const fll = new THREE.PointLight(0xffc98a, 150, 30, 2); fll.position.y = 9.2; fl.add(fll);
  } else if (theme !== "wiese") {
    const rug = new THREE.Mesh(new THREE.CircleGeometry(R + 5, 96), new THREE.MeshStandardMaterial({ color: theme === "arena" ? 0x3b2f5c : 0x7a2f22, roughness: 1 }));
    rug.rotation.x = -Math.PI / 2; rug.position.y = FLOOR + 0.02; rug.receiveShadow = true; scene.add(rug);
    const band = new THREE.Mesh(new THREE.RingGeometry(R + 4.2, R + 4.6, 96), new THREE.MeshStandardMaterial({ color: theme === "arena" ? 0xd4af37 : 0xe0b060, roughness: .9 }));
    band.rotation.x = -Math.PI / 2; band.position.y = FLOOR + 0.03; scene.add(band);
  } else {
    // Hecke rund um den Garten: abgerundete Blöcke mit Blatt-Textur und kleinen Blüten
    const lt = canvasTex(paint(256, 256, (g, w, h) => {
      g.fillStyle = "#2f6a2a"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 1400; i++) {
        const v = rnd(); g.fillStyle = v > .66 ? "#5fa548" : v > .33 ? "#3f8636" : "#285d24";
        g.save(); g.translate(rnd() * w, rnd() * h); g.rotate(rnd() * Math.PI); g.beginPath(); g.ellipse(0, 0, 3 + rnd() * 3, 1.6 + rnd() * 1.4, 0, 0, Math.PI * 2); g.fill(); g.restore();
      }
    }), renderer);
    lt.wrapS = lt.wrapT = THREE.RepeatWrapping; lt.repeat.set(2, 1);
    const hedgeMat = new THREE.MeshStandardMaterial({ map: lt, bumpMap: lt, bumpScale: 2, roughness: .95 });
    const flowerCols = [0xffffff, 0xffd84a, 0xff8fb8, 0xf2f2ff].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: .6 }));
    const flowerGeo = new THREE.IcosahedronGeometry(.11, 1);
    const HR = R + 8.5, segs = 26;
    for (let i = 0; i < segs; i++) {
      const a = -Math.PI * .92 + i / (segs - 1) * Math.PI * 1.84, h = 2.6 + (i % 3) * .25;
      const seg = new THREE.Group();
      const b = rbox(2.4, h, 1.7, .6, hedgeMat); b.position.y = FLOOR + h / 2; seg.add(b);
      for (let k = 0; k < 7; k++) {
        const f = new THREE.Mesh(flowerGeo, flowerCols[(i + k) % 4]);
        f.position.set((rnd() - .5) * 2, FLOOR + h * (.35 + rnd() * .6), .86); seg.add(f);
      }
      seg.position.set(Math.sin(a) * HR, 0, -Math.cos(a) * HR); seg.rotation.y = -a; scene.add(seg);
    }
  }

  // Tisch: Platte (mit Zeichen), gedrechselter Rand, Säule
  await pause();
  const surf = canvasTex(emblem(playMat(SURF[theme](), mat), theme), renderer);
  const top = new THREE.Mesh(new THREE.CircleGeometry(R, 160), new THREE.MeshStandardMaterial({ map: surf, roughness: theme === "wiese" || theme === "stube" ? .55 : .95, envMapIntensity: theme === "wiese" || theme === "stube" ? 1 : .3 }));
  top.rotation.x = -Math.PI / 2; top.receiveShadow = true; scene.add(top);
  // breiter, gepolsterter Rand: innen eine kleine Kante, dann ein runder Wulst, außen die Zarge
  const prof = [[R - .02, -.02], [R + .03, .06], [R + .1, .1], [R + .18, .22], [R + .32, .33], [R + .5, .38], [R + .68, .35], [R + .82, .26], [R + .9, .1], [R + .91, -.08], [R + .86, -.22], [R + .74, -.3], [R + .72, -.9], [R + .6, -1.0]].map(([x, y]) => new THREE.Vector2(x, y));
  const rimMat = new THREE.MeshPhysicalMaterial({ color: L.rim, roughness: theme === "arena" ? .5 : .32, clearcoat: theme === "arena" ? .2 : .7, clearcoatRoughness: .25 });
  const rim = new THREE.Mesh(new THREE.LatheGeometry(prof, 200), rimMat); rim.castShadow = true; rim.receiveShadow = true; scene.add(rim);
  const col = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.6, -FLOOR - 1.2, 48, 1, true), rimMat); col.position.y = (FLOOR - 1.2) / 2; scene.add(col);
  contact(scene, 0, FLOOR + .1, -.2, 2 * R + 5, 2 * R + 4, .55);   // Tisch verschattet den Boden darunter
  // Licht und Schatten auf der Platte: Lichtkegel der Lampe (Mitte hell, zum Rand weich dunkler) und ein schmaler
  // Schattensaum direkt am gepolsterten Rand (die Wulst nimmt dort Licht weg). Ein Bild, flach über der Platte.
  {
    const pool = { wiese: .16, stube: .34, nacht: .5, arena: .38 }[theme] ?? .25;
    const cz = .5 - MID_Z / (2 * R);                                   // Lichtmitte über der Ablage (Bildkoordinate)
    const tex = canvasTex(paint(512, 512, (g, w) => {
      const r = g.createRadialGradient(w / 2, w * cz, w * .1, w / 2, w * cz, w * .62);
      r.addColorStop(0, "rgba(0,0,0,0)"); r.addColorStop(.45, `rgba(0,0,0,${pool * .25})`); r.addColorStop(1, `rgba(0,0,0,${pool})`);
      g.fillStyle = r; g.fillRect(0, 0, w, w);
      const e = g.createRadialGradient(w / 2, w / 2, w * .44, w / 2, w / 2, w * .5);
      e.addColorStop(0, "rgba(0,0,0,0)"); e.addColorStop(.75, "rgba(0,0,0,.16)"); e.addColorStop(1, "rgba(0,0,0,.42)");
      g.fillStyle = e; g.fillRect(0, 0, w, w);
    }), renderer);
    const shadeTop = new THREE.Mesh(new THREE.CircleGeometry(R, 96), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
    shadeTop.rotation.x = -Math.PI / 2; shadeTop.position.y = .002; shadeTop.renderOrder = -1; scene.add(shadeTop);
  }
  // Ziernieten auf dem Wulst des Rands (Messing; in der Arena kleine leuchtende Punkte) – eine vervielfältigte Form
  {
    const n = 150, stud = new THREE.InstancedMesh(new THREE.SphereGeometry(.05, 10, 6), theme === "arena"
      ? new THREE.MeshStandardMaterial({ color: 0x9ad8ff, emissive: 0x5ab8ff, emissiveIntensity: 1.2, roughness: .4 })
      : new THREE.MeshStandardMaterial({ color: 0xd6ad55, metalness: .85, roughness: .28 }), n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, .55, 1);
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; m.compose(new THREE.Vector3(Math.sin(a) * (R + .5), .385, Math.cos(a) * (R + .5)), q, sc); stud.setMatrixAt(i, m); }
    stud.computeBoundingSphere(); scene.add(stud);
  }

  // Richtungsring wie am flachen Tisch: ein einziges Bild flach auf der Platte – zwei dünne Bögen mit Pfeilspitzen
  // (gleiche Form wie das SVG im HTML-Tisch), leichter Schein und dunkle Kante im selben Bild, Farbe über das Material.
  // Darunter ein weicher Farbschein (dreht sich nicht).
  await pause();
  const RR = 1.75, RP = RR * 116 / 44;                          // Bogenradius 44 von 116 Bildeinheiten
  const ringTex = canvasTex(paint(1024, 1024, (g, w) => {
    const s = w / 116, arcs = new Path2D("M58 6.6A44 44 0 0 1 92 38M42 93.4A44 44 0 0 1 8 62"), heads = new Path2D("M83 38h19L94 54zM-2 62h19L6 46z");
    g.setTransform(s, 0, 0, s, 8 * s, 8 * s);
    const draw = () => { g.strokeStyle = g.fillStyle = "#fff"; g.lineWidth = 6; g.lineCap = "round"; g.stroke(arcs); g.fill(heads); };
    g.shadowColor = "#fff"; g.shadowBlur = 36; g.globalAlpha = .6; draw();
    g.globalAlpha = 1; g.shadowColor = "rgba(0,0,0,.35)"; g.shadowBlur = 0; g.shadowOffsetY = 8; draw();
  }), renderer);
  const ringMat = new THREE.MeshBasicMaterial({ map: ringTex, color: 0xffffff, transparent: true, opacity: .95, depthWrite: false, toneMapped: false });
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(RP, RP), ringMat);
  const tintMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .35, depthWrite: false, toneMapped: false,
    map: canvasTex(paint(256, 256, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, "#fff"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, w, w); }), renderer) });
  const tint = new THREE.Mesh(new THREE.PlaneGeometry(RP * .62, RP * .62), tintMat); tint.rotation.x = -Math.PI / 2; tint.position.set(0, .006, MID_Z); scene.add(tint);
  const ringHolder = new THREE.Group(); ringHolder.add(ring); ringHolder.rotation.x = -Math.PI / 2; ringHolder.position.set(0, .012, MID_Z); scene.add(ringHolder);

  const groups = { discard: new THREE.Group(), draw: new THREE.Group(), seats: new Map(), chairs: new Map() };
  scene.add(groups.discard, groups.draw);
  groups.discard.position.set(0, 0, MID_Z); groups.discard.scale.setScalar(2.4);

  await pause(); const backTex = await cardTex("back:" + BACK_KEY, BACK_SVG, renderer);
  const faceTex = c => cardTex(`${c.k}:${c.c}:${c.v}:${c.c2 ?? ""}`, cardSvg(c), renderer);
  const edge = edgeTex(renderer); edge.wrapS = edge.wrapT = THREE.RepeatWrapping;

  // Ziehstapel: Block mit Papierkanten, oben die Rückseite, einzelne Karten leicht verschoben
  const drawTopMat = cardMat(backTex).clone(); drawTopMat.emissive = new THREE.Color(0xffd84a); drawTopMat.emissiveIntensity = 0;
  let drawGlow = false, drawTh = .1;

  // Kleine Zeitsteuerung für Bewegungen in der Szene (läuft im Zeichen-Takt, Versprechen endet am Ziel)
  // Szenenuhr: läuft mit dem Bildtakt, ein hängendes Bild (Grafik wird übersetzt, Seite baut um) zählt höchstens 50 ms –
  // so springt eine Karte nach einem Hänger nicht ein Stück weiter, sondern fliegt ruhig weiter. Start erst mit dem ersten Bild.
  const tweens = new Set(); let clock = 0, clockAt = performance.now();
  let halted = false, gen = 0;       // gen: zählt beim Parken hoch – laufende Flüge der alten Partie brechen ab
  const tween = (ms, step) => new Promise(res => { if (ms <= 1 || halted) { try { step(1); } catch { } res(); return; } tweens.add({ t0: null, ms, step, res }); wake(); });
  // Szene wird abgeschaltet (zu langsam / Tisch zu): alle Flüge sofort ans Ziel, damit niemand auf sie wartet
  const finishAll = () => { halted = true; for (const tw of [...tweens]) { tweens.delete(tw); try { tw.step(1); } catch { } tw.res(); } };
  const easeIO = k => k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
  const flyCard = () => { const c = cardMesh(backTex); c.children[0].castShadow = c.children[0].receiveShadow = false; return c; };

  // Mischen am Stapel: er teilt sich in zwei Hälften, die sich zur Mitte hin aufwölben,
  // dann fallen die Karten abwechselnd von links und rechts zurück (Riffle)
  // onSplit: Stapel teilt sich; onTick(i): Karte i fällt beim Einrascheln auf die andere Hälfte (Ton Karte für Karte im Takt)
  function shuffle(ms = 700, { onSplit, onTick } = {}) {
    const pile = groups.draw, old = [...pile.children]; if (!pb?.g.visible) return Promise.resolve();
    old.forEach(o => o.visible = false);
    const N = 14, th = drawTh, cards = [];
    for (let i = 0; i < N; i++) { const w = new THREE.Group(), c = flyCard(); c.rotation.x = -Math.PI / 2; w.add(c); pile.add(w); cards.push(w); }
    const place = k => cards.forEach((w, i) => {
      const side = i % 2 ? 1 : -1, y0 = CT / 2 + i / N * th, yS = CT / 2 + Math.floor(i / 2) / (N / 2) * th + .04;
      const a = easeIO(Math.min(1, k / .32)), t0 = .36 + i / N * .44, b = easeIO(Math.max(0, Math.min(1, (k - t0) / .16))), m = a * (1 - b);
      w.position.set(side * CW * .62 * m, y0 + (yS - y0) * m + Math.sin(Math.PI * b) * .03, 0);
      w.rotation.z = -side * .2 * m;                                  // innere Kanten oben: die Hälften wölben sich
    });
    place(0); onSplit?.();
    const fell = new Set();
    return tween(ms, k => { place(k); if (onTick) for (let i = 0; i < N; i++) if (!fell.has(i) && k >= .36 + i / N * .44 + .08) { fell.add(i); onTick(i); } }).then(() => { cards.forEach(w => pile.remove(w)); old.forEach(o => o.visible = true); });
  }

  // Austeilen: eine Karte fliegt im Bogen vom Stapel in den Fächer eines Mitspielers und richtet sich dabei auf
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
  // Ziel ist der Platz, den die Karte nach dem Landen im Fächer hat (rechts außen) – nicht die Fächermitte: sonst stapeln
  // sich die Karten dort und springen erst beim Neuauslegen auseinander. Mehrere Karten gleichzeitig unterwegs: je ein Platz weiter.
  function dealTo(id, ms = 420) {
    const hand = groups.seats.get(id)?.children[0]; if (!hand) return Promise.resolve();
    groups.draw.updateMatrixWorld(); hand.updateMatrixWorld();
    const c = flyCard(); scene.add(c);
    const fl = fans.get(id) || { n: 0, angle: 0, pend: 0 }; fl.pend = (fl.pend || 0) + 1; fans.set(id, fl);
    const nNew = Math.min(fl.n + fl.pend, 12), slot = fanLocal(id, fl.angle, nNew).mats[nNew - 1];
    const p0 = groups.draw.localToWorld(new THREE.Vector3(0, drawTh + CT, 0)), q0 = groups.draw.getWorldQuaternion(Q()).multiply(Q().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)));
    const p1 = V(), q1 = Q(), sv = V(); new THREE.Matrix4().multiplyMatrices(hand.matrixWorld, slot).decompose(p1, q1, sv);
    const s0 = groups.draw.scale.x, s1 = sv.x;
    const lift = .45 + p0.distanceTo(p1) * .05;               // flacher Bogen, bleibt unter den Profilbildern
    const step = k => { const e = 1 - Math.pow(1 - k, 3);
      c.position.lerpVectors(p0, p1, e); c.position.y += Math.sin(Math.PI * e) * lift;
      c.quaternion.slerpQuaternions(q0, q1, Math.min(1, e * 1.15)); c.scale.setScalar(s0 + (s1 - s0) * e); };
    step(0);
    return tween(ms, step).then(() => { scene.remove(c); fl.pend = Math.max(0, fl.pend - 1); });
  }
  // Lagen, zwischen denen Karten fliegen: Ziehstapel (Rückseite oben), Fächer eines Mitspielers (Rückseite zu uns),
  // Platz auf der Ablage (Bild oben) und ein Bildschirm-Rechteck der eigenen Hand (Karte steht zur Kamera, gleich groß wie dort)
  const FLIP = Q().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI), LAY = Q().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  // Höhe einer Karte im Haufen: eine Stufe über der höchsten Karte, die sie wirklich überdeckt – sonst flach auf dem Tisch.
  // (Früher stieg die Höhe mit jeder Karte: weit gerutschte Karten schwebten dann über dem Tisch.) Überdeckung grob als
  // Rechteck ohne Drehung; eine Stufe = gut halbe Kartendicke (obere liegt sichtbar über der unteren, die Kante steckt ein Stück darin).
  const heapY = (x, z, placed) => { let y = CT / 2 + .001;
    for (const q of placed) if (Math.abs(q.x - x) < CW * .9 && Math.abs(q.z - z) < CH * .9 && (Math.abs(q.x - x) > 1e-6 || Math.abs(q.z - z) > 1e-6)) y = Math.max(y, q.y + CT * .55);
    return y; };
  // Lage der Zeichenfläche im Fenster: einmal je Größenänderung messen statt bei jedem Umrechnen (Messen nach DOM-Änderungen
  // erzwingt sonst eine komplette Layout-Berechnung – mehrmals je Zug)
  let canvasRect = null; const cRect = () => canvasRect ??= renderer.domElement.getBoundingClientRect();
  function poseOf(o) {
    if (o.pose) return o.pose;
    if (o.pile) { groups.draw.updateMatrixWorld(); return { p: groups.draw.localToWorld(V().set(0, drawTh + CT, 0)), q: groups.draw.getWorldQuaternion(Q()).multiply(LAY).multiply(FLIP), s: groups.draw.scale.x }; }
    const hand = o.seat && groups.seats.get(o.seat)?.children[0];
    if (hand) { hand.updateMatrixWorld(true); return { p: hand.localToWorld(V().set(0, CH / 2, 0)), q: hand.getWorldQuaternion(Q()).multiply(FLIP), s: hand.getWorldScale(V()).x }; }
    if (o.disc) { const d = groups.discard, { ox, oy, rot, i } = o.disc; d.updateMatrixWorld();
      return { p: d.localToWorld(V().set(ox * CW, heapY(ox * CW, oy * CH, d.children.map(w => w.position)), oy * CH)), q: d.getWorldQuaternion(Q()).multiply(Q().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -rot * Math.PI / 180)).multiply(LAY), s: d.scale.x }; }
    // Punkt auf dem Sehstrahl knapp eine Handbreit über der Tischplatte, Größe so, dass die Karte dort so groß wie das Rechteck erscheint.
    // Nicht höher: näher an der Lampe würde sie überstrahlt (blass, wie durchsichtig) und müsste im Flug stark schrumpfen.
    const r = o.rect, el = cRect();
    const dir = V().set((r.left + r.width / 2 - el.left) / el.width * 2 - 1, 1 - (r.top + r.height / 2 - el.top) / el.height * 2, .5).unproject(camera).sub(camera.position).normalize();
    const dist = Math.max(1.2, dir.y < -.01 ? (camera.position.y - .9) / -dir.y : 12);
    const fwd = camera.getWorldDirection(V()), s = Math.max(8, r.height) * 2 * dist * dir.dot(fwd) * Math.tan(camera.fov * Math.PI / 360) / (CH * el.height);
    const q = camera.quaternion.clone(); if (o.rot) q.multiply(Q().setFromAxisAngle(V().set(0, 0, 1), -o.rot * Math.PI / 180)); if (o.back) q.multiply(FLIP);
    return { p: camera.position.clone().addScaledVector(dir, dist), q, s };
  }
  // Flug einer Karte von Lage zu Lage im flachen Bogen; sie dreht sich dabei auf kürzestem Weg um (z. B. verdeckt → offen).
  // keep: bleibt am Ziel auf der Ablage liegen, bis die Ablage neu gelegt wird – genau dort, wo sie danach auch liegt
  // onStart: die Karte ist ab dem nächsten Bild in der Szene (dann erst die Karte im Bildschirm ausblenden, sonst blitzt eine Lücke);
  // onLand: am Ziel; hold: bleibt danach noch so lange liegen (die Karte in der Hand blendet darüber ein)
  // Bewegung: bremst ab, ist beim Aufsetzen aber noch in Fahrt (setzt sichtbar auf, statt lange auszugleiten und zu schweben).
  // onHit: im Moment des Aufsetzens (Ton und Aufprall); lift: Bogenhöhe als Vielfaches (letzte Karte: hoch ausholen)
  // heavy (0…1): demonstrativ schwere Karte (letzte, +4 …): holt hoch aus, verharrt kurz über dem Stapel, fällt dann mit
  // Schwerkraft (immer schneller) und schlägt hart auf – kurzes, gedämpftes Nachfedern statt Gleiten.
  // Auf die Ablage fallende Karten werfen einen weichen Schatten auf die Platte: je tiefer, desto dunkler und kleiner.
  async function fly(from, to, card, ms = 440, { keep = false, into = null, shadow = true, onStart, onLand, onHit, hold = 0, lift = 1, heavy = 0 } = {}) {
    const g0 = gen, face = card ? await faceTex(card) : backTex;
    if (gen !== g0) return;                                                        // inzwischen geparkt: alte Partie
    const a = poseOf(from), b = poseOf(to);
    const c = new THREE.Mesh(card2Geo, [cardMat(face), edgeMat, cardMat(backTex)]); scene.add(c); onStart?.();
    const up = (.35 + a.p.distanceTo(b.p) * .05) * lift; let hit = !onHit;
    const drop = to.disc ? new THREE.Mesh(cardShadowGeo, cardShadowMat.clone()) : null, top = b.p.y;
    if (drop) { drop.quaternion.copy(b.q); drop.position.set(b.p.x, top - .004, b.p.z); drop.material.opacity = 0; drop.renderOrder = 1; scene.add(drop); }
    // Schatten liegt unter der Karte (nicht schon am Ziel) und kommt erst, wenn sie nah über dem Stapel ist
    const shade = () => { if (!drop) return; const h = Math.max(0, c.position.y - top), k = Math.max(0, 1 - h / 2.2);
      const d = Math.hypot(c.position.x - b.p.x, c.position.z - b.p.z), near = Math.max(0, 1 - d / 1.2);
      drop.position.set(c.position.x, top - .004, c.position.z);
      drop.material.opacity = .5 * k * k * near * near; drop.scale.setScalar(b.s * (1 + h * .35)); };
    const HV = heavy ? .6 : 0, hang = up * (1.5 + heavy);                           // Anteil Ausholen / Höhe über dem Stapel
    const tilt = new THREE.Quaternion();
    const step = heavy
      ? k => { if (k < HV) { const u = k / HV, e = 1 - (1 - u) * (1 - u) * (1 - u);
            c.position.lerpVectors(a.p, b.p, e); c.position.y += hang * Math.sin(Math.PI / 2 * Math.min(1, u * 1.25));
            c.quaternion.slerpQuaternions(a.q, b.q, Math.min(1, e * 1.05));
            tilt.setFromAxisAngle(V().set(1, 0, 0), -Math.sin(Math.PI * u) * .35 * heavy); c.quaternion.multiply(tilt);
            c.scale.setScalar(a.s + (b.s - a.s) * e); }
          else { const v = (k - HV) / (1 - HV), f = v * v;                         // freier Fall
            c.position.copy(b.p); c.position.y += hang * (1 - f); c.quaternion.copy(b.q); c.scale.setScalar(b.s);
            if (!hit && v >= .985) { hit = true; onHit(); } }
          shade(); }
      : k => { const e = .65 * (1 - (1 - k) * (1 - k)) + .35 * k; if (!hit && k >= .97) { hit = true; onHit(); }
          c.position.lerpVectors(a.p, b.p, e); c.position.y += Math.sin(Math.PI * e) * up;
          c.quaternion.slerpQuaternions(a.q, b.q, Math.min(1, e * 1.12)); c.scale.setScalar(a.s + (b.s - a.s) * e); shade(); };
    step(0);
    await tween(ms, step);
    if (!hit) onHit();
    if (heavy) {                                                                   // Aufprall: einmal kurz hochfedern, gedämpft
      const ax = V().set(Math.random() - .5, 0, Math.random() - .5).normalize();
      await tween(170, k => { const s1 = Math.sin(Math.PI * k) * (1 - k); c.position.copy(b.p); c.position.y += .05 * heavy * s1;
        c.quaternion.copy(b.q); tilt.setFromAxisAngle(ax, .05 * heavy * s1); c.quaternion.multiply(tilt); shade(); });
      c.position.copy(b.p); c.quaternion.copy(b.q);
    }
    if (drop) { scene.remove(drop); drop.material.dispose(); }
    onLand?.(); if (hold) await tween(hold, () => { });
    if (gen !== g0) { scene.remove(c); return; }                                   // geparkt: nicht in die neue Partie hängen
    if (keep && to.disc) { groups.discard.attach(c); c.receiveShadow = true; reshadow(); }
    else if (into) { into.attach(c); c.receiveShadow = c.castShadow = shadow; reshadow(); }
    else scene.remove(c);
  }

  // Landen auf der Ablage: ein leuchtender Kartenrahmen geht flach auf dem Tisch um die Karte herum auf und verblasst
  const rippleTex = canvasTex(paint(200, 280, (g, w, h) => { g.strokeStyle = "#fff"; g.lineWidth = 9; g.shadowColor = "#fff"; g.shadowBlur = 16;
    g.beginPath(); g.roundRect(28, 28, w - 56, h - 56, 18); g.stroke(); }), renderer);
  const rippleGeo = new THREE.PlaneGeometry(CW * 200 / 144, CH * 280 / 224);
  function ripple(color, disc, ms = 520) {
    const m = new THREE.MeshBasicMaterial({ map: rippleTex, color, transparent: true, depthWrite: false, toneMapped: false });
    const r = new THREE.Mesh(rippleGeo, m), { p, q, s } = poseOf({ disc }); r.position.copy(p); r.position.y += .004; r.quaternion.copy(q); scene.add(r);
    return tween(ms, k => { const e = 1 - Math.pow(1 - k, 2); r.scale.setScalar(s * (1 + e * .55)); m.opacity = .95 * (1 - k); })
      .then(() => { scene.remove(r); m.dispose(); });
  }

  // Ende der Partie: die Karten eines Mitspielers fliegen aus seinem Fächer und stehen offen vor ihm, der Kamera zugewandt
  // (flach auf dem Tisch wären sie je nach Platz schräg und perspektivisch verzerrt). rects: Bildschirm-Rechteck je Karte,
  // von links nach rechts; jede spätere Karte liegt ein Stück näher zur Kamera (überlappt sauber, die Ecke mit dem Wert bleibt frei).
  const spreadG = new THREE.Group(); scene.add(spreadG);
  async function spread(id, cards, rects, { ms = 420, gap = 55, onStart } = {}) {
    if (!cards.length || !groups.seats.get(id)) return;
    const from = poseOf({ seat: id }), g0 = gen;
    // Kartenbilder vorher holen: sonst lud jede noch nie gesehene Karte mitten im Flug hoch (Ruckler am Spielende)
    try { await Promise.all(cards.map(faceTex)); } catch { }
    if (gen !== g0) return;
    onStart?.();
    await Promise.all(cards.map((card, i) => {
      const b = poseOf({ rect: rects[i] }), d = b.p.distanceTo(camera.position), k = (d - i * .012) / d;
      b.p.lerp(camera.position, 1 - k); b.s *= k;
      return new Promise(r => setTimeout(r, i * gap)).then(() => gen === g0 && fly({ pose: from }, { pose: b }, card, ms, { into: spreadG, shadow: false }));
    }));
  }
  // Aktionskarten: Druckwelle als leuchtender Kreis, der von der Ablage über den ganzen Tisch läuft
  const shockTex = canvasTex(paint(256, 256, (g, w) => { g.strokeStyle = "#fff"; g.lineWidth = 14; g.shadowColor = "#fff"; g.shadowBlur = 22;
    g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 30, 0, Math.PI * 2); g.stroke(); }), renderer);
  const shockGeo = new THREE.PlaneGeometry(1, 1);
  function shock(color, { size = 9, ms = 650, delay = 0 } = {}) {
    const m = new THREE.MeshBasicMaterial({ map: shockTex, color, transparent: true, depthWrite: false, toneMapped: false, opacity: 0 });
    const r = new THREE.Mesh(shockGeo, m); r.rotation.x = -Math.PI / 2; r.position.set(0, .02, MID_Z); scene.add(r);
    return tween(delay, () => { }).then(() => tween(ms, k => { const e = 1 - Math.pow(1 - k, 2.4); r.scale.setScalar(1 + e * size); m.opacity = Math.min(1, k * 6) * (1 - k); }))
      .then(() => { scene.remove(r); m.dispose(); });
  }
  // Richtungswechsel: der Ring dreht sich eine schnelle Extrarunde (in der neuen Richtung) und leuchtet dabei auf
  function whirl(ms = 900) {
    let prev = 0;
    return tween(ms, k => { const e = 1 - Math.pow(1 - k, 3), a = e * Math.PI * 2; ringHolder.rotation.z -= (ring.userData.dir || 1) * (a - prev); prev = a;
      ringMat.opacity = .95; tintMat.opacity = .35 + .5 * Math.sin(Math.PI * k); tint.scale.setScalar(1 + .5 * Math.sin(Math.PI * k)); })
      .then(() => { tintMat.opacity = .35; tint.scale.setScalar(1); });
  }
  // Kurzes Aufleuchten der ganzen Szene (letzte Karte liegt)
  const exposure = renderer.toneMappingExposure;
  const flash = (ms = 700, amp = .45) => tween(ms, k => { renderer.toneMappingExposure = exposure * (1 + amp * Math.sin(Math.PI * k) * (1 - k * .3)); })
    .then(() => { renderer.toneMappingExposure = exposure; });

  // Ziehstapel: einmal gebaut (Block, zwei Zwischenlagen, oberste Karte), danach ändert sich nur die Höhe.
  // Früher bei jedem Aufruf neu gebaut (neue Textur, Materialien, Geometrie, nie freigegeben) – beim Austeilen alle
  // ~0,14 s; auf manchen Handys flackerte dabei der ganze Tisch hell auf.
  let pb = null;
  // Ziehstapel aus echten Karten (eine Instanz je Karte, ein Zeichenaufruf): leicht versetzt und verdreht wie ein
  // gemischter Stapel, gerundete Ecken, Kartenkanten sichtbar. Höhe folgt der Kartenzahl – er schrumpft beim Ziehen bis fast
  // leer; ist er leer, wird aus der Ablage neu gemischt (gather + shuffle).
  const DRAW_MAX = 120, PER = .0034;                                   // Kartenzahl höchstens, Höhe je Karte (Szenen-Einheiten)
  function setDraw(n) {
    setDrawPos(); groups.draw.rotation.y = 0.55; groups.draw.scale.setScalar(1.5);
    if (!pb) {
      const g = new THREE.Group();
      const inst = new THREE.InstancedMesh(cardGeo, [cardMat(backTex), edgeMat], DRAW_MAX); inst.castShadow = inst.receiveShadow = true; inst.count = 0; g.add(inst);
      const t = cardMesh(backTex); t.children[0].material = [drawTopMat, edgeMat]; t.rotation.x = -Math.PI / 2; g.add(t);
      // weicher Kontaktschatten auf der Platte: ohne ihn wirkte der Stapel, als schwebe er
      const sh = new THREE.Mesh(cardShadowGeo, cardShadowMat); sh.rotation.x = -Math.PI / 2; sh.position.set(-.015, .0006, -.02); sh.scale.setScalar(1.06); sh.renderOrder = -1; g.add(sh);
      groups.draw.add(g); pb = { g, inst, t, sh, n: -1 };
    }
    const on = n > 0, k = Math.min(n, DRAW_MAX);
    if (on !== pb.g.visible || k !== pb.n) reshadow();
    pb.g.visible = on; if (!on || k === pb.n) return;
    pb.n = k;
    const th = Math.max(CT, k * PER), per = th / k, m = new THREE.Matrix4(), q = Q(), sc = V(1, 1, per / CT), pos = V(), e = new THREE.Euler();
    for (let i = 0; i < k; i++) {
      // feste Unordnung je Lage (nicht zufällig neu bei jedem Ziehen): ein paar Karten stehen deutlich vor
      const h1 = Math.sin(i * 12.9898) * 43758.5453, h2 = Math.sin(i * 78.233) * 12543.123, r1 = h1 - Math.floor(h1) - .5, r2 = h2 - Math.floor(h2) - .5;
      const out = i % 9 === 4 ? 1.7 : 1;
      pos.set(r1 * .022 * out, per * (i + .5), r2 * .02 * out);
      q.setFromEuler(e.set(-Math.PI / 2, 0, r1 * .05 * out)); m.compose(pos, q, sc); pb.inst.setMatrixAt(i, m);
    }
    pb.inst.count = k; pb.inst.instanceMatrix.needsUpdate = true; pb.inst.computeBoundingSphere(); pb.inst.computeBoundingBox();   // Box: drawRect (HTML-Ziehstapel) folgt der Höhe
    pb.t.position.y = th + CT / 2 + .0005; drawTh = th;
  }
  const setDrawGlow = on => { if (drawGlow !== !!on) { drawGlow = !!on; wake(); } };
  // Neu mischen: der Haufen (ohne die oberste Karte) gleitet Karte für Karte zum Ziehstapel hinüber
  function gather(ms = 650) {
    const d = groups.discard, kids = [...d.children]; if (kids.length < 2) return Promise.resolve();
    const top = kids.reduce((a, b) => (b.position.y > a.position.y ? b : a));
    const go = kids.filter(w => w !== top);
    groups.draw.updateMatrixWorld(); d.updateMatrixWorld();
    const to = d.worldToLocal(groups.draw.localToWorld(V(0, CT, 0))), s1 = groups.draw.scale.x / d.scale.x;
    const from = go.map(w => w.position.clone()), r0 = go.map(w => w.rotation.y), n = go.length;
    return tween(ms, k => go.forEach((w, i) => {
      const t0 = i / Math.max(1, n) * .45, e = easeIO(Math.max(0, Math.min(1, (k - t0) / .55)));
      w.position.lerpVectors(from[i], to, e); w.position.y += Math.sin(Math.PI * e) * .35;
      w.rotation.y = r0[i] + (0.55 - r0[i]) * e; w.scale.setScalar(1 + (s1 - 1) * e);
    })).then(() => { go.forEach(w => d.remove(w)); reshadow(); });
  }

  // Ablage: die obersten Karten flach, je Karte feste Drehung und Versatz
  // weicher Schatten unter jeder liegenden Karte (gerundetes Rechteck, unscharf): hebt sie sichtbar von der Platte ab
  const cardShadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .42, depthWrite: false,
    map: canvasTex(paint(160, 220, (g, w, h) => { g.filter = "blur(9px)"; g.fillStyle = "#fff"; g.beginPath(); g.roundRect(22, 22, w - 44, h - 44, 12); g.fill(); }), renderer) });
  const cardShadowGeo = new THREE.PlaneGeometry(CW * 160 / 116, CH * 220 / 176);
  let discTok = 0;
  // Kartenbilder vorab zeichnen und auf die Grafikkarte laden – aber nur in Ruhephasen (idle(): gerade läuft nichts,
  // z. B. während du überlegst), je eines mit Pause. Ein Bild kostet einen spürbaren Hänger: mitten im Austeilen oder im Flug
  // ruckelte es, beim ersten Legen einer Karte ohne Vorladen ebenso.
  async function preload(cards, idle) {
    const seen = new Set(), pause = ms => new Promise(r => setTimeout(r, ms));
    for (const c of cards) { const k = `${c.k}:${c.c}:${c.v}:${c.c2 ?? ""}`; if (seen.has(k)) continue; seen.add(k);
      const had = texCache.get(k), t0 = had && await had.catch(() => null);
      if (t0 && hasUpload(t0, renderer)) continue;                                 // schon auf DIESER Grafikkarte
      while (!idle()) { await pause(250); if (stage > 1 || idle() == null) return; }
      try { upload(await faceTex(c), renderer); } catch { } await pause(150); }
  }
  async function setDiscard(items) {
    const tok = ++discTok;
    const ms = await Promise.all(items.map(it => faceTex(it.card)));
    if (tok !== discTok) return;                                   // inzwischen kam ein neuerer Stand
    // Haufen bis zu 40 Karten: liegende Karten wiederverwenden (gleiche Karte, gleiche Lage), nur Neues bauen –
    // sonst entstünden bei jedem Zug 40 Karten neu
    const old = new Map(); for (const w of groups.discard.children) if (w.userData.key) old.set(w.userData.key, w);
    const keep = new Set(), placed = [];
    items.forEach((it, i) => {
      const key = `${it.card.k}:${it.card.c}:${it.card.v}:${it.card.c2 ?? ""}|${it.ox.toFixed(4)}|${it.oy.toFixed(4)}|${it.rot.toFixed(2)}`;
      let w = old.get(key);
      if (!w || keep.has(w)) {
        const m = cardMesh(ms[i]); m.rotation.x = -Math.PI / 2;
        w = new THREE.Group(); w.add(m); w.userData.key = key;
        const sh = new THREE.Mesh(cardShadowGeo, cardShadowMat); sh.rotation.x = -Math.PI / 2; sh.position.set(-.012, -CT / 2 + .0004, -.016); sh.renderOrder = -1; w.add(sh);
        // jede Karte bleibt so liegen, wie sie gelandet ist (Lage kommt fest je Karte aus dem Spiel)
        w.rotation.y = -it.rot * Math.PI / 180;
      }
      w.position.set(it.ox * CW, heapY(it.ox * CW, it.oy * CH, placed), it.oy * CH);
      placed.push(w.position); keep.add(w);
    });
    for (const w of [...groups.discard.children]) if (!keep.has(w)) groups.discard.remove(w);
    for (const w of keep) if (w.parent !== groups.discard) groups.discard.add(w);
    reshadow();
  }

  // Clubsessel hinter jedem Mitspieler (eigenes Modell): gewölbte Rückenlehne mit Knopfheftung und Wulst,
  // Rollarmlehnen, Sitzkissen, Sockel mit Keder, gedrechselte Holzfüße; Bezug wie Samt (Glanz an den Kanten)
  const velTex = canvasTex(paint(256, 256, (g, w, h) => { g.fillStyle = "#e6e6e6"; g.fillRect(0, 0, w, h); noise(g, w, h, 40000, .35, v => v > .5 ? "#ffffff" : "#b8b8b8");
    for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(255,255,255,${.05 + rnd() * .08})`; g.lineWidth = 4 + rnd() * 8; g.beginPath(); const x = rnd() * w, y = rnd() * h; g.moveTo(x, y); g.lineTo(x + 30 + rnd() * 40, y + 10 + rnd() * 30); g.stroke(); } }), renderer);
  velTex.wrapS = velTex.wrapT = THREE.RepeatWrapping;
  const velvet = new THREE.MeshPhysicalMaterial({ map: velTex, bumpMap: velTex, bumpScale: .35, color: L.chair, roughness: .75, sheen: 1, sheenRoughness: .45, sheenColor: new THREE.Color(L.chair).lerp(new THREE.Color(0xffffff), .45) });
  const velvetDark = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(L.chair).multiplyScalar(.62), roughness: .8, sheen: .6, sheenRoughness: .5 });
  const footMat = new THREE.MeshStandardMaterial({ color: 0x4a2c18, roughness: .45 });
  const fanMats = [cardMat(backTex), edgeMat];                       // gemeinsames Material aller Gegner-Fächer
  // Sessel einmal zusammengefasst bauen, danach nur kopieren (Kopien teilen Form und Material)
  let chairP = null;
  const chairProto = () => { if (!chairP) { chairP = chair(); bake([chairP], chairP); } return chairP; };
  const chair = () => clubChair({ velvet, velvetDark, footMat });

  // Mitspieler: Karten stehend vor dem Platz, leicht nach hinten gelehnt, zum Spieler gedreht (wir sehen die Rückseiten)
  const fans = new Map();                                            // je Platz: Kartenzahl im Fächer, Winkel, Karten im Anflug
  function setSeat(id, angle, n) {
    reshadow();
    let g = groups.seats.get(id);
    if (!g) {
      g = new THREE.Group(); scene.add(g); groups.seats.set(id, g);
      // Sessel steht hinter dem Platz, seitlich etwas weiter hinten (im Bild oben in den Ecken)
      const side = Math.abs(angle) > 40, a = angle * Math.PI / 180 * (side ? .97 : 1), ch = chairProto().clone(), cr = R + (side ? 3.9 : 4.2);
      ch.position.set(Math.sin(a) * cr, FLOOR, -Math.cos(a) * cr); ch.rotation.y = -a; ch.scale.setScalar(1.0); ch.updateMatrix(); scene.add(ch); groups.chairs.set(id, ch); refixShadows();
    }
    // gegenüber: Fächer neben dem Bild am Tischrand (SEAT_SHIFT) – weiter vorn stand er als Wand in der Tischmitte, direkt
    // dahinter verdeckte ihn das Bild (Nutzer: „sieht Mist aus“, „soll 3D sein wie die anderen Karten auch“)
    const a = angle * Math.PI / 180, rad = RS * (Math.abs(angle) > 40 ? 0.84 : 0.76);
    g.position.set(Math.sin(a) * rad + (id === "top" ? topShift() : 0), 0, -Math.cos(a) * rad);
    // Blickrichtung: seitliche Spieler schauen quer über den Tisch (nicht zur Kamera), ihre Karten erscheinen schmal
    g.rotation.y = -a * (Math.abs(angle) > 40 ? 1.3 : 1);
    const isSide = Math.abs(angle) > 40, s = isSide ? Math.sign(angle) : 0;
    let hand = g.children[0];
    const old = hand?.children[0]?.isInstancedMesh ? hand.children[0] : null, y0 = hand ? hand.position.y : 0;
    const oldMats = old ? Array.from({ length: old.count }, (_, i) => { const m = new THREE.Matrix4(); old.getMatrixAt(i, m); return m; }) : [];
    if (!hand) { hand = new THREE.Group(); g.add(hand); }
    hand.rotation.set(HAND_TILT(isSide), -s * 2.5 * Math.PI / 180, 0); hand.position.set(SEAT_SHIFT[id] ?? 0, 0, 0); hand.scale.setScalar(isSide ? 1.5 : 1.32);
    if (old) { hand.remove(old); old.dispose(); }                  // Puffer des alten Fächers freigeben
    const { mats } = fanLocal(id, angle, n), show = mats.length, prev = fans.get(id);
    // gegenüber: linkes Ende fest neben dem Bild – mehr Karten wachsen nur nach rechts (sonst rutschten sie hinter das Bild)
    if (id === "top" && show) { const left = ms => Math.min(...ms.map(m => m.elements[12]));
      hand.position.x += Math.max(0, left(fanLocal(id, angle, 7).mats) - left(mats)) * hand.scale.x; }
    fans.set(id, { n: show, angle, pend: prev?.pend || 0 });
    let inst = null;
    if (show) {
      inst = new THREE.InstancedMesh(cardGeo, fanMats, show); inst.castShadow = inst.receiveShadow = true;
      mats.forEach((m, i) => inst.setMatrixAt(i, m)); inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingBox(); inst.computeBoundingSphere(); hand.add(inst);
    }
    // Neigung und Auffächern drücken die unteren Ecken unter die Tischplatte: ganze Hand so weit anheben, dass nichts im Tisch steckt
    g.updateMatrixWorld(true);
    const lo = show ? new THREE.Box3().setFromObject(hand).min.y : 0.04;
    if (lo < 0.04) hand.position.y += 0.04 - lo;
    const y1 = hand.position.y;
    // Gewachsen oder geschrumpft: die schon gehaltenen Karten rücken in 0,16 s an ihren neuen Platz (statt zu springen);
    // eine neue Karte (rechts außen) ist schon dort, wo sie gelandet ist
    if (inst && oldMats.length && oldMats.length !== show) {
      const from = mats.map((m, i) => oldMats[Math.min(i, oldMats.length - 1)]), keepN = Math.min(oldMats.length, show);
      const pa = V(), qa = Q(), sa = V(), pb = V(), qb = Q(), sb = V(), pm = V(), qm = Q(), sm = V(), mm = new THREE.Matrix4();
      inst.frustumCulled = false;
      tween(160, k => {
        if (inst.parent !== hand) return;                            // inzwischen neu ausgelegt
        const e = easeIO(k);
        for (let i = 0; i < show; i++) {
          if (i >= keepN) { inst.setMatrixAt(i, mats[i]); continue; }
          from[i].decompose(pa, qa, sa); mats[i].decompose(pb, qb, sb);
          pm.lerpVectors(pa, pb, e); qm.slerpQuaternions(qa, qb, e); sm.lerpVectors(sa, sb, e); inst.setMatrixAt(i, mm.compose(pm, qm, sm));
        }
        inst.instanceMatrix.needsUpdate = true; hand.position.y = y0 + (y1 - y0) * e;
      }).then(() => { if (inst.parent === hand) { inst.frustumCulled = true; reshadow(); } });
    }
  }
  // Neigung der gehaltenen Hand (nach hinten gekippt; seitlich fast aufrecht)
  function HAND_TILT(isSide) { return isSide ? -0.08 : -0.42; }
  // Lage jeder Karte eines Fächers mit n Karten (höchstens 12), bezogen auf die Hand-Gruppe des Platzes
  function fanLocal(id, angle, n) {
    // Gehaltener Fächer: Karten auf einem räumlichen Halbkreis (Enden näher am Spieler), in der Kartenebene leicht aufgefächert.
    // Gleiche Form für alle drei Gegner (auch gegenüber – ein flacher Fächer wirkte dort fremd neben den Nachbarhänden).
    // Seitlich dreht sich jede Karte nach vorn hin mehr zur Kamera: hinten fast hochkant und schmal, vorn fast frontal.
    const isSide = Math.abs(angle) > 40;
    const show = Math.min(n, 12);
    // Fächer wird nie länger als bei fünf bis sechs Karten: mehr Karten rücken nur enger zusammen (sonst reichte er quer über den Tisch)
    const base = CW * (isSide ? 0.56 : 0.5), spread = (isSide ? 2 : 4) * Math.PI / 180, step = Math.min(base, base * 4.5 / Math.max(1, show - 1));
    // Bogen: jede Karte steht tangential auf einem Kreis (Enden weiter hinten); die rechte Karte liegt immer
    // eine Kartendicke weiter außen = obenauf. So schneiden sich die Karten nirgends.
    const dPhi = (isSide ? Math.min(4.2, 25 / Math.max(1, show - 1)) : Math.min(8, 52 / Math.max(1, show - 1))) * Math.PI / 180;
    const rho = step / dPhi, GAP = Math.max(0.028, CW * .5 * Math.sin(dPhi) + .012),   // stärker gedreht → weiter auseinander (sonst schneiden sich Nachbarn)
      mats = [], tanT = Math.tan(HAND_TILT(isSide));
    for (let i = 0; i < show; i++) {
      const k = i - (show - 1) / 2, phi = k * dPhi, r = rho + (i - (show - 1) / 2) * GAP;
      const pivot = new THREE.Group(), z = Math.cos(phi) * r - rho;
      // Die Hand ist nach hinten gekippt: weiter hinten liegende Enden des Bogens sänken sonst nach unten weg, und die Mitte
      // wirkte angehoben. Ausgleich: alle Kartenfüße auf gleicher Höhe über dem Tisch (y + z·tan(Neigung) = konstant).
      pivot.position.set(Math.sin(phi) * r, 0.05 + z * tanT, z);
      pivot.rotation.z = -k * spread;
      pivot.rotation.y = phi;
      const m = new THREE.Object3D(); m.position.y = CH / 2; pivot.add(m); pivot.updateMatrixWorld(true);
      mats.push(m.matrixWorld.clone());
    }
    return { mats };
  }

  // Zeiger: weißes Dreieck außen am Ring, zeigt auf den Spieler am Zug (id "me" = unten)
  const ptrShape = new THREE.Shape(); ptrShape.moveTo(0, .32); ptrShape.lineTo(-.24, -.16); ptrShape.lineTo(.24, -.16); ptrShape.closePath();
  const ptr = new THREE.Mesh(new THREE.ExtrudeGeometry(ptrShape, { depth: .05, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 2 }),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: .35, roughness: .3 }));
  ptr.rotation.x = -Math.PI / 2; scene.add(ptr);
  let ptrTo = null;
  function setTurn(id) {
    ptr.visible = id != null; if (id == null) { ptrTo = null; wake(); return; }
    const ang = id === "me" ? 180 : SEAT_ANGLE[id] ?? 0, a = ang * Math.PI / 180, r = RR + .55;
    let rot = -a; while (rot - ptr.rotation.z > Math.PI) rot -= 2 * Math.PI; while (rot - ptr.rotation.z < -Math.PI) rot += 2 * Math.PI;
    ptrTo = { x: Math.sin(a) * r, z: MID_Z - Math.cos(a) * r, rot }; wake();
  }
  setTurn("me");

  // Requisiten im Raum: kleiner Beistelltisch mit Büchern (rechts hinten), Pflanze im Topf (links hinten)
  const prop = new THREE.Group(); scene.add(prop);
  const wood = new THREE.MeshPhysicalMaterial({ color: 0x8a5a34, roughness: .45, clearcoat: .4 });
  const TX = 4.8, TZ = -9.45, TH = 3.6;
  const tt = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, .18, 48), wood); tt.position.set(TX, FLOOR + TH, TZ); tt.castShadow = tt.receiveShadow = true; prop.add(tt);
  const tl = new THREE.Mesh(new THREE.LatheGeometry([[.0, 0], [.75, 0], [.8, .12], [.3, .35], [.18, .9], [.24, 2.2], [.16, 3.6], [.3, TH - .1], [0, TH - .1]].map(([x, y]) => new THREE.Vector2(x, y)), 24), wood);
  tl.position.set(TX, FLOOR, TZ); tl.castShadow = true; prop.add(tl); contact(prop, TX, FLOOR + .1, TZ, 3.6, 3.6, .5);
  const pages = new THREE.MeshStandardMaterial({ color: 0xf3ead6, roughness: .9 });
  [[0x2f6d8f, 1.7, 1.2, .3, .15], [0xb8483a, 1.55, 1.1, .26, -.2], [0xe2b04a, 1.6, 1.15, .24, .3], [0x4e8a4a, 1.4, 1.0, .28, -.05]].reduce((y, [c, w, d, h, r]) => {
    const bk = new THREE.Group(); bk.position.set(TX - .1, y + h / 2, TZ); bk.rotation.y = r; prop.add(bk);
    const cover = new THREE.MeshPhysicalMaterial({ color: c, roughness: .55, clearcoat: .3 });
    const top = rbox(w, .05, d, .02, cover); top.position.y = h / 2 - .025; bk.add(top);
    const bot = rbox(w, .05, d, .02, cover); bot.position.y = -h / 2 + .025; bk.add(bot);
    const spine = rbox(.07, h, d, .03, cover); spine.position.x = -w / 2 + .035; bk.add(spine);
    const blk = new THREE.Mesh(new THREE.BoxGeometry(w - .12, h - .1, d - .08), pages); blk.position.x = .02; blk.castShadow = true; bk.add(blk);
    return y + h;
  }, FLOOR + TH + .09);
  if (theme !== "wiese") {
    const big = theme === "stube", pl = new THREE.Group(); pl.position.set(big ? 15 : -4.8, FLOOR, big ? -9 : -9.45); pl.scale.setScalar(big ? 1.8 : 1); prop.add(pl);
    const pot = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [.62, 0], [.82, 1.5], [.92, 1.55], [.92, 1.72], [.85, 1.72], [0, 1.6]].map(([x, y]) => new THREE.Vector2(x, y)), 32),
      new THREE.MeshStandardMaterial({ color: big ? 0xe9e2d4 : 0xc46a3c, roughness: big ? .35 : .8 }));
    pot.castShadow = true; pl.add(pot); contact(pl, 0, .06, 0, 3, 3, .5);
    // Blätter: schmale, gewölbte Blattflächen in einer Rosette, verschieden lang und geneigt
    const leafShape = new THREE.Shape(); leafShape.moveTo(0, 0); leafShape.quadraticCurveTo(.32, .9, 0, 2); leafShape.quadraticCurveTo(-.32, .9, 0, 0);
    const lg = new THREE.ShapeGeometry(leafShape, 10); const pos = lg.attributes.position;
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i); pos.setZ(i, x * x * 1.2 - y * y * .06); }   // Mittelrippe + Überhang
    lg.computeVertexNormals();
    const lfs = [0x3e8a3a, 0x4f9e43, 0x2f6d2c].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: .6, side: THREE.DoubleSide }));
    for (let i = 0; i < 18; i++) {
      const l = new THREE.Mesh(lg, lfs[i % 3]), s = .85 + (i * 7 % 5) * .12; l.scale.setScalar(s);
      const holder = new THREE.Group(); holder.position.y = 1.6; holder.rotation.y = i * 2.4; pl.add(holder);
      l.rotation.x = -(.25 + (i % 4) * .2); l.castShadow = true; holder.add(l);
    }
  }

  let dirKey = "", dirTok = 0;
  const setRing = on => { if (ringHolder.visible !== !!on) { ringHolder.visible = tint.visible = !!on; wake(); } };
  function setDir(dir, color) {
    if (dirKey === dir + color) return; dirKey = dir + color;
    // Farbe gleitet weich in die neue (statt umzuspringen); Richtung wechselt sofort (die Extrarunde zeigt den Wechsel)
    const c0 = ringMat.color.clone(), c1 = new THREE.Color(color), tok = ++dirTok;
    tween(520, k => { if (tok !== dirTok) return; const e = k * k * (3 - 2 * k); ringMat.color.lerpColors(c0, c1, e); tintMat.color.lerpColors(c0, c1, e); });
    ring.scale.x = dir < 0 ? -1 : 1; ring.userData.dir = dir; wake();      // gegen den Uhrzeigersinn: gespiegelt, Drehung läuft mit
  }

  // Beben (letzte Karte): die Kamera zittert kurz und klingt ab – Teil jedes gezeichneten Bilds, daher ohne Ruckeln
  // Ziehstapel: quer links hinten neben der Ablage, hochkant links vorn – dort ist Platz, und der Daumen kommt hin
  const isHoch = () => host.isConnected && host.clientWidth < host.clientHeight, topShift = () => isHoch() ? -1.35 : 0;   // gegenüber: hochkant sitzt der Fächer mittig unter dem Namen
  function setDrawPos() { const top = groups.seats.get("top"); if (top && top.position.x !== topShift()) { top.position.x = topShift(); refixShadows(); }
    const p = groups.draw.position, hoch = isHoch(), x = hoch ? -2.7 : -3.2, z = hoch ? 2.5 : -3.5; if (p.x !== x || p.z !== z) { p.set(x, 0, z); refixShadows(); } }
  const camBase = new THREE.Vector3(), shakeOff = new THREE.Vector3(); let shake = null;
  function quake(amp = .14, ms = 800) { if (!shake) camBase.copy(camera.position); shake = { t0: null, amp, ms }; wake(); }
  function resize() {
    // Vorbau in der Lobby (noch nicht im Dokument): gleich in der späteren Tischgröße (quer), sonst würde beim Öffnen alles neu angelegt
    const off = !host.isConnected, frei = document.body.classList.contains("allow-portrait"), w = off ? (frei ? innerWidth : Math.max(innerWidth, innerHeight)) : host.clientWidth, h = off ? (frei ? innerHeight : Math.min(innerWidth, innerHeight)) : host.clientHeight; if (!w || !h) return;
    canvasRect = null;
    // Zeichenfläche nur bei echter Größenänderung neu anlegen: schon das Setzen derselben Breite legt sie neu an, und der
    // Browser wartet dabei auf die Grafikkarte (0,2–0,7 s Stillstand nach „Spielen“)
    const pr = renderer.getPixelRatio(), cv = renderer.domElement;
    if (cv.width !== Math.floor(w * pr) || cv.height !== Math.floor(h * pr)) renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // schmalere Bildschirme: Kamera weiter weg, damit der Tisch in die Breite passt
    const k = Math.max(0.85, Math.min(1.35, 2.17 / camera.aspect));
    setDrawPos();
    if (w < h) {
      // Hochkant: weiter weg, steiler und mit größerem Blickwinkel – die Plätze links und rechts passen gerade in die Breite, unten bleibt Platz für die Hand
      camera.fov = 56; const D = Math.max(12.5, Math.min(21, 4.75 / (.5317 * camera.aspect))), at = new THREE.Vector3(0, 0, MID_Z + D * .085);
      camera.position.set(0, Math.sin(1.1) * D, Math.cos(1.1) * D).add(at); camera.lookAt(at); camBase.copy(camera.position);
    } else { camera.fov = cam.fov ?? 38; camera.position.copy(camPos).sub(camAt).multiplyScalar(k).add(camAt); camera.lookAt(camAt); camBase.copy(camera.position); }
    camera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true; wake();                        // neue Zeichenfläche: Schatten einmal neu
    onResize?.();                                                  // HTML-Anker neu auf die Szene legen
  }
  let ro = new ResizeObserver(resize); ro.observe(host); resize();

  // Leistung beobachten: ruckelt es (langsames Gerät), erst die Auflösung senken, dann aufgeben (onSlow → flacher Tisch)
  // Bewertet wird der MEDIAN von 90 Bildzeiten, erst ab 4 s nach dem Start: einzelne Hänger (Austeilen, Programme übersetzen,
  // Effekte) senkten sonst die Auflösung dauerhaft auf 1 – die Karten wurden unscharf, obwohl das Gerät schnell genug war.
  // Eine geringere Auflösung hilft nur, wenn die Grafik selbst zu langsam ist; das zeigt sich als durchgehend langsame Bilder.
  const PR0 = renderer.getPixelRatio();
  let last = performance.now(), stage = 0, bad = 0, watchFrom = performance.now() + 4000; const times = [];
  function watch(ms) {
    if (!onSlow || stage > 1 || performance.now() < watchFrom) return;
    times.push(ms); if (times.length < 90) return;
    const med = times.sort((a, b) => a - b)[45]; times.length = 0;
    // erst wenn zwei Fenster hintereinander (≈3 s) langsam sind – ein einzelner Effekt-Moment zählt nicht
    bad = med > 22 ? bad + 1 : 0; if (bad < 2) return; bad = 0;
    // unter ~45 Bildern/s im Mittel: Auflösung stufenweise senken (2 → 1,5 → 1)
    if (stage === 0 && med > 22 && renderer.getPixelRatio() > 1) { renderer.setPixelRatio(Math.max(1, renderer.getPixelRatio() - .5)); resize(); reshadow(); if (renderer.getPixelRatio() <= 1) stage = 1; watchFrom = performance.now() + 2000; return; }
    if (med > 50) { stage = 2; stopLoop(); finishAll(); setTimeout(onSlow, 0); }
  }
  await pause();
  // Raum, Möbel und Tisch: unbeweglich – zusammenfassen (Lichter, Karten, Ring, Zeiger und Tönung bleiben beweglich)
  {
    const moving = new Set([groups.discard, groups.draw, ringHolder, ptr, spreadG, tint]);
    const roots = scene.children.filter(o => !o.isLight && !moving.has(o) && !(o.isObject3D && o.type === "Object3D" && o.parent === scene && !o.children.length));
    const stat = new THREE.Group(); scene.add(stat); bake(roots, stat);
  }
  // Grafik-Programme vorab im Hintergrund übersetzen: sonst hält das erste Bild die Seite mehrere Sekunden an
  // (genau während Mischen und Austeilen). Karten, Ziehstapel-Glanz und Kartenschatten kommen dafür kurz mit hinein.
  await pause();
  const warm = new THREE.Group(), wt = cardMesh(backTex); wt.children[0].material = [drawTopMat, edgeMat];
  // Sessel (Samt) gleich mit: sie kommen erst beim Austeilen in die Szene und hielten dort sonst über eine Sekunde an
  // Fächer und Ziehstapel sind Instanzen MIT Schatten: genau diese Variante vorab (ohne castShadow entstünde das
  // Schatten-Programm erst beim Austeilen – ein Hänger von ~200 ms mitten im Mischen)
  const warmInst = new THREE.InstancedMesh(cardGeo, fanMats, 1); warmInst.castShadow = warmInst.receiveShadow = true;
  // genau der zusammengefasste Sessel, der später am Tisch steht (eigene Grafik-Variante) – und so nur einmal gebaut
  warm.add(chairProto().clone(), warmInst, cardMesh(backTex), wt, new THREE.Mesh(cardShadowGeo, cardShadowMat), flyCard(), new THREE.Mesh(card2Geo, [cardMat(backTex), edgeMat, cardMat(backTex)]),
    new THREE.Mesh(rippleGeo, new THREE.MeshBasicMaterial({ map: rippleTex, transparent: true, depthWrite: false, toneMapped: false })));
  warm.position.set(0, -50, 0); scene.add(warm);
  await pause(); try { await renderer.compileAsync(scene, camera); } catch { } await pause();
  // Erstes Bild gleich hier: dabei entstehen die Schatten-Programme (lassen sich nicht vorab übersetzen) –
  // besser jetzt, solange noch die Startanzeige läuft, als im ersten Bild des Mischens. Die Vorab-Teile liegen
  // dafür kurz unter der Tischplatte (im Schattenbereich, aber verdeckt), danach werden die Schatten neu gerechnet.
  warm.position.set(0, -1.6, MID_Z); renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera);
  scene.remove(warm); reshadow();
  let drew = false;                                  // Bildzeit nur nach echt gezeichneten Bildern bewerten (Ruhebilder sind billig)
  let spin = 0;                                      // Schwung des Rings: 1 in Bewegung, läuft in Ruhe weich aus
  loop = t => {
    if (drew) watch(t - last); drew = false;
    if (stage > 1) return;
    const dt = Math.min(.1, (t - last) / 1000); last = t; ringHolder.rotation.z -= (ring.userData.dir || 1) * dt * spin * Math.PI / 6;
    if (ptrTo) { const k = Math.min(1, dt * 8); ptr.position.x += (ptrTo.x - ptr.position.x) * k; ptr.position.z += (ptrTo.z - ptr.position.z) * k; ptr.position.y = .1;
      ptr.rotation.z += (ptrTo.rot - ptr.rotation.z) * k; }
    drawTopMat.emissiveIntensity = drawGlow ? .1 : 0;
    const now = performance.now(); clock += Math.min(50, Math.max(0, now - clockAt)); clockAt = now;
    // Schatten neu zu rechnen ist ein ganzer Extra-Durchgang: während Karten fliegen seltener (fliegende Karten werfen keinen)
    if (shadowDue && now - shadowAt >= (tweens.size ? 280 : 90)) { renderer.shadowMap.needsUpdate = true; shadowDue = false; shadowAt = now; }
    if (shake) { shake.t0 ??= clock; const k = (clock - shake.t0) / shake.ms;
      if (k >= 1) { camera.position.copy(camBase); shake = null; }
      else { const f = shake.amp * (1 - k) * (1 - k), c = clock;
        camera.position.copy(camBase).add(shakeOff.set(Math.sin(c * .071) * f, Math.sin(c * .089 + 1) * f * .6, Math.cos(c * .063) * f * .45)); } }
    // der Zeiger gleitet zum nächsten Platz: auch das ist Bewegung
    const glide = !!ptrTo && Math.abs(ptrTo.x - ptr.position.x) + Math.abs(ptrTo.z - ptr.position.z) + Math.abs(ptrTo.rot - ptr.rotation.z) > .03;
    const moving = tweens.size > 0 || renderer.shadowMap.needsUpdate || !!shake || glide;
    for (const tw of tweens) { tw.t0 ??= clock; const k = Math.min(1, (clock - tw.t0) / tw.ms); tw.step(k); if (k >= 1) { tweens.delete(tw); tw.res(); } }
    spin = moving ? Math.min(1, spin + dt * 4) : Math.max(0, spin - dt * 2);
    renderer.render(scene, camera); drew = true;
    // nichts bewegt sich mehr: schlafen (noch zwei Bilder zur Sicherheit; steht noch ein Schatten aus, gleich wieder)
    if (!moving && !spin) { drew = false; rest(shadowDue ? 16 : 2000); }
  };
  if (DEBUG) window.__fkScene = { scene, renderer, camera };      // nur für Messungen (localStorage fk:gldebug)
  startLoop();

  // Platz eines Mitspielers (für Avatar und Fluganimationen) und Bildschirmpunkt eines Szenenpunkts
  // Avatar sitzt hinter seiner Kartenreihe: seitlich weiter außen, gegenüber mittig vor dem Fächer (die Karten schauen dahinter hervor)
  const seatPoint = (id, up = 0.9) => { const ang = SEAT_ANGLE[id] ?? 0, a = ang * Math.PI / 180, side = Math.abs(ang) > 40, r = RS * (side ? 1.24 : 0.8);
    return new THREE.Vector3(Math.sin(a) * r, up, -Math.cos(a) * r); };
  function project(v) { const p = v.clone().project(camera), r = cRect(); return { x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height }; }

  // Bildschirm-Rechteck einer Gruppe (Ziehstapel) bzw. der obersten Ablagekarte; w = Breite in der Kartenmitte (für Flüge)
  const rectOfPts = pts => { const s = pts.map(project), xs = s.map(q => q.x), ys = s.map(q => q.y), l = Math.min(...xs), tp = Math.min(...ys);
    return new DOMRect(l, tp, Math.max(...xs) - l, Math.max(...ys) - tp); };
  function drawRect() {
    const b = new THREE.Box3().setFromObject(groups.draw);
    if (b.isEmpty()) b.setFromCenterAndSize(groups.draw.position, new THREE.Vector3(1.2, .1, 1.2));
    const pts = []; for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) pts.push(new THREE.Vector3(x, y, z));
    return rectOfPts(pts);
  }
  function discardRect() {
    const hw = CW * 1.2, hh = CH * 1.2, y = .03;
    const r = rectOfPts([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, z]) => new THREE.Vector3(x, y, MID_Z + z)));
    const a = project(new THREE.Vector3(-hw, y, MID_Z)), b = project(new THREE.Vector3(hw, y, MID_Z)); r.w = b.x - a.x;
    return r;
  }
  const api = { shuffle, gather, dealTo, fly, ripple, spread, shock, whirl, flash, quake, preload, fanPoint: id => groups.seats.get(id)?.children[0] ? project(poseOf({ seat: id }).p) : null, clearSpread: () => { spreadG.clear(); reshadow(); }, setDraw, setDrawGlow, setDiscard, setSeat, setDir, setRing, setTurn, project, seatPoint, drawRect, discardRect, discardPoint: () => new THREE.Vector3(0, 0, MID_Z), drawPoint: () => groups.draw.position.clone(), resize, renderer, scene, camera,
    // hard: wirklich freigeben (z. B. Gerät zu langsam); sonst für die nächste Partie parken
    dispose(hard = false) {
      stopLoop(); gen++; discTok++; finishAll(); ro.disconnect(); renderer.domElement.remove();
      if (hard || stage > 1) { api._destroy(); return; }
      renderer.clear();                                   // geparkt: Zeichenfläche behalten (das Neuanlegen hielt beim Öffnen an), nur das alte Bild löschen
      for (const g of groups.seats.values()) { g.traverse(o => o.isInstancedMesh && o.dispose()); scene.remove(g); }
      groups.seats.clear(); for (const ch of groups.chairs.values()) scene.remove(ch); groups.chairs.clear(); fans.clear(); refixShadows();
      groups.discard.clear(); spreadG.clear(); drawGlow = false; setTurn("me");
      if (shake) { camera.position.copy(camBase); shake = null; }
      if (parked) parked.S._destroy();
      parked = { key: api._key, S: api };
    },
    // wirklich weg: auch den WebGL-Kontext freigeben – renderer.dispose() allein lässt ihn bestehen (Browser erlauben nur
    // ~16 Kontexte; der älteste – evtl. der laufende – ginge sonst verloren), und die Zeichenfläche leeren
    _destroy() { dead = true; renderer.dispose(); try { renderer.forceContextLoss(); } catch { } renderer.domElement.width = renderer.domElement.height = 0; },
    setPaused() { wake(); },                           // in Ruhe wird ohnehin nicht gezeichnet; nach der Pause ein frisches Bild
    _revive(h, o = {}) {
      host = h; onSlow = o.onSlow ?? null; onResize = o.onResize ?? null; onLost = o.onLost ?? null;
      halted = false; bad = 0; times.length = 0; watchFrom = performance.now() + 4000;
      // neue Partie: wieder mit voller Auflösung beginnen (eine Absenkung aus der letzten Partie galt nur dort)
      if (renderer.getPixelRatio() !== PR0) renderer.setPixelRatio(PR0); stage = 0;
      host.appendChild(renderer.domElement);
      ro = new ResizeObserver(resize); ro.observe(host); resize(); reshadow();
      last = performance.now(); clockAt = performance.now();
      startLoop();
    },
  };
  return api;
}
