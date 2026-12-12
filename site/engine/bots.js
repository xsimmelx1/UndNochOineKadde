// Bots – sichtbar markiert, sieben Stufen. Sie bekommen nur view(): eigene Hand, offene Karten, Kartenzahlen und das öffentlich Gesehene.
// Kein Blick in fremde Hände oder den Nachziehstapel, keine Steuerung über Kontostand oder Kaufverhalten.
import { cardPoints, drawValue, isWild } from "./cards.js";

// Sieben Stufen. Jede Stufe ist ein offenes Profil – keine versteckten Regeln, kein Blick in fremde Karten:
//  rand  Anteil zufälliger Züge · noise  Unschärfe beim Abwägen · danger  wie stark ein fast fertiger Gegner gestoppt wird
//  mem   wie gut sich der Bot merkt, wer bei welcher Farbe ziehen musste (öffentlich, das sieht jeder Mensch auch)
//  dump  wirft teure Karten ab, wenn jemand fast fertig ist · hold4  hebt +4 zur Abwehr auf · smart  wählt Farbe/Startkarten überlegt
//  act   Gewicht farbiger Aktionskarten
//  call/catch/jump/challenge  Wahrscheinlichkeit für „Letzte!“-Ruf, Erwischen, Reinwerfen, +4-Prüfung · rage  Wutwurf · keep  behält gezogene Karte
export const STAGES = {
  1: { act: 4, name: "Anfänger", rand: 1, noise: 2, danger: 7, mem: 0, dump: 0, hold4: 0, smart: 0, keep: .3, call: .6, catch: .3, jump: .2, challenge: .08, rage: .25 },
  2: { act: 4, name: "Locker", rand: .6, noise: 3, danger: 7, mem: 0, dump: 0, hold4: 0, smart: 0, keep: .2, call: .68, catch: .4, jump: .3, challenge: .12, rage: .23 },
  3: { act: 4, name: "Solide", rand: .3, noise: 2.5, danger: 7, mem: 0, dump: 0, hold4: 0, smart: 1, keep: .1, call: .77, catch: .5, jump: .4, challenge: .16, rage: .2 },
  4: { act: 4, name: "Mittel", rand: 0, noise: 2, danger: 7, mem: 0, dump: 0, hold4: 0, smart: 1, keep: 0, call: .85, catch: .6, jump: .5, challenge: .2, rage: .18 },
  5: { act: 6, name: "Geübt", rand: 0, noise: 1.2, danger: 10, mem: .5, dump: .5, hold4: 0, smart: 1, keep: 0, call: .9, catch: .7, jump: .62, challenge: .23, rage: .15 },
  6: { act: 7, name: "Stark", rand: 0, noise: .8, danger: 12, mem: .8, dump: .8, hold4: 1, smart: 1, keep: 0, call: .95, catch: .8, jump: .75, challenge: .27, rage: .12 },
  7: { act: 8, name: "Profi", rand: 0, noise: .5, danger: 14, mem: 1, dump: 1, hold4: 1, smart: 1, keep: 0, call: .98, catch: .9, jump: .85, challenge: .3, rage: .1 },
};
// alte Namen (gespeicherte Partien, Turnier, Tests): leicht = 1, mittel = 4, stark = 7
const ALIAS = { leicht: 1, mittel: 4, stark: 7 };
export const stageOf = level => { const k = Math.round(typeof level === "number" ? level : ALIAS[level] ?? +level); return k >= 1 && k <= 7 ? k : 4; };
const prof = level => level && typeof level === "object" ? level : STAGES[stageOf(level)] || STAGES[4];
export const stageName = level => STAGES[stageOf(level)]?.name ?? String(level);
export const levelName = level => { const k = stageOf(level); return STAGES[k] ? `${STAGES[k].name} (${k})` : String(level); };
export const LEVELS = { leicht: STAGES[1], mittel: STAGES[4], stark: STAGES[7] };

