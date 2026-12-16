// Die drei Schauplätze des Pokertischs: Hinterhof, Keller, Casino. Alles zur Laufzeit gezeichnet und gebaut (keine fremden Dateien).
// Jeder Raum liefert Licht und Farben (look), die Tischplatte (surf), Stühle (chair) und baut Wände, Möbel und Kram (build).
// Unbewegliches wird danach von der Szene zusammengefasst (bake) – viele kleine Teile kosten im Spiel deshalb fast nichts.
import * as THREE from "../vendor/three/three.min.js";
import { canvasTex, paint, noise, felt, rnd, pillow, contact, shade, rbox, clubChair, FLOOR, SURF } from "./scene3d.js";
// Formen, die im gekürzten three.js fehlen (vendor/three/BAU.txt), aus vorhandenen gebaut
const coneG = (r, h, n) => new THREE.CylinderGeometry(0, r, h, n);
const torusG = (R, r, t, n) => new THREE.LatheGeometry(Array.from({ length: t + 1 }, (_, i) => new THREE.Vector2(R + Math.cos(-i / t * Math.PI * 2) * r, Math.sin(i / t * Math.PI * 2) * r)), n).rotateX(Math.PI / 2);

const std = (color, roughness = .8, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...o });
const glow = (color, k = 1.6) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), toneMapped: false });
const cyl = (r1, r2, h, n = 20, open = false) => new THREE.CylinderGeometry(r1, r2, h, n, 1, open);
const lathe = (pts, n = 28) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n);
const put = (parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = m.receiveShadow = !mat.isMeshBasicMaterial; parent.add(m); return m; };
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const group = (parent, x, z, ry = 0, y = FLOOR) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; parent.add(g); return g; };
const rep = (t, x, y = x) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(x, y); return t; };
// Lichtschein als Bild (additiv): um Neonröhren, Lampen, auf nassem Boden
let haloTex = null;
const haloReady = () => { if (!haloTex) halo(new THREE.Group(), 0xffffff, 1, 1, 0, 0, 0); };
export function halo(parent, color, w, h, x, y, z, op = .6, flat = false) {
  haloTex ||= new THREE.CanvasTexture(paint(128, 128, (g, s) => { const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(.35, "rgba(255,255,255,.38)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, s, s); }));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: haloTex, color, transparent: true, opacity: op, depthWrite: false, blending: 2 /* AdditiveBlending */, toneMapped: false, fog: false }));
  if (flat) m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.renderOrder = 2; parent.add(m); return m;
}
// ---------- Lebendiger Raum: ctx.anim(fn) – fn(t, dt) läuft im sparsamen Takt der Szene (t in Sekunden) ----------
const wob = (t, s = 0) => .5 + .5 * (Math.sin(t * 7.3 + s) * .5 + Math.sin(t * 12.7 + s * 2.1) * .3 + Math.sin(t * 23.1 + s * 3.7) * .2);   // unruhig wie Feuer, 0…1
// Flamme: wird im Grafikchip berechnet (aufsteigendes Rauschen), das Bild dient nur als Träger der Koordinaten
const FIRE = `float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
uniform float uT; uniform float uS;`;
function flame(ctx, parent, w, h, x, y, z, seed = 0, ry = 0) {
  haloReady(); const u = { uT: { value: seed * 9 }, uS: { value: seed } }, m = new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, depthWrite: false, blending: 2 /* AdditiveBlending */, toneMapped: false, fog: false, side: THREE.DoubleSide });
  m.onBeforeCompile = s => { s.uniforms.uT = u.uT; s.uniforms.uS = u.uS; s.fragmentShader = s.fragmentShader.replace("void main() {", FIRE + "\nvoid main() {").replace("#include <map_fragment>", `
    vec2 q = vMapUv; float n = ns(vec2(q.x * 4. + uS * 7., q.y * 2.6 - uT * 1.9)) * .6 + ns(vec2(q.x * 9. + uS * 3., q.y * 5.5 - uT * 3.3)) * .4;
    float dx = abs(q.x - .5 + (n - .5) * .5 * q.y) * 2., f = (1. - dx * (1.15 + q.y * 1.1)) * 1.5 - q.y * 1.05 + (n - .5) * 1.1; f *= smoothstep(0., .1, q.y);
    vec3 c = mix(vec3(1., .16, .02), vec3(1., .55, .08), smoothstep(.05, .45, f)); c = mix(c, vec3(1., .93, .62), smoothstep(.45, 1., f)); diffuseColor = vec4(c, clamp(f * 1.35, 0., 1.));`); };
  m.customProgramCacheKey = () => "feuer"; const p = put(parent, new THREE.PlaneGeometry(w, h), m, x, y, z, 0, ry); p.renderOrder = 3; ctx.anim((t, dt) => { u.uT.value = (u.uT.value + dt) % 600; }); return p;
}
// Funken: steigen taumelnd auf und verglühen
function sparks(ctx, parent, n, x, y, z, w, h) {
  const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(.07, .07), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa040).multiplyScalar(2), transparent: true, depthWrite: false, blending: 2, toneMapped: false, fog: false }), n), m4 = new THREE.Matrix4(), P = Array.from({ length: n }, (_, i) => ({ k: i / n, x: rnd() - .5, s: .6 + rnd() * .7, v: .22 + rnd() * .3, w: rnd() * 9 }));
  m.position.set(x, y, z); m.renderOrder = 3; m.frustumCulled = false; parent.add(m);
  const step = (t, dt) => { P.forEach((p, i) => { p.k += dt * p.v; if (p.k > 1) { p.k -= 1; p.x = Math.random() - .5; } const s = p.s * (1 - p.k) * Math.min(1, p.k * 12); m4.makeScale(s, s, s).setPosition(p.x * w * (1 + p.k) + Math.sin(t * 2.4 + p.w) * .22 * p.k, p.k * h, 0); m.setMatrixAt(i, m4); }); m.instanceMatrix.needsUpdate = true; };
  step(0, 0); ctx.anim(step);
}
// Neonröhre, die ab und zu zuckt; light: Lampe, die mitgeht
function buzz(ctx, g, light, every = 7) { const ms = g.children.map(m => [m.material, m.material.opacity]); let next = 3 + rnd() * every, end = 0;
  ctx.anim(t => { if (t > next) { end = t + .25 + Math.random() * .5; next = end + every * (.6 + Math.random()); } const k = t < end ? (Math.sin(t * 61) + Math.sin(t * 37) > .1 ? .25 : 1) : 1; ms.forEach(([m, o]) => { m.opacity = o * k; }); if (light) light.userData.f = .3 + .7 * k; }); }
// Neonschrift: Röhren mit hellem Kern als Bild, dahinter ein Schein
function neon(ctx, parent, text, color, w, h, x, y, z, ry = 0, font = "700 150px Fredoka, system-ui, sans-serif") {
  const g0 = group(parent, x, z, ry, y), t = canvasTex(paint(768, Math.round(768 * h / w), (g, W, H) => {
    g.font = font; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
    g.shadowColor = color; g.strokeStyle = color; for (const [b, l] of [[46, 12], [22, 11]]) { g.shadowBlur = b; g.lineWidth = l; g.strokeText(text, W / 2, H / 2); }
    g.shadowBlur = 6; g.strokeStyle = "#fff"; g.lineWidth = 4.5; g.strokeText(text, W / 2, H / 2); }), ctx.renderer);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, fog: false })); m.renderOrder = 3; g0.add(m);
  halo(g0, color, w * 1.7, h * 3, 0, 0, -.1, .4); return g0;
}
const bottle = (parent, x, y, z, col, s = 1) => { const m = std(col, .18, { envMapIntensity: 1.6 });
  put(parent, lathe([[0, 0], [.2, 0], [.22, .05], [.22, .72], [.16, .88], [.075, 1], [.07, 1.28], [.09, 1.3], [.09, 1.38], [0, 1.38]], 16), m, x, y, z).scale.setScalar(s); };

