// Karten und Decks – reine Daten, keine Logik mit Zufall.
// Farben: 0 Rot (Kreis), 1 Gelb (Dreieck), 2 Grün (Quadrat), 3 Blau (Stern); -1 = schwarz (Joker-Familie)
export const COLORS = ["rot", "gelb", "gruen", "blau"];
export const COLOR_NAMES = ["Rot", "Gelb", "Grün", "Blau"];

// Kartenarten. Farbig: n (Zahl), d2 (+2), skip, rev, clear (Farbräumer), dclear (Doppelräumer, Haupt- + Zweitfarbe),
// dskip (Doppel-Aussetzen), fuse (Zündschnur). Schwarz: w (Joker), w4, w6, wr4 (Wende +4), wr6 (Wende +6),
// trick (Falle), punch (Konter), press (Farbdruck), wclear (Joker-Räumer), swap (Handtausch), half (Halbteiler)
export const WILD_KINDS = new Set(["w", "w4", "w6", "wr4", "wr6", "trick", "punch", "press", "wclear", "swap", "half"]);
export const DRAW_VALUE = { d2: 2, w4: 4, wr4: 4, w6: 6, wr6: 6 };
export const KIND_NAMES = {
  n: "Zahl", d2: "+2", skip: "Aussetzen", rev: "Richtungswechsel", clear: "Farbräumer", dclear: "Doppelräumer",
  dskip: "Doppel-Aussetzen", fuse: "Zündschnur", w: "Joker", w4: "Joker +4", w6: "Joker +6", wr4: "Wende +4",
  wr6: "Wende +6", trick: "Falle", punch: "Konter", press: "Farbdruck", wclear: "Joker-Räumer", swap: "Handtausch", half: "Halbteiler",
};
export const KIND_HELP = {
  d2: "Der Nächste zieht 2 Karten und setzt aus.",
  skip: "Der Nächste setzt aus.",
  rev: "Die Spielrichtung dreht sich.",
  clear: "Du legst zusätzlich alle anderen Karten dieser Farbe ab.",
  dclear: "Passt auf Haupt- oder Zweitfarbe. Auf der Hauptfarbe gelegt: alle Karten beider Farben ab, sonst nur die der Hauptfarbe. Weiter geht es mit der Hauptfarbe.",
  dskip: "Die nächsten zwei Spieler setzen aus.",
  fuse: "Zündet nach 5–7 Zügen. Wer dann dran ist, zieht 2. Liegen mehrere, können bis zu 3 zusammen platzen.",
  w: "Du wählst die Farbe.",
  w4: "Farbe wählen, der Nächste zieht 4. Nur erlaubt, wenn du keine Karte der aktuellen Farbe hast – sonst kann er dich prüfen.",
  w6: "Farbe wählen, der Nächste zieht 6.",
  wr4: "Richtung dreht sich, Farbe wählen, der neue Nächste zieht 4.",
  wr6: "Richtung dreht sich, Farbe wählen, der neue Nächste zieht 6.",
  trick: "Farbe wählen. Wer als Nächstes vom Stapel zieht, zieht 3 Karten extra (nicht bei der Strafe fürs Vergessen des Rufs).",
  punch: "Wartet ein Zieh-Stapel auf dich, prallt er zurück: Die Richtung dreht sich und wer zuletzt gelegt hat, zieht ihn – außer er kontert selbst. Ohne Stapeln-Regel geht das nur gegen +4. Sonst nur Farbwahl.",
  press: "Farbe wählen. Kann der Nächste nicht legen, bist du gleich noch einmal dran.",
  wclear: "Farbe wählen und alle deine Karten dieser Farbe ablegen.",
  swap: "Tausche deine ganze Hand mit einem Gegner.",
  half: "Gib die Hälfte deiner Karten (abgerundet) reihum an die Gegner.",
};

// Punkte bei Wertung: Zahl = Augenwert, farbige Aktion 20, schwarze Karte 50
export const cardPoints = c => c.k === "n" ? c.v : (c.c < 0 ? 50 : 20);
export const isWild = c => c.c < 0;
export const drawValue = c => DRAW_VALUE[c.k] || 0;