const colorCounts = hand => { const n = [0, 0, 0, 0]; for (const c of hand) if (!isWild(c)) n[c.c]++; return n; };
const isOpp = (v, q) => q !== v.me && (!v.teams || v.team(q) !== v.team(v.me));
const missed = (v, q, col) => !!((v.miss?.[q] || 0) & (1 << col));
function threat(v) { const nx = v.next(); return isOpp(v, nx) && v.counts[nx] <= 2; }
const nearEnd = v => v.counts.some((k, q) => isOpp(v, q) && !v.out[q] && k <= 2);
function bestColor(v, rng, P) {
  if (!P.smart) return rng.int(4);
  const n = colorCounts(v.hand), nx = v.next(), nxOpp = isOpp(v, nx), danger = threat(v);
  const sc = [0, 1, 2, 3].map(c => n[c] + (P.mem && nxOpp && missed(v, nx, c) ? (danger ? 3 : 1.5) * P.mem : 0) - (P.mem && !nxOpp && missed(v, nx, c) ? P.mem : 0));
  const max = Math.max(...sc);
  const opts = [0, 1, 2, 3].filter(c => sc[c] === max); return opts[rng.int(opts.length)];
}

function scoreCard(v, c, P) {
  const n = colorCounts(v.hand), nx = v.next(), nxOpp = isOpp(v, nx), danger = threat(v), late = P.dump && nearEnd(v);
  let s = 0;
  if (c.k === "n") s += 2 + c.v * 0.4;
  else if (!isWild(c)) s += P.act;                               // farbige Aktionskarten: höhere Stufen spielen sie konsequenter (gemessen: hilft)
  if (!isWild(c)) s += n[c.c] * 0.8;
  if (isWild(c)) s -= v.hand.length > 2 && !late ? 6 : -2;      // Joker aufheben, außer am Ende
  const hits = drawValue(c) > 0 || ["skip", "dskip"].includes(c.k);
  if (hits && !nxOpp) s -= 14;                                   // Partner nicht treffen
  if (hits && danger) s += P.danger;
  if (c.k === "clear" || c.k === "wclear") s += 3 * n[c.c >= 0 ? c.c : 0];
  if (c.k === "dclear") s += 2 * (n[c.c] + n[c.c2]);
  if (c.k === "swap") { const mine = v.hand.length; const min = Math.min(...v.counts.map((k, q) => isOpp(v, q) && !v.out[q] ? k : 99)); s += mine - 1 > min ? 10 : -20; }
  if (c.k === "half") s += v.hand.length >= 6 ? 8 : 0;
  if (P.hold4 && c.k === "w4" && !danger) s -= 4;                // +4 als Verteidigung aufheben
  // Gedächtnis: Farbe legen, die der nächste Gegner nicht hat (beim Partner umgekehrt)
  if (P.mem && !isWild(c)) { if (missed(v, nx, c.c)) s += (nxOpp ? (danger ? 6 : 3) : -3) * P.mem; }
  // Jemand ist fast fertig: teure Karten loswerden (zählen am Ende als Minuspunkte)
  if (late) s += P.dump * cardPoints(c) / 10;
  return s;
}
function pickTarget(v) {
  const opp = v.counts.map((k, q) => ({ k, q })).filter(x => isOpp(v, x.q) && !v.out[x.q]);
  opp.sort((a, b) => a.k - b.k);
  return (opp[0] || v.counts.map((k, q) => ({ k, q })).find(x => x.q !== v.me && !v.out[x.q])).q;
}

