// Story „Fünf Asse“: fünf Welten, jede in ihrer eigenen Optik, je drei Tische (Hinterhof, Keller, Casino). Gespielt wird mit einem eigenen
// Stapel, das Guthaben bleibt unberührt; für jeden neuen Stern gibt es Chips. Wer pleite ist, bekommt einmal einen neuen Stapel (kostet einen Stern). Reine Daten und Regeln, Anzeige in ui/story.js.
// goal: hands = so viele Hände überstehen · chips = auf so viele kommen · show/bluff = Hände mit/ohne Aufdecken gewinnen · beat = lead muss pleitegehen (egal, wer ihn ausnimmt)
// par: bis zu so vielen Händen gibt es 3 Sterne, bis zum Doppelten 2. foes: wer sitzt; lead führt das Gespräch und ist bei „beat“ das Ziel.
const T = (t, place, variant, lead, others, goal, par, say, win, o = {}) => ({ t, place, variant, lead, foes: [others[0], lead, ...others.slice(1)], goal: { k: goal[0], n: goal[1] || 0 }, par, say, win, ...o });
export const WORLDS = [
  { look: "strich", name: "Die Linie", ace: 0, intro: ["Eben hast du noch Karten gemischt. Dann ging das Licht aus.", "Als es wieder angeht, besteht die Welt nur noch aus Strichen. Die Farben sind weg. Und die fünf Asse aus deinem Deck auch.", "Auf dem Tisch liegt ein Zettel: „Hol sie dir zurück. M. R.“"],
    stages: [
      T("Nur ein Strich", "hof", "holdem", "Ratte", ["Dosen-Dieter", "Der Lange", "Kippe"], ["hands", 6], 0, "Suchst du was? Asse? Setz dich erst mal. Wer hier sechs Hände übersteht, dem flüstere ich was.", "Zäh bist du. Geh in den Keller. Frag nach einem mit einem Auge."),
      T("Halb gesehen", "keller", "draw", "Einauge", ["Kohlen-Karl", "Schweige-Gitta", "Der Buchhalter"], ["chips", 150], 10, "Ich hab gesehen, wer die Asse hat. Halb jedenfalls. Bei 150 Chips seh ich gleich viel besser.", "Das Kreuz-Ass ist im Casino. Der Mann heißt Bluff. Und so redet er auch."),
      T("Vielleicht die Wahrheit", "casino", "holdem", "Monsieur Bluff", ["Diamant-Dora", "Frau Doktor", "Silberzunge"], ["beat"], 14, "Ein Ass? Ich? Niemals. Oder doch? Nimm mir alles ab, dann weißt du es.", "Na gut. Das war die Wahrheit. Hier, dein Kreuz-Ass."),
    ], end: ["Kaum hältst du das Ass in der Hand, läuft Farbe in die Linien."] },
  { look: "trick", name: "Der Trickfilm", ace: 1, intro: ["Alles ist bunt. Und alles ist flach wie ein Blatt Papier."],
    stages: [
      T("Bunt, aber platt", "hof", "holdem", "Zahnlos-Ede", ["Pfützen-Paula", "Ratte", "Dosen-Dieter"], ["chips", 160], 11, "Huch, ich bin ja bunt! Und platt. Egal. Komm auf 160 Chips, forher verrat ich nix.", "Fauber! Geh runter zu Kohlen-Karl. Der weif, wer glänzt."),
      T("Karten auf den Tisch", "keller", "holdem", "Kohlen-Karl", ["Schrauben-Uwe", "Stumpfe Klinge", "Einauge"], ["show", 2], 14, "Reden kann jeder. Ich will Karten sehen. Zweimal aufdecken, zweimal gewinnen.", "Ordentlich Feuer! Das Karo-Ass trägt der Graf am Revers. Der Angeber."),
      T("Standesgemäß pleite", "casino", "holdem", "Graf Zaster", ["Diamant-Dora", "Silberzunge", "Monsieur Bluff"], ["beat"], 16, "Dieses Ass? Eine Anstecknadel. Unverkäuflich. Verspielen könnte ich sie natürlich. Rein theoretisch.", "Theorie und Praxis liegen näher beieinander, als ich dachte. Das Karo-Ass, bitte sehr.", { chips: 120 }),
    ], end: ["Zwei Asse. Irgendwo knallt es. In Großbuchstaben."] },
  { look: "comic", name: "Wumm!", ace: 2, intro: ["Punkte, Tusche, Knallfarben. Hier flüstert niemand."],
    stages: [
      T("Wer lauter guckt", "hof", "holdem", "Narben-Nico", ["Die Elster", "Pfützen-Paula", "Kippe"], ["bluff", 3], 16, "BAMM! Hier gewinnt, wer lauter guckt. Dreimal sollen alle passen, nur weil du es willst.", "PUH! Du hast mich ohne Karten umgehauen."),
      T("In Streifen", "keller", "draw", "Stumpfe Klinge", ["Schrauben-Uwe", "Die Witwe", "Kohlen-Karl"], ["beat"], 16, "ZACK! Ich schneid dich in Streifen. Oder du mich. Einer geht hier leer raus.", "AUTSCH! Das Herz-Ass? Liegt bei Lady Karat. Hinter Glas."),
      T("Ein Herz aus Glas", "casino", "holdem", "Lady Karat", ["Graf Zaster", "Frau Doktor", "Madame Rouge"], ["beat"], 18, "Ein Herz kann man nicht stehlen, Schätzchen. Nur gewinnen.", "Ein Herz mit Kratzer. Nimm es, bevor ich es mir anders überlege.", { chips: 140 }),
    ], end: ["Drei Asse. Die harten Kanten werden weich, und alles fängt an zu glänzen."] },
  { look: "spiel", name: "Die Spielzeug\u00ADkiste", ace: 3, intro: ["Rund, weich, freundlich. Fast alles jedenfalls."],
    stages: [
      T("Glitzerkram", "hof", "holdem", "Die Elster", ["Zahnlos-Ede", "Der Lange", "Narben-Nico"], ["chips", 200], 14, "Wie hier alles glänzt! Zweihundert Chips will ich bei dir glitzern sehen.", "Schade, die hätte ich gern geklaut. Frag die Witwe. Die sammelt Verlorenes."),
      T("Schwarz steht ihr", "keller", "holdem", "Die Witwe", ["Schweige-Gitta", "Onkel Toni", "Einauge"], ["beat"], 18, "Mein Mann hat gegen M. R. gespielt. Seitdem trage ich Schwarz. Sogar in der Spielzeugkiste.", "Er hätte dich gemocht. Das Pik-Ass hat der Baron. Pass auf dich auf."),
      T("Schloss ohne Riegel", "casino", "holdem", "Der Baron", ["Lady Karat", "Monsieur Bluff", "Graf Zaster"], ["beat"], 20, "Mein Schloss steht auf dem Spiel. Schon wieder. Dein Pik-Ass ist übrigens der Türklopfer.", "Weg ist das Schloss. Und der Türklopfer auch.", { chips: 160 }),
    ], end: ["Vier Asse. Du riechst Rauch. Das Feuer ist warm. Das hier ist echt."] },
  { look: "foto", name: "Die echte Welt", ace: 4, intro: ["Nasser Stein, altes Leder, kalter Rauch. Du bist wieder da, wo alles angefangen hat. Und irgendwo hier sitzt M. R."],
    stages: [
      T("Von ganz oben", "hof", "holdem", "Der Lange", ["Kippe", "Narben-Nico", "Ratte"], ["beat"], 16, "Von hier oben hab ich alles gesehen. Sie hat die Asse selbst verteilt, an uns alle. Sie wollte wissen, wie weit du kommst.", "Tief gefallen. Geh rein. Onkel Toni hat den Schlüssel."),
      T("Ein Angebot", "keller", "draw", "Onkel Toni", ["Der Buchhalter", "Die Witwe", "Schweige-Gitta"], ["beat"], 20, "Madame empfängt nur Leute, die mich geschlagen haben. Nichts Persönliches.", "Das war ein gutes Spiel. Die Treppe hoch, dann links. Grüß sie von mir.", { chips: 150 }),
      T("Das fünfte Ass", "casino", "holdem", "Madame Rouge", ["Der Baron", "Lady Karat", "Silberzunge"], ["beat"], 24, "Da bist du ja. Vier Asse, nicht schlecht. Das fünfte ist meins: das im Ärmel. Wird dir warm?", "Merci beaucoup. So lange hat mich niemand geschlagen. Behalt das Ass. Du weißt, wohin damit.", { chips: 200 }),
    ], end: ["Fünf Asse. Vier davon gehören ins Deck.", "Das fünfte steckst du in den Ärmel. Man weiß ja nie."] },
];
export const STAGES = WORLDS.flatMap((w, i) => w.stages.map((x, k) => ({ ...x, w: i, i: k, no: i * 3 + k })));
export const STACK = 100, RAISE_EVERY = 8, STAR_CHIPS = 20;
export const worldOf = no => WORLDS[Math.floor(no / 3)];
// Einsätze steigen alle acht Hände (1/2 → 2/4 → 4/8 → 8/16): Ein Tisch dauert Minuten, keine Stunde
export const stepOf = no => 2 ** Math.min(3, Math.floor(Math.max(0, no - 1) / RAISE_EVERY));
export const blindsOfStory = s => { const k = stepOf(s.no + (s.hand ? 0 : 1)); return [k, 2 * k]; };
// Gespielt wird der Reihe nach: offen ist alles bis zum ersten Tisch ohne Stern
export const newStory = () => ({ stars: Array(STAGES.length).fill(0), seen: 0 });
export const openTo = st => { const i = st.stars.findIndex(x => !x); return i < 0 ? STAGES.length - 1 : i; };
export const doneAll = st => st.stars.every(x => x > 0);
export const worldDone = (st, w) => st.stars.slice(w * 3, w * 3 + 3).every(x => x > 0);
export const rewardOf = no => STAR_CHIPS * (Math.floor(no / 3) + 1);
// Stand am Tisch: { done, broke, lost, got, of }
export function storyState(s) {
  const x = STAGES[s.story.no], { k, n } = x.goal, q = s.story, me = s.stacks[0], lead = s.stacks[2];
  const got = k === "hands" ? s.no - (s.hand ? 1 : 0) : k === "chips" ? me : k === "beat" ? lead : q[k], done = !s.hand && (k === "beat" ? q.beat : got >= n && me > 0);
  return { done, broke: !s.hand && !done && me <= 0, lost: !s.hand && !done && me <= 0 && q.re > 0, got, of: n };
}
export function starsOf(s) { const x = STAGES[s.story.no], n = x.goal.k === "hands" ? s.stacks[0] >= STACK * 1.2 ? 3 : s.stacks[0] >= STACK * .9 ? 2 : 1 : s.no <= x.par ? 3 : s.no <= x.par * 2 ? 2 : 1; return Math.max(1, n - (s.story.re ? 1 : 0)); }
export function cleanStory(x) {
  const o = newStory(); if (!x || !Array.isArray(x.stars)) return o;
  for (let i = 0; i < o.stars.length; i++) { const v = x.stars[i]; if (!(Number.isInteger(v) && v >= 1 && v <= 3)) break; o.stars[i] = v; }
  o.seen = Number.isInteger(x.seen) ? Math.max(0, Math.min(WORLDS.length, x.seen)) : 0; return o;
}
export const cleanStoryState = x => (x && Number.isInteger(x.no) && STAGES[x.no] ? { no: x.no, show: Math.max(0, Math.floor(+x.show || 0)), bluff: Math.max(0, Math.floor(+x.bluff || 0)), re: x.re ? 1 : 0, beat: x.beat === true } : null);
