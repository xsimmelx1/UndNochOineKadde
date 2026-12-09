// Bots – sichtbar markiert, drei Stufen. Sie bekommen nur view(): eigene Hand, offene Karten, Kartenzahlen.
// Kein Blick in fremde Hände oder den Nachziehstapel, keine Steuerung über Kontostand oder Kaufverhalten.
import { cardPoints, drawValue, isWild } from "./cards.js";

export const LEVELS = { leicht: { call: 0.6, catch: 0.3, jump: 0.2, challenge: 0.08 }, mittel: { call: 0.85, catch: 0.6, jump: 0.5, challenge: 0.2 }, stark: { call: 0.98, catch: 0.9, jump: 0.85, challenge: 0.3 } };

const colorCounts = hand => { const n = [0, 0, 0, 0]; for (const c of hand) if (!isWild(c)) n[c.c]++; return n; };
function bestColor(v, rng, level) {
  if (level === "leicht") return rng.int(4);
  const n = colorCounts(v.hand); const max = Math.max(...n);
  const opts = [0, 1, 2, 3].filter(c => n[c] === max); return opts[rng.int(opts.length)];
}
const isOpp = (v, q) => q !== v.me && (!v.teams || v.team(q) !== v.team(v.me));
function threat(v) { const nx = v.next(); return isOpp(v, nx) && v.counts[nx] <= 2; }

function scoreCard(v, c, level) {
  const n = colorCounts(v.hand), nx = v.next(), nxOpp = isOpp(v, nx), danger = threat(v);
  let s = 0;
  if (c.k === "n") s += 2 + c.v * 0.4;
  else if (!isWild(c)) s += 4;
  if (!isWild(c)) s += n[c.c] * 0.8;
  if (isWild(c)) s -= v.hand.length > 2 ? 6 : -2;                // Joker aufheben, außer am Ende
  const hits = drawValue(c) > 0 || ["skip", "dskip"].includes(c.k);
  if (hits && !nxOpp) s -= 14;                                   // Partner nicht treffen
  if (hits && danger) s += level === "stark" ? 14 : 7;
  if (c.k === "clear" || c.k === "wclear") s += 3 * n[c.c >= 0 ? c.c : 0];
  if (c.k === "dclear") s += 2 * (n[c.c] + n[c.c2]);
  if (c.k === "swap") { const mine = v.hand.length; const min = Math.min(...v.counts.map((k, q) => isOpp(v, q) && !v.out[q] ? k : 99)); s += mine - 1 > min ? 10 : -20; }
  if (c.k === "half") s += v.hand.length >= 6 ? 8 : 0;
  if (level === "stark" && c.k === "w4" && !danger) s -= 4;     // +4 als Verteidigung aufheben
  return s;
}
function pickTarget(v) {
  const opp = v.counts.map((k, q) => ({ k, q })).filter(x => isOpp(v, x.q) && !v.out[x.q]);
  opp.sort((a, b) => a.k - b.k);
  return (opp[0] || v.counts.map((k, q) => ({ k, q })).find(x => x.q !== v.me && !v.out[x.q])).q;
}

// Hauptentscheidung für den aktuellen Zug bzw. eine offene Abfrage
export function decide(v, rng, level = "mittel") {
  const L = LEVELS[level] || LEVELS.mittel;
  const pd = v.pend;
  const plays = v.legal.filter(a => a.t === "play").map(a => v.hand.find(c => c.id === a.id)).filter(Boolean);
  if (pd?.type === "pick") {
    if (level === "leicht") return { t: "pick", id: rng.pick(v.offer).id };
    const rank = c => (isWild(c) ? 30 : 0) + drawValue(c) * 3 + (c.k === "n" ? 10 - c.v * 0.5 : 12);
    return { t: "pick", id: [...v.offer].sort((a, b) => rank(b) - rank(a))[0].id };
  }
  if (pd?.type === "color") return { t: "color", color: bestColor(v, rng, level) };
  if (pd?.type === "target") return { t: "target", q: pickTarget(v) };
  if (pd?.type === "give") return { t: "give", ids: null };
  if (pd?.type === "drawn") {
    const c = v.hand.find(x => x.id === pd.id);
    if (level === "leicht" && rng.float() < 0.3) return { t: "keep" };
    return withExtras(v, rng, level, { t: "play", id: pd.id }, c);
  }
  if (pd?.type === "stack") {
    if (plays.length) {
      // gleiche Höhe zuerst (spart große Karten), Konter wenn möglich
      const punch = plays.find(c => c.k === "punch");
      const c = punch || [...plays].sort((a, b) => drawValue(a) - drawValue(b))[0];
      return withExtras(v, rng, level, { t: "play", id: c.id }, c);
    }
    if (pd.canChallenge) {
      const off = v.counts[v.stack ? v.stack.from : (v.me - v.dir + v.counts.length) % v.counts.length];
      const p = L.challenge + (off >= 5 ? 0.15 : 0);
      if (rng.float() < p) return { t: "challenge" };
    }
    return { t: "draw" };
  }
  if (!plays.length) return { t: "draw" };
  let choice;
  if (level === "leicht") choice = rng.pick(plays);
  else {
    const scored = plays.map(c => ({ c, s: scoreCard(v, c, level) + rng.float() * (level === "stark" ? 0.5 : 2) }));
    scored.sort((a, b) => b.s - a.s); choice = scored[0].c;
  }
  return withExtras(v, rng, level, { t: "play", id: choice.id }, choice);
}
function withExtras(v, rng, level, a, c) {
  if (c && isWild(c)) {
    // Farbe nach dem Ablegen wählen – die gespielte Karte zählt nicht mit
    const rest = { ...v, hand: v.hand.filter(x => x.id !== c.id) };
    a.color = bestColor(rest, rng, level);
    if (c.k === "swap") a.q = pickTarget(v);
  }
  return a;
}

export const wantsCall = (v, rng, level) => rng.float() < (LEVELS[level] || LEVELS.mittel).call;
export const wantsCatch = (v, rng, level) => rng.float() < (LEVELS[level] || LEVELS.mittel).catch;
export function wantsJump(v, rng, level) {
  const j = v.legal.find(a => a.t === "jump");
  return j && rng.float() < (LEVELS[level] || LEVELS.mittel).jump ? { t: "jump", id: j.id } : null;
}
// Wutmodus: wer gerade 4+ Strafkarten kassiert hat, wirft an seinem nächsten Zug manchmal eine Karte nach dem Verursacher
// (kostet ihn selbst 2 Karten – aus Wut, nicht aus Taktik; schwächere Bots sind hitzköpfiger)
export function wantsRage(v, rng, level) {
  if (!v.rules?.rage || !v.anger || v.pend || v.cur !== v.me || !v.hand.length) return null;
  const p = ({ leicht: .25, mittel: .18, stark: .1 }[level] ?? .18) + (v.anger.n >= 8 ? .1 : 0);
  if (rng.float() >= p) return null;
  const others = v.counts.map((_, q) => q).filter(q => q !== v.me && !v.out[q]);
  if (!others.length) return null;
  const q = others.includes(v.anger.from) ? v.anger.from : others[Math.floor(rng.float() * others.length)];
  return { t: "rage", q, id: v.hand[Math.floor(rng.float() * v.hand.length)].id };
}
export { cardPoints };