// ---------- Flächen ----------
const bricks = (base, mortar, vary, n = 9) => paint(1024, 1024, (g, w, h) => {
  g.fillStyle = mortar; g.fillRect(0, 0, w, h); const rows = 16, rh = h / rows, bw = w / 8;
  for (let r = 0; r < rows; r++) for (let i = -1; i < 9; i++) { const x = i * bw + (r % 2 ? bw / 2 : 0), [a, b, c] = base, d = (rnd() - .5) * vary;
    g.fillStyle = `hsl(${a + (rnd() - .5) * 8} ${b}% ${Math.max(4, c + d)}%)`; g.beginPath(); g.roundRect(x + 3, r * rh + 3, bw - 6, rh - 6, 5); g.fill();
    g.fillStyle = "rgba(255,255,255,.05)"; g.fillRect(x + 5, r * rh + 4, bw - 10, 4); g.fillStyle = "rgba(0,0,0,.2)"; g.fillRect(x + 5, r * rh + rh - 9, bw - 10, 5); }
  for (let k = 0; k < n; k++) { const x = rnd() * w, y = rnd() * h, r = 60 + rnd() * 160, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, "rgba(0,0,0,.35)"); q.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  noise(g, w, h, 40000, .16, v => v > .5 ? "#fff" : "#000"); });
const concrete = (col, stains = 14) => paint(1024, 1024, (g, w, h) => {
  g.fillStyle = col; g.fillRect(0, 0, w, h);
  for (let k = 0; k < stains; k++) { const x = rnd() * w, y = rnd() * h, r = 40 + rnd() * 190, q = g.createRadialGradient(x, y, 0, x, y, r), d = rnd() > .4; q.addColorStop(0, d ? "rgba(0,0,0,.28)" : "rgba(255,255,255,.1)"); q.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  g.lineCap = "round"; for (let k = 0; k < 7; k++) { let x = rnd() * w, y = rnd() * h, a = rnd() * 7; g.strokeStyle = "rgba(0,0,0,.4)"; g.lineWidth = 1.5 + rnd() * 1.5; g.beginPath(); g.moveTo(x, y); for (let i = 0; i < 12; i++) { a += (rnd() - .5) * 1.1; x += Math.cos(a) * 24; y += Math.sin(a) * 24; g.lineTo(x, y); } g.stroke(); }
  noise(g, w, h, 60000, .22, v => v > .55 ? "#fff" : "#000"); });
// Filz mit Setzlinie; worn: Brandflecken, Glasränder, blank gescheuerte Stellen
const feltTop = (c0, c1, c2, line, worn = 0) => paint(1024, 1024, (g, w, h) => {
  const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); r.addColorStop(0, c0); r.addColorStop(.7, c1); r.addColorStop(1, c2); g.fillStyle = r; g.fillRect(0, 0, w, h);
  noise(g, w, h, 40000, .12, v => v > .5 ? "#fff" : "#000"); felt(g, w, h, "rgba(255,255,255,.07)", "rgba(0,0,0,.13)");
  g.strokeStyle = line; g.lineWidth = w * .004; g.beginPath(); g.arc(w / 2, h / 2, w * .385, 0, 7); g.stroke(); g.lineWidth = w * .0016; g.beginPath(); g.arc(w / 2, h / 2, w * .375, 0, 7); g.stroke();
  for (let k = 0; k < worn; k++) { const a = rnd() * 7, d = (.12 + rnd() * .33) * w, x = w / 2 + Math.cos(a) * d, y = h / 2 + Math.sin(a) * d, t = k % 3;
    if (t === 0) { const q = g.createRadialGradient(x, y, 0, x, y, 9); q.addColorStop(0, "rgba(15,8,4,.9)"); q.addColorStop(.6, "rgba(40,22,10,.55)"); q.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = q; g.fillRect(x - 10, y - 10, 20, 20); }
    else if (t === 1) { g.strokeStyle = "rgba(20,12,4,.28)"; g.lineWidth = 4; g.beginPath(); g.ellipse(x, y, 22, 30, 0, rnd() * 3, 5.6); g.stroke(); }
    else { const q = g.createRadialGradient(x, y, 0, x, y, 80); q.addColorStop(0, "rgba(220,220,170,.12)"); q.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = q; g.fillRect(x - 80, y - 80, 160, 160); } } });
// Platte im Hinterhof: alte Kabeltrommel aus rohen Brettern mit eingebrannten und geritzten Zeichen
const plankTop = () => { const c = SURF.wiese(), g = c.getContext("2d"), w = c.width; g.fillStyle = "rgba(38,22,14,.5)"; g.fillRect(0, 0, w, w);
  for (let k = 0; k < 9; k++) { const a = rnd() * 7, d = rnd() * w * .42, x = w / 2 + Math.cos(a) * d, y = w / 2 + Math.sin(a) * d; g.strokeStyle = "rgba(14,7,2,.35)"; g.lineWidth = 5; g.beginPath(); g.ellipse(x, y, 20, 28, 0, 0, 5 + rnd()); g.stroke(); }
  g.strokeStyle = "rgba(235,205,160,.35)"; g.lineWidth = 3; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(w * .14 + i * 9, w * .5); g.lineTo(w * .14 + i * 9 + 2, w * .55); g.stroke(); } g.beginPath(); g.moveTo(w * .13, w * .545); g.lineTo(w * .185, w * .505); g.stroke();
  g.strokeStyle = "rgba(255,220,170,.28)"; g.lineWidth = w * .004; g.beginPath(); g.arc(w / 2, w / 2, w * .385, 0, 7); g.stroke();
  return c; };
// Wand: ebene Fläche, dunkler zum Boden und nach oben
const wall = (ctx, mat, len, h, x, z, ry) => { const g = group(ctx.room, x, z, ry), m = put(g, new THREE.PlaneGeometry(len, h), mat, 0, h / 2, 0); m.castShadow = false;
  const a = shade(g, len, 2.4, .6); a.position.set(0, 1.2, .03); const b = shade(g, len, h * .62, .75, true); b.position.set(0, h * .69, .03); const f = shade(g, len, 3, .55); f.rotation.set(-Math.PI / 2, 0, Math.PI); f.position.set(0, .04, 1.5); return g; };

// ---------- Kram auf dem Tisch ----------
function glass(g, x, z, col = 0xc87a1e) { // Tumbler mit Drink: Glas als halbdurchsichtige Hülle
  const G = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: .26, roughness: .05, clearcoat: 1, depthWrite: false });
  put(g, cyl(.27, .24, .52, 20, true), G, x, .27, z).castShadow = false; put(g, cyl(.235, .22, .24, 20), std(col, .1, { emissive: col, emissiveIntensity: .28 }), x, .14, z);
  put(g, box(.17, .17, .17), G, x + .04, .26, z, .4, .5, .2).castShadow = false; contact(g, x, .012, z, .95, .95, .5); }
