// Klänge: echte Aufnahmen (Karten, Chips) und kurze Signale aus freien CC0-Sammlungen von Kenney (assets/sfx, siehe LIZENZEN.txt),
// zugeschnitten, so dass der Anschlag am Dateianfang liegt (Ton kommt genau beim Aufsetzen). Bis die Dateien geladen sind
// (oder falls sie fehlen), springen die zur Laufzeit erzeugten Klänge von früher ein.
let ctx = null, on = true, master = null;
export const setSound = v => { on = !!v; };
function ac() {
  if (!on) return null;
  try {
    if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; ctx = new C(); master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination); load(); }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  } catch { return null; }
}
// beim ersten Antippen freischalten (Browser-Regel)
export function unlock() { ac(); }

const FILES = ["card1", "card2", "card3", "slide1", "slide2", "slide3", "slide4", "shove", "riffle", "chip1", "chip2", "chip3",
  "clock"];
const buf = {};
function load() {
  for (const f of FILES) fetch(`assets/sfx/${f}.mp3`).then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(a => new Promise((res, rej) => ctx.decodeAudioData(a, res, rej)))
    .then(b => { buf[f] = b; }, () => { });
}
// Aufnahme abspielen: gain, rate (Tonhöhe/Tempo), t0 (Verzögerung s), off/dur (Ausschnitt)
function sample(c, name, { gain = 1, rate = 1, t0 = 0, off = 0, dur, fade = 0 } = {}) {
  const b = buf[name]; if (!b) return false;
  const src = c.createBufferSource(), g = c.createGain(), t = c.currentTime + t0;
  src.buffer = b; src.playbackRate.value = rate; g.gain.value = gain;
  if (fade && dur) { const d = dur / rate; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + fade); g.gain.setValueAtTime(gain, t + d - fade); g.gain.linearRampToValueAtTime(0, t + d); }
  src.connect(g).connect(master); dur ? src.start(t, off, dur) : src.start(t, off);
  return true;
}
const pick = (...n) => n[Math.floor(Math.random() * n.length)];
const vary = (a = .06) => 1 - a + Math.random() * 2 * a;            // jede Karte klingt ein wenig anders
let lastDeal = 0, lastTick = 0, lastDraw = 0;
const gap = (t, last, min) => t - last < min;               // Häufung (z. B. ohne Animationen) nicht übereinanderlegen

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
const SYN = {                                                        // Ersatz, solange (oder falls) die Aufnahmen fehlen
  card: c => noise(c, 0.09, { f: 3200, q: 0.8, gain: 0.5 }),
  tick: c => noise(c, 0.03, { f: 3600, q: 1, gain: 0.18 }),
  clock: c => tone(c, 1500, 0.05, { type: "square", gain: 0.06 }),
  square: c => noise(c, 0.06, { f: 2600, q: 0.8, gain: 0.3 }),
  draw: c => noise(c, 0.12, { f: 1500, q: 0.7, gain: 0.35 }),
  deal: c => noise(c, 0.05, { f: 4200, q: 1.2, gain: 0.25 }),
  shuffle: c => { for (let i = 0; i < 9; i++) noise(c, 0.05, { f: 2500 + Math.random() * 1500, gain: 0.22, t0: i * 0.045 }); },
  click: c => tone(c, 660, 0.06, { type: "triangle", gain: 0.15 }),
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
// Zuordnung nach Bedeutung: Karte auf den Stapel = Auflegen, Austeilen/Ziehen = Gleiten, Mischen = Schieben + Rascheln
// (Rascheln Karte für Karte im Takt der Animation, siehe tick), Chips = Chips; Signale: Aussetzen = Absage, Richtung =
// Schwung, Farbe = Bestätigung, Letzte Karte = Frage-Ton, Erwischt = Summer, Sieg/Niederlage/Stufe = kurze Melodien
const REC = {
  // Nur echte Tisch-Geräusche (Karten, Chips) – leise und nicht bei jeder Kleinigkeit; Melodien nur für Sieg/Niederlage/Stufe
  card: c => sample(c, pick("card1", "card2", "card3"), { gain: .7, rate: vary() }),
  deal: c => { const t = c.currentTime; if (t - lastDeal < .09) return true; lastDeal = t; return sample(c, pick("slide1", "slide4"), { gain: .28, rate: vary(.08) }); },
  draw: c => { const t = c.currentTime; if (gap(t, lastDraw, .04)) return true; lastDraw = t; return sample(c, pick("slide2", "slide3"), { gain: .45, rate: vary() }); },
  shuffle: c => sample(c, "shove", { gain: .5, rate: vary(.04) }),
  tick: c => { const b = buf.riffle; if (!b) return false; const t = c.currentTime; if (gap(t, lastTick, .02)) return true; lastTick = t; return sample(c, "riffle", { gain: .5, rate: vary(.05), off: .15 + Math.random() * Math.max(0, b.duration - .4), dur: .07, fade: .012 }); },
  square: c => sample(c, "card3", { gain: .4, rate: 1.15 }),
  chip: c => sample(c, pick("chip1", "chip2", "chip3"), { gain: .4, rate: vary(.08) }),
  click: c => sample(c, "chip3", { gain: .2, rate: 1.25 }),
  clock: c => sample(c, "clock", { gain: .4 }),                                     // Uhr-Tick in den letzten Sekunden
  skip: c => sample(c, "card1", { gain: .8, rate: .8 }),                            // Karte wird hart aufgeklatscht
  reverse: c => sample(c, "slide2", { gain: .5, rate: .85 }) | sample(c, "slide3", { gain: .4, rate: 1.1, t0: .12 }),
  color: c => sample(c, "chip1", { gain: .35 }) | sample(c, "chip2", { gain: .3, rate: 1.1, t0: .07 }),
  // „Letzte!“: Luftzug, dann wuchtiger Klatscher einer Karte auf den Tisch, beim Einschlag am Platz klirren Chips
  last: c => sample(c, "slide3", { gain: .45, rate: 1.25 }) | sample(c, "card1", { gain: 1, rate: .6, t0: .08 }) | sample(c, "shove", { gain: .35, rate: .7, t0: .08 })
    | sample(c, "chip1", { gain: .4, t0: .7 }) | sample(c, "chip3", { gain: .3, rate: 1.15, t0: .78 }),
  // Erwischt: Stapel wird rübergeschoben, dumpfer Schlag – kein Summer
  caught: c => sample(c, "shove", { gain: .5, rate: .8 }) | sample(c, "card2", { gain: .8, rate: .7, t0: .05 }),
  // Ende ohne Melodie/Piepen: Sieg und Stufe = Chips, die auf den Tisch prasseln; Niederlage = still
  win: c => sample(c, "chip1", { gain: .45 }) | sample(c, "chip2", { gain: .4, rate: 1.05, t0: .11 }) | sample(c, "chip3", { gain: .35, rate: .95, t0: .24 }),
  lose: () => true,
  level: c => sample(c, "chip3", { gain: .4 }) | sample(c, "chip1", { gain: .35, rate: 1.1, t0: .1 }),
  // Ziehkarten: geschobener Stapel; letzte Karte: tiefer, wuchtiger Klatscher – ohne künstliche Töne
  hit: c => sample(c, "shove", { gain: .45, rate: .9 }) | sample(c, "card1", { gain: .5, rate: .75 }),
  boom: c => sample(c, "card1", { gain: .9, rate: .7 }) | sample(c, "shove", { gain: .45, rate: .75 }),
};
export function play(name) {
  const c = ac(); if (!c) return;
  // künstliche Ersatztöne nur, wenn es für das Ereignis gar keine Aufnahme gibt – nie als Piepen, solange eine Aufnahme noch lädt
  try { if (REC[name]) REC[name](c); else SYN[name]?.(c); } catch { /* Ton ist Zierde */ }
}
