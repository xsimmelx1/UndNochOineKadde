// Matchmaker für „Schnelles Spiel“ – ohne Cloudflare-Abhängigkeit (worker.js ist nur die Hülle, Tests laufen in Node).
// Wer sucht, wartet in einer Schlange je Spielart und Einsatz. Sind SIZE Leute da, geht es sofort los; sonst nach WAIT
// mit allen, die warten – freie Plätze übernehmen Bots (im Spiel klar als Bot markiert). Dann bekommt jeder den Raum-Code
// und tritt dem Raum (hub.js) wie bei „Mit Freunden“ bei; der Raum startet von selbst.
// Der Wartezustand steht nur an der Verbindung (meta) – übersteht das Schlafen des Servers ohne Speicher.
//
// Umgebung (env): now() · setAlarm(at | null) · conns(): Verbindungen · makeRoom(opts) → Raum-Code (async)
// Client → Server: { t: "find", mode, m } · { t: "cancel" }
// Server → Client: { t: "wait", n, size, since, startAt } · { t: "match", code } · { t: "err", why }
import { QUICK_STAKES } from "./hub.js";

export const QUICK = { size: 4, wait: 15e3, modes: ["grund", "paar"], maxWaiting: 400 };

export function createMatcher(env) {
  const open = () => env.conns().filter(c => !c.closed);
  const waiting = key => open().filter(c => c.meta?.key === key).sort((a, b) => a.meta.at - b.meta.at);
  const keys = () => [...new Set(open().map(c => c.meta?.key).filter(Boolean))];

  // nächster Wecker: die älteste Suche jeder Schlange läuft ab (aufrunden: Cloudflare kürzt auf ganze ms)
  async function arm() {
    let at = Infinity;
    for (const k of keys()) at = Math.min(at, waiting(k)[0].meta.at + QUICK.wait);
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
    let code;
    try { code = await env.makeRoom({ mode, n: 4, bot: "mittel", quick: { expect: list.length, m } }); }
    catch { for (const c of list) { c.send({ t: "err", why: "Server" }); c.close(1011, "kein Raum"); } return; }
    for (const c of list) { c.meta = { matched: code }; c.send({ t: "match", code }); c.close(1000, "gefunden"); }
  }

  return {
    async message(c, m) {
      if (!m || typeof m !== "object") return;
      if (m.t === "find") {
        if (c.meta?.key || c.meta?.forming || c.meta?.matched) return;          // sucht schon
        if (!QUICK.modes.includes(m.mode) || !QUICK_STAKES.includes(+m.m)) { c.send({ t: "err", why: "Auswahl" }); return c.close(4005, "Auswahl"); }
        if (open().filter(x => x.meta?.key).length >= QUICK.maxWaiting) { c.send({ t: "err", why: "voll" }); return c.close(4002, "voll"); }
        const key = `${m.mode}:${+m.m}`;
        c.meta = { key, mode: m.mode, m: +m.m, at: env.now() };
        const l = waiting(key);
        if (l.length >= QUICK.size) await form(l.slice(0, QUICK.size));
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
      await arm();
    },
  };
}