function ashtray(g, x, z, cigar = true) {
  put(g, lathe([[0, .04], [.26, .04], [.32, .16], [.4, .16], [.42, 0], [0, 0]], 24), std(0x2c2f36, .25, { metalness: .4 }), x, 0, z); contact(g, x, .012, z, 1.2, 1.2, .5);
  for (let i = 0; i < 4; i++) put(g, cyl(.022, .022, .16, 8), std(i % 2 ? 0xe9dfc8 : 0xc98a4a), x + (rnd() - .5) * .3, .07, z + (rnd() - .5) * .3, Math.PI / 2, 0, rnd() * 3);
  if (cigar) { put(g, cyl(.05, .042, .72, 12), std(0x5a3216, .85), x + .3, .2, z - .05, 0, .3, Math.PI / 2 - .12); put(g, cyl(.052, .05, .09, 12), std(0x8d8d8d, .95), x - .07, .245, z + .05, 0, .3, Math.PI / 2 - .12);
    put(g, new THREE.SphereGeometry(.045, 10, 8), glow(0xff5a1a, 2), x - .115, .25, z + .06); } }
function cash(g, x, z, n = 3, ry = .3) { for (let i = 0; i < n; i++) { const b = group(g, x + (rnd() - .5) * .1, z + (rnd() - .5) * .1, ry + (rnd() - .5) * .4, .05 + i * .1);
  put(b, box(.95, .09, .44), std(0x7fa07a, .9)); put(b, box(.2, .096, .446), std(0xe8dcc0, .9)); } }

// ---------- Stühle ----------
const woodChair = (seat = 0x6a4326) => () => { const c = new THREE.Group(), w = std(seat, .7), d = std(0x2f1d12, .8);
  for (const [x, z, h] of [[-1.1, 1, 2.5], [1.1, 1, 2.5], [-1.1, -1.1, 6], [1.1, -1.1, 6]]) put(c, cyl(.13, .1, h, 10), d, x, h / 2, z);
  const s = rbox(2.8, .28, 2.6, .1, w); s.position.set(0, 2.6, 0); c.add(s);
  for (let i = 0; i < 3; i++) { const b = rbox(2.3, .55, .16, .07, w); b.position.set(0, 3.9 + i * .85, -1.1); b.rotation.z = (rnd() - .5) * .03; c.add(b); }
  contact(c, 0, .08, 0, 4, 4, .6); c.scale.setScalar(1.12); return c; };
const club = (color, feet, rough = .42, coat = .35) => () => { const c = new THREE.Color(color);
  return clubChair({ velvet: new THREE.MeshPhysicalMaterial({ color, roughness: rough, clearcoat: coat, clearcoatRoughness: .5, sheen: .6, sheenRoughness: .5, sheenColor: c.clone().lerp(new THREE.Color(0xffffff), .3) }),
    velvetDark: std(c.clone().multiplyScalar(.55), .6), footMat: std(feet, .3, { metalness: feet === 0x3a2416 ? 0 : .8 }) }); };

