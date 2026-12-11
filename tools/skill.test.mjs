// Spielstärke (site/engine/skill.js): Elo-Rechnung, Grenzen, Gegnerwahl
import { test } from "node:test";
import assert from "node:assert/strict";
import { newSkill, rateGame, pickStages, expect, STAGE_ELO, SKILL, skillEdge } from "../site/engine/skill.js";

test("Elo: Sieg gegen Gleichstarke +K/2 je Gegner, Niederlage spiegelbildlich, Grenzen und Verlauf", () => {
  const s0 = newSkill();
  assert.equal(expect(1000, 1000), 0.5);
  const w = rateGame(s0, [{ level: "mittel", score: 1 }, { level: "4", score: 1 }, { level: 4, score: 1 }]);
  assert.equal(w.delta, 3 * SKILL.kNew / 2); assert.equal(w.n, 1); assert.deepEqual(w.hist, [Math.round(w.r)]);
  const l = rateGame(s0, [{ level: "mittel", score: 0 }, { level: "mittel", score: 0 }, { level: "mittel", score: 0 }]);
  assert.equal(l.delta, -w.delta);
  let s = { ...s0, n: 100 };
  assert.equal(rateGame(s, [{ level: 4, score: 1 }]).delta, SKILL.k / 2, "nach den ersten Partien kleinere Schritte");
  s = { r: SKILL.hi, n: 50, hist: [] };
  assert.equal(rateGame(s, [{ level: 1, score: 1 }]).r, SKILL.hi, "nach oben begrenzt");
  s = { r: SKILL.lo, n: 50, hist: [] };
  assert.equal(rateGame(s, [{ level: 7, score: 0 }]).r, SKILL.lo, "nach unten begrenzt");
  assert.equal(rateGame(s0, []).delta, 0, "ohne gegnerische Bots keine Änderung");
  let h = newSkill(); for (let i = 0; i < 60; i++) h = rateGame(h, [{ level: 4, score: i % 2 }]);
  assert.equal(h.hist.length, SKILL.hist);
  assert.ok(rateGame(s0, [{ level: 7, score: 1 }]).delta > rateGame(s0, [{ level: 1, score: 1 }]).delta, "Sieg gegen Stärkere zählt mehr");
});

test("Passende Gegner: 3 gültige Stufen, steigen mit der Spielstärke, Ränder, deterministisch", () => {
  const mean = st => st.reduce((a, k) => a + STAGE_ELO[k], 0) / 3;
  let prev = -1;
  for (let r = 800; r <= 1300; r += 10) {
    const st = pickStages(r, 0);
    assert.equal(st.length, 3);
    assert.ok(st.every(k => Number.isInteger(k) && k >= 1 && k <= 7));
    const m = mean(st); assert.ok(m >= prev - 1e-9, `nicht fallend bei ${r}`); prev = m;
    for (let rnd = 0; rnd < 12; rnd++) assert.ok(Math.abs(mean(pickStages(r, rnd)) - m) < 6, "Zufall wählt nur unter fast gleich guten Lösungen");
  }
  assert.deepEqual(pickStages(700, 0), [1, 1, 1]); assert.deepEqual(pickStages(1400, 0), [7, 7, 7]);
  assert.equal(skillEdge(700), "bottom"); assert.equal(skillEdge(1400), "top"); assert.equal(skillEdge(1030), null);
  assert.deepEqual(pickStages(1000, 5), pickStages(1000, 5));
  const target = 1000 - SKILL.edge; assert.ok(Math.abs(mean(pickStages(1000, 0)) - target) < 12, "Mittel trifft das Ziel");
});
