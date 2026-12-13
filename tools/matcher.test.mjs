// Matchmaker (server/matcher.js): Schlangen je Spielart/Einsatz, sofort bei vier, sonst nach der Wartezeit mit Bots
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMatcher, QUICK } from "../server/matcher.js";
import { PROTOCOL } from "../site/engine/remote.js";

function world({ fail = false } = {}) {
  const conns = [], rooms = [];
  const W = { t: 5_000_000, alarm: null, conns, rooms };
  W.m = createMatcher({
    now: () => W.t, setAlarm: async at => { W.alarm = at; }, conns: () => conns,
    makeRoom: async o => { if (fail) throw new Error("x"); rooms.push(o); return { code: "R" + rooms.length + "XYZ".slice(0, 4 - String(rooms.length).length), commit: "c".repeat(64) }; },
  });
  W.connect = () => { const c = { meta: { at: W.t }, inbox: [], closed: false, send(m) { c.inbox.push(JSON.parse(JSON.stringify(m))); }, close(code) { c.closed = true; c.code = code; } }; conns.push(c); return c; };
  W.find = async (mode = "grund", m = 1) => { const c = W.connect(); await W.m.message(c, { t: "find", v: PROTOCOL, mode, m }); return c; };
  W.run = async ms => { const end = W.t + ms; while (W.alarm != null && W.alarm <= end) { W.t = Math.max(W.t, W.alarm); W.alarm = null; await W.m.alarm(); } W.t = end; };
  return W;
}
const last = (c, t) => [...c.inbox].reverse().find(m => m.t === t);

test("Allein: Wartemeldung, nach der Wartezeit ein Raum mit einem Menschen (Rest Bots)", async () => {
  const W = world(), a = await W.find();
  assert.equal(last(a, "wait").n, 1); assert.equal(last(a, "wait").startAt, W.t + QUICK.wait);
  await W.run(QUICK.wait - 1); assert.equal(W.rooms.length, 0);
  await W.run(2); assert.equal(W.rooms.length, 1);
  const q = W.rooms[0].quick;
  assert.deepEqual({ ...W.rooms[0], quick: { m: q.m, n: q.tickets.length } }, { mode: "grund", n: 4, bot: "mittel", house: { stack: true }, quick: { m: 1, n: 1 } }, "klassisch mit Stapeln");
  assert.equal(last(a, "match").commit, "c".repeat(64), "Fingerabdruck kommt mit");
  assert.match(q.tickets[0], /^[0-9a-f]{32}$/);
  assert.ok(last(a, "match").code && a.closed); assert.equal(last(a, "match").ticket, q.tickets[0], "jeder bekommt seine Karte");
  assert.equal(W.alarm, null);
});

test("Vier gleiche Suchen: sofort ein Raum für alle; der Fünfte wartet mit eigener Zeit weiter", async () => {
  const W = world(), cs = [];
  for (let i = 0; i < 4; i++) { cs.push(await W.find("paar", 4)); W.t += 1000; }
  assert.equal(W.rooms.length, 1); assert.equal(W.rooms[0].quick.tickets.length, 4); assert.equal(W.rooms[0].mode, "paar");
  const code = last(cs[0], "match").code; assert.ok(cs.every(c => last(c, "match")?.code === code && c.closed));
  assert.deepEqual(cs.map(c => last(c, "match").ticket), W.rooms[0].quick.tickets, "verschiedene Karten, je eine");
  const e = await W.find("paar", 4); assert.equal(last(e, "wait").n, 1);
  await W.run(QUICK.wait - 1); assert.equal(W.rooms.length, 1, "der Fünfte nicht vorzeitig");
  await W.run(10); assert.equal(W.rooms.length, 2); assert.equal(W.rooms[1].quick.tickets.length, 1);
});

