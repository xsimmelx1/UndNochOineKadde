// Cloudflare-Hülle für den Online-Raum (die Spiellogik steckt in hub.js, die Regeln in site/engine).
// Worker: legt Räume an (POST /api/rooms → Code) und leitet WebSockets an den Raum weiter (GET /api/rooms/CODE/ws).
// GameRoom (Durable Object, SQLite-Speicher – im Gratis-Tarif nötig): ein Objekt je Raum-Code. WebSockets mit
// Hibernation: zwischen zwei Nachrichten darf das Objekt schlafen und kostet dann keine Laufzeit; der Hub baut sich
// beim Aufwachen aus dem Speicher neu. Zeitaufträge (Bots, Zugzeit, Uhr) laufen über den Wecker (alarm), nicht setTimeout.
import { createHub } from "./hub.js";

const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";        // ohne 0/O und 1/I
const CODE = /^[A-HJ-NP-Z2-9]{5}$/;
const MAX_BODY = 2000, MAX_MSG = 4096;

function newCode() {
  const a = new Uint8Array(5); crypto.getRandomValues(a);
  return [...a].map(x => ALPHA[x % ALPHA.length]).join("");
}
function corsFor(req, env) {
  const o = req.headers.get("Origin") || "";
  const ok = (env.ORIGINS || "").split(",").map(x => x.trim()).filter(Boolean).includes(o);
  return { ok, h: ok ? { "Access-Control-Allow-Origin": o, "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", Vary: "Origin" } : {} };
}
const json = (d, status, h) => new Response(JSON.stringify(d), { status, headers: { ...h, "Content-Type": "application/json" } });

export default {
  async fetch(req, env) {
    const url = new URL(req.url), { ok, h } = corsFor(req, env);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
    if (url.pathname === "/api/health") return json({ ok: true }, 200, h);
    // Nur die eigene App darf Räume anlegen und beitreten (Browser schicken Origin immer mit)
    if (url.pathname.startsWith("/api/rooms") && !ok) return json({ ok: false, why: "Herkunft" }, 403, h);
    if (url.pathname === "/api/rooms" && req.method === "POST") {
      const body = await req.text(); if (body.length > MAX_BODY) return json({ ok: false, why: "zu groß" }, 413, h);
      for (let i = 0; i < 5; i++) {
        const code = newCode(), stub = env.ROOMS.get(env.ROOMS.idFromName(code));
        const r = await stub.fetch(`https://room/init?code=${code}`, { method: "POST", body });
        if (r.status !== 409) return new Response(r.body, { status: r.status, headers: { ...h, "Content-Type": "application/json" } });
      }
      return json({ ok: false, why: "kein Code frei" }, 503, h);
    }
    const m = url.pathname.match(/^\/api\/rooms\/([A-Z0-9]{5})\/ws$/);
    if (m && CODE.test(m[1])) {
      if (req.headers.get("Upgrade") !== "websocket") return json({ ok: false, why: "WebSocket erwartet" }, 426, h);
      return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
    }
    return json({ ok: false, why: "nicht gefunden" }, 404, h);
  },
};

export class GameRoom {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; this.hubP = null; this.wraps = new WeakMap(); }
  // Verbindung für den Hub: meta liegt im Anhang des WebSockets (übersteht das Schlafen)
  wrap(ws) {
    let c = this.wraps.get(ws);
    if (!c) {
      c = {
        get meta() { return ws.deserializeAttachment() || {}; },
        set meta(v) { ws.serializeAttachment(v || {}); },
        send(msg) { try { ws.send(JSON.stringify(msg)); } catch { /* schon zu */ } },
        close(code, why) { try { ws.close(code, why); } catch { /* schon zu */ } },
        closed: false,
      };
      this.wraps.set(ws, c);
    }
    return c;
  }
  hub() {
    const ctx = this.ctx;
    return (this.hubP ??= createHub({
      storage: { get: k => ctx.storage.get(k), put: (k, v) => ctx.storage.put(k, v), delete: k => ctx.storage.delete(k), deleteAll: () => ctx.storage.deleteAll() },
      now: () => Date.now(),
      setAlarm: at => (at == null ? ctx.storage.deleteAlarm() : ctx.storage.setAlarm(at)),
      conns: () => ctx.getWebSockets().filter(ws => ws.readyState === 1).map(ws => this.wrap(ws)),
    }));
  }
  async fetch(req) {
    const url = new URL(req.url), hub = await this.hub();
    if (url.pathname === "/init") {
      let o = null; try { o = await req.json(); } catch { /* leer */ }
      const r = await hub.init(url.searchParams.get("code"), o);
      return json(r, r.ok ? 200 : r.why === "belegt" ? 409 : 400, {});
    }
    if (!hub.exists) return json({ ok: false, why: "Raum unbekannt" }, 404, {});
    const pair = new WebSocketPair(), [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({});
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws, data) {
    if (typeof data !== "string" || data.length > MAX_MSG) return ws.close(1009, "Nachricht zu groß");
    let m; try { m = JSON.parse(data); } catch { return; }
    await (await this.hub()).message(this.wrap(ws), m);
  }
  async webSocketClose(ws, code) {
    const c = this.wrap(ws); c.closed = true;
    try { ws.close(code === 1005 ? 1000 : code, "tschüss"); } catch { /* schon zu */ }
    await (await this.hub()).close(c);
  }
  async webSocketError(ws) { const c = this.wrap(ws); c.closed = true; await (await this.hub()).close(c); }
  async alarm() { await (await this.hub()).alarm(); }
}
