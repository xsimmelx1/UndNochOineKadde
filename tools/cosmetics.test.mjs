// Sammlung (site/engine/cosmetics.js): Freischaltung nur durch Spielwerte, Auswahl fällt auf Standard zurück
import { test } from "node:test";
import assert from "node:assert/strict";
import { CAST } from "../site/engine/pokercast.js";
import { COSMETICS, MAT_COLORS, FACES, faceSeed, lookOf, unlockedSet, newlyUnlocked, isUnlocked, LOOK_DEFAULT } from "../site/engine/cosmetics.js";
import { newStats } from "../site/engine/progress.js";
import { BACK_STYLES, backSvg } from "../site/ui/cardart.js";

const prof = (stats = {}, extra = {}) => ({ exp: 0, stats: { ...newStats(), ...stats }, trophies: { best: 0 }, ...extra });

test("Neues Profil: nur die Standards frei", () => {
  const u = unlockedSet(prof());
  assert.deepEqual([...u].sort(), ["back:klassik", "frame:none", "mat:none"]);
  assert.deepEqual(lookOf(prof()), LOOK_DEFAULT);
});

test("Jede Sache: eindeutig, Bedingung mit Text, Grafik vorhanden", () => {
  for (const [kind, list] of Object.entries(COSMETICS)) {
    assert.equal(new Set(list.map(x => x.key)).size, list.length, kind);
    assert.ok(!list[0].req, kind + ": erstes ist frei");
    for (const x of list.slice(1).filter(x => !x.shop)) { assert.ok(x.req.text.length > 5 && typeof x.req.test === "function", x.key); assert.equal(x.req.test(prof()), false, x.key + " nicht sofort frei"); }
  }
  for (const x of COSMETICS.back) { assert.ok(BACK_STYLES[x.key], x.key); assert.ok(backSvg(x.key).includes("bki-" + x.key)); }
  for (const x of COSMETICS.mat.slice(1)) assert.ok(MAT_COLORS[x.key], x.key);
});

test("Freischalten durch Werte; neu Dazugekommenes wird gemeldet", () => {
  const a = prof(), b = prof({ wins: 10, games: 30, bestStreak: 3, puzzles: 25, stars: 5, star3: 3, questsDone: 10, dailyPlayed: 5, dailyWins: 1, tournaments: 1 }, { exp: 100000, trophies: { best: 1000 }, story: { stars: Array(15).fill(1) }, poker: { foes: Object.fromEntries(CAST.map(c => [c.n, { out: 1 }])) } });
  const all = Object.values(COSMETICS).flat().filter(x => !x.shop).length;   // Shop-Artikel nur durch Kauf (shop.test.mjs)
  assert.equal(unlockedSet(b).size, all, "alles Freispielbare erreichbar");
  const nu = newlyUnlocked(unlockedSet(a), unlockedSet(prof({ wins: 3, games: 5 })));
  assert.deepEqual(nu.map(x => x.kind + ":" + x.key).sort(), ["mat:blau", "mat:gruen"]);
  assert.equal(isUnlocked(prof({ wins: 9 }), "back", "rubin"), false); assert.equal(isUnlocked(prof({ wins: 10 }), "back", "rubin"), true);
  assert.equal(isUnlocked(prof(), "back", "quatsch"), false);
});

test("Auswahl: Gesperrtes oder Unsinn → Standard", () => {
  assert.deepEqual(lookOf(prof({}, { look: { back: "gold", frame: "gold", mat: "rot", face: 3 } })), { ...LOOK_DEFAULT, face: 3 });
  assert.equal(lookOf(prof({ wins: 10 }, { look: { back: "rubin" } })).back, "rubin");
  assert.equal(lookOf(prof({}, { look: { face: 99 } })).face, 0); assert.equal(lookOf(prof({}, { look: { face: 1.5 } })).face, 0);
  assert.equal(faceSeed("Anna", 0), "Anna"); assert.notEqual(faceSeed("Anna", 2), faceSeed("Bob", 3)); assert.ok(FACES >= 8);
});
