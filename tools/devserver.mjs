// Lokaler Online-Testserver (nur für Tests, keine Pakete nötig): liefert site/ aus und spielt den Cloudflare-Server nach –
// gleiche Raumlogik (server/hub.js, server/matcher.js), gleiche Wege (POST /api/rooms, GET /api/rooms/CODE/ws,
// GET /api/match/ws), echte WebSockets.
// Aufruf: node tools/devserver.mjs [port=8766]
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createHash, randomInt } from "node:crypto";
import { extname, join, normalize } from "node:path";
import { createHub } from "../server/hub.js";
import { createMatcher } from "../server/matcher.js";

const root = new URL("../site/", import.meta.url).pathname.replace(/^\/(\w:)/, "$1");
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".json": "application/json", ".webmanifest": "application/manifest+json", ".txt": "text/plain; charset=utf-8" };
const port = +(process.argv[2] || 8766);
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const rooms = new Map();                                  // Code → { hub, conns, timer }

async function roomFor(code, create) {
  let R = rooms.get(code);
  if (!R && create) {
    const store = new Map(), conns = [];
    R = { conns, timer: null, chain: Promise.resolve() };          // alle Nachrichten eines Raums nacheinander (wie ein Durable Object)
    R.hub = await createHub({
      storage: { get: async k => (store.has(k) ? structuredClone(store.get(k)) : undefined), put: async (k, v) => { store.set(k, structuredClone(v)); },
        delete: async k => store.delete(k), deleteAll: async () => { store.clear(); rooms.delete(code); } },
      now: () => Date.now(),
      setAlarm: async at => { clearTimeout(R.timer); R.timer = at == null ? null : setTimeout(() => R.hub.alarm().catch(e => console.error(e)), Math.max(0, at - Date.now())); },
      conns: () => conns.filter(c => !c.closed),
    });
    rooms.set(code, R);
  }
  return R;
}

async function newRoom(o) {
  let code; do { code = Array.from({ length: 5 }, () => ALPHA[randomInt(ALPHA.length)]).join(""); } while (rooms.has(code));
  const R = await roomFor(code, true), r = await R.hub.init(code, o);
  if (!r.ok) rooms.delete(code);
  return r;
}
// Matchmaker („Schnelles Spiel“) – ein einziger, wie das Durable Object „main“
const M = { conns: [], timer: null, chain: Promise.resolve() };
M.hub = createMatcher({
  now: () => Date.now(),
  setAlarm: async at => { clearTimeout(M.timer); M.timer = at == null ? null : setTimeout(() => { M.chain = M.chain.then(() => M.hub.alarm()).catch(e => console.error(e)); }, Math.max(0, at - Date.now())); },
  conns: () => M.conns.filter(c => !c.closed),
  makeRoom: async o => { const r = await newRoom(o); if (!r.ok) throw new Error(r.why); return { code: r.code, commit: r.commit }; },
});
M.hub.exists = true;

// ---- WebSocket (RFC 6455, nur Text, kleine Nachrichten) ----
function frame(text) {
  const b = Buffer.from(text), n = b.length;
  const head = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([0x81, 127, 0, 0, 0, 0]), Buffer.from([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255])]);
  return Buffer.concat([head, b]);
}
function wsConn(sock, R) {
  let buf = Buffer.alloc(0), meta = { at: Date.now() };          // wie worker.js: Zeitpunkt der Verbindung
  const c = {
    closed: false,
    get meta() { return meta; }, set meta(v) { meta = v || {}; },
    send(m) { if (!c.closed) sock.write(frame(JSON.stringify(m))); },
    close(code = 1000) { if (c.closed) return; c.closed = true; try { sock.end(Buffer.from([0x88, 2, code >> 8, code & 255])); } catch { } },
  };
  R.conns.push(c);
  const gone = () => { if (c.closedSeen) return; c.closedSeen = true; c.closed = true; const i = R.conns.indexOf(c); if (i >= 0) R.conns.splice(i, 1); R.chain = R.chain.then(() => R.hub.close(c)).catch(e => console.error(e)); };
  const deliver = m => { R.chain = R.chain.then(() => R.hub.message(c, m)).catch(e => console.error(e)); };
  sock.on("data", d => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 2) {
      const op = buf[0] & 15, masked = buf[1] & 128; let len = buf[1] & 127, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; } else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      const need = off + (masked ? 4 : 0) + len; if (buf.length < need) return;
      const mask = masked ? buf.subarray(off, off + 4) : null, data = Buffer.from(buf.subarray(off + (masked ? 4 : 0), need));
      if (mask) for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
      buf = buf.subarray(need);
      if (op === 8) { c.close(); return gone(); }
      if (op === 9) { sock.write(Buffer.concat([Buffer.from([0x8a, data.length]), data])); continue; }
      if (op !== 1) continue;
      if (data.length > 4096) { c.close(1009); return gone(); }
      let m; try { m = JSON.parse(data.toString()); } catch { continue; }
      deliver(m);
    }
  });
  sock.on("close", gone); sock.on("error", gone);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/api/health") return res.writeHead(200, { "content-type": "application/json" }).end('{"ok":true}');
  if (url.pathname === "/api/rooms" && req.method === "POST") {
    let body = ""; for await (const ch of req) { body += ch; if (body.length > 2000) return res.writeHead(413).end(); }
    let o = null; try { o = JSON.parse(body); } catch { }
    if (o && typeof o === "object") delete o.quick;              // Schnelles Spiel legt nur der Matchmaker an
    const r = await newRoom(o);
    return res.writeHead(r.ok ? 200 : 400, { "content-type": "application/json" }).end(JSON.stringify(r));
  }
  let p = decodeURIComponent(url.pathname); if (p.endsWith("/")) p += "index.html";
  const f = normalize(join(root, p)); if (!f.startsWith(normalize(root))) { res.writeHead(403).end(); return; }
  try { const b = await readFile(f); res.writeHead(200, { "content-type": types[extname(f)] || "application/octet-stream", "cache-control": "no-store" }).end(b); }
  catch { res.writeHead(404).end("404"); }
});
server.on("upgrade", async (req, sock) => {
  const path = new URL(req.url, "http://x").pathname, m = path.match(/^\/api\/rooms\/([A-Z0-9]{5})\/ws$/);
  const R = path === "/api/match/ws" ? M : m && await roomFor(m[1], false);
  if (!R || !R.hub.exists) { sock.end("HTTP/1.1 404 Not Found\r\n\r\n"); return; }
  if (R === M && !M.hub.canAccept()) { sock.end("HTTP/1.1 503 Service Unavailable\r\n\r\n"); return; }
  const acc = createHash("sha1").update(req.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${acc}\r\n\r\n`);
  wsConn(sock, R);
  R.chain = R.chain.then(() => R.hub.opened?.()).catch(e => console.error(e));
});
server.listen(port, "127.0.0.1", () => console.log("http://127.0.0.1:" + port));
