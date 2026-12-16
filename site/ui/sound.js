// Klänge: echte Aufnahmen (Karten, Chips) und kurze Signale aus freien CC0-Sammlungen von Kenney (assets/sfx, siehe LIZENZEN.txt),
// zugeschnitten, so dass der Anschlag am Dateianfang liegt (Ton kommt genau beim Aufsetzen). Bis die Dateien geladen sind
// (oder falls sie fehlen), springen die zur Laufzeit erzeugten Klänge von früher ein.
import { packHandlers, setPitch, PACK_KEYS } from "./soundpacks.js";
let ctx = null, on = true, master = null, pack = "stube";
export const setSound = v => { on = !!v; };
// Lautstärken in Prozent: alles zusammen und je Gruppe (SFX_GROUPS); dazu je Geräusch Lautstärke und Tonhöhe (sfx[…].vol / .rate)
const BASE = .5; let vol = 1, groupVol = {};
export function setVolume(all = 100, groups = {}) { vol = all / 100; groupVol = groups || {}; if (master) master.gain.value = BASE * vol; }
// Ausgang und Tonhöhe des Geräuschs, das gerade ausgelöst wird (builtin setzt sie nur für den Moment des Aufrufs)
let bus = null, pitch = 1;
// Soundpaket (soundpacks.js): ersetzt die Standard-Klänge; eigene Dateien je Geräusch (Klänge anpassen) gehen weiter vor
export const setPack = k => { pack = PACK_KEYS.includes(k) ? k : "stube"; };
// Ein offener Tonkanal hält am Handy den Tonausgang wach (Akku), auch wenn nichts klingt: nach einer Weile Stille schließen.
// Der nächste Klang oder Fingertipp öffnet ihn wieder. Länger als der längste eigene Klang (OWN_MAX_S).
const QUIET_MS = 12000;
let quietT = 0, halting = false;
function quiet() { clearTimeout(quietT); if (ctx?.state === "running") { halting = true; ctx.suspend().catch(() => { }); } }
document.addEventListener("visibilitychange", () => { if (document.hidden) { clearTimeout(quietT); quietT = setTimeout(quiet, 800); } });
function ac(force = false) {
  if (!on && !force) return null;
  try {
    if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; ctx = new C(); master = ctx.createGain(); master.gain.value = BASE * vol; master.connect(ctx.destination); load(); decodeOwn(); }
    if (ctx.state !== "running" || halting) { halting = false; ctx.resume(); }
    clearTimeout(quietT); quietT = setTimeout(quiet, QUIET_MS);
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
  rate *= pitch; src.buffer = b; src.playbackRate.value = rate; g.gain.value = gain;
  if (fade && dur) { const d = dur / rate; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + fade); g.gain.setValueAtTime(gain, t + d - fade); g.gain.linearRampToValueAtTime(0, t + d); }
  src.connect(g).connect(bus || master); dur ? src.start(t, off, dur) : src.start(t, off);
  return true;
}
const pick = (...n) => n[Math.floor(Math.random() * n.length)];
// Jeder Platz hat seine eigene „Stimme“: eine Grundtonhöhe und eine eigene Art, die Karte hinzuknallen (Letzte!).
// Ohne Platz (z. B. Menü) wird zufällig gewählt – so klingt nie alles gleich.
const VOICE = [1, .86, 1.13, .94, 1.06, .9];
const voice = p => VOICE[(p ?? Math.floor(Math.random() * 4)) % VOICE.length];
const seatOf = p => (p ?? Math.floor(Math.random() * 4)) % 4;
const vary = (a = .06) => 1 - a + Math.random() * 2 * a;            // jede Karte klingt ein wenig anders
let lastDeal = 0, lastTick = 0, lastDraw = 0;
const gap = (t, last, min) => t - last < min;               // Häufung (z. B. ohne Animationen) nicht übereinanderlegen

