// Dinge auf dem Pokertisch (Aschenbecher, Flasche, Gläser, Geld, Zigaretten, Feuerzeug) als leichte 3D-Teile der Szene – nicht ins Raumbild
// gemalt, damit sie im selben Licht und in derselben Zeichenart wie Karten und Chips liegen und das Spiel ihnen ausweichen kann. Sie stehen
// hinten am Rand zwischen den Plätzen. In den gezeichneten Optiken: flache Farben mit Tuschekontur, im Strich nur Umrisse.
import * as THREE from "../vendor/three/three.min.js";
import { R } from "./pokerview.js";

// Ort → Liste [Art, Winkel (0 = hinten Mitte), Abstand vom Mittelpunkt (Anteil am Rand), Drehung]
const SET = {
  hof: [["ascher", 41, .88, 0], ["flasche", -42, .88, 0], ["geld", 4, .88, .2], ["schachtel", 26, .9, .5]],
  keller: [["ascher", 41, .88, 0], ["glas", -42, .89, 0], ["glas", -8, .89, 0], ["geld", 8, .88, -.15], ["feuerzeug", 27, .9, .6]],
  casino: [["glas", -42, .89, 0, 0xf0c46a], ["glas", 42, .89, 0], ["geld", 4, .88, .1]],
};
// Raumbilder, aus denen die gemalte Deko schon entfernt ist (optik/ort-format). Nur dort stehen die 3D-Dinge, sonst lägen sie doppelt da
export const LEER = new Set(["foto/hof-quer", "foto/keller-quer", "foto/casino-quer", "comic/hof-quer", "comic/keller-quer", "comic/casino-quer", "spiel/hof-quer"]);
const lathe = (pts, n = 28) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), cyl = (a, b, h, n = 16) => new THREE.CylinderGeometry(a, b, h, n);

