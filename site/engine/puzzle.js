// Rätsel „Letzter Zug“: Lege alle Karten in EINEM Zug ab. Läuft auf der echten Spiel-Engine (game.js) – dieselben Regeln wie am Tisch.
// Der Zug geht nur weiter, wenn eine Karte ihn zu dir zurückbringt (im Zweikampf: Aussetzen, Richtungswechsel, +2, ehrliche +4 …).
// Gegner prüfen jede +4. „Letzte!“ wird im Rätsel automatisch gerufen. Ein Löser (solve) prüft jedes Rätsel und liefert Tipps.
import { newGame, apply, legal, topCard } from "./game.js";
import { isWild } from "./cards.js";

const COL = { r: 0, y: 1, g: 2, b: 3 };
const KIND = { S: "skip", R: "rev", "+2": "d2", C: "clear", SS: "dskip" };
const WILD = { W: "w", W4: "w4", W6: "w6", WR4: "wr4", WR6: "wr6", WC: "wclear" };
// Kurzschrift: r5 = Rot 5 · gS Grün Aussetzen · bR Blau Richtungswechsel · y+2 · rC Rot-Farbräumer · gSS Doppel-Aussetzen
// rDg = Doppelräumer Rot/Grün · W Joker · W4 · W6 · WR4 Wende +4 · WC Joker-Räumer
export function parseCard(t) {
  if (WILD[t]) return { k: WILD[t], c: -1 };
  const c = COL[t[0]], rest = t.slice(1);
  if (c === undefined) throw new Error("Farbe? " + t);
  if (/^\d$/.test(rest)) return { k: "n", c, v: +rest };
  if (/^D[rygb]$/.test(rest)) return { k: "dclear", c, c2: COL[rest[1]] };
  if (KIND[rest]) return { k: KIND[rest], c };
  throw new Error("Karte? " + t);
}
const same = (x, y) => x.k === y.k && x.c === y.c && (x.k !== "n" || x.v === y.v) && (x.k !== "dclear" || x.c2 === y.c2);

// Tisch aufbauen: du (Sitz 0) bist dran, Gegner haben pz.opp Karten (verdeckt, spielen keine Rolle, solange du dran bleibst)
export function buildPuzzle(pz) {
  const n = pz.opp.length + 1;
  const players = [{ name: "Du", bot: false }, ...pz.opp.map((_, i) => ({ name: "B" + i, bot: "mittel" }))];
  const { s } = newGame({ mode: "raetsel", deck: pz.deck || "basis", extras: pz.extras || [], rules: pz.rules || {}, players }, "7".repeat(64));
  const used = new Set(), take = spec => { const c = s.cards.find(x => !used.has(x.id) && same(x, spec)); if (!c) throw new Error("nicht im Deck: " + JSON.stringify(spec)); used.add(c.id); return c.id; };
  const mine = pz.hand.map(t => take(parseCard(t))), top = take(parseCard(pz.top));
  // Gegnerkarten: Zahlen einer Farbe, die du nicht brauchst (sie werden nie gelegt)
  const filler = () => { const c = s.cards.find(x => !used.has(x.id) && x.k === "n"); used.add(c.id); return c.id; };
  s.hands = [mine, ...pz.opp.map(k => Array.from({ length: k }, filler))];
  s.discard = [top];
  s.draw = s.cards.map(c => c.id).filter(id => !used.has(id));
  s.color = pz.color ?? topCard(s).c; s.cur = 0; s.dir = 1; s.pend = null; s.stack = null; s.lastOpen = null; s.turn = 1;
  s.armed = s.armed.map(() => false); s.miss = s.miss.map(() => 0); s.log = [];
  return s;
}

