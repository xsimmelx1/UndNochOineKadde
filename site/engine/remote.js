// Online-Verbindung eines Platzes zum Server-Raum (server/hub.js) über WebSocket.
// Für den Tisch dieselbe Schnittstelle wie localLink (on/start/send/view/final …), dazu Lobby-Befehle.
// Verbindung weg → von selbst neu verbinden (mit dem Schlüssel auf denselben Platz). Am Ende wird die Partie aus
// Server-Seed, Spieler-Seeds und Protokoll nachgerechnet (fair: der Server kannte das Deck nicht vorher allein).
import { newGame, apply } from "./game.js";
import { sha256Hex } from "./rng.js";
import { sanitize } from "./room.js";

// Protokoll-Version dieser App (der Server nimmt ab server/hub.js MIN_PROTOCOL) – erhöhen, wenn sich Regeln/Nachrichten ändern
export const PROTOCOL = 7;
// Raum zu, anderswo verbunden, voll, läuft schon, unbekannt, App zu alt, kein Zutritt, zu viele Nachrichten
const FINAL = new Set([4000, 4001, 4002, 4003, 4004, 4006, 4007, 4008]);

export async function createRoomOnServer(base, opts) {
  const r = await fetch(base.replace(/\/$/, "") + "/api/rooms", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(opts) });
  const d = await r.json().catch(() => ({ ok: false, why: "Antwort" }));
  if (!r.ok || !d.ok) throw new Error(d.why || "Server " + r.status);
  return d;                                                  // { ok, code, commit }
}

// „Schnelles Spiel“: beim Matchmaker suchen. Meldet { t: "wait", n, size, startAt } und am Ende { t: "match", code, ticket, commit }
// oder { t: "fail", why }. cancel() bricht ab.
export function findMatch({ base, mode, m, WS = globalThis.WebSocket }) {
  const url = base.replace(/^http/, "ws").replace(/\/$/, "") + "/api/match/ws";
  const subs = new Set(); let done = false, ws;
  const tell = x => { for (const f of [...subs]) try { f(x); } catch (e) { console.error(e); } };
  const F = {
    state: "searching", wait: null, code: null, ticket: null, commit: null,
    on(f) { subs.add(f); return () => subs.delete(f); },
    now() { if (!done) try { ws.send(JSON.stringify({ t: "now" })); } catch { } },        // nicht weiter warten: freie Plätze sofort mit Bots
    cancel() { if (done) return; done = true; F.state = "cancelled"; try { ws.send(JSON.stringify({ t: "cancel" })); ws.close(1000); } catch { } },
  };
  try { ws = new WS(url); } catch { done = true; F.state = "failed"; setTimeout(() => tell({ t: "fail", why: "Server" })); return F; }
  ws.onopen = () => ws.send(JSON.stringify({ t: "find", v: PROTOCOL, mode, m }));
  ws.onmessage = ev => {
    let x; try { x = JSON.parse(ev.data); } catch { return; }
    if (x.t === "wait") { F.wait = x; tell(x); }
    else if (x.t === "match" && !done) { done = true; F.state = "matched"; F.code = x.code; F.ticket = x.ticket; F.commit = typeof x.commit === "string" ? x.commit : null; tell(x); }
    else if (x.t === "err" && !done) { done = true; F.state = "failed"; tell({ t: "fail", why: x.why }); }
  };
  ws.onclose = () => { if (!done) { done = true; F.state = "failed"; tell({ t: "fail", why: "Verbindung" }); } };
  return F;
}

