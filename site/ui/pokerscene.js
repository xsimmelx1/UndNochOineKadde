// Pokertisch in 3D – nur das, was sich bewegt: Karten, Chips, Geberknopf. Raum und Tisch sind vorab gerechnete Bilder mit echtem Licht
// (assets/poker/, gebaut mit tools/raum/) und liegen als Bild bzw. Video hinter dieser durchsichtigen Fläche. Die Kamera ist dieselbe
// (pokerview.js), darum passt beides genau aufeinander. Gezeichnet wird ausschließlich, solange sich etwas bewegt – bist du am Zug,
// steht alles still. Eigene Hand, Gesichter, Schilder und Knöpfe sind HTML.
import * as THREE from "../vendor/three/three.min.js";
import { canvasTex, card2Geo, dropParked, edgeMat, onDropOther, faceCanvas, paint, quiet, upload } from "./scene3d.js";
import { LAY, view, seatAt, side, pileAt, dealerAt as dealerSpot } from "./pokerview.js";
import { BACK_SVG, BACK_KEY } from "./cardart.js";
import { isFour, pback, pcard } from "./pokerart.js";
import { buildProps } from "./pokerprops.js";

const KX = .64 / .6;                                                   // Kartenbreite (64:90 statt 2:3)
const coarse = () => !!window.matchMedia?.("(pointer: coarse)").matches;
const CHIP_R = .2, CHIP_H = .062, VALUES = [1, 5, 25, 100, 500, 1000, 5000], COL_H = 10;
// Chips je Ort: feste Werte in den üblichen Farben (1 weiß, 5 rot, 25 grün, 100 schwarz, 500 lila, ab 1000 gold). Im Hinterhof sind sie
// abgegriffen und der Einer ist ein Kronkorken, im Keller schwerer Ton, im Casino glänzend mit Goldrand – und ab 1000 liegen dort Plaketten.
const CHIPS = {
  hof: { col: ["#aab0b8", "#a8463a", "#4c7f58", "#3d3934", "#6d5283", "#a98438", "#8a4a2a"], trim: "#d6ccb4", ink: "#4a4034", rough: .8, mess: .03, cap: true },
  keller: { col: ["#d9cfb6", "#b3302f", "#1f7a49", "#26262e", "#6a3a96", "#d28a24", "#b0482a"], trim: "#f3e6c8", ink: "#3b2a1c", rough: .5, mess: .012 },
  casino: { col: ["#e9e3d6", "#cf1730", "#0c8a52", "#1b1b24", "#6a2fb0", "#d9a62e", "#9a1230"], trim: "#f0c763", ink: "#2a1a10", rough: .28, mess: .005, plates: true },
};
// Licht je Ort, passend zu den Raumbildern: Lampe von oben, Aufhellung von vorn, Farbe von links und rechts
const LIGHT = {
  hof: { hemi: [0xb9c2e0, 0x3a2a1e, 1.15], key: [0xffdcb0, 2.3], front: [0xffe6cc, 1.1], left: [0x7f96e0, .5], right: [0xff8a3c, 1.1] },
  keller: { hemi: [0xffe2ba, 0x1e2a18, 1.1], key: [0xffe0b4, 2.4], front: [0xffe2c0, 1.1], left: [0xff9a4c, .8], right: [0x7cd0ff, .6] },
  casino: { hemi: [0xffe9cc, 0x4a1018, 1.25], key: [0xfff0d6, 2.5], front: [0xffeed8, 1.2], left: [0xffd08a, .6], right: [0xff8a8a, .5] },
  spiel: { hemi: [0xffffff, 0xb9a0ff, 1.9], key: [0xfff6e6, 2.6], front: [0xffffff, 1.3], left: [0xffc0e8, .6], right: [0xa8dcff, .6] },
};
// Betrag → Stückzahl je Sorte: von den kleinen so viele, wie zum Wechseln da sein sollen, der Rest in großen. lo: kleinste Sorte am Tisch
export function chipCounts(n, lo) {
  const out = VALUES.map(() => 0); let left = Math.max(0, Math.round(n)); const i0 = Math.max(0, VALUES.indexOf(lo));
  for (let i = i0; i < VALUES.length && left > 0; i++) { const v = VALUES[i], nx = VALUES[i + 1]; let k = Math.floor(left / v);
    if (nx) { k = Math.floor(left % nx / v); if (left - k * v >= nx * 3) k += nx / v * (nx / v < 4 ? 2 : 1); } out[i] = k; left -= k * v; }
  return out;
}
export const worth = c => c.reduce((a, k, i) => a + k * VALUES[i], 0);
// Haufen auf einen neuen Betrag bringen, ohne ihn umzubauen: kommt etwas dazu, legen sich Chips obendrauf; geht etwas weg, kommen sie von
// oben herunter (nötigenfalls wird ein größerer gewechselt). So springt nichts um, wenn jemand setzt.
export function adjust(c0, n, lo) {
  const i0 = Math.max(0, VALUES.indexOf(lo)), target = Math.floor(Math.max(0, n) / lo) * lo; if (!target) { const z = VALUES.map(() => 0); if (n > 0) z[i0] = 1; return z; }
  const c = [...c0]; let d = target - worth(c); if (worth(c0) === 0 || d < 0 && -d > worth(c0) * .75) return chipCounts(target, lo);
  if (d > 0) { for (let i = VALUES.length - 1; i >= i0; i--) { const k = Math.floor(d / VALUES[i]); c[i] += k; d -= k * VALUES[i]; }
    for (let i = i0; i < VALUES.length - 1; i++) { const q = VALUES[i + 1] / VALUES[i]; while (c[i] >= COL_H + q) { c[i] -= q; c[i + 1]++; } } return c; }
  d = -d; for (let i = VALUES.length - 1; i >= i0 && d > 0; i--) { const k = Math.min(c[i], Math.floor(d / VALUES[i])); c[i] -= k; d -= k * VALUES[i]; }
  if (d > 0) { const i = VALUES.findIndex((v, j) => v > d && c[j] > 0); if (i < 0) return chipCounts(target, lo); c[i]--; let back = VALUES[i] - d; for (let j = i - 1; j >= i0; j--) { const k = Math.floor(back / VALUES[j]); c[j] += k; back -= k * VALUES[j]; } }
  return worth(c) === target ? c : chipCounts(target, lo);
}
// Andere Optiken: Chipfarben mit Umriss (line); flach = ohne Lichtberechnung gezeichnet
const STIL = {
  comic: { flat: true, edge: 0x111111, col: ["#fff3d0", "#ff2456", "#00a596", "#26264a", "#b01e8f", "#ffc400", "#ff6a00"], trim: "#fff6dc", ink: "#111", line: "#111", lw: 11, dim: .4 },
  trick: { flat: true, edge: 0x33202c, col: ["#f1e3c4", "#c9543c", "#6f9a6a", "#4a4060", "#8a5a8f", "#d9a441", "#c9783c"], trim: "#f7ecd2", ink: "#33202c", line: "#33202c", lw: 8, dim: .45 },
  strich: { flat: true, edge: 0x0a1024, col: Array(7).fill("#0a1024"), trim: "#f4ead2", ink: "#f4ead2", line: "#f4ead2", lw: 7, out: true, dim: .35 },
  spiel: { col: ["#ffffff", "#ff4569", "#23c686", "#3f4380", "#a05cf0", "#ffc531", "#ff8434"], trim: "#ffffff", ink: "#37306b", rough: .22, mess: .01, bright: true },
};
let parked = null, building = null, hurry = false, want = "";
const K = (place, look) => place + "|" + look;
export async function createPoker(host, o) {
  const key = K(o.place, o.look) + "|" + BACK_KEY; want = K(o.place, o.look); hurry = true; while (building) { try { await building; } catch { } } hurry = false;
  if (parked) { const p = parked; parked = null; if (p.key === key && !p.S.renderer.getContext().isContextLost()) { p.S.revive(host, o); return p.S; } p.S.destroy(); }
  if (coarse()) await dropParked();                                     // am Handy nur eine große Szene im Grafikspeicher
  const S = await build(host, o, () => new Promise(r => setTimeout(r, 0))); S.key = key; return S;
}
export async function prebuildPoker(place0, look) {
  const place = K(place0, look), key = place + "|" + BACK_KEY; want = place; while (building) { try { await building; } catch { } } if (want !== place || parked?.key === key) return;
  // anderer Ort gewählt: den halbfertigen Raum gleich fallen lassen, statt ihn noch zu Ende zu bauen
  const pause = async () => { await (hurry ? new Promise(r => setTimeout(r, 0)) : quiet(() => hurry || want !== place)); if (want !== place) throw new Error("abgelöst"); };
  building = (async () => { if (coarse()) await dropParked(); const S = await build(document.createElement("div"), { place: place0, look }, pause); S.key = key; S.dispose(); })();
  try { await building; } catch (e) { if (want === place) throw e; } finally { building = null; }
  // danach in Ruhepausen alle 52 Kartenbilder: so hakt beim ersten Austeilen und beim Flop nichts
  const S = parked?.key === key ? parked.S : null, here = () => !!S && parked?.S === S && want === place && !hurry;
  if (here()) await S.preload([...Array(52).keys()], here, () => quiet(() => !here()));
}
export function dropPoker() { if (parked) { parked.S.destroy(); parked = null; } }
onDropOther(() => { want = ""; dropPoker(); });

