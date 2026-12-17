// Poker-Regeln: Handwerte, Einsatzrunden, Nebentöpfe, Nachspielen, Bots ohne fremdes Wissen
import test from "node:test";
import assert from "node:assert/strict";
import { handValue, handCat, handText, bestFive, newHand, act, legal, potsOf, replayHand, viewOf, potOf, POKER_BLINDS, chances } from "../site/engine/poker.js";
import { botMove, STYLE_KEYS, drawDiscards } from "../site/engine/pokerbots.js";
import { makeRng } from "../site/engine/rng.js";

const R = "23456789TJQKA", S = "cdhs";
const C = s => s.split(" ").map(x => R.indexOf(x[0]) * 4 + S.indexOf(x[1]));
const seed = i => i.toString(16).padStart(8, "0").repeat(8);
const table = (o = {}) => ({ variant: "holdem", sb: 1, bb: 2, stacks: [100, 100, 100, 100, 100], button: 0, ...o });

test("Handwerte: Reihenfolge der Arten und Beikarten", () => {
  const up = ["Ac Kd 9h 5s 3c", "2c 2d 9h 5s 3c", "Ac Ad 9h 5s 3c", "Ac Ad Kh 5s 3c", "2c 2d 3h 3s 4c", "Kc Kd 3h 3s 4c", "2c 2d 2h 5s 3c", "Ac 2d 3h 4s 5c", "2c 3d 4h 5s 6c", "Tc Jd Qh Ks Ac",
    "2c 4c 6c 8c Tc", "Ac 4c 6c 8c Tc", "2c 2d 2h 3s 3c", "3c 3d 3h 2s 2c", "2c 2d 2h 2s 3c", "Ac 2c 3c 4c 5c", "9h Th Jh Qh Kh", "Th Jh Qh Kh Ah"].map(x => handValue(C(x)));
  for (let i = 1; i < up.length; i++) assert.ok(up[i] > up[i - 1], `Nr. ${i}`);
  assert.equal(handText(up.at(-1)), "Royal Flush"); assert.equal(handText(handValue(C("Ac 2d 3h 4s 5c"))), "Straße bis Fünf");
});
test("Handwerte: 7 Karten = beste 5 (gegen Ausprobieren aller Auswahlen)", () => {
  const r = makeRng(seed(7));
  const five = cs => { let b = 0; for (let i = 0; i < 7; i++) for (let j = i + 1; j < 7; j++) b = Math.max(b, handValue(cs.filter((_, k) => k !== i && k !== j))); return b; };
  for (let i = 0; i < 4000; i++) { const cs = r.shuffle([...Array(52).keys()]).slice(0, 7), v = handValue(cs); assert.equal(v, five(cs)); assert.equal(handValue(bestFive(cs)), v); assert.equal(bestFive(cs).length, 5); }
});
test("Häufigkeiten aller 2.598.960 Fünferblätter stimmen", () => {
  const n = Array(9).fill(0), c = [0, 0, 0, 0, 0];
  for (c[0] = 0; c[0] < 48; c[0]++) for (c[1] = c[0] + 1; c[1] < 49; c[1]++) for (c[2] = c[1] + 1; c[2] < 50; c[2]++) for (c[3] = c[2] + 1; c[3] < 51; c[3]++) for (c[4] = c[3] + 1; c[4] < 52; c[4]++) n[handCat(handValue(c))]++;
  assert.deepEqual(n, [1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40]);
});
test("Blinds, Reihenfolge, großer Blind darf noch erhöhen", () => {
  const h = newHand(table(), seed(1));
  assert.deepEqual([h.sbSeat, h.bbSeat, h.turn], [1, 2, 3]); assert.equal(potOf(h), 3);
  for (const p of [3, 4, 0, 1]) { assert.equal(h.turn, p); assert.ok(act(h, { t: "call" })); }
  assert.equal(h.turn, 2); assert.equal(legal(h).check, true); assert.equal(legal(h).raise, true);
  assert.ok(act(h, { t: "check" })); assert.equal(h.board.length, 3); assert.equal(h.turn, 1);
});
test("Mindest-Erhöhung und unzulässige Züge", () => {
  const h = newHand(table(), seed(2));
  assert.equal(act(h, { t: "check" }), false); assert.equal(act(h, { t: "raise", to: 3 }), false); assert.equal(act(h, { t: "raise", to: 101 }), false); assert.equal(act(h, { t: "raise", to: NaN }), false);
  assert.ok(act(h, { t: "raise", to: 10 })); assert.equal(legal(h).minTo, 18);
});
test("Zu kleines All-in öffnet die Runde nicht neu", () => {
  const h = newHand(table({ stacks: [100, 100, 100, 100, 14] }), seed(3));
  act(h, { t: "raise", to: 10 });                                    // Platz 3 auf 10
  act(h, { t: "raise", to: 14 });                                    // Platz 4 All-in (nur +4)
  act(h, { t: "fold" }); act(h, { t: "fold" }); act(h, { t: "call" }); // 0, 1 raus, 2 geht mit
  assert.equal(h.turn, 3); assert.equal(legal(h).call, 4); assert.equal(legal(h).raise, false);
  assert.ok(act(h, { t: "call" })); assert.equal(h.board.length, 3);
});
test("Nebentöpfe: drei verschieden große All-ins", () => {
  const h = newHand(table({ stacks: [100, 20, 50, 100, 100] }), seed(4));
  act(h, { t: "raise", to: 100 }); act(h, { t: "fold" }); act(h, { t: "fold" }); act(h, { t: "call" }); act(h, { t: "call" });
  assert.ok(h.done); const { pots, back } = potsOf(h);
  assert.deepEqual(pots.map(p => [p.sum, p.who]), [[60, [1, 2, 3]], [60, [2, 3]]]); assert.equal(back[3], 50);
  assert.equal(h.stacks.reduce((a, b) => a + b), 370); assert.equal(h.board.length, 5);
});
test("Alle steigen aus: der Letzte bekommt den Topf, ohne Karten zu zeigen", () => {
  const h = newHand(table(), seed(5)); for (let i = 0; i < 4; i++) act(h, { t: "fold" });
  assert.ok(h.done); assert.equal(h.result.show, false); assert.deepEqual(h.result.delta, [0, -1, 1, 0, 0]);
});
test("Draw: Tausch gibt neue Karten, doppelte oder fremde Karten gehen nicht", () => {
  const h = newHand(table({ variant: "draw" }), seed(6));
  for (let i = 0; i < 4; i++) act(h, { t: "call" }); act(h, { t: "check" });
  assert.ok(h.drawing); assert.equal(h.turn, 1); const old = [...h.holes[1]];
  assert.equal(act(h, { t: "draw", ids: [old[0], old[0]] }), false); assert.equal(act(h, { t: "draw", ids: [h.holes[2][0]] }), false); assert.equal(act(h, { t: "check" }), false);
  assert.ok(act(h, { t: "draw", ids: old.slice(0, 3) })); assert.deepEqual(h.holes[1].slice(3), old.slice(3)); assert.ok(!h.holes[1].some(c => old.slice(0, 3).includes(c)));
  assert.equal(drawDiscards(C("Ac Ad 9h 5s 3c")).length, 3); assert.equal(drawDiscards(C("2c 4c 6c 8c Td")).length, 1); assert.equal(drawDiscards(C("2c 2d 2h 3s 3c")).length, 0);
});
test("Bots sehen keine fremden Karten", () => {
  const h = newHand(table(), seed(8)), v = JSON.stringify(viewOf(h, 3));
  assert.ok(!/deck|holes/.test(v)); assert.deepEqual(viewOf(h, 3).hole, h.holes[3]);
});
for (const variant of ["holdem", "draw"]) test(`3.000 Bot-Hände ${variant}: immer zulässig, Chips bleiben gleich viele, nachspielbar`, () => {
  const r = makeRng(seed(99)); let t = table({ variant }); let shows = 0, folds = 0, vol = 0;
  for (let i = 0; i < 3000; i++) {
    t.stacks = t.stacks.map(x => x < 2 ? 100 : x); t.button = i % 5; const n = 2 + i % 4, tt = { ...t, stacks: t.stacks.slice(0, n), button: i % n };
    const h = newHand(tt, seed(i + 1000)), sum = tt.stacks.reduce((a, b) => a + b); let k = 0;
    while (!h.done) { const p = h.turn, v = viewOf(h, p), a = botMove(v, STYLE_KEYS[p % 4], r.float); if (a.t !== "fold") vol++; assert.ok(act(h, a), JSON.stringify([a, v.legal])); assert.ok(++k < 200); }
    assert.equal(h.stacks.reduce((a, b) => a + b), sum); assert.ok(h.stacks.every(x => Number.isInteger(x) && x >= 0));
    h.result.show ? shows++ : folds++;
    const h2 = replayHand(tt, seed(i + 1000), h.log); assert.deepEqual(h2.stacks, h.stacks);
    const used = [...h.holes.flat(), ...h.board]; assert.equal(new Set(used).size, used.length);
    for (let q = 0; q < n; q++) t.stacks[q] = h.stacks[q];
  }
  assert.ok(shows > 300 && folds > 300, `${shows} / ${folds}`);
});
test("Stärke: Profi gewinnt auf Dauer gegen Lockere", () => {
  const r = makeRng(seed(5)); let net = 0;
  for (let i = 0; i < 2500; i++) { const h = newHand(table({ button: i % 5 }), seed(i + 9000)); while (!h.done) act(h, botMove(viewOf(h, h.turn), h.turn ? "klette" : "profi", r.float)); net += h.result.delta[0]; }
  assert.ok(net > 0, `netto ${net}`);
});
test("Blinds: Einkauf ist 50 große Blinds", () => { for (const [m, entry] of [[1, 100], [4, 400], [20, 1500], [80, 6000]]) assert.equal(entry / POKER_BLINDS[m][1], 50); });

