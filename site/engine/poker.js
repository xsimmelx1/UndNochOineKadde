// Poker-Regelwerk (ohne Bildschirm): Texas Hold'em und Five Card Draw, No Limit, mit Blinds, Nebentöpfen und offenem Zufall.
// Reine Daten + Funktionen. Eine Hand ist durch Tisch-Stand, Seed und Protokoll (log) vollständig bestimmt und damit nachspielbar.
import { makeRng } from "./rng.js";

// ---------- Karten: 0…51, Rang = c >> 2 (0 = Zwei … 12 = Ass), Farbe = c & 3 (0 Kreuz, 1 Karo, 2 Herz, 3 Pik) ----------
export const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
export const SUITS = ["Kreuz", "Karo", "Herz", "Pik"];
const ONE = ["Zwei", "Drei", "Vier", "Fünf", "Sechs", "Sieben", "Acht", "Neun", "Zehn", "Bube", "Dame", "König", "Ass"];
const MANY = ["Zweien", "Dreien", "Vieren", "Fünfen", "Sechsen", "Siebenen", "Achten", "Neunen", "Zehnen", "Buben", "Damen", "Könige", "Asse"];
export const rankOf = c => c >> 2, suitOf = c => c & 3;
export const cardName = c => `${SUITS[suitOf(c)]} ${ONE[rankOf(c)]}`;

// ---------- Handwert ----------
// Bestes Fünferblatt aus 5–7 Karten als eine Zahl: höher = besser, gleich = geteilter Topf.
// Aufbau: Art (0 Höchste Karte … 8 Straight Flush), dann bis zu fünf Ränge, jeweils zur Basis 13.
const B = 13, B5 = B ** 5;
const straightHigh = m => { for (let h = 12; h >= 4; h--) if (((m >> (h - 4)) & 31) === 31) return h; return (m & 0x100f) === 0x100f ? 3 : -1; };   // A-2-3-4-5: höchste Karte Fünf
const pack = (cat, ks) => { let s = cat; for (let i = 0; i < 5; i++) s = s * B + (ks[i] ?? 0); return s; };
const cnt = new Uint8Array(13), sm = [0, 0, 0, 0], sn = [0, 0, 0, 0];
export function handValue(cs) {
  cnt.fill(0); sm[0] = sm[1] = sm[2] = sm[3] = 0; sn[0] = sn[1] = sn[2] = sn[3] = 0;
  let all = 0;
  for (const c of cs) { const r = c >> 2, s = c & 3; cnt[r]++; sn[s]++; sm[s] |= 1 << r; all |= 1 << r; }
  const tops = (m, n) => { const o = []; for (let r = 12; r >= 0 && o.length < n; r--) if (m >> r & 1) o.push(r); return o; };
  const fl = sn.findIndex(n => n >= 5);
  if (fl >= 0) { const h = straightHigh(sm[fl]); if (h >= 0) return pack(8, [h]); }
  let q = -1, t = -1, t2 = -1, p = -1, p2 = -1;
  for (let r = 12; r >= 0; r--) { const n = cnt[r];
    if (n === 4) { if (q < 0) q = r; } else if (n === 3) { if (t < 0) t = r; else if (t2 < 0) t2 = r; } else if (n === 2) { if (p < 0) p = r; else if (p2 < 0) p2 = r; } }
  if (q >= 0) return pack(7, [q, ...tops(all & ~(1 << q), 1)]);
  if (t >= 0 && (t2 >= 0 || p >= 0)) return pack(6, [t, Math.max(t2, p)]);
  if (fl >= 0) return pack(5, tops(sm[fl], 5));
  const st = straightHigh(all); if (st >= 0) return pack(4, [st]);
  if (t >= 0) return pack(3, [t, ...tops(all & ~(1 << t), 2)]);
  if (p >= 0 && p2 >= 0) return pack(2, [p, p2, ...tops(all & ~(1 << p) & ~(1 << p2), 1)]);
  if (p >= 0) return pack(1, [p, ...tops(all & ~(1 << p), 3)]);
  return pack(0, tops(all, 5));
}
export const handCat = v => Math.floor(v / B5);
const kick = (v, i) => Math.floor(v / B ** (4 - i)) % B;
export const CATS = ["Höchste Karte", "Paar", "Zwei Paare", "Drilling", "Straße", "Flush", "Full House", "Vierling", "Straight Flush"];
export function handText(v) {
  const c = handCat(v), a = kick(v, 0), b = kick(v, 1);
  switch (c) {
    case 8: return a === 12 ? "Royal Flush" : `Straight Flush bis ${ONE[a]}`;
    case 7: return `Vierling ${MANY[a]}`;
    case 6: return `Full House: ${MANY[a]} und ${MANY[b]}`;
    case 5: return `Flush bis ${ONE[a]}`;
    case 4: return `Straße bis ${ONE[a]}`;
    case 3: return `Drilling ${MANY[a]}`;
    case 2: return `Zwei Paare: ${MANY[a]} und ${MANY[b]}`;
    case 1: return `Paar ${MANY[a]}`;
    default: return `Höchste Karte ${ONE[a]}`;
  }
}
// Die fünf Karten, aus denen der Wert besteht (zum Hervorheben)
export function bestFive(cs) {
  if (cs.length <= 5) return [...cs];
  const v = handValue(cs);
  for (let i = 0; i < cs.length; i++) { const rest = cs.filter((_, j) => j !== i); if (handValue(rest) === v) return bestFive(rest); }
  return cs.slice(0, 5);
}

