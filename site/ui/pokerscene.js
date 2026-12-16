// Pokertisch in 3D – gleicher Unterbau wie der UNOK-Tisch (scene3d.js): Karten, Sessel, Schatten, Bildtakt, der in Ruhe schläft.
// Die Szene zeigt Raum, Tisch, Karten der Mitspieler, offene Karten und Chipstapel. Eigene Hand, Gesichter, Schilder und Knöpfe
// bleiben HTML und werden auf die Punkte der Szene gelegt (at). Räume: pokerrooms.js.
import * as THREE from "../vendor/three/three.min.js";
import { bake, canvasTex, card2Geo, contact, dropParked, edgeMat, onDropOther, faceCanvas, FLOOR, makeEnv, paint, quiet, rnd, upload } from "./scene3d.js";
import { ROOMS, halo } from "./pokerrooms.js";
import { BACK_SVG, BACK_KEY } from "./cardart.js";
import { isFour, pcard } from "./pokerart.js";

const R = 4.2, KX = .64 / .6, TILT = .34;                              // Grundkreis der Platte; Kartenbreite (64:90 statt 2:3); offene Karten zum Betrachter geneigt
const COARSE = () => !!window.matchMedia?.("(pointer: coarse)").matches;
// Aufteilung je Format: Tischmaße, Winkel der Plätze (0 = gegenüber), Kamera, Karten- und Chipgrößen
const LAY = {
  quer: { sx: 1.46, sz: .93, ang: [180, -82, -29, 29, 82], cam: [0, 7.1, 8.5], at: [0, -.25, -1.05], fov: 40, board: [.02, 1.5, 1.06], pot: [0, -2.15], me: { bet: [.35, 1.75], stack: [2.15, 2.1] }, show: [.2, 1.9, 1.5], hand: [-3.6, .8, 5.2], deck: [3.62, 1.5, 1.3], muck: [-2.35, -2.35] },
  hoch: { sx: .92, sz: 1.36, ang: [180, -78, -33, 33, 78], cam: [0, 15.6, 9.6], at: [0, -.2, 1.3], fov: 50, board: [-.3, 1.2, .84], pot: [0, -2.3], me: { bet: [0, 2], stack: [2, 2.7] }, show: [0, 2.6, 1.4], hand: [-.4, .8, 8.4], deck: [-2.55, 1.35, 1.25], muck: [2.45, 1.2] },
};
const CHIP_R = .2, CHIP_H = .062, VALUES = [1, 5, 25, 100, 500, 1000, 5000];
// Chips je Ort: feste Werte in den üblichen Farben (1 weiß, 5 rot, 25 grün, 100 schwarz, 500 lila, ab 1000 gold). Im Hinterhof sind sie
// abgegriffen und der Einer ist ein Kronkorken, im Keller schwerer Ton, im Casino glänzend mit Goldrand – und ab 1000 liegen dort Plaketten.
const CHIPS = {
  hof: { col: [0xb9bec6, 0xa8463a, 0x4c7f58, 0x35322e, 0x6d5283, 0xa98438, 0x8a4a2a], trim: 0xd6ccb4, rough: .85, mess: .034, cap: true },
  keller: { col: [0xe9e0cb, 0xb3302f, 0x1f7a49, 0x1f1f25, 0x6a3a96, 0xd28a24, 0xb0482a], trim: 0xf3e6c8, rough: .5, mess: .014 },
  casino: { col: [0xf6f1e6, 0xcf1730, 0x0c8a52, 0x16161c, 0x6a2fb0, 0xd9a62e, 0x9a1230], trim: 0xf0c763, rough: .2, mess: .006, plates: true },
};
// Betrag → Chips (Sorten-Nummern, große zuerst): von den kleinen so viele, wie zum Wechseln da sein sollen, der Rest in großen.
// lo: kleinste Sorte an diesem Tisch. Fürs Auge – die genaue Zahl steht daneben.
export function chipsOf(n, lo, max = 34) {
  const out = []; let left = Math.max(0, Math.round(n)); const i0 = Math.max(0, VALUES.indexOf(lo));
  for (let i = i0; i < VALUES.length && left > 0; i++) { const v = VALUES[i], nx = VALUES[i + 1]; let k = Math.floor(left / v);
    if (nx) { k = Math.floor(left % nx / v); if (left - k * v >= nx * 3) k += nx / v * (nx / v < 4 ? 2 : 1); } for (let j = 0; j < Math.min(k, 12); j++) out.push(i); left -= k * v; if (i === i0 && left % v && left < v) { out.push(i); left = 0; } }
  if (n > 0 && !out.length) out.push(i0);
  return out.reverse().slice(0, max);
}
let parked = null, building = null, hurry = false, want = "";
export async function createPoker(host, o) {
  const key = o.place + "|" + BACK_KEY; want = o.place; hurry = true; while (building) { try { await building; } catch { } } hurry = false;
  if (parked) { const p = parked; parked = null; if (p.key === key && !p.S.renderer.getContext().isContextLost()) { p.S.revive(host, o); return p.S; } p.S.destroy(); }
  if (COARSE()) await dropParked();                                     // am Handy nur eine große Szene im Grafikspeicher
  const S = await build(host, o, () => new Promise(r => setTimeout(r, 0))); S.key = key; return S;
}
export async function prebuildPoker(place) {
  const key = place + "|" + BACK_KEY; want = place; while (building) { try { await building; } catch { } } if (want !== place || parked?.key === key) return;
  // anderer Ort gewählt: den halbfertigen Raum gleich fallen lassen, statt ihn noch zu Ende zu bauen
  const pause = async () => { await (hurry ? new Promise(r => setTimeout(r, 0)) : quiet(() => hurry || want !== place)); if (want !== place) throw new Error("abgelöst"); };
  building = (async () => { if (COARSE()) await dropParked(); const S = await build(document.createElement("div"), { place }, pause); S.key = key; S.dispose(); })();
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
async function make(host, { place = "keller", onSlow = null, onResize = null, onLost = null } = {}, pause, made) {
  const room = ROOMS[place] || ROOMS.keller, L = room.look, coarse = COARSE(), dense = coarse && (window.devicePixelRatio || 1) > 2.2;
  const renderer = new THREE.WebGLRenderer({ antialias: !dense }); made(renderer); renderer.debug.checkShaderErrors = false; window.__fkInfo = renderer.info;
  const PR0 = Math.min(window.devicePixelRatio || 1, 2); renderer.setPixelRatio(PR0);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NeutralToneMapping; const EXPO = 1.12; renderer.toneMappingExposure = EXPO;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.VSMShadowMap; renderer.shadowMap.autoUpdate = false;
  host.appendChild(renderer.domElement); renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
  // Das Handy kann den Grafikspeicher leeren (App gewechselt): dann gleich auf den flachen Tisch, statt schwarz stehen zu bleiben
  let dead = false; renderer.domElement.addEventListener("webglcontextlost", () => { if (dead || !live) return; live = false; finishAll(); setTimeout(() => onLost?.(), 0); });
  const scene = new THREE.Scene(); await pause(); scene.environment = makeEnv(renderer, L); scene.environmentIntensity = L.env;
  scene.background = new THREE.Color(L.fog); scene.fog = new THREE.Fog(L.fog, 24, 58);
  const camera = new THREE.PerspectiveCamera(40, 1, .1, 90);

  // ---------- Zeichentakt: in Bewegung jedes Bild, in Ruhe gar keins ----------
  let raf = 0, live = false, calm = 0, clock = 0, clockAt = 0, shadowDue = true, shadowAt = 0, halted = false, stage = 0, bad = 0, watchFrom = 0, last = 0, drew = false, drift = 0, life = 0; const tweens = new Set(), times = [];
  const wake = () => { calm = 0; if (live && !raf) raf = requestAnimationFrame(loop); };
  // Lebendiger Raum (Feuer, Neon, Walzen, Rauch): läuft bei Bewegung mit und sonst in einem eigenen, sparsamen Takt – höchstens
  // 20 Bilder je Sekunde und nie mehr als etwa ein Zehntel der Rechenzeit. Nach 25 s ohne Tippen oder Bewegung, bei offenem Fenster
  // (still), im Hintergrund und bei „weniger Bewegung“ schläft er ganz.
  const anims = []; let amb = 0, ambT = 0, ambFrom = 0, cost = 4, still = false, ambNext = false; const calmUI = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  let plain = false; const ambOn = () => live && !still && !plain && !calmUI && !stage && !document.hidden && performance.now() - ambFrom < 25000;
  const ambPlan = () => { if (!amb && ambOn()) amb = setTimeout(() => { amb = 0; if (ambOn() && !raf) { ambNext = true; raf = requestAnimationFrame(loop); } }, Math.max(50, Math.min(250, cost * 10))); };
  const touched = () => { ambFrom = performance.now(); if (live && !raf) ambPlan(); };
  const reshadow = () => { shadowDue = true; wake(); };
  const tween = (ms, step, delay = 0) => new Promise(res => { if (halted || ms <= 1) { step(1); return res(); } tweens.add({ t0: null, ms, delay, step, res }); wake(); });
  const finishAll = () => { halted = true; for (const t of [...tweens]) { tweens.delete(t); try { t.step(1); } catch { } t.res(); } };
  function loop(t) {
    raf = 0; if (!live) return;
    if (drew) watch(t - last); drew = false; last = t;
    const now = performance.now(), dt = Math.min(50, Math.max(0, now - clockAt)); clock += dt; clockAt = now;
    for (const w of [...tweens]) { w.t0 ??= clock + w.delay; const k = Math.min(1, (clock - w.t0) / w.ms); if (k < 0) continue; w.step(k); if (k >= 1) { tweens.delete(w); w.res(); } }
    const only = ambNext && !tweens.size; ambNext = false; if (tweens.size) ambFrom = now;
    if (!calmUI && !plain) { const d = Math.min(.12, (now - (ambT || now)) / 1000); ambT = now; life += d; for (const f of anims) f(life, d); for (const l of sides) l.intensity = l.userData.now * (l.userData.f ?? 1); if (only) for (const s of smoke) { s.position.x = s.userData.x + Math.sin((s.userData.t += d * .22) * 2) * .9; s.rotation.z += d * .05; } }
    const moving = tweens.size > 0; drift = moving ? Math.min(1, drift + dt / 600) : Math.max(0, drift - dt / 900);
    if (drift) for (const s of smoke) { s.position.x = s.userData.x + Math.sin((s.userData.t += dt * .00022 * drift) * 2) * .9; s.rotation.z += dt * .00005 * drift; }
    if (shadowDue && now - shadowAt >= (moving ? 160 : 60)) { renderer.shadowMap.needsUpdate = true; shadowDue = false; shadowAt = now; }
    const c0 = performance.now(); renderer.render(scene, camera); cost += (performance.now() - c0 - cost) * .15; drew = moving || drift > 0;
    if (only && !shadowDue && !raf) { ambPlan(); return; }
    if ((moving || drift || shadowDue || calm++ < 2) && !raf) raf = requestAnimationFrame(loop);   // !raf: ein Schritt oben kann schon geweckt haben – sonst liefen zwei Takte
    if (!raf) ambPlan();
  }
  // langsames Gerät: erst Auflösung senken, dann flacher Tisch (wie beim UNOK-Tisch: Median über 90 Bilder, zweimal hintereinander)
  function watch(ms) {
    if (!onSlow || stage > 1 || performance.now() < watchFrom) return; times.push(ms); if (times.length < 90) return;
    const med = times.sort((a, b) => a - b)[45]; times.length = 0; bad = med > 22 ? bad + 1 : 0; if (bad < 2) return; bad = 0;
    if (!stage && renderer.getPixelRatio() > 1) { renderer.setPixelRatio(Math.max(1, renderer.getPixelRatio() - .5)); if (renderer.getPixelRatio() <= 1) stage = 1; resize(); watchFrom = performance.now() + 2000; return; }
    if (med > 50) { stage = 2; live = false; finishAll(); setTimeout(onSlow, 0); }
  }

  // ---------- Licht ----------
  const hemi = new THREE.HemisphereLight(L.hemi[0], L.hemi[1], L.hemi[2]); scene.add(hemi);
  const spot = new THREE.SpotLight(L.spot[0], L.spot[1], 40, .62, .75, 2), SM = coarse ? 1024 : 2048; spot.position.set(1.2, 12.5, 2.6); spot.target.position.set(0, 0, -.5); scene.add(spot, spot.target);
  spot.castShadow = true; spot.shadow.mapSize.set(SM, SM); spot.shadow.bias = -.0006; spot.shadow.normalBias = .012; spot.shadow.radius = coarse ? 3 : 5; spot.shadow.blurSamples = coarse ? 8 : 14; spot.shadow.camera.near = 5; spot.shadow.camera.far = 24;
  const sides = []; const moodBase = () => [hemi, ...sides].forEach(l => { l.userData.i = l.userData.now = l.intensity; });

  // ---------- Raum ----------
  const statics = new THREE.Group(); scene.add(statics);
  await room.build({ room: statics, renderer, pause, light: l => { sides.push(l); scene.add(l); }, anim: f => anims.push(f) }); room.lamp({ room: statics, anim: f => anims.push(f) }); moodBase(); await pause();

  // ---------- Tisch: Platte, Polster, Nieten, Fuß (als Ellipse gestreckt, je Format) ----------
  const table = new THREE.Group(); scene.add(table); const surf = canvasTex(room.surf(), renderer);
  const top = new THREE.Mesh(new THREE.CircleGeometry(R, 120), new THREE.MeshStandardMaterial({ map: surf, roughness: room.rough, envMapIntensity: .5 })); top.rotation.x = -Math.PI / 2; top.receiveShadow = true; table.add(top);
  const rimMat = new THREE.MeshPhysicalMaterial({ color: L.rim, roughness: .34, clearcoat: .6, clearcoatRoughness: .3 });
  const rim = new THREE.Mesh(new THREE.LatheGeometry([[R - .02, -.02], [R + .03, .06], [R + .1, .1], [R + .16, .2], [R + .28, .3], [R + .42, .33], [R + .56, .29], [R + .66, .18], [R + .7, .02], [R + .66, -.16], [R + .56, -.24], [R + .54, -.75], [R + .44, -.85]].map(([x, y]) => new THREE.Vector2(x, y)), 160), rimMat); rim.castShadow = rim.receiveShadow = true; table.add(rim);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.7, -FLOOR - .8, 40, 1, true), rimMat); foot.position.y = (FLOOR - .8) / 2; table.add(foot); contact(table, 0, FLOOR + .11, 0, 2 * R + 4, 2 * R + 4, .6);
  const n = 132, stud = new THREE.InstancedMesh(new THREE.SphereGeometry(.045, 10, 6), new THREE.MeshStandardMaterial({ color: L.stud, metalness: .9, roughness: .25, envMapIntensity: 1.6 }), n), m4 = new THREE.Matrix4();
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; stud.setMatrixAt(i, m4.makeTranslation(Math.sin(a) * (R + .16), .21, Math.cos(a) * (R + .16))); } stud.computeBoundingSphere(); table.add(stud);
  const vig = new THREE.Mesh(new THREE.CircleGeometry(R, 80), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, map: canvasTex(paint(256, 256, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, w * .12, w / 2, w / 2, w / 2); r.addColorStop(0, "rgba(0,0,0,0)"); r.addColorStop(.7, "rgba(0,0,0,.2)"); r.addColorStop(1, "rgba(0,0,0,.6)"); g.fillStyle = r; g.fillRect(0, 0, w, w); }), renderer) }));
  vig.rotation.x = -Math.PI / 2; vig.position.y = .003; vig.renderOrder = -1; table.add(vig);
  // gezeichnete Plätze der fünf offenen Karten
  const slotsM = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: .55, depthWrite: false, map: canvasTex(paint(1024, 256, (g, w, h) => { g.strokeStyle = "rgba(255,236,190,.8)"; g.lineWidth = 4; for (let i = 0; i < 5; i++) { g.beginPath(); g.roundRect(w * (i + .5) / 5 - 80, 14, 160, h - 28, 16); g.stroke(); } }), renderer) })); slotsM.rotation.x = -Math.PI / 2; slotsM.position.y = .006; scene.add(slotsM);
  // Kram auf dem Tisch und Stühle: je Format neu gesetzt
  const props = new THREE.Group(), seats = new THREE.Group(); scene.add(props, seats); const chairP = new THREE.Group(); await pause();
  // Rauch: wenige große, weiche Schwaden im Lichtkegel; ziehen nur, solange sich am Tisch etwas bewegt
  const smoke = [], smTex = new THREE.CanvasTexture(paint(256, 256, (g, w) => { for (let i = 0; i < 46; i++) { const a = rnd() * 7, d = rnd() * w * .26, x = w / 2 + Math.cos(a) * d, y = w / 2 + Math.sin(a) * d, r = 22 + rnd() * 50, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, "rgba(255,255,255,.16)"); q.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); } }));
  for (const [x, y, z, s] of [[-3.8, 2, -4.6, 8], [3.4, 2.6, -5.4, 9], [-.4, 1.2, -3.4, 7], [6.4, 1.6, -3, 7]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(s * 1.5, s * .8), new THREE.MeshBasicMaterial({ map: smTex, color: L.smoke[0], opacity: L.smoke[1], transparent: true, depthWrite: false, toneMapped: false, fog: false })); m.position.set(x, y, z); m.userData = { x, t: rnd() * 9 }; m.renderOrder = 4; scene.add(m); smoke.push(m); }

  // ---------- Karten ----------
  const backT = canvasTex(await faceCanvas(BACK_SVG), renderer); upload(backT, renderer);
  const faces = new Map(); const faceTex = c0 => { const c = isFour() ? c0 + 52 : c0; if (!faces.has(c)) { const p = faceCanvas(pcard(c0).replace("<svg ", `<svg preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" `).replace(/ xmlns="[^"]*"(?=[^>]* xmlns=)/, ""), 256, 360).then(cv => { const t = canvasTex(cv, renderer); upload(t, renderer); return t; }); faces.set(c, p); p.catch(() => faces.delete(c)); } return faces.get(c); };
  const matOf = map => new THREE.MeshPhysicalMaterial({ map, alphaTest: .5, roughness: .85, specularIntensity: .25, envMapIntensity: .3 }), backMat = matOf(backT);
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = (x = 0, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, "YXZ"));
  const ease = k => 1 - Math.pow(1 - k, 3), easeIO = k => k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
  const shMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .4, depthWrite: false, map: canvasTex(paint(96, 128, (g, w, h) => { g.filter = "blur(7px)"; g.fillStyle = "#fff"; g.beginPath(); g.roundRect(16, 16, w - 32, h - 32, 8); g.fill(); }), renderer) }), glowMat = new THREE.MeshBasicMaterial({ color: 0xffc23d, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, map: shMat.map });
  // Eine Karte: Vorderseite +z, Rückseite −z; darunter weicher Schatten bzw. goldener Schein für die Gewinnkarten
  const mkCard = () => { const g = new THREE.Group(), front = matOf(backT), m = new THREE.Mesh(card2Geo, [front, edgeMat, backMat]); m.scale.x = KX; m.castShadow = m.receiveShadow = true; g.add(m);
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(.98, 1.26), glowMat.clone()); gl.position.z = -.012; gl.renderOrder = 1; g.add(gl); g.visible = false; scene.add(g); front.color.setScalar(.78); return { g, front, gl: gl.material, card: null, pose: null, tok: 0 }; };
  const holes = [0, 1, 2, 3, 4].map(() => [0, 1, 2, 3, 4].map(mkCard)), board = [0, 1, 2, 3, 4].map(mkCard);
  const setFace = async (c, id) => { const key = isFour() ? id + 52 : id; c.id = id; if (c.card === key) return; c.card = key; const t = await faceTex(id).catch(() => null); if (t && c.card === key) { c.front.map = t; c.front.needsUpdate = false; wake(); } };
  const apply = (c, p) => { c.g.position.copy(p.p); c.g.quaternion.copy(p.q); c.g.scale.setScalar(p.s); c.pose = p; };
  // Flug/Drehung von der jetzigen Lage zur neuen; lift: Bogenhöhe, spin: zusätzliche Drehungen um die Hochachse der Karte
  const moveTo = (c, to, ms, { delay = 0, lift = .6, spin = 0, from = null, e = ease } = {}) => { const a = from || c.pose || to, tok = ++c.tok, q = Q(); c.g.visible = true; if (from) apply(c, from); c.pose = to;
    return tween(ms, k => { if (tok !== c.tok) return; const x = e(k); c.g.position.lerpVectors(a.p, to.p, x); c.g.position.y += Math.sin(Math.PI * x) * lift; c.g.quaternion.slerpQuaternions(a.q, to.q, x); if (spin) c.g.quaternion.multiply(q.setFromEuler(new THREE.Euler(0, 0, (1 - x) * spin))); c.g.scale.setScalar(a.s + (to.s - a.s) * x); if (k >= 1) reshadow(); }, delay); };
  const mark = (c, hot) => { c.gl.opacity = hot === true ? .95 : 0; c.front.color.setScalar(hot === false ? .26 : .78); };

  // ---------- Chips: alle in einer vervielfältigten Form (Körper in Farbe, Randstreifen weiß) ----------
  const CS = CHIPS[place] || CHIPS.keller, MAXC = 420, body = new THREE.InstancedMesh(new THREE.CylinderGeometry(CHIP_R, CHIP_R, CHIP_H, 22), new THREE.MeshStandardMaterial({ roughness: CS.rough, envMapIntensity: CS.rough < .3 ? 1.1 : .8 }), MAXC);
  const spots = (() => { const geos = []; for (let i = 0; i < 6; i++) geos.push(new THREE.CylinderGeometry(CHIP_R + .003, CHIP_R + .003, CHIP_H + .003, 3, 1, false, i * Math.PI / 3, .36)); geos.push(new THREE.CylinderGeometry(CHIP_R * .58, CHIP_R * .58, CHIP_H + .005, 18)); const ni = geos.map(g => g.toNonIndexed()), out = new THREE.BufferGeometry(); for (const k of ["position", "normal"]) { const a = new Float32Array(ni.reduce((s, g) => s + g.attributes[k].array.length, 0)); let o = 0; for (const g of ni) { a.set(g.attributes[k].array, o); o += g.attributes[k].array.length; } out.setAttribute(k, new THREE.BufferAttribute(a, 3)); } return out; })();
  const trim = new THREE.InstancedMesh(spots, new THREE.MeshStandardMaterial({ color: CS.trim, roughness: CS.plates ? .3 : .55, metalness: CS.plates ? .55 : 0 }), MAXC);
  // Kronkorken: oben schmaler, unten gezackt. Plakette: flaches Rechteck in goldenem Rahmen
  const capGeo = () => { const g = new THREE.CylinderGeometry(CHIP_R * .8, CHIP_R * .98, CHIP_H * 1.05, 42), a = g.attributes.position; for (let i = 0; i < a.count; i++) if (a.getY(i) < 0) { const k = Math.round(Math.atan2(a.getZ(i), a.getX(i)) / (Math.PI / 21)) % 2 ? .9 : 1; a.setX(i, a.getX(i) * k); a.setZ(i, a.getZ(i) * k); } g.computeVertexNormals(); return g; };
  const caps = CS.cap ? new THREE.InstancedMesh(capGeo(), new THREE.MeshStandardMaterial({ roughness: .38, metalness: .75, envMapIntensity: 1.3 }), 160) : null;
  const plate = CS.plates ? [new THREE.InstancedMesh(new THREE.BoxGeometry(.5, .05, .33), new THREE.MeshStandardMaterial({ roughness: .18, envMapIntensity: 1.1 }), 60), new THREE.InstancedMesh(new THREE.BoxGeometry(.55, .038, .38), new THREE.MeshStandardMaterial({ color: CS.trim, roughness: .28, metalness: .7 }), 60)] : [];
  for (const m of [body, trim, ...(caps ? [caps] : []), ...plate]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; scene.add(m); }
  let unit = 1, lay = LAY.quer, variant = "holdem"; const piles = new Map(), flying = new Set(), col = new THREE.Color(), cq = new THREE.Quaternion(), cs = V(1, 1, 1), cp = V();
  // Stapel eines Haufens: höchstens 8 hoch, weitere daneben (versetzt wie hingestellt)
  const isPlate = c => !!CS.plates && VALUES[c] >= 1000;
  const pileChips = (key, amount) => { const at = spotOf(key), all = chipsOf(amount, unit, key === "pot" ? 60 : key[0] === "b" ? 18 : 34), big = all.filter(isPlate), cols = big.length ? all.filter(c => !isPlate(c)) : all, H = key === "pot" ? 7 : 8, N = Math.ceil(cols.length / H), out = [];
    cols.forEach((c, i) => { const s = Math.floor(i / H), [ox, oz] = [[0, 0], [1, .12], [-1, .1], [.5, .92], [-.5, .9], [0, -.9], [1.1, -.8], [-1.1, -.85], [1.6, .9]][s % 9], j = Math.sin(i * 12.9 + at[0] * 7) * CS.mess; out.push([at[0] + (ox - (N === 2 ? .5 : 0)) * CHIP_R * 2.12 + j, CHIP_H / 2 + .006 + i % H * CHIP_H, at[1] + oz * CHIP_R * 2.1 + j, c, i * 1.7]); });
    const side = key[0] === "b" || key === "pot" ? [-.62, .1] : [0, at[1] > 0 ? -.66 : .66]; big.forEach((c, i) => out.push([at[0] + side[0] + (i >> 2) * .6 * (key === "pot" ? -1 : 1) + i % 4 * .02, .03 + i % 4 * .052, at[1] + side[1] + i % 4 * .03, c, .12 + i % 3 * .05])); return out; };
  const ce = new THREE.Euler(), drawChips = () => { let i = 0, nc = 0, np = 0; const add = (x, y, z, c, r, tx = 0) => { cq.setFromEuler(ce.set(tx, r, 0)); m4.compose(cp.set(x, y, z), cq, cs); col.set(CS.col[c]);
      if (isPlate(c)) { if (np < 60) { for (const m of plate) m.setMatrixAt(np, m4); plate[0].setColorAt(np++, col); } return; } if (caps && !c) { if (nc < 160) { caps.setMatrixAt(nc, m4); caps.setColorAt(nc++, col.set([0xc9ced6, 0xd8b04a, 0xb8423a, 0x4a7fb0][nc * 7 % 11 % 4])); } return; }
      if (i >= MAXC) return; body.setMatrixAt(i, m4); trim.setMatrixAt(i, m4); body.setColorAt(i, col); i++; };
    for (const p of piles.values()) for (let k = 0, n = p.list.length - (p.hide || 0); k < n; k++) add(...p.list[k]); for (const f of flying) if (f.on) add(f.x, f.y, f.z, f.c, f.r, f.tx);
    body.count = trim.count = i; body.instanceMatrix.needsUpdate = trim.instanceMatrix.needsUpdate = true; if (body.instanceColor) body.instanceColor.needsUpdate = true;
    for (const [m, n] of [...(caps ? [[caps, nc]] : []), ...plate.map(m => [m, np])]) { m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } };
  const setPile = (key, amount) => { const p = piles.get(key); if (p?.amount === amount) return false; piles.set(key, { amount, list: pileChips(key, amount) }); return true; };

  // Geberknopf
  const dealer = new THREE.Mesh(new THREE.CylinderGeometry(.27, .27, .08, 30), [new THREE.MeshStandardMaterial({ color: 0xfff8e6, roughness: .4 }), new THREE.MeshStandardMaterial({ roughness: .4, map: canvasTex(paint(128, 128, (g, w) => { g.fillStyle = "#fffaf0"; g.fillRect(0, 0, w, w); g.strokeStyle = "#c9973f"; g.lineWidth = 6; g.beginPath(); g.arc(w / 2, w / 2, 54, 0, 7); g.stroke(); g.fillStyle = "#3b2414"; g.font = "700 78px Fredoka, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.translate(w / 2, w / 2); g.rotate(Math.PI / 2); g.fillText("D", 0, 5); }), renderer) }), new THREE.MeshStandardMaterial({ color: 0xfff8e6 })]); dealer.castShadow = true; dealer.position.set(0, .045, 0); dealer.rotation.y = Math.PI / 2 * 3; scene.add(dealer); let dealerAt = -1;
  // Stoßring und Schein fürs Ass im Ärmel und große Momente
  const ringM = halo(scene, 0xffd36a, 1, 1, 0, .05, 1.6, 0, true);

  // ---------- Plätze ----------
  const el = (p, r, d = 0) => { const a = (lay.ang[p] + d) * Math.PI / 180; return [Math.sin(a) * R * lay.sx * r, -Math.cos(a) * R * lay.sz * r]; };
  function spotOf(key) { const p = +key[1]; if (key === "pot") return variant === "draw" ? [0, -.6] : lay.pot; if (p === 0) return key[0] === "b" ? lay.me.bet : lay.me.stack; const s = lay.ang[p] < 0 ? -1 : 1; return key[0] === "b" ? el(p, .5, Math.abs(lay.ang[p]) > 50 ? -s * 7 : s * 4) : el(p, .72, Math.abs(lay.ang[p]) > 50 ? s * 17 : s * 21); }
  // gehalten: Rücken zu uns, leicht gefächert vor dem Spieler; offen: groß und lesbar zur Kamera gedreht
  const held = (p, i, n) => { const [x, z] = el(p, .83), a = -lay.ang[p] * Math.PI / 180, k = i - (n - 1) / 2, side = Math.abs(lay.ang[p]) > 50 ? .62 : 1, yaw = a * side, st = n > 2 ? .24 : .34, s = lay === LAY.quer ? 1.12 : 1; return { p: V(x + Math.cos(yaw) * k * st + Math.sin(yaw) * k * .03, .5 * s + .02 - Math.abs(k) * .02, z - Math.sin(yaw) * k * st + Math.cos(yaw) * k * .03), q: Q(-.22, yaw + Math.PI, 0).multiply(Q(0, 0, k * (n > 2 ? .11 : .14))), s }; };
  const open = (p, i, n) => { const [x, z] = el(p, Math.abs(lay.ang[p]) > 50 ? .8 : .67), k = i - (n - 1) / 2, s = lay === LAY.quer ? 1.42 : 1.2, st = (n > 2 ? .4 : .7) * s, sx = n > 2 && Math.abs(lay.ang[p]) > 50 ? -Math.sign(lay.ang[p]) * (lay === LAY.quer ? .35 : .75) : 0; return { p: V(x + sx + k * st, .5 * s + .02, z + k * .03), q: Q(-.5, 0, 0), s }; };
  const slot = i => { const [z, s, st] = lay.board; return { p: V((i - 2) * st, .03 + Math.sin(TILT) * .45 * s, z), q: Q(-Math.PI / 2 + TILT, 0, 0), s }; };
  // Kartenstapel (52) und Ablage: je eine vervielfältigte Karte. Wie viele liegen, gibt der Tisch vor (stock); Karten, die gerade
  // fliegen, zählen bis zum Abheben noch zum Stapel (wait) und erst ab der Landung zur Ablage (air)
  const TH = .0052, SQ = .42, pileM = () => { const m = new THREE.InstancedMesh(card2Geo, [backMat, edgeMat, backMat], 52); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; scene.add(m); return m; };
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
  const toMuck = (c, ms, o) => { air++; const a = muckAt(Math.max(0, muckN - air)); return moveTo(c, a, ms, o).then(() => { air = Math.max(0, air - 1); drawMuck(); reshadow(); }); };
  const state = [0, 1, 2, 3, 4].map(() => ({ n: 0, open: false, out: true }));

  const api = {
    renderer, setUp(v, sb) { variant = v; unit = sb < 5 ? 1 : 5; slotsM.visible = v === "holdem"; piles.clear(); relayout(); },
    // Bildschirmpunkte (bezogen auf die Fläche) für die HTML-Teile
    at(kind, p) { const pt = kind === "seat" ? (() => { const [x, z] = el(p, Math.abs(lay.ang[p]) > 50 ? 1.2 : 1.17); return lay === LAY.hoch && Math.abs(lay.ang[p]) > 50 ? V(x, 2.05, z - .95) : V(x, 1.85, z); })() : kind === "bet" ? (([x, z]) => V(x, .02, z + .42))(spotOf("b" + p)) : kind === "pot" ? (([x, z]) => V(x + 1.15, .1, z - .1))(spotOf("pot")) : kind === "msg" ? V(0, .02, variant === "draw" ? .5 : lay.board[0] + 1.02) : kind === "won" ? V(lay.show[0], .02, lay.show[1] + 1.5) : kind === "board" ? V(0, .1, lay.board[0]) : kind === "deck" ? V(lay.deck[0], .25, lay.deck[1]) : V(); return proj(pt); },
    // Stand setzen (ohne Bewegung): Stapel, Einsätze, Topf
    piles(stacks, bets, pot) { let ch = false; for (let p = 0; p < 5; p++) { ch = setPile("s" + p, stacks[p]) || ch; ch = setPile("b" + p, bets[p]) || ch; } ch = setPile("pot", pot) || ch; if (ch) { drawChips(); reshadow(); } },
    // Chips wandern sichtbar: aus dem Haufen a in den Haufen b (der Stand b ist schon gesetzt und erscheint erst bei der Landung)
    toss(a, b, amount, ms = 420) { const to = piles.get(b), cols = chipsOf(amount, unit, 12), A = spotOf(a), B = spotOf(b); if (!to || !cols.length || halted) return Promise.resolve(); const inc = Math.min(cols.length, to.list.length - (to.hide || 0)); to.hide = (to.hide || 0) + inc; drawChips();
      return Promise.all(cols.map((c, i) => { const f = { on: false, c, x: 0, y: 0, z: 0, r: i, tx: 0 }, jx = Math.sin(i * 7.3) * .2, jz = Math.cos(i * 5.1) * .16, h = .5 + (i % 4) * .12; flying.add(f);
        return tween(ms, k => { f.on = true; const x = easeIO(k); f.x = A[0] + (B[0] + jx - A[0]) * x; f.z = A[1] + (B[1] + jz - A[1]) * x; f.y = .05 + i % 8 * CHIP_H * (1 - x) + Math.sin(Math.PI * x) * h; f.tx = Math.sin(Math.PI * x) * .9; f.r = i + x * 5; drawChips(); if (k >= 1) flying.delete(f); }, i * 26); })).then(() => { to.hide -= inc; if (piles.get(b) === to) { drawChips(); reshadow(); } }); },
    dealer(p) { if (p === dealerAt) return; const first = dealerAt < 0; dealerAt = p; const [x, z] = p ? el(p, .56, lay.ang[p] < 0 ? 15 : -15) : [lay.me.bet[0] - 1.25, lay.me.bet[1] + .1], a = dealer.position.clone(), b = V(x, .045, z); tween(first ? 1 : 420, k => { dealer.position.lerpVectors(a, b, easeIO(k)); dealer.position.y += Math.sin(Math.PI * k) * .3; if (k >= 1) reshadow(); }); },
    // Karten eines Mitspielers: cards = Karten-Nummern; offen = aufdecken; hot = Nummern der besten fünf (null: keine Hervorhebung)
    hole(p, cards, { out = false, show = false, hot = null } = {}) { const st = state[p], k = cards?.length || 0;
      if (!k || out) { if (!st.out) { st.out = true; st.open = false; holes[p].forEach((c, i) => { if (!c.g.visible) return; if (k && out) toMuck(c, 420, { delay: i * 30, lift: .5, spin: 2 }).then(() => { if (st.out) { c.g.visible = false; reshadow(); } }); else { c.tok++; c.g.visible = false; } }); reshadow(); } return; }
      const was = st.out; st.out = false; holes[p].forEach((c, i) => { if (i >= k) { c.g.visible = false; return; } setFaceIf(c, cards[i], show); mark(c, hot ? hot.includes(cards[i]) : null);
        if (was) apply(c, held(p, i, k)), c.g.visible = true; if (show && (!st.open || was)) moveTo(c, open(p, i, k), 460, { delay: i * 70, lift: .5, e: easeIO }); }); if (show) st.open = true; st.n = k; if (was) reshadow(); },
    // Austeilen: Reihenfolge [[Platz, Karte], …]; ein Platz, der hier nicht vorkommt (du), bekommt seine Karten im HTML
    deal(order, k, gap = 62, ms = 340) { const from = deckP(); return Promise.all(order.map(([p, i], n) => { take(n * gap); if (!p) return null; const st = state[p], c = holes[p][i]; st.out = false; st.open = false; st.n = k; mark(c, null); c.g.visible = false; c.pose = from; return tween(1, () => { }, 0).then(() => moveTo(c, held(p, i, k), ms, { delay: n * gap, lift: .9, spin: 3, from })); })); },
    // Tauschen: n Karten weg, n neue
    swap(p, n) { if (!p) { for (let j = 0; j < n; j++) { const c = holes[0][j]; setFaceIf(c, 0, false); apply(c, { p: V(lay.hand[0] + j * .5, lay.hand[1], lay.hand[2]), q: flat.clone(), s: 1 }); c.g.visible = true; toMuck(c, 340, { delay: j * 40, spin: 2 }).then(() => { c.g.visible = false; }); take(120 + j * 50); } return Promise.resolve(); }
      const k = state[p].n; return Promise.all(holes[p].slice(0, k).slice(k - n).map((c, j) => (take(320 + j * 100), toMuck(c, 260, { delay: j * 40, spin: 2 })).then(() => moveTo(c, held(p, k - n + j, k), 320, { delay: 60 + j * 60, from: deckP(), spin: 3 })))); },
    board(cards, hot = null, quick = false) { let n = 0; board.forEach((c, i) => { const id = cards[i]; if (id == null) { if (c.g.visible) { c.tok++; c.g.visible = false; c.pose = null; reshadow(); } return; } setFace(c, id); const to = slot(i), hp = hot?.includes(id); mark(c, hot ? hp : null);
      if (!c.g.visible) { if (quick) { apply(c, to); c.g.visible = true; reshadow(); } else { const flat = { p: to.p.clone().add(V(0, .1, 0)), q: to.q.clone().multiply(Q(0, Math.PI, 0)), s: to.s }; const d = n++ * 120; take(d); moveTo(c, flat, 260, { delay: d, from: deckP(), lift: .5 }).then(() => moveTo(c, to, 300, { lift: .85, e: easeIO })); } }
      else if (hp && !c.up) moveTo(c, { ...to, p: to.p.clone().add(V(0, .14, -.12)) }, 260, { lift: 0 }); c.up = hp; }); },
    // Deine Karten auf den Tisch: fliegen aus dem Ärmel (unten rechts), drehen sich und landen offen. ace: die letzte Karte ist das Ass –
    // sie kommt nach einer kleinen Pause, höher, mit Lichtblitz und Ring.
    async showMine(cards, { ace = null, hot = null } = {}) { const k = cards.length, [X0, Z, s] = lay.show, X = X0 - (k > 2 ? .4 : 0), ord = ace == null ? cards : [...cards.filter(c => c !== ace), ace]; state[0].out = false;
      const from = { p: V(...lay.hand), q: Q(-1, .3, 0), s: s * .9 }, st = (k > 2 ? .46 : .72) * s; await Promise.all(ord.map(faceTex)).catch(() => { });
      await Promise.all(ord.map(async (id, n) => { const c = holes[0][n], i = cards.indexOf(id), to = { p: V(X + (i - (k - 1) / 2) * st, .04 + Math.sin(.42) * .45 * s + i * .012, Z), q: Q(-Math.PI / 2 + .42, 0, 0), s }, A = id === ace; setFace(c, id); mark(c, hot ? hot.includes(id) : null); if (A) c.gl.opacity = 0;
        await moveTo(c, to, A ? 620 : 420, { delay: A ? k * 110 + 420 : n * 110, from, lift: A ? 2.4 : 1, spin: A ? 12 : 5 }); if (A) { mark(c, true); api.flare(to.p.x, to.p.z); } })); },
    // Stand von Stapel und Ablage (was fliegt, rechnet die Szene selbst dazu)
    stock(deck, muck) { if (deck === deckN && muck === muckN) return; deckN = deck; muckN = muck; drawDeck(); drawMuck(); reshadow(); },
    // Ende der Hand: alles zurück auf den Stapel, dann einmal mischen. mine: so viele Karten hältst du noch (im HTML)
    async collect(mine, sound) { const cs = [...holes.flat(), ...board].filter(c => c.g.visible), n0 = muckM.count; if (!cs.length && !n0 && !mine) return; api.mood(null); for (const s of state) { s.out = true; s.open = false; s.n = 0; } cs.forEach(c => mark(c, null)); board.forEach(c => { c.up = false; });
      if (!holes[0][0].g.visible) for (let j = 0; j < mine; j++) { const c = holes[0][j]; apply(c, { p: V(lay.hand[0] + j * .6, lay.hand[1], lay.hand[2]), q: flat.clone(), s: 1 }); cs.push(c); }
      muckN = air = waitN = 0; drawMuck(); for (let j = 0; j < Math.min(5, n0); j++) { const c = [...holes.flat(), ...board].find(x => !cs.includes(x)); if (!c) break; apply(c, muckAt(j)); cs.push(c); }
      const to = deckP(); to.p.y += .1; await Promise.all(cs.map((c, i) => moveTo(c, to, 300, { delay: i * 14, lift: .35, e: easeIO }).then(() => { c.g.visible = false; c.pose = null; })));
      deckN = 52; sound?.(); await tween(620, k => { riff = k; drawDeck(); if (k >= 1) { riff = null; drawDeck(); reshadow(); } }); },
    // eigene Karten auf dem Tisch hervorheben (nach dem Aufdecken); neue Farben (zwei/vier) auf alle offenen Karten
    markMine(hot) { holes[0].forEach(c => { if (c.g.visible) mark(c, hot ? hot.includes(c.id) : null); }); wake(); },
    recolor() { for (const c of [...holes.flat(), ...board]) if (c.g.visible && c.id != null) setFace(c, c.id); },
    clearMine() { holes[0].forEach(c => { if (c.g.visible) { c.tok++; c.g.visible = false; } }); reshadow(); },
    flare(x, z) { ringM.position.set(x, .06, z); return tween(900, k => { ringM.scale.setScalar(1.5 + ease(k) * 9); ringM.material.opacity = .9 * (1 - k) * (1 - k); renderer.toneMappingExposure = EXPO * (1 + .5 * Math.sin(Math.PI * Math.min(1, k * 1.6)) * (1 - k)); }); },
    // Stimmung: "allin" – der Raum wird dunkel, nur der Tisch bleibt im Licht; null – normal
    mood(k) { if (api._mood === k) return; api._mood = k; const ls = [hemi, ...sides], a = ls.map(l => l.userData.now), e0 = scene.environmentIntensity, s0 = spot.intensity, dim = k === "allin" ? .14 : 1; return tween(700, t => { const x = easeIO(t); ls.forEach((l, i) => { l.userData.now = a[i] + (l.userData.i * dim - a[i]) * x; l.intensity = l.userData.now * (l.userData.f ?? 1); }); scene.environmentIntensity = e0 + (L.env * (k ? .34 : 1) - e0) * x; spot.intensity = s0 + (L.spot[1] * (k ? 1.08 : 1) - s0) * x; }); },
    // Bilder der Karten dieser Hand in Ruhe vorab laden (sonst hakt das Aufdecken)
    async preload(cards, ok, rest = () => new Promise(r => setTimeout(r, 60))) { for (const c of cards) { if (faces.has(isFour() ? c + 52 : c)) continue; await rest(); if (!ok() || stage > 1) return; await faceTex(c).catch(() => { }); } },
    clear() { state.forEach(s => { s.out = true; s.open = false; s.n = 0; }); for (const c of [...holes.flat(), ...board]) { c.tok++; c.g.visible = false; c.pose = null; c.up = false; mark(c, null); } deckN = 52; muckN = waitN = air = 0; riff = null; drawDeck(); drawMuck(); api.mood(null); reshadow(); },
    revive(h, o) { host = h; onSlow = o.onSlow || null; onResize = o.onResize || null; onLost = o.onLost || null; halted = false; stage = 0; bad = 0; times.length = 0; if (renderer.getPixelRatio() !== PR0) renderer.setPixelRatio(PR0); host.appendChild(renderer.domElement); start(); },
    // „Bewegter Raum“ aus: nur noch Karten und Chips bewegen sich
    plain(x) { plain = x; if (!x) touched(); },
    // Fenster offen: alles anhalten; sonst weiter
    still(x) { if (still === x) return; still = x; if (!x) touched(); },
    dispose(hard = false) { live = false; cancelAnimationFrame(raf); clearTimeout(amb); raf = amb = 0; still = false; window.removeEventListener("pointerdown", touched); document.removeEventListener("visibilitychange", touched); finishAll(); ro?.disconnect(); renderer.domElement.remove(); flying.clear(); piles.clear(); api.clear(); drawChips(); dealerAt = -1; if (hard || stage > 1) return api.destroy(); renderer.clear(); dropPoker(); parked = { key: api.key, S: api }; },
    destroy() { dead = true; renderer.dispose(); try { renderer.forceContextLoss(); } catch { } renderer.domElement.width = renderer.domElement.height = 0; },
  };
  const setFaceIf = (c, id, show) => { if (show) setFace(c, id); };
  function proj(v) { const p = v.clone().project(camera); return { x: (p.x + 1) / 2 * size.w, y: (1 - p.y) / 2 * size.h }; }

  // ---------- Format: Tisch strecken, Stühle und Kram stellen, Kamera ----------
  const size = { w: 1, h: 1 }; let layKey = "", ro = null;
  function relayout() {
    table.scale.set(lay.sx, 1, lay.sz); const [z, s, st] = lay.board; slotsM.scale.set(5 * st, 1.02 * s, 1); slotsM.position.z = z;
    seats.clear(); for (let p = 1; p < 5; p++) { const [x, q] = el(p, Math.abs(lay.ang[p]) > 50 ? 1.42 : 1.5), c = chairP.clone(); c.position.set(x, FLOOR, q); c.rotation.y = -lay.ang[p] * Math.PI / 180 * .86; seats.add(c); }
    props.clear(); room.top(props, (a, r) => { const b = a * Math.PI / 180; return [Math.sin(b) * R * lay.sx * r, -Math.cos(b) * R * lay.sz * r]; }); bake([...props.children], props);
    for (const [k, p] of piles) { p.list = pileChips(k, p.amount); p.hide = Math.min(p.hide || 0, p.list.length); } drawChips(); const d = dealerAt; dealerAt = -1; if (d >= 0) api.dealer(d); drawDeck(); drawMuck();
    for (let p = 1; p < 5; p++) if (!state[p].out) holes[p].forEach((c, i) => { if (i < state[p].n) { c.tok++; apply(c, (state[p].open ? open : held)(p, i, state[p].n)); } }); board.forEach((c, i) => { if (c.g.visible) { c.tok++; apply(c, slot(i)); } }); reshadow();
  }
  function resize() {
    const off = !host.isConnected, w = off ? Math.max(innerWidth, innerHeight) : host.clientWidth, h = off ? Math.min(innerWidth, innerHeight) : host.clientHeight; if (!w || !h) return;
    const pr = renderer.getPixelRatio(), cv = renderer.domElement; if (cv.width !== Math.floor(w * pr) || cv.height !== Math.floor(h * pr)) renderer.setSize(w, h, false);
    size.w = w; size.h = h; const k0 = w >= h ? "quer" : "hoch"; lay = LAY[k0]; camera.aspect = w / h; camera.fov = lay.fov; const at = V(...lay.at), k = k0 === "quer" ? Math.max(.94, Math.min(1.36, 2.17 / camera.aspect)) : Math.max(.9, Math.min(1.25, .462 / camera.aspect));
    camera.position.set(...lay.cam).sub(at).multiplyScalar(k).add(at); camera.lookAt(at); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); if (layKey !== k0) { layKey = k0; relayout(); } reshadow(); onResize?.();
  }
  function start() { live = true; ambT = 0; ambFrom = performance.now(); window.addEventListener("pointerdown", touched, { passive: true }); document.addEventListener("visibilitychange", touched); last = clockAt = performance.now(); watchFrom = last + 4000; ro = new ResizeObserver(resize); ro.observe(host); resize(); reshadow(); }

  // Unbewegliches zusammenfassen, Grafikprogramme im Hintergrund übersetzen, erstes Bild (mit allen Karten und Chips) gleich hier
  await pause(); bake([...statics.children], statics); bake([room.chair()], chairP); chairP.matrixAutoUpdate = true; relayout(); bake([...table.children], table); table.matrixAutoUpdate = true; await pause();
  // matrixAutoUpdate: Gruppen, die je Format bewegt werden, rechnen weiter
  resize(); piles.set("pot", { amount: 1, list: pileChips("pot", 40) }); drawChips(); for (const c of [holes[0][0], board[0]]) { apply(c, slot(1)); c.g.visible = true; }
  try { await renderer.compileAsync(scene, camera); } catch { } await pause(); renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera);
  for (const c of [holes[0][0], board[0]]) { c.g.visible = false; c.pose = null; } piles.clear(); drawChips();
  if (localStorage.getItem("fk:gldebug")) window.__pkScene = { scene, renderer, camera, api };
  start(); return api;
}
