import { test } from "node:test";
import assert from "node:assert/strict";
import { settle, LADDERS, fee, maxLoss, newWallet, LOAN, loanOpen, takeLoan, repay, payDebt, rankOf, canEnter, claimDaily, dailyState, START_CHIPS, COMEBACK, comebackOpen, PRACTICE, practiceState, claimPractice } from "../site/engine/economy.js";
import { levelOf, expNeed, expFor, recordGame, newStats, checkAchievements, ACHIEVEMENTS, newTourney, tourneyResult, tourneyPrize } from "../site/engine/progress.js";

const T1 = LADDERS.grund[1], T20 = LADDERS.grund[3];
const big = [1e9, 1e9, 1e9, 1e9];

test("Leiter: Start 500, Gebühr 5 × M, maximaler Verlust steht fest", () => {
  assert.equal(START_CHIPS, 500);
  assert.equal(fee(1), 5); assert.equal(fee(200), 1000);
  assert.equal(maxLoss(T1), 105);
  assert.equal(maxLoss(LADDERS.grund[0]), 0);
  assert.deepEqual(LADDERS.grund.map(t => t.m), [0, 1, 4, 20, 80]); assert.equal(LADDERS.doppel, LADDERS.grund);   // überall dieselben Einsätze
});

test("Vierertisch: Mindestverluste 40/60, Platz 1 Hälfte + Bonus, Nullsumme", () => {
  // Platz-Reihenfolge 0,1,2,3; Punkte: 0 / 10 / 20 / 30
  const r = settle({ ranking: [0, 1, 2, 3], points: [0, 10, 20, 30], table: T1, balances: big });
  assert.equal(r.gain[2], -40); assert.equal(r.gain[3], -60);
  // Bonus = min(max(1,5·10, 20), 0,25·max(50,100)) = min(20, 25) = 20
  assert.equal(r.gain[0], 50 + 20); assert.equal(r.gain[1], 30);
  assert.equal(r.gain.reduce((a, b) => a + b), 0);
  assert.deepEqual(r.fee, [5, 5, 5, 5]);
});

test("Vierertisch: Handpunkte × M über dem Minimum, Deckel beim Einlass", () => {
  const r = settle({ ranking: [0, 1, 2, 3], points: [0, 30, 90, 150], table: T1, balances: big });
  assert.equal(r.gain[2], -90); assert.equal(r.gain[3], -100);   // 150 gedeckelt auf Einlass 100
  assert.equal(r.gain.reduce((a, b) => a + b), 0);
  const r20 = settle({ ranking: [0, 1, 2, 3], points: [0, 30, 50, 80], table: T20, balances: big });
  assert.equal(r20.gain[2], -1000); assert.equal(r20.gain[3], -1500);
});

test("Niemand verliert mehr, als er hat", () => {
  const r = settle({ ranking: [0, 1, 2, 3], points: [0, 10, 20, 30], table: T1, balances: [1e9, 1e9, 1e9, 30] });
  assert.equal(r.fee[3], 5); assert.equal(r.gain[3], -25); assert.ok(r.broke[3]);
  assert.equal(r.gain.reduce((a, b) => a + b), 0);
  assert.ok(r.gain[1] >= 0);
});

test("Paartisch: Teampunkte × M, mind. 40 × M, Gewinner teilen", () => {
  const teamOf = q => q % 2;
  const r = settle({ ranking: [2, 0, 1, 3], points: [0, 15, 0, 10], table: T1, balances: big, teams: "gegenueber", teamOf });
  assert.equal(r.gain[1], -40); assert.equal(r.gain[3], -40);
  assert.equal(r.gain[0], 40); assert.equal(r.gain[2], 40);
});

test("Übungstisch ×0: keine Chips bewegt", () => {
  const r = settle({ ranking: [0, 1, 2, 3], points: [0, 10, 20, 30], table: LADDERS.grund[0], balances: big });
  assert.deepEqual(r.delta, [0, 0, 0, 0]);
});

