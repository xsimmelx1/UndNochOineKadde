// Spielstärke – eine offene Elo-Zahl. Sie entsteht nur aus deinen Ergebnissen gegen Bots bekannter Stufe
// und bestimmt bei „Passende Gegner“ die Stufen der Bots. Angepasst wird nur VOR einer Partie und nur bei der Wahl
// der Gegner – nie beim Mischen, nie während einer Partie, nie an Chips oder Belohnungen gekoppelt.
import { stageOf } from "./bots.js";

// Gemessene Stärke der Bot-Stufen: Elo-Abstand zu Stufe 4 (= 1000), paarweise „vor dem Gegner“ im Grundspiel
// (tools/botcal.mjs, je Stufe 8000 Partien gegen drei Stufe-4-Bots). Stufe 6 und 7 unterscheiden sich beim Kartenspiel
// kaum, aber im Aufpassen (rufen, erwischen, +4 prüfen) – das kostet Menschen mehr als Bots, daher leicht gestaffelt.
export const STAGE_ELO = { 1: 930, 2: 951, 3: 978, 4: 1000, 5: 1014, 6: 1022, 7: 1030 };
// edge: so viel schwächer als du sind „passende“ Gegner im Schnitt. 56 Elo ≈ 58 % paarweise ≈ jede 3. Partie gewonnen
// (gegen 3 gleich starke Gegner wäre es jede 4.). Herausfordernd, aber mit regelmäßigen Erfolgen.
export const SKILL = { start: 1000, kNew: 12, k: 6, newGames: 15, edge: 56, lo: 600, hi: 1600, hist: 40 };
export const newSkill = () => ({ r: SKILL.start, n: 0, hist: [] });
export const expect = (a, b) => 1 / (1 + 10 ** ((b - a) / 400));
const eloOf = lv => STAGE_ELO[stageOf(lv)] ?? STAGE_ELO[4];

// results: [{ level, score }] je gegnerischem Bot – score 1 = vor ihm, 0 = hinter ihm (Teams: 1 = Team gewonnen)
export function rateGame(sk, results) {
  if (!results.length) return { ...sk, delta: 0 };
  const K = sk.n < SKILL.newGames ? SKILL.kNew : SKILL.k;
  const d = K * results.reduce((a, x) => a + x.score - expect(sk.r, eloOf(x.level)), 0);
  const r = Math.min(SKILL.hi, Math.max(SKILL.lo, sk.r + d));
  return { r, n: sk.n + 1, hist: [...sk.hist, Math.round(r)].slice(-SKILL.hist), delta: r - sk.r };
}

// Drei Stufen, deren mittlere Stärke deiner Zahl minus edge am nächsten kommt; bei Gleichstand gemischter (1–2 Stufen
// Abstand) statt dreimal dieselbe. rnd (z. B. Partie-Nr.) entscheidet nur zwischen gleich guten Lösungen und die Sitzreihenfolge.
export function pickStages(r, rnd = 0) {
  const target = r - SKILL.edge, all = [];
  if (target >= STAGE_ELO[7]) return [7, 7, 7];                       // stärker geht es nicht
  if (target <= STAGE_ELO[1]) return [1, 1, 1];                       // leichter auch nicht
  for (let a = 1; a <= 7; a++) for (let b = a; b <= 7; b++) for (let c = b; c <= 7; c++) {
    const mean = (STAGE_ELO[a] + STAGE_ELO[b] + STAGE_ELO[c]) / 3, spread = c - a;
    all.push({ set: [a, b, c], cost: Math.abs(mean - target) + (spread === 0 ? 3 : spread > 2 ? 4 * (spread - 2) : 0) });
  }
  all.sort((x, y) => x.cost - y.cost);
  const best = all.filter(x => x.cost <= all[0].cost + 1);
  const set = [...best[rnd % best.length].set];
  for (let i = 0; i < (rnd >> 2) % 3; i++) set.push(set.shift());      // Sitze variieren
  return set;
}
// Liegt deine Zahl über bzw. unter dem, was die Bots abdecken? (für einen ehrlichen Hinweis)
export const skillEdge = r => r - SKILL.edge >= STAGE_ELO[7] ? "top" : r - SKILL.edge <= STAGE_ELO[1] ? "bottom" : null;
