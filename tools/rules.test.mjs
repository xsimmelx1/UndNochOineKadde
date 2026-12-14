// Einzeltests je Regel. Aufruf: node --test tools/
import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, apply, legal, canPlay, topCard } from "../site/engine/game.js";
import { buildDeck, DECKS } from "../site/engine/cards.js";
import { makeRng, commitment, gameSeed, sha256Hex } from "../site/engine/rng.js";

const SEED = "a".repeat(64);
const players = (n = 4) => Array.from({ length: n }, (_, i) => ({ name: "P" + i, bot: "mittel" }));
const find = (s, pred, not = []) => s.cards.find(c => pred(c) && !not.includes(c.id)).id;

// Tisch frei aufbauen: hands = Liste von Kartenbeschreibungen je Spieler, top = Startkarte
function setup({ deck = "basis", extras = [], rules = {}, teams = null, n = 4, hands, top, color, cur = 0 }) {
  const { s } = newGame({ deck, extras, rules, teams, players: players(n) }, SEED);
  const used = [];
  const take = pred => { const id = find(s, pred, used); used.push(id); return id; };
  const all = s.cards.map(c => c.id);
  s.hands = hands.map(h => h.map(take));
  s.discard = [take(top)];
  s.draw = all.filter(id => !used.includes(id));
  s.color = color ?? topCard(s).c; s.cur = cur; s.dir = 1; s.pend = null; s.stack = null; s.lastOpen = null;
  return s;
}
const N = (c, v) => x => x.k === "n" && x.c === c && x.v === v;
const K = (k, c) => x => x.k === k && (c === undefined || x.c === c);
const ids = (s, p) => s.hands[p].map(id => s.cards[id]);

test("Deckgrößen", () => {
  assert.equal(buildDeck("basis").length, 108);
  assert.equal(buildDeck("doppel", ["clear"]).length, 160);
  assert.equal(buildDeck("eskalation", ["wr4", "w6", "clear"]).length, 224);
  const b = buildDeck("basis");
  assert.equal(b.filter(c => c.k === "w4").length, 4);
  assert.equal(b.filter(c => c.k === "n" && c.v === 0).length, 4);
  assert.equal(b.filter(c => c.k === "n" && c.v === 5).length, 8);
});

test("Austeilen: 7 Karten, Startkarte ist eine Zahl, gleicher Seed = gleiches Spiel", () => {
  const cfg = { deck: "basis", players: players() };
  const a = newGame(cfg, SEED).s, b = newGame(cfg, SEED).s;
  assert.deepEqual(a.hands, b.hands);
  assert.ok(a.hands.every(h => h.length === 7));
  assert.equal(topCard(a).k, "n");
  assert.equal(a.cur, (a.dealer + 1) % 4);
});

test("Legen: Farbe oder Zahl passt, sonst nicht", () => {
  const s = setup({ hands: [[N(0, 5), N(1, 3), N(2, 9)], [N(3, 1)], [N(3, 2)], [N(3, 4)]], top: N(1, 5) });
  const [r5, g3, gr9] = ids(s, 0);
  assert.ok(canPlay(s, 0, r5));   // gleiche Zahl
  assert.ok(canPlay(s, 0, g3));   // gleiche Farbe
  assert.ok(!canPlay(s, 0, gr9));
});