test("Kredithai: nur unter 100 Chips, höchstens 800 offen, ein Viertel jedes Gewinns, sperrt Shop und hohe Tische", () => {
  const w = newWallet(); w.chips = 100; assert.equal(takeLoan(w), 0, "100 Chips reichen für den kleinsten Tisch");
  w.chips = 40; w.table = 500; assert.equal(takeLoan(w), 0, "Chips am Pokertisch zählen mit"); w.table = 0;
  assert.equal(takeLoan(w), LOAN.amount); assert.equal(w.chips, 340); assert.equal(w.debt, LOAN.owe);
  w.chips = 0; assert.equal(loanOpen(w), true, "wieder blank: noch einmal"); takeLoan(w); assert.deepEqual([w.chips, w.debt], [300, 800]); w.chips = 0; assert.equal(takeLoan(w), 0, "mehr als 800 gibt es nicht"); w.debt = LOAN.owe;
  w.chips = 5000; assert.equal(canEnter(w, LADDERS.grund[2]), true); assert.equal(canEnter(w, LADDERS.grund[3]), false, "×20 gesperrt");
  assert.equal(repay(w, -80), 0); assert.equal(repay(w, 0), 0);
  assert.equal(repay(w, 200), 50); assert.equal(w.chips, 4950); assert.equal(w.debt, LOAN.owe - 50);
  assert.equal(repay(w, 1e6), LOAN.owe - 50, "nie mehr als die Schuld"); assert.equal(w.debt, 0); assert.equal(canEnter(w, LADDERS.grund[3]), true);
  const v = { chips: 150, debt: 400 }; assert.equal(payDebt(v), 50, "100 Chips bleiben für den kleinsten Tisch"); assert.deepEqual(v, { chips: 100, debt: 350 }); assert.equal(payDebt(v), 0);
  const all = { chips: 400, debt: 400 }; assert.equal(payDebt(all), 400); assert.deepEqual(all, { chips: 0, debt: 0 }); assert.equal(loanOpen(all), true, "alles bezahlt: er leiht wieder");
});

test("Rang folgt dem Vermögen – nach oben und nach unten, Schulden zählen dagegen", () => {
  const n = w => rankOf(w).name;
  assert.equal(n({ chips: 340, debt: 400 }), "Abgebrannt"); assert.equal(n({ chips: 500 }), "Kleingeld"); assert.equal(n({ chips: 500, table: 600 }), "Zocker");
  assert.equal(n({ chips: 1e6 }), "Casinoboss"); assert.equal(rankOf({ chips: 1e6 }).next, null); assert.equal(n({ chips: 0 }), "Abgebrannt");
});

test("Tagesbonus: einmal je Tag, Tag 7 = 300, kein Reset nach Pause", () => {
  const w = newWallet(); const d = i => new Date(2026, 0, 1 + i * 3);
  let sum = 0; for (let i = 0; i < 7; i++) { sum += claimDaily(w, d(i)); assert.equal(claimDaily(w, d(i)), 0); }
  assert.equal(sum, 6 * 50 + 300);
  assert.equal(dailyState(w, d(7)).day, 1);
});

test("Level-Kurve und EXP", () => {
  assert.equal(expNeed(1), 12); assert.equal(expNeed(10), 70);
  assert.equal(levelOf(0).level, 1); assert.equal(levelOf(12).level, 2);
  assert.deepEqual([0, 1, 2, 3].map(place => expFor({ place, n: 4 })), [9, 8, 2, 1]);
  assert.equal(expFor({ teams: true, teamWon: true }), 8); assert.equal(expFor({ teams: true, teamWon: false }), 3);
});

test("Statistik und Erfolge", () => {
  assert.equal(ACHIEVEMENTS.length, 52);
  assert.equal(new Set(ACHIEVEMENTS.map(a => a.key)).size, 52);
  const p = { exp: 0, stats: newStats(), achievements: {} };
  recordGame(p.stats, { mode: "grund", m: 1, place: 0, n: 4, drawn: 0, played: 7, delta: 120, maxHand: 7 });
  const fresh = checkAchievements(p).map(a => a.key);
  assert.ok(fresh.includes("first") && fresh.includes("win1") && fresh.includes("perfect"));
  assert.equal(checkAchievements(p).length, 0, "nicht doppelt");
});