// ---------- Platz am Tisch: Einkauf, Aufstehen, Neuladen ----------
const { newPoker, sitDown, dealHand, openHand, play, standUp, rebuy, cleanPoker, verifyHand, fillSeats, RICH, loudness, seatMove, canSit, bookOf, pokerTable } = await import("../site/engine/pokerseat.js");
const { commitment, randomHex } = await import("../site/engine/rng.js");
const { comebackOpen, loanOpen } = await import("../site/engine/economy.js");
const prof = chips => ({ wallet: { chips, supplies: [], table: 0 }, poker: newPoker() });
const fairNow = async () => { const serverSeed = randomHex(32); return { serverSeed, commit: await commitment(serverSeed) }; };
const names = ["A", "B", "C", "D"];
test("Einkauf: Chips wandern an den Tisch und beim Aufstehen zurück", async () => {
  const P = prof(500); assert.ok(sitDown(P, "holdem", 1, names)); assert.equal(P.wallet.chips, 400); assert.equal(P.wallet.table, 100);
  assert.equal(sitDown(P, "holdem", 1, names), false, "nur ein Tisch");
  assert.equal(standUp(P).net, 0); assert.equal(P.wallet.chips, 500); assert.equal(P.wallet.table, 0);
  assert.equal(sitDown(prof(399), "holdem", 4, names), false);
  const Q = prof(0); assert.ok(sitDown(Q, "draw", 0, names)); standUp(Q); assert.equal(Q.wallet.chips, 0, "Übung: kein Guthaben im Spiel");
});
test("Kein Kredit und kein Comeback, solange die Chips nur am Tisch liegen", () => {
  const P = prof(400); sitDown(P, "holdem", 4, names); assert.equal(P.wallet.chips, 0);
  assert.equal(loanOpen(P.wallet), false); assert.equal(comebackOpen(P.wallet), false);
  standUp(P); assert.equal(P.wallet.chips, 400);
});
test("Guthaben + Tisch stimmt über 600 Hände, Neuladen mitten in der Hand, Nachrechnen", async () => {
  const r = makeRng(seed(77));
  for (const variant of ["holdem", "draw"]) { let P = prof(20000); sitDown(P, variant, 4, names); let net = 0;
    for (let i = 0; i < 300; i++) {
      if (!P.poker.seat.stacks[0]) assert.ok(rebuy(P));
      const total = P.wallet.chips + P.wallet.table; let h = await dealHand(P, await fairNow(), "x" + i), k = 0;
      while (!h.done) {
        if (++k === 4) { P = JSON.parse(JSON.stringify(P)); P.poker = cleanPoker(P.poker, P.wallet); h = openHand(P); assert.ok(h); }
        const s = P.poker.seat; assert.ok(play(P, h, botMove(viewOf(h, h.turn), s.styles[h.turn] || "profi", r.float)));
      }
      net += h.result.delta[0]; assert.equal(P.wallet.chips + P.wallet.table, total + h.result.delta[0]); assert.equal(P.poker.seat.hand, null);
      if (i % 40 === 0) { const v = await verifyHand(P.poker.seat, P.poker.seat.past[0]); assert.ok(v.commitOk && v.runOk);
        const bad = JSON.parse(JSON.stringify(P.poker.seat.past[0])); bad.serverSeed = randomHex(32); assert.ok(!(await verifyHand(P.poker.seat, bad)).commitOk); }
    }
    assert.equal(P.poker.stats.net, net); standUp(P); assert.equal(P.wallet.chips, 20000 + net); }
});
test("Aufstehen mitten in der Hand: nur der Einsatz ist weg; nach All-in wird zu Ende gespielt", async () => {
  for (let i = 0; i < 60; i++) { const P = prof(1000); sitDown(P, "holdem", 1, names); const h = await dealHand(P, await fairNow(), "y"); let k = 0;
    while (!h.done && h.turn !== 0 && k++ < 50) play(P, h, { t: h.cur > h.bets[h.turn] ? "call" : "check" }); if (h.done) continue;
    if (i % 2) { play(P, h, { t: "raise", to: 100 }); if (h.done) continue; }
    const out = i % 2 ? null : h.stacks[0]; const r = standUp(P, h); if (out != null) assert.equal(r.back, out); assert.equal(P.wallet.chips, 900 + r.back); assert.ok(r.back >= 0 && r.back <= 500); }
});
test("Kaputter Spielstand: nichts stürzt ab, Chips am Tisch bleiben erhalten", () => {
  for (const x of [null, 5, {}, { seat: {} }, { seat: { stacks: [1, 2] } }, { seat: { stacks: "x" }, stats: { net: "a" } }]) { const w = { chips: 10 }; const p = cleanPoker(x, w); assert.equal(p.seat, null); assert.equal(w.chips, 10); }
  const w = { chips: 10 }; assert.equal(cleanPoker({ seat: { variant: "gibtsnicht", m: 1, stacks: [90, 1, 1, 1, 1] } }, w).seat, null); assert.equal(w.chips, 100);
});

