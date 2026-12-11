// Wochenaufgaben (site/engine/quests.js): drei Plätze, verfallen nicht, montags nur erledigte ersetzt
import { test } from "node:test";
import assert from "node:assert/strict";
import { QUESTS, newQuests, refreshQuests, progressQuests, weekKey, questOf } from "../site/engine/quests.js";

const ALL = { modes: 8, daily: true, puzzlesLeft: 25 };
const MON = Date.UTC(2026, 11, 7, 10), WED = Date.UTC(2026, 11, 9, 22), SUN = Date.UTC(2026, 11, 13, 23, 59), NEXT = Date.UTC(2026, 11, 14, 0, 1);
const game = (o = {}) => ({ t: "game", won: false, place: 2, teams: false, mode: "grund", m: 0, daily: false, specials: 0, calls: 0, catches: 0, maxHand: 7, ...o });

test("Wochenschlüssel = Montag (UTC)", () => {
  assert.equal(weekKey(MON), "2026-12-07"); assert.equal(weekKey(WED), "2026-12-07"); assert.equal(weekKey(SUN), "2026-12-07"); assert.equal(weekKey(NEXT), "2026-12-14");
});

test("Drei verschiedene Aufgaben; Neuladen ändert nichts", () => {
  const q = newQuests();
  assert.equal(refreshQuests(q, ALL, MON), true);
  assert.equal(q.slots.length, 3); assert.equal(new Set(q.slots.map(s => s.k)).size, 3);
  const snap = JSON.stringify(q);
  assert.equal(refreshQuests(q, ALL, WED), false); assert.equal(JSON.stringify(q), snap);
});

test("Gesperrtes wird nicht gewählt", () => {
  for (let i = 0; i < 40; i++) {
    const q = newQuests(); q.picks = i * 3;
    refreshQuests(q, { modes: 1, daily: false, puzzlesLeft: 0 }, MON);
    for (const s of q.slots) assert.ok(!["modes", "daily", "puzzle"].includes(s.k), s.k);
  }
});

test("Fortschritt, Abschluss, Belohnung nur einmal", () => {
  const q = newQuests(); q.slots = [{ k: "games", p: 0, done: false }, { k: "wins", p: 0, done: false }, { k: "specials", p: 0, done: false }]; q.week = "2026-12-07";
  let out = [];
  for (let i = 0; i < 4; i++) out.push(...progressQuests(q, game({ specials: 3 })));
  assert.deepEqual(out, []); assert.equal(q.slots[0].p, 4); assert.equal(q.slots[2].p, 12);
  out = progressQuests(q, game({ won: true, place: 0, specials: 10 }));
  assert.deepEqual(out.map(x => x.k), ["games", "specials"]); assert.equal(out[0].reward, 150);
  assert.equal(q.slots[2].p, 20, "über das Ziel hinaus wird gekappt");
  assert.deepEqual(progressQuests(q, game({ specials: 9 })), []);
  assert.equal(q.done, 2);
  assert.deepEqual(progressQuests(q, { t: "puzzle" }), []);
});

test("Verfallen nicht: neue Woche ersetzt nur Erledigtes", () => {
  const q = newQuests(); q.slots = [{ k: "games", p: 5, done: true }, { k: "wins", p: 1, done: false }, { k: "catches", p: 0, done: false }]; q.week = "2026-12-07";
  refreshQuests(q, ALL, NEXT);
  assert.equal(q.week, "2026-12-14");
  assert.notEqual(q.slots[0].k, "games"); assert.equal(q.slots[0].p, 0); assert.equal(q.slots[0].done, false);
  assert.deepEqual(q.slots[1], { k: "wins", p: 1, done: false }); assert.deepEqual(q.slots[2], { k: "catches", p: 0, done: false });
  assert.equal(new Set(q.slots.map(s => s.k)).size, 3);
  // in derselben Woche erledigt → bleibt erledigt stehen
  progressQuests(q, game({ won: true, place: 0 }));
  assert.equal(q.slots[1].done, true); refreshQuests(q, ALL, NEXT + 3600e3); assert.equal(q.slots[1].done, true);
});

test("Unschaffbar gewordene Rätsel-Aufgabe wird ersetzt", () => {
  const q = newQuests(); q.slots = [{ k: "puzzle", p: 0, done: false }, { k: "wins", p: 0, done: false }, { k: "games", p: 0, done: false }]; q.week = "2026-12-07";
  assert.equal(refreshQuests(q, { ...ALL, puzzlesLeft: 2 }, WED), false);
  q.slots[0].p = 1; assert.equal(refreshQuests(q, { ...ALL, puzzlesLeft: 1 }, WED), false, "1 offen, 1 fehlt → schaffbar");
  assert.equal(refreshQuests(q, { ...ALL, puzzlesLeft: 0 }, WED), true);
  assert.notEqual(q.slots[0].k, "puzzle");
});

test("Einzelne Aufgaben zählen richtig", () => {
  const run = (k, evs) => { const q = newQuests(); q.slots = [{ k, p: 0, done: false }]; for (const e of evs) progressQuests(q, e); return q.slots[0]; };
  assert.equal(run("top", [game({ place: 1 }), game({ place: 0 }), game({ place: 2 }), game({ teams: true, won: true, place: 3 })]).p, 3);
  assert.equal(run("comeback", [game({ won: true, maxHand: 7 })]).p, 0);
  assert.equal(run("comeback", [game({ won: true, maxHand: 8 })]).done, true);
  assert.equal(run("stake", [game({ m: 0 }), game({ m: 2 })]).p, 1);
  const md = run("modes", [game({ mode: "grund" }), game({ mode: "grund" }), game({ mode: "doppel" })]);
  assert.equal(md.p, 2); assert.deepEqual(md.seen, ["grund", "doppel"]);
  assert.equal(run("daily", [game({ daily: true }), game({ daily: false })]).p, 1);
  assert.equal(run("puzzle", [{ t: "puzzle" }, game()]).p, 1);
  assert.equal(run("calls", [game({ calls: 2 }), game({ calls: 2 })]).done, true);
  for (const x of QUESTS) { assert.ok(x.goal >= 1 && x.reward > 0 && x.text(x.goal).length > 5 && x.short.length <= 18); assert.equal(questOf(x.k), x); }
});
