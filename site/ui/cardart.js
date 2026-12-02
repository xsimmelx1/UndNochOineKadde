// Eigenes Kartendesign als SVG. Jede Farbe hat zusätzlich eine eigene Form (Kreis, Dreieck, Quadrat, Stern),
// damit das Spiel auch bei Farbsehschwäche lesbar ist.
import { COLOR_NAMES, KIND_NAMES, cardLabel } from "../engine/cards.js";

export const PAL = [
  { a: "#ff6b6b", b: "#d92f3a", d: "#8f1520" },   // Rot
  { a: "#ffd24a", b: "#f0a500", d: "#9a6500" },   // Gelb
  { a: "#45d18f", b: "#13a064", d: "#0a6640" },   // Grün
  { a: "#5b9bff", b: "#2563e0", d: "#123c94" },   // Blau
];
export const WILD = { a: "#3a2f6b", b: "#1a1438", d: "#0d0a20" };

// Formen im Feld -50..50
const SHAPES = [
  s => `<circle r="${s}"/>`,
  s => `<path d="M0 ${-s * 1.1}L${s * 1.05} ${s * 0.75}H${-s * 1.05}Z" stroke-linejoin="round"/>`,
  s => `<rect x="${-s * 0.85}" y="${-s * 0.85}" width="${s * 1.7}" height="${s * 1.7}" rx="${s * 0.22}"/>`,
  s => { let d = ""; for (let i = 0; i < 10; i++) { const r = i % 2 ? s * 0.5 : s * 1.08, a = Math.PI / 5 * i - Math.PI / 2; d += (i ? "L" : "M") + (r * Math.cos(a)).toFixed(1) + " " + (r * Math.sin(a)).toFixed(1); } return `<path d="${d}Z" stroke-linejoin="round"/>`; },
];
export const shapeSvg = (c, s, attrs = "") => `<g ${attrs}>${SHAPES[c](s)}</g>`;

// Symbole (Mittelpunkt 0,0; Größe ~ s)
const T = (txt, size, extra = "") => `<text class="cd-t" font-size="${size}" ${extra}>${txt}</text>`;
const skipIcon = s => `<g fill="none" stroke="#fff" stroke-width="${s * 0.22}" stroke-linecap="round"><circle r="${s * 0.8}"/><path d="M${-s * 0.55} ${s * 0.55}L${s * 0.55} ${-s * 0.55}"/></g>`;
const revIcon = s => `<g fill="none" stroke="#fff" stroke-width="${s * 0.2}" stroke-linecap="round" stroke-linejoin="round">
  <path d="M${-s * 0.75} ${-s * 0.1}A${s * 0.75} ${s * 0.75} 0 0 1 ${s * 0.55} ${-s * 0.5}"/><path d="M${s * 0.3} ${-s * 0.85}L${s * 0.62} ${-s * 0.48}L${s * 0.2} ${-s * 0.3}"/>
  <path d="M${s * 0.75} ${s * 0.1}A${s * 0.75} ${s * 0.75} 0 0 1 ${-s * 0.55} ${s * 0.5}"/><path d="M${-s * 0.3} ${s * 0.85}L${-s * 0.62} ${s * 0.48}L${-s * 0.2} ${s * 0.3}"/></g>`;
const layersIcon = s => `<g fill="#fff" stroke="rgba(0,0,0,.25)" stroke-width="2">${[0.5, 0, -0.5].map(o => `<rect x="${-s * 0.55 + o * s * 0.35}" y="${-s * 0.75 + o * s * 0.35}" width="${s * 1.1}" height="${s * 1.5}" rx="${s * 0.15}" opacity="${0.55 + (o + 0.5) * 0.45}"/>`).join("")}</g>`;
const fuseIcon = s => `<g><circle cy="${s * 0.15}" r="${s * 0.7}" fill="#fff"/><path d="M${s * 0.35} ${-s * 0.45}Q${s * 0.7} ${-s * 0.95} ${s * 0.95} ${-s * 0.8}" fill="none" stroke="#fff" stroke-width="${s * 0.14}" stroke-linecap="round"/>
  <circle cx="${s * 0.98}" cy="${-s * 0.85}" r="${s * 0.2}" fill="#ffd24a"/><circle cx="${-s * 0.2}" cy="${-s * 0.05}" r="${s * 0.18}" fill="rgba(0,0,0,.18)"/></g>`;