async function build(host, o, pause) {
  let r = null; try { return await make(host, o, pause, x => { r = x; }); } catch (e) { if (r) { r.domElement.remove(); r.dispose(); try { r.forceContextLoss(); } catch { } } throw e; }
}
// Oberfläche eines Chips als ein Bild: oben die Scheibe mit Wert, darunter der Rand mit Streifen
const chipArt = (S, i) => paint(256, 320, (g, w) => { const c = S.col[i], m = w / 2, v = VALUES[i], t = v >= 1000 ? v / 1000 + "K" : String(v), cap = S.cap && !i;
  if (S.out) { const k = v >= 1000 ? "#ff9340" : S.trim; g.fillStyle = c; g.fillRect(0, 0, w, 320); g.strokeStyle = g.fillStyle = k; g.lineWidth = S.lw; for (const r of [m - 7, 82]) { g.beginPath(); g.arc(m, m, r, 0, 7); g.stroke(); } for (let q = 0; q < 6; q++) { const a = q * Math.PI / 3; g.beginPath(); g.moveTo(m + Math.cos(a) * 84, m + Math.sin(a) * 84); g.lineTo(m + Math.cos(a) * 120, m + Math.sin(a) * 120); g.stroke(); g.fillRect((q + .5) / 6 * w - 3, 256, 6, 64); } g.fillRect(0, 256, w, 12); g.fillRect(0, 308, w, 12); g.font = `600 ${t.length > 2 ? 62 : 82}px Fredoka, system-ui, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(t, m, m + 5); return; }
  g.fillStyle = c; g.fillRect(0, 0, w, 320);
  if (cap) { const q = g.createRadialGradient(m - 30, m - 34, 6, m, m, m); q.addColorStop(0, "#f4f6fa"); q.addColorStop(.5, "#b4bac4"); q.addColorStop(1, "#767c88"); g.fillStyle = q; g.fillRect(0, 0, w, w); g.strokeStyle = "rgba(60,66,78,.5)"; g.lineWidth = 5; g.beginPath(); g.arc(m, m, 84, 0, 7); g.stroke(); g.fillStyle = "#8a2f28"; g.beginPath(); g.arc(m, m, 66, 0, 7); g.fill(); for (let k = 0; k < 64; k++) { g.fillStyle = k % 2 ? "#6f7682" : "#c6ccd6"; g.fillRect(k * 4, 256, 4, 64); } }
  else { g.fillStyle = S.trim; for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(m, m); g.arc(m, m, m * 1.1, k * Math.PI / 3 - .19, k * Math.PI / 3 + .19); g.fill(); } g.fillStyle = c; g.beginPath(); g.arc(m, m, 88, 0, 7); g.fill();
    g.strokeStyle = "rgba(0,0,0,.28)"; g.lineWidth = 4; g.beginPath(); g.arc(m, m, 89, 0, 7); g.stroke(); g.fillStyle = S.trim; g.beginPath(); g.arc(m, m, 68, 0, 7); g.fill(); g.strokeStyle = c; g.lineWidth = 4; g.beginPath(); g.arc(m, m, 60, 0, 7); g.stroke();
    g.fillStyle = S.trim; for (let k = 0; k < 6; k++) g.fillRect((k + .5) / 6 * w - 8, 256, 16, 64); g.fillStyle = "rgba(0,0,0,.22)"; g.fillRect(0, 256, w, 7); g.fillRect(0, 311, w, 9); }
  g.fillStyle = cap ? "#f1e7cf" : S.ink; g.font = `700 ${t.length > 2 ? 56 : 74}px Fredoka, system-ui, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(t, m, m + 5);
  if (S.line) { g.strokeStyle = g.fillStyle = S.line; g.lineWidth = S.lw; g.beginPath(); g.arc(m, m, m - S.lw / 2, 0, 7); g.stroke(); g.lineWidth = S.lw * .55; g.beginPath(); g.arc(m, m, 88, 0, 7); g.stroke(); g.fillRect(0, 256, w, 9); g.fillRect(0, 309, w, 11); }
  if (S.rough > .7) { g.globalAlpha = .2; for (let k = 0; k < 26; k++) { g.strokeStyle = k % 2 ? "#fff" : "#000"; g.lineWidth = 1.5; const x = Math.sin(k * 7.1) * 90 + m, y = Math.cos(k * 4.3) * 90 + m; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.sin(k * 2.2) * 26, y + Math.cos(k * 3.1) * 20); g.stroke(); } g.globalAlpha = 1; } });