function noise(c, dur, { f = 2000, q = 1, gain = 0.4, type = "bandpass", t0 = 0, decay = dur } = {}) {
  const len = Math.max(1, Math.floor(c.sampleRate * dur)), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource(); src.buffer = buf;
  const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f * pitch; fl.Q.value = q;
  const g = c.createGain(); const t = c.currentTime + t0;
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + decay);
  src.connect(fl).connect(g).connect(bus || master); src.start(t); src.stop(t + dur + 0.05);
}
function tone(c, freq, dur, { type = "sine", gain = 0.25, t0 = 0, slide = 0, attack = 0.005 } = {}) {
  const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + t0;
  freq *= pitch; o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus || master); o.start(t); o.stop(t + dur + 0.05);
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
  skip: (c, { p } = {}) => sample(c, pick("card1", "card2"), { gain: .8, rate: .8 * voice(p) * vary() }),                            // Karte wird hart aufgeklatscht
  reverse: c => sample(c, "slide2", { gain: .5, rate: .85 }) | sample(c, "slide3", { gain: .4, rate: 1.1, t0: .12 }),
  color: c => sample(c, "chip1", { gain: .35 }) | sample(c, "chip2", { gain: .3, rate: 1.1, t0: .07 }),
  // „Letzte!“: jeder Platz knallt anders (eigene Folge und Tonhöhe), dazu jedes Mal etwas Zufall
  last: (c, { p } = {}) => { const v = voice(p) * vary(.05), j = () => Math.random() * .03;
    return [
      () => sample(c, "slide3", { gain: .45, rate: 1.25 * v }) | sample(c, "card1", { gain: 1, rate: .6 * v, t0: .08 + j() }) | sample(c, "shove", { gain: .35, rate: .7 * v, t0: .08 })
        | sample(c, pick("chip1", "chip2"), { gain: .4, rate: vary(.06), t0: .7 }),
      () => sample(c, "card2", { gain: .9, rate: .9 * v }) | sample(c, "card2", { gain: 1, rate: .72 * v, t0: .14 + j() }) | sample(c, "shove", { gain: .3, rate: .8 * v, t0: .15 }),
      () => { const b = buf.riffle; return (b ? sample(c, "riffle", { gain: .5, rate: 1.1 * v, off: .1, dur: .28, fade: .03 }) : false) | sample(c, "card3", { gain: 1, rate: .62 * v, t0: .24 + j() })
        | sample(c, pick("chip2", "chip3"), { gain: .3, rate: vary(.08), t0: .34 }); },
      () => sample(c, "shove", { gain: .5, rate: 1.05 * v }) | sample(c, "card1", { gain: 1, rate: .66 * v, t0: .12 + j() }) | sample(c, "card3", { gain: .45, rate: .8 * v, t0: .26 + j() }),
    ][seatOf(p)](); },
  // Erwischt: Stapel wird rübergeschoben, dumpfer Schlag – kein Summer
  caught: (c, { p } = {}) => sample(c, "shove", { gain: .5, rate: .8 * voice(p) * vary() }) | sample(c, pick("card1", "card2"), { gain: .8, rate: .7 * voice(p) * vary(), t0: .05 + Math.random() * .04 }),
  // Poker: Klopfen auf den Tisch, Karten wegwerfen, Karte aufdecken
  pkcheck: (c, { p } = {}) => sample(c, "card3", { gain: .45, rate: .62 * voice(p) }) | sample(c, "card3", { gain: .35, rate: .66 * voice(p), t0: .12 }),
  pkfold: (c, { p } = {}) => sample(c, pick("slide1", "slide4"), { gain: .4, rate: .85 * voice(p) * vary() }), pkflip: c => sample(c, pick("card1", "card2"), { gain: .5, rate: 1.12 * vary() }),
  pkallin: c => sample(c, "chip1", { gain: .5 }) | sample(c, "chip2", { gain: .45, rate: .95, t0: .07 }) | sample(c, "chip3", { gain: .4, t0: .16 }) | sample(c, "shove", { gain: .3, rate: 1.1 }), pkturn: () => true,
  // Ende ohne Melodie/Piepen: Sieg und Stufe = Chips, die auf den Tisch prasseln; Niederlage = still
  win: c => sample(c, "chip1", { gain: .45 }) | sample(c, "chip2", { gain: .4, rate: 1.05, t0: .11 }) | sample(c, "chip3", { gain: .35, rate: .95, t0: .24 }),
  lose: () => true,
  trick: () => true, bonus: () => true, out: () => true, say: () => true,
  level: c => sample(c, "chip3", { gain: .4 }) | sample(c, "chip1", { gain: .35, rate: 1.1, t0: .1 }),
  // Ziehkarten: geschobener Stapel; letzte Karte: tiefer, wuchtiger Klatscher – ohne künstliche Töne
  // Strafkarten: je mehr, desto tiefer und voller; Stimme des Getroffenen, Folge und Klang jedes Mal etwas anders
  hit: (c, { p, n = 2 } = {}) => { const v = voice(p) * vary(.07) * (n >= 6 ? .82 : n >= 4 ? .9 : 1), g = n >= 4 ? 1.15 : 1;
    return pick(
      () => sample(c, "shove", { gain: .45 * g, rate: .9 * v }) | sample(c, "card1", { gain: .5 * g, rate: .75 * v }),
      () => sample(c, pick("slide2", "slide3"), { gain: .5 * g, rate: .8 * v }) | sample(c, "card2", { gain: .55 * g, rate: .7 * v, t0: .06 }),
      () => sample(c, "shove", { gain: .4 * g, rate: 1.0 * v }) | sample(c, "card3", { gain: .5 * g, rate: .72 * v, t0: .03 }) | (n >= 4 ? sample(c, "card1", { gain: .35, rate: .6 * v, t0: .13 }) : 0),
    )(); },
  boom: (c, { p } = {}) => { const v = voice(p) * vary(.06);
    return pick(() => sample(c, "card1", { gain: .9, rate: .7 * v }) | sample(c, "shove", { gain: .45, rate: .75 * v }),
      () => sample(c, "card2", { gain: .95, rate: .64 * v }) | sample(c, pick("slide2", "slide3"), { gain: .4, rate: .7 * v }),
      () => sample(c, "card3", { gain: .9, rate: .66 * v }) | sample(c, "shove", { gain: .4, rate: .68 * v, t0: .02 }))(); },
};
// ---------- eigene Klänge ----------
// Für jedes Geräusch: Standard, eigene Datei (mit Lautstärke) oder aus. Liegt in IndexedDB „fk-sfx“ (Dateien wären für
// localStorage zu groß) und ist deshalb nicht Teil des Spielstand-Exports.
// Unterklänge („hit.6“, „color.2“ …) sind feiner als ihr Hauptklang: Steht ein Unterklang auf Standard („wie oben“), gilt
// der Hauptklang – eigene Datei, aus oder Standard. Ein Ereignis nennt seine Unterklänge vom genauesten zum allgemeinsten
// (play(name, { sub: [...] })). Dritter Wert je Unterklang: Optionen fürs Probehören des Standard-Klangs.
const KIND_SUBS = [["n", "Zahlenkarte"], ["d2", "+2"], ["w4", "Joker +4"], ["w6", "Joker +6"], ["wr4", "Wende +4"], ["wr6", "Wende +6"], ["w", "Joker"],
  ["skip", "Aussetzen-Karte"], ["dskip", "Doppel-Aussetzen-Karte"], ["rev", "Richtungswechsel-Karte"], ["clear", "Farbräumer"], ["dclear", "Doppelräumer"],
  ["wclear", "Joker-Räumer"], ["fuse", "Zündschnur"], ["trick", "Falle"], ["punch", "Konter"], ["press", "Farbdruck"], ["swap", "Handtausch"], ["half", "Halbteiler"], ["me", "eigene Karte (jede Art)"]];
