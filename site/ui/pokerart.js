// Pokerkarten als eigene Zeichnung (SVG): große Ecke mit Wert und Farbe, dazu ein großes Farbzeichen – auf dem Handy gut lesbar.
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
// Zeichenart der Karten (Optik des Tischs): Papier, Rand und Farben; im Strich sind die Zeichen nur Umrisse
const ART = {
  foto: { bg: "#fffdf7", line: "#c9bfa9", w: 1.5 }, spiel: { bg: "#ffffff", line: "#d9cdea", w: 2, two: ["#37306b", "#f0385e"], four: ["#12a56a", "#2f7bf0", "#f0385e", "#37306b"] },
  comic: { bg: "#fff6dc", line: "#111111", w: 4, two: ["#111111", "#ee1250"], four: ["#008f84", "#1b4fd6", "#ee1250", "#111111"], edge: "#111111" },
  trick: { bg: "#f7ecd2", line: "#33202c", w: 3, two: ["#3a2b45", "#c94a35"], four: ["#4f8a52", "#3f74b5", "#c94a35", "#3a2b45"] },
  strich: { bg: "#0a1024", line: "#f4ead2", w: 2, two: ["#f4ead2", "#ff9340"], four: ["#63e09a", "#74b8ff", "#ff9340", "#f4ead2"], out: true },
}; let A = ART.foto, artKey = "foto";
export const artNow = () => artKey;
export function setArt(k) { if (!ART[k]) k = "foto"; if (k === artKey) return; artKey = k; A = ART[k]; cache.clear(); backs.clear(); }
const ink = s => (INK === FOUR ? A.four || FOUR : A.two ? [A.two[0], A.two[1], A.two[1], A.two[0]] : TWO)[s];
// Rückseite: die gewählte aus der Sammlung, im Stil des Tischs umrandet; im Strich eine eigene
const backs = new Map();
export function pback(svg) {
  if (artKey === "foto" || artKey === "spiel") return svg; if (backs.has(svg)) return backs.get(svg);
  const out = artKey === "strich" ? `<svg viewBox="0 0 100 150" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect x="2" y="2" width="96" height="146" rx="9" fill="#0a1024" stroke="#f4ead2" stroke-width="4"/><path d="M50 30 80 75 50 120 20 75Z M50 48 68 75 50 102 32 75Z M50 30V14M50 120v16M20 75H10M80 75h10" fill="none" stroke="#f4ead2" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/></svg>`
    : svg.replace(/<\/svg>\s*$/, `<rect x="2.500" y="2.500" width="95" height="145" rx="8" fill="none" stroke="${A.line}" stroke-width="${artKey === "comic" ? 6 : 4.5}"/></svg>`);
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
  const r = rankOf(c), s = suitOf(c), k = ink(s), face = r >= 9 && r <= 11;
  const F = w => A.out ? `fill="${A.bg}" stroke="${k}" stroke-width="${w}" stroke-linejoin="round"` : A.edge && k !== A.edge ? `fill="${k}" stroke="${A.edge}" stroke-width="${w * .75}" stroke-linejoin="round" paint-order="stroke"` : `fill="${k}"`;
  const svg = `<svg class="pcard" viewBox="0 0 64 90" aria-hidden="true"><rect x="${A.w / 2}" y="${A.w / 2}" width="${64 - A.w}" height="${90 - A.w}" rx="${7.7 - A.w / 2}" fill="${A.bg}" stroke="${A.line}" stroke-width="${A.w}"/>
    <text x="${r === 8 ? 15.5 : 14}" y="25" text-anchor="middle" font-family="Fredoka, system-ui, sans-serif" font-weight="700" font-size="${r === 8 ? 23 : 27}" ${r === 8 ? `letter-spacing="-2"` : ""} fill="${k}">${RANKS[r]}</text>
    <g transform="translate(6 29) scale(.68)" ${F(2.6)}>${SUIT[s]}</g>
    ${face ? `<g ${F(2.2)} transform="translate(13 16) scale(.82)">${HEAD[r]}</g><g transform="translate(22 52) scale(1.420)" ${F(1.3)}>${SUIT[s]}</g>` : `<g transform="translate(${r === 12 ? 17 : 22} ${r === 12 ? 39 : 47}) scale(${r === 12 ? 1.82 : 1.6})" ${F(1.2)}>${SUIT[s]}</g>`}</svg>`;
  cache.set(c, svg); return svg;
}