// ---------- Tisch und Hand ----------
export const VARIANTS = {
  holdem: { name: "Texas Hold'em", hole: 2, streets: ["preflop", "flop", "turn", "river"] },
  draw: { name: "Five Card Draw", hole: 5, streets: ["first", "second"] },
};
export const SEATS = 5;
const next = (h, p, ok) => { for (let i = 1; i <= h.n; i++) { const q = (p + i) % h.n; if (ok(q)) return q; } return -1; };
const live = h => [...Array(h.n).keys()].filter(p => !h.folded[p]);
const canAct = (h, p) => !h.folded[p] && !h.allin[p];

// Neue Hand. table: { variant, sb, bb, stacks, button } – stacks bleiben unberührt, die Hand rechnet auf einer Kopie (h.stacks).
// Alle Plätze sind besetzt (wer pleite ist, kauft vorher nach).
export function newHand(table, seed) {
  const n = table.stacks.length, V = VARIANTS[table.variant];
  const deck = makeRng(seed).shuffle([...Array(52).keys()]);
  const h = { variant: table.variant, n, sb: table.sb, bb: table.bb, button: table.button, deck, at: 0, stacks: [...table.stacks], start: [...table.stacks],
    holes: Array.from({ length: n }, () => []), board: [], street: 0, bets: Array(n).fill(0), put: Array(n).fill(0), folded: Array(n).fill(false), allin: Array(n).fill(false),
    acted: Array(n).fill(false), cur: 0, inc: table.bb, turn: -1, drawing: false, drew: Array(n).fill(null), last: Array(n).fill(null), raises: 0, aggressor: -1, log: [], done: false, result: null };
  const first = (h.button + 1) % n;
  for (let r = 0; r < V.hole; r++) for (let i = 0; i < n; i++) h.holes[(first + i) % n].push(deck[h.at++]);
  const sb = n === 2 ? h.button : first, bb = (sb + 1) % n;
  h.sbSeat = sb; h.bbSeat = bb;
  pay(h, sb, h.sb); pay(h, bb, h.bb); h.cur = h.bb;
  h.turn = next(h, bb, p => canAct(h, p));
  if (h.turn < 0 || !needs(h)) advance(h);
  return h;
}
function pay(h, p, amt) { const a = Math.min(amt, h.stacks[p]); h.stacks[p] -= a; h.bets[p] += a; h.put[p] += a; if (!h.stacks[p]) h.allin[p] = true; return a; }
// Muss in dieser Runde noch jemand handeln?
const open = (h, p) => canAct(h, p) && (h.bets[p] < h.cur || !h.acted[p]);
const needs = h => { const act = live(h).filter(p => canAct(h, p)); if (!act.length) return false; return act.some(p => h.bets[p] < h.cur) || act.length > 1 && act.some(p => !h.acted[p]); };