// Nach deiner Karte: Gegner-Abfragen auflösen (+4 wird immer geprüft, sonst wird gezogen). Ergebnis:
// "won" alle Karten weg · "go" du bist weiter dran · "lost" der Zug ist weg (why: "turn" | "challenge")
export function settle(s, before) {
  for (let i = 0; i < 20; i++) {
    if (s.hands[0].length === 0 || (s.finished && s.winner === 0)) return { st: "won" };
    if (s.finished) return { st: "lost", why: "turn" };
    const pd = s.pend;
    if (pd && pd.p !== 0) {
      if (pd.type === "stack") { apply(s, pd.canChallenge ? { t: "challenge", p: pd.p } : { t: "draw", p: pd.p }); continue; }
      return { st: "lost", why: "turn" };
    }
    if (s.hands[0].length > before) return { st: "lost", why: "challenge" };
    if (pd && pd.p === 0) return { st: "go" };
    return s.cur === 0 ? { st: "go" } : { st: "lost", why: "turn" };
  }
  return { st: "lost", why: "turn" };
}
// Eine Karte legen (color bei Jokern gleich mitgeben)
export function puzzleAct(s, a) {
  if (s.cur !== 0 || s.pend || !legal(s, 0).some(x => x.t === "play" && x.id === a.id)) return { st: "bad" };
  const before = s.hands[0].length;
  if (before === 2 && legal(s, 0).some(x => x.t === "call")) apply(s, { t: "call", p: 0 });
  apply(s, { t: "play", p: 0, id: a.id, ...(a.color != null ? { color: a.color } : {}) });
  return settle(s, before - 1);
}
const sig = (cards, a) => { const c = cards[a.id]; return `${c.k}:${c.c}:${c.v ?? ""}:${c.c2 ?? ""}` + (a.color != null ? ">" + a.color : ""); };
// Mögliche Züge: jede passende Karte (gleiche Karten nur einmal), Joker mit jeder Farbe
export function moves(s) {
  const out = [], seen = new Set();
  for (const a of legal(s, 0)) {
    if (a.t !== "play") continue;
    const c = s.cards[a.id], key = sig(s.cards, { id: a.id });
    if (seen.has(key)) continue; seen.add(key);
    if (isWild(c)) for (let col = 0; col < 4; col++) out.push({ id: a.id, color: col, key: key + ">" + col });
    else out.push({ id: a.id, key });
  }
  return out;
}
// Alle Lösungen (als Zugfolgen) und wie viele Wege in eine Sackgasse führen
export function solve(pz, limit = 200) {
  const sols = []; let dead = 0;
  const rec = path => {
    if (sols.length >= limit) return;
    const s = buildPuzzle(pz);
    for (const a of path) puzzleAct(s, a);
    const ms = moves(s);
    if (!ms.length) { dead++; return; }
    for (const m of ms) {
      if (sols.length >= limit) return;
      const t = buildPuzzle(pz); for (const a of path) puzzleAct(t, a);
      const r = puzzleAct(t, m);
      if (r.st === "won") sols.push([...path, m]);
      else if (r.st === "go") rec([...path, m]);
      else dead++;
    }
  };
  rec([]);
  return { sols, dead };
}
// Tipp: nächster Zug einer Lösung, die zum bisherigen Weg passt – als Karte aus deiner jetzigen Hand (null = nicht mehr lösbar)
export function hint(pz, path) {
  const s = buildPuzzle(pz); for (const a of path) puzzleAct(s, a);
  const want = path.map(a => sig(s.cards, a));
  const sol = solve(pz, 500).sols.find(x => x.length > path.length && want.every((k, i) => sig(s.cards, x[i]) === k));
  if (!sol) return null;
  const m = sol[path.length], k = sig(s.cards, { id: m.id }), id = s.hands[0].find(h => sig(s.cards, { id: h }) === k);
  return id == null ? null : { id, color: m.color };
}