const swapIcon = s => `<g fill="none" stroke="#fff" stroke-width="${s * 0.2}" stroke-linecap="round" stroke-linejoin="round"><path d="M${-s * 0.8} ${-s * 0.3}H${s * 0.75}M${s * 0.4} ${-s * 0.65}L${s * 0.8} ${-s * 0.3}L${s * 0.4} ${s * 0.05}"/><path d="M${s * 0.8} ${s * 0.4}H${-s * 0.75}M${-s * 0.4} ${s * 0.05}L${-s * 0.8} ${s * 0.4}L${-s * 0.4} ${s * 0.75}"/></g>`;
const pressIcon = s => `<g fill="none" stroke="#fff" stroke-width="${s * 0.22}" stroke-linecap="round" stroke-linejoin="round"><path d="M${-s * 0.7} ${-s * 0.6}L${-s * 0.1} 0L${-s * 0.7} ${s * 0.6}M${s * 0.05} ${-s * 0.6}L${s * 0.65} 0L${s * 0.05} ${s * 0.6}"/></g>`;
const punchIcon = s => `<g><path d="M0 ${-s * 0.95}L${s * 0.8} ${-s * 0.6}V${s * 0.05}Q${s * 0.8} ${s * 0.7} 0 ${s * 1.0}Q${-s * 0.8} ${s * 0.7} ${-s * 0.8} ${s * 0.05}V${-s * 0.6}Z" fill="#fff"/>
  <path d="M${s * 0.35} ${s * 0.15}H${-s * 0.3}M${-s * 0.05} ${-s * 0.15}L${-s * 0.35} ${s * 0.15}L${-s * 0.05} ${s * 0.45}" fill="none" stroke="#1a1438" stroke-width="${s * 0.16}" stroke-linecap="round" stroke-linejoin="round"/></g>`;
const trickIcon = s => `<g><path d="M0 ${-s * 0.95}L${s * 0.95} ${s * 0.75}H${-s * 0.95}Z" fill="#fff" stroke="#fff" stroke-width="${s * 0.12}" stroke-linejoin="round"/>${T("!", s * 1.05, `y="${s * 0.62}" fill="#1a1438" stroke="none"`)}</g>`;
const ringIcon = (s, w = 0.32) => {
  // vier Farbsegmente als Ring – das Joker-Zeichen
  const seg = (i) => { const a0 = -Math.PI / 2 + i * Math.PI / 2 + 0.06, a1 = a0 + Math.PI / 2 - 0.12, r = s, ri = s * (1 - w);
    const p = (r, a) => `${(r * Math.cos(a)).toFixed(1)} ${(r * Math.sin(a)).toFixed(1)}`;
    return `<path d="M${p(r, a0)}A${r} ${r} 0 0 1 ${p(r, a1)}L${p(ri, a1)}A${ri} ${ri} 0 0 0 ${p(ri, a0)}Z" fill="${PAL[[0, 1, 2, 3][i]].b}"/>`; };
  return `<g>${[0, 1, 2, 3].map(seg).join("")}</g>`;
};