export const SOUNDS = [
  ["card", "Karte legen", "jede Karte auf dem Ablagestapel", KIND_SUBS],
  ["deal", "Austeilen", "Karten fliegen zu den Plätzen"],
  ["draw", "Karte ziehen", "Karte vom Stapel in die Hand", [["me", "du ziehst"]]],
  ["lift", "Karte anheben", "bei voller Hand: Karte antippen hebt sie an (Standard: wie Austeilen)"],
  ["shuffle", "Mischen", "Stapel wird geteilt und geschoben"],
  ["tick", "Mischen – Rascheln", "jede einzelne Karte beim Mischen, sehr kurz und oft"], ["square", "Stapel klopfen", "nach dem Mischen"],
  ["skip", "Aussetzen", "jemand muss aussetzen", [["2", "Doppel-Aussetzen"], ["me", "du setzt aus", { p: 0 }]]],
  ["reverse", "Richtungswechsel", "die Spielrichtung dreht sich"],
  ["color", "Farbe gewählt", "nach Joker oder Farbwahl", [["0", "Rot"], ["1", "Gelb"], ["2", "Grün"], ["3", "Blau"]]],
  ["hit", "Strafkarten", "+2, +4 … muss gezogen werden; ungerade Zahlen zählen zur nächsthöheren Stufe", [["2", "+2", { n: 2 }], ["4", "+4", { n: 4 }], ["6", "+6", { n: 6 }], ["8", "+8", { n: 8 }],
    ["10", "+10", { n: 10 }], ["12", "+12 und mehr", { n: 12 }], ["stack", "gestapelt – der Stapel wächst"], ["punch", "Konter – Stapel prallt zurück"], ["me", "trifft dich", { p: 0 }]]],
  ["boom", "Wucht", "harte Treffer", [["last", "allerletzte Karte"], ["pop", "Zündschnur platzt"], ["time", "Zeit um"], ["deck", "Stapel leer"]]],
  ["last", "„Letzte!“", "ein Mitspieler ruft die letzte Karte"], ["callme", "Du rufst „Letzte!“", "dein Ruf (Standard: wie „Letzte!“)"],
  ["caught", "Erwischt", "Ruf vergessen und erwischt", [["me", "du wirst erwischt", { p: 0 }]]],
  ["challenge", "+4 geprüft", "Ergebnis der Prüfung (Standard: Erwischt-Klang, wenn es für dich gut ausgeht, sonst Strafkarten)", [["ok", "Bluff aufgeflogen", { good: true }], ["fail", "war erlaubt – Prüfer zieht", { good: false }]]],
  ["trick", "Falle schnappt zu", "Standard: still"], ["bonus", "Nochmal dran", "Farbdruck: Standard still"],
  ["swap", "Hände tauschen", "Handtausch, Halbteiler, Hände weiter (Standard: wie Mischen)", [["swap", "Handtausch"], ["give", "Halbteiler verteilt"], ["rotate", "alle Hände weiter"]]],
  ["out", "Raus!", "jemand scheidet aus – Standard: still"],
  ["say", "Spruch / Emoji", "am Tisch – Standard: still", [["me", "dein Spruch"]]],
  ["clock", "Uhr-Ticken", "letzte Sekunden", [["turn", "deine Zugzeit"], ["match", "Partie-Uhr (letzte 10 s)"]]],
  ["minute", "Letzte Minute", "Hinweis der Partie-Uhr (Standard: wie Richtungswechsel)"],
  ["chip", "Chips", "Chips fliegen und landen", [["end", "Chip-Regen am Ende"], ["gift", "Geschenk / Tagesbonus"]]],
  ["pkchip", "Einsatz", "Chips werden gesetzt oder wandern in den Topf (Standard: wie Chips)"], ["pkallin", "All-in", "jemand setzt alles (Standard: Chips, die auf den Tisch prasseln)"],
  ["pkcheck", "Schieben", "auf den Tisch klopfen"], ["pkfold", "Passen", "Karten werden weggeworfen"], ["pkdeal", "Karten geben", "Austeilen und Tauschen (Standard: wie Austeilen)"],
  ["pkflip", "Offene Karte", "Karte wird in der Mitte aufgedeckt"], ["pkturn", "Du bist dran", "Standard: still"], ["pkwin", "Topf gewonnen", "du gewinnst die Hand"],
  ["click", "Tippen im Menü", "Schalter in den Einstellungen"],
  ["win", "Sieg", "Ende: gewonnen"], ["lose", "Niederlage", "Ende: verloren (Standard: still)"], ["level", "Level-Aufstieg", "neue Stufe erreicht"],
];
// Gruppen der Klänge-Seite, jede mit eigener Lautstärke: [Kennung, Titel, Geräusche]
export const SFX_GROUPS = [["karten", "Karten legen & ziehen", ["card", "deal", "draw", "lift", "shuffle", "tick", "square"]],
  ["aktion", "Aktionskarten", ["skip", "reverse", "color", "hit", "boom", "swap", "trick", "bonus", "challenge"]],
  ["rufe", "Rufe & Mitspieler", ["last", "callme", "caught", "say", "out"]], ["ende", "Uhr, Chips & Ende", ["clock", "minute", "chip", "win", "lose", "level"]],
  ["poker", "Poker", ["pkdeal", "pkflip", "pkchip", "pkallin", "pkcheck", "pkfold", "pkturn", "pkwin"]], ["menue", "Menü", ["click"]]];