export const potOf = h => h.put.reduce((a, b) => a + b, 0);
// Was darf der Spieler, der dran ist?
export function legal(h) {
  const p = h.turn; if (h.done || p < 0) return null;
  if (h.drawing) return { p, draw: true, max: 5 };
  const toCall = Math.min(h.cur - h.bets[p], h.stacks[p]), maxTo = h.bets[p] + h.stacks[p];
  // Erhöhen: mindestens um die letzte Erhöhung; nach einem zu kleinen All-in darf nur erhöhen, wer noch nicht dran war.
  // Sinnlos, wenn kein anderer mehr mitgehen kann.
  const others = live(h).some(q => q !== p && !h.allin[q]);
  const canRaise = !h.acted[p] && maxTo > h.cur && others;
  return { p, draw: false, check: toCall <= 0, call: Math.max(0, toCall), raise: canRaise, minTo: Math.min(maxTo, h.cur + h.inc), maxTo };
}
// Zug ausführen: { t: "fold" | "check" | "call" | "raise", to } bzw. { t: "draw", ids: [Karten] }. Liefert false, wenn unzulässig.
export function act(h, a) {
  const L = legal(h); if (!L || !a) return false;
  const p = L.p;
  if (L.draw) {
    if (a.t !== "draw" || !Array.isArray(a.ids) || a.ids.length > 5 || new Set(a.ids).size !== a.ids.length || !a.ids.every(c => h.holes[p].includes(c))) return false;
    h.holes[p] = h.holes[p].map(c => a.ids.includes(c) ? h.deck[h.at++] : c);
    h.drew[p] = a.ids.length; h.log.push({ t: "draw", p, ids: [...a.ids] }); h.last[p] = { t: "draw", n: a.ids.length };
    h.turn = nextDrawer(h, p); if (h.turn < 0) { h.drawing = false; beginStreet(h); }
    return true;
  }
  if (a.t === "fold") { h.folded[p] = true; h.last[p] = { t: "fold" }; }
  else if (a.t === "check") { if (!L.check) return false; h.last[p] = { t: "check" }; }
  else if (a.t === "call") { if (L.check) return false; const x = pay(h, p, L.call); h.last[p] = { t: "call", n: x, allin: h.allin[p] }; }
  else if (a.t === "raise") {
    const to = Math.floor(a.to);
    if (!L.raise || !(to <= L.maxTo) || to < L.minTo) return false;
    const by = to - h.cur, first = h.cur === 0;
    pay(h, p, to - h.bets[p]);
    // volle Erhöhung öffnet die Runde für alle neu; ein zu kleines All-in nicht
    if (by >= h.inc) { h.inc = by; h.acted.fill(false); h.raises++; }
    h.cur = to; h.aggressor = p; h.last[p] = { t: first ? "bet" : "raise", n: to, allin: h.allin[p] };
  } else return false;
  h.acted[p] = true;
  h.log.push(a.t === "raise" ? { t: "raise", p, to: Math.floor(a.to) } : { t: a.t, p });
  if (live(h).length === 1) return finish(h), true;
  if (!needs(h)) advance(h);
  else h.turn = next(h, p, q => open(h, q));
  return true;
}
const nextDrawer = (h, p) => { for (let i = 1; i <= h.n; i++) { const q = (p + i) % h.n; if (!h.folded[q] && h.drew[q] == null) return q; } return -1; };
function beginStreet(h) {
  h.bets.fill(0); h.acted.fill(false); h.cur = 0; h.inc = h.bb; h.aggressor = -1; h.raises = 0;
  h.turn = next(h, h.button, p => canAct(h, p));
  if (!needs(h)) advance(h);
}
function advance(h) {
  const V = VARIANTS[h.variant];
  h.turn = -1;
  if (h.street >= V.streets.length - 1) return finish(h);
  h.street++;
  if (h.variant === "draw") { h.bets.fill(0); h.cur = 0; h.drawing = true; h.turn = nextDrawer(h, h.button); return; }
  h.at++;                                                            // eine Karte verdeckt weglegen („burn“)
  for (let i = h.street === 1 ? 3 : 1; i > 0; i--) h.board.push(h.deck[h.at++]);
  beginStreet(h);
}

