// Platz am Pokertisch: Einkauf aus dem gemeinsamen Guthaben, Hände, Aufstehen. Reine Daten (liegt im Spielstand unter P.poker).
// Chips am Tisch gehören weiter dem Spieler, liegen aber nicht im Guthaben; wallet.table sagt, wie viele es sind –
// damit es Nachschub und Comeback nicht gibt, während die Chips nur auf dem Pokertisch liegen.
import { QUICK_TABLES, canEnter, repay } from "./economy.js";
import { VARIANTS, SEATS, POKER_BLINDS, PRACTICE_STACK, newHand, act, replayHand, viewOf, handCat } from "./poker.js";
import { STYLES, TABLE_STYLES, STYLE_KEYS, botMove } from "./pokerbots.js";
import { commitment, gameSeed } from "./rng.js";

export const POKER_TABLES = [{ m: 0, entry: PRACTICE_STACK, level: 1 }, ...QUICK_TABLES].map(t => ({ ...t, sb: POKER_BLINDS[t.m][0], bb: POKER_BLINDS[t.m][1] }));
export const pokerTable = m => POKER_TABLES.find(t => t.m === m) || POKER_TABLES[0];
// Schauplätze: eine Leiter. Im Hinterhof geht es um wenig, im Casino um viel; üben (ohne Einsatz) geht überall.
export const PLACES = { hof: { name: "Hinterhof", tables: [0, 1, 4] }, keller: { name: "Keller", tables: [0, 4, 20] }, casino: { name: "Casino", tables: [0, 20, 80] } };
const placeFor = (place, m) => (PLACES[place]?.tables.includes(m) ? place : Object.keys(PLACES).find(k => PLACES[k].tables.includes(m)) || "hof");
export const HISTORY = 12;                                           // so viele Hände lassen sich nachrechnen
export const newPoker = () => ({ seat: null, last: { variant: "holdem", m: 1, place: "hof" }, stats: { hands: 0, won: 0, net: 0, bigPot: 0, best: -1, sessions: 0 }, out: null });

const sync = P => { const s = P.poker.seat; P.wallet.table = s && s.m ? s.stacks[0] : 0; };
export const canSit = (P, t, level) => level >= t.level && (!t.m || canEnter(P.wallet, t));

// Hinsetzen: names = 4 Bot-Namen
export function sitDown(P, variant, m, names, rnd = Math.random, place = null) {
  const t = pokerTable(m); if (P.poker.seat || !VARIANTS[variant] || t.m && !canEnter(P.wallet, t)) return false;
  place = placeFor(place, t.m);
  if (t.m) P.wallet.chips -= t.entry;
  P.poker.seat = { variant, place, m: t.m, stacks: Array(SEATS).fill(t.entry), button: Math.floor(rnd() * SEATS), names: ["", ...names.slice(0, SEATS - 1)], styles: ["", ...TABLE_STYLES[t.m]], no: 0, bought: t.entry, hand: null, past: [] };
  P.poker.last = { variant, m: t.m, place }; P.poker.out = null; P.poker.stats.sessions++;
  sync(P); return true;
}
// Nachkaufen (nur zwischen zwei Händen und nur, wenn der Stapel leer ist)
export function rebuy(P) {
  const s = P.poker.seat, t = s && pokerTable(s.m);
  if (!s || s.hand || s.stacks[0] > 0 || t.m && !canEnter(P.wallet, t)) return false;
  if (t.m) P.wallet.chips -= t.entry;
  s.stacks[0] = t.entry; s.bought += t.entry; sync(P); return true;
}
const tableOf = (s, x = s) => { const t = pokerTable(s.m); return { variant: s.variant, sb: t.sb, bb: t.bb, stacks: x.stacks, button: x.button }; };

// Neue Hand. fair: { serverSeed, commit } wurde vorher angezeigt; playerSeed mischt mit.
export async function dealHand(P, fair, playerSeed) {
  const s = P.poker.seat; if (!s || s.hand || s.stacks[0] <= 0) return null;
  const no = s.no + 1, seed = await gameSeed(fair.serverSeed, playerSeed, no);
  if (P.poker.seat !== s || s.hand) return null;                     // inzwischen aufgestanden
  s.no = no; s.hand = { no, serverSeed: fair.serverSeed, commit: fair.commit, playerSeed, seed, stacks: [...s.stacks], button: s.button, log: [] };
  return newHand(tableOf(s), seed);
}
// Laufende Hand nach einem Neuladen wiederherstellen (null: keine Hand offen)
export function openHand(P) { const s = P.poker.seat; return s?.hand ? replayHand(tableOf(s, s.hand), s.hand.seed, s.hand.log) : null; }
// Zug ausführen und mitschreiben. Ist die Hand damit zu Ende, wird sofort abgerechnet.
export function play(P, h, a) { const s = P.poker.seat; if (!s?.hand || !act(h, a)) return false; s.hand.log = h.log; if (h.done) settleHand(P, h); return true; }

