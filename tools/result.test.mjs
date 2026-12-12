// Gemeinsame Abrechnung (site/engine/result.js): gegen Bots und online zählt alles gleich.
import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreGame, rewardGame } from "../site/engine/result.js";
import { settle, maxLoss, QUICK_TABLES } from "../site/engine/economy.js";
import { handPoints, team } from "../site/engine/game.js";
import { buildConfig } from "../site/engine/modes.js";
import { playOut } from "../site/engine/runner.js";
import { freshProfile } from "../site/ui/store.js";

const profile = () => {
  const P = freshProfile(); P.exp = 5000; P.wallet.chips = 3000;
  P.quests.slots = [{ k: "games", p: 0, done: false }, { k: "stake", p: 0, done: false }, { k: "specials", p: 0, done: false }];
  return P;
};
// fertige Partie; humans: Plätze ohne Bot-Stufe (wie online)
function game(mode, humans, seed = "a1b2c3d4e5f60718") {
  const n = mode === "paar" ? 4 : 4;
  const cfg = buildConfig(mode, { players: Array.from({ length: n }, (_, q) => ({ name: "P" + q, bot: "mittel" })) });
  const { s } = playOut(cfg, seed);
  return { s, levels: s.hands.map((_, q) => (humans.includes(q) ? null : "mittel")) };
}
const run = (P, ctx) => rewardGame(P, ctx, scoreGame(P, ctx));

test("Online mit Einsatz, eigener Platz ≠ 0: Chips wie settle für diesen Platz, Statistik, Aufgaben, Trophäen, EXP", () => {
  for (const [mode, seed] of [["grund", "1111aaaa2222bbbb"], ["paar", "3333cccc4444dddd"], ["grund", "5555eeee6666ffff"]]) {
    const { s, levels } = game(mode, [1, 2], seed), t = QUICK_TABLES[1], me = 2, P = profile();
    const balances = s.hands.map((_, q) => (levels[q] ? Infinity : maxLoss(t)));
    const want = settle({ ranking: s.ranking, points: s.hands.map((_, q) => handPoints(s, q)), table: t, balances, teams: s.cfg.teams, teamOf: q => team(s, q) });
    const r = run(P, { s, me, t, mode, levels, balances });
    assert.equal(r.delta, want.delta[me], mode);
    assert.equal(P.stats.games, 1); assert.equal(P.stats.history.length, 1);
    assert.equal(P.quests.slots[0].p, 1, "Wochenaufgabe „Partien“ zählt"); assert.equal(P.quests.slots[1].p, 1, "„mit Einsatz“ zählt");
    assert.equal(P.quests.slots[2].p, s.stats[me].specials, "Aktionskarten des eigenen Platzes");
    assert.ok(r.gain > 0, "Erfahrung"); assert.equal(r.place, s.ranking.indexOf(me));
    assert.ok(r.skill, "Spielstärke aus den Bot-Gegnern");
    assert.equal(r.wonGame, s.cfg.teams ? s.winTeam === team(s, me) : r.place === 0);
    assert.equal(P.stats.history.at(-1).chips, P.wallet.chips, "Verlauf mit Stand nach Belohnungen");
  }
});

test("Online verlassen (ohne Endstand): Höchstverlust, keine Erfahrung, keine Aufgaben, Niederlage in der Statistik", () => {
  const P = profile(), t = QUICK_TABLES[0];
  const r = run(P, { s: null, me: 0, t, mode: "grund", left: true, levels: [null, null, "mittel", "mittel"] });
  assert.equal(r.delta, -maxLoss(t)); assert.equal(r.gain, 0);
  assert.equal(P.stats.games, 1); assert.equal(P.stats.wins, 0); assert.equal(P.stats.streak, 0);
  assert.deepEqual(P.quests.slots.map(x => x.p), [0, 0, 0], "Verlassen zählt nicht für Aufgaben");
  assert.ok(r.tro.delta <= 0);
  // Guthaben unter dem Höchstverlust: fällt nur auf 0
  const Q = profile(); Q.wallet.chips = 40;
  assert.equal(run(Q, { s: null, me: 0, t, mode: "grund", left: true }).delta, -40);
});

test("Mit Freunden (Tisch ohne Einsatz): alles zählt außer Chips und Trophäen", () => {
  const { s, levels } = game("grund", [0, 1, 2, 3]), P = profile(), c0 = P.wallet.chips, tr0 = P.trophies.cur;
  const t = { m: 0, entry: 0 };
  const r = run(P, { s, me: 1, t, mode: "grund", levels, balances: s.hands.map(() => 0) });
  assert.equal(r.delta, 0); assert.equal(P.trophies.cur, tr0, "keine Trophäen");
  assert.equal(P.wallet.chips - c0, r.quests.reduce((a, q) => a + q.reward, 0) + r.achs.reduce((a, x) => a + x.reward, 0), "Chips nur aus Belohnungen");
  assert.equal(P.stats.games, 1); assert.equal(P.quests.slots[0].p, 1); assert.equal(P.quests.slots[1].p, 0, "„mit Einsatz“ nicht");
  assert.ok(r.gain > 0); assert.equal(r.skill, null, "nur Menschen als Gegner: Spielstärke bleibt");
});

test("Gegen Bots (Platz 0, wie bisher finishGame): Chips, Sterne, Spielstärke", () => {
  const { s } = game("grund", [0], "77778888aaaabbbb"), t = { m: 4, entry: 500 }, P = profile();
  const levels = s.hands.map((_, q) => (q ? "7" : null));
  const r = run(P, { s, me: 0, t, mode: "grund", levels, balances: [P.wallet.chips, Infinity, Infinity, Infinity] });
  assert.ok(r.skill && Number.isFinite(r.skill.r));
  if (r.wonGame) assert.deepEqual(r.star, { from: 0, to: 3 }, "Sieg gegen Stufe 7: drei Sterne"); else assert.equal(r.star, null);
  assert.equal(P.stats.modes.grund.games, 1);
});
