// Platz am Pokertisch: Einkauf aus dem gemeinsamen Guthaben, Hände, Aufstehen. Reine Daten (liegt im Spielstand unter P.poker).
// Chips am Tisch gehören weiter dem Spieler, liegen aber nicht im Guthaben; wallet.table sagt, wie viele es sind –
// damit es Nachschub und Comeback nicht gibt, während die Chips nur auf dem Pokertisch liegen.
import { QUICK_TABLES, canEnter, repay, rankOf } from "./economy.js";
import { VARIANTS, SEATS, POKER_BLINDS, PRACTICE_STACK, newHand, act, replayHand, viewOf, handCat, potsOf } from "./poker.js";
import { STYLES, SKILL, botMove } from "./pokerbots.js";
import { CAST, castOf, typeOf, crew } from "./pokercast.js";
import { STACK, STAGES, WORLDS, cleanStoryState, openTo, rewardOf, starsOf, stepOf } from "./story.js";
import { commitment, gameSeed } from "./rng.js";

// Kein Mindest-Level wie bei UNOK: Poker gibt keine Erfahrung, der Einkauf ist die ehrliche Grenze
export const POKER_TABLES = [{ m: 0, entry: PRACTICE_STACK }, ...QUICK_TABLES].map(({ m, entry }) => ({ m, entry })).map(t => ({ ...t, sb: POKER_BLINDS[t.m][0], bb: POKER_BLINDS[t.m][1] }));
export const pokerTable = m => POKER_TABLES.find(t => t.m === m) || POKER_TABLES[0];
// Schauplätze: eine Leiter. Im Hinterhof geht es um wenig, im Casino um viel; üben (ohne Einsatz) geht überall.
export const PLACES = { hof: { name: "Hinterhof", tables: [0, 1, 4] }, keller: { name: "Keller", tables: [0, 4, 20] }, casino: { name: "Casino", tables: [0, 20, 80] } };
const placeFor = (place, m) => (PLACES[place]?.tables.includes(m) ? place : Object.keys(PLACES).find(k => PLACES[k].tables.includes(m)) || "hof");
export const HISTORY = 12;                                           // so viele Hände lassen sich nachrechnen
export const newPoker = () => ({ seat: null, last: { variant: "holdem", m: 1, place: "hof" }, stats: { hands: 0, won: 0, net: 0, bigPot: 0, best: -1, sessions: 0 }, out: null, foes: {} });
// Bilanz je Figur: n gemeinsame Hände, v davon mitgespielt, r davon vor dem Flop erhöht, out von dir ausgenommen, by: dich ausgenommen
const foeOf = (P, name) => P.poker.foes[name] ||= { n: 0, v: 0, r: 0, out: 0, by: 0 };
export const bookOf = (P, place) => { const all = CAST.filter(c => c.at === place); return { n: all.filter(c => P.poker.foes?.[c.n]?.out).length, of: all.length }; };

const sync = P => { const s = P.poker.seat; P.wallet.table = s && s.m ? s.stacks[0] : 0; };
export const canSit = (P, t) => !t.m || canEnter(P.wallet, t);

