// Shop: Kaufen nur mit Level und genug Chips, nichts doppelt, Gekauftes ist freigeschaltet und wählbar
import { test } from "node:test";
import assert from "node:assert/strict";
import { COSMETICS, SHOP_IDS, buyItem, isUnlocked, lookOf, unlockedSet } from "../site/engine/cosmetics.js";
import { levelOf, expNeed } from "../site/engine/progress.js";

const expFor = L => { let e = 0; for (let i = 1; i < L; i++) e += expNeed(i); return e; };
const prof = (level, chips, extra = {}) => ({ exp: expFor(level), wallet: { chips }, stats: {}, trophies: {}, owned: [], look: {}, ...extra });

test("Shop: Artikel haben Preis und Level, teure erst spät", () => {
  assert.ok(SHOP_IDS.length >= 15);
  for (const id of SHOP_IDS) {
    const [kind, key] = id.split(":"), it = COSMETICS[kind].find(x => x.key === key);
    assert.ok(it.shop.price > 0 && it.shop.level >= 2, id);
    assert.ok(!it.req, id + ": entweder Shop oder Freispielen");
    // ein einzelner ×80-Sieg (grob 10.000) kauft nichts ab 15.000 – die liegen erst ab Level 11
    if (it.shop.price >= 15000) assert.ok(it.shop.level >= 11, id);
  }
  assert.equal(levelOf(expFor(7)).level, 7);
});

test("Shop: Kaufen zieht Chips ab und schaltet frei", () => {
  const p = prof(5, 5000);
  assert.equal(isUnlocked(p, "back", "ozean"), false);
  assert.deepEqual(buyItem(p, "back", "ozean"), { ok: true });
  assert.equal(p.wallet.chips, 2000);
  assert.ok(isUnlocked(p, "back", "ozean"));
  assert.ok(unlockedSet(p).has("back:ozean"));
  p.look = { back: "ozean" };
  assert.equal(lookOf(p).back, "ozean");
  // nicht doppelt
  assert.equal(buyItem(p, "back", "ozean").why, "owned"); assert.equal(p.wallet.chips, 2000);
});

test("Shop: zu niedriges Level, zu wenig Chips, Unbekanntes – nichts passiert", () => {
  const p = prof(4, 100000);
  assert.equal(buyItem(p, "back", "diamant").why, "level");
  const q = prof(16, 1000);
  const r = buyItem(q, "back", "diamant");
  assert.equal(r.why, "chips"); assert.equal(r.missing, 49000);
  assert.equal(buyItem(q, "back", "klassik").why, "unknown");      // nicht im Shop
  assert.equal(buyItem(q, "back", "gibtsnicht").why, "unknown");
  assert.equal(q.wallet.chips, 1000); assert.deepEqual(q.owned, []);
  // nicht gekauft → nicht wählbar
  q.look = { back: "diamant", frame: "saphir", mat: "gold" };
  assert.deepEqual([lookOf(q).back, lookOf(q).frame, lookOf(q).mat], ["klassik", "none", "none"]);
});

test("Shop: genau passend geht, danach 0 Chips", () => {
  const p = prof(2, 800);
  assert.ok(buyItem(p, "mat", "orange").ok);
  assert.equal(p.wallet.chips, 0);
  assert.equal(lookOf({ ...p, look: { mat: "orange" } }).mat, "orange");
});
