// Matchmaker für „Schnelles Spiel“ – ohne Cloudflare-Abhängigkeit (worker.js ist nur die Hülle, Tests laufen in Node).
// Wer sucht, wartet in einer Schlange je Spielart und Einsatz. Sind SIZE Leute da, geht es sofort los; sonst nach WAIT
// mit allen, die warten – freie Plätze übernehmen Bots (im Spiel klar als Bot markiert). Dann bekommt jeder den Raum-Code
// und tritt dem Raum (hub.js) wie bei „Mit Freunden“ bei; der Raum startet von selbst.
// Der Wartezustand steht nur an der Verbindung (meta) – übersteht das Schlafen des Servers ohne Speicher.
//
// Umgebung (env): now() · setAlarm(at | null) · conns(): Verbindungen · makeRoom(opts) → { code, commit } (async)
// Client → Server: { t: "find", v, mode, m } · { t: "cancel" }
// Server → Client: { t: "wait", n, size, since, startAt } · { t: "match", code, ticket, commit } · { t: "err", why }
// ticket: Eintrittskarte für genau diesen Raum – nur damit bekommt man dort einen Platz (Code allein reicht nicht).
// commit: Fingerabdruck des Server-Seeds – so kann die App ihren eigenen Seed gleich mit „hello“ schicken (Fairness:
// der Fingerabdruck steht vorher fest), und der Raum startet nicht ohne ihn.
// Regeln: klassisch mit Stapeln (+2 auf +2 usw.) – so erwarten es die meisten.
export const QUICK_HOUSE = { stack: true };
import { QUICK_STAKES, QUICK_MODES } from "../site/engine/economy.js";
import { randomHex } from "../site/engine/rng.js";
import { MIN_PROTOCOL } from "./hub.js";
import { PROTOCOL } from "../site/engine/remote.js";

// wait: höchstens so lange auf Menschen warten (Nutzer: „will nicht ewig warten“ – vorher 15 s); „now“ startet sofort
export const QUICK = { size: 4, wait: 5e3, modes: QUICK_MODES, maxConns: 300, idle: 10e3 };

export function createMatcher(env) {
  const open = () => env.conns().filter(c => !c.closed);
  const waiting = key => open().filter(c => c.meta?.key === key).sort((a, b) => a.meta.at - b.meta.at);
  const keys = () => [...new Set(open().map(c => c.meta?.key).filter(Boolean))];

  // nächster Wecker: die älteste Suche jeder Schlange läuft ab, oder eine Verbindung ohne Suche wird aufgeräumt
  // (aufrunden: Cloudflare kürzt auf ganze ms)
  async function arm() {
    let at = Infinity;
    for (const k of keys()) at = Math.min(at, waiting(k)[0].meta.at + QUICK.wait);
    for (const c of open()) if (!c.meta?.key && !c.meta?.forming && c.meta?.at != null) at = Math.min(at, c.meta.at + QUICK.idle + 1);
    await env.setAlarm(at === Infinity ? null : Math.ceil(at));
  }
  function tell(key) {
    const l = waiting(key); if (!l.length) return;
    const msg = { t: "wait", n: l.length, size: QUICK.size, since: l[0].meta.at, startAt: l[0].meta.at + QUICK.wait };
    for (const c of l) c.send(msg);
  }
  // Raum für diese Suchenden anlegen und allen den Code schicken
  async function form(list) {
    const { mode, m, key } = list[0].meta;
    for (const c of list) c.meta = { forming: key };          // sofort raus aus der Schlange (kein Doppel-Raum)
    const tickets = list.map(() => randomHex(16));
    let room;
    try { room = await env.makeRoom({ mode, n: 4, bot: "mittel", house: QUICK_HOUSE, quick: { tickets, m } }); }
    catch { for (const c of list) { c.send({ t: "err", why: "Server" }); c.close(1011, "kein Raum"); } return; }
    list.forEach((c, i) => { c.meta = { matched: room.code }; c.send({ t: "match", code: room.code, commit: room.commit, ticket: tickets[i] }); c.close(1000, "gefunden"); });
  }

  return {
    async message(c, m) {
      // eine Suche braucht nur wenige Nachrichten (find, now, cancel) – Dauerfeuer kostet nur Anfragen
      if ((c.msgs = (c.msgs || 0) + 1) > 12) { c.meta = {}; return c.close(4008, "zu viele Nachrichten"); }
      if (!m || typeof m !== "object") return;
      if (m.t === "find") {
        if (c.meta?.key || c.meta?.forming || c.meta?.matched) return;          // sucht schon
        if (!(+m.v >= MIN_PROTOCOL)) { c.send({ t: "err", why: "Update" }); return c.close(4006, "App zu alt"); }
        if (+m.v > PROTOCOL) { c.send({ t: "err", why: "Server-Update" }); return c.close(4006, "Server zu alt"); }
        if (!QUICK.modes.includes(m.mode) || !QUICK_STAKES.includes(+m.m)) { c.send({ t: "err", why: "Auswahl" }); return c.close(4005, "Auswahl"); }
        const key = `${m.mode}:${+m.m}`;
        c.meta = { key, mode: m.mode, m: +m.m, at: env.now() };
        const l = waiting(key);
        if (l.length >= QUICK.size) await form(l.slice(0, QUICK.size));
        tell(key); await arm(); return;
      }
      if (m.t === "now") {                                                   // „Jetzt mit Bots starten“: wer gerade wartet, spielt sofort
        const key = c.meta?.key; if (!key) return;
        const l = waiting(key); if (l.length) await form(l.slice(0, QUICK.size));
        tell(key); await arm(); return;
      }
      if (m.t === "cancel") {
        const key = c.meta?.key; if (!key) return;
        c.meta = {}; c.close(1000, "abgebrochen"); tell(key); await arm();
      }
    },
    async close(c) {
      c.closed = true;
      const key = c.meta?.key; if (!key) return;
      tell(key); await arm();
    },
    async alarm() {
      const now = env.now();
      for (const k of keys()) {
        const l = waiting(k);
        if (l.length && now >= l[0].meta.at + QUICK.wait) await form(l.slice(0, QUICK.size));
        tell(k);
      }
      // Verbindungen ohne Suche belegen nur Platz
      for (const c of open()) if (!c.meta?.key && !c.meta?.forming && now - (c.meta?.at ?? now) > QUICK.idle) { c.meta = {}; c.close(4009, "keine Suche"); }
      await arm();
    },
    // neue Verbindung annehmen? (Obergrenze gegen Dauerfeuer) – danach opened(): Wecker fürs Aufräumen
    canAccept: () => open().length < QUICK.maxConns,
    opened: () => arm(),
  };
}
