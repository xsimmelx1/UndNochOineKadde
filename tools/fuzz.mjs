// Zufalls-Stresstest: wählt beliebige erlaubte (und absichtlich unerlaubte) Aktionen, auch solche, die Bots nie wählen.
// Prüft: Kartenzahl, keine doppelten IDs, Ende erreicht, jede erlaubte Aktion wird angenommen,
// unerlaubte Aktionen ändern nichts, Nachspielen aus dem Log ergibt exakt denselben Zustand.
// Aufruf: node tools/fuzz.mjs [partienJeKonfig=500]
import { newGame, apply, legal, active } from "../site/engine/game.js";
import { buildDeck } from "../site/engine/cards.js";
import { MODES, WEEKLY, DAY_RULES, buildConfig, SPECIALS } from "../site/engine/modes.js";
import { makeRng } from "../site/engine/rng.js";
import { createHash } from "node:crypto";

const N = +(process.argv[2] || 500);
const seed = (tag, i) => createHash("sha256").update("fuzz:" + tag + ":" + i).digest("hex");
const P4 = [0, 1, 2, 3].map(i => ({ name: "B" + i, bot: "mittel" }));
const configs = [];
for (const k of Object.keys(MODES)) {
  if (k === "woche") WEEKLY.forEach((w, i) => configs.push({ tag: "woche" + i, cfg: buildConfig(k, { week: i, players: P4 }) }));
  else if (k === "tag") DAY_RULES.forEach((d, i) => configs.push({ tag: "tag-" + i, cfg: buildConfig(k, { day: i, players: P4 }) }));
  else if (k === "labor") {
    configs.push({ tag: "labor-alle", cfg: buildConfig(k, { specials: SPECIALS.map(s => s.key), house: { stack: true, sevenZero: true, jumpIn: true }, players: P4 }) });
    configs.push({ tag: "labor-force", cfg: buildConfig(k, { specials: SPECIALS.map(s => s.key), house: { force: true, clear: true, sevenZero: true, jumpIn: true }, players: P4 }) });
  } else configs.push({ tag: k, cfg: buildConfig(k, { players: P4 }) });
}
configs.push({ tag: "grund-haus", cfg: buildConfig("grund", { house: { stack: true, sevenZero: true, force: true, clear: true, jumpIn: true }, players: P4 }) });
configs.push({ tag: "labor-2sp", cfg: buildConfig("labor", { specials: SPECIALS.map(s => s.key), house: { sevenZero: true, jumpIn: true }, players: P4.slice(0, 2) }) });
// Alles an: alle Sonderkarten + alle Hausregeln (im Labor so einstellbar), auch mit 2/3 Spielern und als Paartisch
const ALLH = { stack: true, sevenZero: true, force: true, clear: true, jumpIn: true };
for (const n of [4, 3, 2]) configs.push({ tag: "labor-ALLES-" + n + "sp", cfg: buildConfig("labor", { specials: SPECIALS.map(s => s.key), house: ALLH, players: P4.slice(0, n) }) });
configs.push({ tag: "paar-ALLE-haus", cfg: buildConfig("paar", { house: ALLH, players: P4 }) });
configs.push({ tag: "ueberleben-3sp", cfg: buildConfig("ueberleben", { players: P4.slice(0, 3) }) });

// Zustand ohne Funktionen/RNG vergleichbar machen
const fp = s => JSON.stringify({ d: s.draw, x: s.discard, o: s.offer, h: s.hands, out: s.out, cur: s.cur, dir: s.dir, col: s.color, pend: s.pend, st: s.stack, tr: s.trick, fu: s.fuses,
  ar: s.armed, lo: s.lastOpen, t: s.turn, cd: s.countdown, f: s.finished, w: s.winner, r: s.ranking, wt: s.winTeam ?? null, er: s.endReason, stats: s.stats });