// Zylinder, dessen Deckel und Rand aus diesem Bild kommen (zig: Zacken des Kronkorkens)
const chipGeo = (r0, r1, h, n, zig) => { const g = new THREE.CylinderGeometry(r0, r1, h, n), u = g.attributes.uv, p = g.attributes.position, N = g.attributes.normal;
  for (let i = 0; i < u.count; i++) { if (Math.abs(N.getY(i)) > .9) u.setXY(i, u.getX(i), .2 + u.getY(i) * .8); else { const low = u.getY(i) < .5; if (zig && low && Math.round(u.getX(i) * n) % 2) { p.setX(i, p.getX(i) * .9); p.setZ(i, p.getZ(i) * .9); } u.setXY(i, u.getX(i), u.getY(i) * .2); } } g.clearGroups(); return g; };

async function make(host, { place = "keller", look = "foto", onSlow = null, onResize = null, onLost = null } = {}, pause, made) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); made(renderer); renderer.debug.checkShaderErrors = false; window.__fkInfo = renderer.info;
  const PR0 = Math.min(window.devicePixelRatio || 1, 2); renderer.setPixelRatio(PR0); renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1;
  host.appendChild(renderer.domElement); renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
  // Das Handy kann den Grafikspeicher leeren (App gewechselt): dann gleich auf HTML-Karten, statt leer stehen zu bleiben
  let dead = false; renderer.domElement.addEventListener("webglcontextlost", () => { if (dead || !live) return; live = false; finishAll(); setTimeout(() => onLost?.(), 0); });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, .5, 60); await pause();

  // ---------- Zeichentakt: in Bewegung jedes Bild, in Ruhe gar keins ----------
  let raf = 0, live = false, calm = 0, clock = 0, clockAt = 0, halted = false, stage = 0, bad = 0, watchFrom = 0, last = 0, drew = false, chipsDue = false; const tweens = new Set(), times = [];
  const wake = () => { calm = 0; if (live && !raf) raf = requestAnimationFrame(loop); };
  const tween = (ms, step, delay = 0) => new Promise(res => { if (halted || ms <= 1 && !delay) { step(1); return res(); } tweens.add({ t0: null, ms, delay, step, res }); wake(); });
  const finishAll = () => { halted = true; for (const t of [...tweens]) { tweens.delete(t); try { t.step(1); } catch { } t.res(); } };
  const draw = () => { if (chipsDue) drawChips(); drawShade(); renderer.render(scene, camera); };
  function loop(t) {
    raf = 0; if (!live) return; if (drew) watch(t - last); last = t;
    const now = performance.now(); if (drew) clock += Math.min(50, Math.max(0, now - clockAt)); clockAt = now;
    for (const w of [...tweens]) { w.t0 ??= clock + w.delay; const k = Math.min(1, (clock - w.t0) / w.ms); if (k < 0) continue; w.step(k); if (k >= 1) { tweens.delete(w); w.res(); } }
    draw(); drew = tweens.size > 0;
    if ((drew || calm++ < 1) && !raf) raf = requestAnimationFrame(loop);   // !raf: ein Schritt oben kann schon geweckt haben – sonst liefen zwei Takte
  }
  // langsames Gerät: erst Auflösung senken, dann HTML-Karten (Median über 90 Bilder, zweimal hintereinander)
  function watch(ms) {
    if (!onSlow || stage > 1 || performance.now() < watchFrom) return; times.push(ms); if (times.length < 90) return;
    const med = times.sort((a, b) => a - b)[45]; times.length = 0; bad = med > 22 ? bad + 1 : 0; if (bad < 2) return; bad = 0;
    if (!stage && renderer.getPixelRatio() > 1) { renderer.setPixelRatio(Math.max(1, renderer.getPixelRatio() - .5)); if (renderer.getPixelRatio() <= 1) stage = 1; resize(); watchFrom = performance.now() + 2000; return; }
    if (med > 60) { stage = 2; live = false; finishAll(); setTimeout(onSlow, 0); }
  }

  const Z = STIL[look] || {}, toon = !!Z.flat, mat = (map, rough, o = {}) => toon ? new THREE.MeshBasicMaterial({ map, toneMapped: false, ...o }) : new THREE.MeshStandardMaterial({ map, roughness: rough, ...o });
  const Li = Z.bright ? LIGHT.spiel : LIGHT[place] || LIGHT.keller; if (!toon) scene.add(new THREE.HemisphereLight(...Li.hemi));
  if (!toon) for (const [[c, k], x, y, z] of [[Li.key, 0, 10, 1.6], [Li.front, 0, 5, 10], [Li.left, -10, 3, -2], [Li.right, 10, 3, -3]]) { const l = new THREE.DirectionalLight(c, k); l.position.set(x, y, z); scene.add(l); }
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = (x = 0, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, "YXZ")), m4 = new THREE.Matrix4();
  const ease = k => 1 - Math.pow(1 - k, 3), easeIO = k => k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;

  // ---------- Schatten: weiche Flecken auf der Platte (die Lampe hängt senkrecht darüber) – je Karte und Chipsäule einer ----------
  const SH = 170, shMap = new THREE.CanvasTexture(paint(64, 64, (g, w) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); for (const [k, a] of [[0, 1], [.45, .86], [.7, .42], [.88, .1], [1, 0]]) r.addColorStop(k, `rgba(0,0,0,${a})`); g.fillStyle = r; if (toon) { g.fillStyle = "rgba(0,0,0,.52)"; g.beginPath(); g.roundRect(9, 9, 46, 46, 17); g.fill(); } else g.fillRect(0, 0, w, w); }));
  const shMat = new THREE.MeshBasicMaterial({ map: shMap, transparent: true, depthWrite: false, toneMapped: false }); shMat.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace("#include <color_fragment>", "diffuseColor.a *= vColor.r; diffuseColor.rgb = vec3(0.);"); }; shMat.customProgramCacheKey = () => "schatten";
  const shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shMat, SH); shade.frustumCulled = false; shade.renderOrder = -2; scene.add(shade); const shC = new THREE.Color(1, 1, 1), shE = new THREE.Euler(), shQ = new THREE.Quaternion(), shP = V(), shS = V(); for (let i = 0; i < SH; i++) shade.setColorAt(i, shC);
  let shN = 0; const blob = (x, z, w, d, a, yaw = 0, y = .004) => { if (shN >= SH || a < .02 || Z.out) return; if (toon) { a = a < .3 ? a * 2.4 : .72; x += .07; z += .07; } shade.setMatrixAt(shN, m4.compose(shP.set(x, y, z), shQ.setFromEuler(shE.set(0, yaw, 0)), shS.set(w, 1, d))); shC.r = shC.g = shC.b = a; shade.setColorAt(shN++, shC); };

  // Dinge auf dem Tisch: hinten am Rand, mit eigenem Schatten
  const props = buildProps({ place, look, toon, Z, paint, tex: c => canvasTex(c, renderer) }); scene.add(props.group);

  // gezeichnete Plätze der fünf offenen Karten
  const slotsM = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: .5, depthWrite: false, toneMapped: false, map: canvasTex(paint(1024, 256, (g, w, h) => { g.strokeStyle = "rgba(255,236,190,.8)"; g.lineWidth = 4; for (let i = 0; i < 5; i++) { g.beginPath(); g.roundRect(w * (i + .5) / 5 - 80, 14, 160, h - 28, 16); g.stroke(); } }), renderer) })); slotsM.rotation.x = -Math.PI / 2; slotsM.position.y = .006; slotsM.renderOrder = -3; scene.add(slotsM);

  // ---------- Karten ----------
  const backT = canvasTex(await faceCanvas(pback(BACK_SVG)), renderer); upload(backT, renderer);
  const faces = new Map(); const faceTex = c0 => { const c = isFour() ? c0 + 52 : c0; if (!faces.has(c)) { const p = faceCanvas(pcard(c0).replace("<svg ", `<svg preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" `).replace(/ xmlns="[^"]*"(?=[^>]* xmlns=)/, ""), 256, 360).then(cv => { const t = canvasTex(cv, renderer); upload(t, renderer); return t; }); faces.set(c, p); p.catch(() => faces.delete(c)); } return faces.get(c); };
  // Licht des Raumbilds auf dem Papier: Karten nehmen Farbe und Helligkeit der Platte an, statt neutral weiß darüber zu schweben
  let tint = [1, 1, 1]; const lit = (m, k) => m.color.setRGB(k * tint[0], k * tint[1], k * tint[2]);
  const matOf = map => mat(map, .7, { alphaTest: .5 }), backMat = matOf(backT), LIT = toon ? 1 : look === "foto" ? .64 : .74, DIM = toon ? Z.dim : .2, edgeM = toon ? new THREE.MeshBasicMaterial({ color: Z.edge, toneMapped: false }) : edgeMat.clone();
  const glowT = canvasTex(paint(96, 128, (g, w, h) => { g.filter = "blur(7px)"; g.fillStyle = "#fff"; g.beginPath(); g.roundRect(16, 16, w - 32, h - 32, 8); g.fill(); }), renderer), glowMat = new THREE.MeshBasicMaterial({ color: 0xffc23d, transparent: true, opacity: .95, depthWrite: false, toneMapped: false, map: glowT });
  // Eine Karte: Vorderseite +z, Rückseite −z; darunter goldener Schein für die Gewinnkarten
  const mkCard = () => { const g = new THREE.Group(), front = matOf(backT), m = new THREE.Mesh(card2Geo, [front, edgeM, backMat]); m.scale.x = KX; g.add(m);
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(.98, 1.26), glowMat); gl.position.z = -.012; gl.renderOrder = 1; gl.visible = false; g.add(gl); g.visible = false; scene.add(g); lit(front, LIT); return { g, front, glow: gl, card: null, pose: null, tok: 0 }; };
  const holes = [0, 1, 2, 3, 4].map(() => [0, 1, 2, 3, 4].map(mkCard)), board = [0, 1, 2, 3, 4].map(mkCard), allCards = [...holes.flat(), ...board];
  const setFace = async (c, id) => { const key = isFour() ? id + 52 : id; c.id = id; if (c.card === key) return; c.card = key; const t = await faceTex(id).catch(() => null); if (t && c.card === key) { c.front.map = t; wake(); } };
  const apply = (c, p) => { c.g.position.copy(p.p); c.g.quaternion.copy(p.q); c.g.scale.setScalar(p.s); c.pose = p; wake(); };
  // Flug/Drehung von der jetzigen Lage zur neuen; lift: Bogenhöhe, spin: zusätzliche Drehungen um die Hochachse der Karte
  const qs = Q(), es = new THREE.Euler(), moveTo = (c, to, ms, { delay = 0, lift = .6, spin = 0, from = null, e = ease } = {}) => { const a = from || c.pose || to, tok = ++c.tok; c.g.visible = !(delay && from); if (from) apply(c, from); c.pose = to;
    return tween(ms, k => { if (tok !== c.tok) return; c.g.visible = true; const x = e(k); c.g.position.lerpVectors(a.p, to.p, x); c.g.position.y += Math.sin(Math.PI * x) * lift; c.g.quaternion.slerpQuaternions(a.q, to.q, x); if (spin) c.g.quaternion.multiply(qs.setFromEuler(es.set(0, 0, (1 - x) * spin))); c.g.scale.setScalar(a.s + (to.s - a.s) * x); }, delay); };
  const mark = (c, hot) => { c.glow.visible = hot === true; c.dim = hot === false; lit(c.front, c.dim ? DIM : LIT); wake(); };

  // ---------- Chips: je Sorte eine vervielfältigte Form, Wert und Streifen im Bild ----------
  const CS = { ...(CHIPS[place] || CHIPS.keller), ...(Z.col ? { cap: false, plates: false, rough: .5, mess: .012, ...Z } : {}) }, chipG = chipGeo(CHIP_R, CHIP_R, CHIP_H, 28), MAXC = 110, isPlate = i => !!CS.plates && VALUES[i] >= 1000;
  const kinds = VALUES.map((v, i) => { const cap = CS.cap && !i, geo = cap ? chipGeo(CHIP_R * .84, CHIP_R, CHIP_H, 42, true) : isPlate(i) ? new THREE.BoxGeometry(.52, .05, .34) : chipG;
    const art = isPlate(i) ? paint(256, 168, (g, w, h) => { g.fillStyle = CS.trim; g.fillRect(0, 0, w, h); g.fillStyle = CS.col[i]; g.fillRect(14, 14, w - 28, h - 28); g.strokeStyle = CS.trim; g.lineWidth = 3; g.strokeRect(24, 24, w - 48, h - 48); g.fillStyle = "#fff3d6"; g.font = "700 74px Fredoka, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(v / 1000 + "K", w / 2, h / 2 + 5); }) : chipArt(CS, i);
    const m = new THREE.InstancedMesh(geo, mat(canvasTex(art, renderer), cap ? .35 : CS.rough, { color: toon ? 0xffffff : 0xb4b4b4 }), MAXC); m.frustumCulled = false; m.count = 0; m.visible = false; scene.add(m); return m; }); await pause();
  let unit = 1, lay = LAY.quer, variant = "holdem"; const piles = new Map(), flying = new Set(), cq = new THREE.Quaternion(), cs = V(1, 1, 1), cp = V(), ce = new THREE.Euler();
  const SLOT = [[0, 0], [1, .14], [-1, .1], [.5, .95], [-.5, .93], [1.5, 1.05], [-1.5, 1], [0, -.95], [2, .2], [-2, .15], [1, -.85], [-1, -.85]], colH = i => isPlate(i) ? 6 : COL_H;
  // Platz eines Chips im Haufen: jede Sorte behält ihre Säule, solange der Haufen liegt; ab 10 Stück kommt eine zweite daneben
  const slotOf = (p, i, col) => { const id = i * 10 + col; if (!p.cols.has(id)) { const used = new Set(p.cols.values()); let k = 0; while (used.has(k)) k++; p.cols.set(id, k); } return p.cols.get(id); };
  const chipPos = (key, p, i, n) => { const at = pileAt(lay, key, variant), H = colH(i), col = Math.min(2, Math.floor(n / H)), k = slotOf(p, i, col), [ox, oz] = SLOT[k % SLOT.length], lvl = n - col * H, j = CS.mess, f = key[0] === "s" && at[1] > 0 ? -1 : 1, w = isPlate(i) ? 1.35 : 1;
    return [at[0] + ox * CHIP_R * 2.14 * w + Math.sin(n * 12.9 + k * 7 + i) * j, isPlate(i) ? .027 + lvl * .052 : CHIP_H / 2 + .004 + lvl * CHIP_H, at[1] + oz * CHIP_R * 2.1 * f * w + Math.cos(n * 7.7 + k * 5) * j, isPlate(i) ? .1 + Math.sin(n * 3) * .06 : Math.sin(n * 2.4 + i) * .5, k]; };
  const shown = (p, i) => Math.min(p.c[i] - (p.hide[i] || 0), colH(i) * 3);
  function drawChips() { chipsDue = false; const n = VALUES.map(() => 0), put = (i, x, y, z, r, tx = 0) => { if (n[i] < MAXC) kinds[i].setMatrixAt(n[i]++, m4.compose(cp.set(x, y, z), cq.setFromEuler(ce.set(tx, r, 0)), cs)); };
    for (const [key, p] of piles) for (let i = 0; i < VALUES.length; i++) for (let a = 0, e = shown(p, i); a < e; a++) { const q = chipPos(key, p, i, a); put(i, q[0], q[1], q[2], q[3]); } for (const f of flying) if (f.on) put(f.i, f.x, f.y, f.z, f.r, f.tx);
    kinds.forEach((m, i) => { m.count = n[i]; m.visible = n[i] > 0; if (n[i]) m.instanceMatrix.needsUpdate = true; }); }
  const chipsChanged = () => { chipsDue = true; wake(); };
  const setPile = (key, amount) => { let p = piles.get(key); if (p?.amount === amount || !p && !amount) return false; if (!p || !amount) { p = { amount: 0, c: VALUES.map(() => 0), cols: new Map(), hide: [], add: [], sum: 0 }; piles.set(key, p); if (!amount) return true; }
    const c = adjust(p.c, amount, unit); p.add = []; c.forEach((k, i) => { for (let a = p.c[i]; a < k; a++) p.add.push(i); p.hide[i] = Math.min(p.hide[i] || 0, k); for (let q = Math.ceil(k / colH(i)); q < 4; q++) p.cols.delete(i * 10 + q); }); p.add.reverse(); p.sum = Math.max(0, amount - p.amount); p.c = c; p.amount = amount; return true; };

  // Geberknopf
  const dealer = new THREE.Mesh(chipGeo(.27, .27, .08, 32), mat(canvasTex(paint(256, 320, (g, w) => { const m = w / 2; g.fillStyle = Z.out ? "#0a1024" : "#fffaf0"; g.fillRect(0, 0, w, 320); if (Z.line) { g.fillStyle = Z.line; g.beginPath(); g.arc(m, m, m, 0, 7); g.arc(m, m, m - Z.lw, 0, 7, true); g.fill(); g.fillRect(0, 256, w, 10); g.fillRect(0, 308, w, 12); } g.strokeStyle = Z.out ? "#ff9340" : "#c9973f"; g.lineWidth = 12; g.beginPath(); g.arc(m, m, 106, 0, 7); g.stroke(); g.fillStyle = Z.ink || "#3b2414"; g.font = "700 150px Fredoka, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("D", m, m + 10); }), renderer), .4, { color: toon ? 0xffffff : 0xc8c8c8 })); dealer.position.set(0, .045, 0); dealer.visible = false; scene.add(dealer); let dealerAt = -1;
  // Stoßring fürs Ass im Ärmel
  const ringM = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(paint(128, 128, (g, s) => { const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(.35, "rgba(255,255,255,.38)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, s, s); })), color: 0xffd36a, transparent: true, opacity: 0, depthWrite: false, toneMapped: false })); ringM.rotation.x = -Math.PI / 2; ringM.visible = false; scene.add(ringM);

  // ---------- Plätze ----------
  const el = (p, r, d = 0) => seatAt(lay, p, r, d), far = p => side(lay, p);
  // Alles liegt flach auf der Platte wie an einem echten Tisch: verdeckt leicht gefächert vor dem Spieler, offen zur Kamera ausgerichtet
  // Karten vom Chipstapel weggerückt: hinten zur Mitte hin, an der Seite nach hinten – der Stapel steht davor und verdeckte sie sonst
  const sg = p => lay.ang[p] < 0 ? -1 : 1;
  const held = (p, i, n) => { const [x, z] = el(p, .76, -sg(p) * (far(p) ? 12 : 16)), yaw = -lay.ang[p] * Math.PI / 180, k = i - (n - 1) / 2, st = n > 2 ? .2 : .3, s = lay === LAY.quer ? 1 : .92; return { p: V(x + Math.cos(yaw) * k * st, .022 + i * .006, z - Math.sin(yaw) * k * st), q: Q(Math.PI / 2, yaw, -k * (n > 2 ? .1 : .16)), s }; };
  const open = (p, i, n) => { const [x, z] = el(p, .74, -sg(p) * (far(p) ? 16 : lay === LAY.quer ? 8 : 14)), k = i - (n - 1) / 2, s = lay === LAY.quer ? 1.3 : 1.15, st = (n > 2 ? .4 : .7) * s, sx = n > 2 && far(p) ? -Math.sign(lay.ang[p]) * (lay === LAY.quer ? .35 : .75) : 0; return { p: V(x + sx + k * st, .03 + i * .006, z), q: Q(-Math.PI / 2, 0, 0), s }; };
  const slot = i => { const [z, s, st] = lay.board; return { p: V((i - 2) * st, .03, z), q: Q(-Math.PI / 2, 0, 0), s }; };
  // Kartenstapel (52) und Ablage: je eine vervielfältigte Karte. Wie viele liegen, gibt der Tisch vor (stock); Karten, die gerade
  // fliegen, zählen bis zum Abheben noch zum Stapel (wait) und erst ab der Landung zur Ablage (air)
  const TH = .0052, SQ = .42, pileM = () => { const m = new THREE.InstancedMesh(card2Geo, [backMat, edgeM, backMat], 52); m.frustumCulled = false; m.count = 0; scene.add(m); return m; };
  const deckM = pileM(), muckM = pileM(), flat = Q(Math.PI / 2, 0, 0), dq = Q(), de = new THREE.Euler(), dv = V(), dsc = V(); let deckN = 52, muckN = 0, waitN = 0, air = 0, riff = null;
  const clamp = x => Math.max(0, Math.min(1, x));
  const drawDeck = () => { const [x, z, s] = lay.deck, n = Math.max(0, Math.min(52, deckN + waitN)); dsc.set(s * KX, s, s * SQ);
    for (let i = 0; i < n; i++) { let ox = 0, y = (i + .5) * TH * s, roll = 0, yaw = -.1 + Math.sin(i * 5.3) * .012;
      // Mischen: in zwei Hälften teilen, Karte für Karte ineinander fallen lassen, zusammenschieben
      if (riff != null) { const h = i % 2 ? 1 : -1, open = easeIO(clamp(riff / .26)) * (1 - easeIO(clamp((riff - .74) / .26))), up = open * (1 - clamp((riff - .26 - i / 52 * .36) / .1)); ox = h * s * (.36 * open + .1 * up); y += up * (.16 + (i >> 1) * TH) * s; roll = h * up * .3; }
      dq.setFromEuler(de.set(0, yaw, roll)).multiply(flat); deckM.setMatrixAt(i, m4.compose(dv.set(x + ox + Math.sin(i * 3.1) * .006, y, z + Math.cos(i * 4.7) * .006), dq, dsc)); }
    deckM.count = n; deckM.instanceMatrix.needsUpdate = true; };
  const muckAt = i => { const [x, z] = lay.muck; return { p: V(x + Math.sin(i * 2.4) * .16, (i + .5) * TH * 1.6 + .004, z + Math.cos(i * 3.7) * .12), q: Q(Math.PI / 2, .5 + Math.sin(i * 7.7) * .9, 0), s: lay.deck[2] * .86 }; };
  const drawMuck = () => { const n = Math.max(0, Math.min(52, muckN - air)); for (let i = 0; i < n; i++) { const a = muckAt(i); muckM.setMatrixAt(i, m4.compose(a.p, a.q, dsc.set(a.s * KX, a.s, a.s * SQ))); } muckM.count = n; muckM.instanceMatrix.needsUpdate = true; };
  const deckP = () => { const [x, z, s] = lay.deck; return { p: V(x, Math.max(1, deckN + waitN) * TH * s + .02, z), q: Q(Math.PI / 2, -.1, 0), s }; };
  const muck = () => muckAt(Math.max(0, muckN));
  const lift1 = () => { waitN = Math.max(0, waitN - 1); drawDeck(); }, take = delay => { waitN++; drawDeck(); tween(1, k => { if (k >= 1) lift1(); }, delay); };   // eine Karte verlässt den Stapel
  const toMuck = (c, ms, o) => { air++; const a = muckAt(Math.max(0, muckN - air)); return moveTo(c, a, ms, o).then(() => { air = Math.max(0, air - 1); drawMuck(); wake(); }); };
  const state = [0, 1, 2, 3, 4].map(() => ({ n: 0, open: false, out: true }));
  // Schatten aller sichtbaren Teile neu legen (läuft je gezeichnetem Bild, nie in Ruhe)
  const up = V(), rt = V(); function drawShade() { shN = 0;
    for (const c of allCards) { if (!c.g.visible) continue; const { x, y, z } = c.g.position, s = c.g.scale.x; up.set(0, 1, 0).applyQuaternion(c.g.quaternion); rt.set(1, 0, 0).applyQuaternion(c.g.quaternion);
      const w = Math.hypot(rt.x, rt.z) * .64 * s, d = Math.hypot(up.x, up.z) * .9 * s, h = Math.max(0, y - Math.abs(up.y) * .45 * s), soft = .16 + h * .35; blob(x, z, (w + soft) * 1.16, (Math.max(d, .2) + soft) * 1.16, .62 / (1 + h * 1.5), Math.atan2(-rt.z, rt.x)); }
    for (const [key, p] of piles) { const seen = new Set(); for (let i = 0; i < VALUES.length; i++) { const n = shown(p, i), H = colH(i); for (let a = 0; a < n; a += H) { const q = chipPos(key, p, i, a); if (seen.has(q[4])) continue; seen.add(q[4]); const h = Math.min(H, n - a), w = isPlate(i) ? .78 : .56 + h * .016; blob(q[0], q[2] + .03, w, w, .5 + h * .03, 0, .003); } } }
    for (const f of flying) if (f.on) blob(f.x, f.z, .5 + f.y * .4, .5 + f.y * .4, .5 / (1 + f.y * 2), 0, .003);
    if (props.group.visible) for (const s of props.spots) blob(s.p.position.x, s.p.position.z + .03, s.rad * 2.5, s.rad * 2.5, .6, 0, .003);
    if (dealer.visible) blob(dealer.position.x, dealer.position.z + .02, .74, .74, .6, 0, .003);
    const [dx, dz, ds] = lay.deck; if (deckM.count) blob(dx, dz + .02, .64 * ds * 1.55, .9 * ds * 1.42, .5 + deckM.count * .006, -.1); if (muckM.count) blob(lay.muck[0], lay.muck[1], 1.5 * ds, 1.5 * ds, .45);
    shade.count = shN; shade.instanceMatrix.needsUpdate = true; shade.instanceColor.needsUpdate = true; }

  const api = {
    renderer, info: () => ({ piles: [...piles].map(([k, p]) => [k, p.amount, worth(p.c), p.c.reduce((a, b) => a + b, 0), p.hide.reduce((a, b) => a + (b || 0), 0)]), tweens: tweens.size, running: !!raf, flying: flying.size }),
    tone(t) { if (!t || look === "strich") return; const w = toon ? .45 : 1; tint = t.map(x => 1 + (x - 1) * w); lit(backMat, 1); if (!toon) lit(edgeM, 1); for (const c of allCards) lit(c.front, c.dim ? DIM : LIT); wake(); },
    setUp(v, sb) { variant = v; unit = sb < 5 ? 1 : 5; slotsM.visible = v === "holdem"; piles.clear(); relayout(); },
    // Stand setzen (ohne Bewegung): Stapel, Einsätze, Topf
    piles(stacks, bets, pot) { let ch = false; for (let p = 0; p < 5; p++) { ch = setPile("s" + p, stacks[p]) || ch; ch = setPile("b" + p, bets[p]) || ch; } ch = setPile("pot", pot) || ch; if (ch) chipsChanged(); },
    // Chips wandern sichtbar von a nach b: genau die, die dort gerade dazugekommen sind. Sie landen auf ihrem Platz in der Säule; bis dahin
    // fehlen sie im Haufen (hide)
    toss(a, b, amount, ms = 420) { const to = piles.get(b); if (!to?.add.length || halted) return Promise.resolve(); const n = to.sum > amount ? Math.max(1, Math.round(to.add.length * amount / to.sum)) : to.add.length, mine = to.add.splice(0, n); to.sum = Math.max(0, to.sum - amount); const A = pileAt(lay, a, variant);
      const cnt = VALUES.map((_, i) => to.c[i] - (to.hide[i] || 0)), list = mine.slice(0, 16), rest = mine.slice(16); for (const i of mine) to.hide[i] = (to.hide[i] || 0) + 1; chipsChanged(); const back = i => { if (piles.get(b) === to) to.hide[i] = Math.max(0, (to.hide[i] || 0) - 1); };
      return Promise.all(list.map((i, q) => { const B = chipPos(b, to, i, Math.max(0, Math.min(--cnt[i], colH(i) * 3 - 1))), f = { on: false, i, x: 0, y: 0, z: 0, r: 0, tx: 0 }, h = .45 + q % 4 * .1, y0 = .05 + q % 8 * CHIP_H; flying.add(f);
        return tween(ms, k => { f.on = true; const x = easeIO(k); f.x = A[0] + (B[0] - A[0]) * x; f.z = A[1] + (B[2] - A[1]) * x; f.y = y0 + (B[1] - y0) * x + Math.sin(Math.PI * x) * h; f.tx = Math.sin(Math.PI * x) * .8; f.r = B[3] - (1 - x) * 4; if (k >= 1) { flying.delete(f); back(i); } chipsDue = true; }, (list.length - 1 - q) * 24); })).then(() => { rest.forEach(back); chipsChanged(); }); },
    dealer(p) { if (p === dealerAt) return; const first = dealerAt < 0; dealerAt = p; dealer.visible = true; const [x, z] = dealerSpot(lay, p), a = dealer.position.clone(), b = V(x, .045, z); wake(); tween(first ? 1 : 420, k => { dealer.position.lerpVectors(a, b, easeIO(k)); dealer.position.y += Math.sin(Math.PI * k) * .3; }); },
    // Karten eines Mitspielers: cards = Karten-Nummern; offen = aufdecken; hot = Nummern der besten fünf (null: keine Hervorhebung)
    hole(p, cards, { out = false, show = false, hot = null } = {}) { const st = state[p], k = cards?.length || 0;
      if (!k || out) { if (!st.out) { st.out = true; st.open = false; holes[p].forEach((c, i) => { if (!c.g.visible) return; if (k && out) toMuck(c, 420, { delay: i * 30, lift: .5, spin: 2 }).then(() => { if (st.out) { c.g.visible = false; wake(); } }); else { c.tok++; c.g.visible = false; } }); wake(); } return; }
      const was = st.out; st.out = false; holes[p].forEach((c, i) => { if (i >= k) { c.g.visible = false; return; } setFaceIf(c, cards[i], show); mark(c, hot ? hot.includes(cards[i]) : null);
        if (was) apply(c, held(p, i, k)), c.g.visible = true; if (show && (!st.open || was)) moveTo(c, open(p, i, k), 460, { delay: i * 70, lift: .5, e: easeIO }); }); if (show) st.open = true; st.n = k; if (was) wake(); },
    // Austeilen: Reihenfolge [[Platz, Karte], …]; ein Platz, der hier nicht vorkommt (du), bekommt seine Karten im HTML
    deal(order, k, gap = 62, ms = 340) { for (const p of piles.values()) p.cols.clear(); chipsChanged(); const from = deckP();   // zwischen zwei Händen rücken die Säulen wieder zusammen
      return Promise.all(order.map(([p, i], n) => { take(n * gap); if (!p) return null; const st = state[p], c = holes[p][i]; st.out = false; st.open = false; st.n = k; mark(c, null); c.g.visible = false; c.pose = from; return tween(1, () => { }, 0).then(() => moveTo(c, held(p, i, k), ms, { delay: n * gap, lift: .9, spin: 3, from })); })); },
    // Tauschen: n Karten weg, n neue
    swap(p, n) { if (!p) { for (let j = 0; j < n; j++) { const c = holes[0][j]; setFaceIf(c, 0, false); apply(c, { p: V(lay.hand[0] + j * .5, lay.hand[1], lay.hand[2]), q: flat.clone(), s: 1 }); c.g.visible = true; toMuck(c, 340, { delay: j * 40, spin: 2 }).then(() => { c.g.visible = false; }); take(120 + j * 50); } return Promise.resolve(); }
      const k = state[p].n; return Promise.all(holes[p].slice(0, k).slice(k - n).map((c, j) => (take(320 + j * 100), toMuck(c, 260, { delay: j * 40, spin: 2 })).then(() => moveTo(c, held(p, k - n + j, k), 320, { delay: 60 + j * 60, from: deckP(), spin: 3 })))); },
    board(cards, hot = null, quick = false) { let n = 0; board.forEach((c, i) => { const id = cards[i]; if (id == null) { if (c.g.visible) { c.tok++; c.g.visible = false; c.pose = null; wake(); } return; } setFace(c, id); const to = slot(i), hp = hot?.includes(id); mark(c, hot ? hp : null);
      if (!c.g.visible) { if (quick) { apply(c, to); c.g.visible = true; wake(); } else { const flat = { p: to.p.clone().add(V(0, .1, 0)), q: to.q.clone().multiply(Q(0, Math.PI, 0)), s: to.s }; const d = n++ * 120; take(d); moveTo(c, flat, 260, { delay: d, from: deckP(), lift: .5 }).then(() => moveTo(c, to, 300, { lift: .85, e: easeIO })); } }
      else if (hp && !c.up) moveTo(c, { ...to, p: to.p.clone().add(V(0, .14, -.12)) }, 260, { lift: 0 }); c.up = hp; }); },
    // Deine Karten auf den Tisch: fliegen aus dem Ärmel (unten rechts), drehen sich und landen offen. ace: die letzte Karte ist das Ass –
    // sie kommt nach einer kleinen Pause, höher, mit Lichtblitz und Ring.
    async showMine(cards, { ace = null, hot = null } = {}) { const k = cards.length, [X0, Z, s] = lay.show, X = X0 - (k > 2 ? .4 : 0), ord = ace == null ? cards : [...cards.filter(c => c !== ace), ace]; state[0].out = false;
      const from = { p: V(...lay.hand), q: Q(-1, .3, 0), s: s * .9 }, st = (k > 2 ? .46 : .72) * s; await Promise.all(ord.map(faceTex)).catch(() => { });
      await Promise.all(ord.map(async (id, n) => { const c = holes[0][n], i = cards.indexOf(id), to = { p: V(X + (i - (k - 1) / 2) * st, .04 + i * .006, Z), q: Q(-Math.PI / 2, 0, 0), s }, A = id === ace; setFace(c, id); mark(c, hot ? hot.includes(id) : null); if (A) mark(c, null);
        await moveTo(c, to, A ? 620 : 420, { delay: A ? k * 110 + 420 : n * 110, from, lift: A ? 2.4 : 1, spin: A ? 12 : 5 }); if (A) { mark(c, true); api.flare(to.p.x, to.p.z); } })); },
    // Stand von Stapel und Ablage (was fliegt, rechnet die Szene selbst dazu)
    stock(deck, muck) { if (deck === deckN && muck === muckN) return; deckN = deck; muckN = muck; drawDeck(); drawMuck(); wake(); },
    // Ende der Hand: alles zurück auf den Stapel, dann einmal mischen. mine: so viele Karten hältst du noch (im HTML)
    async collect(mine, sound) { const cs = [...holes.flat(), ...board].filter(c => c.g.visible), n0 = muckM.count; if (!cs.length && !n0 && !mine) return; for (const s of state) { s.out = true; s.open = false; s.n = 0; } cs.forEach(c => mark(c, null)); board.forEach(c => { c.up = false; });
      if (!holes[0][0].g.visible) for (let j = 0; j < mine; j++) { const c = holes[0][j]; apply(c, { p: V(lay.hand[0] + j * .6, lay.hand[1], lay.hand[2]), q: flat.clone(), s: 1 }); cs.push(c); }
      muckN = air = waitN = 0; drawMuck(); for (let j = 0; j < Math.min(5, n0); j++) { const c = [...holes.flat(), ...board].find(x => !cs.includes(x)); if (!c) break; apply(c, muckAt(j)); cs.push(c); }
      const to = deckP(); to.p.y += .1; await Promise.all(cs.map((c, i) => moveTo(c, to, 300, { delay: i * 14, lift: .35, e: easeIO }).then(() => { c.g.visible = false; c.pose = null; })));
      deckN = 52; sound?.(); await tween(620, k => { riff = k; drawDeck(); if (k >= 1) { riff = null; drawDeck(); wake(); } }); },
    // eigene Karten auf dem Tisch hervorheben (nach dem Aufdecken); neue Farben (zwei/vier) auf alle offenen Karten
    markMine(hot) { holes[0].forEach(c => { if (c.g.visible) mark(c, hot ? hot.includes(c.id) : null); }); wake(); },
    recolor() { for (const c of [...holes.flat(), ...board]) if (c.g.visible && c.id != null) setFace(c, c.id); },
    clearMine() { holes[0].forEach(c => { if (c.g.visible) { c.tok++; c.g.visible = false; } }); wake(); },
    flare(x, z) { ringM.position.set(x, .06, z); ringM.visible = true; return tween(900, k => { ringM.scale.setScalar(1.5 + ease(k) * 9); ringM.material.opacity = .9 * (1 - k) * (1 - k); if (k >= 1) ringM.visible = false; }); },
    // Bilder der Karten dieser Hand in Ruhe vorab laden (sonst hakt das Aufdecken)
    async preload(cards, ok, rest = () => new Promise(r => setTimeout(r, 60))) { for (const c of cards) { if (faces.has(isFour() ? c + 52 : c)) continue; await rest(); if (!ok() || stage > 1) return; await faceTex(c).catch(() => { }); } },
    clear() { state.forEach(s => { s.out = true; s.open = false; s.n = 0; }); for (const c of allCards) { c.tok++; c.g.visible = false; c.pose = null; c.up = false; mark(c, null); } deckN = 52; muckN = waitN = air = 0; riff = null; drawDeck(); drawMuck(); wake(); },
    revive(h, o) { host = h; onSlow = o.onSlow || null; onResize = o.onResize || null; onLost = o.onLost || null; halted = false; stage = 0; bad = 0; times.length = 0; if (renderer.getPixelRatio() !== PR0) renderer.setPixelRatio(PR0); host.appendChild(renderer.domElement); start(); },
    dispose(hard = false) { live = false; cancelAnimationFrame(raf); raf = 0; finishAll(); ro?.disconnect(); renderer.domElement.remove(); flying.clear(); piles.clear(); api.clear(); drawChips(); dealerAt = -1; dealer.visible = false; if (hard || stage > 1) return api.destroy(); renderer.clear(); dropPoker(); parked = { key: api.key, S: api }; },
    destroy() { dead = true; renderer.dispose(); try { renderer.forceContextLoss(); } catch { } renderer.domElement.width = renderer.domElement.height = 0; },
  };
  const setFaceIf = (c, id, show) => { if (show) setFace(c, id); };

  // ---------- Format: Ausschnitt der festen Kamera ----------
  let layKey = "", ro = null;
  function relayout() {
    const [z, s, st] = lay.board; props.place(lay); slotsM.scale.set(5 * st, 1.02 * s, 1); slotsM.position.z = z; chipsChanged(); const d = dealerAt; dealerAt = -1; if (d >= 0) api.dealer(d); drawDeck(); drawMuck();
    for (let p = 1; p < 5; p++) if (!state[p].out) holes[p].forEach((c, i) => { if (i < state[p].n) { c.tok++; c.g.visible = true; apply(c, (state[p].open ? open : held)(p, i, state[p].n)); } }); board.forEach((c, i) => { if (c.g.visible) { c.tok++; apply(c, slot(i)); } });
  }
  function resize() {
    const off = !host.isConnected, w = off ? Math.max(innerWidth, innerHeight) : host.clientWidth, h = off ? Math.min(innerWidth, innerHeight) : host.clientHeight; if (!w || !h) return;
    const pr = renderer.getPixelRatio(), cv = renderer.domElement; if (cv.width !== Math.floor(w * pr) || cv.height !== Math.floor(h * pr)) renderer.setSize(w, h, false);
    const v = view(w, h); lay = v.lay; camera.aspect = w / h; camera.fov = Math.atan(v.tv) * 360 / Math.PI; camera.position.set(...lay.cam); camera.lookAt(V(...lay.at)); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    if (layKey !== lay.key) { layKey = lay.key; relayout(); } if (live && !raf) draw(); wake(); onResize?.();   // gleich zeichnen: eine neue Größe leert die Fläche
  }
  function start() { live = true; last = clockAt = performance.now(); drew = false; watchFrom = last + 4000; ro = new ResizeObserver(resize); ro.observe(host); resize(); wake(); }

  // Grafikprogramme im Hintergrund übersetzen, erstes Bild mit je einem Teil jeder Art
  relayout(); resize(); kinds.forEach((m, i) => { m.setMatrixAt(0, m4.makeTranslation(i * .5 - 2, .1, 0)); m.count = 1; m.visible = true; }); for (const c of [holes[0][0], board[0]]) { apply(c, slot(1)); c.g.visible = true; mark(c, true); } chipsDue = false; ringM.visible = dealer.visible = true;
  try { await renderer.compileAsync(scene, camera); } catch { } await pause(); drawShade(); renderer.render(scene, camera);
  for (const c of [holes[0][0], board[0]]) { c.g.visible = false; c.pose = null; mark(c, null); } ringM.visible = dealer.visible = false; piles.clear(); drawChips();
  if (localStorage.getItem("fk:gldebug")) window.__pkScene = { scene, renderer, camera, api };
  start(); return api;
}