// Hinsetzen: names = 4 Bot-Namen
export function sitDown(P, variant, m, names, rnd = Math.random, place = null) {
  const t = pokerTable(m); if (P.poker.seat || !VARIANTS[variant] || t.m && !canEnter(P.wallet, t)) return false;
  place = placeFor(place, t.m); const rank0 = rankOf(P.wallet).i;
  if (t.m) P.wallet.chips -= t.entry;
  P.poker.seat = { variant, place, m: t.m, stacks: Array(SEATS).fill(t.entry), button: Math.floor(rnd() * SEATS), names: ["", ...names.slice(0, SEATS - 1)], styles: ["", ...names.slice(0, SEATS - 1).map(typeOf)], rank0, top: 0, took: [], hi: false, re: [0, 0, 0, 0, 0], beat: [], no: 0, bought: t.entry, hand: null, past: [] };
  P.poker.last = { variant, m: t.m, place }; P.poker.out = null; P.poker.stats.sessions++;
  sync(P); return true;
}
// Story: Platz am Tisch eines Kapitels (ohne Guthaben). Ein anderer Platz ohne Einsatz wird dafür geräumt.
export function sitStory(P, no, rnd = Math.random) {
  const x = STAGES[no], o = P.poker.seat; if (!x || no > openTo(P.story) || o && o.m) return false;
  const stacks = Array(SEATS).fill(STACK); if (x.chips) stacks[2] = x.chips;
  P.poker.seat = { variant: x.variant, place: x.place, m: 0, stacks, button: Math.floor(rnd() * SEATS), names: ["", ...x.foes], styles: ["", ...x.foes.map(typeOf)], rank0: rankOf(P.wallet).i, top: 0, took: [], hi: true, re: [0, 0, 0, 0, 0], beat: [], no: 0, bought: STACK, hand: null, past: [], look: WORLDS[x.w].look, story: { no, show: 0, bluff: 0, re: 0, beat: false } };
  P.poker.out = null; sync(P); return true;
}
// Tisch der Story zu Ende: Sterne und Chips gutschreiben, Platz räumen. Chips gibt es nur für Sterne, die neu dazukommen.
export function endStory(P, won) {
  const s = P.poker.seat, no = s.story.no, old = P.story.stars[no], stars = won ? starsOf(s) : 0, gain = Math.max(0, stars - old) * rewardOf(no);
  if (stars > old) P.story.stars[no] = stars; P.wallet.chips += gain; P.poker.seat = null; sync(P);
  return { no, won, stars, gain, first: won && !old, hands: s.no };
}
// Nachkaufen (nur zwischen zwei Händen und nur, wenn der Stapel leer ist)
export function rebuy(P) {
  const s = P.poker.seat, t = s && pokerTable(s.m);
  if (!s || s.hand || s.stacks[0] > 0 || t.m && !canEnter(P.wallet, t) || s.story?.re) return false;
  if (s.story) s.story.re = 1;                                        // Story: eine zweite Chance je Tisch
  if (t.m) P.wallet.chips -= t.entry;
  s.stacks[0] = t.entry; s.bought += t.entry; sync(P); return true;
}
// Einsätze einer Hand: fest je Tisch; in der Story steigen sie mit der Nummer der Hand
export const blindsOf = (s, no = s.no) => { const t = pokerTable(s.m), k = s.story ? stepOf(no) : 1; return { sb: t.sb * k, bb: t.bb * k }; };
const tableOf = (s, x = s) => { const t = blindsOf(s, x.no); return { variant: s.variant, sb: t.sb, bb: t.bb, stacks: x.stacks, button: x.button }; };

// Vor der nächsten Hand: Wer keinen großen Blind mehr hat, kauft sich neu ein (höchstens zweimal). Aufstehen müssen die, denen du den
// letzten Chip abgenommen hast; wer sehr weit vorn liegt, geht irgendwann auch. Dann setzt sich eine andere Figur des Ortes mit vollem
// Einkauf, zuerst eine, die du noch nicht ausgenommen hast. Liefert [{ p, gone, next, rich }] bzw. [{ p, again }] für die Anzeige.
export const RICH = { at: 10, go: .12, rebuys: 2 };
export function fillSeats(P, rnd = Math.random) {
  const s = P.poker.seat, out = []; if (!s || s.hand) return out; const t = { ...pokerTable(s.m), bb: blindsOf(s, s.no + 1).bb };
  for (let p = 1; p < SEATS; p++) {
    const rich = !s.story && s.stacks[p] > t.entry * RICH.at && rnd() < RICH.go, lead = !!s.story && p === 2; if (s.stacks[p] >= t.bb && !rich) continue;
    if (lead || !rich && !s.beat.includes(p) && s.re[p] < RICH.rebuys) { s.re[p]++; s.stacks[p] = t.entry; out.push({ p, again: s.names[p] }); continue; }
    const [next] = crew(s.place, rnd, { n: 1, not: s.names, first: x => !P.poker.foes[x]?.out }); if (next) { out.push({ p, gone: s.names[p], next, rich }); s.names[p] = next; s.styles[p] = typeOf(next); s.re[p] = 0; }
    s.stacks[p] = t.entry;
  }
  s.beat = []; return out;
}
// Was die Runde über dich weiß: Anteil der letzten Hände, in denen du groß gesetzt hast (0 = selten … 1 = dauernd). Nur offene Züge.
export function loudness(s) {
  const bb = pokerTable(s.m).bb, n = s.past.slice(0, 8).filter(x => x.log.some(a => a.p === 0 && a.t === "raise" && a.to >= bb * 7)).length;
  return Math.max(0, Math.min(1, (n - 1) / 4));
}
// Zug eines Bots an diesem Tisch: Spielweise der Figur, Genauigkeit je Einsatz, dein Ruf
export const seatMove = (s, h, p, rnd = Math.random) => botMove(viewOf(h, p), s.styles[p], rnd, { skill: s.story ? 1.7 - Math.floor(s.story.no / 3) * .2 : SKILL[s.m] ?? 1, wild: [loudness(s)] });

