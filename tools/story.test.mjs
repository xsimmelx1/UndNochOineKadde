// Story: Daten stimmig, Reihenfolge, Ziele, Sterne, Chips nur einmal, Laden aus dem Spielstand
import test from "node:test";
import assert from "node:assert/strict";
import { WORLDS, STAGES, newStory, openTo, storyState, starsOf, cleanStory, stepOf, rewardOf } from "../site/engine/story.js";
import { newPoker, cleanPoker, sitStory, endStory, dealHand, play, seatMove, rebuy, openHand, blindsOf, PLACES, verifyHand } from "../site/engine/pokerseat.js";
import { castOf } from "../site/engine/pokercast.js";
import { VARIANTS } from "../site/engine/poker.js";
const prof = () => ({ wallet: { chips: 700, debt: 0 }, poker: newPoker(), story: newStory() });
const fair = i => ({ serverSeed: i.toString(16).padStart(64, "0"), commit: "x" });
test("Daten: fünf Welten, je drei Tische, Figuren gibt es und niemand sitzt doppelt", () => {
  assert.equal(WORLDS.length, 5); assert.equal(STAGES.length, 15); assert.equal(new Set(WORLDS.map(w => w.look)).size, 5);
  for (const x of STAGES) { assert.equal(x.foes[1], x.lead); assert.equal(new Set(x.foes).size, 4); x.foes.forEach(n => assert.ok(castOf(n), n)); assert.ok(PLACES[x.place] && VARIANTS[x.variant]); assert.ok(x.foes.every(n => castOf(n).at === x.place), x.t); assert.ok(x.par > 0 || x.goal.k === "hands"); }
});
test("Einsätze steigen alle acht Hände bis zum Achtfachen", () => assert.deepEqual([1, 8, 9, 16, 17, 25, 99].map(stepOf), [1, 1, 2, 2, 4, 8, 8]));
test("Gesperrte Tische lassen sich nicht öffnen, ein Tisch mit Einsatz bleibt stehen", () => {
  const P = prof(); assert.equal(sitStory(P, 1), false); P.poker.seat = { m: 4 }; assert.equal(sitStory(P, 0), false); P.poker.seat = null; assert.ok(sitStory(P, 0)); assert.equal(P.poker.seat.look, "strich");
});
test("Ganze Tische durchspielen: nie Chips aus dem Guthaben, Summe stimmt, jede Hand nachrechenbar, Laden mitten in der Hand", async () => {
  let wins = 0, lost = 0;
  for (let no = 0; no < 15; no++) { const P = prof(); P.story.stars.fill(1, 0, no); assert.ok(sitStory(P, no)); let z;
    for (let i = 0; i < 150; i++) {
      const h = await dealHand(P, fair(no * 1000 + i), "p"); assert.ok(h); const s = P.poker.seat, sum = h.start.reduce((a, b) => a + b, 0); assert.equal(h.bb, blindsOf(s).bb);
      let k = 0; while (!h.done && k++ < 400) { assert.ok(play(P, h, seatMove(s, h, h.turn)));
        if (k === 3 && !h.done) { const w = { chips: 0 }, c = cleanPoker(JSON.parse(JSON.stringify(P.poker)), w); assert.deepEqual(c.seat.story, s.story); assert.equal(c.seat.look, s.look); assert.ok(c.seat.hand, "Hand bleibt"); assert.deepEqual(openHand({ poker: c }).stacks, h.stacks); } }
      assert.ok(h.done); assert.equal(s.stacks.reduce((a, b) => a + b, 0), sum); assert.ok((await verifyHand(s, s.past[0])).runOk);
      z = storyState(s); if (z.done || z.lost) break; if (z.broke) { assert.ok(rebuy(P)); assert.equal(s.stacks[0], 100); }
    }
    if (z.done || z.lost) { const n = P.poker.seat.no, r = endStory(P, z.done); z.done ? wins++ : lost++; assert.equal(r.hands, n); assert.equal(P.wallet.chips, 700 + r.stars * rewardOf(no)); assert.equal(P.poker.seat, null); assert.equal(openTo(P.story), z.done ? Math.min(14, no + 1) : no); } }
  assert.ok(wins && wins + lost >= 12, `${wins} gewonnen, ${lost} verloren`);
});
test("Chips nur für neue Sterne, zweite Chance nur einmal und kostet einen Stern", () => {
  const P = prof(); sitStory(P, 0); Object.assign(P.poker.seat, { no: 6, stacks: [100, 100, 100, 100, 100] }); assert.equal(starsOf(P.poker.seat), 2); assert.equal(endStory(P, true).gain, 40);
  sitStory(P, 0); Object.assign(P.poker.seat, { no: 6, stacks: [200, 100, 100, 50, 50] }); assert.equal(endStory(P, true).gain, 20); sitStory(P, 0); P.poker.seat.no = 6; P.poker.seat.stacks[0] = 200; assert.equal(endStory(P, true).gain, 0); assert.equal(P.wallet.chips, 760);
  sitStory(P, 1); const s = P.poker.seat; s.stacks[0] = 0; assert.ok(storyState(s).broke && !storyState(s).lost); assert.ok(rebuy(P)); s.stacks[0] = 0; assert.equal(rebuy(P), false); assert.ok(storyState(s).lost); s.stacks[0] = 160; s.no = 3; assert.equal(starsOf(s), 2);
});
test("Spielstand: Unsinn und Lücken werden verworfen", () => {
  assert.deepEqual(cleanStory({ stars: [3, 2, 0, 3], seen: 9 }).stars.slice(0, 4), [3, 2, 0, 0]); assert.equal(cleanStory({ stars: [3], seen: 9 }).seen, 5); assert.deepEqual(cleanStory("x"), newStory()); assert.deepEqual(cleanStory({ stars: [7, "a"] }).stars, newStory().stars);
});