export function settleHand(P, h, names = []) {
  const s = P.poker.seat, t = pokerTable(s.m), st = P.poker.stats, d = h.result.delta[0];
  s.past.unshift({ no: s.hand.no, serverSeed: s.hand.serverSeed, commit: s.hand.commit, playerSeed: s.hand.playerSeed, stacks: s.hand.stacks, button: s.hand.button, log: h.log, after: [...h.stacks] });
  s.past.length = Math.min(s.past.length, HISTORY);
  s.stacks = [...h.stacks]; s.hand = null; s.button = (s.button + 1) % SEATS;
  st.hands++; if (h.result.win[0] > 0) { st.won++; if (s.m) st.bigPot = Math.max(st.bigPot, h.result.win[0]); }
  if (s.m) st.net += d;
  if (h.result.values[0] != null) st.best = Math.max(st.best, handCat(h.result.values[0]));
  // Bots: wer pleite ist, kauft nach; wer sehr viel hat, geht auf die Einkaufssumme zurück (sonst wird der Tisch immer teurer)
  for (let p = 1; p < SEATS; p++) if (s.stacks[p] < t.bb || s.stacks[p] > t.entry * 6) s.stacks[p] = t.entry;
  sync(P);
}
// Aufstehen: eine offene Hand wird aufgegeben (der Einsatz darin ist weg) – wer schon alles gesetzt hat, bekommt sie zu Ende gespielt.
// Liefert { net, back, hands } und schreibt den Rest ins Guthaben.
export function standUp(P, h = openHand(P), rnd = Math.random) {
  const s = P.poker.seat; if (!s) return null;
  let stack = s.stacks[0], lost = 0;
  if (s.hand && h && !h.done) {
    if (h.allin[0] && !h.folded[0]) { let k = 0; while (!h.done && k++ < 300) { const p = h.turn; if (!play(P, h, p === 0 ? { t: "draw", ids: [] } : botMove(viewOf(h, p), s.styles[p], rnd))) break; } stack = s.stacks[0]; }
    else { stack = h.stacks[0]; lost = h.start[0] - stack; P.poker.stats.hands++; if (s.m) P.poker.stats.net -= lost; }
  }
  const r = { m: s.m, back: stack, net: stack - s.bought, hands: s.no, variant: s.variant };
  if (s.m) { P.wallet.chips += stack; r.repaid = repay(P.wallet, r.net); }   // der Kredithai behält seinen Anteil vom Gewinn
  P.poker.seat = null; P.poker.out = r; sync(P); return r;
}
// Eine gespielte Hand nachrechnen: Fingerabdruck, Seed, Ablauf
export async function verifyHand(s, x) {
  const h = replayHand(tableOf(s, x), x.seed || await gameSeed(x.serverSeed, x.playerSeed, x.no), x.log);
  return { commitOk: await commitment(x.serverSeed) === x.commit, runOk: !!h?.done && h.stacks.every((v, i) => v === x.after[i]), h };
}

// Gespeicherten Stand prüfen (store.js): was nicht passt, wird verworfen – Chips am Tisch gehen dabei ins Guthaben zurück
const int = (x, d = 0, lo = 0, hi = 1e12) => (typeof x === "number" && Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.floor(x))) : d);
export function cleanPoker(x, wallet) {
  const out = newPoker(); wallet.table = 0;
  if (!x || typeof x !== "object") return out;
  const st = x.stats || {}; for (const k of Object.keys(out.stats)) out.stats[k] = int(st[k], out.stats[k], k === "net" ? -1e12 : k === "best" ? -1 : 0);
  out.stats.best = Math.min(8, out.stats.best);
  if (VARIANTS[x.last?.variant] && POKER_TABLES.some(t => t.m === x.last.m)) out.last = { variant: x.last.variant, m: x.last.m, place: placeFor(x.last.place, x.last.m) };
  if (x.out && typeof x.out === "object") out.out = { m: int(x.out.m), back: int(x.out.back), net: int(x.out.net, 0, -1e12), hands: int(x.out.hands), variant: VARIANTS[x.out.variant] ? x.out.variant : "holdem" };
  const s = x.seat; if (!s || typeof s !== "object") return out;
  const chips = a => Array.isArray(a) && a.length === SEATS && a.every(v => Number.isInteger(v) && v >= 0 && v < 1e12);
  if (!chips(s.stacks)) return out;
  const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");
  const okHand = h => h && typeof h === "object" && chips(h.stacks) && Number.isInteger(h.button) && h.button >= 0 && h.button < SEATS && Array.isArray(h.log) && typeof h.serverSeed === "string" && typeof h.commit === "string";
  if (!VARIANTS[s.variant] || !POKER_TABLES.some(t => t.m === s.m)) { wallet.chips += s.stacks[0]; return out; }
  const seat = { variant: s.variant, place: placeFor(s.place, s.m), m: s.m, stacks: [...s.stacks], button: int(s.button, 0, 0, SEATS - 1), names: ["", ...[1, 2, 3, 4].map(i => str(s.names?.[i], 16) || "Bot")], styles: ["", ...[1, 2, 3, 4].map(i => (STYLES[s.styles?.[i]] ? s.styles[i] : STYLE_KEYS[0]))],
    no: int(s.no), bought: int(s.bought), hand: null, past: (Array.isArray(s.past) ? s.past : []).filter(h => okHand(h) && chips(h.after)).slice(0, HISTORY) };
  if (okHand(s.hand) && /^[0-9a-f]{64}$/.test(s.hand.seed || "")) {
    let h = null; try { h = replayHand(tableOf(seat, s.hand), s.hand.seed, s.hand.log); } catch { h = null; }
    if (h && !h.done) seat.hand = { no: int(s.hand.no), serverSeed: s.hand.serverSeed, commit: s.hand.commit, playerSeed: str(s.hand.playerSeed, 64), seed: s.hand.seed, stacks: [...s.hand.stacks], button: s.hand.button, log: s.hand.log };
  }
  out.seat = seat; wallet.table = seat.m ? seat.stacks[0] : 0;
  return out;
}