// Die Rätsel: je Kapitel gleiche Tischregeln; innerhalb des Kapitels steigend. Erzeugt mit Zufallshänden + Löser,
// ausgewählt nach „genau ein bis zwei Wege, viele Sackgassen“ (tools/puzzle.test.mjs prüft jedes auf Lösbarkeit).
export const CHAPTERS = [
  { key: "zwei", name: "Zweikampf", help: "Zu zweit bringen Aussetzen, Richtungswechsel und +2 den Zug zu dir zurück. Zahlen und Joker geben ihn ab – also erst zum Schluss.",
    opp: [5], deck: "basis", extras: [], list: [
      { hand: ["rS", "r3"], top: "r5" },
      { hand: ["y7", "yS", "gS", "gR"], top: "g0" },
      { hand: ["b+2", "r+2", "r6", "g+2"], top: "g3" },
      { hand: ["r+2", "rS", "y+2", "W"], top: "r4" },
      { hand: ["yS", "bS", "gS", "gR", "b+2"], top: "g0" },
      { hand: ["yR", "y+2", "W", "yR", "g+2"], top: "y5" },
    ] },
  { key: "vier", name: "Ehrliche +4", help: "+4 nur, wenn du keine Karte der liegenden Farbe hast – der Gegner prüft jede +4. Ehrlich gelegt, zieht er 6 und du bist wieder dran.",
    opp: [6], deck: "basis", extras: [], list: [
      { hand: ["W4", "y+2", "y3", "rS"], top: "r5" },
      { hand: ["W4", "bS", "g5", "W4", "y+2"], top: "y7" },
      { hand: ["W4", "r4", "rS", "b+2", "W4"], top: "y8" },
      { hand: ["W4", "y+2", "gS", "yS", "r0", "r+2"], top: "r2" },
      { hand: ["W4", "rS", "W4", "bS", "gR", "r5"], top: "r7" },
    ] },
  { key: "raeum", name: "Räumer", help: "Der Farbräumer wirft alle deiner Karten seiner Farbe mit ab. Danach ist der Gegner dran – außer du hast gewonnen.",
    opp: [6], deck: "doppel", extras: ["clear"], list: [
      { hand: ["bC", "bS", "bC", "W4", "yS", "rS"], top: "b8" },
      { hand: ["yC", "W4", "gS", "yS", "y3", "bR", "y4"], top: "b7" },
      { hand: ["yC", "W4", "gR", "yR", "gS", "bR"], top: "r5" },
      { hand: ["rC", "W4", "W4", "yR", "rS", "bS"], top: "g0" },
      { hand: ["rC", "bR", "y+2", "W4", "gR", "r9", "gR", "yR"], top: "b4" },
    ] },
  { key: "drei", name: "Zu dritt", help: "Zu dritt geben Aussetzen, Richtungswechsel und +2 den Zug ab. Nur das Doppel-Aussetzen überspringt beide Gegner.",
    opp: [5, 5], deck: "doppel", extras: ["dskip"], list: [
      { hand: ["gSS", "g7", "gSS", "bSS"], top: "g2" },
      { hand: ["ySS", "ySS", "bSS", "yR"], top: "y8" },
      { hand: ["bSS", "bSS", "rSS", "ySS", "yS"], top: "r9" },
      { hand: ["gSS", "rR", "ySS", "bSS", "rSS"], top: "g7" },
    ] },
  { key: "meister", name: "Meister", help: "Alles gemischt: Joker +6, Joker-Räumer, Doppelräumer. Gegner prüfen jede +4.",
    opp: [7], deck: "doppel", extras: ["clear", "wclear", "dclear", "w6"], list: [
      { hand: ["gR", "yS", "b8", "rR", "W6", "bC", "WC"], top: "r9" },
      { hand: ["y+2", "bS", "bS", "gR", "g9", "W6", "g3", "WC"], top: "b8" },
      { hand: ["yDb", "y5", "W6", "rR", "b9", "bR", "b8", "b2", "rR"], top: "b7" },
      { hand: ["W6", "rR", "W4", "y4", "bR", "g+2", "rR"], top: "b9" },
      { hand: ["W6", "b+2", "rR", "rR", "b8", "yR", "gS", "gR"], top: "y2" },
    ] },
];
// flache Liste mit fester ID („zwei-1“ …) und vollständiger Tisch-Beschreibung
export const PUZZLES = CHAPTERS.flatMap(ch => ch.list.map((p, i) => ({ id: `${ch.key}-${i + 1}`, ch: ch.key, no: i + 1, opp: ch.opp, deck: ch.deck, extras: ch.extras, ...p })));