function centerFor(c, s) {
  switch (c.k) {
    case "n": return T(c.v, s * 1.45, `y="${s * 0.5}"`) + (c.v === 6 || c.v === 9 ? `<rect x="${-s * 0.3}" y="${s * 0.62}" width="${s * 0.6}" height="${s * 0.1}" rx="${s * 0.05}" fill="#fff"/>` : "");
    case "d2": return T("+2", s * 1.0, `y="${s * 0.35}"`);
    case "skip": return skipIcon(s * 0.9);
    case "dskip": return `<g transform="translate(${-s * 0.33} 0)">${skipIcon(s * 0.55)}</g><g transform="translate(${s * 0.33} 0)">${skipIcon(s * 0.55)}</g>`;
    case "rev": return revIcon(s * 0.95);
    case "clear": case "dclear": return layersIcon(s * 0.8);
    case "fuse": return fuseIcon(s * 0.8);
    case "w": return ringIcon(s * 0.95);
    case "w4": case "w6": return ringIcon(s * 0.95, 0.24) + T("+" + (c.k === "w4" ? 4 : 6), s * 0.75, `y="${s * 0.26}"`);
    case "wr4": case "wr6": return ringIcon(s * 0.95, 0.2) + `<g transform="translate(0 ${-s * 0.25}) scale(.42)">${revIcon(s)}</g>` + T("+" + (c.k === "wr4" ? 4 : 6), s * 0.5, `y="${s * 0.48}"`);
    case "trick": return ringIcon(s * 0.95, 0.2) + `<g transform="scale(.55)">${trickIcon(s)}</g>`;
    case "punch": return ringIcon(s * 0.95, 0.2) + `<g transform="scale(.55)">${punchIcon(s)}</g>`;
    case "press": return ringIcon(s * 0.95, 0.2) + `<g transform="scale(.6)">${pressIcon(s)}</g>`;
    case "wclear": return ringIcon(s * 0.95, 0.2) + `<g transform="scale(.6)">${layersIcon(s)}</g>`;
    case "swap": return ringIcon(s * 0.95, 0.2) + `<g transform="scale(.6)">${swapIcon(s)}</g>`;
    case "half": return ringIcon(s * 0.95, 0.2) + T("½", s * 0.75, `y="${s * 0.26}"`);
  }
  return "";
}
function cornerFor(c) {
  switch (c.k) {
    case "n": return T(c.v, 22, `y="8"`);
    case "d2": return T("+2", 17, `y="6"`);
    case "w4": case "wr4": return T("+4", 17, `y="6"`);
    case "w6": case "wr6": return T("+6", 17, `y="6"`);
    case "half": return T("½", 19, `y="7"`);
    default: return `<g transform="scale(.42)">${centerFor({ ...c, k: c.k === "dclear" ? "clear" : c.k }, 26).replace(/<text[^>]*>[^<]*<\/text>/g, "")}</g>`;
  }
}

