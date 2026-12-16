// Abrechnung einer Partie im eigenen Profil – gemeinsam für Partien gegen Bots (app.js finishGame) und online
// (app.js onlineSettle). Reine Logik ohne Oberfläche und Speicher: ändert nur das übergebene Profil P.
//
// Zwei Schritte, weil offline dazwischen noch Tagesdeck, Turnier und Übungsbonus kommen:
//   const r = scoreGame(P, ctx)   Chips, Erfahrung, Statistik, Spielstärke
//   rewardGame(P, ctx, r, { daily })   Trophäen (+ Straße), Wochenaufgaben, Modus-Sterne, Erfolge, Freischaltungen
// ctx: { s: Endstand (null = online verlassen, ohne Endstand), me: eigener Platz, t: Tisch { m, entry, … },
//        mode, levels: Bot-Stufe je Platz (Mensch: null), balances: Guthaben je Platz für settle (bei s), left: verlassen }
import { settle, maxLoss, repay, rankOf } from "./economy.js";
import { levelOf, expFor, recordGame, checkAchievements, applyTrophies, UNLOCKS } from "./progress.js";
import { rateGame } from "./skill.js";
import { progressQuests } from "./quests.js";
import { starsFor } from "./review.js";
import { unlockedSet, newlyUnlocked } from "./cosmetics.js";
import { handPoints, team } from "./game.js";
import { MODES } from "./modes.js";

// Gegner aus Sicht von me (ohne eigenes Team)
const opponents = (s, me, n, teams) => [...Array(n).keys()].filter(q => q !== me && !(teams && s && team(s, q) === team(s, me)));

export function scoreGame(P, { s = null, me = 0, t, mode, levels = [], balances = null, left = false }) {
  const cosBefore = unlockedSet(P), before = P.wallet.chips, rank0 = rankOf(P.wallet).i, Lb = levelOf(P.exp).level;
  const n = s ? s.hands.length : MODES[mode]?.teams ? 4 : levels.length || 4;
  const teams = s ? !!s.cfg.teams : !!MODES[mode]?.teams;
  // aufgegeben/verlassen (wer als Ausgeschiedener „aufgibt“, hat seine Partie schon beendet)
  const quit = left || !s || (s.endReason === "resign" && !s.out[me]);
  let st = null, delta, fee0 = 0;
  if (s) {
    st = settle({ ranking: s.ranking, points: s.hands.map((_, q) => handPoints(s, q)), table: t, balances, teams: s.cfg.teams, teamOf: q => team(s, q) });
    delta = st.delta[me]; fee0 = st.fee[me];
  } else delta = -Math.min(maxLoss(t), before);                   // ohne Endstand: Höchstverlust (wie Aufgeben)
  P.wallet.chips = Math.max(0, before + delta);
  const repaid = repay(P.wallet, delta);                          // der Kredithai behält seinen Anteil vom Gewinn
  const place = s ? s.ranking.indexOf(me) : n - 1;
  const teamWon = teams ? (s ? s.winTeam === team(s, me) : false) : null;
  // Aufgeben bringt keine Erfahrung; ohne Einsatz zählt eine aufgegebene Partie gar nicht (kein Erfolge-Sammeln durch Aufgeben)
  const gain = quit ? 0 : expFor({ place, n, teams, teamWon });
  P.exp += gain;
  const ms = s?.stats?.[me] || {};
  const count = !(quit && !t.m);
  if (!count) P.stats.streak = 0;                                 // Aufgeben beendet trotzdem die Siegesserie
  const won = count && recordGame(P.stats, { mode, m: t.m, place, n, teams, teamWon, played: ms.played, specials: ms.specials, drawn: ms.drawn, catches: ms.catches, caught: ms.caught,
    challengesWon: ms.challengesWon, challengesLost: ms.challengesLost, calls: ms.calls, maxHand: ms.maxHand, maxDrawOnce: ms.maxDraw, stackMax: ms.stackMax,
    delta, fee: fee0, out: !!s?.out?.[me], resigned: left || !s || s.endReason === "resign", chips: P.wallet.chips });
  // Spielstärke: nur aus Ergebnissen gegen gegnerische Bots (Teams: Teamergebnis) – Menschen haben keine bekannte Stufe
  let skill = null;
  if (count && s) {
    const res = opponents(s, me, n, teams).filter(q => levels[q]).map(q => ({ level: levels[q], score: teams ? (teamWon ? 1 : 0) : place < s.ranking.indexOf(q) ? 1 : 0 }));
    if (res.length) { const nx = rateGame(P.skill, res); skill = { r: nx.r, delta: nx.delta }; P.skill = { r: nx.r, n: nx.n, hist: nx.hist }; }
  }
  return { s, me, st, delta, repaid, rank0, before, Lb, cosBefore, gain, place, n, teams, teamWon, won, count, quit, skill, ms };
}

export function rewardGame(P, { t, mode, levels = [] }, r, { daily = false } = {}) {
  const { s, me, place, n, teams, teamWon, count, quit, ms } = r;
  const wonGame = !quit && (teams ? teamWon : place === 0);
  // Trophäen (nur mit Einsatz); Aufgeben zählt als Niederlage
  const tro = applyTrophies(P.trophies, { m: t.comeback ? 1 : t.m, won: wonGame, place, n, teams });
  for (const x of tro.road) P.wallet.chips += x.reward;
  // Wochenaufgaben: nur gezählte, nicht aufgegebene Partien
  let quests = [];
  if (count && !quit) {
    quests = progressQuests(P.quests, { t: "game", won: wonGame, place, teams, mode, m: t.m, daily, specials: ms.specials, calls: ms.calls, catches: ms.catches, maxHand: ms.maxHand });
    for (const d of quests) P.wallet.chips += d.reward;
    P.stats.questsDone = P.quests.done;
  }
  // Modus-Sterne: Sieg gegen Gegner ab Stufe 3/5/7 (nicht im Tagesdeck – dort sind die Bots fest). Menschen zählen wie „mittel“.
  let star = null;
  if (count && wonGame && s && !MODES[mode]?.dailyDeck) {
    const got = starsFor(opponents(s, me, n, teams).map(q => levels[q] || "mittel")), had = P.stars[mode] || 0;
    if (got > had) { P.stars[mode] = got; star = { from: had, to: got }; }
    P.stats.stars = Object.values(P.stars).reduce((a, b) => a + b, 0); P.stats.star3 = Object.values(P.stars).filter(v => v >= 3).length;
  }
  const cos = newlyUnlocked(r.cosBefore, unlockedSet(P));
  const achs = checkAchievements(P);
  for (const a of achs) P.wallet.chips += a.reward;
  const h = P.stats.history.at(-1); if (count && h) h.chips = P.wallet.chips;   // Verlauf mit dem Stand nach Belohnungen
  const La = levelOf(P.exp).level, rk = rankOf(P.wallet), rank = rk.i !== r.rank0 ? { up: rk.i > r.rank0, name: rk.name } : null;   // Rang nach Vermögen
  const unlocks = UNLOCKS.filter(u => u.level > r.Lb && u.level <= La);
  return Object.assign(r, { wonGame, tro, quests, star, cos, achs, La, unlocks, rank });
}