// Neue Hand. fair: { serverSeed, commit } wurde vorher angezeigt; playerSeed mischt mit.
export async function dealHand(P, fair, playerSeed) {
  const s = P.poker.seat; if (!s || s.hand || s.stacks[0] <= 0) return null;
  fillSeats(P);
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
  const s = P.poker.seat, t = { ...pokerTable(s.m), bb: h.bb }, st = P.poker.stats, d = h.result.delta[0];
  s.past.unshift({ no: s.hand.no, serverSeed: s.hand.serverSeed, commit: s.hand.commit, playerSeed: s.hand.playerSeed, stacks: s.hand.stacks, button: s.hand.button, log: h.log, after: [...h.stacks] });
  s.past.length = Math.min(s.past.length, HISTORY);
  note(P, s, h, t);
  if (s.story) { if (h.result.win[0] > 0 && !h.folded[0]) s.story[h.result.show ? "show" : "bluff"]++; if (h.stacks[2] < h.bb) s.story.beat = true; }
  s.stacks = [...h.stacks]; s.hand = null; s.button = (s.button + 1) % SEATS;
  st.hands++; if (h.result.win[0] > 0) { st.won++; if (s.m) st.bigPot = Math.max(st.bigPot, h.result.win[0]); }
  if (s.m) st.net += d;
  if (h.result.values[0] != null) st.best = Math.max(st.best, handCat(h.result.values[0]));
  if (s.m && h.result.win[0] > 0) s.top = Math.max(s.top, h.result.win[0]);
  sync(P);
}
// Bilanz gegen die Figuren: wer mitgespielt und erhöht hat (erste Runde), wer wen ausgenommen hat. Ausgenommen ist, wer bis zum Ende dabei
// war und keinen großen Blind mehr hat – es zählt für die Gewinner des letzten Topfs, an dem er beteiligt war. Nur an Tischen mit Einsatz.
function note(P, s, h, t) {
  const x = s.hand, r = newHand(tableOf(s, x), x.seed), vp = new Set(), up = new Set();
  for (const a of h.log) { if (r.street || r.drawing) break; if (a.p && (a.t === "call" || a.t === "raise")) { vp.add(a.p); if (a.t === "raise") up.add(a.p); } if (!act(r, a)) break; }
  for (let p = 1; p < h.n; p++) if (castOf(s.names[p])) { const f = foeOf(P, s.names[p]); f.n++; if (vp.has(p)) f.v++; if (up.has(p)) f.r++; }
  s.beat = []; if (!h.result.show) return;
  const { pots } = potsOf(h), takers = p => { for (let i = pots.length - 1; i >= 0; i--) if (pots[i].who.includes(p)) return h.result.pots[i].winners; return []; };
  for (let p = 0; p < h.n; p++) if (!h.folded[p] && h.stacks[p] < (p ? t.bb : 1)) for (const w of takers(p)) {
    if (p && !w) s.beat.push(p); if (!s.m) continue;
    if (p && !w && castOf(s.names[p])) { foeOf(P, s.names[p]).out++; s.took.push(s.names[p]); } else if (!p && w && castOf(s.names[w])) foeOf(P, s.names[w]).by++;
  }
}
// Aufstehen: eine offene Hand wird aufgegeben (der Einsatz darin ist weg) – wer schon alles gesetzt hat, bekommt sie zu Ende gespielt.
// Liefert { net, back, hands } und schreibt den Rest ins Guthaben.
export function standUp(P, h = openHand(P), rnd = Math.random) {
  const s = P.poker.seat; if (!s) return null;
  let stack = s.stacks[0], lost = 0;
  if (s.hand && h && !h.done) {
    if (h.allin[0] && !h.folded[0]) { let k = 0; while (!h.done && k++ < 300) { const p = h.turn; if (!play(P, h, p === 0 ? { t: "draw", ids: [] } : seatMove(s, h, p, rnd))) break; } stack = s.stacks[0]; }
    else { stack = h.stacks[0]; lost = h.start[0] - stack; P.poker.stats.hands++; if (s.m) P.poker.stats.net -= lost; }
  }
  const r = { m: s.m, back: stack, net: stack - s.bought, hands: s.no, variant: s.variant, top: s.top, took: [...s.took] };
  if (s.m) { P.wallet.chips += stack; r.repaid = repay(P.wallet, r.net); }   // der Kredithai behält seinen Anteil vom Gewinn
  P.poker.seat = null; P.poker.out = s.story ? null : r; sync(P);
  if (s.m) { const k = rankOf(P.wallet); if (k.i !== s.rank0) { r.rank = k.name; r.up = k.i > s.rank0; } }
  return r;
}
// Eine gespielte Hand nachrechnen: Fingerabdruck, Seed, Ablauf
export async function verifyHand(s, x) {
  const h = replayHand(tableOf(s, x), x.seed || await gameSeed(x.serverSeed, x.playerSeed, x.no), x.log);
  return { commitOk: await commitment(x.serverSeed) === x.commit, runOk: !!h?.done && h.stacks.every((v, i) => v === x.after[i]), h };
}

