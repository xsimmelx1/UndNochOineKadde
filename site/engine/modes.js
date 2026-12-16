// Spielmodi als Daten. Jeder Modus = Deck + Zusatzkarten + Regeln + Sitzordnung.
export const HOUSE_RULES = [
  { key: "stack", name: "Stapeln", help: "+2 auf +2 geht immer. Mit dieser Regel zusätzlich: Auf eine Zieh-Karte darfst du jede andere Zieh-Karte legen – egal ob höher oder niedriger (+2, +4, Wende +4, +6, Wende +6). Ein farbiges +2 passt aber nur auf ein +2 oder in der gewünschten Farbe (grünes +2 nicht auf ein +4 mit Wunsch Blau). Die Zahlen werden zusammengezählt. Wer nicht stapelt, zieht alles und setzt aus." },
  { key: "sevenZero", name: "0-7-Tausch", help: "Bei einer 0 geben alle ihre Hand an den Nächsten weiter. Bei einer 7 tauschst du die Hand mit einem Spieler deiner Wahl." },
  { key: "force", name: "Zwangsspiel", help: "Ziehst du eine passende Karte, wird sie sofort gelegt." },
  { key: "clear", name: "Farbräumer", help: "16 Farbräumer im Deck: Damit legst du alle Karten dieser Farbe auf einmal ab.", extra: "clear" },
  { key: "jumpIn", name: "Reinwerfen", help: "Liegt genau deine Karte (gleiche Farbe und Zahl/Art) oben, darfst du sie außer der Reihe werfen." },
];

// Regel der Woche – 13 feste Varianten, die Woche des Jahres entscheidet (für alle gleich, nachvollziehbar)
export const WEEKLY = [
  { name: "Volles Doppeldeck", extras: ["clear"], rules: { stack: true } },
  { name: "Doppelräumer", extras: ["dclear"], rules: { stack: true } },
  { name: "Falle", extras: ["trick", "clear"], rules: { stack: true } },
  { name: "Zündschnur & Wende", extras: ["fuse", "wr4", "wclear", "clear"], rules: { stack: true } },
  { name: "Konter", extras: ["punch", "clear"], rules: { stack: true } },
  { name: "Falle & Doppelräumer", extras: ["trick", "dclear"], rules: { stack: true } },
  { name: "Zündschnur & Doppelräumer", extras: ["fuse", "dclear"], rules: { stack: true } },
  { name: "Konter & Doppelräumer", extras: ["punch", "dclear"], rules: { stack: true } },
  { name: "Farbdruck", extras: ["press", "clear"], rules: { stack: true } },
  { name: "Joker +6", extras: ["w6", "clear"], rules: { stack: true } },
  { name: "Wende-Chaos", extras: ["wr6", "wr4", "w6", "clear"], rules: { stack: true } },
  { name: "Räum-Joker", extras: ["wclear", "w6", "clear"], rules: { stack: true } },
  { name: "Tausch-Eskalation", extras: ["wr4", "w6", "clear"], rules: { stack: true, sevenZero: true } },
];
// Tagesregeln – nach dem Vorbild der wechselnden „Spaßregeln“: Kombinationen aus Stapeln, 0-7, Zwangsspiel und Farbräumer,
// der Wochentag (UTC) entscheidet. Index 0 = Montag.
export const DAY_RULES = [
  { name: "Stapeln & Tauschen", extras: [], rules: { stack: true, sevenZero: true } },
  { name: "Zwang & Räumer", extras: ["clear"], rules: { force: true } },
  { name: "Stapel-Räumer", extras: ["clear"], rules: { stack: true, force: true } },
  { name: "Tausch-Räumer", extras: ["clear"], rules: { sevenZero: true } },
  { name: "Zwangstausch", extras: [], rules: { stack: true, force: true, sevenZero: true } },
  { name: "Alles an", extras: ["clear"], rules: { stack: true, force: true, sevenZero: true } },
  { name: "Sonntagsmix", extras: ["clear"], rules: { stack: true, sevenZero: true } },
];
export const dayIndex = (date = new Date()) => (date.getUTCDay() + 6) % 7;
export const DAY_NAMES = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
export function dayRulesText(d) {
  const r = d.rules, x = [r.stack && "Stapeln", r.sevenZero && "0-7-Tausch", r.force && "Zwangsspiel", d.extras.includes("clear") && "Farbräumer"].filter(Boolean);
  return x.join(", ");
}
export function weekIndex(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));   // UTC wie dayIndex: für alle gleich
  const day = d.getUTCDay() || 7; d.setUTCDate(d.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - y0) / 86400000 + 1) / 7);
  return week % WEEKLY.length;
}

// Wochenend-Modus: nur Freitag bis Sonntag (UTC wie Tages- und Wochenregeln)
export const weekendOpen = (date = new Date()) => dayIndex(date) >= 4;
export const modeOpen = (k, date) => !MODES[k]?.weekend || weekendOpen(date);