// ---------- Hinterhof ----------
async function hof(ctx) {
  const { room, renderer, pause } = ctx, T = c => canvasTex(c, renderer);
  // nasser Asphalt: Pfützen sind glatter (spiegeln) als der Rest
  const pud = []; for (let i = 0; i < 9; i++) pud.push([rnd() * 1024, rnd() * 1024, 50 + rnd() * 120]);
  const asph = paint(1024, 1024, (g, w, h) => { g.drawImage(concrete("#34363d", 20), 0, 0); for (const [x, y, r] of pud) { g.fillStyle = "rgba(8,10,18,.62)"; g.beginPath(); g.ellipse(x, y, r, r * .6, .3, 0, 7); g.fill(); } });
  const rough = new THREE.CanvasTexture(paint(512, 512, (g, w) => { g.fillStyle = "#e8e8e8"; g.fillRect(0, 0, w, w); g.filter = "blur(3px)"; g.fillStyle = "#1c1c1c"; for (const [x, y, r] of pud) { g.beginPath(); g.ellipse(x / 2, y / 2, r / 2, r * .3, .3, 0, 7); g.fill(); } }));
  put(room, new THREE.PlaneGeometry(70, 60), new THREE.MeshStandardMaterial({ map: rep(T(asph), 4.5), roughnessMap: rep(rough, 4.5), roughness: 1, envMapIntensity: 1.3 }), 0, FLOOR, 0, -Math.PI / 2).castShadow = false;
  await pause();
  const bt = T(bricks([12, 38, 25], "#1b1613", 10)), bm = (x, y) => { const t = bt.clone(); rep(t, x, y); t.needsUpdate = true; return new THREE.MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: 2.2, roughness: .95 }); };
  const back = wall(ctx, bm(4.4, 1.6), 44, 16, 0, -12.5, 0), left = wall(ctx, bm(3, 1.6), 30, 16, -16.5, 1, Math.PI / 2), right = wall(ctx, bm(3, 1.6), 30, 16, 16.5, 1, -Math.PI / 2);
  // Graffiti: die vier Winkel des Spiels, gesprüht und verlaufen
  const gr = T(paint(512, 512, (g, w) => { g.lineCap = g.lineJoin = "round"; ["#ff3d6e", "#ffb52e", "#2fd07c", "#4aa3ff"].forEach((c, i) => { g.strokeStyle = c; g.shadowColor = c; g.shadowBlur = 16; g.lineWidth = 34; const y = 110 + i * 84; g.beginPath(); g.moveTo(120, y); g.lineTo(256, y + 62); g.lineTo(392, y); g.stroke(); g.lineWidth = 5; for (let k = 0; k < 3; k++) { const x = 140 + rnd() * 230; g.beginPath(); g.moveTo(x, y + 40); g.lineTo(x, y + 70 + rnd() * 70); g.stroke(); } }); }));
  const gm = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6), new THREE.MeshStandardMaterial({ map: gr, transparent: true, opacity: .85, roughness: 1, depthWrite: false })); gm.position.set(-13.4, 4, .06); gm.rotation.z = .07; gm.renderOrder = 1; back.add(gm);
  await pause();
  // Hintertür mit Lampe und Neonschrift
  const steel = std(0x3b4650, .5, { metalness: .5 }), dark = std(0x15171b, .7), rust = std(0x7a4426, .85);
  const door = group(back, -2.2, 0, 0, 0); put(door, box(4, 7, .3), dark, 0, 3.5, .1); put(door, box(3.4, 6.5, .2), steel, 0, 3.25, .3); put(door, box(1.1, .5, .1), glow(0xffc46a, 1.2), 0, 5.2, .42); for (const x of [-.3, 0, .3]) put(door, box(.06, .5, .04), dark, x, 5.2, .5);
  put(door, cyl(.08, .08, .5, 10), rust, 1.25, 3.1, .55); put(door, box(4.6, .35, 1.5), std(0x55585f, .9), 0, .17, .9);
  const barN = neon(ctx, back, "BAR", "#ff3d8b", 5.2, 2.2, 4.6, 5.7, .5); halo(room, 0xff3d8b, 13, 8, 4.6, FLOOR + .05, -7.6, .3, true);
  // Feuertreppe rechts
  const fe = group(back, 12, 0, 0, 0); for (const y of [4.6]) { put(fe, box(6, .16, 2.2), dark, 0, y, 1.1); for (let x = -3; x <= 3; x += .5) put(fe, cyl(.035, .035, 1.6, 6), dark, x, y + .8, 2.15); put(fe, cyl(.05, .05, 6, 6), dark, 0, y + 1.6, 2.15, 0, 0, Math.PI / 2); }
  for (const x of [-2.6, -1.6]) put(fe, cyl(.05, .05, 4.7, 8), dark, x, 2.4, 2.1); for (let y = .6; y < 4.6; y += .55) put(fe, cyl(.04, .04, 1, 8), dark, -2.1, y, 2.1, 0, 0, Math.PI / 2);
  // Müllcontainer, Säcke, Katze
  const dump = group(room, -9.6, -10, .12), green = std(0x23563f, .6, { metalness: .2 }); const db = rbox(5.4, 3.1, 2.6, .12, green); db.position.y = 2; dump.add(db); for (let x = -2.2; x <= 2.3; x += .88) put(dump, box(.16, 2.7, .12), std(0x1b4431, .6), x, 1.95, 1.36);
  put(dump, box(5.6, .18, 2.9), std(0x18191d, .7), 0, 3.66, -.1, -.06); for (const x of [-2, 2]) put(dump, cyl(.3, .3, .25, 16), dark, x, .3, 1, 0, 0, Math.PI / 2); contact(dump, 0, .07, .3, 7.6, 5, .7);
  const bag = new THREE.MeshPhysicalMaterial({ color: 0x14161c, roughness: .35, clearcoat: .6 }); for (const [x, z, s] of [[-5.6, -10.2, 1], [-4.9, -9.2, .8], [-13.6, -8.6, 1.1]]) { const b = pillow(2 * s, 1.7 * s, 1.8 * s, bag, .8, .7, .8); b.position.set(x, FLOOR + .8 * s, z); room.add(b); put(room, coneG(.22, .5, 8), bag, x, FLOOR + 1.75 * s, z); contact(room, x, FLOOR + .06, z, 3 * s, 2.6 * s, .6); }
  const cat = group(dump, 1.3, .2, -.35, 3.75), fur = std(0x0d0d11, .9); const cb = pillow(.8, 1.05, .95, fur, .9, .8, .9); cb.position.y = .5; cat.add(cb); put(cat, new THREE.SphereGeometry(.34, 16, 12), fur, 0, 1.22, .22); for (const s of [-1, 1]) { put(cat, coneG(.13, .3, 6), fur, s * .2, 1.56, .2, 0, 0, -s * .2); { const eye = put(cat, new THREE.SphereGeometry(.055, 10, 8), glow(0xffe45c, 1.5), s * .13, 1.26, .54); eye.renderOrder = 1; ctx.anim(t => { const b = t % 5.3; eye.scale.y = b < .14 || b > .4 && b < .5 ? .1 : 1; }); } }
  const tail = put(cat, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0, 0], [.5, -.02, .2], [.65, .18, .7], [.45, .43, .9]].map(p => new THREE.Vector3(...p))), 16, .07, 8), fur, .3, .12, -.2); tail.renderOrder = 1; ctx.anim(t => { tail.rotation.y = Math.sin(t * 1.3) * .28 * (Math.sin(t * .31) > -.2 ? 1 : .15); });
  await pause();
  // Brennende Tonne: Feuerschein von rechts
  const ton = group(room, 11.2, -8.4), tm = std(0x5a3a26, .75, { metalness: .4 }); put(ton, cyl(1.05, 1.05, 3.1, 28, true), new THREE.MeshStandardMaterial({ color: 0x5a3a26, roughness: .75, metalness: .4, side: THREE.DoubleSide }), 0, 1.55, 0); for (const y of [.1, 1.1, 2.1, 3.05]) put(ton, torusG(1.07, .06, 8, 32), tm, 0, y, 0, Math.PI / 2);
  for (let i = 0; i < 6; i++) put(ton, cyl(.09, .07, 2, 8), std(0x2a1a10), (rnd() - .5) * 1, 2.9, (rnd() - .5) * 1, (rnd() - .5) * .8, 0, (rnd() - .5) * .8); contact(ton, 0, .06, 0, 4, 4, .6);
  const glowA = halo(room, 0xff8a2a, 9, 7, 11.2, FLOOR + 3.6, -8.2, .5), glowB = halo(room, 0xff7a1e, 12, 9, 10.8, FLOOR + .06, -7, .34, true); flame(ctx, ton, 2.7, 4.2, 0, 4.7, .25, .3, -.75); flame(ctx, ton, 2.1, 3.1, .15, 4.2, .55, 1.7, -.75); sparks(ctx, ton, 18, 0, 3.6, .4, 1.3, 5.5);
  const fire = new THREE.PointLight(0xff7a24, 150, 22, 1.9); fire.position.set(10.6, FLOOR + 4.6, -7.4); ctx.light(fire); const px = fire.position.x; ctx.anim(t => { const k = wob(t); fire.userData.f = .72 + k * .5; fire.position.x = px + (wob(t, 4) - .5) * .5; glowA.material.opacity = .38 + k * .2; glowB.material.opacity = .24 + k * .18; });
  const pink = new THREE.PointLight(0xff3d8b, 70, 18, 1.9); pink.position.set(3.6, 1.6, -10.6); ctx.light(pink); buzz(ctx, barN, pink);
  // Lichterkette: durchhängendes Kabel mit warmen Birnen
  const a = new THREE.Vector3(-16, 4.4, -9), b = new THREE.Vector3(16, 4.2, -10), pts = []; for (let i = 0; i <= 26; i++) { const k = i / 26, p = a.clone().lerp(b, k); p.y -= Math.sin(k * Math.PI * 2) ** 2 * 1.5; pts.push(p); }
  const wire = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 90, .035, 5), dark); room.add(wire);
  const bulb = glow(0xffd9a0, 1.7); pts.forEach((p, i) => { if (i % 2) { put(room, new THREE.SphereGeometry(.15, 12, 10), bulb, p.x, p.y - .2, p.z); halo(room, 0xffb860, 1.7, 1.7, p.x, p.y - .2, p.z + .1, .55); } });
  // erleuchtete Fenster mit Schatten dahinter, Kisten
  for (const [g, x, y, who] of [[back, -8.6, 7.2, 1], [left, -2, 5.6, 0], [right, 3, 5.6, 1]]) { put(g, box(3.2, 3.4, .3), dark, x, y, .1); const win = T(paint(256, 256, (q, w) => { q.fillStyle = "#f2b65a"; q.fillRect(0, 0, w, w); q.fillStyle = "rgba(40,16,8,.85)"; if (who) { q.beginPath(); q.arc(130, 120, 34, 0, 7); q.fill(); q.fillRect(84, 88, 92, 12); q.fillRect(102, 58, 56, 34); q.beginPath(); q.ellipse(130, 250, 78, 92, 0, 0, 7); q.fill(); } q.fillStyle = "rgba(60,26,8,.5)"; for (let i = 0; i < w; i += 22) q.fillRect(0, i, w, 7); })); put(g, new THREE.PlaneGeometry(2.8, 3), new THREE.MeshBasicMaterial({ map: win }), x, y, .27); put(g, box(.12, 3, .08), dark, x, y, .31); }
  const crate = std(0x6b4a2b, .9), slat = std(0x8a6238, .9); for (const [x, y, z, r] of [[8, 0, -11, .2], [7.9, 2.05, -11, -.15], [14.2, 0, -3.6, .4], [-14.6, 0, -2.6, -.3]]) { const c = group(room, x, z, r, FLOOR + y); put(c, box(2, 2, 2), crate, 0, 1, 0); for (const h of [.25, 1, 1.75]) put(c, box(2.12, .36, 2.12), slat, 0, h, 0); contact(c, 0, .06, 0, 3.4, 3.4, .55); }
}

