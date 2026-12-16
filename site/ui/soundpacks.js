// Soundpakete: ganze Klangwelten für alle Spielgeräusche, komplett im Browser erzeugt (Web Audio) – keine Dateien,
// keine Lizenzfragen, nichts zu laden. „Wohnzimmer“ (stube) sind die echten Aufnahmen aus sound.js (kein Eintrag hier).
// Jedes Paket liefert Handler je Geräusch-Name (wie in sound.js); fehlt einer, gilt der Wohnzimmer-Klang.
// Handler bekommen o = { p: Platz (eigene Stimmlage), n: Anzahl Strafkarten, good, … } und geben true zurück.
export const PACKS = [
  ["stube", "Wohnzimmer", "echte Karten und Chips"],
  ["taverne", "Taverne", "Laute, Holz und Münzen"],
  ["lofi", "Lofi", "weiches E-Piano, gedämpft"],
  ["spielhalle", "Spielhalle", "8-Bit wie am Automaten"],
  ["weltall", "Weltall", "Synthesizer mit Echo"],
];
export const PACK_KEYS = PACKS.map(p => p[0]);

const VOICE = [1, .94, 1.07, .9];
const voiceOf = p => VOICE[(p ?? 0) % 4];
const rnd = (a = .04) => 1 - a + Math.random() * 2 * a;
let PITCH = 1;                                                  // Tonhöhe des gerade gespielten Geräuschs (Klänge anpassen)
export const setPitch = x => { PITCH = x; };
const hz = m => 440 * 2 ** ((m - 69) / 12);                     // MIDI-Note → Frequenz
const N = { C3: 48, D3: 50, E3: 52, F3: 53, G3: 55, A3: 57, B3: 59, C4: 60, D4: 62, E4: 64, F4: 65, Fs4: 66, G4: 67, A4: 69, B4: 71,
  C5: 72, D5: 74, E5: 76, F5: 77, Fs5: 78, G5: 79, A5: 81, B5: 83, C6: 84, D6: 86, E6: 88, G6: 91, C7: 96, E7: 100, D2: 38, A2: 45, F2: 41, Eb4: 63 };

