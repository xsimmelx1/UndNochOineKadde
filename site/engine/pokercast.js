// Die 24 Gauner: Ort, Spielweise (pokerbots.js STYLES), Motto und eigene Sprüche. Reine Daten – das Aussehen steht in ui/gauner.js.
// Wer wie spielt, hängt an der Figur, nicht am Stuhl: Am Tisch merkt man nach ein paar Händen, gegen wen man bluffen kann.
// say: Erhöhen, Passen, Gewinnen, Verlieren, Abschied. Kein Spruch sagt etwas über die eigenen Karten.
const C = (n, at, type, motto, raise, fold, win, lose, bye) => ({ n, at, type, motto, say: { raise, fold, win, lose, bye } });
export const CAST = [
  C("Ratte", "hof", "hase", "Riecht Ärger drei Straßen weit.", "Nur ein kleiner Happen.", "Ich bin dann mal weg.", "Meins! Alles meins!", "Und dafür komm ich aus dem Loch.", "Ab durch den Gully."),
  C("Die Elster", "hof", "bluffer", "Nimmt mit, was glänzt.", "Das glitzert so schön.", "Glänzt mir zu wenig.", "Das nehm ich mit ins Nest.", "Geklaut! Von mir gelernt?", "Ich flieg dann mal."),
  C("Zahnlos-Ede", "hof", "klette", "Geht fast immer mit.", "Da beiß ich zu!", "Daf ift mir zu viel.", "Heute gibt’s Suppe!", "Da beiß ich auf Granit.", "Zähne weg, Geld weg."),
  C("Kippe", "hof", "stein", "Raucht, wartet, raucht.", "Hast du mal Feuer?", "Ich geh eine rauchen.", "Die Schachtel ist bezahlt.", "Alles Asche.", "Das war die letzte."),
  C("Narben-Nico", "hof", "krawall", "Fragt erst hinterher.", "Trau dich doch!", "Diesmal noch nicht.", "Noch jemand?", "Das gibt ’ne neue Narbe.", "Wir sehen uns draußen."),
  C("Der Lange", "hof", "rechner", "Sieht alles von oben.", "Von hier oben sieht das klein aus.", "Dafür bück ich mich nicht.", "Hoch gewonnen.", "Tief gefallen.", "Ich mach mich lang."),
  C("Pfützen-Paula", "hof", "hase", "Nasse Füße, kalte Füße.", "Platsch!", "Da krieg ich kalte Füße.", "Jetzt regnet’s Chips!", "Da steh ich im Regen.", "Abgesoffen. Tschüss."),
  C("Dosen-Dieter", "hof", "klette", "Zählt lieber Dosen als Chancen.", "Für jede Dose ein Chip.", "Kein Pfand drauf.", "Das sind viele Dosen!", "Zerdrückt.", "Leer wie meine Dose."),
  C("Der Buchhalter", "keller", "rechner", "Jeder Chip hat eine Quittung.", "Das setze ich ab.", "Unwirtschaftlich.", "Verbucht.", "Abschreibung.", "Konto geschlossen."),
  C("Onkel Toni", "keller", "profi", "Macht Angebote. Meistens teure.", "Ein Angebot unter Freunden.", "Die Familie wartet.", "Nichts Persönliches.", "Das merk ich mir.", "Grüß mir deine Leute."),
  C("Schweige-Gitta", "keller", "stein", "Sagt wenig. Setzt selten.", "…", "Nein.", "Danke.", "Schade.", "Gut. Schluss."),
  C("Einauge", "keller", "bluffer", "Sieht die Hälfte, behauptet das Doppelte.", "Das seh ich doppelt.", "Das seh ich nicht ein.", "Immer ein Auge drauf.", "Das hab ich nicht kommen sehen.", "Ich drück ein Auge zu."),
  C("Schrauben-Uwe", "keller", "klette", "Dreht an allem, auch am Glück.", "Ich dreh mal auf.", "Da ist ’ne Schraube locker.", "Sitzt, passt, hat Luft.", "Gewinde überdreht.", "Feierabend. Werkzeug fällt."),
  C("Die Witwe", "keller", "profi", "Hat schon ganz andere beerbt.", "Mein Mann hätte mitgehalten.", "Ich trauere kurz.", "Ruhe in Frieden, kleiner Stapel.", "Schon wieder ein Verlust.", "Ich trage ohnehin Schwarz."),
  C("Stumpfe Klinge", "keller", "krawall", "Nicht scharf, aber laut.", "Jetzt wird geschnitten!", "Steck ich weg.", "Glatter Schnitt!", "Da war ich stumpf.", "Ich geh mich schleifen."),
  C("Kohlen-Karl", "keller", "protz", "Legt immer nach.", "Schaufel drauf!", "Mir geht die Kohle aus.", "Kohle! Endlich!", "Alles verheizt.", "Der Ofen ist aus."),
  C("Madame Rouge", "casino", "profi", "Lächelt. Das hilft dir nicht.", "Wird dir warm?", "Rot steht mir. Verlieren nicht.", "Merci beaucoup.", "Wie unhöflich.", "Der Vorhang fällt."),
  C("Graf Zaster", "casino", "protz", "Unter tausend ist Kleingeld.", "Mein Butler legt nach.", "Das ist unter meinem Stand.", "Standesgemäß.", "Davon kauft man sonst Pferde.", "Ich verkaufe wohl den Westflügel."),
  C("Lady Karat", "casino", "rechner", "Kennt den Wert von allem.", "Qualität hat ihren Preis.", "Ein Glasstein. Nein danke.", "Lupenrein.", "Ein Kratzer im Brillanten.", "Die Tiara behalte ich."),
  C("Der Baron", "casino", "profi", "Hat sein Schloss verspielt. Und zurückgewonnen.", "Um Schloss und Hof!", "Der Adel wartet.", "Das Schloss bekommt ein Dach.", "Da geht der Ostturm.", "Und weg ist das Schloss. Wieder."),
  C("Diamant-Dora", "casino", "hase", "Trägt mehr am Hals als auf dem Tisch.", "Ein Steinchen mehr.", "Das ist mir zu heiß.", "Noch ein Ring!", "Mein schönes Collier!", "Ich lass mich abholen."),
  C("Silberzunge", "casino", "bluffer", "Redet dich um Kopf und Chips.", "Ganz unter uns: Geh lieber.", "Ich überlasse dir die Bühne.", "Reden ist Silber, Chips sind Gold.", "Da fehlen mir die Worte.", "Ich habe nichts mehr zu sagen."),
  C("Monsieur Bluff", "casino", "bluffer", "Der Name ist Programm.", "Vielleicht. Vielleicht auch nicht.", "Diesmal die Wahrheit: Ich passe.", "Glaubst du mir jetzt?", "Das war natürlich geplant.", "Ich gehe. Kein Bluff."),
  C("Frau Doktor", "casino", "stein", "Diagnose: abwarten.", "Das tut jetzt kurz weh.", "Ich rate ab.", "Gute Besserung.", "Der Befund ist negativ.", "Die Sprechstunde ist beendet."),
];
const BY = new Map(CAST.map(c => [c.n, c]));
export const castOf = name => BY.get(name) || null;
export const typeOf = name => BY.get(name)?.type || "rechner";
export const castAt = place => CAST.filter(c => c.at === place).map(c => c.n);
// n verschiedene Figuren eines Ortes; not: wer schon sitzt; first: wen es zuerst treffen soll (z. B. noch nie ausgenommen)
export function crew(place, rnd = Math.random, { n = 4, not = [], first = () => true } = {}) {
  const a = castAt(place).filter(x => !not.includes(x));
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return [...a.filter(first), ...a.filter(x => !first(x))].slice(0, n);
}
