// Poker-Bots: entscheiden nur nach dem, was sie sehen dürfen (viewOf) – nie nach fremden Karten oder dem Stapel.
// Grundlage ist die Gewinnchance, geschätzt durch Zufallsverteilungen der unbekannten Karten, dazu Topf-Quote und ein Charakter.
import { handValue, rankOf, suitOf, VARIANTS } from "./poker.js";

// Charaktere: loose = spielt viele Hände, aggro = setzt/erhöht gern, bluff = Anteil reiner Bluffs, err = Schätzfehler
export const STYLES = {
  locker: { name: "Locker", loose: .1, aggro: .25, bluff: .03, err: .13, sims: 60 },
  mutig: { name: "Mutig", loose: .06, aggro: .6, bluff: .1, err: .09, sims: 80 },
  solide: { name: "Solide", loose: 0, aggro: .45, bluff: .05, err: .05, sims: 120 },
  profi: { name: "Profi", loose: -.02, aggro: .62, bluff: .08, err: .02, sims: 200 },
};
export const STYLE_KEYS = Object.keys(STYLES);
// Tischbesetzung: je höher der Einsatz, desto stärker
export const TABLE_STYLES = { 0: ["locker", "solide", "locker", "mutig"], 1: ["locker", "solide", "locker", "mutig"], 4: ["solide", "mutig", "locker", "solide"], 20: ["solide", "profi", "mutig", "solide"], 80: ["profi", "solide", "profi", "mutig"] };

// Startblatt-Stärke 0…1 (nach der Chen-Formel)
export function preStrength([a, b]) {
  const ra = Math.max(rankOf(a), rankOf(b)), rb = Math.min(rankOf(a), rankOf(b));
  const base = r => r === 12 ? 10 : r === 11 ? 8 : r === 10 ? 7 : r === 9 ? 6 : (r + 2) / 2;
  let s = base(ra);
  if (ra === rb) s = Math.max(5, s * 2);
  else { const g = ra - rb - 1; if (suitOf(a) === suitOf(b)) s += 2; s -= [0, 1, 2, 4][g] ?? 5; if (g <= 1 && ra < 10) s += 1; }
  return Math.max(0, Math.min(1, (s + 1) / 21));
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

// Gewinnchance gegen die noch lebenden Gegner. tight je Gegner: Mindeststärke seines Startblatts (wer erhöht hat, hat eher etwas)
export function equity(v, { sims = 120, rnd = Math.random, tight = null } = {}) {
  const opp = []; for (let p = 0; p < v.n; p++) if (p !== v.me && !v.folded[p]) opp.push(p);
  if (!opp.length) return 1;
  const known = new Set([...v.hole, ...v.board]), rest = []; for (let c = 0; c < 52; c++) if (!known.has(c)) rest.push(c);
  const V = VARIANTS[v.variant]; let won = 0;
  for (let s = 0; s < sims; s++) {
    let at = 0; const take = () => { const j = at + Math.floor(rnd() * (rest.length - at)); [rest[at], rest[j]] = [rest[j], rest[at]]; return rest[at++]; };
    if (v.variant === "holdem") {
      const board = [...v.board], hands = [];
      for (const p of opp) { let h = [take(), take()]; const need = tight?.[p] || 0; for (let k = 0; k < 6 && need && preStrength(h) < need; k++) { at -= 2; h = [take(), take()]; } hands.push(h); }
      while (board.length < 5) board.push(take());
      const me = handValue([...v.hole, ...board]); let best = 0, same = 0;
      for (const h of hands) { const x = handValue([...h, ...board]); if (x > me) { best = 1; break; } if (x === me) same++; }
      if (!best) won += 1 / (1 + same);
    } else {
      // Draw: vor dem Tausch tauschen alle nach der üblichen Regel, danach nur noch vergleichen
      const swap = h => { const d = drawDiscards(h); return h.map(c => d.includes(c) ? take() : c); };
      const before = v.street === 0, me = handValue(before ? swap(v.hole) : v.hole); let best = 0, same = 0;
      for (const p of opp) { let h = []; for (let i = 0; i < V.hole; i++) h.push(take());
        const need = tight?.[p] || 0; for (let k = 0; k < 4 && need && handValue(h) < 13 ** 5 * (need > .4 ? 1 : 0) ; k++) { if (at + 10 > rest.length) break; h = h.map(() => take()); }
        if (at + 5 <= rest.length) h = swap(h);
        const x = handValue(h); if (x > me) { best = 1; break; } if (x === me) same++; }
      if (!best) won += 1 / (1 + same);
    }
  }
  return won / sims;
}

// Zug wählen. Liefert eine zulässige Aktion für engine/poker.js act()
export function botMove(v, styleKey = "solide", rnd = Math.random) {
  const L = v.legal, S = STYLES[styleKey] || STYLES.solide;
  if (!L) return null;
  if (L.draw) return { t: "draw", ids: drawDiscards(v.hole) };
  // Gegner, die erhöht oder mitbezahlt haben, bekommen bessere Startblätter unterstellt
  const tight = v.put.map((x, p) => v.folded[p] || p === v.me ? 0 : p === v.aggressor ? .42 : x > v.bb ? .3 : 0);
  const alive = v.folded.filter(f => !f).length, fair = 1 / alive;
  let eq = equity(v, { sims: S.sims, rnd, tight });
  eq = Math.max(0, Math.min(1, eq + (rnd() - .5) * 2 * S.err + S.loose * (1 - eq)));
  const pot = v.pot, call = L.call, odds = call ? call / (pot + call) : 0, stack = v.stacks[v.me], bet = v.bets[v.me];
  // Höhe einer Erhöhung: Anteil des Topfs (nach dem Mitgehen), auf glatte Vielfache des kleinen Blinds gerundet
  const size = k => { const unit = Math.max(1, Math.round(v.bb / 2)); let to = v.cur + Math.round((pot + call) * k / unit) * unit;
    if (v.street === 0 && v.variant === "holdem" && v.cur <= v.bb) to = Math.round(v.bb * (2.5 + rnd()));
    to = Math.max(L.minTo, Math.min(L.maxTo, to)); if (to - bet > stack * .7) to = L.maxTo; return to; };
  const raise = k => L.raise ? { t: "raise", to: size(k) } : L.check ? { t: "check" } : { t: "call" };
  const edge = eq - fair, strong = eq > .62 + .06 * Math.min(3, v.raises) || edge > .3 + .05 * v.raises, good = eq > fair * 1.25 + .05;
  if (L.check) {
    if (strong && rnd() < .55 + S.aggro * .5) return raise(.5 + rnd() * .5);
    if (good && rnd() < S.aggro) return raise(.4 + rnd() * .35);
    if (rnd() < S.bluff * (alive <= 3 ? 1.6 : .6)) return raise(.5);
    return { t: "check" };
  }
  if (strong && v.raises < 4 && rnd() < .3 + S.aggro * .7) return raise(.6 + rnd() * .5);
  if (good && v.raises < 1 && rnd() < S.aggro * .5) return raise(.5);
  // Mitgehen, wenn die Chance den Preis deckt (kleiner Aufschlag für kommende Einsätze, größerer bei viel Geld)
  const risk = call / Math.max(1, stack), need = odds + .02 + .1 * risk;
  if (eq >= need) return { t: "call" };
  if (v.raises < 2 && call <= v.bb * 3 && rnd() < S.bluff * .5) return raise(.7);
  return { t: "fold" };
}