// Bausteine: Liste von [kind, color|-1, value, anzahl, color2]
function add(list, k, c, v, n, c2) { for (let i = 0; i < n; i++) list.push({ k, c, v, c2 }); }
function perColor(list, k, n, v) { for (let c = 0; c < 4; c++) add(list, k, c, v, n); }
function numbers(list, zeroPer, otherPer) { for (let c = 0; c < 4; c++) { add(list, "n", c, 0, zeroPer); for (let v = 1; v <= 9; v++) add(list, "n", c, v, otherPer); } }

// Deck-Typen (Zusammensetzung aus der Analyse, Namen eigen)
export const DECKS = {
  // Grundspiel 108: je Farbe eine 0, 1–9 doppelt, +2/Aussetzen/Richtung doppelt; 4 Joker, 4 Joker +4
  basis: () => { const l = []; numbers(l, 1, 2); perColor(l, "d2", 2); perColor(l, "skip", 2); perColor(l, "rev", 2); add(l, "w", -1, 0, 4); add(l, "w4", -1, 0, 4); return l; },
  // Doppeldeck-Basis 144: Zahlen 0–9 je zweimal pro Farbe, Aktionen je 4 pro Farbe, 8 Joker, 8 Joker +4
  doppel: () => { const l = []; numbers(l, 2, 2); perColor(l, "d2", 4); perColor(l, "skip", 4); perColor(l, "rev", 4); add(l, "w", -1, 0, 8); add(l, "w4", -1, 0, 8); return l; },
  // Nachbarteam 228
  nachbar: () => { const l = []; numbers(l, 2, 2); perColor(l, "d2", 4); perColor(l, "skip", 8); perColor(l, "rev", 12); perColor(l, "clear", 8); add(l, "w", -1, 0, 8); add(l, "w4", -1, 0, 12); return l; },
  // Eskalation 196 (+ Zusatzkarten der Regeln)
  eskalation: () => { const l = []; numbers(l, 2, 2); perColor(l, "d2", 8); perColor(l, "skip", 4); perColor(l, "rev", 4); perColor(l, "clear", 8); add(l, "w6", -1, 0, 6); add(l, "wr4", -1, 0, 14); return l; },
  // Überleben 220: kein normaler Joker
  ueberleben: () => { const l = []; numbers(l, 2, 2); perColor(l, "d2", 8); perColor(l, "skip", 4); perColor(l, "rev", 4); perColor(l, "clear", 8); add(l, "w4", -1, 0, 12); add(l, "swap", -1, 0, 16); add(l, "half", -1, 0, 16); return l; },
};

// Zusatzkarten je Regel (werden zum Deck gemischt)
export const EXTRA = {
  clear: l => perColor(l, "clear", 4),                                            // 16
  dclear: l => { for (const [a, b] of [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]]) { add(l, "dclear", a, 0, 1, b); add(l, "dclear", b, 0, 1, a); } }, // 12
  trick: l => add(l, "trick", -1, 0, 4),
  fuse: l => perColor(l, "fuse", 4),                                              // 16
  punch: l => add(l, "punch", -1, 0, 4),
  press: l => add(l, "press", -1, 0, 4),
  w6: l => add(l, "w6", -1, 0, 8),
  wr6: l => add(l, "wr6", -1, 0, 4),
  wr4: l => add(l, "wr4", -1, 0, 4),
  wclear: l => add(l, "wclear", -1, 0, 4),
  dskip: l => perColor(l, "dskip", 2),                                            // 8
};

// Deck in fester Reihenfolge bauen und IDs vergeben (die Reihenfolge ist Teil der Nachprüfbarkeit)
export function buildDeck(type, extras = []) {
  const l = DECKS[type]();
  for (const e of extras) EXTRA[e](l);
  return l.map((c, i) => ({ id: i, k: c.k, c: c.c, v: c.v ?? 0, ...(c.c2 !== undefined ? { c2: c.c2 } : {}) }));
}

export function cardLabel(c) {
  if (c.k === "n") return COLOR_NAMES[c.c] + " " + c.v;
  if (c.c < 0) return KIND_NAMES[c.k];
  if (c.k === "dclear") return KIND_NAMES[c.k] + " " + COLOR_NAMES[c.c] + "/" + COLOR_NAMES[c.c2];
  return KIND_NAMES[c.k] + " " + COLOR_NAMES[c.c];
}