test("Stufenturnier: Ziele, Halbfinale, Finale, Preise", () => {
  let t = newTourney();
  for (let i = 0; i < 8; i++) t = tourneyResult(t, 1);     // je +100 → 500…1200, Ziel 1.400 in Runde 7 verfehlt
  assert.equal(t.phase, "done"); assert.equal(t.out, "quali");
  t = newTourney();
  for (let i = 0; i < 8; i++) t = tourneyResult(t, 0);     // je +300
  assert.equal(t.phase, "semi");
  t = tourneyResult(t, 1); assert.equal(t.phase, "final");
  t = tourneyResult(t, 0); assert.equal(t.place, 0); assert.equal(tourneyPrize(t), 3000);
});

test("Aufgeben zählt nicht als Überleben, Perfekt nur bei eigenem Sieg", async () => {
  const { newStats, recordGame } = await import("../site/engine/progress.js");
  const st = newStats();
  recordGame(st, { mode: "ueberleben", place: 3, n: 4, out: false, resigned: true, drawn: 0 });
  assert.equal(st.survivals, 0);
  recordGame(st, { mode: "ueberleben", place: 0, n: 4, out: false, drawn: 3 });
  assert.equal(st.survivals, 1);
  recordGame(st, { mode: "paar", place: 1, n: 4, teams: true, teamWon: true, drawn: 0 });
  assert.equal(st.perfect, 0);
  recordGame(st, { mode: "paar", place: 0, n: 4, teams: true, teamWon: true, drawn: 0 });
  assert.equal(st.perfect, 1);
});

import { applyTrophies, newTrophies, bonusMinMult, trophyFloor, medalOf, ROAD } from "../site/engine/progress.js";
const DAY = Date.UTC(2026, 11, 3, 12);
test("Trophäen: Sieg +8, erster Sieg des Tages doppelt, Übungstisch nichts", () => {
  const t = newTrophies();
  assert.equal(applyTrophies(t, { m: 0, won: true, place: 0, n: 4, now: DAY }).delta, 0);
  const a = applyTrophies(t, { m: 1, won: true, place: 0, n: 4, now: DAY });
  assert.equal(a.first, true); assert.equal(a.base, 16); assert.equal(a.bonus, 2); assert.equal(t.cur, 18);
  const b = applyTrophies(t, { m: 1, won: true, place: 0, n: 4, now: DAY + 3600e3 });
  assert.equal(b.first, false); assert.equal(b.delta, 10);
  const c = applyTrophies(t, { m: 1, won: true, place: 0, n: 4, now: DAY + 86400e3 });
  assert.equal(c.first, true);
});
test("Trophäen: Bonus nur ab Mindest-Multiplikator, höchstens +10", () => {
  assert.equal(bonusMinMult(200), 1); assert.equal(bonusMinMult(201), 4); assert.equal(bonusMinMult(50000), 80);
  const t = { ...newTrophies(), cur: 500, best: 500, road: 9, lastWinDay: "2026-12-03" };
  assert.equal(applyTrophies({ ...t }, { m: 1, won: true, place: 0, n: 4, now: DAY }).bonus, 0);   // ×1 < ×4
  assert.equal(applyTrophies({ ...t }, { m: 4, won: true, place: 0, n: 4, now: DAY }).bonus, 2);
  assert.equal(applyTrophies({ ...t }, { m: 20, won: true, place: 0, n: 4, now: DAY }).bonus, 6);
  assert.equal(applyTrophies({ ...t }, { m: 80, won: true, place: 0, n: 4, now: DAY }).bonus, 10);
});
test("Trophäen: Verlust nach Platz, wächst mit dem Stand, erreichte Stufe gesichert", () => {
  const t = { ...newTrophies(), cur: 110, best: 110, road: 4 };
  assert.equal(applyTrophies(t, { m: 1, won: false, place: 1, n: 4, now: DAY }).delta, 0);   // Platz 2 neutral
  assert.equal(applyTrophies(t, { m: 1, won: false, place: 3, n: 4, now: DAY }).delta, -2);  // 2 + floor(110/250)
  assert.equal(applyTrophies(t, { m: 1, won: false, place: 2, n: 4, now: DAY }).delta, -1);  // Platz 3: halb
  assert.equal(trophyFloor(107), 100);
  const u = { ...newTrophies(), cur: 101, best: 101, road: 4 };
  const r = applyTrophies(u, { m: 1, won: false, place: 3, n: 4, now: DAY });
  assert.equal(r.loss, 1); assert.equal(u.cur, 100);                                          // nicht unter Bronze
  assert.equal(applyTrophies(u, { m: 1, won: false, place: 3, n: 4, now: DAY }).delta, 0);
  const big = { ...newTrophies(), cur: 4000, best: 4000, road: 14 };
  assert.equal(applyTrophies(big, { m: 1, won: false, teams: true, place: 2, n: 4, now: DAY }).loss, 8);   // Deckel 8
});
test("Trophäenstraße: Stufen einmalig, Medaillen", () => {
  const t = newTrophies();
  const r = applyTrophies(t, { m: 20, won: true, place: 0, n: 4, now: DAY });   // 16 + 10 = 26
  assert.deepEqual(r.road.map(x => x.at), [25]);
  assert.deepEqual(applyTrophies(t, { m: 20, won: true, place: 0, n: 4, now: DAY }).road.map(x => x.at), []);   // 26+18=44
  assert.equal(medalOf(99), null); assert.equal(medalOf(100), "Bronze"); assert.equal(medalOf(60000), "Legende");
  assert.ok(ROAD.every((x, i) => !i || x.at > ROAD[i - 1].at));
});