const cache = new Map();
export function cardSvg(c) {
  const key = c.k + c.c + ":" + c.v + ":" + (c.c2 ?? "");
  if (cache.has(key)) return cache.get(key);
  const wild = c.c < 0, P = wild ? WILD : PAL[c.c];
  const g = "g" + key.replace(/[^a-z0-9]/gi, "");
  let bg = `<linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${P.a}"/><stop offset="1" stop-color="${P.b}"/></linearGradient>`;
  let body = `<rect x="2" y="2" width="96" height="146" rx="13" fill="url(#${g})"/>`;
  if (c.k === "dclear") {
    const Q = PAL[c.c2];
    bg += `<linearGradient id="${g}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${Q.a}"/><stop offset="1" stop-color="${Q.b}"/></linearGradient>`;
    body += `<path d="M98 60V135A13 13 0 0 1 85 148H30Z" fill="url(#${g}b)"/><g transform="translate(54 135)" fill="#fff" opacity=".9">${SHAPES[c.c2](6)}</g>`;   // Zweitfarbe auch als Form (Farbsehschwäche)
  }
  // Muster: feine Diagonalstreifen, dazu die Farbform groß und halbtransparent in der Mitte
  const pattern = `<g opacity=".08" stroke="#fff" stroke-width="6">${[...Array(9)].map((_, i) => `<path d="M${-60 + i * 25} 160L${40 + i * 25} -10"/>`).join("")}</g>`;
  const medal = wild ? `<circle cx="50" cy="75" r="36" fill="rgba(255,255,255,.07)"/>`
    : `<g transform="translate(50 75)" fill="rgba(255,255,255,.22)" stroke="rgba(255,255,255,.35)" stroke-width="2">${SHAPES[c.c](34)}</g>`;
  const cornerShape = (x, y) => wild ? "" : `<g transform="translate(${x} ${y})" fill="#fff" opacity=".9">${SHAPES[c.c](5)}</g>`;
  const svg = `<svg viewBox="0 0 100 150" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${cardLabel(c)}"><defs>${bg}<clipPath id="${g}c"><rect x="2" y="2" width="96" height="146" rx="13"/></clipPath></defs>
  <rect x="0" y="0" width="100" height="150" rx="15" fill="${P.d}"/>${body}<g clip-path="url(#${g}c)">${pattern}</g>
  <rect x="7" y="7" width="86" height="136" rx="10" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1.5"/>
  ${medal}<g transform="translate(50 75)">${centerFor(c, 34)}</g>
  <g transform="translate(19 23)">${cornerFor(c)}</g>${cornerShape(19, 42)}
  <g transform="rotate(180 50 75)"><g transform="translate(19 23)">${cornerFor(c)}</g>${cornerShape(19, 42)}</g></svg>`;
  cache.set(key, svg);
  return svg;
}

// Rückseite: eigenes Zeichen – vier Farbwinkel als Kaskade
// Verläufe/Muster der Rückseite stehen genau einmal im Dokument (BACK_DEFS, beim Start eingefügt) –
// doppelte IDs in ausgeblendeten Fächern würden sie sonst „verschlucken“
export const BACK_DEFS = `<svg id="kartendefs" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true" focusable="false"><defs><linearGradient id="bk" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4b3a9c"/><stop offset="1" stop-color="#22184f"/></linearGradient>
<pattern id="bkp" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="12" height="12" fill="none"/><circle cx="6" cy="6" r="1.4" fill="rgba(255,255,255,.12)"/></pattern></defs></svg>`;
export function installDefs(doc = document) { if (!doc.getElementById("kartendefs")) doc.body.insertAdjacentHTML("afterbegin", BACK_DEFS); }
export const BACK_SVG = `<svg viewBox="0 0 100 150" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<rect width="100" height="150" rx="15" fill="#140f30"/><rect x="2" y="2" width="96" height="146" rx="13" fill="url(#bk)"/><rect x="2" y="2" width="96" height="146" rx="13" fill="url(#bkp)"/>
<rect x="8" y="8" width="84" height="134" rx="10" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="1.5"/>
<g transform="translate(50 75)" stroke-linecap="round" stroke-linejoin="round" fill="none" stroke-width="9">
<path d="M-26 -34L0 -18L26 -34" stroke="${PAL[0].b}"/><path d="M-26 -14L0 2L26 -14" stroke="${PAL[1].b}"/><path d="M-26 6L0 22L26 6" stroke="${PAL[2].b}"/><path d="M-26 26L0 42L26 26" stroke="${PAL[3].b}"/></g></svg>`;

export const LOGO_SVG = (size = 64) => `<svg width="${size}" height="${size}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g stroke-linecap="round" stroke-linejoin="round" fill="none" stroke-width="9" transform="translate(50 50)">
<path d="M-28 -34L0 -19L28 -34" stroke="${PAL[0].b}"/><path d="M-28 -14L0 1L28 -14" stroke="${PAL[1].b}"/><path d="M-28 6L0 21L28 6" stroke="${PAL[2].b}"/><path d="M-28 26L0 41L28 26" stroke="${PAL[3].b}"/></g></svg>`;

export const colorName = i => COLOR_NAMES[i];
export const kindName = k => KIND_NAMES[k];
