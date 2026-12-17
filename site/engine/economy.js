// Chips – reines Spielgeld. Nicht kaufbar, nicht auszahlbar. Alle Zahlen stehen offen auf der Seite „Regeln & Zahlen“.
// Abrechnung nach dem Vorbild „Punkte × Multiplikator“, Verteilung praktisch als Nullsumme unter den Spielern.
// Die einzige Senke ist die kleine Gebühr. Keine Kopplung an Kontostand, Kaufverhalten oder Gewinnquote.

export const START_CHIPS = 500;
export const FEE_FACTOR = 5;                         // Gebühr = 5 × M (Original: 15 × M)
export const MIN_LOSS = { third: 40, fourth: 60, team: 40, two: 40 };
export const LOAN = { below: 100, amount: 300, owe: 400, share: .25, maxM: 4, max: 800, keep: 100 };   // Kredithai, siehe unten
export const DAILY = [50, 50, 50, 50, 50, 50, 300];  // Tag 1–7, danach von vorn; ein verpasster Tag setzt nichts zurück

// Einsätze – wie im Original für alle gleich, ob online oder ohne Netz gegen Bots: ×1, ×4, ×20, ×80 (Einlass = Mindestguthaben).
// Platz 0 ist der Tisch ohne Einsatz (nur intern: Labor, Turnier) – im Menü wird er nicht angeboten.
const STAKE_LADDER = [
  { m: 0, entry: 0, level: 1 },
  { m: 1, entry: 100, level: 1 }, { m: 4, entry: 400, level: 4 }, { m: 20, entry: 1500, level: 5 }, { m: 80, entry: 6000, level: 7 },
];
// (zwei Namen, eine Leiter: Spielarten verweisen über modes.ladder darauf)
export const LADDERS = { grund: STAKE_LADDER, doppel: STAKE_LADDER };
// Online „Schnelles Spiel“ nutzt dieselben Stufen – eine Quelle für App und Server (hub.js/matcher.js importieren sie).
// Abgerechnet wird auf jedem Gerät mit denselben Regeln (settle): für jeden Menschen gilt der Höchstverlust als Guthaben
// (so rechnen alle gleich, ohne dass jemand sein Guthaben meldet); das eigene echte Guthaben fällt danach höchstens auf 0.
export const QUICK_TABLES = STAKE_LADDER.slice(1);
export const QUICK_STAKES = QUICK_TABLES.map(t => t.m);
// alle Spielarten, die online gehen (Tages-/Wochenregeln und Labor nur lokal: Datum bzw. eigene Auswahl)
export const QUICK_MODES = ["grund", "doppel", "paar", "startwahl", "eskalation", "nachbar", "ueberleben"];
// Comeback-Tisch: nur unter 100 Chips. ×1 ohne Gebühr; du verlierst höchstens, was du hast, die Bots zahlen bis zum Deckel
// (100 je Platz). Man kommt damit wieder hoch – aber Sieg für Sieg, nicht auf einen Schlag: sonst wäre Pleitegehen egal.
export const COMEBACK = { below: 100, m: 1, entry: 100, level: 1, noFee: true, comeback: true };
// Chips, die gerade am Pokertisch liegen (wallet.table), zählen beim „zu wenig Chips“ mit – sonst gäbe es Kredit fürs Hinsetzen
export const ownedChips = wallet => wallet.chips + (wallet.table || 0);
export const comebackOpen = wallet => ownedChips(wallet) < COMEBACK.below;
export const fee = m => FEE_FACTOR * m;
const feeOf = table => table.noFee ? 0 : fee(table.m);
// Verlust ist auf den Einlass gedeckelt – so steht der maximale Verlust vor der Partie fest
export const maxLoss = table => table.m ? feeOf(table) + table.entry : 0;

// Abrechnung. ranking: Sitzplätze nach Platz; points: Handpunkte je Sitz; balances: Guthaben je Sitz (Bots: Infinity)
// Liefert delta je Sitz (inkl. Gebühr), fee je Sitz, win/loss vor Gebühr, broke (Verlust durch Guthaben begrenzt).
export function settle({ ranking, points, table, balances, teams = null, teamOf = q => q }) {
  const n = ranking.length, M = table.m;
  const res = { delta: Array(n).fill(0), fee: Array(n).fill(0), gain: Array(n).fill(0), broke: Array(n).fill(false) };
  if (!M) return res;
  const bal = [...balances];
  for (let q = 0; q < n; q++) { const f = Math.min(feeOf(table), Math.max(0, bal[q])); res.fee[q] = f; bal[q] -= f; }
  const lose = (q, raw) => {
    let amt = Math.min(raw, table.entry);
    if (amt > bal[q]) { amt = Math.max(0, bal[q]); res.broke[q] = true; }
    res.gain[q] -= amt; return amt;
  };
  const P = ranking.map(q => points[q]);
  if (teams) {
    const wt = teamOf(ranking[0]);
    const winners = ranking.filter(q => teamOf(q) === wt), losers = ranking.filter(q => teamOf(q) !== wt);
    const teamPts = losers.reduce((a, q) => a + points[q], 0);
    let pool = 0;
    for (const q of losers) pool += lose(q, Math.max(teamPts, MIN_LOSS.team) * M);
    const half = Math.floor(pool / winners.length);
    winners.forEach((q, i) => { res.gain[q] += i === 0 ? pool - half * (winners.length - 1) : half; });
  } else if (n === 2) {
    const pool = lose(ranking[1], Math.max(P[1], MIN_LOSS.two) * M);
    res.gain[ranking[0]] += pool;
  } else if (n === 3) {
    const pool = lose(ranking[1], Math.max(P[1], MIN_LOSS.third) * M) + lose(ranking[2], Math.max(P[2], MIN_LOSS.fourth) * M);
    res.gain[ranking[0]] += pool;
  } else {
    // Vierertisch: Platz 3 und 4 zahlen, Platz 1 bekommt die Hälfte plus Bonus, Platz 2 den Rest
    const pool = lose(ranking[2], Math.max(P[2], MIN_LOSS.third) * M) + lose(ranking[3], Math.max(P[3], MIN_LOSS.fourth) * M);
    const bonusPts = Math.floor(Math.min(Math.max(1.5 * (P[1] - P[0]), 20), 0.25 * Math.max(P[2] + P[3] - 2 * P[0], 100)));
    const half = Math.floor(pool / 2);
    const first = Math.min(pool, half + bonusPts * M);
    res.gain[ranking[0]] += first;
    res.gain[ranking[1]] += pool - first;
  }
  for (let q = 0; q < n; q++) res.delta[q] = res.gain[q] - res.fee[q];
  return res;
}

