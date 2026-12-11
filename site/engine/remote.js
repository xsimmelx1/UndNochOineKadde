// Online-Verbindung eines Platzes zum Server-Raum (server/hub.js) über WebSocket.
// Für den Tisch dieselbe Schnittstelle wie localLink (on/start/send/view/final …), dazu Lobby-Befehle.
// Verbindung weg → von selbst neu verbinden (mit dem Schlüssel auf denselben Platz). Am Ende wird die Partie aus
// Server-Seed, Spieler-Seeds und Protokoll nachgerechnet (fair: der Server kannte das Deck nicht vorher allein).
import { newGame, apply } from "./game.js";
import { sha256Hex } from "./rng.js";

const FINAL = new Set([4000, 4001, 4002, 4003, 4004]);       // Raum zu, anderswo verbunden, voll, läuft schon, unbekannt

export async function createRoomOnServer(base, opts) {
  const r = await fetch(base.replace(/\/$/, "") + "/api/rooms", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(opts) });
  const d = await r.json().catch(() => ({ ok: false, why: "Antwort" }));
  if (!r.ok || !d.ok) throw new Error(d.why || "Server " + r.status);
  return d;                                                  // { ok, code, commit }
}

export function connectRoom({ base, code, name, token = null, seed = null, WS = globalThis.WebSocket }) {
  const url = base.replace(/^http/, "ws").replace(/\/$/, "") + `/api/rooms/${code}/ws`;
  const subs = new Set(), tableSubs = new Set();
  let ws = null, tries = 0, closedByUs = false, retry = null, everOpen = false;
  const R = {
    code, state: "connecting", lobby: null, token, you: null, start: null, view: null, end: null, final: null, verified: null, error: null,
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
      const okCommit = (await sha256Hex(end.serverSeed)) === end.commit && end.commit === R.start?.commit;
      const okSeed = (await sha256Hex(`${end.serverSeed}:${end.playerSeeds.filter(Boolean).join(",")}:1`)) === end.seed;
      const { s } = newGame({ ...R.start.cfg, snap: false }, end.seed); for (const a of end.log) apply(s, a);
      const mine = seed == null || end.playerSeeds[R.you] === seed;
      R.final = s; R.verified = okCommit && okSeed && s.finished && mine;
    } catch (e) { console.error(e); R.verified = false; }
    tell({ t: "verified", ok: R.verified });
  }

  function connect() {
    R.state = R.start ? "play" : "connecting";
    try { ws = new WS(url); } catch (e) { R.error = "Verbindung"; R.state = "error"; tell({ t: "state" }); return; }
    ws.onopen = () => { tries = 0; everOpen = true; ws.send(JSON.stringify({ t: "hello", name, token: R.token, seed })); };
    ws.onmessage = ev => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      switch (m.t) {
        case "lobby": R.state = "lobby"; R.lobby = m; R.you = m.you; R.token = m.token; break;
        case "start":
          if (R.start) { R.you = m.you; break; }             // nach dem Wiederverbinden: gleiche Partie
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
      if (FINAL.has(ev.code) || R.state === "done") { R.state = R.state === "done" ? "done" : "closed"; R.error ??= ev.reason || "geschlossen"; tell({ t: "state" }); return; }
      // nie verbunden (Raum unbekannt, Server nicht da): nach drei Versuchen aufgeben
      if (!everOpen && tries >= 2) { R.state = "closed"; R.error ??= "nicht erreichbar"; tell({ t: "state" }); return; }
      R.state = "reconnecting"; tell({ t: "state" });
      retry = setTimeout(connect, Math.min(8000, 500 * 2 ** tries++));
    };
    ws.onerror = () => { };
  }
  connect();
  return R;
}
