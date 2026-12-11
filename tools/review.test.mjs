// Rückmeldung & Sterne (site/engine/review.js): Protokoll nachspielen, Ziehgründe vollständig, Glück symmetrisch
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { reviewGame, luckOf, starsFor } from "../site/engine/review.js";
import { playOut } from "../site/engine/runner.js";
import { newGame, apply, playable, legal } from "../site/engine/game.js";
import { MODES } from "../site/engine/modes.js";

const seed = x => createHash("sha256").update(String(x)).digest("hex");
const cfgOf = (k, n) => { const m = MODES[k]; return { mode: k, deck: m.deck, extras: m.extras, rules: m.rules, teams: m.teams, players: Array.from({ length: n }, (_, p) => ({ name: "B" + p, bot: String(1 + p * 2) })) }; };

test("Sterne: schwächster Gegner zählt", () => {
  assert.equal(starsFor(["7", "7", "7"]), 3); assert.equal(starsFor(["7", "5"]), 2); assert.equal(starsFor(["3", "7"]), 1);
  assert.equal(starsFor(["2", "7", "7"]), 0); assert.equal(starsFor(["stark"]), 3); assert.equal(starsFor(["leicht", "stark"]), 0); assert.equal(starsFor([]), 0);
});

test("Ziehgründe vollständig = gezogene Karten; Endhände stimmen", () => {
  for (const k of Object.keys(MODES)) for (let i = 0; i < 4; i++) {
    const cfg = cfgOf(k, MODES[k].teams ? 4 : 2 + i % 3), sd = seed(k + i), { s } = playOut(cfg, sd);
    const r = reviewGame(cfg, sd, s.log);
    for (let p = 0; p < r.n; p++) {
      assert.equal(r.end[p], s.hands[p].length, k);
      assert.ok(r.forced[p] + r.caught[p] + r.challenge[p] + r.rage[p] <= s.stats[p].drawn, k);
      assert.ok(r.start[p] >= 0 && r.start[p] <= (s.initial.hands[p].length));
    }
    assert.ok(!r.opp.includes(0)); if (cfg.teams) assert.equal(r.opp.length, 2);
    assert.ok([-1, 0, 1].includes(luckOf(r).score));
  }
});

test("Gezogen trotz passender Karte wird gezählt, sonst nicht", () => {
  const cfg = cfgOf("grund", 2);
  for (let i = 0; i < 40; i++) {
    const sd = seed("dwp" + i), { s } = newGame(cfg, sd);
    if (s.cur !== 0 || s.pend || !playable(s, 0).length || !legal(s, 0).some(a => a.t === "draw")) continue;
    apply(s, { t: "draw", p: 0 });
    const r = reviewGame(cfg, sd, s.log);
    assert.equal(r.drewWithPlay[0], 1); assert.equal(r.turns[0], 1);
    return;
  }
  assert.fail("kein passender Start gefunden");
});

test("Glück: Startblatt/aufgezwungene Karten im Vergleich", () => {
  const base = { n: 3, opp: [1, 2], start: [2, 2, 2], forced: [4, 4, 4] };
  assert.equal(luckOf(base).score, 0);
  assert.equal(luckOf({ ...base, start: [0, 2, 2] }).score, -1);
  assert.equal(luckOf({ ...base, forced: [12, 4, 4] }).score, -1);
  assert.equal(luckOf({ ...base, start: [4, 2, 2], forced: [0, 4, 4] }).score, 1);
  assert.equal(luckOf({ ...base, start: [4, 2, 2], forced: [12, 4, 4] }).score, 0);
});
