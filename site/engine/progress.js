// Fortschritt: Erfahrung, Level, Freischaltungen, Statistik, Erfolge, Stufenturnier. Reine Daten + Funktionen.
import { MODES } from "./modes.js";

// ---------- Erfahrung & Level ----------
export const EXP_FFA = { 4: [9, 8, 2, 1], 3: [9, 5, 1], 2: [9, 1] };
export const EXP_TEAM = { win: 8, lose: 3 };
export const expNeed = L => Math.max(8 + 4 * L, 10 * L - 30);   // EXP von Level L nach L+1
export function levelOf(exp) {
  let L = 1, rest = exp;
  while (rest >= expNeed(L) && L < 999) { rest -= expNeed(L); L++; }
  return { level: L, into: rest, need: expNeed(L) };
}
export function expFor({ place, n, teams, teamWon }) {
  if (teams) return teamWon ? EXP_TEAM.win : EXP_TEAM.lose;
  return (EXP_FFA[n] || EXP_FFA[4])[place] ?? 1;
}
export const UNLOCKS = [
  ...Object.entries(MODES).map(([k, m]) => ({ level: m.level, what: "Modus: " + m.name, key: "mode:" + k })),
  { level: 3, what: "Tagesbonus-Kalender", key: "daily" },
  { level: 7, what: "Stufenturnier", key: "turnier" },
].sort((a, b) => a.level - b.level);
export const unlocked = (level, key) => { const u = UNLOCKS.find(x => x.key === key); return !u || level >= u.level; };

// ---------- Statistik ----------
export const newStats = () => ({
  games: 0, wins: 0, top2: 0, last: 0, streak: 0, bestStreak: 0, loseStreak: 0, worstStreak: 0,
  played: 0, specials: 0, drawn: 0, maxHand: 0, maxDrawOnce: 0, calls: 0, catches: 0, caught: 0,
  challengesWon: 0, challengesLost: 0, stackMax: 0, chipsWon: 0, chipsLost: 0, feesPaid: 0,
  bigWin: 0, bigLoss: 0, perfect: 0, comeback: 0, survivals: 0, teamWins: 0, tournaments: 0, tournamentWins: 0,
  dailyPlayed: 0, dailyWins: 0, dailyBest: 0, puzzles: 0, puzzlesClean: 0, questsDone: 0, stars: 0, star3: 0,
  modes: {}, history: [],
});

// Eine Partie einbuchen. r = Zusammenfassung aus dem Spiel aus Sicht des Spielers (Sitz me)
export function recordGame(stats, r) {
  const st = stats;
  st.games++;
  const won = r.teams ? r.teamWon : r.place === 0;
  if (won) { st.wins++; st.streak++; st.loseStreak = 0; st.bestStreak = Math.max(st.bestStreak, st.streak); }
  else { st.streak = 0; st.loseStreak++; st.worstStreak = Math.max(st.worstStreak, st.loseStreak); }
  if (r.place <= 1) st.top2++;
  if (r.place === r.n - 1 && !(r.teams && r.teamWon)) st.last++;      // Letzter, aber Team gewonnen: kein „Letzter“
  if (r.teams && r.teamWon) st.teamWins++;
  for (const k of ["played", "specials", "drawn", "catches", "caught", "challengesWon", "challengesLost"]) st[k] += r[k] || 0;
  st.calls += r.calls || 0;
  st.maxHand = Math.max(st.maxHand, r.maxHand || 0);
  st.maxDrawOnce = Math.max(st.maxDrawOnce, r.maxDrawOnce || 0);
  st.stackMax = Math.max(st.stackMax, r.stackMax || 0);
  if (r.delta > 0) { st.chipsWon += r.delta; st.bigWin = Math.max(st.bigWin, r.delta); }
  if (r.delta < 0) { st.chipsLost -= r.delta; st.bigLoss = Math.max(st.bigLoss, -r.delta); }
  st.feesPaid += r.fee || 0;
  const self = r.place === 0 && !r.resigned;                      // selbst als Erster fertig (nicht nur das Team)
  if (self && !r.drawn) st.perfect++;
  if (self && r.maxHand >= 12) st.comeback++;
  if (r.mode === "ueberleben" && !r.out && !r.resigned) st.survivals++;
  const m = st.modes[r.mode] || (st.modes[r.mode] = { games: 0, wins: 0 });
  m.games++; if (won) m.wins++;
  st.history.push({ t: r.time || Date.now(), mode: r.mode, m: r.m, place: r.place, delta: r.delta || 0, chips: r.chips });
  if (st.history.length > 200) st.history.splice(0, st.history.length - 200);
  return won;
}