// ---------- Keller ----------
async function keller(ctx) {
  const { room, renderer, pause } = ctx, T = c => canvasTex(c, renderer);
  put(room, new THREE.PlaneGeometry(70, 60), std(0xffffff, .88, { map: rep(T(concrete("#5c5346", 22)), 4) }), 0, FLOOR, 0, -Math.PI / 2).castShadow = false;
  // abgetretener Teppich
  const rug = T(paint(1024, 768, (g, w, h) => { g.fillStyle = "#5a1f22"; g.fillRect(0, 0, w, h); for (const [m, l, c] of [[26, 16, "#b98a4a"], [56, 30, "#23304a"], [84, 6, "#b98a4a"]]) { g.strokeStyle = c; g.lineWidth = l; g.strokeRect(m, m, w - 2 * m, h - 2 * m); }
    for (let y = 130; y < h - 110; y += 64) for (let x = 130; x < w - 110; x += 64) { g.fillStyle = (x + y) / 64 % 2 < 1 ? "#7c3030" : "#3e1519"; g.beginPath(); g.moveTo(x, y - 24); g.lineTo(x + 24, y); g.lineTo(x, y + 24); g.lineTo(x - 24, y); g.fill(); } noise(g, w, h, 60000, .25, v => v > .6 ? "#d8c8a8" : "#000"); }));
  put(room, box(27, .08, 20), std(0xffffff, 1, { map: rug }), 0, FLOOR + .05, -1.5).castShadow = false; await pause();
  const bt = T(bricks([34, 14, 37], "#4a4238", 9, 16)), bm = (x, y) => { const t = bt.clone(); rep(t, x, y); t.needsUpdate = true; return new THREE.MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: 2, roughness: .95 }); };
  const back = wall(ctx, bm(4, 1.5), 40, 14, 0, -12, 0); wall(ctx, bm(3, 1.5), 30, 14, -15.5, 1, Math.PI / 2); wall(ctx, bm(3, 1.5), 30, 14, 15.5, 1, -Math.PI / 2); await pause();
  // Rohre mit Ventil
  const cop = std(0xa8603a, .35, { metalness: .75 }), iron = std(0x4a4d52, .5, { metalness: .6 }), dark = std(0x1a1714, .8), red = std(0xb3261e, .5);
  for (const [y, r, m] of [[5.7, .24, iron], [6.4, .14, cop], [5.05, .1, cop]]) { put(back, cyl(r, r, 40, 14), m, 0, y, .6, 0, 0, Math.PI / 2); for (let x = -18; x <= 18; x += 6) put(back, cyl(r * 1.35, r * 1.35, .35, 14), m, x, y, .6, 0, 0, Math.PI / 2); }
  put(back, cyl(.2, .2, 5.6, 14), iron, -6.2, 2.8, .6); put(back, torusG(.5, .09, 10, 28), red, -6.2, 3.1, 1.1); for (const a of [0, 1.05, 2.1]) put(back, cyl(.05, .05, 1, 8), red, -6.2, 3.1, 1.1, 0, 0, a);
  // Regal mit Flaschen und Kisten
  const shelf = group(room, 7.4, -11), wood = std(0x4a2f1b, .8); for (const x of [-3.2, 3.2]) put(shelf, box(.22, 8, 1.4), wood, x, 4, 0); const cols = [0x2f6b3a, 0x7a3b12, 0x9a1f24, 0xd8c690, 0x20364f, 0xb3701c];
  for (let s = 0; s < 4; s++) { const y = .5 + s * 2; put(shelf, box(6.5, .16, 1.5), wood, 0, y, 0); let x = -2.8; while (x < 2.9) { if (rnd() < .2) { const w = .8 + rnd() * .5; put(shelf, box(w, .75 + rnd() * .5, 1), std(0x9a7444, .95), x + w / 2, y + .5, 0); x += w + .15; } else { bottle(shelf, x + .22, y + .08, (rnd() - .5) * .5, cols[Math.floor(rnd() * 6)], .9 + rnd() * .2); x += .5 + rnd() * .12; } } } contact(shelf, 0, .06, .3, 8, 3.2, .6);
  await pause();
  // Tresor mit offener Tür: Geldbündel und Goldbarren
  const safe = group(room, -2.6, -10.7, .06), gun = std(0x2e3a36, .45, { metalness: .5 }), gold = std(0xe2b23c, .25, { metalness: .9 }); for (const [w, h, d, x, y, z] of [[3.6, .3, 2.6, 0, .4, 0], [3.6, .3, 2.6, 0, 4, 0], [.3, 3.6, 2.6, -1.65, 2.2, 0], [.3, 3.6, 2.6, 1.65, 2.2, 0], [3.4, 3.6, .2, 0, 2.2, -1.2]]) put(safe, box(w, h, d), gun, x, y, z); put(safe, box(3, .1, 2.2), iron, 0, 2.2, 0);
  for (let i = 0; i < 5; i++) for (let k = 0; k < 3 - (i > 2); k++) put(safe, box(.55, .22, 1), std(k % 2 ? 0x7f9f78 : 0x6d8f68, .9), -1.15 + i * .58, .68 + k * .24, .4 + (rnd() - .5) * .15); for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) put(safe, box(.5, .22, .9), gold, -.95 + i * .6, 2.38 + k * .24, .5);
  const sd = group(safe, 1.8, 1.3, 1.95, 2.2); put(sd, box(3.5, 3.7, .35), gun, -1.75, 0, 0); put(sd, torusG(.5, .08, 10, 28), gold, -1.75, 0, -.3); put(sd, cyl(.3, .3, .2, 20), iron, -.8, .6, -.25, Math.PI / 2); halo(room, 0xffcf5a, 4.5, 4, -2.6, FLOOR + 2, -9.2, .22); contact(safe, 0, .06, .4, 5.6, 4.6, .6);
  // Heizkessel, Waschmaschine, Dartscheibe, Steckbrief
  const boil = group(room, -11.6, -9.6); put(boil, cyl(1.6, 1.6, 6.4, 30), std(0x7d3f2a, .5, { metalness: .35 }), 0, 3.7, 0); for (const y of [.8, 3.4, 6.4]) put(boil, torusG(1.62, .09, 8, 36), iron, 0, y, 0, Math.PI / 2); put(boil, box(1.3, 1, .3), dark, 0, 2, 1.55); put(boil, box(.9, .5, .1), std(0x200a04), 0, 2, 1.7); flame(ctx, boil, .95, .8, 0, 2.08, 1.765, .6); for (const x of [-.25, 0, .25]) put(boil, box(.06, .55, .06), dark, x, 2, 1.78); put(boil, cyl(.3, .3, .12, 20), std(0xf2ead6), .1, 4.6, 1.62, Math.PI / 2); contact(boil, 0, .06, 0, 5.4, 5.4, .6); const ofen = halo(room, 0xff7a2a, 4, 3, -11.6, FLOOR + 2, -7.7, .4);
  const wash = group(room, -13.2, -3.6, Math.PI / 2 - .1), white = std(0xcfcabd, .4); const wb = rbox(2.8, 3.6, 2.6, .14, white); wb.position.y = 1.8; wash.add(wb); put(wash, torusG(.85, .14, 12, 32), iron, 0, 1.7, 1.32); put(wash, cyl(.78, .78, .1, 30), std(0x10161c, .1), 0, 1.7, 1.32, Math.PI / 2); contact(wash, 0, .06, 0, 4.6, 4.4, .6);
  const dart = T(paint(512, 512, (g, w) => { const c = w / 2; for (const [r, A, B] of [[250, "#111", "#111"], [215, "#1a7a3c", "#c22a2a"], [200, "#191919", "#efe3c4"], [132, "#1a7a3c", "#c22a2a"], [118, "#191919", "#efe3c4"]]) for (let i = 0; i < 20; i++) { g.fillStyle = i % 2 ? A : B; g.beginPath(); g.moveTo(c, c); g.arc(c, c, r, (i - .5) * Math.PI / 10, (i + .5) * Math.PI / 10); g.fill(); } g.fillStyle = "#1a7a3c"; g.beginPath(); g.arc(c, c, 24, 0, 7); g.fill(); g.fillStyle = "#c22a2a"; g.beginPath(); g.arc(c, c, 11, 0, 7); g.fill(); }));
  put(back, cyl(1.35, 1.35, .25, 40), dark, 1.6, 3.4, .25, Math.PI / 2); put(back, new THREE.CircleGeometry(1.3, 40), std(0xffffff, .9, { map: dart }), 1.6, 3.4, .4); for (const [x, y] of [[.3, .2], [-.12, .5], [.5, -.3]]) { put(back, coneG(.12, .4, 6), red, 1.6 + x, 3.4 + y, .95, Math.PI / 2); put(back, cyl(.03, .03, .5, 6), iron, 1.6 + x, 3.4 + y, .65, Math.PI / 2); }
  const want = T(paint(256, 340, (g, w, h) => { g.fillStyle = "#dcc594"; g.fillRect(0, 0, w, h); g.fillStyle = "#3a2410"; g.textAlign = "center"; g.font = "700 46px Fredoka, sans-serif"; g.fillText("WANTED", w / 2, 54); g.strokeStyle = "#3a2410"; g.lineWidth = 5; g.strokeRect(44, 74, w - 88, 168); g.beginPath(); g.arc(w / 2, 162, 38, 0, 7); g.fill(); g.fillRect(w / 2 - 62, 122, 124, 11); g.fillRect(w / 2 - 34, 88, 68, 38); g.beginPath(); g.ellipse(w / 2, 240, 58, 34, 0, Math.PI, 0); g.fill(); g.font = "700 34px Fredoka, sans-serif"; g.fillText("50.000", w / 2, 292); noise(g, w, h, 9000, .2, v => v > .5 ? "#fff" : "#000"); }));
  put(back, new THREE.PlaneGeometry(1.7, 2.25), std(0xffffff, 1, { map: want }), -8.6, 3.6, .1, 0, 0, -.06);
  const bierN = neon(ctx, back, "BIER", "#5ad1ff", 3.6, 1.6, 12.6, 4.3, .6); const cold = new THREE.PointLight(0x58c8ff, 42, 15, 1.9); cold.position.set(11.8, .5, -9.6); ctx.light(cold); buzz(ctx, bierN, cold, 11);
  const warm = new THREE.PointLight(0xff8a3a, 46, 15, 1.9); warm.position.set(-10.6, FLOOR + 3, -6.6); ctx.light(warm); ctx.anim(t => { const k = wob(t * .8, 2); warm.userData.f = .7 + k * .55; ofen.material.opacity = .28 + k * .24; });
  // Ratte: huscht ab und zu über den Tresor, hält an, schnuppert und verschwindet dahinter
  const rat = new THREE.Group(), rf = std(0x4a4440, .9), rb = pillow(.95, .42, .42, rf, .9, .8, .9); rb.position.y = .2; rat.add(rb); put(rat, coneG(.15, .42, 10), rf, .55, .22, 0, 0, 0, -Math.PI / 2); for (const s of [-1, 1]) { put(rat, new THREE.SphereGeometry(.1, 10, 8), std(0x8a6a64, .9), .34, .42, s * .12); put(rat, new THREE.SphereGeometry(.03, 8, 6), glow(0xff5040, 1.6), .58, .28, s * .09); }
  put(rat, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-.4, .14, 0], [-.8, .08, .1], [-1.2, .12, -.06]].map(p => new THREE.Vector3(...p))), 12, .03, 6), std(0x9a7068, .9)); rat.traverse(o => { if (o.isMesh) o.renderOrder = 1; }); const ry0 = FLOOR + 4.15; rat.position.set(0, -60, 0); room.add(rat); let r0 = 6, dir = 1;
  ctx.anim(t => { const k = (t - r0) / 3.4; if (k > 1) { r0 = t + 14 + Math.random() * 16; dir = -dir; } if (k < 0 || k > 1) { if (rat.position.y > -50) rat.position.y = -60; return; } const x = k < .4 ? k / .4 * .5 : k < .66 ? .5 : .5 + (k - .66) / .34 * .5, rest = k >= .4 && k < .66, e = Math.min(1, k * 14, (1 - k) * 14); rat.position.set(-2.6 + dir * (x - .5) * 3.1, ry0 - (1 - e) * .7 + (rest ? Math.abs(Math.sin(t * 9)) * .03 : Math.abs(Math.sin(t * 22)) * .06), -10.9 - (1 - e) * .6); rat.rotation.set(0, dir > 0 ? 0 : Math.PI, rest ? .22 : 0); });
  // Fässer vorn rechts
  for (const [x, z] of [[13, -5.4], [13.6, -2.4]]) { const f = group(room, x, z), w = std(0x7a4c28, .7); put(f, lathe([[0, 0], [.95, 0], [1.2, 1.5], [.95, 3], [0, 3]], 26), w, 0, 0, 0); for (const [y, r] of [[.35, 1.04], [1, 1.18], [2, 1.18], [2.65, 1.04]]) put(f, torusG(r, .06, 6, 30), iron, 0, y, 0, Math.PI / 2); contact(f, 0, .06, 0, 3.8, 3.8, .6); }
}

