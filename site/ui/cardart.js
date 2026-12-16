// Eigenes Kartendesign als SVG. Jede Farbe hat zusätzlich eine eigene Form (Kreis, Dreieck, Quadrat, Stern),
// damit das Spiel auch bei Farbsehschwäche lesbar ist.
import { cardLabel } from "../engine/cards.js";

export const PAL = [
  { a: "#ff6b6b", b: "#d92f3a", d: "#8f1520" },   // Rot
  { a: "#ffd24a", b: "#f0a500", d: "#9a6500" },   // Gelb
  { a: "#45d18f", b: "#13a064", d: "#0a6640" },   // Grün
  { a: "#5b9bff", b: "#2563e0", d: "#123c94" },   // Blau
];
export const WILD = { a: "#3a3a3a", b: "#111111", d: "#000000" };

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
  let bg = `<linearGradient id="${g}" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="${P.a}"/><stop offset=".3" stop-color="${P.b}"/><stop offset="1" stop-color="${P.b}"/></linearGradient>`;
  // Wasserzeichen: große Farbform (Farbsehschwäche) bzw. beim Joker vier Farbkeile
  const mark = wild
    ? `<g opacity=".3">${[[0, "M50 76L6 6H94Z"], [1, "M50 76L94 6V144Z"], [2, "M50 76L94 144H6Z"], [3, "M50 76L6 144V6Z"]].map(([i, d]) => `<path d="${d}" fill="${PAL[i].b}"/>`).join("")}</g>`
    : `<g transform="translate(50 76)" fill="#fff" opacity=".14">${SHAPES[c.c](33)}</g>`;
  let body = `<rect x="5" y="5" width="90" height="140" rx="5" fill="url(#${g})"/>${mark}`;
  if (c.k === "dclear") {
    const Q = PAL[c.c2];
    bg += `<linearGradient id="${g}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${Q.a}"/><stop offset="1" stop-color="${Q.b}"/></linearGradient>`;
    body += `<path d="M94 60V136A8 8 0 0 1 86 144H30Z" fill="url(#${g}b)"/><g transform="translate(56 133)" fill="#fff" opacity=".95">${SHAPES[c.c2](6)}</g>`;   // Zweitfarbe auch als Form (Farbsehschwäche)
  }
  // Glanz oben links, große Mitte mit dunkler Kontur; die Farbform steht klein in den Ecken (Farbsehschwäche)
  const sheen = `<path d="M5 10a5 5 0 0 1 5-5h80a5 5 0 0 1 5 5v40c-30 12-60 12-90 0z" fill="#fff" opacity=".12"/>`
    // Details: feine Leinen-Struktur, Tiefe zum unteren Rand, feiner Innenrahmen mit kleinen Eckpunkten
    + `<rect x="5" y="5" width="90" height="140" rx="5" fill="url(#lin)"/>`
    + `<path d="M5 104c30 10 60 10 90 0v36a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5z" fill="#000" opacity=".1"/>`
    + `<rect x="8.5" y="8.5" width="83" height="133" rx="3.5" fill="none" stroke="#fff" stroke-opacity=".38" stroke-width=".9"/>`
    + `<g fill="#fff" opacity=".5"><circle cx="81" cy="12.5" r="1.1"/><circle cx="19" cy="137.5" r="1.1"/></g>`;
  const cornerShape = (x, y) => wild ? "" : `<g transform="translate(${x} ${y})" fill="#fff" stroke="#141414" stroke-width="1.6" paint-order="stroke">${SHAPES[c.c](5.2)}</g>`;
  const svg = `<svg viewBox="0 0 100 150" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${cardLabel(c)}"><defs>${bg}</defs>
  <rect x="0" y="0" width="100" height="150" rx="8" fill="#fff"/><rect x=".5" y=".5" width="99" height="149" rx="7.5" fill="none" stroke="rgba(0,0,0,.18)" stroke-width="1"/>${body}${sheen}
  <g transform="translate(50 76)" filter="url(#kol)">${centerFor(c, 40)}</g>
  <g transform="translate(19 24)">${cornerFor(c)}</g>${cornerShape(19, 42)}
  <g transform="rotate(180 50 75)"><g transform="translate(19 24)">${cornerFor(c)}</g>${cornerShape(19, 42)}</g></svg>`;
  cache.set(key, svg);
  return svg;
}

