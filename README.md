# UNOK – UndNochOineKadde

Ein faires Farbkartenspiel im Browser, das sich installieren lässt (PWA). Gespielt wird gegen Bots. Die Bots sind als Bots markiert und sehen nur, was du auch siehst. Es gibt nur Spielgeld, das man nicht kaufen und nicht auszahlen kann. Es gibt keine Werbung und kein Tracking.

**Spielen:** https://xsimmelx1.github.io/UndNochOineKadde/

## Wie im Original
Eine Partie dauert 3 Minuten. In der letzten Minute ist die Zugzeit höchstens 6 s. Ist die Zeit um, werden alle Hände aufgedeckt, und die wenigsten Handpunkte gewinnen. Wer zwei Züge in Folge verpasst, bekommt Auto-Play. Turnierpartien dauern 90 s mit 5 Startkarten. Uhr und Zugzeit lassen sich in den Einstellungen ändern.

An Tischen mit Einsatz gibt es Trophäen: +8 je Sieg, der erste Sieg am Tag doppelt, Bonus an hohen Tischen. Die Trophäenstraße hat Stufen mit Chips und Medaillen, erreichte Stufen sind gesichert. Am Tisch gibt es Sprüche und Emojis mit 10 s Abklingzeit. Die Bots antworten manchmal, das lässt sich abschalten. Der Modus „Tagesregeln“ wechselt die Hausregeln nach Wochentag. Alle Formeln stehen in der App unter „Regeln & Zahlen“.

Die Optik ist hell und comicartig, vollständig selbst gestaltet: gezeichnete Avatare mit Konturen und Schattierung (aus dem Namen erzeugt, `site/ui/avatar.js`), ein echter 3D-Tisch (three.js, WebGL) in vier Kulissen (Wohnzimmer mit Clubsesseln, Teppich, Regal und Lampenlicht, Garten mit Hecke, Arena mit Filz, Nacht unter der Lampe; Einstellung „Tisch“; ohne Grafikchip oder auf zu langsamen Geräten bleibt der flache Tisch), ein glänzender Ruf-Knopf, Tisch-Kacheln mit großem Multiplikator, schlanke Karten mit dünnem weißem Rand, kräftiger Farbe und großem Wasserzeichen in der Farbform, eigene Indigo-Rückseite mit Rauten-Emblem (Farbkaskade), drehender Farbring mit Zeiger auf den Spieler am Zug, 3D-Kamera schräg von oben auf einen runden Tisch (die Tischplatte ist eine gekippte Scheibe, deren Maserung in die Tiefe läuft, ringsum Boden statt Himmel, Ablage, Ringe und Ziehstapel liegen flach in Perspektive auf der Tischplatte, der Stapel ist ein quer liegender Block mit Kartenkanten, Bot-Karten stehen als schräge Reihe von hinten innen nach vorn außen an der Tischkante und werden nach vorn größer, gegenüber eine gerade Reihe, die eigene Hand liegt gerade, gelegte Karten fliegen zur Kamera und klappen flach auf den Stapel), Karten mit sichtbarer Dicke, die im Flug kippen und sich umdrehen, Antippen hebt die eigene Karte an (nochmal tippen oder nach oben wischen legt sie), am Ende fliegen Chips von allen Plätzen zum Sieger, große eigene Hand und Anordnung wie im Original (Uhr oben links, Zahnrad oben rechts mit Regeln/Fairness, Emoji-Knopf und eigene Handpunkte am eigenen Bild). Logo, Kartenbild und Namen des Originals werden nicht verwendet.

## Poker
Auf der Startseite wählt man zwischen UNOK und Poker. Beide nutzen dasselbe Guthaben. Poker gibt es als Texas Hold'em und als Five Card Draw, jeweils ohne Höchstgrenze gegen vier Bots, mit Nebentöpfen und einem kostenlosen Übungstisch. Beim Hinsetzen wandert der Einkauf an den Tisch, beim Aufstehen kommt der Stapel zurück. Online geht Poker noch nicht. Regeln: `site/engine/poker.js`, Bots: `pokerbots.js`, Platz und Chips: `pokerseat.js`, Oberfläche: `site/ui/poker.js`. Tests: `node --test tools/poker.test.mjs`, im Browser `node tools/pokertest.mjs`, Klänge `node tools/sfxtest.mjs`.

## Nachprüfbares Mischen
Vor jeder Partie wird ein SHA-256-Fingerabdruck des geheimen Seeds angezeigt. Nach der Partie wird der Seed offengelegt. Dann lässt sich die ganze Partie Zug für Zug nachrechnen.

## Aufbau
- `site/engine/`: Spiellogik ohne Browser, also Regeln, Bots, Chips und Fortschritt
- `site/ui/`: Oberfläche
- `tools/`: Tests

## Tests
```
node tools/syntaxcheck.mjs
node --test tools/rules.test.mjs tools/economy.test.mjs
node tools/simulate.mjs 2000
node tools/fuzz.mjs 300
node tools/serve.mjs          # dann z. B. node tools/uitest.mjs grund
node tools/clocktest.mjs      # Partie-Uhr, Auto-Play, Zeitablauf (Server muss laufen)
node tools/metatest.mjs       # Trophäen, Trophäenstraße, Tagesregeln, Sprüche
```

Die Schriften stehen unter der SIL Open Font License, three.js (unverändert in `site/vendor/three`) unter der MIT-Lizenz, Details in `site/assets/LIZENZEN.txt`. Die 3D-Szene steht in `site/ui/scene3d.js`, eine Testseite dafür in `site/dev/3d.html`.