// ---------- Casino ----------
async function casino(ctx) {
  const { room, renderer, pause } = ctx, T = c => canvasTex(c, renderer);
  // Teppich: goldene Fächer auf Bordeaux
  const carpet = T(paint(1024, 1024, (g, w, h) => { g.fillStyle = "#4d0d1c"; g.fillRect(0, 0, w, h); const s = 128; for (let r = -1; r < 18; r++) for (let i = -1; i < 9; i++) { const x = i * s + (r % 2 ? s / 2 : 0), y = r * s / 2; for (const [k, c] of [[1, "#c9973f"], [.93, r % 2 ? "#5e1122" : "#3b0815"], [.66, "#c9973f"], [.6, r % 2 ? "#3b0815" : "#6e1629"], [.3, "#e2b558"], [.22, "#4d0d1c"]]) { g.fillStyle = c; g.beginPath(); g.arc(x + s / 2, y + s, s / 2 * k, Math.PI, 0); g.fill(); } } noise(g, w, h, 60000, .2, v => v > .5 ? "#fff" : "#000"); }));
  put(room, new THREE.PlaneGeometry(70, 60), std(0xffffff, 1, { map: rep(carpet, 5) }), 0, FLOOR, 0, -Math.PI / 2).castShadow = false; await pause();
  const gold = std(0xe0ac45, .24, { metalness: .92, envMapIntensity: 1.8 }), marble = new THREE.MeshPhysicalMaterial({ map: T(paint(512, 512, (g, w, h) => { g.fillStyle = "#16161c"; g.fillRect(0, 0, w, h); g.lineCap = "round"; for (let k = 0; k < 26; k++) { let x = rnd() * w, y = rnd() * h, a = rnd() * 7; g.strokeStyle = `rgba(${rnd() > .7 ? "226,180,90" : "235,235,245"},${.15 + rnd() * .35})`; g.lineWidth = .6 + rnd() * 2; g.beginPath(); g.moveTo(x, y); for (let i = 0; i < 14; i++) { a += (rnd() - .5) * .9; x += Math.cos(a) * 26; y += Math.sin(a) * 26; g.lineTo(x, y); } g.stroke(); } })), roughness: .16, clearcoat: 1 });
  const wt = T(paint(512, 512, (g, w, h) => { const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, "#0f3a33"); l.addColorStop(1, "#0b2a26"); g.fillStyle = l; g.fillRect(0, 0, w, h); g.strokeStyle = "rgba(226,178,80,.42)"; g.lineWidth = 3; for (let y = 0; y <= h; y += 128) for (let x = 0; x <= w; x += 128) { for (const r of [58, 40, 22]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); } g.beginPath(); g.moveTo(x + 64, y); g.lineTo(x + 128 - 64, y + 64); g.stroke(); } noise(g, w, h, 12000, .06, v => v > .5 ? "#fff" : "#000"); }));
  const wm = (x, y) => { const t = wt.clone(); rep(t, x, y); t.needsUpdate = true; return std(0xffffff, .55, { map: t }); };
  const back = wall(ctx, wm(10, 4), 40, 16, 0, -13, 0), left = wall(ctx, wm(7, 4), 30, 16, -16, 1, Math.PI / 2), right = wall(ctx, wm(7, 4), 30, 16, 16, 1, -Math.PI / 2);
  for (const [g, len] of [[back, 40], [left, 30], [right, 30]]) { put(g, box(len, 1.5, .4), marble, 0, .75, .2); put(g, box(len, .14, .5), gold, 0, 1.55, .25); put(g, box(len, .12, .5), gold, 0, .06, .3); } await pause();
  // Säulen mit goldenen Füßen
  const pillar = (x, z) => { const c = group(room, x, z); put(c, cyl(.95, .95, 12, 30), marble, 0, 6, 0); put(c, lathe([[0, 0], [1.5, 0], [1.5, .35], [1.25, .5], [1.35, .7], [1.05, .95], [.96, 1.2], [0, 1.2]], 32), gold); contact(c, 0, .06, 0, 4.6, 4.6, .6); halo(c, 0xffc766, 3.6, 7, 0, 3.6, 1.05, .26); }; for (const x of [-5.4, 5.4]) pillar(x, -11.2);
  // Bar mit beleuchtetem Regal in der Mitte
  const bar = group(room, 0, -11.6), lit = T(paint(512, 256, (g, w, h) => { const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, "#ffdf9a"); l.addColorStop(1, "#e08a2c"); g.fillStyle = l; g.fillRect(0, 0, w, h); g.fillStyle = "rgba(90,30,0,.35)"; for (const y of [82, 168]) g.fillRect(0, y, w, 6); }));
  put(bar, new THREE.PlaneGeometry(8.6, 4.2), new THREE.MeshBasicMaterial({ map: lit }), 0, 5.4, -1.1); const cols = [0x2f6b3a, 0x8a3b12, 0xb01f2e, 0xe8d9a0, 0x2a4a7a, 0xc07a1c, 0xd8e4ea]; for (const y of [3.5, 5]) { put(bar, box(8.6, .1, .8), gold, 0, y, -.75); for (let x = -4; x <= 4; x += .5) bottle(bar, x, y + .05, -.75, cols[Math.floor(rnd() * 7)], .8 + rnd() * .16); }
  const cb = rbox(9, 2.9, 1.5, .1, std(0x2c130b, .3)); cb.position.set(0, 1.45, 1.3); bar.add(cb); put(bar, box(9.5, .2, 1.9), marble, 0, 3, 1.3); put(bar, box(9.5, .08, 1.95), gold, 0, 2.86, 1.3); for (let x = -3.6; x <= 3.7; x += 1.8) put(bar, box(1.4, 1.9, .06), gold, x, 1.5, 2.06), put(bar, box(1.26, 1.76, .08), std(0x5a0f20, .5), x, 1.5, 2.07); contact(bar, 0, .06, 1.4, 11, 4, .6);
  halo(room, 0xffb84a, 13, 7, 0, .6, -11.2, .34); neon(ctx, back, "CASINO", "#ffc14a", 7.6, 1.9, 0, 8.8, 1.2); await pause();
  // Spielautomaten links: leuchtende Walzen
  // Walzenband mit sechs Zeichen; jede Walze zeigt einen Ausschnitt davon und dreht sich ab und zu
  const reel = T(paint(128, 1152, (g, w, h) => { const l = g.createLinearGradient(0, 0, w, 0); l.addColorStop(0, "#e9dfc0"); l.addColorStop(.5, "#fffdf2"); l.addColorStop(1, "#e9dfc0"); g.fillStyle = l; g.fillRect(0, 0, w, h); g.textAlign = "center"; g.textBaseline = "middle"; for (let i = 0; i < 6; i++) { const y = i * 192 + 96; g.save(); g.translate(64, y); if (i % 3 === 0) { g.font = "700 138px Fredoka, sans-serif"; g.fillStyle = "#d41f35"; g.fillText("7", 0, 8); }
    else if (i === 1) { g.strokeStyle = "#2c7a3a"; g.lineWidth = 7; g.beginPath(); g.moveTo(-24, 18); g.quadraticCurveTo(-8, -40, 22, -52); g.quadraticCurveTo(20, -10, 26, 22); g.stroke(); g.fillStyle = "#c8142e"; for (const x of [-26, 26]) { g.beginPath(); g.arc(x, 36, 25, 0, 7); g.fill(); } } else if (i === 2) { g.fillStyle = "#1b1b22"; g.beginPath(); g.roundRect(-54, -30, 108, 60, 10); g.fill(); g.fillStyle = "#ffd25a"; g.font = "700 44px Fredoka, sans-serif"; g.fillText("BAR", 0, 4); }
    else if (i === 4) { g.fillStyle = "#e6a81c"; g.beginPath(); g.moveTo(-46, 36); g.quadraticCurveTo(-30, 20, -30, -8); g.arc(0, -10, 30, Math.PI, 0); g.quadraticCurveTo(30, 20, 46, 36); g.fill(); g.beginPath(); g.arc(0, 46, 10, 0, 7); g.fill(); } else { g.fillStyle = "#2a86d8"; g.beginPath(); g.moveTo(-48, -12); g.lineTo(-26, -42); g.lineTo(26, -42); g.lineTo(48, -12); g.lineTo(0, 50); g.fill(); g.fillStyle = "rgba(255,255,255,.45)"; g.beginPath(); g.moveTo(-48, -12); g.lineTo(0, -12); g.lineTo(0, 50); g.fill(); } g.restore(); } })); reel.wrapT = THREE.RepeatWrapping;
  const reels = (s, n0) => { const R = [-.6, 0, .6].map((x, i) => { const t = reel.clone(); t.repeat.set(1, 1 / 6); t.offset.y = 5 / 6; t.needsUpdate = true; const m = put(s, new THREE.PlaneGeometry(.55, 1), new THREE.MeshBasicMaterial({ map: t }), x, 4, .97); m.renderOrder = 1; return { t, at: 5, from: 5, to: 5, i }; }), top = put(s, box(1.9, .7, .1), new THREE.MeshBasicMaterial({ color: 0xffd25a, toneMapped: false }), 0, 5.4, .92), hl = halo(s, 0xffd25a, 4, 5, 0, 4.2, 1.2, .24); top.renderOrder = 1; let go = n0, win = 0;
    ctx.anim(t => { const k = t - go; if (k > 3.2) { const a = R.map(r => ((Math.round(r.at) % 3) + 3) % 3); if (a[0] === a[1] && a[1] === a[2] && R[0].at !== R[0].from) win = t + 2.6; for (const r of R) { r.at = r.from = ((Math.round(r.at) % 6) + 6) % 6; r.to = r.from - 12 - r.i * 6 - Math.floor(Math.random() * 6); } go = t + 5 + Math.random() * 11; }
      else if (k > 0) for (const r of R) { const e = Math.min(1, k / (1.5 + r.i * .7)), q = 1 - Math.pow(1 - e, 2.4); if (r.to !== r.from) { r.at = r.from + (r.to - r.from) * q; r.t.offset.y = r.at / 6; } }
      const on = t < win ? Math.sin(t * 22) > 0 : Math.sin(t * 2.2 + n0) > -.4; top.material.color.setHex(0xffd25a).multiplyScalar(on ? 1.35 : .7); hl.material.opacity = t < win ? (on ? .6 : .2) : .24; }); };
  let slots = 0; const slot = (x, z, ry, c) => { const s = group(room, x, z, ry), b = rbox(2.3, 6.2, 1.8, .22, std(c, .3, { metalness: .3 })); b.position.y = 3.1; s.add(b); put(s, box(1.95, 1.2, .1), gold, 0, 4, .9); reels(s, 2 + slots++ * 3.1); put(s, box(2, .5, .9), gold, 0, 2.6, 1.1, .35); for (const [q, k] of [[-.6, 0xff4a5a], [0, 0x5aff9a], [.6, 0x5ab8ff]]) put(s, cyl(.14, .14, .1, 14), glow(k, 1.3), q, 2.86, 1.2, .35); put(s, cyl(.06, .06, 1.5, 8), gold, 1.35, 3.9, .2); put(s, new THREE.SphereGeometry(.2, 14, 10), std(0xd41f35, .25), 1.35, 4.7, .2); contact(s, 0, .06, .2, 3.6, 3.4, .6); };
  slot(-9.2, -11.2, .12, 0x8a1226); slot(-12.1, -10.1, .5, 0x3a1466); slot(-14, -7.6, .95, 0x0d4a66); await pause();
  // Vorhang und Absperrung rechts
  const cur = new THREE.PlaneGeometry(9, 11, 90, 1), p = cur.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 4.4) * .28 + Math.sin(p.getX(i) * 9.7) * .08); cur.computeVertexNormals(); put(room, cur, new THREE.MeshPhysicalMaterial({ color: 0x8a0f24, roughness: .6, sheen: 1, sheenRoughness: .4, sheenColor: new THREE.Color(0xff6a7a), side: THREE.DoubleSide }), 11, FLOOR + 5.5, -11.4, 0, -.25);
  const posts = [[8.4, -8.9], [11.4, -7.9], [13.6, -5.6]]; posts.forEach(([x, z], i) => { const q = group(room, x, z); put(q, lathe([[0, 0], [.6, 0], [.62, .1], [.2, .22], [.09, .3], [.09, 2.9], [.2, 3], [.2, 3.12], [0, 3.35]], 24), gold); contact(q, 0, .06, 0, 1.9, 1.9, .5); const n = posts[i + 1]; if (n) { const A = new THREE.Vector3(x, FLOOR + 2.8, z), B = new THREE.Vector3(n[0], FLOOR + 2.8, n[1]), M = A.clone().lerp(B, .5); M.y -= 1; put(room, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([A, A.clone().add(B).multiplyScalar(.25).addScaledVector(M, .5), B]), 24, .13, 10), std(0xa3122b, .7)); } });
  const l1 = new THREE.PointLight(0xffb84a, 110, 20, 1.9); l1.position.set(0, 1.6, -8.6); ctx.light(l1); const l2 = new THREE.PointLight(0xffd890, 60, 18, 1.9); l2.position.set(-11, 1, -7.2); ctx.light(l2);
}
// Lampen über dem Tisch, am oberen Bildrand
function lampShade(ctx, col, inside, y, z) { const g = group(ctx.room, 0, z, 0, y); put(g, lathe([[.34, 1.1], [.5, 1.02], [1.35, .16], [1.5, 0]], 40), new THREE.MeshStandardMaterial({ color: col, roughness: .35, metalness: .2, side: THREE.BackSide })); put(g, lathe([[.32, 1.08], [1.32, .15], [1.47, .01]], 40), new THREE.MeshBasicMaterial({ color: inside, side: THREE.DoubleSide, toneMapped: false }));
  put(g, cyl(.05, .05, 8, 6), std(0x111111), 0, 5, 0); put(g, new THREE.SphereGeometry(.3, 16, 12), glow(0xfff0cc, 1.6), 0, .16, 0); halo(g, 0xffd9a0, 7, 4.4, 0, -.1, .4, .5); }