// Kredithai: unter 100 Chips leiht er 300 und will 400 zurück. Von jedem Gewinn (UNOK-Partie, Pokertisch) behält er ein Viertel, bis
// alles bezahlt ist. Wer wieder blank ist, bekommt noch einmal etwas, bis höchstens 800 offen sind. Solange du ihm etwas schuldest:
// kein Shop, keine Tische über ×4.
export const loanOpen = wallet => ownedChips(wallet) < LOAN.below && (wallet.debt || 0) + LOAN.owe <= LOAN.max;
export function takeLoan(wallet) {
  if (!loanOpen(wallet)) return 0;
  wallet.chips += LOAN.amount; wallet.debt = (wallet.debt || 0) + LOAN.owe; return LOAN.amount;
}
// Anteil eines Gewinns abgeben (einzige Stelle dafür: scoreGame und standUp rufen sie auf) – liefert, was er bekommen hat
export function repay(wallet, win) {
  const n = Math.min(wallet.debt || 0, wallet.chips, Math.ceil(Math.max(0, win) * LOAN.share)); if (!(n > 0)) return 0;
  wallet.chips -= n; wallet.debt -= n; return n;
}
// von selbst bezahlen: alles – oder einen Teil, aber nie so viel, dass es nicht mehr für den kleinsten Tisch reicht
export const payable = wallet => { const d = wallet.debt || 0; return wallet.chips >= d ? d : Math.max(0, wallet.chips - LOAN.keep); };
export function payDebt(wallet) { const n = payable(wallet); wallet.chips -= n; wallet.debt = (wallet.debt || 0) - n; return n; }

// Rang nach Vermögen (Guthaben + Chips am Pokertisch − Schulden). Er steigt und fällt mit dem, was du hast.
export const RANKS = [[-Infinity, "Abgebrannt"], [100, "Kleingeld"], [1000, "Zocker"], [3000, "Stammgast"], [10000, "Kartenhai"], [30000, "High Roller"], [100000, "Casinoboss"]];
export const worth = wallet => ownedChips(wallet) - (wallet.debt || 0);
export function rankOf(wallet) { const w = worth(wallet), i = RANKS.findLastIndex(([min]) => w >= min); return { i, name: RANKS[i][1], next: RANKS[i + 1] || null, worth: w }; }

// Tagesbonus: einmal pro Kalendertag (lokal), Tageszähler läuft einfach weiter
const dayKey = d => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
export function dailyState(wallet, now = new Date()) {
  const can = wallet.dailyLast !== dayKey(now);
  const idx = Math.max(0, Math.floor(wallet.dailyCount || 0)) % DAILY.length;
  return { can, day: idx + 1, amount: DAILY[idx] };
}
export function claimDaily(wallet, now = new Date()) {
  const st = dailyState(wallet, now);
  if (!st.can) return 0;
  wallet.dailyLast = dayKey(now); wallet.dailyCount = (wallet.dailyCount || 0) + 1; wallet.chips += st.amount;
  return st.amount;
}
// Übungssieg (Tisch ohne Einsatz, nicht Tagesdeck/Turnier): +30 Chips, höchstens 5× pro Kalendertag (lokal)
export const PRACTICE = { reward: 30, perDay: 5 };
export function practiceState(wallet, now = new Date()) {
  const used = wallet.practiceDay === dayKey(now) ? Math.max(0, Math.floor(wallet.practiceN || 0)) : 0;
  return { left: Math.max(0, PRACTICE.perDay - used), amount: PRACTICE.reward };
}
export function claimPractice(wallet, now = new Date()) {
  const st = practiceState(wallet, now);
  if (!st.left) return 0;
  const day = dayKey(now);
  wallet.practiceN = (wallet.practiceDay === day ? wallet.practiceN || 0 : 0) + 1; wallet.practiceDay = day; wallet.chips += PRACTICE.reward;
  return PRACTICE.reward;
}
export const newWallet = () => ({ chips: START_CHIPS, debt: 0, peak: START_CHIPS, dailyLast: null, dailyCount: 0, practiceDay: null, practiceN: 0 });
export const debtBlocks = (wallet, table) => (wallet.debt || 0) > 0 && table.m > LOAN.maxM;
export const canEnter = (wallet, table) => wallet.chips >= table.entry && !debtBlocks(wallet, table);