let bad = 0, total = 0;
const fail = (tag, i, msg) => { bad++; if (bad <= 20) console.log(`  FEHLER [${tag} #${i}] ${msg}`); };
const counts = {};
for (const { tag, cfg } of configs) {
  const size = buildDeck(cfg.deck, cfg.extras).length;
  for (let i = 0; i < N; i++) {
    const sd = seed(tag, i);
    const { s } = newGame(cfg, sd);
    const r = makeRng(sd.split("").reverse().join(""));
    const n = s.hands.length;
    let steps = 0;
    try {
      while (!s.finished && steps++ < 40000) {
        // alle Sitze sammeln, die gerade etwas dürfen
        const opts = [];
        for (let p = 0; p < n; p++) for (const a of legal(s, p)) opts.push({ ...a, p });
        if (!opts.length) {
          // nur Ruf-Fenster offen ohne Handlung möglich? Dann Fenster schließen (wie die Oberfläche nach 3 s)
          fail(tag, i, "keine erlaubte Aktion, pend=" + JSON.stringify(s.pend) + " cur=" + s.cur); break;
        }
        // Ab und zu eine unerlaubte Aktion einstreuen: darf nichts ändern
        if (r.float() < 0.15) {
          const p = r.int(n), pool = [
            { t: "play", id: r.int(size) }, { t: "draw" }, { t: "keep" }, { t: "challenge" }, { t: "catch" }, { t: "call" },
            { t: "color", color: r.int(6) - 1 }, { t: "target", q: r.int(n + 1) - 1 }, { t: "pick", id: r.int(size) }, { t: "jump", id: r.int(size) },
            { t: "give", ids: [r.int(size)] }, { t: "unbekannt" },
          ];
          const a = { ...pool[r.int(pool.length)], p };
          const ok = legal(s, p).some(x => x.t === a.t && (x.id === undefined || x.id === a.id) && (x.color === undefined || x.color === a.color) && (x.q === undefined || x.q === a.q));
          if (!ok && a.t !== "give") {
            const before = fp(s);
            apply(s, a);
            if (fp(s) !== before) fail(tag, i, "unerlaubte Aktion hat etwas verändert: " + JSON.stringify(a));
            continue;
          }
        }
        let a = opts[r.int(opts.length)];
        // Farbwahl und Ziel teils direkt mitgeben, Abgabe teils mit eigener Auswahl
        if (a.t === "play" && r.float() < 0.5) a = { ...a, color: r.int(4) };
        if (a.t === "give") { const h = s.hands[a.p]; a = { ...a, ids: r.float() < 0.5 ? null : r.shuffle([...h]).slice(0, s.pend.n + (r.float() < 0.2 ? 1 : 0)) }; }
        if (r.float() < 0.002) a = { t: "resign", p: r.int(n) };
        counts[a.t] = (counts[a.t] || 0) + 1;
        const before = fp(s);
        apply(s, a);
        // Ruf/Erwischen-Fenster gelegentlich ohne Reaktion schließen (wie nach 3 s)
        if (s.lastOpen && r.float() < 0.3) apply(s, { t: "lapse", p: s.lastOpen.p });
        if (fp(s) === before && a.t !== "resign") fail(tag, i, "erlaubte Aktion abgelehnt: " + JSON.stringify(a) + " pend=" + JSON.stringify(s.pend));
        const all = [...s.draw, ...s.discard, ...s.offer, ...s.hands.flat()];
        if (all.length !== size || new Set(all).size !== size) { fail(tag, i, `Kartenzahl ${all.length}/${new Set(all).size} statt ${size} nach ${JSON.stringify(a)}`); break; }
        if (!s.finished && s.out[s.cur]) { fail(tag, i, "ausgeschiedener Spieler ist am Zug"); break; }
        if (!s.finished && s.pend && s.out[s.pend.p]) { fail(tag, i, "Abfrage an ausgeschiedenen Spieler"); break; }
        if (!s.finished && active(s).length < 2) { fail(tag, i, "weniger als 2 aktive, aber nicht beendet"); break; }
      }
      if (!s.finished) fail(tag, i, "nicht beendet nach " + steps);
      else {
        if (!s.ranking || new Set(s.ranking).size !== n || s.ranking.length !== n) fail(tag, i, "Rangliste ungültig");
        if (s.endReason === "empty" && s.hands[s.winner].length) fail(tag, i, "Sieger hat noch Karten");
        // Nachspielen
        const { s: t } = newGame(cfg, sd);
        for (const a of s.log) apply(t, a);
        if (fp(t) !== fp(s)) fail(tag, i, "Nachspielen weicht ab");
      }
    } catch (e) { fail(tag, i, "Ausnahme: " + e.stack.split("\n").slice(0, 3).join(" | ")); }
    total++;
  }
}
console.log(`${total} Zufallspartien in ${configs.length} Konfigurationen. Aktionen: ${JSON.stringify(counts)}`);
console.log(bad ? `\n${bad} Fehler` : "Alle Prüfungen bestanden.");
process.exit(bad ? 1 : 0);