const GROUP_OF = Object.fromEntries(SFX_GROUPS.flatMap(([g, , ks]) => ks.map(k => [k, g])));
const gvol = name => (groupVol[GROUP_OF[name]] ?? 100) / 100;
// alle Schlüssel mit Hauptklang und Probehör-Optionen
export const SOUND_KEYS = SOUNDS.flatMap(([k, , , subs]) => [k, ...(subs || []).map(([s]) => k + "." + s)]);
const PREV = Object.fromEntries(SOUNDS.flatMap(([k, , , subs]) => (subs || []).map(([s, , o]) => [k + "." + s, o || {}])));
export const OWN_MAX_MB = 3, OWN_MAX_S = 10;
const sfx = {}, own = {}, playing = {}, lastOwn = {};          // sfx: gespeicherte Einstellung je Geräusch, own: dekodierte Datei
let dbP = null, decCtx = null;
function db() {
  if (!dbP) dbP = new Promise((res, rej) => { if (!window.indexedDB) return rej(new Error("kein IndexedDB"));
    const r = indexedDB.open("fk-sfx", 1); r.onupgradeneeded = () => r.result.createObjectStore("s", { keyPath: "k" });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  return dbP;
}
const tx = (mode, fn) => db().then(d => new Promise((res, rej) => { const t = d.transaction("s", mode), st = t.objectStore("s"), r = fn(st); t.oncomplete = () => res(r?.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error("Speichern abgebrochen (Speicher voll?)")); }));
const decode = (c, data) => new Promise((res, rej) => { const p = c.decodeAudioData(data.slice(0), res, rej); p?.catch?.(() => {}); });
// Ohne AudioContext (Ton aus) zum Prüfen offline dekodieren – AudioBuffer lassen sich später in jedem Kontext abspielen
const decoder = () => ctx || (decCtx ??= new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, 1, 44100));
let ready = tx("readonly", st => st.getAll()).then(list => { for (const r of list || []) sfx[r.k] = r; }, () => {});
// Dekodiert nur, was gebraucht wird (Modus „eigene Datei“), gekürzt auf OWN_MAX_S – lange Dateien belegen sonst viel Speicher.
// Das Ergebnis gilt nur, wenn inzwischen keine andere Datei gewählt wurde (gleicher Datensatz).
// Ausschnitt einer eigenen Datei: ab r.from (s) bis r.to, höchstens OWN_MAX_S
function cut(b, r = {}) {
  const at = Math.min(Math.round((r.from || 0) * b.sampleRate), Math.max(0, b.length - 1)), end = Math.min(b.length, r.to ? Math.round(r.to * b.sampleRate) : b.length);
  const len = Math.max(1, Math.min(Math.round(OWN_MAX_S * b.sampleRate), end - at)); if (!at && b.length <= len) return b;
  try { const x = new AudioBuffer({ length: len, numberOfChannels: b.numberOfChannels, sampleRate: b.sampleRate });
    for (let ch = 0; ch < b.numberOfChannels; ch++) x.copyToChannel(b.getChannelData(ch).subarray(at, at + len), ch); return x; } catch { return b; }
}
const decoding = {};
function ensureOwn(k) {
  const r = sfx[k]; if (!r?.data || r.mode !== "own" || own[k]) return Promise.resolve(own[k]);
  if (decoding[k]?.r === r) return decoding[k].p;                       // läuft schon
  let c; try { c = ctx || decoder(); } catch { return Promise.resolve(); }
  const done = () => { if (decoding[k]?.r === r) delete decoding[k]; };
  const p = decode(c, r.data).then(b => { done(); if (sfx[k] === r) own[k] = cut(b, r); return own[k]; }, () => { done(); });
  decoding[k] = { r, p }; return p;
}
function decodeOwn() { ready.then(() => { for (const k of Object.keys(sfx)) ensureOwn(k); }); }
const put = r => tx("readwrite", st => st.put(r));
// Zustand für die Einstellungsseite
export async function sfxState() { await ready; return Object.fromEntries(SOUND_KEYS.map(k => { const r = sfx[k] || {}; return [k, { mode: r.mode || "std", vol: r.vol ?? 1, rate: r.rate ?? 1, file: r.file || "", dur: r.dur || 0, from: r.from || 0, to: r.to || 0, vary: !!r.vary }]; })); }
// Datei übernehmen: prüft Größe und Lesbarkeit; wirft Error mit verständlicher Meldung
export async function setOwnFile(k, file) {
  if (file.size > OWN_MAX_MB * 1048576) throw new Error(`Datei zu groß (höchstens ${OWN_MAX_MB} MB).`);
  const data = await file.arrayBuffer();
  let b; try { b = await decode(decoder(), data); } catch { throw new Error("Datei lässt sich nicht als Ton lesen (MP3, OGG, WAV, M4A gehen meist)."); }
  await ready; const r = { ...(sfx[k] || {}), k, mode: "own", vol: sfx[k]?.vol ?? 1, file: file.name.slice(0, 60), dur: b.duration, from: 0, to: 0, data };
  try { await put(r); } catch { throw new Error("Speichern ging nicht – ist der Speicher des Geräts voll?"); }
  sfx[k] = r; own[k] = cut(b); delete decoding[k];
}
export async function setSfx(k, patch) {
  await ready; const r = { ...(sfx[k] || { k, vol: 1 }), k, ...patch };
  if (r.mode === "own" && !r.data) r.mode = "std";
  sfx[k] = r;
  if ("from" in patch || "to" in patch) { delete own[k]; delete decoding[k]; }      // anderer Ausschnitt: neu schneiden
  if (r.mode !== "own") delete own[k]; else ensureOwn(k);             // nicht benutzte Dateien nicht im Speicher halten
  await put(r).catch(() => {});
}
export function setLive(k, patch) { Object.assign(sfx[k] ||= { k, vol: 1 }, patch); }       // beim Ziehen am Regler: sofort hörbar, gespeichert erst beim Loslassen
export async function clearOwnSounds() { await ready; for (const k of Object.keys(sfx)) { delete sfx[k]; delete own[k]; } await tx("readwrite", st => st.clear()).catch(() => {}); }
// eigene Datei abspielen: höchstens OWN_MAX_S Sekunden (mit Ausblenden), höchstens 3 gleichzeitig je Geräusch.
// Variationen (Schalter je Geräusch): jedes Mal etwas andere Tonhöhe, Lautstärke und Helligkeit; mit Platz (p) dazu die
// Stimme des Platzes – wie bei den Standard-Klängen, damit eine Aufnahme nicht hundertmal gleich klingt.
function playOwn(c, k, { p } = {}, level = 1) {
  const b = own[k]; if (!b) return false;
  const now = c.currentTime; if (now - (lastOwn[k] ?? -1) < .035) return true; lastOwn[k] = now;
  const src = c.createBufferSource(), g = c.createGain(), r = sfx[k] || {};
  let vol = (r.vol ?? 1) * level, out = g;
  src.buffer = b; src.playbackRate.value = r.rate ?? 1;
  if (r.vary) {
    src.playbackRate.value *= (p == null ? 1 : 1 + (voice(p) - 1) * .6) * vary(.07); vol *= .8 + Math.random() * .2;
    const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 3500 + Math.random() * 14000; f.Q.value = .5; g.connect(f); out = f;
  }
  g.gain.value = vol;
  const maxT = b.duration / src.playbackRate.value;
  const long = b.duration >= OWN_MAX_S - .01 || r.from || r.to, soft = Math.min(.4, maxT * .2);                       // (auf OWN_MAX_S gekürzt) – am Ende ausblenden statt abreißen
  if (long) { g.gain.setValueAtTime(vol, now + maxT - soft); g.gain.linearRampToValueAtTime(0, now + maxT); }
  src.connect(g); out.connect(master); src.start(now); if (long) src.stop(now + maxT);
  const list = playing[k] ||= []; list.push(src); src.onended = () => { const i = list.indexOf(src); if (i >= 0) list.splice(i, 1); };
  while (list.length > 3) { try { list.shift().stop(); } catch { /* schon zu Ende */ } }
  return true;
}
// Probehören in den Einstellungen – auch wenn der Ton gerade ausgeschaltet ist; mode erzwingt die Variante
export function preview(k, mode, o = {}) {
  const c = ac(true); if (!c) return;
  const dot = k.indexOf(".");
  if (dot > 0) { o = { ...PREV[k], ...o }; if ((mode ?? sfx[k]?.mode ?? "std") === "std") { const pk = k.slice(0, dot); if (sfx[pk]?.mode === "off") return; return resolve(c, pk, { ...o, sub: k.slice(dot + 1) }); } }
  for (const s of playing[k] || []) { try { s.stop(); } catch { /* egal */ } }
  if ((mode ?? sfx[k]?.mode) === "own") { const g = gvol(k.split(".")[0]); ensureOwn(k).then(b => b && playOwn(c, k, o, g)); return; }
  const r = sfx[k] || {}; builtin(c, k, { ...o, _g: gvol(k) * (r.vol ?? 1), _r: r.rate ?? 1 });
}

// Ereignisse, deren Standard „wie ein anderes Geräusch“ ist: laufen durch dessen Einstellungen (aus / eigene Datei / Standard)
const bare = o => ({ ...o, sub: undefined });
const ALIAS = {
  lift: (c, o) => resolve(c, "deal", bare(o)), minute: (c, o) => resolve(c, "reverse", bare(o)), swap: (c, o) => resolve(c, "shuffle", bare(o)),
  callme: (c, o) => resolve(c, "last", bare(o)), pkchip: (c, o) => resolve(c, "chip", bare(o)), pkdeal: (c, o) => resolve(c, "deal", bare(o)), pkwin: (c, o) => resolve(c, "win", bare(o)),
  challenge: (c, o) => resolve(c, o.good ? "caught" : "hit", bare(o)),
};
// eingebauter Klang (bzw. der des Bezugs-Geräuschs)
function builtin(c, name, o) {
  // künstliche Ersatztöne nur, wenn es für das Ereignis gar keine Aufnahme gibt – nie als Piepen, solange eine Aufnahme noch lädt
  try {
    if (ALIAS[name]) return ALIAS[name](c, o);
    const g = o._g ?? 1; pitch = o._r ?? 1;
    const ph = pack !== "stube" && packHandlers(pack, c, master, g);
    if (ph && ph[name]) { setPitch(pitch); return ph[name](o); }
    if (g !== 1) { bus = c.createGain(); bus.gain.value = g; bus.connect(master); }
    if (REC[name]) REC[name](c, o); else SYN[name]?.(c);
  } catch { /* Ton ist Zierde */ } finally { bus = null; pitch = 1; setPitch(1); }
}
function resolve(c, name, o) {
  // genauester Unterklang zuerst; „Standard“ reicht an den nächst-allgemeineren weiter
  // Lautstärke und Tonhöhe wirken zusammen: Gruppe × Hauptklang × Unterklang (o._g/_r: was ein Bezugs-Geräusch schon mitbringt)
  let g = (o._g ?? 1) * (o._g == null ? gvol(name) : 1), r = o._r ?? 1;
  for (const s of [...[].concat(o.sub ?? []).filter(x => x != null && x !== "").map(x => name + "." + x), name]) {
    const m = sfx[s]?.mode;
    if (m === "off") return;
    if (m === "own" && playOwn(c, s, o, g)) return;
    g *= sfx[s]?.vol ?? 1; r *= sfx[s]?.rate ?? 1;
  }
  if (o.quiet) return;                                                // quiet: nur eigene Klänge, kein eingebauter (Ereignis war früher still)
  builtin(c, name, { ...o, _g: g, _r: r });
}
// o: { p: Platz (eigene Stimme), n: Anzahl (z. B. Strafkarten), sub: Unterklänge, quiet }
export function play(name, o = {}) { if (document.hidden) return; const c = ac(); if (c) resolve(c, name, o); }
