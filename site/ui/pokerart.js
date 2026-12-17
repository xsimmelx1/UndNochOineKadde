// Pokerkarten als eigene Zeichnung (SVG): große Ecke mit Wert und Farbe, dazu ein großes Farbzeichen – auf dem Handy gut lesbar.
// Jede Optik des Tischs zeichnet die Karten in ihrem Stil: Foto wie echte Casino-Karten, Comic mit Tusche und Raster, Spielspaß rund und
// glänzend, Zeichentrick mit wackliger Kontur, Strich nur aus Linien.
import { RANKS, rankOf, suitOf } from "../engine/poker.js";

const SUIT = [
  `<circle cx="12" cy="7.2" r="5"/><circle cx="6.6" cy="13.6" r="5"/><circle cx="17.4" cy="13.6" r="5"/><path d="M12 11c.3 4.600 1.100 8.200 3.400 11H8.600C10.900 19.200 11.700 15.600 12 11z"/>`,
  `<path d="M12 1.500 20 12l-8 10.500L4 12z"/>`,
  `<path d="M12 21.500C5 15.600 2 12 2 8 2 5.100 4.200 3 6.900 3 9 3 11 4.200 12 6.200 13 4.200 15 3 17.100 3 19.800 3 22 5.100 22 8c0 4-3 7.600-10 13.500z"/>`,
  `<path d="M12 1.800C17 7.600 21.600 10.800 21.600 15c0 2.600-2 4.500-4.400 4.500-1.500 0-2.900-.7-3.800-2 .3 1.900 1 3.400 2.300 4.500H8.300c1.300-1.100 2-2.600 2.300-4.500-.9 1.300-2.300 2-3.800 2-2.400 0-4.400-1.900-4.400-4.500C2.400 10.800 7 7.600 12 1.800z"/>`,
];
// Zwei Farben wie üblich oder vier (Kreuz grün, Karo blau), damit man Farben auf einen Blick trennt
const TWO = ["#1d2430", "#cf1f36", "#cf1f36", "#1d2430"], FOUR = ["#15803d", "#1d5fd0", "#cf1f36", "#1d2430"]; let INK = TWO;
export const isFour = () => INK === FOUR;
export function setFour(on) { const x = on ? FOUR : TWO; if (x === INK) return; INK = x; cache.clear(); }
const ROUND = "Fredoka, system-ui, sans-serif", SERIF = "Georgia, 'Noto Serif', 'Times New Roman', serif";
// Zeichenart je Optik: Papier, Rand, Farben, Schrift; out = Zeichen nur als Umriss
const ART = {
  foto: { bg: "#fbf9f3", line: "#cfc8b8", w: 1, font: SERIF, two: ["#16181d", "#b3121f"], four: ["#14713a", "#1a52b8", "#b3121f", "#16181d"], corner2: true },
  spiel: { bg: "#ffffff", line: "#7c5cff", w: 3.2, font: ROUND, two: ["#37306b", "#f0385e"], four: ["#12a56a", "#2f7bf0", "#f0385e", "#37306b"], gloss: true },
  comic: { bg: "#fff6dc", line: "#111111", w: 4, font: ROUND, two: ["#111111", "#ee1250"], four: ["#008f84", "#1b4fd6", "#ee1250", "#111111"], edge: "#111111", dots: true },
  trick: { bg: "#f7ecd2", line: "#33202c", w: 2.6, font: ROUND, two: ["#3a2b45", "#c94a35"], four: ["#4f8a52", "#3f74b5", "#c94a35", "#3a2b45"], edge: "#33202c", wobble: true },
  strich: { bg: "#0a1024", line: "#f4ead2", w: 2, font: ROUND, two: ["#f4ead2", "#ff9340"], four: ["#63e09a", "#74b8ff", "#ff9340", "#f4ead2"], out: true },
}; let A = ART.foto, artKey = "foto";
export const artNow = () => artKey;
export function setArt(k) { if (!ART[k]) k = "foto"; if (k === artKey) return; artKey = k; A = ART[k]; cache.clear(); backs.clear(); }
const ink = s => (INK === FOUR ? A.four || FOUR : A.two ? [A.two[0], A.two[1], A.two[1], A.two[0]] : TWO)[s];
// Umriss der Karte: im Zeichentrick leicht krumm wie von Hand, sonst ein abgerundetes Rechteck
const outline = (W, H, w, r, attrs) => {
  if (!A.wobble) return `<rect x="${w / 2}" y="${w / 2}" width="${W - w}" height="${H - w}" rx="${r}" ${attrs}/>`;
  const a = w / 2 + .6, b = W - w / 2 - .4, c = H - w / 2 - .5, k = r;
  return `<path d="M${a + k} ${a} Q${W * .5} ${a - .9} ${b - k} ${a + .4} Q${b} ${a} ${b + .2} ${a + k} Q${b + 1} ${H * .5} ${b - .3} ${c - k} Q${b} ${c} ${b - k} ${c + .2} Q${W * .5} ${c + 1} ${a + k} ${c - .2} Q${a} ${c} ${a - .2} ${c - k} Q${a - .9} ${H * .5} ${a + .3} ${a + k} Q${a} ${a} ${a + k} ${a}Z" ${attrs}/>`;
};
// Muster für Comic (Rasterpunkte) und Glanzlicht für Spielspaß, als Teil derselben Zeichnung
const defs = (W, H, id) => (A.dots ? `<pattern id="d${id}" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2.500" cy="2.500" r=".9" fill="#f2b8c6"/></pattern>` : "") +
  (A.gloss ? `<linearGradient id="g${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>` : "") +
  (artKey === "foto" ? `<linearGradient id="p${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#efeadf"/></linearGradient>` : "");