function chandelier(ctx, y, z) { const g = group(ctx.room, 0, z, 0, y), gold = std(0xe6b34a, .22, { metalness: .95, envMapIntensity: 2 }), fl = glow(0xffe9b8, 1.6), cr = new THREE.MeshPhysicalMaterial({ color: 0xfff4dc, roughness: .05, emissive: 0xffd890, emissiveIntensity: .45, clearcoat: 1 });
  for (const [r, h, n] of [[2.6, 0, 14], [1.7, .75, 10], [.85, 1.4, 6]]) { put(g, torusG(r, .07, 8, 48), gold, 0, h, 0, Math.PI / 2); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, x = Math.cos(a) * r, q = Math.sin(a) * r; put(g, cyl(.05, .05, .26, 8), std(0xfff8e6), x, h + .16, q); put(g, new THREE.SphereGeometry(.085, 8, 8), fl, x, h + .36, q); for (let k = 0; k < 3; k++) put(g, new THREE.IcosahedronGeometry(.1 - k * .018), cr, x * (1 - k * .02), h - .2 - k * .2, q); } } put(g, cyl(.08, .08, 8, 8), gold, 0, 5, 0); halo(g, 0xffdc9a, 9, 5, 0, .4, .8, .5);
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2 + .3, r = i % 2 ? 2.6 : 1.7, m = halo(g, 0xfff4d8, .7, .7, Math.cos(a) * r, (i % 2 ? -.35 : .4), Math.sin(a) * r + .2, 0), w = rnd() * 9, q = .7 + rnd() * .9; ctx.anim(t => { const k = Math.max(0, Math.sin(t * q + w)); m.material.opacity = k ** 12; m.rotation.z = t * .6; }); } }

