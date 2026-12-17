// Blick auf den Pokertisch: Aufteilung, feste Kamera und Umrechnung von Raumpunkten auf den Bildschirm – ohne three.js.
// Die Kamera steht je Format fest; andere Seitenverhältnisse schneiden nur zu. Darum passen die vorab gerechneten Bilder der Räume
// (assets/poker/, gebaut mit tools/raum/) bei jedem Gerät genau unter die lebenden Karten und Chips.
export const R = 4.2;                                                 // Grundkreis der Platte
// Tischmaße, Winkel der Plätze (0 = gegenüber), Kamera, Karten- und Chipgrößen
export const LAY = {
  quer: { key: "quer", sx: 1.46, sz: .93, ang: [180, -82, -29, 29, 82], cam: [0, 7.1, 8.5], at: [0, -.25, -1.05], board: [.02, 1.5, 1.06], pot: [0, -2.15], me: { bet: [.35, 1.75], stack: [2.15, 2.1] }, show: [.2, 1.9, 1.5], hand: [-3.6, .8, 5.2], deck: [3.62, 1.5, 1.3], muck: [-2.35, -2.35] },
  hoch: { key: "hoch", sx: .92, sz: 1.36, ang: [180, -78, -33, 33, 78], cam: [0, 15.6, 9.6], at: [0, -.2, 1.3], board: [-.3, 1.2, .84], pot: [0, -2.3], me: { bet: [0, 2], stack: [2, 2.7] }, show: [0, 2.6, 1.4], hand: [-.4, .8, 8.4], deck: [-2.55, 1.35, 1.25], muck: [2.45, 1.2] },
};
// Bildausschnitt der gerechneten Bilder (Tangens des halben Winkels, waagerecht und senkrecht)
export const SHOT = { quer: [.88, .6], hoch: [.35, .52] };
export const seatAt = (lay, p, r, d = 0) => { const a = (lay.ang[p] + d) * Math.PI / 180; return [Math.sin(a) * R * lay.sx * r, -Math.cos(a) * R * lay.sz * r]; };
export const side = (lay, p) => Math.abs(lay.ang[p]) > 50;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], norm = a => { const l = Math.hypot(...a); return a.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export function view(w, h) {
  const lay = w >= h ? LAY.quer : LAY.hoch, a = w / h, [mx, my] = SHOT[lay.key];
  const tv = Math.min(my, mx / a, lay === LAY.quer ? Math.max(.364, .79 / a) : Math.max(.425, .2154 / a)), th = tv * a;
  const f = norm(sub(lay.at, lay.cam)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f);
  return { lay, w, h, tv, th, f, r, u, project(p) { const d = sub(p, lay.cam), z = dot(d, f); return { x: (dot(d, r) / (z * th) + 1) / 2 * w, y: (1 - dot(d, u) / (z * tv)) / 2 * h }; },
    img: { w: w * mx / th, h: h * my / tv } };                        // Größe des Raumbilds, mittig
}
// Punkte des Tischs, an denen HTML-Teile hängen
export function spot(v, kind, p, variant) {
  const { lay } = v, at = (x, y, z) => v.project([x, y, z]);
  if (kind === "seat") { const [x, z] = seatAt(lay, p, side(lay, p) ? 1.2 : 1.17); return lay === LAY.hoch && side(lay, p) ? at(x, 2.05, z - .95) : at(x, 1.85, z); }
  if (kind === "bet") { const [x, z] = pileAt(lay, "b" + p, variant); return at(x, .02, z + .42); }
  if (kind === "pot") { const [x, z] = pileAt(lay, "pot", variant); return at(x, .02, z + .62); }   // Schild direkt unter dem Haufen
  if (kind === "msg") return at(0, .02, variant === "draw" ? .95 : lay.board[0] + 1.02);
  if (kind === "won") return at(lay.show[0], .02, lay.show[1] + 1.5);
  if (kind === "dealer") { const [x, z] = dealerAt(lay, p); return at(x, .05, z); }
  // Offene Karten: Mitte, Breite, Abstand und Stauchung; Stapel ebenso
  if (kind === "cards") { const [z, s, st] = lay.board, a = at(0, .03, z + .42 * s), b = at(0, .33 * s, z - .42 * s), l = at(-.32 * s, .15, z), r = at(.32 * s, .15, z), n = at(st - .32 * s, .15, z), w = r.x - l.x; return { x: l.x + w / 2, y: (a.y + b.y) / 2, w, gap: n.x - r.x, k: (a.y - b.y) / (w * 1.406) }; }
  if (kind === "stack") { const [x, z, s] = lay.deck, l = at(x - .32 * s, .2, z), r = at(x + .32 * s, .2, z); return { x: (l.x + r.x) / 2, y: l.y, w: r.x - l.x }; }
  return at(lay.deck[0], .25, lay.deck[1]);
}
export const dealerAt = (lay, p) => p ? side(lay, p) && lay === LAY.quer ? seatAt(lay, p, .5, lay.ang[p] < 0 ? -15 : 15) : seatAt(lay, p, side(lay, p) ? .56 : .44, lay.ang[p] < 0 ? 15 : -15) : [lay.me.bet[0] - 1.25, lay.me.bet[1] + .1];
// Wo welcher Chiphaufen liegt: "s0…4" Stapel, "b0…4" Einsatz, "pot"
export function pileAt(lay, key, variant) {
  const p = +key[1]; if (key === "pot") return variant === "draw" ? [0, -.6] : lay.pot; if (p === 0) return key[0] === "b" ? lay.me.bet : lay.me.stack;
  const s = lay.ang[p] < 0 ? -1 : 1; return key[0] === "b" ? seatAt(lay, p, .5, side(lay, p) ? -s * 7 : s * 4) : seatAt(lay, p, side(lay, p) ? .72 : .69, s * (side(lay, p) ? 17 : lay === LAY.hoch ? 12 : 21));
}