// Gespeicherten Stand prüfen (store.js): was nicht passt, wird verworfen – Chips am Tisch gehen dabei ins Guthaben zurück
const known = a => (Array.isArray(a) ? a : []).filter(n => castOf(n)).slice(0, 99);
const int = (x, d = 0, lo = 0, hi = 1e12) => (typeof x === "number" && Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.floor(x))) : d);
export function cleanPoker(x, wallet) {
  const out = newPoker(); wallet.table = 0;
  if (!x || typeof x !== "object") return out;
  const st = x.stats || {}; for (const k of Object.keys(out.stats)) out.stats[k] = int(st[k], out.stats[k], k === "net" ? -1e12 : k === "best" ? -1 : 0);
  out.stats.best = Math.min(8, out.stats.best);
  if (x.foes && typeof x.foes === "object") for (const c of CAST) { const f = x.foes[c.n]; if (f && typeof f === "object") out.foes[c.n] = { n: int(f.n), v: int(f.v), r: int(f.r), out: int(f.out), by: int(f.by) }; }
  if (VARIANTS[x.last?.variant] && POKER_TABLES.some(t => t.m === x.last.m)) out.last = { variant: x.last.variant, m: x.last.m, place: placeFor(x.last.place, x.last.m) };
  if (x.out && typeof x.out === "object") out.out = { m: int(x.out.m), back: int(x.out.back), net: int(x.out.net, 0, -1e12), hands: int(x.out.hands), variant: VARIANTS[x.out.variant] ? x.out.variant : "holdem", top: int(x.out.top), took: known(x.out.took) };
  const s = x.seat; if (!s || typeof s !== "object") return out;
  const chips = a => Array.isArray(a) && a.length === SEATS && a.every(v => Number.isInteger(v) && v >= 0 && v < 1e12);
  if (!chips(s.stacks)) return out;
  const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");
  const okHand = h => h && typeof h === "object" && chips(h.stacks) && Number.isInteger(h.button) && h.button >= 0 && h.button < SEATS && Array.isArray(h.log) && typeof h.serverSeed === "string" && typeof h.commit === "string";
  if (!VARIANTS[s.variant] || !POKER_TABLES.some(t => t.m === s.m)) { wallet.chips += s.stacks[0]; return out; }
  const seat = { variant: s.variant, place: placeFor(s.place, s.m), m: s.m, stacks: [...s.stacks], button: int(s.button, 0, 0, SEATS - 1), names: ["", ...[1, 2, 3, 4].map(i => str(s.names?.[i], 16) || "Bot")], styles: ["", ...[1, 2, 3, 4].map(i => castOf(s.names?.[i])?.type || (STYLES[s.styles?.[i]] ? s.styles[i] : "rechner"))],
    rank0: int(s.rank0, rankOf(wallet).i, 0, 6), top: int(s.top), took: known(s.took), hi: s.hi === true, re: Array.from({ length: SEATS }, (_, i) => int(s.re?.[i], 0, 0, 9)), beat: (Array.isArray(s.beat) ? s.beat : []).filter(p => Number.isInteger(p) && p > 0 && p < SEATS).slice(0, SEATS),
    no: int(s.no), bought: int(s.bought), hand: null, past: (Array.isArray(s.past) ? s.past : []).filter(h => okHand(h) && chips(h.after)).slice(0, HISTORY) };
  const q = seat.m ? null : cleanStoryState(s.story); if (q) { seat.story = q; seat.look = WORLDS[STAGES[q.no].w].look; }
  if (okHand(s.hand) && /^[0-9a-f]{64}$/.test(s.hand.seed || "")) {
    let h = null; try { h = replayHand(tableOf(seat, s.hand), s.hand.seed, s.hand.log); } catch { h = null; }
    if (h && !h.done) seat.hand = { no: int(s.hand.no), serverSeed: s.hand.serverSeed, commit: s.hand.commit, playerSeed: str(s.hand.playerSeed, 64), seed: s.hand.seed, stacks: [...s.hand.stacks], button: s.hand.button, log: s.hand.log };
  }
  out.seat = seat; wallet.table = seat.m ? seat.stacks[0] : 0;
  return out;
}