// ---------- Erfolge (52, einige belohnen Pech) ----------
const A = (key, name, desc, test, reward) => ({ key, name, desc, test, reward });
export const ACHIEVEMENTS = [
  A("first", "Erste Runde", "Spiele deine erste Partie", s => s.games >= 1, 50),
  A("win1", "Erster Sieg", "Gewinne eine Partie", s => s.wins >= 1, 100),
  A("win10", "Auf dem Weg", "Gewinne 10 Partien", s => s.wins >= 10, 200),
  A("win50", "Routinier", "Gewinne 50 Partien", s => s.wins >= 50, 400),
  A("win200", "Kartenmeister", "Gewinne 200 Partien", s => s.wins >= 200, 1000),
  A("games25", "Stammgast", "Spiele 25 Partien", s => s.games >= 25, 150),
  A("games100", "Dauergast", "Spiele 100 Partien", s => s.games >= 100, 300),
  A("games500", "Inventar", "Spiele 500 Partien", s => s.games >= 500, 800),
  A("streak3", "Lauf", "3 Siege in Folge", s => s.bestStreak >= 3, 200),
  A("streak5", "Heißer Lauf", "5 Siege in Folge", s => s.bestStreak >= 5, 400),
  A("streak10", "Unaufhaltsam", "10 Siege in Folge", s => s.bestStreak >= 10, 1000),
  A("lose5", "Kopf hoch", "5 Niederlagen in Folge", s => s.worstStreak >= 5, 150),
  A("lose10", "Pechsträhne", "10 Niederlagen in Folge", s => s.worstStreak >= 10, 300),
  A("last10", "Rote Laterne", "Werde 10-mal Letzter", s => s.last >= 10, 150),
  A("hand16", "Kartensammler", "Halte 16 Karten auf einmal", s => s.maxHand >= 16, 150),
  A("hand25", "Kartenberg", "Halte 25 Karten auf einmal", s => s.maxHand >= 25, 300),
  A("draw8", "Schwerer Brocken", "Ziehe 8 Karten auf einmal", s => s.maxDrawOnce >= 8, 150),
  A("draw16", "Lawine", "Ziehe 16 Karten auf einmal", s => s.maxDrawOnce >= 16, 400),
  A("stack8", "Stapler", "Bau einen Stapel auf +8", s => s.stackMax >= 8, 150),
  A("stack16", "Turmbau", "Bau einen Stapel auf +16", s => s.stackMax >= 16, 400),
  A("catch1", "Erwischt!", "Erwische jemanden ohne Ruf", s => s.catches >= 1, 100),
  A("catch25", "Adlerauge", "Erwische 25-mal", s => s.catches >= 25, 400),
  A("caught5", "Vergesslich", "Werde 5-mal erwischt", s => s.caught >= 5, 100),
  A("call50", "Laut und deutlich", "Rufe 50-mal „Letzte!“", s => s.calls >= 50, 200),
  A("chal1", "Durchschaut", "Gewinne eine +4-Prüfung", s => s.challengesWon >= 1, 100),
  A("chal10", "Detektiv", "Gewinne 10 +4-Prüfungen", s => s.challengesWon >= 10, 300),
  A("chalLose5", "Falscher Verdacht", "Verliere 5 +4-Prüfungen", s => s.challengesLost >= 5, 150),
  A("special100", "Effekthascher", "Lege 100 Sonderkarten", s => s.specials >= 100, 200),
  A("played1000", "Fleißig", "Lege 1.000 Karten", s => s.played >= 1000, 400),
  A("perfect", "Ohne Ziehen", "Gewinne, ohne eine Karte zu ziehen", s => s.perfect >= 1, 300),
  A("comeback", "Aufholjagd", "Gewinne nach 12+ Karten auf der Hand", s => s.comeback >= 1, 400),
  A("team10", "Teamgeist", "Gewinne 10 Partien im Team", s => s.teamWins >= 10, 300),
  A("survive", "Überlebender", "Überstehe eine Überleben-Partie", s => s.survivals >= 1, 200),
  A("bigwin", "Großer Pott", "Gewinne 5.000 Chips in einer Partie", s => s.bigWin >= 5000, 500),
  A("bigloss", "Teures Lehrgeld", "Verliere 2.000 Chips in einer Partie", s => s.bigLoss >= 2000, 300),
  A("modes", "Weltenbummler", "Spiele jeden Modus einmal", s => Object.keys(MODES).every(k => MODES[k].weekend || s.modes[k]?.games), 500),
  A("daily1", "Tagesdeck", "Spiele ein gewertetes Tagesdeck", s => s.dailyPlayed >= 1, 100),
  A("dailyWin", "Tagessieger", "Gewinne ein gewertetes Tagesdeck", s => s.dailyWins >= 1, 200),
  A("daily10", "Kalenderblatt", "Spiele 10 gewertete Tagesdecks (beliebige Tage)", s => s.dailyPlayed >= 10, 300),
  A("puzzle5", "Knobler", "Löse 5 Rätsel", s => s.puzzles >= 5, 150),
  A("puzzleClean10", "Ohne Hilfe", "Löse 10 Rätsel ohne Tipp", s => s.puzzlesClean >= 10, 300),
  A("puzzleAll", "Rätselmeister", "Löse alle 25 Rätsel", s => s.puzzles >= 25, 600),
  A("quest1", "Erledigt!", "Schaffe eine Wochenaufgabe", s => s.questsDone >= 1, 100),
  A("quest10", "Fleißig", "Schaffe 10 Wochenaufgaben", s => s.questsDone >= 10, 400),
  A("stars5", "Sternsammler", "Sammle 5 Modus-Sterne", s => s.stars >= 5, 250),
  A("star3", "Profi-Bezwinger", "Hole in einem Modus alle 3 Sterne", s => s.star3 >= 1, 500),
  A("tour1", "Turnierneuling", "Spiele ein Stufenturnier zu Ende", s => s.tournaments >= 1, 200),
  A("tourWin", "Champion", "Gewinne ein Stufenturnier", s => s.tournamentWins >= 1, 1000),
  A("level10", "Alles offen", "Erreiche Level 10", (s, p) => p.level >= 10, 500),
  A("level25", "Veteran", "Erreiche Level 25", (s, p) => p.level >= 25, 1000),
  A("tro100", "Bronze", "Erreiche 100 Trophäen", (s, p) => (p.trophies || 0) >= 100, 300),
  A("tro1000", "Gold", "Erreiche 1.000 Trophäen", (s, p) => (p.trophies || 0) >= 1000, 1000),
];
// Neu erreichte Erfolge finden und als erledigt markieren
export function checkAchievements(profile) {
  const done = profile.achievements || (profile.achievements = {});
  const lv = levelOf(profile.exp).level;
  const fresh = [];
  for (const a of ACHIEVEMENTS) if (!done[a.key] && a.test(profile.stats, { level: lv, trophies: profile.trophies?.best || 0 })) { done[a.key] = Date.now(); fresh.push(a); }
  return fresh;
}