// Rückseite: eigenes Zeichen – vier Farbwinkel als Kaskade
// Verläufe/Muster der Rückseite stehen genau einmal im Dokument (BACK_DEFS, beim Start eingefügt) –
// doppelte IDs in ausgeblendeten Fächern würden sie sonst „verschlucken“
export const BACK_DEFS = `<svg id="kartendefs" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true" focusable="false"><defs><linearGradient id="bk" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#363636"/><stop offset="1" stop-color="#0c0c0c"/></linearGradient>
<pattern id="bkp" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="12" height="12" fill="none"/><circle cx="6" cy="6" r="1.3" fill="rgba(255,255,255,.07)"/></pattern>
<pattern id="lin" width="3" height="3" patternUnits="userSpaceOnUse"><rect width="3" height="1" fill="rgba(255,255,255,.05)"/><rect width="1" height="3" fill="rgba(0,0,0,.04)"/></pattern>
<pattern id="cst" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)"><rect width="9" height="9" fill="none"/><rect width="4" height="9" fill="rgba(255,255,255,.05)"/></pattern>
<linearGradient id="crim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e9edf5"/></linearGradient>
<radialGradient id="bki" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#4a43c9"/><stop offset=".6" stop-color="#2a2489"/><stop offset="1" stop-color="#15124f"/></radialGradient>
<linearGradient id="bke" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#dfe4f2"/></linearGradient>
<filter id="kol" x="-30%" y="-30%" width="160%" height="160%" color-interpolation-filters="sRGB"><feMorphology in="SourceAlpha" operator="dilate" radius="2.6" result="d"/><feFlood flood-color="#141414"/><feComposite in2="d" operator="in" result="o"/><feOffset in="o" dy="2.6" result="s"/><feMerge><feMergeNode in="s"/><feMergeNode in="o"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs></svg>`;
export function installDefs(doc = document) { if (!doc.getElementById("kartendefs")) doc.body.insertAdjacentHTML("afterbegin", BACK_DEFS); }
// Kartenrücken (Sammlung): gleiche Form, eigene Farben/Muster. BACK_SVG ist eine Live-Bindung – setBack() tauscht ihn überall aus.
const W = { ray: "#fff", rayO: ".07", dash: "rgba(255,255,255,.28)" };
const dots = (n, col, seed) => { let x = seed, out = ""; const r = () => (x = (x * 16807) % 2147483647) / 2147483647; for (let i = 0; i < n; i++) { const s = .5 + r() * 1.3; out += `<path transform="translate(${(8 + r() * 84).toFixed(1)} ${(8 + r() * 134).toFixed(1)}) scale(${s.toFixed(2)})" d="M0 -2L.6 -.6L2 0L.6 .6L0 2L-.6 .6L-2 0L-.6 -.6Z" fill="${col}" opacity="${(.35 + r() * .5).toFixed(2)}"/>`; } return out; };
const waves = col => Array.from({ length: 9 }, (_, i) => `<path d="M5 ${20 + i * 15}q11 -6 22 0t22 0t22 0t22 0" stroke="${col}" stroke-opacity=".22" stroke-width="2" fill="none"/>`).join("");
// Pixelmuster (Spielhalle): kleine Figuren aus Kästchen
const pixels = cols => { const F = ["01110111111010111111010", "0011001111111011111101101"]; let o = ""; for (let r = 0; r < 6; r++) for (let q = 0; q < 4; q++) { const f = F[(r + q) % 2], x0 = 10 + q * 21 + (r % 2) * 5, y0 = 12 + r * 22; for (let i = 0; i < f.length; i++) if (f[i] === "1") o += `<rect x="${x0 + (i % 5) * 2.2}" y="${y0 + Math.floor(i / 5) * 2.2}" width="2.2" height="2.2" fill="${cols[(r + q) % cols.length]}" opacity=".55"/>`; } return o; };
const rings = col => [[26, 34, 11], [74, 112, 15], [78, 26, 6]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${col}" opacity=".4"/><ellipse cx="${x}" cy="${y}" rx="${r * 1.8}" ry="${r * .45}" transform="rotate(-18 ${x} ${y})" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1.4"/>`).join("");
const checks = col => { let o = ""; for (let y = 0; y < 14; y++) for (let x = 0; x < 9; x++) if ((x + y) % 2) o += `<rect x="${5 + x * 10}" y="${5 + y * 10}" width="10" height="10" fill="${col}"/>`; return o; };
const grain = () => Array.from({ length: 14 }, (_, i) => `<path d="M${8 + i * 6.3} 5c${(i % 3) - 1} 40 ${2 - (i % 4)} 90 ${(i % 2) * 2 - 1} 140" stroke="rgba(40,18,4,.22)" stroke-width="${(.6 + (i * 7 % 5) * .25).toFixed(2)}" fill="none"/>`).join("");
export const BACK_STYLES = {
  klassik: { ...W, ink: "#15124f", grad: RAD("#4a43c9", "#2a2489", "#15124f") },
  rubin: { ...W, ink: "#5c0d1a", grad: RAD("#e0485a", "#a51f33", "#5c0d1a") },
  smaragd: { ...W, ink: "#0a4a2b", grad: RAD("#2fbf7a", "#17844f", "#0a4a2b") },
  holz: { ...W, rayO: ".05", ink: "#4a2a12", grad: RAD("#c98a4b", "#8a5428", "#4a2a12"), extra: grain() },
  nacht: { ray: "#ffd56a", rayO: ".06", dash: "rgba(255,213,106,.45)", ink: "#07080e", grad: RAD("#2a2f45", "#151826", "#07080e"), extra: dots(10, "#ffd56a", 7) },
  sterne: { ...W, ink: "#1b0d45", grad: RAD("#6b3fd1", "#3c1f86", "#1b0d45"), extra: dots(26, "#fff", 11) },
  regenbogen: { ...W, rayO: ".12", dash: "rgba(255,255,255,.5)", ink: "#1c1c2a", grad: id => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">${PAL.map((c, i) => `<stop offset="${(i / 3).toFixed(2)}" stop-color="${c.b}"/>`).join("")}</linearGradient>` },
  gold: { ray: "#fff", rayO: ".14", dash: "rgba(255,255,255,.55)", ink: "#5a3a08", grad: RAD("#ffe08a", "#d4a028", "#7a5410") },
  // Shop
  kirsche: { ...W, ink: "#5e0b2f", grad: RAD("#ff6f9c", "#d02a5e", "#5e0b2f") },
  ozean: { ray: "#bff4ff", rayO: ".1", dash: "rgba(191,244,255,.45)", ink: "#06324a", grad: RAD("#3fd0e0", "#1477a8", "#06324a"), extra: waves("#bff4ff") },
  lava: { ray: "#ffd27a", rayO: ".1", dash: "rgba(255,170,60,.55)", ink: "#2a0804", grad: RAD("#ff8a2a", "#c22a0c", "#2a0804"), extra: dots(14, "#ffcf5a", 23) },
  karo: { ...W, rayO: ".04", ink: "#1a2a4a", grad: RAD("#5a7ac8", "#2e4a8a", "#1a2a4a"), extra: checks("rgba(255,255,255,.13)") },
  // passend zu den Soundpaketen
  taverne: { ray: "#ffd9a0", rayO: ".07", dash: "rgba(240,196,120,.7)", ink: "#2c1206", grad: RAD("#a3602e", "#6b3514", "#2c1206"), extra: grain() },
  lofi: { ray: "#fff", rayO: ".1", dash: "rgba(255,255,255,.45)", ink: "#43335f", grad: RAD("#f3b8a8", "#b583b5", "#5b4a86"), extra: waves("#fff") },
  spielhalle: { ray: "#6df0ff", rayO: ".05", dash: "rgba(109,240,255,.7)", ink: "#080a2a", grad: RAD("#2a2f8c", "#171a58", "#080a2a"), extra: pixels(["#6df0ff", "#ff5fb0", "#ffe45a"]) },
  weltall: { ray: "#cfc4ff", rayO: ".07", dash: "rgba(207,196,255,.5)", ink: "#06051a", grad: RAD("#4a3f9a", "#1c1850", "#06051a"), extra: dots(30, "#fff", 17) + rings("#a98bff") },
  neon: { ray: "#3dffd8", rayO: ".09", dash: "rgba(61,255,216,.75)", ink: "#090616", grad: RAD("#2a1458", "#130a2c", "#090616"), extra: dots(18, "#ff4fd8", 31) },
  diamant: { ray: "#fff", rayO: ".18", dash: "rgba(255,255,255,.75)", ink: "#2a3c5a", grad: RAD("#ffffff", "#bcd2ee", "#6a86b0"), extra: dots(22, "#ffffff", 41) },
};
function RAD(a, b, c) { return id => `<radialGradient id="${id}" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="${a}"/><stop offset=".6" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></radialGradient>`; }
export function backSvg(k) {
  const B = BACK_STYLES[k] || BACK_STYLES.klassik, id = "bki-" + (BACK_STYLES[k] ? k : "klassik");
  return `<svg viewBox="0 0 100 150" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<rect width="100" height="150" rx="8" fill="#fff"/><rect x=".5" y=".5" width="99" height="149" rx="7.5" fill="none" stroke="rgba(0,0,0,.18)" stroke-width="1"/>
<defs>${B.grad(id)}</defs><rect x="5" y="5" width="90" height="140" rx="5" fill="url(#${id})"/>
<svg x="5" y="5" width="90" height="140" viewBox="5 5 90 140"><g fill="${B.ray}" opacity="${B.rayO}"><path d="M50 72L169.6 62.4L169.6 81.6Z"/><path d="M50 72L166.7 99.8L160.8 118.1Z"/><path d="M50 72L152.4 134.6L141.1 150.1Z"/><path d="M50 72L128.1 163.1L112.6 174.4Z"/><path d="M50 72L96.1 182.8L77.8 188.7Z"/><path d="M50 72L59.6 191.6L40.4 191.6Z"/><path d="M50 72L22.2 188.7L3.9 182.8Z"/><path d="M50 72L-12.6 174.4L-28.1 163.1Z"/><path d="M50 72L-41.1 150.1L-52.4 134.6Z"/><path d="M50 72L-60.8 118.1L-66.7 99.8Z"/><path d="M50 72L-69.6 81.6L-69.6 62.4Z"/><path d="M50 72L-66.7 44.2L-60.8 25.9Z"/><path d="M50 72L-52.4 9.4L-41.1 -6.1Z"/><path d="M50 72L-28.1 -19.1L-12.6 -30.4Z"/><path d="M50 72L3.9 -38.8L22.2 -44.7Z"/><path d="M50 72L40.4 -47.6L59.6 -47.6Z"/><path d="M50 72L77.8 -44.7L96.1 -38.8Z"/><path d="M50 72L112.5 -30.4L128.1 -19.1Z"/><path d="M50 72L141.1 -6.1L152.4 9.4Z"/><path d="M50 72L160.8 25.9L166.7 44.2Z"/></g>${B.extra || ""}</svg>
<rect x="11" y="11" width="78" height="128" rx="5" fill="none" stroke="${B.dash}" stroke-width="1.2" stroke-dasharray="3 3"/>
<path d="M6 14a8 8 0 0 1 8-8h72a8 8 0 0 1 8 8v38c-30 13-58 13-88 0z" fill="#fff" opacity=".1"/>
<g transform="translate(50 74)"><rect x="-27" y="-27" width="54" height="54" rx="13" transform="translate(0 3) rotate(45)" fill="${B.ink}" opacity=".45"/>
<rect x="-26" y="-26" width="52" height="52" rx="12" transform="rotate(45)" fill="url(#bke)" stroke="${B.ink}" stroke-width="2.5"/>
<g transform="scale(.62) translate(0 -4)" stroke-linecap="round" stroke-linejoin="round" fill="none" stroke-width="9">
<path d="M-24 -30L0 -16L24 -30" stroke="${PAL[0].b}"/><path d="M-24 -11L0 3L24 -11" stroke="${PAL[1].b}"/><path d="M-24 8L0 22L24 8" stroke="${PAL[2].b}"/><path d="M-24 27L0 41L24 27" stroke="${PAL[3].b}"/></g></g></svg>`;
}
export let BACK_KEY = "klassik";
export let BACK_SVG = backSvg(BACK_KEY);
export function setBack(k) { BACK_KEY = BACK_STYLES[k] ? k : "klassik"; BACK_SVG = backSvg(BACK_KEY); }

export const LOGO_SVG = (size = 64) => `<svg width="${size}" height="${size}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g stroke-linecap="round" stroke-linejoin="round" fill="none" stroke-width="9" transform="translate(50 50)">
<path d="M-28 -34L0 -19L28 -34" stroke="${PAL[0].b}"/><path d="M-28 -14L0 1L28 -14" stroke="${PAL[1].b}"/><path d="M-28 6L0 21L28 6" stroke="${PAL[2].b}"/><path d="M-28 26L0 41L28 26" stroke="${PAL[3].b}"/></g></svg>`;

