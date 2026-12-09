// Comic-Avatare: aus einem Namen gezeichnet (eigene Grafik, keine Fotos). Gleicher Name → gleiches Gesicht.
const SKIN = ["#ffdbc2", "#f6c39f", "#e5a982", "#c98a5f", "#9c6440", "#6e452b"];
const HAIR = ["#2b1b12", "#5a3519", "#a5642c", "#e8b85a", "#d0482e", "#3b3f52", "#f2f0ea", "#7a4bd1"];
const SHIRT = ["#ff5d6c", "#2a8fd6", "#17a868", "#f2a900", "#8a5cf6", "#ff8a3d", "#14b8c4", "#e0468f"];
const BG = [["#ffe08a", "#ffb547"], ["#a8e8ff", "#4fb3f2"], ["#c8f59a", "#6fcf4a"], ["#ffc4dd", "#f2799f"], ["#d9c8ff", "#9d7af0"], ["#ffd0a8", "#ff9a5a"]];

function rngOf(str) {
  let h = 2166136261;
  for (const ch of String(str)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return () => { h += 0x6d2b79f5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pick = (r, a) => a[Math.floor(r() * a.length)];

// Haare: hinten (lange Frisuren) und vorn
const HAIR_BACK = {
  long: c => `<path d="M15 30c-1-13 7-21 17-21s18 8 17 21l1 18c-4 3-9 4-12 3V36H26v15c-3 1-8 0-12-3z" fill="${c}"/>`,
  bob: c => `<path d="M14 32c-1-14 7-22 18-22s19 8 18 22c0 6-1 10-3 12H17c-2-2-3-6-3-12z" fill="${c}"/>`,
};
const HAIR_FRONT = {
  short: c => `<path d="M17.5 29c-1.5-12 6-18.5 14.5-18.5S48 17 46.5 29c-2-5-6-8.5-11-9.5-3 2.5-9 4-13 3.5-2.5 1.5-4 3.5-5 6z" fill="${c}"/>`,
  spiky: c => `<path d="M17 29l-1-9 5 2-1-8 6 4 2-7 4 6 4-6 2 7 6-4-1 8 5-2-1 9c-3-5-8-8-15-8s-12 3-15 8z" fill="${c}"/>`,
  part: c => `<path d="M17 30c-2-13 6-20 15-20 10 0 17 7 15 20-1-4-3-7-6-9-6 1-14 0-19-3-2 3-4 7-5 12z" fill="${c}"/>`,
  fringe: c => `<path d="M17 31c-2-14 6-21 15-21s17 7 15 21c-3-3-5-6-6-9-2 3-5 4-9 4s-8-1-10-4c-1 3-3 6-5 9z" fill="${c}"/>`,
  curly: c => [[19, 24, 5.5], [24, 17, 6], [32, 14, 6.5], [40, 17, 6], [45, 24, 5.5], [28, 15, 5], [36, 15, 5]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`).join(""),
  bun: c => `<circle cx="32" cy="9" r="6" fill="${c}"/><path d="M17.5 29c-1.5-12 6-18.5 14.5-18.5S48 17 46.5 29c-3-6-8-9-14.5-9s-11.5 3-14.5 9z" fill="${c}"/>`,
  cap: (c, sh) => `<path d="M16 26c0-10 7-16 16-16s16 6 16 16z" fill="${sh}"/><path d="M14 26h26c6 0 10 1 11 3H14z" fill="${sh}" opacity=".85"/><circle cx="32" cy="10.5" r="2" fill="#fff" opacity=".8"/>`,
};
const STYLES = [["short"], ["spiky"], ["part"], ["fringe", "long"], ["curly"], ["bun"], ["cap"], ["fringe", "bob"], ["part", "long"]];

export function faceSvg(name) {
  const r = rngOf(name || "?");
  const skin = pick(r, SKIN), hair = pick(r, HAIR), shirt = pick(r, SHIRT), [b1, b2] = pick(r, BG);
  const [front, back] = pick(r, STYLES), eyes = Math.floor(r() * 3), mouth = Math.floor(r() * 3), glasses = r() < 0.22, freckles = r() < 0.2;
  const id = "av" + Math.floor(r() * 1e9).toString(36);
  const eye = eyes === 1
    ? `<path d="M23.5 31.5q2.5-3 5 0M35.5 31.5q2.5-3 5 0" fill="none" stroke="#2a1a14" stroke-width="2" stroke-linecap="round"/>`
    : `<ellipse cx="26" cy="31" rx="2.3" ry="${eyes === 2 ? 3.2 : 2.7}" fill="#2a1a14"/><ellipse cx="38" cy="31" rx="2.3" ry="${eyes === 2 ? 3.2 : 2.7}" fill="#2a1a14"/><circle cx="26.8" cy="30" r=".9" fill="#fff"/><circle cx="38.8" cy="30" r=".9" fill="#fff"/>`;
  const mth = mouth === 0 ? `<path d="M27.5 38.5q4.5 4 9 0" fill="none" stroke="#7a2e22" stroke-width="2" stroke-linecap="round"/>`
    : mouth === 1 ? `<path d="M27 37.5h10q-1 6-5 6t-5-6z" fill="#7a2e22"/><path d="M28 37.5h8v1.6h-8z" fill="#fff"/>`
    : `<path d="M28.5 38.5q3.5 2.5 7 0" fill="none" stroke="#7a2e22" stroke-width="2" stroke-linecap="round"/><path d="M31 39.5q1 1.6 2 0" fill="#e86a7a"/>`;
  const OL = `stroke="#2e1d16" stroke-width="1.1" stroke-linejoin="round"`;
  const rays = Array.from({ length: 12 }, (_, i) => { const a = i * Math.PI / 6, b = a + Math.PI / 12, R = 60; return `M32 30L${(32 + R * Math.cos(a)).toFixed(1)} ${(30 + R * Math.sin(a)).toFixed(1)}L${(32 + R * Math.cos(b)).toFixed(1)} ${(30 + R * Math.sin(b)).toFixed(1)}Z`; }).join("");
  return `<svg class="face" viewBox="6 5 52 52" aria-hidden="true"><defs><radialGradient id="${id}" cx="35%" cy="25%" r="85%"><stop offset="0" stop-color="${b1}"/><stop offset="1" stop-color="${b2}"/></radialGradient>
<radialGradient id="${id}s" cx="38%" cy="30%" r="70%"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".2"/></radialGradient>
<linearGradient id="${id}t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".18"/><stop offset="1" stop-color="#000" stop-opacity=".18"/></linearGradient></defs>
<rect width="64" height="64" fill="url(#${id})"/><path d="${rays}" fill="#fff" opacity=".13"/>
<path d="M0 64V60c3-9 12-13 22-14h20c10 1 19 5 22 14v4z" fill="${shirt}" ${OL}/><path d="M0 64V60c3-9 12-13 22-14h20c10 1 19 5 22 14v4z" fill="url(#${id}t)"/><path d="M26 46h12l-6 6z" fill="#fff" opacity=".85"/>
${back ? `<g ${OL}>${HAIR_BACK[back](hair)}</g>` : ""}
<rect x="27" y="38" width="10" height="9" rx="3" fill="${skin}"/><path d="M27 42q5 3 10 0v-2H27z" fill="#000" opacity=".12"/>
<g ${OL}><circle cx="18" cy="32" r="3.6" fill="${skin}"/><circle cx="46" cy="32" r="3.6" fill="${skin}"/>
<ellipse cx="32" cy="30" rx="14" ry="15.5" fill="${skin}"/></g><ellipse cx="32" cy="30" rx="14" ry="15.5" fill="url(#${id}s)"/>
<g ${OL}>${HAIR_FRONT[front](hair, shirt)}</g><path d="M22 20q6-6 14-5" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity="${front === "cap" ? 0 : 0.35}"/>
<path d="M23 26.5q3-1.6 6 0M35 26.5q3-1.6 6 0" fill="none" stroke="${front === "cap" ? "#3a2a20" : hair}" stroke-width="1.8" stroke-linecap="round" opacity=".9"/>
<g class="eyes">${eye}</g>
<path d="M31 33.5q1 2.2 2.4 1" fill="none" stroke="#000" stroke-opacity=".25" stroke-width="1.4" stroke-linecap="round"/>
<circle cx="22.5" cy="36.5" r="2.6" fill="#ff7a8a" opacity=".35"/><circle cx="41.5" cy="36.5" r="2.6" fill="#ff7a8a" opacity=".35"/>
${freckles ? `<g fill="#8a4a2a" opacity=".45"><circle cx="23" cy="34.5" r=".7"/><circle cx="25" cy="35.8" r=".7"/><circle cx="41" cy="34.5" r=".7"/><circle cx="39" cy="35.8" r=".7"/></g>` : ""}
<g class="mth">${mth}</g>
<g class="m-ouch"><ellipse cx="32" cy="40.5" rx="3" ry="3.6" fill="#7a2e22"/><ellipse cx="32" cy="42" rx="1.8" ry="1.4" fill="#e86a7a"/></g>
<g class="m-joy"><path d="M26 37h12q-1 7.5-6 7.5T26 37z" fill="#7a2e22"/><path d="M27 37h10v2H27z" fill="#fff"/><path d="M29.5 43q2.5-2 5 0" fill="#e86a7a"/></g>
${glasses ? `<g fill="none" stroke="#1b1b2e" stroke-width="1.6"><circle cx="26" cy="31" r="4.6"/><circle cx="38" cy="31" r="4.6"/><path d="M30.6 31h2.8M21.4 30l-3-1M42.6 30l3-1"/></g>` : ""}
</svg>`;
}