test("Ziehen: eine Karte, passt sie, darf sie sofort gelegt werden", () => {
  const s = setup({ hands: [[N(2, 9), N(2, 8)], [N(3, 1)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  s.draw.push(find(s, N(0, 7), [...s.hands.flat(), ...s.discard]));
  apply(s, { t: "draw", p: 0 });
  assert.equal(s.hands[0].length, 3);
  assert.equal(s.pend.type, "drawn");
  apply(s, { t: "play", p: 0, id: s.pend.id });
  assert.equal(topCard(s).v, 7); assert.equal(s.cur, 1);
});

test("Zwangsspiel legt die gezogene Karte automatisch", () => {
  const s = setup({ rules: { force: true }, hands: [[N(2, 9), N(2, 8)], [N(3, 1)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  s.draw.push(find(s, N(0, 7), [...s.hands.flat(), ...s.discard]));
  apply(s, { t: "draw", p: 0 });
  assert.equal(s.hands[0].length, 2); assert.equal(topCard(s).v, 7);
});

test("Aussetzen, Richtungswechsel, +2 ohne Stapeln", () => {
  let s = setup({ hands: [[K("skip", 0), N(1, 1)], [N(3, 1)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0] }); assert.equal(s.cur, 2);
  s = setup({ hands: [[K("rev", 0), N(1, 1)], [N(3, 1)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0] }); assert.equal(s.cur, 3); assert.equal(s.dir, -1);
  s = setup({ hands: [[K("d2", 0), N(1, 1)], [N(3, 1)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0] }); assert.equal(s.hands[1].length, 3); assert.equal(s.cur, 2);
});

test("Richtungswechsel zu zweit wirkt wie Aussetzen", () => {
  const s = setup({ n: 2, hands: [[K("rev", 0), N(1, 1)], [N(3, 1)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0] }); assert.equal(s.cur, 0);
});

test("+4-Prüfung: unerlaubt gelegt → Leger zieht 4, Prüfer ist dran", () => {
  const s = setup({ hands: [[K("w4"), N(0, 1), N(2, 2)], [N(3, 1), N(3, 3)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0], color: 1 });
  assert.equal(s.cur, 1); assert.ok(s.pend.canChallenge);
  apply(s, { t: "challenge", p: 1 });
  assert.equal(s.hands[0].length, 6); assert.equal(s.hands[1].length, 2); assert.equal(s.cur, 1); assert.equal(s.pend, null);
});

test("+4-Prüfung: erlaubt gelegt → Prüfer zieht 6 und setzt aus", () => {
  const s = setup({ hands: [[K("w4"), N(2, 1), N(2, 2)], [N(3, 1), N(3, 3)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0], color: 1 });
  apply(s, { t: "challenge", p: 1 });
  assert.equal(s.hands[1].length, 8); assert.equal(s.hands[0].length, 2); assert.equal(s.cur, 2);
});

test("+4-Prüfung: Frage kennt die Farbe davor, Ergebnis nennt nur Treffer und Farbe (Hand bleibt verdeckt)", () => {
  const s = setup({ hands: [[K("w4"), N(0, 1), N(2, 2)], [N(3, 1), N(3, 3)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0] });                // erst Karte, dann Farbe (wie in der App)
  apply(s, { t: "color", p: 0, color: 1 });
  assert.equal(s.pend.prevColor, 0); assert.equal(s.pend.from, 0);
  const ev = apply(s, { t: "challenge", p: 1 }).find(e => e.e === "challenge");
  assert.equal(ev.ok, true); assert.equal(ev.color, 0); assert.equal(ev.hand, undefined);
});

test("+4 ohne Prüfung: Opfer zieht 4 und setzt aus", () => {
  const s = setup({ hands: [[K("w4"), N(2, 1), N(2, 2)], [N(3, 1)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0], color: 1 });
  apply(s, { t: "draw", p: 1 });
  assert.equal(s.hands[1].length, 5); assert.equal(s.cur, 2);
});

test("+2 auf +2 immer (stack2): ohne Stapeln-Regel nur +2 auf reinen +2-Stapel; alte Partien ohne stack2 unverändert", () => {
  const s = setup({ rules: { stack2: true }, hands: [[K("d2", 0), N(0, 1)], [K("d2", 1), K("w4"), N(3, 3)], [K("d2", 2), N(2, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0] });
  assert.equal(s.cur, 1, "nach +2 ist der Nächste dran (darf weitergeben)"); assert.equal(s.stack.amount, 2);
  const [d2b, w4b] = s.hands[1];
  assert.ok(canPlay(s, 1, s.cards[d2b]), "+2 auf +2");
  assert.ok(!canPlay(s, 1, s.cards[w4b]), "+4 auf +2 nur mit Stapeln-Regel");
  apply(s, { t: "play", p: 1, id: d2b });
  assert.equal(s.stack.amount, 4);
  apply(s, { t: "play", p: 2, id: s.hands[2][0] });
  assert.equal(s.stack.amount, 6);
  apply(s, { t: "draw", p: 3 });
  assert.equal(s.hands[3].length, 7); assert.equal(s.stack, null);
  // +2 auf ein +4 (ohne Stapeln-Regel) bleibt verboten
  const t = setup({ rules: { stack2: true }, hands: [[K("w4"), N(0, 1)], [K("d2", 1), N(3, 3)], [N(2, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(t, { t: "play", p: 0, id: t.hands[0][0], color: 1 });
  assert.equal(t.stack?.amount, 4, "+4 liegt als Stapel (prüfbar)"); assert.equal(t.color, 1);
  assert.ok(!canPlay(t, 1, t.cards[t.hands[1][0]]), "+2 auf +4 nur mit Stapeln-Regel");
  // alte Konfiguration ohne stack2: +2 trifft sofort (kein Weitergeben)
  const o = setup({ hands: [[K("d2", 0), N(0, 1)], [K("d2", 1), N(3, 3)], [N(2, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(o, { t: "play", p: 0, id: o.hands[0][0] });
  assert.equal(o.hands[1].length, 4); assert.equal(o.cur, 2); assert.equal(o.stack, null);
});

test("Stapeln: +2 auf +2, +4 auf +2 auch mit eigenem +2, +2 auf +4 nur in der Wunschfarbe", () => {
  const s = setup({ rules: { stack: true }, hands: [[K("d2", 0), N(0, 1)], [K("d2", 1), K("w4"), N(3, 3)], [K("d2", 2), N(2, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0] });
  const [d2b, w4b] = s.hands[1];
  assert.ok(canPlay(s, 1, s.cards[d2b]));
  assert.ok(canPlay(s, 1, s.cards[w4b]), "+4 auf +2 erlaubt, auch wenn man ein +2 hat");
  apply(s, { t: "play", p: 1, id: d2b });
  assert.equal(s.stack.amount, 4);
  apply(s, { t: "play", p: 2, id: s.hands[2][0] });
  apply(s, { t: "draw", p: 3 });
  assert.equal(s.hands[3].length, 7); assert.equal(s.cur, 0);

  const t = setup({ rules: { stack: true }, hands: [[K("w4"), N(0, 1)], [K("d2", 1), K("d2", 2), N(3, 3)], [N(2, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(t, { t: "play", p: 0, id: t.hands[0][0], color: 1 });
  assert.equal(t.stack?.amount, 4, "+4 liegt als Stapel (prüfbar)"); assert.equal(t.color, 1);
  assert.ok(canPlay(t, 1, t.cards[t.hands[1][0]]), "+2 in der Wunschfarbe auf +4 erlaubt");
  assert.ok(!canPlay(t, 1, t.cards[t.hands[1][1]]), "+2 in anderer Farbe auf +4 verboten");
});

test("Stapeln: +4 auf +2 erlaubt, wenn kein +2 auf der Hand", () => {
  const s = setup({ rules: { stack: true }, hands: [[K("d2", 0), N(0, 1)], [K("w4"), N(3, 3)], [N(2, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0] });
  assert.ok(canPlay(s, 1, s.cards[s.hands[1][0]]));
  apply(s, { t: "play", p: 1, id: s.hands[1][0], color: 2 });
  assert.equal(s.stack.amount, 6);
  assert.ok(!s.pend.canChallenge, "gestapeltes +4 ist nicht prüfbar");
});

test("Letzte!: vergessen und erwischt → 2 Karten; gerufen → sicher", () => {
  let s = setup({ hands: [[N(0, 1), N(0, 2)], [N(3, 1)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0] });
  assert.deepEqual(s.lastOpen, { p: 0 });
  apply(s, { t: "catch", p: 2 });
  assert.equal(s.hands[0].length, 3); assert.equal(s.stats[0].caught, 1);

  s = setup({ hands: [[N(0, 1), N(0, 2)], [N(3, 1)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "call", p: 0 });
  apply(s, { t: "play", p: 0, id: s.hands[0][0] });
  assert.equal(s.lastOpen, null);
  assert.ok(!legal(s, 2).some(a => a.t === "catch"));

  s = setup({ hands: [[N(0, 1), N(0, 2)], [N(3, 1)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0] });
  apply(s, { t: "call", p: 0 });                                    // nachträglich gerufen, bevor jemand erwischt
  assert.equal(s.lastOpen, null);
});

test("Letzte!: Ruf-Fenster schließt, sobald der Nächste spielt", () => {
  const s = setup({ hands: [[N(0, 1), N(0, 2)], [N(0, 3), N(0, 4)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0] });
  apply(s, { t: "play", p: 1, id: s.hands[1][0] });
  assert.ok(s.lastOpen?.p !== 0);
});

test("Gewinnen: letzte Karte → Ende, Rangliste nach Handpunkten", () => {
  const s = setup({ hands: [[N(0, 1)], [N(3, 9), K("w")], [N(3, 2)], [N(3, 4), N(2, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0] });
  assert.ok(s.finished); assert.equal(s.winner, 0);
  assert.deepEqual(s.ranking, [0, 2, 3, 1]);                       // 2 Pkt, 8 Pkt, 59 Pkt
});

test("Letzte Karte +2: Nächster zieht trotzdem", () => {
  const s = setup({ hands: [[K("d2", 0)], [N(3, 9)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0] });
  assert.ok(s.finished); assert.equal(s.hands[1].length, 3);
});

test("0-7: Bei 0 wandern alle Hände weiter, bei 7 Tausch mit Ziel", () => {
  let s = setup({ rules: { sevenZero: true }, hands: [[N(0, 0), N(1, 1)], [N(3, 1), N(3, 2)], [N(2, 2), N(2, 3), N(2, 4)], [N(3, 4)]], top: N(0, 5) });
  const before = s.hands.map(h => [...h]);
  apply(s, { t: "play", p: 0, id: s.hands[0][0] });
  assert.deepEqual(s.hands[1], [before[0][1]]);                    // Hand von 0 geht an 1 (Richtung 1)
  assert.deepEqual(s.hands[0], before[3]);
  s = setup({ rules: { sevenZero: true }, hands: [[N(0, 7), N(1, 1)], [N(3, 1), N(3, 2)], [N(2, 2), N(2, 3), N(2, 4)], [N(3, 4)]], top: N(0, 5) });
  const h2 = [...s.hands[2]];
  apply(s, { t: "play", p: 0, id: s.hands[0][0] });
  assert.equal(s.pend.type, "target");
  apply(s, { t: "target", p: 0, q: 2 });
  assert.deepEqual(s.hands[0], h2); assert.equal(s.hands[2].length, 1); assert.equal(s.cur, 1);
});

test("Farbräumer legt alle Karten der Farbe mit ab", () => {
  const s = setup({ extras: ["clear"], hands: [[K("clear", 0), N(0, 1), N(0, 2), N(1, 3)], [N(3, 1)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0] });
  assert.equal(s.hands[0].length, 1); assert.equal(topCard(s).k, "clear");
});

test("Falle: nächster Zieher bekommt 3 extra", () => {
  const s = setup({ deck: "doppel", extras: ["trick"], hands: [[K("trick"), N(1, 1)], [N(3, 1)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0], color: 2 });
  apply(s, { t: "draw", p: 1 });
  assert.equal(s.hands[1].length, 1 + 4); assert.equal(s.trick, 0);
});

test("Konter: Richtung dreht sich, Leger zieht den Stapel, weiter hinter ihm", () => {
  const s = setup({ deck: "doppel", extras: ["punch"], rules: { stack: true }, hands: [[K("d2", 0), N(0, 1)], [K("punch"), N(3, 3)], [N(2, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0] });
  apply(s, { t: "play", p: 1, id: s.hands[1][0], color: 3 });
  assert.equal(s.hands[0].length, 3); assert.equal(s.stack, null); assert.equal(s.dir, -1); assert.equal(s.cur, 3);
});

test("Konter: Leger mit eigenem Konter darf zurückkontern, sonst nur ziehen", () => {
  const s = setup({ deck: "doppel", extras: ["punch"], rules: { stack: true }, hands: [[K("d2", 0), K("punch"), K("d2", 2), N(0, 1)], [K("punch"), N(3, 3)], [N(2, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0] });
  apply(s, { t: "play", p: 1, id: s.hands[1][0], color: 3 });
  assert.equal(s.cur, 0); assert.equal(s.stack.amount, 2); assert.equal(s.pend.type, "stack"); assert.equal(s.pend.canChallenge, false);
  const plays = legal(s, 0).filter(a => a.t === "play").map(a => s.cards[a.id].k);
  assert.deepEqual(plays, ["punch"]);                                // kein +2 auf den zurückgeprallten Stapel
  apply(s, { t: "play", p: 0, id: s.hands[0].find(id => s.cards[id].k === "punch"), color: 1 });
  assert.equal(s.dir, 1); assert.equal(s.hands[1].length, 1 + 2); assert.equal(s.cur, 2);
});

test("Stapeln in jeder Höhe: Wende +4 und +6 auf +4, +4 auf Wende +4", () => {
  const s = setup({ deck: "doppel", extras: ["wr4", "w6"], rules: { stack: true }, hands: [[K("w4"), N(0, 1)], [K("wr4"), K("w6"), N(3, 3)], [K("w4"), N(2, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0], color: 3 });
  const plays = legal(s, 1).filter(a => a.t === "play").map(a => s.cards[a.id].k);
  assert.deepEqual(plays, ["wr4", "w6"]);                            // freie Wahl
  apply(s, { t: "play", p: 1, id: s.hands[1][0], color: 3 });
  assert.equal(s.cur, 0);                                            // Wende +4 dreht: zurück zu Spieler 0
  assert.equal(canPlay(s, 0, s.cards[s.hands[0][0]]), false);        // dort liegt nur noch eine Zahl
  const s2 = setup({ deck: "doppel", extras: ["wr4"], rules: { stack: true }, hands: [[K("wr4"), N(0, 1)], [K("w4"), N(3, 3)], [N(2, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s2, { t: "play", p: 0, id: s2.hands[0][0], color: 3 });
  assert.equal(s2.cur, 3); assert.equal(canPlay(s2, 3, s2.cards[s2.hands[3][0]]), false);
  s2.hands[3].push(s2.hands[1].shift());                             // +4 in die Hand des Opfers
  assert.equal(canPlay(s2, 3, s2.cards[s2.hands[3][1]]), true);      // +4 auf Wende +4 erlaubt
});

test("Ruf nur mit 2 Karten, von denen eine passt", () => {
  const s = setup({ hands: [[N(1, 1), N(2, 2)], [N(3, 1)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  assert.equal(legal(s, 0).some(a => a.t === "call"), false);
  const s2 = setup({ hands: [[N(0, 1), N(2, 2)], [N(3, 1)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  assert.equal(legal(s2, 0).some(a => a.t === "call"), true);
});

test("Gezogene Karte auf 1 Karte gelegt: Ruf gilt automatisch", () => {
  const s = setup({ hands: [[N(2, 2)], [N(3, 1), N(3, 2)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  const red = s.draw.find(id => s.cards[id].k === "n" && s.cards[id].c === 0);
  s.draw = s.draw.filter(id => id !== red); s.draw.push(red);        // oben liegt eine passende Karte
  apply(s, { t: "draw", p: 0 });
  assert.equal(s.pend.type, "drawn");
  const ev = apply(s, { t: "play", p: 0, id: red });
  assert.ok(ev.some(e => e.e === "called" && e.p === 0)); assert.equal(s.lastOpen, null);
});

test("Handtausch auf 1 Karte: Ruf gilt automatisch", () => {
  const s = setup({ rules: { sevenZero: true }, hands: [[N(0, 7), N(1, 1), N(2, 2)], [N(3, 1)], [N(3, 2), N(3, 3)], [N(3, 4), N(3, 5)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0] });
  const ev = apply(s, { t: "target", p: 0, q: 1 });
  assert.equal(s.hands[0].length, 1); assert.ok(ev.some(e => e.e === "called" && e.p === 0)); assert.equal(s.lastOpen, null);
});

test("Falle greift nicht bei der Ruf-Strafe", () => {
  const s = setup({ deck: "doppel", extras: ["trick"], hands: [[K("trick"), N(0, 1), N(0, 2)], [N(3, 1), N(3, 2)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0], color: 0 });       // Falle liegt, Spieler 0 hat 2 Karten
  apply(s, { t: "draw", p: 1 }); if (s.pend?.type === "drawn") apply(s, { t: "keep", p: 1 });
  assert.equal(s.hands[1].length, 2 + 1 + 3); assert.equal(s.trick, 0);
  s.trick = 1; s.lastOpen = { p: 2 };
  apply(s, { t: "catch", p: 3 });
  assert.equal(s.hands[2].length, 1 + 2); assert.equal(s.trick, 1);
});

test("Stapel leer: Partie endet, Wertung nach Handpunkten", () => {
  const s = setup({ hands: [[N(1, 1), N(1, 2)], [N(3, 1)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  s.draw = []; s.discard = [s.discard[0]];
  apply(s, { t: "draw", p: 0 });
  assert.equal(s.finished, true); assert.equal(s.endReason, "deck"); assert.equal(s.winner, -1);
  assert.deepEqual(s.ranking, [1, 2, 0, 3]);
});

test("Zündschnur: nach 5–7 Zügen 2 Karten für den, der dran ist", () => {
  const s = setup({ deck: "doppel", extras: ["fuse"], hands: [[K("fuse", 0), N(0, 1)], [N(1, 2), N(1, 3), N(1, 4)], [N(2, 2), N(2, 3), N(2, 4)], [N(3, 2), N(3, 3), N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0] });
  const left = s.fuses[0].left; assert.ok(left >= 4 && left <= 6);   // erster Tick schon passiert
  const total = () => s.hands.reduce((a, h) => a + h.length, 0);
  const t0 = total(); let popped = false;
  for (let i = 0; i < 8 && !popped; i++) { const p = s.cur; const before = s.hands[p].length; apply(s, { t: "draw", p }); if (s.pend?.type === "drawn") apply(s, { t: "keep", p }); if (!s.fuses.length) popped = true; }
  assert.ok(popped, "Zündschnur ist explodiert");
  assert.ok(total() >= t0 + 2);
});

test("Farbdruck: kann der Nächste nicht, bist du nochmal dran", () => {
  const s = setup({ deck: "doppel", extras: ["press"], hands: [[K("press"), N(1, 1), N(1, 2)], [N(3, 1)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0], color: 1 });
  assert.equal(s.cur, 0);
});

test("Joker-Räumer legt alle Karten der gewählten Farbe ab", () => {
  const s = setup({ deck: "doppel", extras: ["wclear"], hands: [[K("wclear"), N(2, 1), N(2, 2), N(1, 1)], [N(3, 1)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0], color: 2 });
  assert.equal(s.hands[0].length, 1);
});

test("Wende +4: Richtung dreht, der vorherige Spieler zieht und setzt aus", () => {
  let s = setup({ deck: "doppel", extras: ["wr4"], hands: [[K("wr4"), N(1, 1)], [N(3, 1)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0], color: 1 });
  assert.equal(s.dir, -1); assert.equal(s.hands[3].length, 5); assert.equal(s.cur, 2);
  s = setup({ deck: "doppel", extras: ["wr4"], rules: { stack: true }, hands: [[K("wr4"), N(1, 1)], [N(3, 1)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0], color: 1 });
  assert.equal(s.cur, 3); assert.equal(s.pend.type, "stack");
  apply(s, { t: "draw", p: 3 }); assert.equal(s.hands[3].length, 5); assert.equal(s.cur, 2);
});

test("Tausch-Joker und Halbe-Hand (Überleben-Deck)", () => {
  let s = setup({ deck: "ueberleben", hands: [[K("swap"), N(1, 1)], [N(3, 1), N(3, 2), N(3, 3)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0], color: 1, q: 1 });
  assert.equal(s.hands[0].length, 3); assert.equal(s.hands[1].length, 1);
  s = setup({ deck: "ueberleben", hands: [[K("half"), N(1, 1), N(1, 2), N(1, 3), N(1, 4)], [N(3, 1)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0], color: 1 });
  assert.equal(s.pend.type, "give"); assert.equal(s.pend.n, 2);
  apply(s, { t: "give", p: 0, ids: null });
  assert.equal(s.hands[0].length, 2); assert.equal(s.hands[1].length + s.hands[2].length + s.hands[3].length, 5);
});

test("Überleben: ab 16 Karten ausgeschieden, letzter Übriger gewinnt", () => {
  const s = setup({ deck: "ueberleben", rules: { survival: true }, n: 2, hands: [[N(0, 1), N(0, 2)], Array(15).fill(0).map((_, i) => x => x.k === "n" && x.c === 3)], top: N(2, 5), color: 2, cur: 1 });
  apply(s, { t: "draw", p: 1 });
  assert.ok(s.out[1]); assert.ok(s.finished); assert.equal(s.winner, 0); assert.equal(s.endReason, "survivor");
});

test("Paartisch: Team des Siegers gewinnt", () => {
  const s = setup({ teams: "gegenueber", hands: [[N(3, 3)], [N(3, 1)], [N(0, 1)], [N(3, 4)]], top: N(0, 5), cur: 2 });
  apply(s, { t: "play", p: 2, id: s.hands[2][0] });
  assert.equal(s.winTeam, 0);
});

test("Reinwerfen: identische Karte außer der Reihe", () => {
  const s = setup({ rules: { jumpIn: true }, hands: [[N(1, 1)], [N(3, 1)], [N(0, 5), N(2, 2)], [N(3, 4)]], top: N(0, 5) });
  const j = legal(s, 2).find(a => a.t === "jump");
  assert.ok(j);
  apply(s, { t: "jump", p: 2, id: j.id });
  assert.equal(s.cur, 3);
});

test("Startauswahl: 3 Karten, 4 Runden, danach 7 Karten je Spieler", () => {
  const { s } = newGame({ deck: "doppel", extras: ["clear"], rules: { draft: true }, players: players() }, SEED);
  assert.ok(s.hands.every(h => h.length === 3));
  for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) { const p = s.pend.p; apply(s, { t: "pick", p, id: s.offer[0] }); }
  assert.ok(s.hands.every(h => h.length === 7)); assert.equal(s.offer.length, 0); assert.equal(topCard(s).k, "n");
});

test("Nachprüfbarer Zufall: Commitment und Nachrechnen", async () => {
  const server = "f".repeat(64), player = "mein-seed";
  const c = await commitment(server);
  assert.equal(c, await sha256Hex(server));
  const g1 = await gameSeed(server, player, 1), g2 = await gameSeed(server, player, 1);
  assert.equal(g1, g2); assert.notEqual(g1, await gameSeed(server, player, 2));
  const cfg = { deck: "basis", players: players() };
  assert.deepEqual(newGame(cfg, g1).s.initial.hands, newGame(cfg, g2).s.initial.hands);
});

test("Mischen ist gleichverteilt (Chi-Quadrat über Positionen)", () => {
  const n = 10, runs = 60000, cnt = Array.from({ length: n }, () => Array(n).fill(0));
  const rng = makeRng("0123456789abcdef0123456789abcdef");
  for (let r = 0; r < runs; r++) { const a = rng.shuffle([...Array(n).keys()]); a.forEach((v, i) => cnt[v][i]++); }
  const exp = runs / n; let chi = 0;
  for (const row of cnt) for (const o of row) chi += (o - exp) ** 2 / exp;
  // 81 Freiheitsgrade: 99,9-%-Grenze ≈ 125
  assert.ok(chi < 125, "chi² = " + chi.toFixed(1));
});

// ---------- Korrekturen aus der Gesamtprüfung (02.12.2026) ----------
test("Doppel-Aussetzen zu zweit: wieder selbst dran", () => {
  const s = setup({ deck: "doppel", extras: ["dskip"], n: 2, hands: [[K("dskip", 0), N(0, 3), N(0, 4)], [N(3, 1), N(3, 2)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0] });
  assert.equal(s.cur, 0);
});

test("Abgelehnte Eingabe schließt das Ruf-Fenster nicht", () => {
  const s = setup({ hands: [[N(0, 3), N(0, 4)], [N(3, 1), N(3, 2)], [N(3, 3)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0] });          // 1 Karte, nicht gerufen
  assert.deepEqual(s.lastOpen, { p: 0 });
  apply(s, { t: "play", p: 2, id: s.hands[2][0] });          // Spieler 2 ist nicht dran → abgelehnt
  assert.deepEqual(s.lastOpen, { p: 0 });
  apply(s, { t: "catch", p: 2 });
  assert.equal(s.hands[0].length, 3);
});

test("Ruf-Fenster läuft ab (protokolliert) – Nachspielen bleibt gleich", () => {
  const s = setup({ hands: [[N(0, 3), N(0, 4)], [N(3, 1), N(3, 2)], [N(3, 3)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0] });
  apply(s, { t: "lapse", p: 2 });                              // falscher Besitzer → nichts
  assert.deepEqual(s.lastOpen, { p: 0 });
  apply(s, { t: "lapse", p: 0 });
  assert.equal(s.lastOpen, null);
  assert.equal(s.log.at(-1).t, "lapse");
});

test("Tauschziel muss ein aktiver Gegner sein", () => {
  const s = setup({ rules: { sevenZero: true }, hands: [[N(0, 7), N(0, 4), N(1, 1)], [N(3, 1)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0] });
  assert.equal(s.pend.type, "target");
  for (const q of [-1, 0, 4, null, undefined, "1"]) { apply(s, { t: "target", p: 0, q }); assert.equal(s.pend?.type, "target"); }
  apply(s, { t: "target", p: 0, q: 2 });
  assert.equal(s.hands[0].length, 1);
  assert.equal(s.hands[2].length, 2);
});

// ---------- Korrekturen aus der zweiten Prüfung (02.12.2026) ----------
test("Joker-Räumer nach „Letzte!“-Ruf: kein Erwischen möglich", () => {
  const s = setup({ deck: "doppel", extras: ["wclear"], hands: [[K("wclear"), N(1, 1)], [N(3, 1), N(3, 2)], [N(3, 2), N(3, 3)], [N(3, 4), N(3, 5)]], top: N(0, 5) });
  apply(s, { t: "call", p: 0 });
  apply(s, { t: "play", p: 0, id: s.hands[0][0], color: 2 });
  assert.equal(s.lastOpen, null);
  apply(s, { t: "catch", p: 2 });
  assert.equal(s.hands[0].length, 1);
});

test("Joker-Räumer räumt auf 1 Karte ab: Fenster öffnet sich (ohne Ruf erwischbar)", () => {
  const s = setup({ deck: "doppel", extras: ["wclear"], hands: [[K("wclear"), N(2, 1), N(1, 1)], [N(3, 1), N(3, 2)], [N(3, 2), N(3, 3)], [N(3, 4), N(3, 5)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0], color: 2 });   // Grün gewählt → grüne 1 wird mitabgelegt
  assert.equal(s.hands[0].length, 1);
  assert.deepEqual(s.lastOpen, { p: 0 });
});

test("Reinwerfen: Ruf des übersprungenen Spielers verfällt", () => {
  const s = setup({ rules: { jumpIn: true }, hands: [[N(0, 1), N(2, 2)], [N(0, 7), N(0, 8)], [N(0, 5), N(0, 6), N(0, 3)], [N(0, 4), N(0, 2)]], top: N(0, 5) });
  apply(s, { t: "call", p: 0 });
  assert.equal(s.armed[0], true);
  apply(s, { t: "jump", p: 2, id: s.hands[2][0] });
  assert.equal(s.armed[0], false);
});

test("Stapeln: auf +2 darf auch ein +6, obwohl ein +2 auf der Hand ist", () => {
  const s = setup({ deck: "doppel", extras: ["w6"], rules: { stack: true }, hands: [[K("d2", 0), N(0, 1)], [K("d2", 1), K("w6"), N(3, 3)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0] });
  const plays = legal(s, 1).filter(a => a.t === "play").map(a => s.cards[a.id].k);
  assert.deepEqual(plays, ["d2", "w6"]);
});
test("Stapeln: +4 auf +6 (Wunsch aus dem Spiel)", () => {
  const s = setup({ deck: "doppel", extras: ["w6"], rules: { stack: true }, hands: [[K("w6"), N(0, 1)], [K("w4"), N(3, 3)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  apply(s, { t: "play", p: 0, id: s.hands[0][0], color: 2 });
  assert.ok(canPlay(s, 1, s.cards[s.hands[1][0]]));
  apply(s, { t: "play", p: 1, id: s.hands[1][0], color: 2 });
  assert.equal(s.stack.amount, 10);
});

test("Aufgeben im Überleben: Letzter, auch hinter Ausgeschiedenen", () => {
  const s = setup({ deck: "ueberleben", rules: { survival: true }, hands: [[N(0, 1), N(0, 2)], [N(3, 1)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  s.out[2] = true; s.outOrder.push(2);
  apply(s, { t: "resign", p: 0 });
  assert.equal(s.ranking.at(-1), 0);
  assert.equal(s.ranking.indexOf(2), 2);
});

test("Partie-Uhr: Zeitablauf wertet nach Handpunkten, nur mit matchTime", () => {
  const mk = () => setup({ hands: [[K("w")], [N(0, 9), N(1, 9)], [N(0, 1), N(0, 2)], [K("skip", 0)]], top: N(0, 5) });
  const s0 = mk();
  apply(s0, { t: "timeup" });
  assert.equal(s0.finished, false);                      // ohne Uhr wirkungslos
  const s = mk(); s.cfg = { ...s.cfg, matchTime: 180 };
  apply(s, { t: "timeup" });
  assert.equal(s.finished, true); assert.equal(s.endReason, "time"); assert.equal(s.winner, -1);
  assert.deepEqual(s.ranking, [2, 1, 3, 0]);             // 3 / 18 / 20 / 50 Punkte
});

test("Partie-Uhr: offener Zieh-Stapel wird vor der Wertung gezogen und zählt mit", () => {
  // Sitz 0 legt +2 auf Sitz 1 (der nur 1 Punkt hätte) – dann läuft die Zeit ab, bevor Sitz 1 zieht
  const s = setup({ rules: { stack2: true }, hands: [[K("d2", 0), N(1, 3)], [N(0, 1)], [N(2, 4), N(2, 5)], [N(3, 6), N(3, 7)]], top: N(0, 5) });
  s.cfg = { ...s.cfg, matchTime: 180 };
  apply(s, { t: "play", p: 0, id: s.hands[0][0] });
  assert.equal(s.stack?.amount, 2); assert.equal(s.cur, 1);
  const before = s.hands[1].length, ev = apply(s, { t: "timeup" });
  assert.equal(s.finished, true); assert.equal(s.endReason, "time");
  assert.equal(s.hands[1].length, before + 2, "die 2 Strafkarten liegen auf der Hand");
  assert.ok(ev.some(e => e.e === "draw" && e.p === 1 && e.ids.length === 2) && ev.at(-1).e === "end", "erst ziehen, dann Wertung");
  assert.equal(s.stack, null);
});

test("Partie-Uhr im Team: das bessere Teammitglied entscheidet", () => {
  const s = setup({ teams: "gegenueber", hands: [[K("w")], [N(0, 9), N(1, 9)], [N(0, 1)], [K("skip", 0)]], top: N(0, 5) });
  s.cfg = { ...s.cfg, matchTime: 180 };
  apply(s, { t: "timeup" });
  assert.equal(s.ranking[0], 2); assert.equal(s.winTeam, 0);   // Sitz 2 (1 Punkt) holt den Sieg für Team 0 trotz Sitz 0 mit 50
});

test("Partie-Uhr: Nachspielen mit timeup im Log ergibt dieselbe Wertung", () => {
  const cfg = { deck: "basis", extras: [], rules: {}, players: players(4), matchTime: 90, handSize: 5 };
  const { s } = newGame(cfg, SEED);
  assert.equal(s.hands[0].length, 5);
  for (let i = 0; i < 6 && !s.finished; i++) { const p = s.pend ? s.pend.p : s.cur; const a = legal(s, p).find(x => x.t === "draw" || x.t === "keep") || legal(s, p)[0]; apply(s, { ...a, p }); }
  apply(s, { t: "timeup" });
  const { s: r } = newGame(cfg, SEED);
  for (const a of s.log) apply(r, a);
  assert.equal(r.finished, true); assert.deepEqual(r.ranking, s.ranking);
});

test("Wutmodus ist entfernt: Wurf-Aktion wirkungslos, keine Wut im Zustand, Bots werfen nie – auch in Eskalation", async () => {
  const s = setup({ hands: [[N(0, 1), N(1, 2)], [N(3, 3)], [N(2, 2)], [N(3, 4)]], top: N(0, 5) });
  const before = JSON.stringify(s.hands);
  const ev = apply(s, { t: "rage", p: 0, q: 2, id: s.hands[0][1] });
  assert.ok(!ev.some(x => x.e === "rage" || x.e === "draw"), "kein Wurf, keine Strafkarten");
  assert.equal(JSON.stringify(s.hands), before); assert.equal(s.cur, 0);
  assert.ok(!("anger" in s) && !("lastBy" in s));
  const { buildConfig, MODES } = await import("../site/engine/modes.js");
  for (const k of Object.keys(MODES)) assert.ok(!("rage" in buildConfig(k)), k);
  const { playOut } = await import("../site/engine/runner.js");
  for (let g = 0; g < 30; g++) {
    const { s } = playOut(buildConfig("eskalation", { players: [0, 1, 2, 3].map(p => ({ name: "B" + p, bot: "1" })) }), String(g).padStart(64, "c"));
    assert.ok(!s.log.some(a => a.t === "rage"), "Bots werfen nicht");
  }
});

test("Öffentliches Gedächtnis: wer bei einer Farbe zieht, ist dafür markiert – bis er sie legt, Strafkarten bekommt oder tauscht", async () => {
  const { view } = await import("../site/engine/game.js");
  const s = setup({ hands: [[N(1, 1), N(1, 2)], [N(0, 3), N(2, 6)], [N(2, 2), N(2, 3)], [N(3, 4), N(3, 5)]], top: N(0, 5) });
  apply(s, { t: "draw", p: 0 });                                         // Rot liegt, Spieler 0 zieht
  if (s.pend?.type === "drawn") apply(s, { t: "keep", p: 0 });
  const bit = 1 << 0;
  assert.equal(!!(s.miss[0] & bit), !s.log.some(a => a.t === "keep"), "Zug-Ziehen bei Rot merkt sich Rot (außer er behält eine passende Karte)");
  assert.deepEqual(view(s, 2).miss, s.miss, "jeder sieht dasselbe Gedächtnis");
  // eigene Hand bleibt geheim: view zeigt nur Bitmasken, keine Karten
  assert.ok(view(s, 2).miss.every(x => typeof x === "number"));
  const t = setup({ hands: [[N(1, 1)], [N(0, 3), N(2, 6)], [N(2, 2), N(2, 3)], [N(3, 4), N(3, 5)]], top: N(0, 5) });
  t.miss[1] = 0b1111;
  apply(t, { t: "draw", p: 0 });                                         // irrelevant für 1
  t.cur = 1; t.pend = null; t.color = 0;
  apply(t, { t: "play", p: 1, id: t.hands[1].find(id => t.cards[id].c === 0) });
  assert.equal(t.miss[1] & 1, 0, "Rot gelegt → hatte Rot doch");
  assert.equal(t.miss[1] & 0b1110, 0b1110);
  const u = setup({ hands: [[K("d2", 0), N(1, 1)], [N(2, 3), N(2, 6)], [N(2, 2)], [N(3, 4)]], top: N(0, 5) });
  u.miss[1] = 0b0101;
  apply(u, { t: "play", p: 0, id: u.hands[0][0] });                      // +2 auf Spieler 1
  apply(u, { t: "draw", p: 1 });
  assert.equal(u.miss[1], 0, "Strafkarten: Gedächtnis gelöscht");
});

test("Bot-Stufen: alte Namen bleiben gültig, Stufe 1 = alt „leicht“, 4 = „mittel“, 7 = „stark“ (+ Gedächtnis)", async () => {
  const { STAGES, stageOf, stageName, levelName, LEVELS } = await import("../site/engine/bots.js");
  assert.equal(stageOf("leicht"), 1); assert.equal(stageOf("mittel"), 4); assert.equal(stageOf("stark"), 7);
  assert.equal(stageOf("3"), 3); assert.equal(stageOf(5), 5); assert.equal(stageOf("gemischt"), 4); assert.equal(stageOf("99"), 4); assert.equal(stageOf(undefined), 4);
  assert.equal(stageName("2"), "Locker"); assert.equal(levelName("stark"), "Profi (7)");
  for (const [k, v] of [["call", [.6, .85, .98]], ["catch", [.3, .6, .9]], ["challenge", [.08, .2, .3]]]) assert.deepEqual([STAGES[1][k], STAGES[4][k], STAGES[7][k]], v);
  assert.equal(LEVELS.mittel, STAGES[4]);
  const ks = Object.keys(STAGES).map(Number);
  assert.deepEqual(ks, [1, 2, 3, 4, 5, 6, 7]);
  for (let k = 2; k <= 7; k++) for (const f of ["call", "catch", "jump", "challenge"]) assert.ok(STAGES[k][f] >= STAGES[k - 1][f], `${f} steigt mit der Stufe`);
  for (let k = 2; k <= 7; k++) assert.ok(STAGES[k].rand <= STAGES[k - 1].rand);
});


test("Teams: den eigenen Partner nicht erwischen, Gegner schon", () => {
  // Partner (teams "gegenueber"): 0+2 gegen 1+3
  const mk = () => setup({ teams: "gegenueber", hands: [[N(0, 1), N(0, 2)], [N(3, 1)], [N(3, 2)], [N(3, 4)]], top: N(0, 5) });
  let s = mk(); apply(s, { t: "play", p: 0, id: s.hands[0][0] });
  assert.deepEqual(s.lastOpen, { p: 0 });
  assert.ok(!legal(s, 2).some(a => a.t === "catch"), "Partner darf nicht");
  apply(s, { t: "catch", p: 2 });
  assert.equal(s.hands[0].length, 1, "Partner-Erwischen wirkt nicht");
  assert.ok(legal(s, 1).some(a => a.t === "catch"), "Gegner darf");
  apply(s, { t: "catch", p: 1 });
  assert.equal(s.hands[0].length, 3);
});

test("Zwangsspiel: gezogene Karte wird automatisch gelegt – „Letzte!“ gilt dann wie beim freiwilligen Legen als gerufen", () => {
  const s = setup({ rules: { force: true }, hands: [[N(3, 5)], [N(1, 1), N(1, 2)], [N(1, 3), N(1, 4)], [N(1, 6), N(1, 8)]], top: N(0, 3) });
  const red7 = find(s, N(0, 7), [...s.hands.flat(), ...s.discard]);
  s.draw = s.draw.filter(id => id !== red7); s.draw.push(red7);           // oben auf dem Stapel: passt
  apply(s, { t: "draw", p: 0 });
  assert.equal(s.hands[0].length, 1); assert.equal(s.lastOpen, null);
  assert.ok(!legal(s, 1).some(a => a.t === "catch"));
});

test("Partie-Uhr während der Farbwahl: Konter lässt den Stapel zum Leger zurückprallen, +4 auf den Stapel trifft den Nächsten", () => {
  // Konter: Sitz 0 legt +2, Sitz 1 kontert (Farbe noch offen) – Zeit um: Sitz 0 zieht, nicht der Konterer
  const a = setup({ deck: "doppel", extras: ["punch"], rules: { stack: true }, hands: [[K("d2", 0), N(0, 1)], [K("punch"), N(3, 3)], [N(2, 2)], [N(3, 4)]], top: N(0, 5) });
  a.cfg = { ...a.cfg, matchTime: 180 };
  apply(a, { t: "play", p: 0, id: a.hands[0][0] });
  apply(a, { t: "play", p: 1, id: a.hands[1][0] });
  assert.equal(a.pend?.type, "color");
  const h0 = a.hands[0].length, h1 = a.hands[1].length;
  apply(a, { t: "timeup" });
  assert.equal(a.hands[0].length, h0 + 2); assert.equal(a.hands[1].length, h1);
  // +4 auf +2 (Farbe noch offen): der Nächste zieht 6, der Leger nichts
  const b = setup({ rules: { stack: true }, hands: [[K("d2", 0), N(0, 1)], [K("w4"), N(3, 3)], [N(2, 2)], [N(3, 4)]], top: N(0, 5) });
  b.cfg = { ...b.cfg, matchTime: 180 };
  apply(b, { t: "play", p: 0, id: b.hands[0][0] });
  apply(b, { t: "play", p: 1, id: b.hands[1][0] });
  assert.equal(b.pend?.type, "color");
  const g1 = b.hands[1].length, g2 = b.hands[2].length;
  apply(b, { t: "timeup" });
  assert.equal(b.hands[1].length, g1); assert.equal(b.hands[2].length, g2 + 6);
  assert.equal(b.finished, true);
});
