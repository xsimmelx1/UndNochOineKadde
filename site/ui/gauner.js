// Die Runde am Pokertisch: feste Figuren je Schauplatz (Hinterhof, Keller, Casino) – eigene Grafik, Aufbau wie avatar.js.
// Jede Figur hat Gesicht, Kopf, Beiwerk und ein paar Sprüche. Ein Spruch verrät nie etwas über die Karten.
import { faceSvg } from "./avatar.js";
import { PLACES } from "../engine/pokerseat.js";
import { CAST as CAST_DATA, castOf } from "../engine/pokercast.js";

const OL = `stroke="#1d130f" stroke-width="1.1" stroke-linejoin="round"`;
// Haut, Haarfarbe, Kleidung, Hintergrund; h: Kopf, e: Augen, m: Mund, x: Beiwerk
const CAST = {
  hof: [
    { n: "Ratte", s: "#e8c3a0", c: "#4a4038", k: "#3d4a3a", b: "#59684e", h: ["beanie", "#7a2f2a"], e: "narrow", m: "grin", x: ["stubble", "longnose"] },
    { n: "Die Elster", s: "#f3cdae", c: "#15151d", k: "#2b2440", b: "#5d4d86", h: ["bobL", "#15151d"], e: "lash", m: "smirk", x: ["streak", "earring"] },
    { n: "Zahnlos-Ede", s: "#dca47c", c: "#b9b2a6", k: "#6b4a2e", b: "#9a7245", h: ["flat", "#5d5346"], e: "wide", m: "gap", x: ["stubble", "nose"] },
    { n: "Kippe", s: "#c98a5f", c: "#2b1b12", k: "#24303c", b: "#3f5a70", h: ["hood", "#33414f"], e: "tired", m: "cig", x: ["stubble"] },
    { n: "Narben-Nico", s: "#f0c9a6", c: "#6b3a1c", k: "#1f1f26", b: "#7a3b33", h: ["buzz", "#6b3a1c"], e: "narrow", m: "flat", x: ["scar", "chain"] },
    { n: "Der Lange", s: "#f0c9a6", c: "#8a5a2b", k: "#49563a", b: "#7f8f55", h: ["slick", "#8a5a2b"], e: "tired", m: "smirk", x: ["brow", "stick"] },
    { n: "Pfützen-Paula", s: "#f6d2b6", c: "#b5522b", k: "#b98a1e", b: "#3e7c86", h: ["rain", "#e0ac2b"], e: "dot", m: "grin", x: ["freckles", "curlsO"] },
    { n: "Dosen-Dieter", s: "#e5a982", c: "#e9e4da", k: "#3a5530", b: "#6c8a4c", h: ["bald", "#e9e4da"], e: "one", m: "beard", x: ["nose"] },
  ],
  keller: [
    { n: "Der Buchhalter", s: "#8a5636", c: "#1a100c", k: "#3a3a44", b: "#5b6a4a", h: ["visor", "#2f8a57"], e: "dot", m: "flat", x: ["specs", "tie"] },
    { n: "Onkel Toni", s: "#e0a97f", c: "#222226", k: "#1b1b22", b: "#7a2f3a", h: ["fedora", "#26262e"], e: "narrow", m: "cigar", x: ["mustache", "tie"] },
    { n: "Schweige-Gitta", s: "#f0c7a8", c: "#8c8c96", k: "#3a2c48", b: "#4e4470", h: ["bunO", "#8c8c96"], e: "narrow", m: "flat", x: ["specsL", "pearls"] },
    { n: "Einauge", s: "#c98a5f", c: "#2b1b12", k: "#4a2e1d", b: "#34586b", h: ["bandana", "#a3262e"], e: "patch", m: "gold", x: ["stubble", "ringE"] },
    { n: "Schrauben-Uwe", s: "#e5b08a", c: "#7a4a22", k: "#2b4a78", b: "#8a6a34", h: ["flat", "#3b4a62"], e: "dot", m: "grin", x: ["smudge", "mustacheB"] },
    { n: "Die Witwe", s: "#f5dccb", c: "#17131c", k: "#17131c", b: "#5a2740", h: ["veil", "#17131c"], e: "lash", m: "red", x: ["pearls"] },
    { n: "Stumpfe Klinge", s: "#eec3a2", c: "#5a2a16", k: "#2e2e36", b: "#6b5a3a", h: ["mohawk", "#b33a2a"], e: "narrow", m: "smirk", x: ["scar", "chain"] },
    { n: "Kohlen-Karl", s: "#d7a47e", c: "#2a2624", k: "#37322e", b: "#a3552a", h: ["beanie", "#2a2624"], e: "tired", m: "beard", x: ["smudge"] },
  ],
  casino: [
    { n: "Madame Rouge", s: "#f7d7c2", c: "#a3162c", k: "#a3122b", b: "#5b1030", h: ["wave", "#a3162c"], e: "lash", m: "red", x: ["mole", "diamonds"] },
    { n: "Graf Zaster", s: "#f2d0b4", c: "#c9c6c0", k: "#17171f", b: "#23305c", h: ["tophat", "#17171f"], e: "narrow", m: "smirk", x: ["monocle", "mustacheC", "bow"] },
    { n: "Lady Karat", s: "#8f5a38", c: "#1a100c", k: "#1b5a4a", b: "#0f3f3a", h: ["updo", "#1a100c"], e: "lash", m: "red", x: ["tiara", "diamonds"] },
    { n: "Der Baron", s: "#eec3a2", c: "#2a2422", k: "#3b1a4a", b: "#6a4a1c", h: ["slick", "#2a2422"], e: "narrow", m: "cigar", x: ["mustacheC", "bow"] },
    { n: "Diamant-Dora", s: "#f3cfb3", c: "#e9e2d2", k: "#d8d2c4", b: "#7a5aa0", h: ["wave", "#efe6d0"], e: "shades", m: "grin", x: ["diamonds"] },
    { n: "Silberzunge", s: "#d9a079", c: "#6d6f78", k: "#e9e4d8", b: "#2f4a6a", h: ["slick", "#8b8e98"], e: "wink", m: "gold", x: ["goatee", "bow"] },
    { n: "Monsieur Bluff", s: "#f0c8a8", c: "#3a2418", k: "#7a1c2a", b: "#8a6a2a", h: ["fedora", "#f1eadb"], e: "shades", m: "flat", x: ["pencil", "bow"] },
    { n: "Frau Doktor", s: "#6e452b", c: "#120c0a", k: "#f0ece2", b: "#1d5a63", h: ["bunO", "#120c0a"], e: "dot", m: "smirk", x: ["specsL", "earring"] },
  ],
};
const HATS = {
  beanie: c => `<path d="M15.5 27C14 13 22 8 32 8s18 5 16.5 19z" fill="${c}"/><path d="M14.5 23.5h35v5.5h-35z" fill="${c}"/><path d="M14.5 23.5h35v5.5h-35z" fill="#fff" opacity=".18"/>`,
  flat: c => `<path d="M14 24c0-9 8-14 19-14 10 0 17 5 16 13z" fill="${c}"/><path d="M12 25c10-5 24-5 33-1 4 1 6 3 5 4-12-2-26-2-37 0z" fill="${c}"/><path d="M12 25c10-5 24-5 33-1 4 1 6 3 5 4-12-2-26-2-37 0z" fill="#000" opacity=".25"/>`,
  hood: c => `<path d="M12 46C8 22 18 7 32 7s24 15 20 39c-4 2-7 1-8 0 5-20-2-30-12-30S15 26 20 46c-1 1-4 2-8 0z" fill="${c}"/>`,
  buzz: c => `<path d="M17.5 26c-1-10 6-15.5 14.5-15.5S47.5 16 46.5 26c-3-5-8-7.5-14.5-7.5S20.5 21 17.5 26z" fill="${c}" opacity=".8"/>`,
  slick: c => `<path d="M17 29C15 15 24 9 34 9.5c10 .5 15 8 13.5 19-2-6-4-9-8-11-8-1-16 1-19 3-2 2-3 5-3.5 8.5z" fill="${c}"/><path d="M22 16q9-5 19-1M21 19q9-4 18-2" stroke="#fff" stroke-width="1" opacity=".3" fill="none"/>`,
  rain: c => `<path d="M9 28c5-4 9-5 10-8 1-7 6-11 13-11s12 4 13 11c1 3 5 4 10 8-8 3-38 3-46 0z" fill="${c}"/><path d="M19.5 21q12.5 4 25 0" stroke="#000" stroke-opacity=".3" stroke-width="1.6" fill="none"/>`,
  bald: c => `<path d="M17.5 31c-2-3-1-6 0-7 1 2 1.5 4 1.5 7zM46.5 31c2-3 1-6 0-7-1 2-1.5 4-1.5 7z" fill="${c}"/><path d="M26 15q5-3 10-1" stroke="#fff" stroke-width="2" opacity=".5" fill="none" stroke-linecap="round"/>`,
  visor: c => `<path d="M17.5 26c-1-11 6-15.5 14.5-15.5S47.5 15 46.5 26z" fill="#3b2a1e"/><path d="M15 22h34v3.5H15z" fill="#1d1d22"/><path d="M12 29c3-4 10-5.5 20-5.5S49 25 52 29c-12-2.5-28-2.5-40 0z" fill="${c}" opacity=".85"/>`,
  fedora: c => `<path d="M19 23c0-8 2-14 7-14 3 0 4 2 6 2s3-2 6-2c5 0 7 6 7 14z" fill="${c}"/><path d="M18.5 19.5h27v4h-27z" fill="#a3262e"/><path d="M8 25.5c6-3 14-3.5 24-3.5s18 .5 24 3.5c-7 3-15 3-24 3s-17 0-24-3z" fill="${c}"/>`,
  bandana: c => `<path d="M16.5 26C16 14 23 9.5 32 9.5S48 14 47.5 26c-10-4-21-4-31 0z" fill="${c}"/><path d="M47 23l8-2-3 4 4 3-9-1z" fill="${c}"/><g fill="#fff" opacity=".75"><circle cx="24" cy="18" r="1.1"/><circle cx="32" cy="15" r="1.1"/><circle cx="40" cy="18" r="1.1"/><circle cx="28" cy="21" r="1.1"/><circle cx="36" cy="21" r="1.1"/></g>`,
  mohawk: c => `<path d="M17.5 27c0-8 3-12 7-14l1 5h13l1-5c4 2 7 6 7 14-4-5-8-7-14.5-7S21.5 22 17.5 27z" fill="#0f0b0a" opacity=".6"/><path d="M26 20c-1-8 0-13 2-15l2 3 2-4 2 4 2-3c2 2 3 7 2 15q-6-2-12 0z" fill="${c}"/>`,
  tophat: c => `<path d="M20 22V5h24v17z" fill="${c}"/><path d="M20 16.5h24v5H20z" fill="#c9973f"/><path d="M11 24c5-3 12-3 21-3s16 0 21 3c-6 2.5-13 2.5-21 2.5S17 26.5 11 24z" fill="${c}"/><path d="M23.5 8v8" stroke="#fff" stroke-width="1.4" opacity=".3"/>`,
  veil: c => `<path d="M16 30C14 15 22 9 32 9s18 6 16 21c-2-6-6-10-16-10s-14 4-16 10z" fill="${c}"/><ellipse cx="38" cy="11" rx="13" ry="5" fill="${c}" transform="rotate(12 38 11)"/><path d="M44 7c3-4 6-3 8-1-2 1-3 3-5 4z" fill="#7a1c3a"/>`,
  bobL: c => `<path d="M17 31c-2-14 6-21 15-21s17 7 15 21c-2-5-4-8-7-9.5-7 2-14 1-17-1-2 3-4 6-6 10.5z" fill="${c}"/>`,
  bunO: c => `<path d="M17.5 29C16 17 23 10.5 32 10.5S48 17 46.5 29C44 22 40 18 32 18s-12 4-14.5 11z" fill="${c}"/><path d="M32 11v8" stroke="#000" stroke-opacity=".3" stroke-width="1"/>`,
  wave: c => `<path d="M16.5 32C14 16 23 9 33 9.5 44 10 49 18 47.5 32c-1-5-3-8-6-9-5-1-9-4-11-7-2 6-8 8-11 9-2 2-2.5 4-3 7z" fill="${c}"/><path d="M22 17q6-5 13-4" stroke="#fff" stroke-width="1.6" opacity=".35" fill="none" stroke-linecap="round"/>`,
  updo: c => `<ellipse cx="32" cy="10.5" rx="10.5" ry="7.5" fill="${c}"/><path d="M17.5 29C16 17 23 11.5 32 11.5S48 17 46.5 29c-3-7-8-9.5-14.5-9.5S20.5 22 17.5 29z" fill="${c}"/>`,
};
const BEHIND = {
  bobL: c => `<path d="M14 33c-1-15 7-23 18-23s19 8 18 23c0 6-1 10-3 12H17c-2-2-3-6-3-12z" fill="${c}"/>`,
  wave: c => `<path d="M14 32c-2-14 7-23 18-23s20 9 18 23c-.5 5 3 8 1 14-2 5-8 5-10 3V36H23v13c-2 2-8 2-10-3-2-6 1.5-9 1-14z" fill="${c}"/>`,
  bunO: c => `<circle cx="32" cy="9.5" r="6" fill="${c}"/>`, veil: c => `<path d="M14 32c-1-14 7-22 18-22s19 8 18 22l1 14H13z" fill="${c}"/>`,
  curlsO: c => [[16, 33], [15, 39], [18, 44], [48, 33], [49, 39], [46, 44]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.6" fill="${c}"/>`).join(""),
};
const dot = (x, ry = 2.7) => `<ellipse cx="${x}" cy="31" rx="2.3" ry="${ry}" fill="#1d1410"/><circle cx="${x + .8}" cy="30" r=".9" fill="#fff"/>`;
const EYES = {
  dot: () => dot(26) + dot(38), wide: () => [26, 38].map(x => `<circle cx="${x}" cy="31" r="3.8" fill="#fff" stroke="#1d1410" stroke-width=".8"/><circle cx="${x + .4}" cy="31.3" r="1.7" fill="#1d1410"/>`).join(""),
  narrow: s => dot(26, 2.4) + dot(38, 2.4) + `<path d="M22 27.5h8v2.8l-8-1.8zM42 27.5h-8v2.8l8-1.8z" fill="${s}"/><path d="M22.3 28.5l7.4 2M41.7 28.5l-7.4 2" stroke="#1d1410" stroke-width="1.3" stroke-linecap="round"/>`,
  tired: s => dot(26) + dot(38) + `<path d="M22.5 27h7v3.8h-7zM34.5 27h7v3.8h-7z" fill="${s}"/><path d="M22.8 30.8h6.4M34.8 30.8h6.4" stroke="#1d1410" stroke-width="1.3"/><path d="M23.5 35q2.5 1.5 5 0M35.5 35q2.5 1.5 5 0" stroke="#000" stroke-opacity=".3" fill="none"/>`,
  lash: () => dot(26) + dot(38) + `<path d="M22.3 30.5q3-4.5 7.2-1.5M41.7 30.5q-3-4.5-7.2-1.5" stroke="#1d1410" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M22.5 30l-2-1.8M41.5 30l2-1.8" stroke="#1d1410" stroke-width="1.3" stroke-linecap="round"/>`,
  one: () => dot(26) + `<path d="M34.8 31.5q3-2.8 6.4 0" stroke="#1d1410" stroke-width="2" fill="none" stroke-linecap="round"/>`, wink: () => dot(38) + `<path d="M22.8 31.5q3-2.8 6.4 0" stroke="#1d1410" stroke-width="2" fill="none" stroke-linecap="round"/>`,
  patch: () => dot(38) + `<path d="M17 22l30 9" stroke="#14110f" stroke-width="1.6"/><path d="M21 27.5q5-2.5 10 .5 0 7-5 7.5-5-1-5-8z" fill="#14110f"/>`,
  shades: () => `<path d="M19.5 28h11.5q.5 8-5.5 8t-6-8zM33 28h11.5q0 8-6 8t-5.5-8z" fill="#14141a"/><path d="M18 28h28" stroke="#14141a" stroke-width="1.8"/><path d="M22 30l4 4M36 30l4 4" stroke="#fff" stroke-width="1.2" opacity=".35"/>`,
};
const MOUTH = {
  flat: () => `<path d="M28 39.5h8" stroke="#6b2a20" stroke-width="2" stroke-linecap="round"/>`, smirk: () => `<path d="M27.5 40q5 1.5 9-2" stroke="#6b2a20" stroke-width="2" fill="none" stroke-linecap="round"/>`,
  grin: () => `<path d="M26.5 37.5h11q-1 6.5-5.5 6.5t-5.5-6.5z" fill="#6b2a20"/><path d="M27.5 37.5h9v2h-9z" fill="#fff"/>`,
  gap: () => `<path d="M26 37h12q-1 7-6 7t-6-7z" fill="#5b1c16"/><path d="M27.5 37h2.5v2.5h-2.5zM35 37h2v2.2h-2z" fill="#f4e9c8"/>`,
  gold: () => `<path d="M26.5 37.5h11q-1 6-5.5 6t-5.5-6z" fill="#6b2a20"/><path d="M27.5 37.5h9v2.2h-9z" fill="#fff"/><path d="M33.3 37.5h2.4v2.2h-2.4z" fill="#ffc23d"/>`,
  red: () => `<path d="M27 39q2.5-2.2 5-.8 2.5-1.4 5 .8-2.5 3.6-5 3.6T27 39z" fill="#c8102e"/><path d="M27.5 39.2q4.5 1 9 0" stroke="#6b0a1c" stroke-width=".8" fill="none"/>`,
  cig: () => `<path d="M27.5 39.5h7" stroke="#6b2a20" stroke-width="2" stroke-linecap="round"/><path d="M34 39.5l10 2.8" stroke="#fff" stroke-width="2.2"/><circle cx="44.3" cy="42.4" r="1.4" fill="#ff6a1e"/><path d="M45 40q2-3 0-6t1-6" stroke="#fff" stroke-opacity=".5" stroke-width="1.3" fill="none" stroke-linecap="round"/>`,
  cigar: () => `<path d="M28 40h6" stroke="#6b2a20" stroke-width="2" stroke-linecap="round"/><path d="M33.5 40l11 2.5" stroke="#6a3b1c" stroke-width="4" stroke-linecap="round"/><path d="M37.5 41l1.2.3" stroke="#e0ac3c" stroke-width="4.2"/><circle cx="45" cy="42.6" r="1.9" fill="#ff7a2a"/><path d="M46 39q2.5-3 .5-6t1.5-6" stroke="#fff" stroke-opacity=".5" stroke-width="1.5" fill="none" stroke-linecap="round"/>`,
  beard: () => "",
};
const EXTRA = {
  stubble: () => `<path d="M19.5 36c1 7 6 10.5 12.5 10.5S43.5 43 44.5 36c-3 2-5 1-7 0q-5.5-2-11 0c-2 1-4 2-7 0z" fill="#1d130f" opacity=".2"/>`,
  longnose: s => `<path d="M31 31q5 4 3 6.5-2 1-4-.5z" fill="${s}" stroke="#000" stroke-opacity=".3"/>`, nose: () => `<circle cx="32" cy="35.5" r="2.9" fill="#e0604e" opacity=".75"/>`,
  earring: () => `<circle cx="17.5" cy="38" r="1.9" fill="none" stroke="#ffc23d" stroke-width="1.3"/><circle cx="46.5" cy="38" r="1.9" fill="none" stroke="#ffc23d" stroke-width="1.3"/>`, ringE: () => `<circle cx="46.5" cy="38" r="1.9" fill="none" stroke="#ffc23d" stroke-width="1.3"/>`,
  streak: () => `<path d="M35 10.5c5 2 7 6 7 12" stroke="#e8e8f2" stroke-width="2.6" fill="none" stroke-linecap="round"/>`,
  scar: () => `<path d="M39 22.5l4 14" stroke="#b3563f" stroke-width="1.7" stroke-linecap="round"/><path d="M38.8 27l3.2-1M40 31l3.2-1M41 34.5l3-1" stroke="#b3563f" stroke-width="1"/>`,
  chain: () => `<path d="M23 47q9 9 18 0" stroke="#ffc23d" stroke-width="2" fill="none" stroke-dasharray="2.2 1"/>`, pearls: () => [23, 26, 29, 32, 35, 38, 41].map((x, i) => `<circle cx="${x}" cy="${47 + 3.4 * (1 - ((i - 3) / 3) ** 2)}" r="1.5" fill="#fdf6ea" stroke="#b9a98c" stroke-width=".4"/>`).join(""),
  brow: c => `<path d="M22 26.5q4-3 8 0M34 26.5q4-3 8 0" stroke="#3a2416" stroke-width="2.4" fill="none" stroke-linecap="round"/>`, stick: () => `<path d="M35 40.5l8-3" stroke="#e8c98a" stroke-width="1.3" stroke-linecap="round"/>`,
  freckles: () => `<g fill="#8a3a1a" opacity=".5"><circle cx="22.5" cy="35" r=".8"/><circle cx="25" cy="36.3" r=".8"/><circle cx="41.5" cy="35" r=".8"/><circle cx="39" cy="36.3" r=".8"/></g>`, curlsO: () => "",
  specs: () => `<g fill="#cfe6ff" fill-opacity=".25" stroke="#1b1b2e" stroke-width="1.5"><circle cx="26" cy="31" r="4.6"/><circle cx="38" cy="31" r="4.6"/><path d="M30.6 31h2.8" fill="none"/></g>`,
  specsL: () => `<g fill="#fff" fill-opacity=".15" stroke="#c9973f" stroke-width="1.3"><path d="M21.5 31.5h9q-.5 4-4.5 4t-4.5-4zM33.5 31.5h9q-.5 4-4.5 4t-4.5-4z"/><path d="M30.5 31.8h3" fill="none"/></g>`,
  tie: () => `<path d="M30 47h4l1.5 13L32 64l-3.5-4z" fill="#a3262e" stroke="#1d130f" stroke-width=".7"/>`, bow: () => `<path d="M32 49l-7-3.5v7zM32 49l7-3.5v7z" fill="#14141a" stroke="#fff" stroke-opacity=".25" stroke-width=".5"/><circle cx="32" cy="49" r="1.5" fill="#c9973f"/>`,
  mustache: () => `<path d="M24.5 38q3.5-3.5 7.5-1.2 4-2.3 7.5 1.2-3 1.2-7.5.6-4.5.6-7.5-.6z" fill="#222226"/>`, mustacheB: () => `<path d="M23 39.5q2-5 9-2.7 7-2.3 9 2.7-3 .5-5-.5-4 1.2-8 0-2 1-5 .5z" fill="#7a4a22"/>`,
  mustacheC: () => `<path d="M32 37.2q-4-1.8-7 .3-2 1.3-3.5-1 .3 4 4 3.6 3.5-.3 6.5-1.6 3 1.3 6.5 1.6 3.7.4 4-3.6-1.5 2.3-3.5 1-3-2.1-7-.3z" fill="#3a302a"/>`, pencil: () => `<path d="M27 37.2q5-1.6 10 0" stroke="#3a2418" stroke-width="1.2" fill="none"/>`,
  goatee: () => `<path d="M29 43.5h6q-.5 4.5-3 4.5t-3-4.5z" fill="#8b8e98"/>`, smudge: () => `<path d="M40 34q3 1 4 4-3 .5-4.5-1zM21 27q2 1 2.5 3-2 0-3-1z" fill="#1d1a18" opacity=".45"/>`, mole: () => `<circle cx="38.5" cy="38" r=".9" fill="#3a1410"/>`,
  monocle: () => `<circle cx="38" cy="31" r="5" fill="#fff" fill-opacity=".18" stroke="#e0ac3c" stroke-width="1.5"/><path d="M42.5 33.5q3 6 0 14" stroke="#e0ac3c" stroke-width=".9" fill="none"/>`,
  diamonds: () => `<path d="M17.5 37l1.8 3-1.8 3.5-1.8-3.5zM46.5 37l1.8 3-1.8 3.5-1.8-3.5z" fill="#d6f4ff" stroke="#5aa8c8" stroke-width=".6"/>`,
  tiara: () => `<path d="M21 17l2.5-6 4 3.5L32 6.5l4.5 8 4-3.5L43 17q-11-4-22 0z" fill="#ffd65a" stroke="#9a6a14" stroke-width=".8" stroke-linejoin="round"/><circle cx="32" cy="12.5" r="1.6" fill="#e0285a"/>`,
};
const ALL = new Map(Object.values(CAST).flat().map((p, i) => [p.n, { ...p, i }]));
export function gaunerSvg(name) {
  const p = ALL.get(name); if (!p) return faceSvg(name);
  const { s, c, k, b, h: [hk, hc], e, m, x, i } = p, id = "ga" + i, hb = BEHIND[hk]?.(hc) || "", xb = x.includes("curlsO") ? BEHIND.curlsO(c) : "";
  const under = ["stubble", "nose", "longnose", "scar", "smudge", "freckles", "mole"], over = x.filter(y => !under.includes(y));
  const beard = m === "beard" ? `<path d="M18.5 32c0 12 5 17 13.5 17s13.5-5 13.5-17c-2 4-4 5-6.5 5q-3-2-7-1-4-1-7 1c-2.5 0-4.5-1-6.5-5z" fill="${c}" ${OL}/><path d="M28 40.5q4 2 8 0" stroke="#6b2a20" stroke-width="1.9" fill="none" stroke-linecap="round"/>` : "";
  return `<svg class="face" viewBox="6 5 52 52" aria-hidden="true"><defs><radialGradient id="${id}" cx="40%" cy="30%" r="85%"><stop offset="0" stop-color="${b}"/><stop offset="1" stop-color="#120d12"/></radialGradient>
<linearGradient id="${id}s" x1="0" y1="0" x2="1" y2=".4"><stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".38"/></linearGradient></defs>
<rect width="64" height="64" fill="url(#${id})"/>${hb || xb ? `<g ${OL}>${hb}${xb}</g>` : ""}
<path d="M0 64V60c3-9 12-13 22-14h20c10 1 19 5 22 14v4z" fill="${k}" ${OL}/><path d="M25 46h14l-7 9z" fill="#fff" opacity=".85"/><path d="M22 46l10 13 10-13 4 1-9 17H27l-9-17z" fill="#000" opacity=".22"/>
<rect x="27" y="38" width="10" height="9" rx="3" fill="${s}"/><path d="M27 42q5 3 10 0v-2H27z" fill="#000" opacity=".2"/>
<g ${OL}><circle cx="18" cy="32" r="3.6" fill="${s}"/><circle cx="46" cy="32" r="3.6" fill="${s}"/><ellipse cx="32" cy="30" rx="14" ry="15.5" fill="${s}"/></g>
${x.filter(y => under.includes(y)).map(y => EXTRA[y](s)).join("")}<path d="M31 33.5q1 2.2 2.4 1" fill="none" stroke="#000" stroke-opacity=".3" stroke-width="1.4" stroke-linecap="round"/>${beard}
<path d="M22.5 26.5q3.5-1.8 6.5.2M41.5 26.5q-3.5-1.8-6.5.2" fill="none" stroke="${c}" stroke-width="1.9" stroke-linecap="round"/>
<g class="eyes">${EYES[e](s)}</g><g class="mth">${MOUTH[m]()}</g>
<g class="m-ouch"><ellipse cx="32" cy="40.5" rx="3" ry="3.6" fill="#6b2a20"/></g><g class="m-joy"><path d="M26 37h12q-1 7.5-6 7.5T26 37z" fill="#6b2a20"/><path d="M27 37h10v2H27z" fill="#fff"/></g>
<ellipse cx="32" cy="30" rx="14" ry="15.5" fill="url(#${id}s)"/><g ${OL}>${HATS[hk](hc)}</g>${over.map(y => EXTRA[y](s)).join("")}</svg>`;
}
export const PLACE_KEYS = Object.keys(PLACES);
export const NAMES = [...ALL.keys()];

// Sprüche: was passiert ist → was jemand dazu sagt. Jede Figur hat eigene (engine/pokercast.js), dazu die des Ortes und allgemeine.
// Nie ein Hinweis auf die eigenen Karten.
const ANY = { allin: ["Alles rein.", "Jetzt oder nie!", "Mir egal, alles."], lose: ["Das gibt’s doch nicht.", "Pech. Nur Pech.", "Noch eine Hand!"], win: ["Danke schön.", "Her damit!", "War mir ein Vergnügen."], ace: ["Woher kommt DAS denn?!", "Ärmel hoch, Freundchen!", "Das Ass war doch eben noch …"], bluff: ["Frech.", "Geblufft?!", "Sehr witzig."], strong: ["Gut, dass ich raus bin.", "Dachte ich mir.", "Die hätte ich auch gespielt."], soso: ["Na ja. Hat gereicht.", "Das war knapp gedacht.", "Aha. So einer bist du."],
  again: ["Du schon wieder."], rob: ["Na, noch was übrig?"], rebuy: ["Noch mal von vorn.", "Ich hab noch was im Stiefel.", "So leicht werdet ihr mich nicht los."], rich: ["Ich gehe, solange ich vorn liege."], loud: ["Dir glaub ich kein Wort mehr.", "Schon wieder so viel? Na dann.", "So oft kann keiner was haben."] };
const SAY = {
  hof: { raise: ["Na, Schiss?", "Leg noch was drauf.", "Wird kalt hier."], fold: ["Ohne mich.", "Ich war nie hier."], win: ["Reicht für ’ne Wurst."] },
  keller: { raise: ["Der Keller merkt sich alles.", "Nicht so laut.", "Das kostet extra."], fold: ["Nicht mein Abend.", "Ich zähl nur das Geld."], win: ["Geht aufs Haus. Auf meins."] },
  casino: { raise: ["Erhöhen wir den Reiz.", "Für mich ist das Trinkgeld.", "Noch ein Gläschen?"], fold: ["Ich passe. Vorerst.", "Wie vulgär."], win: ["Das Haus gewinnt.", "Meine Verehrung."] },
};
// Gemischter Stapel je Figur und Anlass: Nichts wiederholt sich, bevor alles dran war – und was gerade jemand gesagt hat, kommt nicht gleich wieder
const bags = new Map(), recent = [];
export function quip(name, place, what, rnd = Math.random) {
  const own = castOf(name)?.say[what], key = name + "|" + what; let bag = bags.get(key);
  if (!bag?.length) { const rest = name === "Schweige-Gitta" && own ? [] : [...(SAY[place]?.[what] || []), ...(ANY[what] || [])]; for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; } bag = own ? [own, ...rest] : rest; bags.set(key, bag); }
  const i = Math.max(0, bag.findIndex(x => !recent.includes(x))), t = bag.splice(i, 1)[0] || ""; if (t) { recent.push(t); if (recent.length > 5) recent.shift(); } return t;
}
export const ALL_QUIPS = [...Object.values(ANY), ...Object.values(SAY).flatMap(x => Object.values(x)), ...CAST_DATA.map(c => [...Object.values(c.say), c.motto])].flat();
