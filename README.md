# UNOK – UndNochOineKadde

Ein faires Farbkartenspiel im Browser, das sich installieren lässt (PWA). Gespielt wird gegen Bots. Die Bots sind als Bots markiert und sehen nur, was du auch siehst. Es gibt nur Spielgeld, das man nicht kaufen und nicht auszahlen kann. Es gibt keine Werbung und kein Tracking.

**Spielen:** https://xsimmelx1.github.io/UndNochOineKadde/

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
```

Die Schriften stehen unter der SIL Open Font License, Details in `site/assets/LIZENZEN.txt`.