export const ROOMS = {
  hof: { look: { wall: 0x2a2f45, floor: 0x1c1d24, fog: 0x0b0d15, hemi: [0x5a6ea8, 0x1a1512, .55], spot: [0xffd7a0, 700], env: .5, smoke: [0xc8d4ff, .1], rim: 0x4a2f1c, stud: 0x8a8f96 }, surf: plankTop, rough: .6, chair: woodChair(), build: hof,
    top: (g, at) => { ashtray(g, ...at(54, .8)); const [x, z] = at(-52, .8); bottle(g, x, 0, z, 0x5a3512, 1.05); contact(g, x, .012, z, .9, .9, .5); cash(g, ...at(8, .84), 2, .2); }, lamp: c => lampShade(c, 0x3c4a44, 0xffe6b8, 3.5, -4.6) },
  keller: { look: { wall: 0x3a2e22, floor: 0x3a3026, fog: 0x100b08, hemi: [0xffdcae, 0x20140c, .4], spot: [0xffdba0, 790], env: .4, smoke: [0xffe6c4, .15], rim: 0x3b2112, stud: 0xc99a45 }, surf: () => feltTop("#3f7d52", "#235636", "#143320", "rgba(240,220,160,.42)", 16), rough: .95, chair: club(0x5a3018, 0x3a2416), build: keller,
    top: (g, at) => { ashtray(g, ...at(54, .8)); glass(g, ...at(-54, .8)); glass(g, ...at(12, .86)); cash(g, ...at(-6, .85), 3, -.15); }, lamp: c => lampShade(c, 0x1f5a3a, 0xfff0c8, 3.5, -4.6) },
  casino: { look: { wall: 0x8a6a3a, floor: 0x4d0d1c, fog: 0x12060a, hemi: [0xffe9c4, 0x3a1016, .6], spot: [0xfff0d8, 720], env: .75, smoke: [0xffe9c8, .05], rim: 0x17131a, stud: 0xf0c050 }, surf: () => feltTop("#c22740", "#8d1229", "#560817", "rgba(246,208,120,.85)"), rough: .95, chair: club(0x141318, 0xd9a441, .35, .5), build: casino,
    top: (g, at) => { glass(g, ...at(-54, .8), 0xe8c45a); glass(g, ...at(54, .8), 0xd98a2a); }, lamp: c => chandelier(c, 3.4, -5.4) },
};
