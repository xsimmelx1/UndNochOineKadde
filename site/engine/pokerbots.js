// Poker-Bots: entscheiden nur nach dem, was sie sehen dürfen (viewOf) – nie nach fremden Karten oder dem Stapel.
// Grundlage ist die Gewinnchance, geschätzt durch Zufallsverteilungen der unbekannten Karten, dazu Topf-Quote und Spielweise.
// Zwei Dinge machen einen großen Einsatz glaubhaft oder nicht: wie hoch er im Verhältnis zum Topf ist (press) und wie oft dieser
// Spieler zuletzt groß gesetzt hat (wild, aus den offenen Zügen der letzten Hände – siehe pokerseat.js). Wer dauernd all-in geht, dem
// glaubt bald keiner mehr.
import { handValue, rankOf, suitOf } from "./poker.js";

// play = Anteil gespielter Starthände, up = Anteil davon erhöht, aggro = setzt mit guter Hand, bluff = setzt ohne,
// err = Schätzfehler, resp = Respekt vor großen Einsätzen, big = Einsatzgröße, sims = Zufallsläufe je Schätzung
export const STYLES = {
  stein: { play: .17, up: .7, aggro: .45, bluff: .01, err: .04, resp: 1.15, big: 1, sims: 120 },
  rechner: { play: .24, up: .72, aggro: .6, bluff: .06, err: .02, resp: 1, big: 1, sims: 180 },
  profi: { play: .29, up: .75, aggro: .7, bluff: .12, err: .02, resp: .85, big: 1, sims: 180 },
  bluffer: { play: .38, up: .58, aggro: .6, bluff: .32, err: .06, resp: .8, big: 1, sims: 120 },
  protz: { play: .4, up: .6, aggro: .6, bluff: .1, err: .07, resp: .55, big: 1.5, sims: 100 },
  klette: { play: .58, up: .1, aggro: .2, bluff: .02, err: .1, resp: .2, big: .9, sims: 80 },
  krawall: { play: .48, up: .6, aggro: .8, bluff: .18, err: .08, resp: .45, big: 1.15, sims: 80 },
  hase: { play: .42, up: .22, aggro: .3, bluff: .03, err: .08, resp: 1.7, big: .8, sims: 80 },
};
export const STYLE_KEYS = Object.keys(STYLES);
// Je höher der Einsatz am Tisch, desto genauer schätzen alle (Faktor auf err)
export const SKILL = { 0: 1.5, 1: 1.5, 4: 1.2, 20: 1, 80: .7 };

// Startblatt-Stärke 0…1 (nach der Chen-Formel)
export function preStrength([a, b]) {
  const ra = Math.max(rankOf(a), rankOf(b)), rb = Math.min(rankOf(a), rankOf(b));
  const base = r => r === 12 ? 10 : r === 11 ? 8 : r === 10 ? 7 : r === 9 ? 6 : (r + 2) / 2;
  let s = base(ra);
  if (ra === rb) s = Math.max(5, s * 2);
  else { const g = ra - rb - 1; if (suitOf(a) === suitOf(b)) s += 2; s -= [0, 1, 2, 4][g] ?? 5; if (g <= 1 && ra < 10) s += 1; }
  return Math.max(0, Math.min(1, (s + 1) / 21));
}
// Rang des Startblatts: 0 = bestes, 1 = schlechtestes (Hold'em: alle 1326 Blätter, Draw: 6000 feste Zufallsblätter; erst bei Bedarf gerechnet)
let HP = null, DP = null;
const order = variant => {
  if (variant === "holdem") { if (!HP) { HP = []; for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) HP.push(preStrength([a, b])); HP.sort((x, y) => y - x); } return HP; }
  if (!DP) { let s = 7; const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; DP = []; for (let i = 0; i < 6000; i++) { const h = new Set(); while (h.size < 5) h.add(Math.floor(r() * 52)); DP.push(handValue([...h])); } DP.sort((x, y) => y - x); }
  return DP;
};
export function preRank(variant, hole) {
  const L = order(variant), x = variant === "holdem" ? preStrength(hole) : handValue(hole);
  const find = ok => { let lo = 0, hi = L.length; while (lo < hi) { const m = (lo + hi) >> 1; if (ok(L[m])) lo = m + 1; else hi = m; } return lo; };
  return (find(v => v > x) + find(v => v >= x)) / 2 / L.length;
}
// Five Card Draw: welche Karten wegwerfen? Paare/Drillinge halten, Vierer-Flush und offene Viererstraße ziehen, sonst hohe Karten halten
export function drawDiscards(hand) {
  const v = handValue(hand), cat = Math.floor(v / 13 ** 5);
  if (cat >= 4 && cat !== 7) return [];
  const by = new Map(); for (const c of hand) by.set(rankOf(c), [...(by.get(rankOf(c)) || []), c]);
  if (cat >= 1) return hand.filter(c => by.get(rankOf(c)).length < 2);
  for (let s = 0; s < 4; s++) { const f = hand.filter(c => suitOf(c) === s); if (f.length === 4) return hand.filter(c => !f.includes(c)); }
  const rs = [...hand].sort((x, y) => rankOf(x) - rankOf(y));
  for (const part of [rs.slice(1), rs.slice(0, 4)]) if (rankOf(part[3]) - rankOf(part[0]) === 3 && rankOf(part[3]) < 12) return hand.filter(c => !part.includes(c));
  const high = rs.filter(c => rankOf(c) >= 10).slice(-2); const keep = high.length ? high : rs.slice(-1);
  return hand.filter(c => !keep.includes(c));
}
// Five Card Draw nach dem Tausch: Was hat wohl, wer n Karten getauscht hat? (Straße oder besser beim Stehenbleiben nur in gut der Hälfte:
// stehen bleiben kann auch Show sein)
const B5 = 13 ** 5;
function drewValue(n, rnd) {
  const r = rnd(), v = c => (c + rnd() * .95) * B5;
  if (n === 0) return r < .52 ? v(4 + Math.floor(rnd() * 2.6)) : r < .75 ? v(1) : v(0);
  if (n === 1) return r < .55 ? (rnd() < .085 ? v(6) : v(2)) : rnd() < .19 ? v(5) : rnd() < .25 ? v(1) : v(0);
  if (n === 2) return rnd() < .1 ? v(rnd() < .6 ? 6 : 7) : r < .8 ? v(3) : v(1);
  if (n === 3) return r < .16 ? v(2) : r < .274 ? v(3) : r < .287 ? v(6) : v(1);
  return r < .5 ? v(0) : r < .93 ? v(1) : v(2);
}

