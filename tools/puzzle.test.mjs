// Rätsel (site/engine/puzzle.js): jedes lösbar, wenige Wege, Regeln wie am Tisch, Tipp führt zum Ziel
import { test } from "node:test";
import assert from "node:assert/strict";
import { PUZZLES, CHAPTERS, buildPuzzle, solve, puzzleAct, hint, moves, parseCard } from "../site/engine/puzzle.js";

test("Kurzschrift", () => {
  assert.deepEqual(parseCard("r5"), { k: "n", c: 0, v: 5 }); assert.deepEqual(parseCard("gSS"), { k: "dskip", c: 2 });
  assert.deepEqual(parseCard("yDb"), { k: "dclear", c: 1, c2: 3 }); assert.deepEqual(parseCard("WC"), { k: "wclear", c: -1 });
  assert.throws(() => parseCard("x5")); assert.throws(() => parseCard("rQ"));
});

test("Jedes Rätsel: baubar, lösbar, höchstens 4 Wege, eindeutige IDs", () => {
  assert.equal(new Set(PUZZLES.map(p => p.id)).size, PUZZLES.length);
  assert.equal(PUZZLES.length, CHAPTERS.reduce((a, c) => a + c.list.length, 0));
  for (const pz of PUZZLES) {
    const s = buildPuzzle(pz);
    assert.equal(s.hands[0].length, pz.hand.length, pz.id);
    assert.equal(s.cur, 0); assert.equal(s.hands.length, pz.opp.length + 1);
    const all = [...s.draw, ...s.discard, ...s.hands.flat()];
    assert.equal(new Set(all).size, s.cards.length, pz.id + ": jede Karte genau einmal");
    const r = solve(pz, 50);
    assert.ok(r.sols.length >= 1 && r.sols.length <= 4, `${pz.id}: ${r.sols.length} Lösungen`);
    assert.ok(r.dead >= 1, pz.id + ": es gibt Sackgassen");
    for (const sol of r.sols) assert.equal(sol.length <= pz.hand.length, true);
  }
});

test("Lösung nachspielen gewinnt; falscher Zug verliert; Tipp führt ans Ziel", () => {
  for (const pz of PUZZLES) {
    const { sols } = solve(pz, 5);
    const s = buildPuzzle(pz); let r;
    for (const a of sols[0]) r = puzzleAct(s, a);
    assert.equal(r.st, "won", pz.id);
    // nur mit Tipps spielen
    const t = buildPuzzle(pz), path = []; let st = "go";
    for (let i = 0; i < 12 && st === "go"; i++) { const h = hint(pz, path); assert.ok(h, pz.id + ": Tipp vorhanden"); st = puzzleAct(t, h).st; path.push(h); }
    assert.equal(st, "won", pz.id + ": Tipps führen zum Ziel");
  }
  // Zahl zuerst gibt den Zug ab
  const pz = PUZZLES[0], s = buildPuzzle(pz);
  const num = s.hands[0].find(id => s.cards[id].k === "n");
  assert.deepEqual(puzzleAct(s, { id: num }), { st: "lost", why: "turn" });
  assert.equal(puzzleAct(s, { id: s.hands[0][0] }).st, "bad", "nach dem Verlust geht kein Zug mehr");
});

test("Unehrliche +4 wird geprüft und kostet den Zug", () => {
  const pz = PUZZLES.find(p => p.id === "vier-1"), s = buildPuzzle(pz);
  const w4 = s.hands[0].find(id => s.cards[id].k === "w4");
  assert.deepEqual(puzzleAct(s, { id: w4, color: 1 }), { st: "lost", why: "challenge" });
  assert.equal(s.hands[0].length, 3 + 4);
  assert.ok(moves(buildPuzzle(pz)).length >= 3);
});
