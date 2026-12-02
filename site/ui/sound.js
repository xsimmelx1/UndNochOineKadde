// Eigene Klänge, live per WebAudio erzeugt – keine Tondateien, keine Lizenzfragen.
let ctx = null, on = true, master = null;
export const setSound = v => { on = !!v; };
function ac() {
  if (!on) return null;
  try {
    if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; ctx = new C(); master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination); }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  } catch { return null; }
}
// beim ersten Antippen freischalten (Browser-Regel)
export function unlock() { ac(); }

function noise(c, dur, { f = 2000, q = 1, gain = 0.4, type = "bandpass", t0 = 0, decay = dur } = {}) {
  const len = Math.max(1, Math.floor(c.sampleRate * dur)), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource(); src.buffer = buf;
  const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  const g = c.createGain(); const t = c.currentTime + t0;
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + decay);
  src.connect(fl).connect(g).connect(master); src.start(t); src.stop(t + dur + 0.05);
}
function tone(c, freq, dur, { type = "sine", gain = 0.25, t0 = 0, slide = 0, attack = 0.005 } = {}) {
  const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + t0;
  o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
}
const S = {
  card: c => noise(c, 0.09, { f: 3200, q: 0.8, gain: 0.5 }),
  draw: c => noise(c, 0.12, { f: 1500, q: 0.7, gain: 0.35 }),
  deal: c => noise(c, 0.05, { f: 4200, q: 1.2, gain: 0.25 }),
  shuffle: c => { for (let i = 0; i < 9; i++) noise(c, 0.05, { f: 2500 + Math.random() * 1500, gain: 0.22, t0: i * 0.045 }); },
  click: c => tone(c, 660, 0.06, { type: "triangle", gain: 0.15 }),
  turn: c => { tone(c, 880, 0.12, { gain: 0.12 }); tone(c, 1320, 0.16, { gain: 0.1, t0: 0.08 }); },
  color: c => { [523, 659, 784].forEach((f, i) => tone(c, f, 0.18, { type: "triangle", gain: 0.12, t0: i * 0.05 })); },
  hit: c => { tone(c, 220, 0.25, { type: "square", gain: 0.08, slide: 0.5 }); noise(c, 0.2, { f: 400, gain: 0.3, type: "lowpass" }); },
  skip: c => tone(c, 440, 0.2, { type: "sawtooth", gain: 0.07, slide: 0.6 }),
  reverse: c => { tone(c, 300, 0.25, { type: "triangle", gain: 0.12, slide: 2 }); },
  last: c => { [784, 988, 1175, 1568].forEach((f, i) => tone(c, f, 0.2, { type: "square", gain: 0.06, t0: i * 0.06 })); },
  caught: c => { tone(c, 520, 0.12, { type: "square", gain: 0.1 }); tone(c, 390, 0.3, { type: "square", gain: 0.1, t0: 0.12 }); },
  chip: c => { tone(c, 1900, 0.08, { gain: 0.12 }); tone(c, 2500, 0.1, { gain: 0.08, t0: 0.03 }); },
  win: c => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(c, f, 0.35, { type: "triangle", gain: 0.14, t0: i * 0.09 })); },
  lose: c => { [392, 330, 262].forEach((f, i) => tone(c, f, 0.35, { type: "triangle", gain: 0.12, t0: i * 0.14 })); },
  boom: c => { noise(c, 0.5, { f: 180, q: 0.5, gain: 0.7, type: "lowpass" }); tone(c, 90, 0.4, { gain: 0.3, slide: 0.4 }); },
  level: c => { [659, 784, 988, 1319].forEach((f, i) => tone(c, f, 0.3, { type: "triangle", gain: 0.13, t0: i * 0.08 })); },
};
export function play(name) {
  const c = ac(); if (!c || !S[name]) return;
  try { S[name](c); } catch { /* Ton ist Zierde */ }
}
