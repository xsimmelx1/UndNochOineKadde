# UNOK – Online-Server

Spielräume für Partien mit Freunden. Läuft auf Cloudflare im **Gratis-Tarif**: ein Worker und ein Durable Object je Raum, mit SQLite-Speicher.

Wird ein Gratis-Limit überschritten, schlagen weitere Anfragen bis 0:00 UTC fehl. Es entstehen keine Kosten, denn ohne Bezahl-Tarif gibt es keine Rechnung.

## Einmal einrichten

1. Ein kostenloses Konto bei Cloudflare anlegen: https://dash.cloudflare.com/sign-up
2. Im Ordner `server` diese zwei Befehle ausführen:
   - `npx wrangler login` öffnet den Browser zum Anmelden.
   - `npx wrangler deploy` lädt den Server hoch.
3. Wrangler zeigt danach die Adresse an, etwa `https://unok-server.<konto>.workers.dev`. Diese Adresse kommt in die App.
   Live: `https://unok-server.unokspiel.workers.dev` (in `site/ui/online.js`, `SERVER_DEFAULT`).
   Prüfen: `node tools/livetest.mjs` (zwei Clients, ganze Partie) und `node tools/livebrowsertest.mjs` (Browser, braucht `tools/serve.mjs`).

## Aufbau

| Datei | Inhalt |
|---|---|
| `hub.js` | Raumlogik: Lobby, Plätze, Start, Züge, Zurückkommen, Aufräumen. Hängt nicht an Cloudflare und wird in Node getestet (`tools/hub.test.mjs`). |
| `worker.js` | Die Cloudflare-Hülle (`tools/worker.test.mjs`). |
| `../site/engine/` | Die Spielregeln, dieselben wie in der App. Der Server ist die einzige Stelle, die den vollen Spielstand kennt. Jeder Platz bekommt nur seine Sicht. |

## Grenzen im Gratis-Tarif (Stand Dezember 2026)

- 100.000 Anfragen pro Tag. Eingehende WebSocket-Nachrichten zählen im Verhältnis 20:1.
- 100.000 geschriebene Zeilen pro Tag. Der Raum speichert einmal je Spielschritt, das sind etwa 250 je Partie, also rund 400 Partien am Tag.
- 13.000 GB-s Laufzeit pro Tag. Zwischen zwei Nachrichten schläft der Raum (Hibernation).