test("Gewinnchancen: bekannte Fälle, Summe 100 %, Ausgestiegene ohne Zahl", () => {
  const r = makeRng(seed(3)), sum = x => x.reduce((a, b) => a + (b || 0), 0);
  const a = chances([C("Ac Ad"), C("Kc Kd"), null], [], r.float); assert.ok(a[0] > .78 && a[0] < .86, String(a[0])); assert.equal(a[2], null); assert.ok(Math.abs(sum(a) - 1) < 1e-9);
  const b = chances([C("Ac Kc"), C("2d 2h")], C("2c 7c 9s Jd"), r.float); assert.ok(b[0] < .25 && b[0] > 0); assert.ok(Math.abs(sum(b) - 1) < 1e-9);
  assert.deepEqual(chances([C("Ac Ad"), C("Kc Kd")], C("Ah As 2c 3d 9h"), r.float), [1, 0]);
});
const { CAST, crew, castAt, typeOf } = await import("../site/engine/pokercast.js");
test("Figuren: 24 verschiedene, je Ort 8, jede mit eigener Spielweise und fünf Sprüchen", () => {
  assert.equal(new Set(CAST.map(c => c.n)).size, 24); for (const k of ["hof", "keller", "casino"]) assert.equal(castAt(k).length, 8);
  for (const c of CAST) { assert.ok(STYLE_KEYS.includes(c.type), c.n); for (const k of ["raise", "fold", "win", "lose", "bye"]) assert.ok(c.say[k]); }
  const l = crew("hof", Math.random, { not: ["Ratte"], first: n => n === "Kippe" }); assert.equal(l.length, 4); assert.ok(!l.includes("Ratte")); assert.equal(l[0], "Kippe");
});
test("Wer gegen andere pleitegeht, kauft nach; wen du ausnimmst, der geht – und Gewinner bleiben sitzen", () => {
  const P = prof(1e6); sitDown(P, "holdem", 4, crew("hof"), Math.random, "hof"); const s = P.poker.seat, n = [...s.names];
  s.stacks[1] = 0; s.stacks[2] = 400 * 7; assert.deepEqual(fillSeats(P, () => 0), [{ p: 1, again: n[1] }]); assert.equal(s.stacks[1], 400); assert.deepEqual(s.names, n, "niemand geht"); assert.equal(s.stacks[2], 2800);
  s.stacks[1] = 0; fillSeats(P); s.stacks[1] = 0; assert.equal(fillSeats(P)[0].gone, n[1], "nach zweimal Nachkaufen ist Schluss");
  s.stacks[3] = 3; s.beat = [3]; assert.equal(fillSeats(P)[0].gone, n[3], "von dir ausgenommen"); assert.deepEqual(s.beat, []);
  s.stacks[2] = 400 * RICH.at + 1; assert.deepEqual(fillSeats(P, () => .9), []); assert.equal(fillSeats(P, () => 0)[0].rich, true);
});
test("Wer pleite ist, geht: neue Figur mit vollem Einkauf, niemand doppelt; ausgenommen steht im Buch", async () => {
  const r = makeRng(seed(123)), P = prof(1e6); sitDown(P, "holdem", 4, crew("hof"), Math.random, "hof"); let swaps = 0;
  for (let i = 0; i < 250; i++) {
    if (!P.poker.seat.stacks[0]) rebuy(P); const gone = fillSeats(P); swaps += gone.length;
    for (const g of gone) { assert.equal(P.poker.seat.names[g.p], g.next ?? g.again); assert.equal(P.poker.seat.stacks[g.p], 400); }
    const s = P.poker.seat; assert.equal(new Set(s.names.slice(1)).size, 4); s.names.forEach((n, p) => p && assert.equal(s.styles[p], typeOf(n))); assert.ok(s.stacks.slice(1).every(x => x >= 8));
    const h = await dealHand(P, await fairNow(), "z" + i); while (!h.done) assert.ok(play(P, h, h.turn ? seatMove(s, h, h.turn, r.float) : botMove(viewOf(h, 0), "profi", r.float)));
  }
  const f = Object.values(P.poker.foes), took = P.poker.seat.took.length; assert.ok(swaps > 0); assert.equal(f.reduce((a, x) => a + x.out, 0), took); assert.ok(f.every(x => x.r <= x.v && x.v <= x.n)); assert.ok(bookOf(P, "hof").n <= 8);
  const Q = { poker: cleanPoker(JSON.parse(JSON.stringify(P.poker)), { chips: 0 }) }; assert.deepEqual(Q.poker.foes, P.poker.foes);
});
test("Dauernd alles setzen lohnt nicht: Der Ruf steigt, und es wird öfter mitgegangen", () => {
  const s = { m: 4, past: [] }, big = { log: [{ p: 0, t: "raise", to: 400 }] }, small = { log: [{ p: 0, t: "raise", to: 24 }] };
  assert.equal(loudness(s), 0); s.past = Array(8).fill(small); assert.equal(loudness(s), 0); s.past = [big]; assert.equal(loudness(s), 0); s.past = Array(8).fill(big); assert.equal(loudness(s), 1);
  const steal = wild => { const r = makeRng(seed(wild ? 8 : 9)); let won = 0; for (let i = 0; i < 500; i++) { const h = newHand(table({ button: i % 5 }), seed(i + 50000)), st = i % 2 ? "klette" : "rechner"; while (!h.done) { if (h.turn === 0) { act(h, h.street || h.allin[0] ? { t: "check" } : { t: "raise", to: 100 }) || act(h, { t: "call" }); } else act(h, botMove(viewOf(h, h.turn), st, r.float, { wild: [wild] })); } if (!h.result.show && h.result.win[0]) won++; } return won / 500; };
  const a = steal(0), b = steal(1); assert.ok(b < a - .15, `${a} → ${b}`); assert.ok(a < .7, `beim ersten Mal ${a}`); assert.ok(b < .35, `bei schlechtem Ruf ${b}`);
});
test("Tische: kein Level nötig, nur Guthaben und keine Schulden", () => {
  assert.ok(canSit(prof(6000), pokerTable(80))); assert.ok(!canSit(prof(5999), pokerTable(80))); assert.ok(canSit(prof(0), pokerTable(0)));
  const P = prof(9000); P.wallet.debt = 100; assert.ok(!canSit(P, pokerTable(20))); assert.ok(canSit(P, pokerTable(4)));
});