// ---------- Stufenturnier ----------
export const TOURNEY = { start: 400, delta: [300, 100, -100, -300], targets: [100, 200, 400, 600, 800, 1100, 1400, 1700], prizes: [3000, 1500, 800, 400], semiPrize: 200, time: 90, hand: 5 };   // Partien wie im Original-Turnier: 90 s, 5 Startkarten
export const newTourney = () => ({ phase: "quali", round: 0, score: TOURNEY.start, results: [], place: null });
// Ein Spiel eintragen; liefert den neuen Zustand (Phase: quali → semi → final → done)
export function tourneyResult(t, place) {
  const r = { ...t, results: [...t.results, place] };
  if (t.phase === "quali") {
    r.score += TOURNEY.delta[place];
    if (r.score < TOURNEY.targets[t.round]) { r.phase = "done"; r.place = null; r.out = "quali"; return r; }
    r.round++;
    if (r.round >= TOURNEY.targets.length) r.phase = "semi";
    return r;
  }
  if (t.phase === "semi") { if (place <= 1) r.phase = "final"; else { r.phase = "done"; r.out = "semi"; r.place = null; } return r; }
  if (t.phase === "final") { r.phase = "done"; r.place = place; return r; }
  return r;
}
export function tourneyPrize(t) {
  if (t.phase !== "done") return 0;
  if (t.place != null && t.place < 4) return TOURNEY.prizes[t.place];
  if (t.out === "semi") return TOURNEY.semiPrize;
  return 0;
}