// Gewinnchance gegen die noch lebenden Gegner. press je Gegner: aus so vielen Zufallsblättern hält er das beste (1 = beliebig);
// doubt: in diesem Anteil der Läufe hat er trotzdem irgendetwas (Bluff); maybe: Plätze, die nur in diesem Anteil der Läufe mitgehen
export function equity(v, { sims = 120, rnd = Math.random, press = [], doubt = .3, maybe = [] } = {}) {
  const opp = []; for (let p = 0; p < v.n; p++) if (p !== v.me && !v.folded[p]) opp.push(p);
  if (!opp.length) return 1;
  const known = new Set([...v.hole, ...v.board]), rest = []; for (let c = 0; c < 52; c++) if (!known.has(c)) rest.push(c);
  const holdem = v.variant === "holdem"; let won = 0;
  for (let s = 0; s < sims; s++) {
    let at = 0, best = 0, same = 0; const take = () => { const j = at + Math.floor(rnd() * (rest.length - at)); [rest[at], rest[j]] = [rest[j], rest[at]]; return rest[at++]; };
    const who = opp.filter(p => maybe[p] == null || rnd() < maybe[p]), tries = p => { const k = press[p] || 1; return k > 1 && rnd() < doubt ? 1 : k; };
    if (holdem) {
      const hands = who.map(p => { const k = tries(p); let b = null, bv = -1; for (let i = 0; i < k && at + 2 < rest.length - 6; i++) { const h = [take(), take()], x = k === 1 ? 0 : v.board.length ? handValue([...h, ...v.board]) : preStrength(h); if (x > bv) { bv = x; b = h; } } return b; });
      const board = [...v.board]; while (board.length < 5) board.push(take());
      const me = handValue([...v.hole, ...board]);
      for (const h of hands) { if (!h) continue; const x = handValue([...h, ...board]); if (x > me) { best = 1; break; } if (x === me) same++; }
    } else {
      // Draw: vor dem Tausch tauschen alle nach der üblichen Regel, danach zählt, wie viele Karten jemand genommen hat
      const swap = h => { const d = drawDiscards(h); return h.map(c => d.includes(c) ? take() : c); }, me = handValue(v.street === 0 ? swap(v.hole) : v.hole);
      for (const p of who) { const k = tries(p); let x = -1;
        if (v.street === 1 && v.drew[p] != null) for (let i = 0; i < Math.min(k, 3); i++) x = Math.max(x, drewValue(v.drew[p], rnd));
        else { let h = null; for (let i = 0; i < Math.min(k, 3) && at + 10 <= rest.length; i++) { const g = [take(), take(), take(), take(), take()], y = handValue(g); if (y > x) { x = y; h = g; } } x = h ? handValue(at + 5 <= rest.length ? swap(h) : h) : order("draw")[Math.floor(rnd() * 6000)]; }
        if (x > me) { best = 1; break; } if (x === me) same++; }
    }
    if (!best) won += 1 / (1 + same);
  }
  return won / sims;
}