export const MODES = {
  grund: { name: "Grundspiel", short: "108 Karten, klassische Regeln", deck: "basis", extras: [], rules: {}, houseRules: true, level: 1, ladder: "grund" },
  tagesdeck: { name: "Tagesdeck", short: "Ein Deck für alle – jeden Tag neu", deck: "basis", extras: [], rules: {}, dailyDeck: true, level: 2, ladder: null },
  doppel: { name: "Doppeldeck", short: "160 Karten, Stapeln, Farbräumer", deck: "doppel", extras: ["clear"], rules: { stack: true }, level: 2, ladder: "doppel" },
  tag: { name: "Tagesregeln", short: "Jeden Tag andere Hausregeln", deck: "basis", daily: true, level: 3, ladder: "grund" },
  paar: { name: "Paartisch", short: "2 gegen 2 mit Bot-Partner gegenüber", deck: "basis", extras: [], rules: {}, teams: "gegenueber", houseRules: true, level: 3, ladder: "grund" },
  startwahl: { name: "Startauswahl", short: "3 Karten + 4 Wahlrunden aus offenen Karten", deck: "doppel", extras: ["clear"], rules: { stack: true, draft: true }, level: 5, ladder: "doppel" },
  woche: { name: "Regel der Woche", short: "Wöchentlich wechselnde Sonderkarten", deck: "doppel", weekly: true, level: 6, ladder: "doppel" },
  wochenende: { name: "Wildes Wochenende", short: "Nur Freitag bis Sonntag: Joker +6, Konter, Farbdruck, 0-7, Reinwerfen", deck: "doppel", extras: ["clear", "w6", "punch", "press"], rules: { stack: true, sevenZero: true, jumpIn: true }, weekend: true, level: 5, ladder: "doppel" },
  eskalation: { name: "Eskalation", short: "224 Karten, +6, 0-7, Reinwerfen", deck: "eskalation", extras: ["wr4", "w6", "clear"], rules: { stack: true, sevenZero: true, jumpIn: true }, level: 8, ladder: "doppel" },
  nachbar: { name: "Nachbarteam", short: "2 gegen 2, Partner sitzt neben dir", deck: "nachbar", extras: [], rules: { stack: true }, teams: "nachbar", level: 9, ladder: "doppel" },
  ueberleben: { name: "Überleben", short: "Ab 16 Karten raus, Countdown-Zwangskarten", deck: "ueberleben", extras: [], rules: { stack: true, survival: true }, noClock: true, level: 9, ladder: "grund" },
  labor: { name: "Sonderkarten-Labor", short: "Stell dir Sonderkarten und Regeln selbst zusammen", deck: "doppel", extras: [], rules: {}, custom: true, houseRules: true, level: 4, ladder: null },
};
export const SPECIALS = [
  { key: "trick", name: "Falle" }, { key: "fuse", name: "Zündschnur" }, { key: "punch", name: "Konter" }, { key: "press", name: "Farbdruck" },
  { key: "w6", name: "Joker +6" }, { key: "wr4", name: "Wende +4" }, { key: "wr6", name: "Wende +6" }, { key: "wclear", name: "Joker-Räumer" },
  { key: "dclear", name: "Doppelräumer" }, { key: "dskip", name: "Doppel-Aussetzen" },
];

// Konfiguration für die Engine bauen
// Schnelles Spiel (online und gegen Bots gleich): klassisch mit Stapeln (+2 auf +2 usw.) – so erwarten es die meisten
export const QUICK_HOUSE = { stack: true };
export function buildConfig(modeKey, opts = {}) {
  const m = MODES[modeKey];
  let extras = [...(m.extras || [])], rules = { ...(m.rules || {}) };
  if (m.weekly) { const w = WEEKLY[opts.week ?? weekIndex()]; extras = [...w.extras]; rules = { ...w.rules }; }
  if (m.daily) { const d = DAY_RULES[opts.day ?? dayIndex()]; extras = [...d.extras]; rules = { ...d.rules }; }
  if (m.houseRules || m.custom) {
    for (const h of HOUSE_RULES) if (opts.house?.[h.key]) { if (h.extra) { if (!extras.includes(h.extra)) extras.push(h.extra); } else rules[h.key] = true; }
  }
  if (m.custom && opts.specials) for (const k of opts.specials) if (!extras.includes(k)) extras.push(k);
  const players = opts.players || [{ name: "Du", bot: false }, { name: "Bot Ada", bot: "mittel" }, { name: "Bot Bo", bot: "mittel" }, { name: "Bot Cem", bot: "mittel" }];
  rules.stack2 = true;                    // +2 auf +2 geht immer, in jedem Modus (Stapeln-Regel erlaubt darüber hinaus alle Zieh-Karten)
  const cfg = { mode: modeKey, deck: m.deck, extras, rules, teams: m.teams || null, players };
  // Partie-Uhr in Sekunden (Original: 180 s); Überleben hat seinen eigenen Countdown
  if (opts.matchTime && !m.noClock) cfg.matchTime = opts.matchTime;
  if (opts.handSize) cfg.handSize = opts.handSize;
  return cfg;
}