// Hauptentscheidung für den aktuellen Zug bzw. eine offene Abfrage
export function decide(v, rng, level = "mittel") {
  const P = prof(level);
  const pd = v.pend;
  const plays = v.legal.filter(a => a.t === "play").map(a => v.hand.find(c => c.id === a.id)).filter(Boolean);
  if (pd?.type === "pick") {
    if (!P.smart) return { t: "pick", id: rng.pick(v.offer).id };
    const rank = c => (isWild(c) ? 30 : 0) + drawValue(c) * 3 + (c.k === "n" ? 10 - c.v * 0.5 : 12);
    return { t: "pick", id: [...v.offer].sort((a, b) => rank(b) - rank(a))[0].id };
  }
  if (pd?.type === "color") return { t: "color", color: bestColor(v, rng, P) };
  if (pd?.type === "target") return { t: "target", q: pickTarget(v) };
  if (pd?.type === "give") return { t: "give", ids: null };
  if (pd?.type === "drawn") {
    const c = v.hand.find(x => x.id === pd.id);
    if (P.keep && rng.float() < P.keep) return { t: "keep" };
    return withExtras(v, rng, P, { t: "play", id: pd.id }, c);
  }
  if (pd?.type === "stack") {
    if (plays.length) {
      // gleiche Höhe zuerst (spart große Karten), Konter wenn möglich
      const punch = plays.find(c => c.k === "punch");
      const c = punch || [...plays].sort((a, b) => drawValue(a) - drawValue(b))[0];
      return withExtras(v, rng, P, { t: "play", id: c.id }, c);
    }
    if (pd.canChallenge) {
      const off = v.counts[v.stack ? v.stack.from : (v.me - v.dir + v.counts.length) % v.counts.length];
      let p = P.challenge + (off >= 5 ? 0.15 : 0);
      // Gedächtnis: musste der Leger bei der vorigen Farbe schon ziehen, hat er sie wohl nicht – Prüfen lohnt kaum
      if (P.mem && v.stack?.prev != null && missed(v, v.stack.from, v.stack.prev)) p *= 1 - 0.7 * P.mem;
      if (rng.float() < p) return { t: "challenge" };
    }
    return { t: "draw" };
  }
  if (!plays.length) return { t: "draw" };
  let choice;
  if (P.rand >= 1 || (P.rand > 0 && rng.float() < P.rand)) choice = rng.pick(plays);
  else {
    const scored = plays.map(c => ({ c, s: scoreCard(v, c, P) + rng.float() * P.noise }));
    scored.sort((a, b) => b.s - a.s); choice = scored[0].c;
  }
  return withExtras(v, rng, P, { t: "play", id: choice.id }, choice);
}
function withExtras(v, rng, P, a, c) {
  if (c && isWild(c)) {
    // Farbe nach dem Ablegen wählen – die gespielte Karte zählt nicht mit
    const rest = { ...v, hand: v.hand.filter(x => x.id !== c.id) };
    a.color = bestColor(rest, rng, P);
    if (c.k === "swap") a.q = pickTarget(v);
  }
  return a;
}

export const wantsCall = (v, rng, level) => rng.float() < prof(level).call;
export const wantsCatch = (v, rng, level) => rng.float() < prof(level).catch;
export function wantsJump(v, rng, level) {
  const j = v.legal.find(a => a.t === "jump");
  return j && rng.float() < prof(level).jump ? { t: "jump", id: j.id } : null;
}
// Wutmodus: wer gerade RICHTIG viele Strafkarten auf einmal kassiert hat (ab 8), wirft an seinem nächsten Zug manchmal
// eine Karte nach dem Verursacher (kostet ihn selbst 2 Karten – aus Wut, nicht aus Taktik; schwächere Bots sind hitzköpfiger).
// Selten: 8–11 Karten halbe Neigung, ab 12 volle (+10 %). Kleinere Strafen (die Engine merkt sich ab 4) lassen Bots kalt.
export const RAGE_MIN = 8;
export function wantsRage(v, rng, level) {
  if (!v.anger || v.anger.n < RAGE_MIN || v.pend || v.cur !== v.me || !v.hand.length) return null;
  const p = v.anger.n >= 12 ? prof(level).rage + .1 : prof(level).rage * .5;
  if (rng.float() >= p) return null;
  const others = v.counts.map((_, q) => q).filter(q => q !== v.me && !v.out[q]);
  if (!others.length) return null;
  const q = others.includes(v.anger.from) ? v.anger.from : others[Math.floor(rng.float() * others.length)];
  return { t: "rage", q, id: v.hand[Math.floor(rng.float() * v.hand.length)].id };
}
export { cardPoints };