// ---------- Trophäen & Trophäenstraße ----------
// Nach dem Vorbild: +8 je Sieg an einem Tisch mit Einsatz, erster Sieg des Tages (UTC) doppelt, Bonus bis +10 an hohen Tischen.
// Der Bonus verlangt einen Mindest-Multiplikator, der mit den Trophäen steigt. Verlust wächst mit dem Stand, erreichte Stufen der
// Straße sind gesichert. Die Original-Formeln für Gewinn/Verlust liegen nur auf dessen Server – diese hier sind eigene und offen.
export const TROPHY = { win: 8, firstWinMult: 2, bonusMax: 10, lossBase: 2, lossPer: 250, lossMax: 8 };
// (Stufen = die Einsätze ×1/×4/×20/×80, die es überall gibt)
export const BONUS_MIN = [[200, 1], [1000, 4], [20000, 20], [Infinity, 80]];
export const ROAD = [
  { at: 25, reward: 100 }, { at: 50, reward: 150 }, { at: 75, reward: 200 }, { at: 100, reward: 300, medal: "Bronze" },
  { at: 150, reward: 300 }, { at: 200, reward: 400 }, { at: 300, reward: 500 }, { at: 400, reward: 600 }, { at: 500, reward: 800, medal: "Silber" },
  { at: 750, reward: 1000 }, { at: 1000, reward: 1500, medal: "Gold" }, { at: 1500, reward: 2000 }, { at: 2000, reward: 2500 },
  { at: 3000, reward: 3000, medal: "Platin" }, { at: 5000, reward: 5000, medal: "Diamant" }, { at: 7500, reward: 6000 },
  { at: 10000, reward: 8000, medal: "Meister" }, { at: 15000, reward: 10000 }, { at: 20000, reward: 12000, medal: "Großmeister" },
  { at: 30000, reward: 15000 }, { at: 50000, reward: 20000, medal: "Legende" },
];
export const newTrophies = () => ({ cur: 0, best: 0, road: 0, lastWinDay: null });
export const bonusMinMult = t => BONUS_MIN.find(([max]) => t <= max)[1];
export const utcDay = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
// Gesicherter Stand: die höchste erreichte Stufe der Straße
export const trophyFloor = best => ROAD.filter(r => r.at <= best).reduce((a, r) => Math.max(a, r.at), 0);
export const medalOf = best => [...ROAD].reverse().find(r => r.medal && r.at <= best)?.medal || null;
export function trophyLoss(t, share = 1) { return Math.ceil(Math.min(TROPHY.lossMax, TROPHY.lossBase + Math.floor(t / TROPHY.lossPer)) * share); }

// Trophäen einer Partie. r: { m, won, place, n, teams, now }. Liefert { delta, base, first, bonus, loss, floor, road: [neu erreichte Stufen] }
export function applyTrophies(tr, r) {
  const res = { delta: 0, base: 0, first: false, bonus: 0, loss: 0, floor: 0, road: [] };
  if (!r.m) return res;                                               // Übungstisch und Turnier: keine Trophäen
  const day = utcDay(r.now);
  if (r.won) {
    res.base = TROPHY.win;
    if (tr.lastWinDay !== day) { res.first = true; res.base *= TROPHY.firstWinMult; tr.lastWinDay = day; }
    const min = bonusMinMult(tr.cur);
    if (r.m >= min) res.bonus = Math.min(TROPHY.bonusMax, 2 * (1 + Math.floor(Math.log2(r.m / min))));
    res.delta = res.base + res.bonus;
  } else {
    // Vierertisch: Platz 2 ist neutral, Platz 3 verliert die Hälfte, Letzter alles; Teams/Zweier: Verlierer alles
    const share = r.teams || r.n <= 2 ? 1 : r.place === r.n - 1 ? 1 : r.place >= 2 ? 0.5 : 0;
    if (share) {
      res.floor = trophyFloor(tr.best);
      res.loss = Math.min(trophyLoss(tr.cur, share), Math.max(0, tr.cur - res.floor));
      res.delta = res.loss ? -res.loss : 0;
    }
  }
  tr.cur += res.delta;
  tr.best = Math.max(tr.best, tr.cur);
  while (tr.road < ROAD.length && ROAD[tr.road].at <= tr.best) res.road.push(ROAD[tr.road++]);
  return res;
}
