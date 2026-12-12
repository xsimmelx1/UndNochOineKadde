// Cloudflare-Hülle (server/worker.js) mit nachgebautem Durable-Object-Zustand: Wege, Herkunft, Anlegen, Anhänge an WebSockets
import { PROTOCOL } from "../site/engine/remote.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { GameRoom } from "../server/worker.js";

const ORIGIN = "https://xsimmelx1.github.io";
function fakeCtx() {
  const store = new Map(), sockets = [];
  return { sockets, store, alarm: null,
    storage: { get: async k => structuredClone(store.get(k)), put: async (k, v) => { store.set(k, structuredClone(v)); }, delete: async k => store.delete(k),
      deleteAll: async () => store.clear(), setAlarm: async function (at) { this._a = at; }, deleteAlarm: async function () { this._a = null; } },
    getWebSockets: () => sockets, acceptWebSocket: ws => sockets.push(ws) };
}
function fakeWs() {
  let att = null; const ws = { readyState: 1, out: [], serializeAttachment: v => { att = structuredClone(v); }, deserializeAttachment: () => structuredClone(att),
    send: m => ws.out.push(JSON.parse(m)), close: () => { ws.readyState = 3; } };
  return ws;
}
function fakeEnv() {
  const objs = new Map(), ctxs = new Map();
  const env = { ORIGINS: ORIGIN + ",http://localhost:8765",
    ROOMS: { idFromName: n => n, get: id => { if (!objs.has(id)) { const c = fakeCtx(); ctxs.set(id, c); objs.set(id, new GameRoom(c, env)); } return { fetch: (u, init) => objs.get(id).fetch(u instanceof Request ? u : new Request(u, init)) }; } } };
  return { env, objs, ctxs };
}
const req = (path, o = {}) => new Request("https://unok.example" + path, { ...o, headers: { Origin: ORIGIN, ...(o.headers || {}) } });

test("Worker: Gesundheit, fremde Herkunft abgewiesen, unbekannter Weg 404", async () => {
  const { env } = fakeEnv();
  assert.equal((await worker.fetch(req("/api/health"), env)).status, 200);
  const bad = await worker.fetch(new Request("https://unok.example/api/rooms", { method: "POST", body: "{}", headers: { Origin: "https://evil.example" } }), env);
  assert.equal(bad.status, 403);
  assert.equal((await worker.fetch(req("/nix"), env)).status, 404);
  const pre = await worker.fetch(req("/api/rooms", { method: "OPTIONS" }), env);
  assert.equal(pre.headers.get("Access-Control-Allow-Origin"), ORIGIN);
});

test("Worker: Raum anlegen → Code; falscher Modus 400; WebSocket zu unbekanntem Raum 404, ohne Upgrade 426", async () => {
  const { env, objs } = fakeEnv();
  const r = await worker.fetch(req("/api/rooms", { method: "POST", body: JSON.stringify({ mode: "grund", n: 3 }) }), env);
  assert.equal(r.status, 200); const d = await r.json();
  assert.match(d.code, /^[A-HJ-NP-Z2-9]{5}$/); assert.equal(d.commit.length, 64); assert.ok(objs.has(d.code));
  assert.equal((await worker.fetch(req("/api/rooms", { method: "POST", body: JSON.stringify({ mode: "nix" }) }), env)).status, 400);
  assert.equal((await worker.fetch(req(`/api/rooms/${d.code}/ws`), env)).status, 426);
  assert.equal((await worker.fetch(req("/api/rooms/ZZZZZ/ws", { headers: { Upgrade: "websocket" } }), env)).status, 404);
});

test("GameRoom: Platz steht im WebSocket-Anhang und übersteht das Schlafen (neues Objekt, gleicher Speicher)", async () => {
  const { env, objs, ctxs } = fakeEnv();
  const d = await (await worker.fetch(req("/api/rooms", { method: "POST", body: JSON.stringify({ mode: "grund", n: 2 }) }), env)).json();
  const ctx = ctxs.get(d.code), a = fakeWs(); ctx.acceptWebSocket(a); a.serializeAttachment({});
  await objs.get(d.code).webSocketMessage(a, JSON.stringify({ t: "hello", v: PROTOCOL, name: "Anna", seed: "0123456789abcdef" }));
  assert.equal(a.out.at(-1).t, "lobby"); assert.equal(a.deserializeAttachment().seat, 0);
  // schlafen: neues Objekt auf demselben Zustand
  const woke = new GameRoom(ctx, env);
  await woke.webSocketMessage(a, JSON.stringify({ t: "start" }));
  assert.ok(a.out.some(m => m.t === "start"), "Start nach dem Aufwachen");
  assert.ok(ctx.storage._a > 0, "Wecker gestellt");
  await woke.webSocketMessage(a, "x".repeat(5000));
  assert.equal(a.readyState, 3, "zu große Nachricht schließt");
});

test("Worker: Schnelles Spiel lässt sich nicht von außen anlegen; Matcher-Weg nur per WebSocket und eigener Herkunft", async () => {
  const { env, ctxs } = fakeEnv();
  const d = await (await worker.fetch(req("/api/rooms", { method: "POST", body: JSON.stringify({ mode: "grund", n: 4, quick: { tickets: ["a".repeat(32)], m: 80 } }) }), env)).json();
  assert.ok(d.ok);
  assert.equal(ctxs.get(d.code).store.get("hub").opts.quick, null, "quick wurde entfernt");
  assert.equal((await worker.fetch(req("/api/match/ws"), env)).status, 426);
  const bad = await worker.fetch(new Request("https://unok.example/api/match/ws", { headers: { Origin: "https://evil.example", Upgrade: "websocket" } }), env);
  assert.equal(bad.status, 403);
});