// Baukasten je Audio-Kontext und Ausgang (einmal gebaut, danach wiederverwendet)
function kit(c, out) {
  const plucks = new Map(), last = {};
  // Häufungen (z. B. Mischen ohne Animation) nicht übereinanderlegen
  const gap = (k, min) => { const t = c.currentTime; if (t - (last[k] ?? -1) < min) return true; last[k] = t; return false; };
  function osc(f, dur, { type = "sine", gain = .2, t0 = 0, slide = 0, attack = .005, to = out, detune = 0 } = {}) {
    const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + t0; f *= PITCH;
    o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune; if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f * slide), t + dur);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g).connect(to); o.start(t); o.stop(t + dur + .05); return true;
  }
  function nz(dur, { f = 2000, q = 1, gain = .3, type = "bandpass", t0 = 0, sweep = 0, to = out } = {}) {
    const len = Math.max(1, Math.floor(c.sampleRate * dur)), b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + t0; f *= PITCH;
    s.buffer = b; fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q; if (sweep) fl.frequency.exponentialRampToValueAtTime(f * sweep, t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    s.connect(fl).connect(g).connect(to); s.start(t); s.stop(t + dur + .05); return true;
  }
  // gezupfte Saite (Karplus-Strong): Rauschstoß, der in einer Verzögerungsschleife zur Saite „einschwingt“
  function pluck(f, { gain = .5, t0 = 0, dur = 1.4, bright = .5, to = out } = {}) {
    f *= PITCH; const key = Math.round(f) + "|" + bright;
    let b = plucks.get(key);
    if (!b) {
      const sr = c.sampleRate, len = Math.floor(sr * dur), n = Math.max(2, Math.round(sr / f)); b = c.createBuffer(1, len, sr); const d = b.getChannelData(0);
      let prev = 0; for (let i = 0; i < n; i++) { const x = Math.random() * 2 - 1; prev = prev + bright * (x - prev); d[i] = prev; }
      for (let i = n; i < len; i++) d[i] = .996 * .5 * (d[i - n] + d[i - n + 1 < i ? i - n + 1 : i - n]);
      plucks.set(key, b);
    }
    const s = c.createBufferSource(), g = c.createGain(), t = c.currentTime + t0; s.buffer = b; g.gain.value = gain;
    s.connect(g).connect(to); s.start(t); return true;
  }
  // E-Piano (FM): Träger + Modulator mit abklingendem Index – weich, glockig
  function ep(f, { gain = .14, t0 = 0, dur = 1.6, to = out } = {}) {
    f *= PITCH; const t = c.currentTime + t0, car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(), g = c.createGain();
    car.frequency.value = f; mod.frequency.value = f; mg.gain.setValueAtTime(f * 1.8, t); mg.gain.exponentialRampToValueAtTime(f * .05, t + .6);
    mod.connect(mg).connect(car.frequency);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    car.connect(g).connect(to); car.start(t); mod.start(t); car.stop(t + dur + .05); mod.stop(t + dur + .05); return true;
  }
  const seq = (fn, notes, step, o = {}) => { notes.forEach((m, i) => m != null && fn(hz(m), { ...o, t0: (o.t0 || 0) + i * step })); return true; };
  // Nachhall (kurzer Raum) als Zusatz-Ausgang
  function verb(sec = 1.6, wet = .3) {
    const conv = c.createConvolver(), len = Math.floor(c.sampleRate * sec), ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2.5; }
    conv.buffer = ir; const g = c.createGain(); g.gain.value = wet; conv.connect(g).connect(out); return conv;
  }
  function echo(time = .22, fb = .35, wet = .35) {
    const d = c.createDelay(1), f = c.createGain(), w = c.createGain(), lp = c.createBiquadFilter();
    d.delayTime.value = time; f.gain.value = fb; w.gain.value = wet; lp.type = "lowpass"; lp.frequency.value = 2600;
    d.connect(lp).connect(f).connect(d); lp.connect(w).connect(out); return d;
  }
  // Knistern wie von einer Schallplatte (einzelne Knackser)
  function crackle(dur = 1.2, gain = .12, t0 = 0) {
    const len = Math.floor(c.sampleRate * dur), b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() < .0009 ? (Math.random() * 2 - 1) : (Math.random() * 2 - 1) * .012;
    const s = c.createBufferSource(), g = c.createGain(), fl = c.createBiquadFilter(); s.buffer = b; fl.type = "highpass"; fl.frequency.value = 1200; g.gain.value = gain;
    s.connect(fl).connect(g).connect(out); s.start(c.currentTime + t0); return true;
  }
  return { c, out, gap, osc, nz, pluck, ep, seq, verb, echo, crackle };
}