export function buildProps({ place, look, toon, Z, paint, tex }) {
  const g = new THREE.Group(), spots = [], list = SET[place] || [], hulls = [], strich = !!Z.out;
  // Material je Optik: Foto/Spielspaß beleuchtet, Comic/Zeichentrick flach mit Kontur, Strich dunkel gefüllt mit heller Kontur
  const ink = new THREE.MeshBasicMaterial({ color: strich ? Z.line : Z.edge || 0x111111, side: THREE.BackSide, toneMapped: false });
  const M = (color, o = {}) => {
    if (strich) return new THREE.MeshBasicMaterial({ color: 0x0a1024, toneMapped: false });
    if (toon) return new THREE.MeshBasicMaterial({ color: o.flat ?? color, map: o.map && !o.noMapToon ? o.map : null, toneMapped: false, transparent: !!o.glass, opacity: o.glass ? .55 : 1 });
    return new THREE.MeshStandardMaterial({ color, map: o.map || null, roughness: o.rough ?? .6, metalness: o.metal ?? 0, transparent: !!o.glass, opacity: o.glass ? .38 : 1, depthWrite: !o.glass });
  };
  const put = (p, geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, edge = true) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); p.add(o); if (edge && (toon || strich)) hulls.push(o); return o; };
  const tone = c => Z.col ? new THREE.Color(Z.col[c % Z.col.length]) : null;
  const bill = tex(paint(256, 112, (c, w, h) => { c.fillStyle = "#c9d2b4"; c.fillRect(0, 0, w, h); c.strokeStyle = "#4c6b4a"; c.lineWidth = 5; c.strokeRect(6, 6, w - 12, h - 12); c.lineWidth = 1; for (let i = 0; i < 14; i++) { c.beginPath(); for (let x = 14; x < w - 14; x += 6) c.lineTo(x, h / 2 + Math.sin(x / 14 + i * .5) * (8 + i)); c.globalAlpha = .35; c.stroke(); } c.globalAlpha = 1; c.fillStyle = "#b9c6a3"; c.beginPath(); c.ellipse(w / 2, h / 2, 30, 40, 0, 0, 7); c.fill(); c.stroke(); c.fillStyle = "#4c6b4a"; c.font = "700 44px Georgia, serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("♠", w / 2, h / 2 + 2); c.font = "700 20px Georgia, serif"; for (const [x, y] of [[30, 26], [w - 30, 26], [30, h - 24], [w - 30, h - 24]]) c.fillText("100", x, y); }));
  const pack = tex(paint(128, 192, (c, w, h) => { c.fillStyle = "#f3efe6"; c.fillRect(0, 0, w, h); c.fillStyle = "#b5121b"; c.fillRect(0, 0, w, h * .42); c.beginPath(); c.moveTo(0, h * .42); c.lineTo(w / 2, h * .58); c.lineTo(w, h * .42); c.fill(); c.fillStyle = "#1d1d1d"; c.font = "700 22px Georgia, serif"; c.textAlign = "center"; c.fillText("ROYAL", w / 2, h * .78); c.font = "12px system-ui"; c.fillText("FILTER", w / 2, h * .88); }));
  const label = tex(paint(128, 64, (c, w, h) => { c.fillStyle = "#e9dfc6"; c.fillRect(0, 0, w, h); c.fillStyle = "#5b1220"; c.fillRect(0, 0, w, 10); c.fillRect(0, h - 10, w, 10); c.font = "italic 700 22px Georgia, serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("Vino", w / 2, h / 2); }));
  const make = {
    ascher(p) { const m = M(0x2b2f33, { rough: .15, flat: tone(3) }); put(p, lathe([[0, .05], [.3, .05], [.36, .1], [.4, .2], [.46, .21], [.5, .18], [.48, .02], [0, 0]]), m);
      const fil = M(0xc88a4c, { flat: tone(6) }), pap = M(0xe9e2d4, { flat: tone(0) }); for (let i = 0; i < 3; i++) { const a = i * 2.1 + .4, s = new THREE.Group(); s.position.set(Math.cos(a) * .16, .1 + i * .012, Math.sin(a) * .16); s.rotation.y = a * 1.7; p.add(s); put(s, cyl(.034, .034, .14, 10), fil, 0, 0, 0, 0, 0, Math.PI / 2, false); put(s, cyl(.034, .032, .1, 10), pap, .12, 0, 0, 0, 0, Math.PI / 2, false); }
      return .5; },
    flasche(p) { const m = M(0x1c3a1c, { rough: .08, flat: tone(2) }); put(p, lathe([[0, 0], [.2, 0], [.21, .02], [.21, .78], [.18, .9], [.08, 1.04], [.065, 1.3], [.075, 1.34], [0, 1.34]]), m);
      put(p, new THREE.CylinderGeometry(.212, .212, .3, 28, 1, true), M(0xffffff, { map: label, flat: tone(0), rough: .9 }), 0, .42, 0, 0, 0, 0, false); return .21; },
    glas(p, col = 0xe9a452) { put(p, lathe([[0, 0], [.25, 0], [.27, .03], [.3, .56], [.285, .57], [.265, .56], [.235, .09], [0, .08]]), M(0xf4f8f6, { glass: true, rough: .05, flat: tone(0) }));
      put(p, lathe([[0, .1], [.232, .1], [.248, .3], [0, .3]]), M(col, { rough: .1, flat: tone(5) }), 0, 0, 0, 0, 0, 0, false); return .3; },
    geld(p) { const top = M(0xffffff, { map: bill, rough: .92, flat: tone(2) }), side = M(0xc6ccb2, { rough: .95, flat: tone(2) }), band = M(0xd8b98a, { flat: tone(5) });
      for (let i = 0; i < 2; i++) { const b = new THREE.Group(); b.position.set((i - .5) * .08, .06 + i * .11, (i - .5) * .05); b.rotation.y = (i - .5) * .35; p.add(b); put(b, box(1.02, .1, .45), [side, side, top, side, side, side]); put(b, box(.16, .108, .458), band, 0, 0, 0, 0, 0, 0, false); }
      return .55; },
    schachtel(p) { const m = M(0xffffff, { map: pack, flat: tone(1), rough: .7 }); put(p, box(.36, .1, .54), [m, m, m, m, m, m], 0, .05, 0); return .32; },
    feuerzeug(p) { put(p, box(.22, .07, .36), M(0xb8b8bc, { metal: .8, rough: .3, flat: tone(5) }), 0, .035, 0); return .2; },
  };
  for (const [kind, ang, r, ry, extra] of list) { const p = new THREE.Group(); p.rotation.y = ry; p.userData = { ang, r }; g.add(p); const rad = make[kind](p, extra); spots.push({ p, rad }); }
  // Kontur: dieselbe Form leicht vergrößert, nur die Rückseiten in Tusche (Comic, Zeichentrick, Strich)
  for (const o of hulls) { const h = new THREE.Mesh(o.geometry, ink); h.position.copy(o.position); h.rotation.copy(o.rotation); h.scale.setScalar(1.06); o.parent.add(h); }
  // Ort je Format: auf dem Rand der gestauchten Platte
  // Hochkant sitzen die Schilder der Seitenplätze genau dort, wo quer die äußeren Dinge stehen: dort weiter nach hinten zur Mitte
  const place3 = lay => { const hoch = lay.key === "hoch"; g.visible = LEER.has(`${look}/${place}-${lay.key}`); for (const s of spots) { const { ang: a0, r: r0 } = s.p.userData, ang = hoch && Math.abs(a0) > 30 ? Math.sign(a0) * 24 : a0, r = hoch && Math.abs(a0) > 30 ? .95 : r0, a = ang * Math.PI / 180; s.p.position.set(Math.sin(a) * R * lay.sx * r, .012, -Math.cos(a) * R * lay.sz * r); } };
  return { group: g, spots, place: place3 };
}