const paper = (W, H, id) => (A.dots ? `<rect x="6" y="${H * .55}" width="${W - 12}" height="${H * .4}" rx="4" fill="url(#d${id})"/>` : "") +
  (A.gloss ? `<path d="M${W * .14} ${H * .05}h${W * .72}a6 6 0 0 1 6 6v${H * .08}c-${W * .3} ${H * .05}-${W * .55} ${H * .05}-${W * .84} 0v-${H * .08}a6 6 0 0 1 6-6z" fill="url(#g${id})"/>` : "");
// Rückseite: die gewählte aus der Sammlung, im Stil des Tischs gefasst – Foto mit weißem Rand wie echte Karten, Comic mit Tusche und
// Raster, Spielspaß mit dickem Rand und Glanz, Zeichentrick mit krummer Kontur; im Strich eine eigene
const backs = new Map(), inner = (svg, x, y, w, h) => svg.replace(/^\s*<svg\b[^>]*>/, `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="0 0 100 150" preserveAspectRatio="none">`);
export function pback(svg) {
  if (backs.has(svg)) return backs.get(svg);
  const S = b => `<svg viewBox="0 0 100 150" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${b}</svg>`;
  const out = artKey === "strich" ? S(`<rect x="2" y="2" width="96" height="146" rx="9" fill="#0a1024" stroke="#f4ead2" stroke-width="4"/><path d="M50 30 80 75 50 120 20 75Z M50 48 68 75 50 102 32 75Z M50 30V14M50 120v16M20 75H10M80 75h10" fill="none" stroke="#f4ead2" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>`)
    // Foto: klassische Casino-Rückseite (weißer Rand, feines rotes Rautengitter, Zierrahmen) statt der bunten Spielgrafik – passt zu echten Chips
    : artKey === "foto" ? S(`<defs><pattern id="bfl" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#8c1a22"/><path d="M0 0H6M0 0V6" stroke="#d9c7b0" stroke-width=".55" stroke-opacity=".75"/><circle cx="3" cy="3" r=".7" fill="#c23a42"/></pattern><radialGradient id="bfv" cx=".5" cy=".45" r=".7"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></radialGradient></defs><rect x=".5" y=".5" width="99" height="149" rx="9" fill="#f7f4ec" stroke="#d6cfbf"/><rect x="7" y="7" width="86" height="136" rx="4" fill="url(#bfl)"/><rect x="10.500" y="10.500" width="79" height="129" rx="3" fill="none" stroke="#efe3cf" stroke-width="1.200"/><path d="M50 52 66 75 50 98 34 75Z" fill="#8c1a22" stroke="#efe3cf" stroke-width="1.400"/><path d="M50 62 59 75 50 88 41 75Z" fill="none" stroke="#efe3cf" stroke-width=".9"/><rect x="7" y="7" width="86" height="136" rx="4" fill="url(#bfv)"/>`)
    : artKey === "comic" ? S(`<defs><pattern id="bd" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="3.500" cy="3.500" r="1.300" fill="#000" fill-opacity=".28"/></pattern></defs>${inner(svg, 0, 0, 100, 150)}<rect x="0" y="80" width="100" height="70" fill="url(#bd)"/><rect x="3" y="3" width="94" height="144" rx="8" fill="none" stroke="#111" stroke-width="6"/>`)
    : artKey === "spiel" ? S(`<defs><linearGradient id="bg1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".6"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><rect x="0" y="0" width="100" height="150" rx="13" fill="#7c5cff"/><clipPath id="bs"><rect x="7" y="7" width="86" height="136" rx="8"/></clipPath><g clip-path="url(#bs)">${inner(svg, 7, 7, 86, 136)}</g><path d="M14 8h72a6 6 0 0 1 6 6v18c-28 9-56 9-84 0V14a6 6 0 0 1 6-6z" fill="url(#bg1)"/>`)
    : S(`${inner(svg, 0, 0, 100, 150)}<path d="M11 3.500Q50 2 89 4.200Q97 4 96.800 12Q98 75 96.200 138Q97 146.500 88 146.200Q50 148 12 146Q3 146.600 3.400 138Q2 75 3.800 12Q3.200 3.800 11 3.500Z" fill="none" stroke="#33202c" stroke-width="5" stroke-linejoin="round"/>`);
  backs.set(svg, out); return out;
}
export const suitSvg = (s, cls = "") => `<svg class="${cls}" viewBox="0 0 24 24" fill="${ink(s)}" aria-hidden="true">${SUIT[s]}</svg>`;
// Bildkarten: Krone (König), Diadem (Dame), Federhut (Bube) über dem Farbzeichen
const HEAD = {
  9: `<path d="M19 42c2-9 10-13 19-12 4 .5 7 2 9 5l-6 1c3 1 4 3 4 6z"/><path d="M41 33c3-6 7-8 10-7-1 5-4 8-9 9z" opacity=".55"/>`,
  10: `<path d="M17 42c0-5 1-9 2-12l7 5 6-9 6 9 7-5c1 3 2 7 2 12z" opacity=".9"/><circle cx="32" cy="24" r="2.600"/>`,
  11: `<path d="M15 42V25l8 7 9-12 9 12 8-7v17z"/><circle cx="15" cy="23" r="2.600"/><circle cx="32" cy="18" r="2.600"/><circle cx="49" cy="23" r="2.600"/>`,
};
const cache = new Map();
export function pcard(c) {
  if (cache.has(c)) return cache.get(c);
  const r = rankOf(c), s = suitOf(c), k = ink(s), face = r >= 9 && r <= 11, id = "k" + artKey + String(c).replace(/\W/g, "_"), foto = artKey === "foto";
  const F = w => A.out ? `fill="${A.bg}" stroke="${k}" stroke-width="${w}" stroke-linejoin="round"` : A.edge && k !== A.edge ? `fill="${k}" stroke="${A.edge}" stroke-width="${w * .75}" stroke-linejoin="round" paint-order="stroke"` : `fill="${k}"`;
  // Comic: Wert mit Tuscherand und versetztem Schatten; Foto: Serifenschrift, Ecke auch unten rechts (gedreht) wie bei echten Karten
  const big = r === 8, fs = foto ? (big ? 21 : 25) : big ? 23 : 27, tx = big ? 15.5 : 14, rank = (x, y, extra = "", z = fs) => `<text x="${x}" y="${y}" text-anchor="middle" font-family="${A.font}" font-weight="700" font-size="${z}" ${big ? `letter-spacing="-2"` : ""} ${extra}>${RANKS[r]}</text>`;
  const idx = A.dots ? `${rank(tx + 1.6, 26.6, `fill="#111"`)}${rank(tx, 25, `fill="${k}" stroke="#111" stroke-width="1.300" paint-order="stroke"`)}` : rank(tx, 25, `fill="${k}"`);
  // Foto: Mitte kleiner, damit die zweite Ecke unten rechts frei bleibt
  const mid = face ? `<g ${F(2.2)} transform="translate(13 16) scale(.82)">${HEAD[r]}</g><g transform="${foto ? "translate(21 49) scale(.95)" : "translate(22 52) scale(1.420)"}" ${F(1.3)}>${SUIT[s]}</g>`
    : foto ? `<g transform="translate(${r === 12 ? 16 : 18.200} ${r === 12 ? 34 : 37}) scale(${r === 12 ? 1.35 : 1.15})" ${F(1.2)}>${SUIT[s]}</g>`
    : `<g transform="translate(${r === 12 ? 17 : 22} ${r === 12 ? 39 : 47}) scale(${r === 12 ? 1.82 : 1.6})" ${F(1.2)}>${SUIT[s]}</g>`;
  const svg = `<svg class="pcard" viewBox="0 0 64 90" aria-hidden="true"><defs>${defs(64, 90, id)}</defs>${outline(64, 90, A.w, 7.7 - A.w / 2, `fill="${foto ? `url(#p${id})` : A.bg}" stroke="${A.line}" stroke-width="${A.w}"`)}${paper(64, 90, id)}
    ${idx}<g transform="translate(6 29) scale(.68)" ${F(2.6)}>${SUIT[s]}</g>${mid}
    ${A.corner2 ? `<g transform="rotate(180 32 45)">${rank(tx - 4, 17, `fill="${k}"`, fs * .55)}<g transform="translate(5 20) scale(.4)" fill="${k}">${SUIT[s]}</g></g>` : ""}</svg>`;
  cache.set(c, svg); return svg;
}