// ---------- die Pakete ----------
const BUILD = {
  // Taverne: Holz (Tisch, Karten), gezupfte Laute (Signale), Münzen statt Chips, Trommel für Strafen
  taverne(k) {
    const { osc, nz, pluck, seq, gap } = k, room = k.verb(1.1, .22);
    const lute = (f, o = {}) => { pluck(f, { bright: .45, ...o }); return pluck(f, { bright: .45, gain: (o.gain ?? .5) * .5, to: room, t0: o.t0 }); };
    const knock = (f = 900, g = .4, t0 = 0) => { nz(.06, { f, q: 3, gain: g, t0 }); return osc(f / 5, .07, { gain: g * .5, t0 }); };
    const coin = (t0 = 0, g = .1) => { const f = 2400 * rnd(.06); osc(f, .25, { gain: g, t0 }); return osc(f * 1.47, .18, { gain: g * .6, t0: t0 + .004 }); };
    const drum = (t0 = 0, g = .5) => { osc(95, .28, { gain: g, slide: .5, t0 }); return nz(.15, { f: 300, type: "lowpass", gain: g * .6, t0 }); };
    return {
      card: o => knock(800 * voiceOf(o.p) * rnd(), .45), deal: () => gap("deal", .07) || nz(.05, { f: 2600, q: .7, gain: .12 }),
      draw: () => gap("draw", .04) || nz(.09, { f: 1700, q: .7, gain: .2 }), lift: () => nz(.05, { f: 2600, q: .7, gain: .1 }),
      shuffle: () => { for (let i = 0; i < 6; i++) nz(.07, { f: 2000 + Math.random() * 1200, q: .8, gain: .14, t0: i * .06 }); return true; },
      tick: () => gap("tick", .025) || nz(.02, { f: 3000, q: 1, gain: .06 }), square: () => knock(500, .5),
      skip: o => lute(hz(N.D3) * voiceOf(o.p), { gain: .55 }), reverse: () => lute(hz(N.A3)) && lute(hz(N.D4), { t0: .12 }),
      color: () => seq(lute, [N.D4, N.Fs4, N.A4], .035, { gain: .4 }),
      last: o => { const v = voiceOf(o.p); seq((f, x) => lute(f * v, x), [N.D4, N.A4, N.D5], .09, { gain: .5 }); return nz(.25, { f: 7000, q: .6, gain: .06, t0: .2 }); },
      caught: o => lute(hz(N.D3) * voiceOf(o.p), { gain: .6 }) && lute(hz(N.Eb4) * voiceOf(o.p), { gain: .4, t0: .02 }) && drum(.05, .4),
      hit: o => { const n = Math.min(5, Math.ceil((o.n || 2) / 2)); for (let i = 0; i < n; i++) drum(i * .11, .35 + .05 * Math.min(n, 4)); return true; },
      boom: () => drum(0, .8) && drum(.12, .5) && knock(300, .6),
      chip: () => gap("chip", .03) || coin(0, .09), click: () => knock(1400, .2), clock: () => knock(1300, .25),
      win: () => { seq(lute, [N.D4, N.F4, N.G4, N.A4, N.C5, N.A4, N.D5], .13, { gain: .45 }); coin(.95); coin(1.05); return coin(1.15); },
      lose: () => seq(lute, [N.A3, N.G3, N.F3, N.D3], .22, { gain: .45 }),
      level: () => seq(lute, [N.D4, N.A4, N.D5, N.Fs5], .07, { gain: .45 }),
      trick: () => knock(400, .5) && knock(600, .4, .07), say: () => true, out: () => drum(0, .5), bonus: () => lute(hz(N.A4), { gain: .35 }),
    };
  },
  // Lofi: gedämpft (Tiefpass), E-Piano-Akkorde, weiche Bass-Trommel, Plattenknistern
  lofi(k) {
    const { osc, nz, ep, gap, crackle } = k;
    const chord = (ms, t0 = 0, step = .04, g = .1) => { ms.forEach((m, i) => ep(hz(m), { gain: g, t0: t0 + i * step })); return true; };
    const kick = (t0 = 0, g = .55) => osc(70, .3, { gain: g, slide: .55, t0 });
    return {
      card: o => { nz(.08, { f: 700 * voiceOf(o.p) * rnd(), type: "lowpass", gain: .45 }); return osc(150 * voiceOf(o.p), .06, { gain: .18 }); },
      deal: () => gap("deal", .07) || nz(.05, { f: 1500, type: "lowpass", gain: .14 }), draw: () => gap("draw", .04) || nz(.09, { f: 1100, type: "lowpass", gain: .22 }),
      lift: () => nz(.05, { f: 1500, type: "lowpass", gain: .1 }),
      shuffle: () => nz(.35, { f: 2200, q: .6, gain: .16, sweep: .5 }) && crackle(.6, .1), tick: () => gap("tick", .03) || nz(.02, { f: 1800, q: .8, gain: .05 }),
      square: () => kick(0, .35), skip: o => ep(hz(N.A3) * voiceOf(o.p), { gain: .16 }), reverse: () => ep(hz(N.E4), { gain: .13 }) && ep(hz(N.A3), { gain: .13, t0: .14 }),
      color: () => chord([N.C4, N.E4, N.G4, N.B4], 0, .05), last: o => chord([N.F3 + 12, N.A4, N.C5, N.E5, N.G5].map(m => m), 0, .06, .1) && kick(0, .3 * voiceOf(o.p)),
      caught: () => chord([N.D4, N.Eb4], 0, .02, .13) && kick(.02, .45),
      hit: o => { const n = Math.min(5, Math.ceil((o.n || 2) / 2)); for (let i = 0; i < n; i++) kick(i * .16, .45); return true; },
      boom: () => kick(0, .8) && crackle(.8, .14) && nz(.4, { f: 200, type: "lowpass", gain: .4 }),
      chip: () => gap("chip", .04) || ep(hz(N.G5) * rnd(.02), { gain: .07, dur: .6 }), click: () => nz(.02, { f: 1600, gain: .3 }), clock: () => nz(.03, { f: 2200, q: 4, gain: .45 }),
      win: () => { crackle(2.4, .1); chord([N.F3 + 12, N.A4, N.C5, N.E5]); chord([N.E4, N.G4, N.B4, N.D5], .7); return chord([N.A3, N.C5, N.E5, N.G5, N.B5], 1.4, .05); },
      lose: () => chord([N.D4, N.F4, N.A4, N.C5], 0, .12, .1) && crackle(1.2, .08),
      level: () => chord([N.C4, N.E4, N.G4, N.B4, N.D5], 0, .08), trick: () => kick(0, .4), say: () => true, out: () => kick(0, .5), bonus: () => ep(hz(N.C5), { gain: .1 }),
    };
  },
  // Spielhalle: Rechteck- und Dreieckstöne, schnelle Arpeggios – wie ein alter Automat
  spielhalle(k) {
    const { osc, nz, seq, gap } = k;
    const sq = (f, o = {}) => osc(f, o.dur ?? .09, { type: "square", gain: o.gain ?? .07, t0: o.t0, slide: o.slide });
    return {
      card: o => sq(880 * voiceOf(o.p) * rnd(.03), { slide: .6, dur: .06 }), deal: () => gap("deal", .06) || sq(1320, { dur: .03, gain: .04 }),
      draw: () => gap("draw", .04) || osc(440, .08, { type: "triangle", gain: .12, slide: 2 }), lift: () => sq(1320, { dur: .03, gain: .04 }),
      shuffle: () => { for (let i = 0; i < 6; i++) nz(.03, { f: 4000, q: 1, gain: .1, t0: i * .05 }); return seq(sq, [N.C5, N.E5, N.G5], .05, { gain: .05, dur: .05 }); },
      tick: () => gap("tick", .03) || nz(.015, { f: 6000, gain: .05 }), square: () => sq(220, { dur: .05 }),
      skip: o => sq(600 * voiceOf(o.p), { slide: .5, dur: .18 }), reverse: () => osc(300, .2, { type: "triangle", gain: .12, slide: 2 }) && osc(600, .2, { type: "triangle", gain: .1, slide: .5, t0: .2 }),
      color: () => seq(sq, [N.C6, N.E6, N.G6], .06, { gain: .06, dur: .07 }),
      last: o => seq((f, x) => sq(f * voiceOf(o.p), x), [N.E6, N.G6, N.C7, N.E7], .055, { gain: .06, dur: .08 }),
      caught: () => osc(300, .35, { type: "sawtooth", gain: .08, slide: .5 }),
      hit: o => { const n = o.n || 2; sq(330, { slide: .4, dur: .15 + Math.min(n, 12) * .02, gain: .08 }); return n >= 6 ? nz(.25, { f: 500, type: "lowpass", gain: .3 }) : true; },
      boom: () => nz(.5, { f: 300, type: "lowpass", gain: .6 }) && sq(110, { slide: .3, dur: .4, gain: .1 }),
      chip: () => gap("chip", .03) || sq(1760, { dur: .05, gain: .05 }) && sq(2350, { dur: .06, gain: .04, t0: .04 }),
      click: () => sq(1200, { dur: .03, gain: .05 }), clock: () => sq(1000, { dur: .03, gain: .05 }),
      win: () => seq(sq, [N.C5, N.E5, N.G5, N.C6, null, N.G5, N.C6], .1, { gain: .07, dur: .12 }),
      lose: () => seq((f, x) => sq(f, { ...x, slide: .97 }), [N.G4, N.Fs4, N.F4, N.E4], .2, { gain: .07, dur: .2 }),
      level: () => seq(sq, [N.C5, N.G5, N.C6, N.E6, N.G6], .06, { gain: .06, dur: .08 }),
      trick: () => sq(200, { dur: .15, slide: 2 }), say: () => true, out: () => sq(150, { dur: .3, slide: .5 }), bonus: () => sq(1500, { dur: .08 }),
    };
  },
  // Weltall: Sinus-Pings mit Echo, Laser, Flächen mit langsamem Einschwingen
  weltall(k) {
    const { osc, nz, seq, gap } = k, dly = k.echo(.24, .38, .3), space = k.verb(2.6, .35);
    const ping = (f, o = {}) => { osc(f, o.dur ?? .25, { gain: o.gain ?? .12, t0: o.t0, slide: o.slide }); return osc(f, o.dur ?? .25, { gain: (o.gain ?? .12) * .7, t0: o.t0, slide: o.slide, to: dly }); };
    const pad = (ms, t0 = 0, dur = 1.6, g = .05) => { ms.forEach(m => { osc(hz(m), dur, { gain: g, t0, attack: .35, detune: -6, to: space }); osc(hz(m), dur, { gain: g, t0, attack: .35, detune: 6 }); }); return true; };
    const laser = (t0 = 0, g = .07) => osc(1500, .16, { type: "sawtooth", gain: g, slide: .14, t0 });
    return {
      card: o => ping(1200 * voiceOf(o.p) * rnd(.03), { slide: .7, dur: .12 }), deal: () => gap("deal", .06) || osc(2000, .03, { gain: .05 }),
      draw: () => gap("draw", .04) || osc(300, .12, { gain: .12, slide: 3 }), lift: () => osc(2000, .03, { gain: .05 }),
      shuffle: () => nz(.45, { f: 400, q: 3, gain: .7, sweep: 8 }), tick: () => gap("tick", .03) || osc(3000, .015, { gain: .04 }),
      square: () => ping(500, { dur: .1 }), skip: o => laser(0, .07 * voiceOf(o.p)), reverse: () => osc(400, .2, { gain: .12, slide: 2.5 }) && osc(1000, .25, { gain: .1, slide: .4, t0: .2 }),
      color: () => pad([N.C5, N.E5, N.G5], 0, .9, .05), last: o => osc(300 * voiceOf(o.p), .35, { gain: .1, slide: 4 }) && pad([N.C5, N.G5, N.D6], .3, 1, .05),
      caught: () => { for (let i = 0; i < 3; i++) { osc(880, .1, { type: "square", gain: .07, t0: i * .2 }); osc(660, .1, { type: "square", gain: .07, t0: i * .2 + .1 }); } return true; },
      hit: o => { const n = Math.min(5, Math.ceil((o.n || 2) / 2)); for (let i = 0; i < n; i++) laser(i * .09); return true; },
      boom: () => nz(.7, { f: 2000, type: "lowpass", gain: .3, sweep: .08 }) && osc(55, .7, { gain: .22, slide: .5 }),
      chip: () => gap("chip", .04) || ping(2600 * rnd(.05), { dur: .1, gain: .06 }), click: () => osc(1800, .03, { gain: .06 }), clock: () => ping(1500, { dur: .05, gain: .08 }),
      win: () => { pad([N.C4, N.G4, N.E5], 0, 1.2); pad([N.A3, N.E4, N.C5], .8, 1.2); return pad([N.F3 + 12, N.C5, N.A5], 1.6, 2); },
      lose: () => osc(600, 1.2, { gain: .1, slide: .25 }) && pad([N.D4, N.F4, N.A4], .2, 1.4, .04),
      level: () => seq((f, x) => ping(f, x), [N.C5, N.G5, N.C6, N.E6], .09, { gain: .08, dur: .3 }),
      trick: () => osc(200, .3, { gain: .1, slide: 3 }), say: () => true, out: () => osc(800, .5, { gain: .1, slide: .2 }), bonus: () => ping(1800, { dur: .15 }),
    };
  },
};

// Handler eines Pakets für diesen Kontext (gebaut beim ersten Gebrauch, danach gemerkt)
// Pegel je Paket (gemessen): alle etwa so laut wie die Wohnzimmer-Aufnahmen
const LEVEL = { taverne: 1, lofi: 1.5, spielhalle: 3.2, weltall: 2.6 };
const built = new Map();
// vol: Lautstärke dieses Geräuschs (in 5-%-Schritten gemerkt, damit sich gleichzeitige Klänge nicht gegenseitig verstellen)
export function packHandlers(key, c, out, vol = 1) {
  if (!BUILD[key]) return null;
  vol = Math.round(vol * 20) / 20; const id = key + "|" + vol;
  let h = built.get(id);
  if (!h || h.c !== c) { const g = c.createGain(); g.gain.value = (LEVEL[key] ?? 1) * vol; g.connect(out); h = { c, fns: BUILD[key](kit(c, g)) }; built.set(id, h); }
  return h.fns;
}
