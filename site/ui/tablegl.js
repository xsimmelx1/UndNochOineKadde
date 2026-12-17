// Spieltisch: Anbindung an den 3D-Tisch (scene3d.js) und Kartenmaße.
import { lsGet } from "./store.js";
import { team } from "../engine/game.js";
import { isWild, buildDeck } from "../engine/cards.js";
import { cardSvg, PAL } from "./cardart.js";
import * as fx from "./fx.js";
import { play as snd } from "./sound.js";
import { ME, THEMES, LAND, discPose, PILE_N, T } from "./table.js";
import { $, seatPos, themeOf, renderSnap, uiState } from "./tableview.js";
// ---------- 3D-Tisch (three.js) ----------
// Tisch, Ablage, Ziehstapel, Mitspieler-Karten, Richtungsring und Zeiger zeichnet die Szene. Die HTML-Elemente bleiben
// als unsichtbare Anker (Klickfläche, Ziel der Flüge, Sprechblasen) und werden auf die projizierten Punkte gelegt.
// Ohne WebGL (oder mit localStorage „fk:gl“ = "0") bleibt der flache CSS-Tisch.
// In der Lobby (nichts animiert) die Kartenbilder für den 3D-Tisch vorbereiten – sonst rastert der Tisch sie
// mitten im Spiel und hält dabei kurz an. Bricht ab, sobald ein Tisch aufgeht, und macht beim nächsten Mal weiter.
// Danach den Tisch selbst vorbauen (Kulisse und Matte wie in der nächsten Partie) – er wird geparkt und dort übernommen.
// Kommt währenddessen eine neue Lobby mit anderer Kulisse oder Matte, wird abgebrochen und für die neue weitergemacht –
// sonst läge der falsche Tisch bereit und der Partiestart hielte an.
export let warming = false, warmed = false;
let warmLook = "", again = null;
export function warmCards(look = {}) {
  if (T || !glWanted()) return;
  const lk = look.theme + "|" + look.mat;
  if (warming) { again = lk !== warmLook ? look : null; return; }
  warming = true; warmLook = lk; again = null;
  const stop = () => !!T || !!again;
  setTimeout(() => import("./scene3d.js").then(async m => {
    // Tisch und Kartenbilder gleichzeitig: der Treiber übersetzt die Grafikprogramme sekundenlang im Hintergrund – je früher das
    // beginnt, desto eher ist der Tisch fertig, wenn jemand gleich nach dem Öffnen „Spielen“ tippt
    const faces = warmed ? null : m.warmFaces(buildDeck("doppel", ["clear"]), () => !!T).catch(() => false);
    if (!stop()) await m.prebuildScene({ theme: THEMES.includes(look.theme) ? look.theme : THEMES[0], mat: look.mat || "none" });
    if (faces) warmed = !!await faces;
    if (warmed && !stop()) await m.warmTextures(buildDeck("doppel", ["clear"]), stop);   // Bilder gleich auf die Grafikkarte (sonst im Spiel)
  }).catch(() => { }).finally(() => { warming = false; const n = again; again = null; if (n) warmCards(n); }), 1200);
}
// Grafik-Prüfung einmal je Sitzung: sie legt einen echten WebGL-Kontext an (am Handy 10–50 ms) – vorher bei jedem
// Tischaufbau und jeder Lobby. Die Einstellung (fk:gl) wird weiter jedes Mal gelesen.
let gpu;                                            // undefined: noch nicht geprüft; null: kein WebGL; sonst Name des Grafikchips
function probeGpu() {
  if (gpu !== undefined) return gpu;
  try {
    const c = document.createElement("canvas"), gl = c.getContext("webgl2") || c.getContext("webgl");
    if (!gl) return gpu = null;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  } catch { gpu = null; }
  return gpu;
}
export function glWanted() {
  try {
    const want = lsGet("fk:gl");
    if (want === "0") return false;
    const name = probeGpu(); if (name == null) return false;
    // reine Software-Grafik (kein Grafikchip) wäre zu langsam für die Szene
    return want === "1" || !/swiftshader|llvmpipe|software|basic render/i.test(name);
  } catch { return false; }
}
export async function initGl() {
  const t = T, tbl = $(".table");
  if (!tbl?.classList.contains("gl")) return;
  try {
    const m = await import("./scene3d.js");
    if (T !== t) return;
    const S = await m.createScene($(".stage3d"), { theme: themeOf(), mat: T.opts.look?.mat || "none", onLost: () => dropGl(t), onSlow: lsGet("fk:gl") === "1" ? null : () => dropGl(t), onResize: () => requestAnimationFrame(() => placeGl(true)) });   // erzwungen (Test): nie zurückfallen
    while (T === t && t.glFlat && t.busy) await new Promise(r => setTimeout(r, 80));   // zu spät fertig: erst zwischen zwei Zügen umschalten
    if (T !== t) { S.dispose(); return; }
    t.gl = S; t.glAngle = m.SEAT_ANGLE; t.glSeat = {}; t.glTop = null; t.glDraw = null;
    if (lsGet("fk:gl") === "1") window.__glS = S;   // nur im erzwungenen 3D-Testbetrieb: Szene für Messungen erreichbar
    if (t.lastSnap) syncGl(t.lastSnap);
    tbl.classList.add("glready");
    const mine = new Set(t.s.hands[ME]);                             // Kartenbilder vorladen, eigene Hand zuerst
    S.preload([...t.s.hands[ME].map(id => t.s.cards[id]), ...t.s.cards.filter((c, id) => !mine.has(id))],
      () => T !== t || t.gl !== S ? null : !t.busy && !t.paused && t.ready && !uiState().myTurn);   // nur während Bots überlegen – nie in deinem Zug (dort ruckelte es)
    // erst fertig melden, wenn die ersten Bilder gezeichnet sind (das erste lädt noch Texturen auf die Grafikkarte)
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
  } catch (err) {
    console.error(err);
    if (T === t) { tbl.classList.remove("gl"); renderSnap(t.lastSnap || t.cl.snap()); }
  }
}
// Auf den 3D-Tisch warten – je Partie nur einmal. Wird er nicht rechtzeitig fertig, geht es flach weiter und die Szene
// kommt zwischen zwei Zügen dazu. Vorher wartete jeder Zug erneut bis zu 4 s: die ersten Bots standen scheinbar still.
export async function glSoon(ms) {
  const t = T; if (!t?.glP || t.gl || t.glFlat) return;
  const ok = await Promise.race([t.glP.then(() => true), new Promise(r => setTimeout(r, ms, false))]);
  if (!ok && !t.gl) t.glFlat = true;
}
// Zurück zum flachen Tisch (Gerät zu langsam): Szene weg, Anker wieder dem CSS überlassen
export function dropGl(t) {
  if (T !== t || !t.gl) return;
  t.gl.dispose(true); t.gl = null;                  // zu langsam: ganz freigeben, nicht parken
  const tbl = $(".table"); tbl?.classList.remove("gl", "glready");
  document.querySelectorAll(".seat").forEach(el => Object.assign(el.style, { left: "", top: "", right: "", transform: "" }));
  const mid = $(".mid"); if (mid) Object.assign(mid.style, { left: "", top: "" });
  const dp = $("#drawpile"); if (dp) Object.assign(dp.style, { left: "", top: "", width: "", height: "" });
  renderSnap(t.lastSnap || t.cl.snap());
}
export function syncGl(sn) {
  const S = T?.gl; if (!S) return;
  const { s } = T;
  for (let p = 0; p < T.n; p++) { if (p === ME) continue;
    const pos = seatPos(p), el = $(`.seat[data-seat="${p}"]`);
    const show = isPartner(p) || sn.out[p] || el?.classList.contains("revealed") ? 0 : Math.min(sn.hands[p].length, 12);
    if (T.glSeat[p] !== show) { T.glSeat[p] = show; S.setSeat(pos, T.glAngle[pos] ?? 0, show); }
  }
  const top = sn.top.slice(-PILE_N), key = top.join(",");        // nur die obersten Karten – der Stapel wächst nicht weiter
  if (key !== T.glTop) {
    T.glTop = key; const t = T;
    // Kartenbild nicht ladbar: Merker zurück, damit der nächste Stand es erneut versucht (sonst stand die 3D-Ablage still)
    S.setDiscard(top.map(id => ({ card: s.cards[id], ...discPose(id) }))).catch(() => { if (t.glTop === key) t.glTop = null; });
  }
  if (T.glDraw !== sn.drawN) { T.glDraw = sn.drawN; S.setDraw(sn.drawN); }
  S.setRing(sn.top.length > 0);
  S.setDir(sn.dir, sn.top.length ? (PAL[sn.color] || PAL[0]).b : "#ffffff");
  S.setTurn(sn.top.length && !s.finished && !sn.out[sn.cur] ? (sn.cur === ME ? "me" : seatPos(sn.cur)) : null);
  placeGl();
}
// HTML-Anker auf die Szene legen: Avatare an die Plätze, Ablage und Ziehstapel auf die Tischplatte
// Die Plätze der Mitspieler bleiben während der Partie, wo sie sind: neu gemessen wird nur, wenn sich die Fläche oder die
// Art eines Platzes ändert (ausgeschieden, aufgedeckt, offene Partnerkarten) – sonst kostete jeder Zug eine Layout-Berechnung
const seatKinds = () => { let k = ""; for (const el of document.querySelectorAll(".seat")) { const c = el.classList; k += `|${c.contains("out") ? 1 : 0}${c.contains("revealed") ? 1 : 0}${c.contains("partner") ? el.querySelector(".fan")?.childElementCount : ""}`; } return k; };
export function placeGl(force = false) {
  const S = T?.gl; if (!S) return;
  const key = `${fx.viewKey()}${T.ready ? "r" : ""}${seatKinds()}`, same = force !== true && T.glPlace?.key === key, ar = same ? T.glPlace.ar : fx.rectOf($(".arena")); if (!ar) return;
  if (!same) T.glPlace = { key, ar };
  // erst alles messen, dann alles schreiben (abwechselnd erzwang jedes Messen eine neue Layout-Berechnung)
  const seats = [];
  if (!same) for (let p = 0; p < T.n; p++) { if (p === ME) continue;
    const el = $(`.seat[data-seat="${p}"]`), av = el?.querySelector(".avatar"); if (!av) continue;
    if (el.style.right !== "auto") Object.assign(el.style, { right: "auto", transform: "none" });
    seats.push({ el, av, top: seatPos(p) === "top", pt: S.project(S.seatPoint(seatPos(p))) });
  }
  // Lage des Bilds im Platz ohne Verwandlungen (offset…): wer dran ist, wird leicht vergrößert – mitgemessen rutschten die Bilder bei jedem Zug 1–3 px
  for (const o of seats) { let x = o.av.offsetWidth / 2, y = 0; for (let n = o.av; n && n !== o.el; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; } o.dx = x; o.dy = y; o.h = o.av.offsetHeight; o.w = o.el.offsetWidth; }
  const d = S.discardRect(), q = S.drawRect();
  const hoch = ar.width < ar.height;
  for (const { el, pt, dx, dy, h, w, top } of seats) {
    // gegenüber: Bild immer knapp unter dem oberen Rand (Platz für die Kartenzahl) – darunter folgen der gehaltene Fächer
    // und der Name; je nach Bildformat lag der Platz sonst zu tief (Name auf dem Ablagestapel) oder zu hoch (abgeschnitten)
    // hochkant: seitliche Plätze an den Bildrand gerückt, Bild und Name über dem gehaltenen Fächer
    const x = hoch && !top ? Math.max(8, Math.min(ar.width - w - 8, pt.x - ar.left - dx)) : pt.x - ar.left - dx, l = x.toFixed(1) + "px", t = (top ? (hoch ? -14 : 22) - dy : pt.y - ar.top - dy - h * (hoch ? 1.65 : .5)).toFixed(1) + "px";
    if (el.style.left !== l) el.style.left = l; if (el.style.top !== t) el.style.top = t;
  }
  const mid = $(".mid");
  if (mid) { mid.style.left = (d.left + d.width / 2 - ar.left).toFixed(1) + "px"; mid.style.top = (d.top + d.height / 2 - ar.top).toFixed(1) + "px"; }
  const dp = $("#drawpile");
  if (dp) Object.assign(dp.style, { left: (q.left - ar.left).toFixed(1) + "px", top: (q.top - ar.top).toFixed(1) + "px", width: q.width.toFixed(1) + "px", height: q.height.toFixed(1) + "px" });
}
// Ziel eines Flugs auf die Ablage: die oberste Karte in der Szene (sonst die CSS-Ablage)
// Flacher Tisch: genau auf den späteren Platz der Karte (Versatz wie in renderSnap, Höhe in der gekippten Mitte gestaucht)
export const discTarget = id => { const r = T?.gl?.discardRect(); if (r) return fx.centerRect(r, r.w, r.w * 1.5);
  const c = cardRectAt(fx.rectOf($("#discard")), DK()); if (!c || id == null) return c;
  const { ox, oy } = discPose(id); return new DOMRect(c.left + ox * c.width, c.top + oy * c.height * (LAND?.matches ? .7 : 1), c.width, c.height); };