// commit: Fingerabdruck des Server-Seeds, falls schon bekannt (vom Matchmaker) – dann geht der eigene Seed gleich mit „hello“
export function connectRoom({ base, code, name, token = null, seed = null, ticket = null, commit = null, autoDraw = false, WS = globalThis.WebSocket }) {
  const url = base.replace(/^http/, "ws").replace(/\/$/, "") + `/api/rooms/${code}/ws`;
  const subs = new Set(), tableSubs = new Set();
  let ws = null, tries = 0, closedByUs = false, retry = null, everOpen = false, seedSent = false;
  const R = {
    code, state: "connecting", lobby: null, token, you: null, start: null, view: null, end: null, final: null, verified: null, error: null,
    commit0: commit,                                         // erster gesehener Fingerabdruck – erst danach geht der eigene Seed raus
    on(f) { subs.add(f); return () => subs.delete(f); },
    send(m) { if (ws?.readyState === 1) { ws.send(JSON.stringify(m)); return true; } return false; },
    startGame: () => R.send({ t: "start" }),
    say: text => R.send({ t: "say", text }),
    leave() { R.send({ t: "leave" }); R.close(); },
    close() { closedByUs = true; clearTimeout(retry); try { ws?.close(1000); } catch { } R.state = "closed"; tell({ t: "state" }); },
    link: null,
    drop() { try { ws?.close(4999, "Test"); } catch { } },   // nur Tests: Verbindungsabbruch nachstellen
  };
  const tell = m => { for (const f of [...subs]) try { f(m, R); } catch (e) { console.error(e); } };
  const backlog = [];                                       // Spiel-Nachrichten, bevor der Tisch zuhört

  function makeLink() {
    let started = false;
    return {
      seat: R.you, online: true,
      on(f) { tableSubs.add(f); return () => tableSubs.delete(f); },
      // Tisch hört zu: gepufferte Nachrichten abspielen – oder (Tisch neu geöffnet) gleich den aktuellen Stand
      start() {
        started = true; const b = backlog.splice(0);
        if (!b.length && R.view) b.push({ t: "ev", ev: [], view: R.view, at: R.viewAt });
        for (const m of b) for (const f of [...tableSubs]) f(m);
      },
      send(a) { return R.send({ t: "act", a }); },
      busy() { }, pause() { }, resume() { },               // der Server wartet nicht – die Zeit läuft dort weiter
      get paused() { return false; },
      view: () => R.view,
      save: () => null,
      final: () => R.final,
      say: text => R.say(text),
      leave: () => R.leave(),
      close() { tableSubs.clear(); started = false; },
      get started() { return started; },
    };
  }
  function toTable(m) {
    if (!R.link?.started) { backlog.push(m); return; }
    for (const f of [...tableSubs]) f(m);
  }
  async function verify(end) {
    try {
      const okCommit = (await sha256Hex(end.serverSeed)) === end.commit && end.commit === R.start?.commit && end.commit === R.commit0;
      const okSeed = (await sha256Hex(`${end.serverSeed}:${end.playerSeeds.filter(Boolean).join(",")}:1`)) === end.seed;
      // jeden Zug nach den Regeln prüfen (apply allein protokolliert auch Unerlaubtes); lapse/timeup setzt nur der Raum
      const { s } = newGame({ ...R.start.cfg, snap: false }, end.seed); let legalOk = true;
      for (const a of end.log) { if (a.t !== "lapse" && a.t !== "timeup" && !sanitize(s, a.p, a)) legalOk = false; apply(s, a); }
      const mine = seed == null || end.playerSeeds[R.you] === seed;
      R.final = s; R.verified = okCommit && okSeed && legalOk && s.finished && mine;
    } catch (e) {
      console.error(e); R.verified = false;
      // Nachrechnen ging nicht (z. B. ohne crypto.subtle): Endstand trotzdem aus dem Protokoll, damit die Partie abschließt
      try { const { s } = newGame({ ...R.start.cfg, snap: false }, end.seed); for (const a of end.log) apply(s, a); if (s.finished) R.final = s; } catch { /* bleibt offen */ }
    }
    tell({ t: "verified", ok: R.verified });
  }

  function connect() {
    R.state = R.start ? "play" : "connecting";
    try { ws = new WS(url); } catch (e) { R.error = "Verbindung"; R.state = "error"; tell({ t: "state" }); return; }
    ws.onopen = () => {
      everOpen = true;
      // Fingerabdruck schon bekannt: Seed gleich mitschicken (der Raum startet sonst womöglich, bevor er da ist)
      const withSeed = !seedSent && !R.token && seed && R.commit0; if (withSeed) seedSent = true;
      ws.send(JSON.stringify({ t: "hello", v: PROTOCOL, name, token: R.token, ...(ticket && !R.token ? { ticket } : {}), ...(withSeed ? { seed } : {}), ...(autoDraw ? { autoDraw: true } : {}) }));
    };
    ws.onmessage = ev => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      tries = 0;                                             // erst eine Antwort zählt als gelungene Verbindung
      switch (m.t) {
        case "lobby":
          R.state = "lobby"; R.lobby = m; R.you = m.you; R.token = m.token; R.commit0 ??= m.commit;
          // Fairness: der eigene Seed erst, nachdem der Fingerabdruck des Server-Seeds feststeht
          if (!seedSent && seed && m.commit === R.commit0) { seedSent = true; R.send({ t: "seed", seed }); }
          break;
        case "start":
          R.commit0 ??= m.commit;                            // erst mitten in der Partie verbunden: Fingerabdruck vom Start
          // nach dem Wiederverbinden: gleiche Partie – wer inzwischen gegangen ist, spielt jetzt als Bot (Liste bleibt dieselbe)
          if (R.start) { R.you = m.you; m.levels?.forEach((x, i) => { if (x && R.start.levels) R.start.levels[i] ||= x; }); break; }
          R.start = m; R.you = m.you; R.state = "play"; R.link = makeLink(); break;
        case "ev": R.view = m.view; R.viewAt = m.at = Date.now(); toTable(m); break;
        case "reject": case "say": case "left": toTable(m); break;
        case "end": R.end = m; R.state = "done"; verify(m); break;
        case "err": R.error = m.why; break;
        default: break;
      }
      tell(m);
    };
    ws.onclose = ev => {
      ws = null;
      if (closedByUs) return;
      // „voll“ trifft nur neue Plätze – mit Schlüssel weiter versuchen
      if ((FINAL.has(ev.code) && !(ev.code === 4002 && R.token)) || R.state === "done") { R.state = R.state === "done" ? "done" : "closed"; R.error ??= ev.reason || "geschlossen"; tell({ t: "state" }); return; }
      // nie verbunden (Raum unbekannt, Server nicht da): nach drei Versuchen aufgeben
      if (!everOpen && tries >= 2) { R.state = "closed"; R.error ??= "nicht erreichbar"; tell({ t: "state" }); return; }
      // lange keine Antwort mehr (Raum gelöscht, Server weg): aufgeben statt ewig weiter zu versuchen
      if (tries >= 8) { R.state = "closed"; R.error ??= "Verbindung verloren"; tell({ t: "state" }); return; }
      R.state = "reconnecting"; tell({ t: "state" });
      retry = setTimeout(connect, Math.min(8000, 500 * 2 ** tries++));
    };
    ws.onerror = () => { };
  }
  connect();
  return R;
}