test("Comeback-Tisch: nur unter 100, ×1 ohne Gebühr, Verlust höchstens das eigene Guthaben, Sieg bis 200", () => {
  assert.equal(comebackOpen({ chips: 99 }), true); assert.equal(comebackOpen({ chips: 100 }), false);
  assert.equal(maxLoss(COMEBACK), COMEBACK.entry);                   // keine Gebühr
  // Sieg mit 40 Chips: Bots auf 3 und 4 zahlen je bis zum Deckel 100
  const win = settle({ ranking: [0, 1, 2, 3], points: [0, 30, 200, 300], table: COMEBACK, balances: [40, Infinity, Infinity, Infinity] });
  assert.equal(win.fee[0], 0); assert.ok(win.delta[0] >= 100 && win.delta[0] <= 200, "Sieg: " + win.delta[0]);
  // Letzter mit 40 Chips: verliert genau die 40, nicht mehr
  const lose = settle({ ranking: [1, 2, 3, 0], points: [300, 0, 30, 50], table: COMEBACK, balances: [40, Infinity, Infinity, Infinity] });
  assert.equal(lose.delta[0], -40); assert.equal(lose.broke[0], true);
  // mit 0 Chips: nichts zu verlieren
  const zero = settle({ ranking: [1, 2, 3, 0], points: [300, 0, 30, 50], table: COMEBACK, balances: [0, Infinity, Infinity, Infinity] });
  assert.equal(zero.delta[0], 0);
});

test("Übungssieg: +30, höchstens 5 pro Tag, am nächsten Tag wieder", () => {
  const w = newWallet(), d1 = new Date(2026, 11, 11, 10), d2 = new Date(2026, 11, 12, 9);
  assert.equal(practiceState(w, d1).left, PRACTICE.perDay);
  let got = 0; for (let i = 0; i < 7; i++) got += claimPractice(w, d1);
  assert.equal(got, PRACTICE.perDay * PRACTICE.reward); assert.equal(w.chips, START_CHIPS + 150);
  assert.equal(practiceState(w, d1).left, 0);
  assert.equal(practiceState(w, d2).left, PRACTICE.perDay);
  assert.equal(claimPractice(w, d2), 30); assert.equal(w.practiceN, 1);
});