// Zug wählen. Liefert eine zulässige Aktion für engine/poker.js act(). skill: Faktor auf den Schätzfehler; wild je Platz: 0 (setzt selten groß) … 1
export function botMove(v, styleKey = "rechner", rnd = Math.random, { skill = 1, wild = [] } = {}) {
  const L = v.legal, S = STYLES[styleKey] || STYLES.rechner;
  if (!L) return null;
  if (L.draw) { const ids = drawDiscards(v.hole); return { t: "draw", ids: ids.length >= 3 && rnd() < S.bluff * .25 ? [] : ids }; }   // Bluffer bleiben ab und zu einfach stehen
  const pot = v.pot, call = L.call, stack = v.stacks[v.me], bet = v.bets[v.me], bb = v.bb, alive = v.folded.filter(f => !f).length, fair = 1 / alive;
  const loud = v.aggressor >= 0 && v.aggressor !== v.me ? wild[v.aggressor] || 0 : 0;
  // Höhe: Anteil des Topfs (nach dem Mitgehen), auf glatte Vielfache des kleinen Blinds gerundet. Bluff und gute Hand setzen gleich hoch.
  const size = k => { const unit = Math.max(1, Math.round(bb / 2)); let to = v.cur + Math.round((pot + call) * k * S.big / unit) * unit;
    if (v.street === 0 && v.cur <= bb) to = Math.round(bb * (2.2 + rnd() * 1.3) * (S.big > 1 ? 1.25 : 1));
    to = Math.max(L.minTo, Math.min(L.maxTo, to)); if (to - bet > stack * .7) to = L.maxTo; return to; };
  const raise = k => L.raise ? { t: "raise", to: size(k) } : L.check ? { t: "check" } : { t: "call" }, K = () => .4 + rnd() * .6;

  if (v.street === 0) {                                              // erste Runde: nach dem Rang des Startblatts
    const q = Math.max(0, preRank(v.variant, v.hole) + (rnd() - .5) * S.err * skill);
    if (!v.raises) {
      if (q < S.play * S.up) return raise(.7);
      if (L.check) return { t: "check" };
      return q < S.play ? { t: "call" } : rnd() < S.bluff * .15 ? raise(.7) : { t: "fold" };
    }
    const big = v.cur / bb, gone = bet / Math.max(1, v.cur);         // gone: so viel vom Preis liegt schon
    const lim = Math.min(.8, S.play * (big <= 4 ? .95 : big <= 10 ? .66 : big <= 25 ? .5 : .42) * (1 + (1 - Math.min(1.5, S.resp)) * .5) * (v.raises > 1 ? .75 : 1) * (1 + loud * 1.1) + (call <= bb ? .18 : 0) + gone * .12);
    if (q < S.play * .13 * (1 + loud) && v.raises < 4 && rnd() < .35 + S.aggro * .6) return raise(.8);
    if (v.raises < 2 && big <= 5 && rnd() < S.bluff * .1) return raise(.8);
    return L.check ? { t: "check" } : q < lim ? { t: "call" } : { t: "fold" };
  }
  // danach: Wie viel Druck steckt im Einsatz (im Verhältnis zum Topf davor)? Wer noch nicht dran war, geht nur manchmal mit.
  const r = call / Math.max(1, pot - call), doubt = Math.min(.85, .34 + loud * .45);
  const press = v.put.map((x, p) => v.folded[p] || p === v.me ? 1 : p === v.aggressor ? 1 + Math.min(3, Math.round(r * 1.7 * S.resp)) + (v.raises > 1 ? 1 : 0) : x > bb * 5 ? 2 : 1);
  const maybe = v.put.map((x, p) => call && p !== v.aggressor && !v.allin[p] && v.bets[p] < v.cur ? .4 : null);
  let eq = equity(v, { sims: S.sims, rnd, press, doubt, maybe });
  eq = Math.max(0, Math.min(1, eq + (rnd() - .5) * 2 * S.err * skill));
  const strong = eq > .62 || eq - fair > .32, good = eq > fair * 1.25 + .06;
  if (L.check) {
    if (strong && rnd() < .5 + S.aggro * .45) return raise(K());
    if (good && rnd() < S.aggro * .7) return raise(K());
    if (rnd() < S.bluff * (alive <= 2 ? 1.5 : alive === 3 ? 1 : .4)) return raise(K());
    return { t: "check" };
  }
  if (eq > .72 && v.raises < 4 && rnd() < .3 + S.aggro * .6) return raise(.5 + rnd() * .5);
  // Mitgehen, wenn die Chance den Preis deckt (Aufschlag bei viel Geld; wer an allem klebt, rechnet großzügiger)
  const odds = call / (pot + call), need = odds + .02 + .07 * S.resp * call / Math.max(1, stack) - (S.resp < .5 ? .08 : 0);
  if (eq >= need) return { t: "call" };
  if (v.raises < 2 && call < pot * .5 && rnd() < S.bluff * .3) return raise(.8);
  return { t: "fold" };
}