// Tastatur: Enter/Leertaste lösen „Klick“ aus (für role=button)
export function keyActivate(el) { el.tabIndex = 0; el.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); el.click(); } }; }
export const esc = t => String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const isPartner = p => !!T.s.cfg.teams && p !== ME && team(T.s, p) === team(T.s, ME);
export const seatEl = p => p === ME ? $("#meinfo .avatar") : $(`.seat[data-seat="${p}"] .avatar`);
export const seatRect = p => fx.rectOf(seatEl(p));
// Letzte Karte schlägt ein: Beben, Blitz, mehrere Druckwellen, Funkenregen und Konfetti von der Ablage
// Unterklänge fürs Legen: Kartenart, dann „eigene Karte“; Strafkarten nach Stufe (+2 … +12 und mehr)
export const cardSub = (id, p) => ({ p, sub: [T?.s.cards[id]?.k, p === ME ? "me" : null] });
export const hitStep = n => String(n <= 2 ? 2 : n <= 4 ? 4 : n <= 6 ? 6 : n <= 8 ? 8 : n <= 10 ? 10 : 12);
export function slam(id, i, p) {
  const c = T.s.cards[id], col = isWild(c) ? "#ffc23d" : (PAL[c.c] || PAL[0]).b, r = fx.rectOf($("#discard"));
  T.slammed = true; snd("boom", { p, sub: "last" }); snd("card", cardSub(id, p));
  if (T.gl) T.gl.quake(.16, 850); else fx.quake($(".table"), 9, 650);   // allerletzte Karte: der Tisch bebt
  fx.pulse(seatEl(p), 1.2);
  fx.burst(r, col, 16, 2.4); fx.edgeFlash("#ffd34d", 900, .6);
  if (r) fx.confetti({ n: 60, x: r.left + r.width / 2, y: r.top + r.height / 2 });
  if (T.gl) { T.gl.ripple(col, { ...discPose(id), i }); T.gl.flash(900, .7); T.gl.shock(col, { size: 14, ms: 900 }); }
  else { fx.ring(col, r, { size: 4, ms: 800, flat: true }); fx.wave(col, r); }
}
// „Letzte!“ wie im Original groß: Ruf springt in der Tischmitte auf und fliegt zum Rufer, dort Funken und Ring
export function callFx(p) {
  const r = seatRect(p), mid = fx.rectOf($("#discard"));
  snd(p === ME ? "callme" : "last", { p }); fx.pulse(seatEl(p), 1.25);   // dein Ruf: Tippen auf „Letzte!“ (einmal; Standard wie „Letzte!“)
  fx.stamp(`<b>Letzte!</b>`, mid || r, { cls: "call", size: p === ME ? 190 : 150, spin: 20, to: r, ms: 1150 });
  setTimeout(() => { if (!T) return; fx.burst(r, "#ffc23d", 12, 1.5); fx.ring("#ffd34d", r, { size: 2.4, ms: 600 }); }, fx.dur(700));
}
// Platz kurz grau und durchgestrichen (wurde übersprungen)
export function block(p, ms = 1200) { const el = seatEl(p); if (!el) return; el.classList.add("blocked"); setTimeout(() => el.classList.remove("blocked"), fx.dur(ms)); }
// Kartenbreite hängt nur an der Fenstergröße (CSS --cw): einmal je Größe messen – nach DOM-Änderungen erzwänge jedes Messen ein Layout
export let cardWC = 0;                                                     // Rücksetzen im resize-Handler (läuft vor dem Neuzeichnen der Hand)
export function resetCardW() { cardWC = 0; }
export const cardW = () => cardWC || (cardWC = ($("#discard")?.offsetWidth || 0) / 1.15) || 62;
export const DK = () => (LAND?.matches ? 1.3 : 1) * 1.15;                 // Ablage-Größe: quer liegt die Mitte vergrößert auf dem Tisch (.mid scale)
export const cardRectAt = (r, k = 1) => r && fx.centerRect(r, cardW() * k, cardW() * 1.5 * k);
export const faceHtml = id => cardSvg(T.s.cards[id]);