test("„Jetzt mit Bots starten“: sofort ein Raum mit allen Wartenden derselben Schlange, andere Schlangen warten weiter", async () => {
  const W = world(), a = await W.find("grund", 1), b = await W.find("grund", 1), c = await W.find("grund", 4);
  assert.ok(QUICK.wait <= 5000, "höchstens 5 s warten");
  await W.m.message(b, { t: "now" });
  assert.equal(W.rooms.length, 1); assert.equal(W.rooms[0].quick.tickets.length, 2, "beide Wartenden zusammen");
  assert.ok(last(a, "match") && last(b, "match") && !last(c, "match"), "die ×4-Schlange bleibt");
  await W.m.message(c, { t: "nonsense" }); await W.m.message(W.connect(), { t: "now" });   // ohne Suche: nichts
  assert.equal(W.rooms.length, 1);
});

test("Spielart und Einsatz trennen die Schlangen; Abbrechen und Trennen nehmen aus der Schlange", async () => {
  const W = world();
  const a = await W.find("grund", 1), b = await W.find("grund", 4), c = await W.find("paar", 1), d = await W.find("grund", 1);
  assert.equal(last(d, "wait").n, 2); assert.equal(last(b, "wait").n, 1); assert.equal(last(c, "wait").n, 1);
  await W.m.message(d, { t: "cancel" }); assert.ok(d.closed); assert.equal(last(a, "wait").n, 1);
  c.closed = true; await W.m.close(c);
  await W.run(QUICK.wait + 10);
  assert.equal(W.rooms.length, 2, "grund:1 (nur a) und grund:4 (b) – paar ist weg");
  assert.deepEqual(W.rooms.map(r => r.quick.tickets.length), [1, 1]);
});

test("Ungültiges wird abgewiesen, doppeltes Suchen ignoriert, Fehler beim Anlegen gemeldet", async () => {
  const W = world();
  const x = W.connect(); await W.m.message(x, { t: "find", v: PROTOCOL, mode: "labor", m: 1 }); assert.equal(last(x, "err").why, "Auswahl"); assert.ok(x.closed);
  const y = W.connect(); await W.m.message(y, { t: "find", v: PROTOCOL, mode: "grund", m: 3 }); assert.equal(last(y, "err").why, "Auswahl");
  const o = W.connect(); await W.m.message(o, { t: "find", mode: "grund", m: 1 }); assert.equal(last(o, "err").why, "Update"); assert.equal(o.code, 4006);
  const a = await W.find(); const t0 = a.meta.at; W.t += 5000; await W.m.message(a, { t: "find", v: PROTOCOL, mode: "grund", m: 1 });
  assert.equal(a.meta.at, t0, "Wartezeit beginnt nicht neu");
  const F = world({ fail: true }), b = await F.find(); await F.run(QUICK.wait + 1);
  assert.equal(last(b, "err").why, "Server"); assert.ok(b.closed);
});

test("Einsatz-Stufen: App (economy QUICK_TABLES) und Server (hub QUICK_STAKES) stimmen überein; Profil behält nur gültige", async () => {
  const { QUICK_TABLES } = await import("../site/engine/economy.js");
  const { QUICK_STAKES } = await import("../server/hub.js");
  assert.deepEqual(QUICK_TABLES.map(t => t.m), QUICK_STAKES);
  assert.ok(QUICK_TABLES.every(t => t.entry > 0 && t.level >= 1));
});

test("Verbindungen ohne Suche werden aufgeräumt; Obergrenze für Verbindungen", async () => {
  const W = world();
  const idle = W.connect(); await W.m.opened();
  await W.run(QUICK.idle - 2000);
  const a = await W.find();                                         // sucht erst kurz (Wartezeit 5 s < Aufräumzeit 10 s)
  await W.run(2005);
  assert.equal(idle.code, 4009, "ohne Suche zu"); assert.ok(!a.closed, "Suchende bleiben");
  const X = world();
  for (let i = 0; i < QUICK.maxConns; i++) X.connect();
  assert.equal(X.m.canAccept(), false);
});