// Haupt- und Nebentöpfe: je Einsatzhöhe ein Topf; mitspielen darf, wer so viel gezahlt hat und nicht ausgestiegen ist.
// Zahlt eine Höhe nur einer, ist das kein Topf, sondern sein nicht mitgegangener Einsatz (geht zurück).
export function potsOf(h) {
  const lv = [...new Set(h.put.filter((x, p) => x > 0 && !h.folded[p]))].sort((a, b) => a - b), pots = [], back = Array(h.n).fill(0);
  let prev = 0;
  for (const l of lv) {
    let sum = 0, payers = 0; h.put.forEach(x => { const a = Math.max(0, Math.min(x, l) - prev); sum += a; if (a > 0) payers++; });
    const who = live(h).filter(p => h.put[p] >= l);
    if (who.length === 1 && payers === 1) back[who[0]] += sum;
    else if (pots.length && pots.at(-1).who.length === who.length) pots.at(-1).sum += sum;
    else pots.push({ sum, who });
    prev = l;
  }
  // Einsätze Ausgestiegener oberhalb der höchsten lebenden Stufe gibt es nicht: wer aussteigt, hat nie mehr gezahlt als der Höchste
  return { pots, back };
}
function finish(h) {
  const alive = live(h), show = alive.length > 1;
  h.turn = -1; h.done = true;
  const { pots, back } = potsOf(h), win = Array(h.n).fill(0), values = Array(h.n).fill(null);
  if (show) for (const p of alive) values[p] = handValue([...h.holes[p], ...h.board]);
  const order = p => (p - h.button - 1 + h.n) % h.n;                 // überzählige Chips: zuerst links vom Geber
  const list = pots.map(({ sum, who }) => {
    const best = show ? Math.max(...who.map(p => values[p])) : 0, ws = (show ? who.filter(p => values[p] === best) : who).sort((a, b) => order(a) - order(b));
    const each = Math.floor(sum / ws.length); let rest = sum - each * ws.length;
    for (const p of ws) win[p] += each + (rest-- > 0 ? 1 : 0);
    return { sum, winners: ws };
  });
  back.forEach((x, p) => { h.stacks[p] += x; }); win.forEach((x, p) => { h.stacks[p] += x; });
  h.result = { show, pots: list, win, back, values, delta: h.stacks.map((x, p) => x - h.start[p]) };
}
// Hand aus Tisch-Stand, Seed und Protokoll nachspielen; null, wenn das Protokoll nicht passt
export function replayHand(table, seed, log) {
  const h = newHand(table, seed);
  for (const a of log) { if (h.turn !== a.p || !act(h, a)) return null; }
  return h;
}
// Gewinnchance je Platz bei offen liegenden Händen (Hold'em): null = nicht mehr dabei. Rechnet nur mit dem, was alle sehen – offene Hände
// und offene Karten; gepasste Karten und der Stapel gelten als unbekannt. Ab drei offenen Karten werden alle Möglichkeiten gezählt.
export function chances(hands, board, rnd = Math.random, sims = 2400) {
  const who = hands.map((x, p) => x ? p : -1).filter(p => p >= 0), out = hands.map(x => x ? 0 : null), seen = new Set([...board, ...who.flatMap(p => hands[p])]), rest = [];
  for (let c = 0; c < 52; c++) if (!seen.has(c)) rest.push(c);
  let n = 0; const count = b => { let top = -1, ws = []; for (const p of who) { const v = handValue([...hands[p], ...b]); if (v > top) { top = v; ws = [p]; } else if (v === top) ws.push(p); } n++; for (const p of ws) out[p] += 1 / ws.length; };
  const miss = 5 - board.length;
  if (miss <= 0) count(board);
  else if (miss === 1) for (const c of rest) count([...board, c]);
  else if (miss === 2) for (let i = 0; i < rest.length; i++) for (let j = i + 1; j < rest.length; j++) count([...board, rest[i], rest[j]]);
  // höchstens etwa 12 ms: läuft genau in dem Moment, in dem die Hände aufgedeckt werden – auf langsamen Handys sonst ein Ruckler
  else for (let s = 0, t0 = performance.now(); s < sims && (s < 400 || s % 50 || performance.now() - t0 < 12); s++) { for (let i = 0; i < miss; i++) { const j = i + Math.floor(rnd() * (rest.length - i)); [rest[i], rest[j]] = [rest[j], rest[i]]; } count([...board, ...rest.slice(0, miss)]); }
  return out.map(x => x == null ? null : x / n);
}
// Wie gut sind diese Karten gegen eine beliebige andere Hand (0…1)? Für die Sprüche, wenn jemand nach dem Passen aller seine Karten zeigt.
export function showStrength(hand, board, rnd = Math.random, sims = 240) {
  const seen = new Set([...hand, ...board]), rest = [...Array(52).keys()].filter(c => !seen.has(c)), n = hand.length, need = n + (n === 2 ? 5 - board.length : 0); let w = 0;
  for (let s = 0; s < sims; s++) { for (let i = 0; i < need; i++) { const j = i + Math.floor(rnd() * (rest.length - i)); [rest[i], rest[j]] = [rest[j], rest[i]]; } const b = [...board, ...rest.slice(n, need)], x = handValue([...hand, ...b]), y = handValue([...rest.slice(0, n), ...b]); w += x > y ? 1 : x === y ? .5 : 0; }
  return w / sims;
}
// Was Platz p sehen darf: eigene Karten, offene Karten, Einsätze – sonst nichts (Grundlage für die Bots)
export const viewOf = (h, p) => ({ variant: h.variant, n: h.n, me: p, hole: [...h.holes[p]], board: [...h.board], street: h.street, drawing: h.drawing, bb: h.bb, pot: potOf(h), cur: h.cur, bets: [...h.bets], put: [...h.put],
  stacks: [...h.stacks], folded: [...h.folded], allin: [...h.allin], button: h.button, raises: h.raises, aggressor: h.aggressor, drew: [...h.drew], last: h.last.map(x => x && { ...x }), legal: h.turn === p ? legal(h) : null });

// ---------- Einsätze: dieselben Stufen wie bei UNOK (×1/×4/×20/×80), Einkauf = Einlass = 50 große Blinds ----------
export const POKER_BLINDS = { 0: [1, 2], 1: [1, 2], 4: [4, 8], 20: [15, 30], 80: [60, 120] };
export const PRACTICE_STACK = 100;
