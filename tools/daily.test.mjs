// Tagesdeck (site/engine/daily.js): Seed aus dem Datum, Wertung, erster Versuch zählt, Überblick
import { test } from "node:test";
import assert from "node:assert/strict";
import { dayKey, dailyFair, dailyNames, dailyScore, recordDaily, newDaily, dailySummary, DAILY_DECK, DAILY_POINTS } from "../site/engine/daily.js";
import { gameSeed, commitment } from "../site/engine/rng.js";
import { newGame } from "../site/engine/game.js";
import { buildConfig, MODES } from "../site/engine/modes.js";

test("Datum → Seed: für alle gleich, je Tag verschieden, nachrechenbar wie jede Partie", async () => {
  assert.equal(dayKey(new Date("2026-12-11T23:30:00Z")), "2026-12-11");
  assert.equal(dayKey(new Date("2026-12-12T00:10:00+02:00")), "2026-12-11", "UTC zählt");
  const a = dailyFair("2026-12-11"), b = dailyFair("2026-12-12");
  const sa = await gameSeed(a.serverSeed, a.playerSeed, a.gameNo), sa2 = await gameSeed(a.serverSeed, a.playerSeed, a.gameNo), sb = await gameSeed(b.serverSeed, b.playerSeed, b.gameNo);
  assert.equal(sa, sa2); assert.notEqual(sa, sb);
  assert.equal(await commitment(a.serverSeed), await commitment("UNOK-Tagesdeck:2026-12-11"));
  const players = [{ name: "Du", bot: false }, ...DAILY_DECK.stages.map((l, i) => ({ name: "B" + i, bot: l }))];
  const cfg = buildConfig(DAILY_DECK.mode, { players, matchTime: DAILY_DECK.matchTime });
  assert.equal(cfg.deck, "basis"); assert.deepEqual(cfg.extras, []); assert.deepEqual(cfg.rules, { stack2: true }); assert.equal(cfg.matchTime, 180);
  assert.deepEqual(newGame(cfg, sa).s.initial.hands, newGame(cfg, sa2).s.initial.hands, "gleiches Deck für alle");
  assert.ok(MODES.tagesdeck.dailyDeck && !MODES.tagesdeck.ladder, "ohne Einsatz");
});

test("Namen: drei verschiedene, fest je Datum", () => {
  const pool = ["Ada", "Bo", "Cem", "Dana", "Emil", "Fia", "Gus", "Hanna", "Ivo", "Juna", "Kai", "Lio"];
  for (let d = 1; d <= 28; d++) {
    const k = `2026-02-${String(d).padStart(2, "0")}`, n = dailyNames(k, pool);
    assert.equal(new Set(n).size, 3); assert.deepEqual(n, dailyNames(k, pool));
  }
});

test("Tagespunkte: Sieg = 100 + Handpunkte der Gegner, sonst nach Platz, Aufgeben 0", () => {
  assert.equal(dailyScore({ place: 0, handPts: [0, 12, 30, 7], resigned: false }), DAILY_POINTS.win + 49);
  assert.equal(dailyScore({ place: 0, handPts: [5, 12, 30, 7], resigned: false }), DAILY_POINTS.win + 49, "Sieg nach Zeit: eigene Punkte zählen nicht gegen");
  assert.deepEqual([1, 2, 3].map(p => dailyScore({ place: p, handPts: [9, 0, 1, 2] })), [40, 20, 0]);
  assert.equal(dailyScore({ place: 0, handPts: [0, 9, 9, 9], resigned: true }), 0);
});

test("Erster Versuch zählt, Wiederholung nicht; Rekord, Aufbewahrung, Wochenüberblick", () => {
  let d = newDaily();
  let r = recordDaily(d, "2026-12-10", { score: 40, place: 1 }); assert.ok(r.counted); d = r.d;
  r = recordDaily(d, "2026-12-10", { score: 180, place: 0 }); assert.ok(!r.counted); assert.equal(r.d.days["2026-12-10"].score, 40, "zweiter Versuch ändert nichts");
  r = recordDaily(d, "2026-12-11", { score: 150, place: 0 }); d = r.d;
  assert.deepEqual(d.best, { score: 150, day: "2026-12-11" });
  r = recordDaily(d, "2026-12-12", { score: 20, place: 2 }); d = r.d;
  assert.deepEqual(d.best, { score: 150, day: "2026-12-11" }, "Rekord bleibt");
  const sm = dailySummary(d, "2026-12-12");
  assert.equal(sm.week.length, 7); assert.equal(sm.week[6].key, "2026-12-12"); assert.equal(sm.week[0].key, "2026-12-06");
  assert.equal(sm.today.score, 20); assert.equal(sm.played, 3); assert.equal(sm.wins, 1); assert.equal(sm.avg, 70);
  let e = newDaily();
  for (let i = 0; i < 80; i++) e = recordDaily(e, dayKey(new Date(Date.UTC(2026, 0, 1 + i))), { score: i, place: 3 }).d;
  assert.equal(Object.keys(e.days).length, DAILY_DECK.keep); assert.ok(e.days["2026-03-21"] && !e.days["2026-01-01"], "nur die letzten Tage");
  assert.equal(e.best.score, 79);
});
