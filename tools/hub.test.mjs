// Online-Raum (server/hub.js) ohne Cloudflare: Speicher, Uhr, Wecker und Verbindungen sind nachgebaut.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHub, checkOpts, LIMITS, MIN_PROTOCOL } from "../server/hub.js";
import { PROTOCOL } from "../site/engine/remote.js";
import { createClient } from "../site/engine/client.js";
import { newGame, apply } from "../site/engine/game.js";
import { sha256Hex } from "../site/engine/rng.js";

// nachgebaute Umgebung; hibernate() wirft den Hub weg und baut ihn aus dem Speicher neu (wie Cloudflare nach dem Schlafen)
async function world() {
  const store = new Map(), conns = [];
  const W = { t: 1_000_000, alarm: null, conns, hub: null, writes: 0, alarmsSet: 0, inAlarm: false };
  const env = {
    storage: {
      get: async k => (store.has(k) ? structuredClone(store.get(k)) : undefined),
      put: async (k, v) => { W.writes++; store.set(k, structuredClone(v)); },
      delete: async k => store.delete(k), deleteAll: async () => store.clear(),
    },
    // wie Cloudflare: ganze Millisekunden; ein Wecker, der im Wecker auf „jetzt“ oder früher gestellt wird, kommt erst ~30 s später
    now: () => W.t, setAlarm: async at => { W.alarm = at == null ? null : W.inAlarm && Math.floor(at) <= W.t ? W.t + 30000 : Math.floor(at); W.alarmsSet++; }, conns: () => conns,
  };
  W.store = store;
  W.hibernate = async () => { W.hub = await createHub(env); };
  W.connect = (name, extra = {}) => {
    const c = { meta: { at: W.t }, inbox: [], closed: false, name, send(m) { c.inbox.push(JSON.parse(JSON.stringify(m))); }, close(code) { c.closed = true; c.code = code; } };
    conns.push(c); return c;
  };
  W.say = (c, m) => W.hub.message(c, m?.t === "hello" && !("v" in m) ? { ...m, v: PROTOCOL } : m);   // wie die App
  W.drop = async c => { c.closed = true; conns.splice(conns.indexOf(c), 1); await W.hub.close(c); };
  // Zeit vorspulen; fällige Wecker auslösen
  W.run = async ms => { const end = W.t + ms; while (W.alarm != null && W.alarm <= end) { W.t = Math.max(W.t, W.alarm); W.alarm = null; W.inAlarm = true; try { await W.hub.alarm(); } finally { W.inAlarm = false; } } W.t = end; };
  W.hub = await createHub(env);
  return W;
}
const last = (c, t) => [...c.inbox].reverse().find(m => m.t === t);

// Spieler, der nur nach seiner Sicht handelt (wie der Tisch)
function player(W, c) {
  let cl = null, seen = 0;
  return {
    get cl() { return cl; },
    // neue Nachrichten verarbeiten; gibt den Zug zurück, den dieser Spieler jetzt machen will (oder null)
    step() {
      for (; seen < c.inbox.length; seen++) { const m = c.inbox[seen]; if (m.t === "start") cl = createClient({ cfg: m.cfg }); if (m.t === "ev" && cl) cl.take(m); }
      const v = cl?.view; if (!v || v.finished || v.lastOpen || v.out[v.me]) return null;
      if ((v.pend ? v.pend.p : v.cur) !== v.me) return null;
      const L = cl.legal.filter(a => !["catch", "call", "jump"].includes(a.t)); if (!L.length) return null;
      const a = L.find(x => x.t === "play") || L.find(x => x.t === "draw") || L[0];
      return a.t === "give" ? { t: "give", ids: null } : a.t === "play" && cl.cards[a.id].c < 0 ? { ...a, color: 0 } : a;
    },
  };
}
// Partie laufen lassen: Spieler handeln nach 400 ms, dazwischen läuft die Zeit (Bots, Fenster, Zugzeit)
async function play(W, ps, { idle = [], hibernateEvery = 0, maxSteps = 6000 } = {}) {
  for (let i = 0; i < maxSteps && W.hub.phase === "play"; i++) {
    let acted = false;
    for (const [k, p] of ps.entries()) {
      if (idle.includes(k)) continue;
      const a = p.step(); if (a) { await W.run(400); if (p.step()) { await W.say(p.c, { t: "act", a: p.step() }); acted = true; } }
    }
    if (!acted) await W.run(500);
    if (hibernateEvery && i % hibernateEvery === 0) await W.hibernate();
  }
}
async function lobby(W, names, opts = { mode: "grund", n: 4 }) {
  const r = await W.hub.init("ABCDE", opts); assert.ok(r.ok, JSON.stringify(r));
  const cs = [];
  for (const nm of names) { const c = W.connect(nm); await W.say(c, { t: "hello", name: nm, seed: "0123456789abcdef" }); cs.push(c); }
  return cs;
}

test("Optionen: unbekannter Modus abgelehnt, Teams immer 4, Datums-Modi nicht online, Uhr nur erlaubte Werte", () => {
  assert.equal(checkOpts({ mode: "xyz" }).ok, false);
  assert.equal(checkOpts({ mode: "tag" }).ok, false);
  assert.equal(checkOpts({ mode: "tagesdeck" }).ok, false);
  assert.equal(checkOpts({ mode: "paar", n: 2 }).opts.n, 4);
  assert.equal(checkOpts({ mode: "grund", n: 9 }).opts.n, 4);
  assert.equal(checkOpts({ mode: "grund", matchTime: 77 }).opts.matchTime, 0);
  assert.equal(checkOpts({ mode: "ueberleben", matchTime: 180 }).opts.matchTime, 0);
  assert.deepEqual(checkOpts({ mode: "grund", house: { stack: true, evil: true } }).opts.house, { stack: true });
});

test("Lobby: Plätze, Gastgeber startet, nur er; voller Raum und Beitritt nach Start abgewiesen", async () => {
  const W = await world();
  const [a, b] = await lobby(W, ["Anna", "Ben"], { mode: "grund", n: 3 });
  const la = last(a, "lobby");
  assert.equal(la.you, 0); assert.equal(la.host, 0); assert.equal(la.seats.filter(Boolean).length, 2); assert.equal(la.commit.length, 64);
  assert.equal(last(b, "lobby").you, 1);
  const c = W.connect("Cleo"); await W.say(c, { t: "hello", name: "Cleo<script>", seed: "c".repeat(16) });
  assert.equal(last(c, "lobby").seats[2].name, "Cleoscript");
  const d = W.connect("Dora"); await W.say(d, { t: "hello", name: "Dora" });
  assert.equal(d.closed, true); assert.equal(last(d, "err").why, "voll");
  await W.say(b, { t: "start" }); assert.equal(last(b, "err").why, "nur Gastgeber"); assert.equal(W.hub.phase, "lobby");
  await W.say(a, { t: "start" }); assert.equal(W.hub.phase, "play");
  assert.ok(last(a, "start") && last(b, "start") && last(c, "start"));
  const e = W.connect("Emil"); await W.say(e, { t: "hello", name: "Emil" });
  assert.equal(e.closed, true); assert.equal(last(e, "err").why, "läuft schon");
});

test("Zwei Menschen + zwei Bots: Partie endet, keiner sieht fremde Karten, Seed offengelegt und nachrechenbar", async () => {
  const W = await world();
  const cs = await lobby(W, ["Anna", "Ben"]);
  await W.say(cs[0], { t: "start" });
  const ps = cs.map(c => Object.assign(player(W, c), { c }));
  await play(W, ps);
  assert.equal(W.hub.phase, "done", "Partie nicht beendet");
  for (const [k, c] of cs.entries()) {
    const st = last(c, "start"); assert.equal(st.you, k);
    // vor dem Ende: fremde Hände nur als Anzahl (null), außer Partner (hier keine Teams)
    for (const m of c.inbox.filter(m => m.t === "ev" && !m.view.finished)) {
      m.view.hands.forEach((h, q) => { if (q !== k) assert.ok(h.every(x => x === null), "fremde Hand sichtbar"); });
      for (const e of m.ev) if (e.e === "draw" && e.p !== k) assert.ok(e.ids.every(x => x === null), "fremde gezogene Karte sichtbar");
    }
    const end = last(c, "end"); assert.ok(end, "kein Ende gemeldet");
    assert.equal(await sha256Hex(end.serverSeed), end.commit, "Fingerabdruck passt nicht");
    assert.equal(end.seed, await sha256Hex(`${end.serverSeed}:${end.playerSeeds.filter(Boolean).join(",")}:1`));
    // nachrechnen: Seed + Protokoll ergeben dasselbe Ende
    const { s } = newGame({ ...st.cfg, snap: false }, end.seed); for (const a of end.log) apply(s, a);
    assert.ok(s.finished); assert.deepEqual(s.ranking, last(c, "ev").view.ranking);
  }
  assert.ok(W.writes < 600, "zu viele Schreibzugriffe: " + W.writes);
});

test("Schlafen (Hub aus dem Speicher neu) mitten in der Partie: läuft weiter und endet gleich gut", async () => {
  const W = await world();
  const cs = await lobby(W, ["Anna", "Ben"], { mode: "eskalation", n: 4, matchTime: 300 });
  await W.say(cs[0], { t: "start" });
  const ps = cs.map(c => Object.assign(player(W, c), { c }));
  await play(W, ps, { hibernateEvery: 7 });
  assert.equal(W.hub.phase, "done");
  const end = last(cs[1], "end"); const st = last(cs[1], "start");
  const { s } = newGame({ ...st.cfg, snap: false }, end.seed); for (const a of end.log) apply(s, a);
  assert.ok(s.finished, "Protokoll nach dem Schlafen nicht schlüssig");
});

test("Verbindung weg: Auto-Play übernimmt, Rückkehr mit token auf denselben Platz; fremder token wird nicht angenommen", async () => {
  const W = await world();
  const cs = await lobby(W, ["Anna", "Ben"]);
  const tokB = last(cs[1], "lobby").token;
  await W.say(cs[0], { t: "start" });
  await W.drop(cs[1]);
  const pa = Object.assign(player(W, cs[0]), { c: cs[0] });
  let mid;
  for (let i = 0; i < 40 && W.hub.phase === "play"; i++) { await play(W, [pa], { maxSteps: 10 }); mid = await W.store.get("room"); if (mid.auto[1]) break; }
  assert.equal(W.hub.phase, "play", "Partie schon vorbei – Test braucht eine längere Partie");
  assert.ok(mid.auto[1], "Auto-Play für den Getrennten nicht an");
  const x = W.connect("Mallory"); await W.say(x, { t: "hello", name: "M", token: "f".repeat(32) });
  assert.equal(x.closed, true, "fremder token kam rein");
  const b2 = W.connect("Ben"); await W.say(b2, { t: "hello", name: "Ben", token: tokB });
  assert.equal(last(b2, "start").you, 1); assert.ok(last(b2, "ev").view.hands[1].every(id => id !== null));
  const pb = Object.assign(player(W, b2), { c: b2 });
  await W.say(b2, { t: "act", a: { t: "self" } });
  await play(W, [pa, pb]);
  assert.equal(W.hub.phase, "done");
});

test("Unerlaubter Zug: reject, Protokoll unverändert; Spruch nur aus der Liste und mit Abklingzeit", async () => {
  const W = await world();
  const cs = await lobby(W, ["Anna", "Ben"]);
  await W.say(cs[0], { t: "start" });
  const n0 = (await W.store.get("room")).log.length;
  const mine = last(cs[1], "ev").view.hands[1], notMine = [...Array(200).keys()].find(id => !mine.includes(id));   // nie eigene Karte (zufälliger Seed)
  await W.say(cs[1], { t: "act", a: { t: "play", id: notMine } });
  await W.say(cs[1], { t: "act", a: { t: "lapse", p: 0 } });
  assert.equal(cs[1].inbox.filter(m => m.t === "reject").length, 2);
  assert.equal((await W.store.get("room")).log.length, n0);
  await W.say(cs[0], { t: "say", text: "Haha!" }); await W.say(cs[0], { t: "say", text: "Haha!" }); await W.say(cs[0], { t: "say", text: "<b>x</b>" });
  assert.equal(cs[1].inbox.filter(m => m.t === "say").length, 1);
});

test("Lobby: Verlassen gibt den Platz frei (Gastgeber wechselt); getrennte Plätze werden beim Start Bots", async () => {
  const W = await world();
  const [a, b, c] = await lobby(W, ["Anna", "Ben", "Cleo"]);
  await W.say(a, { t: "leave" });
  assert.equal(last(b, "lobby").host, 1); assert.equal(last(b, "lobby").seats[0], null);
  await W.drop(c);
  await W.say(b, { t: "start" });
  const st = last(b, "start");
  assert.deepEqual(st.levels.map(x => !!x), [true, false, true, true]);
});

test("Aufräumen: leere Lobby nach 30 min, beendete Partie nach 30 min weg", async () => {
  const W = await world();
  await lobby(W, ["Anna"]);
  await W.run(LIMITS.lobbyIdle + 1000);
  assert.equal(W.store.size, 0); assert.equal(W.hub.exists, false);
});

test("Partie verlassen: Bot übernimmt (auch nach dem Schlafen), die anderen spielen zu Ende; der Letzte gibt auf", async () => {
  const W = await world();
  const cs = await lobby(W, ["Anna", "Ben", "Cleo"]);
  await W.say(cs[0], { t: "start" });
  const ps = cs.map(c => Object.assign(player(W, c), { c }));
  await play(W, ps, { maxSteps: 8 });
  assert.equal(W.hub.phase, "play");
  await W.say(cs[1], { t: "leave" });
  assert.equal(cs[1].closed, true); assert.ok(last(cs[0], "left"), "andere erfahren es");
  assert.equal((await W.store.get("room")).bots[1], "mittel");
  await W.hibernate();
  assert.equal((await W.store.get("room")).bots[1], "mittel");
  const back = W.connect("Ben"); await W.say(back, { t: "hello", name: "Ben", token: last(cs[1], "lobby").token });
  assert.equal(back.closed, true, "verlassener Platz ist nicht mehr seiner");
  // wer kurz weg war, erfährt beim Wiederverbinden, dass der Platz jetzt ein Bot ist
  const c2 = W.connect("Cleo"); await W.say(c2, { t: "hello", name: "Cleo", token: last(cs[2], "lobby").token });
  assert.equal(last(c2, "start").levels[1], "mittel"); assert.equal(last(c2, "start").levels[0], null);
  ps[2] = Object.assign(player(W, c2), { c: c2 });
  await play(W, [ps[0], ps[2]]);
  assert.equal(W.hub.phase, "done");
  const end = last(cs[0], "end");
  assert.ok(!end.log.some((a, i) => i > 0 && a.p === 1 && a.t === "resign"), "verlassen ist kein Aufgeben");
});

test("Letzter Mensch verlässt die Partie: sie endet (Aufgeben), Raum wird aufgeräumt", async () => {
  const W = await world();
  const cs = await lobby(W, ["Anna", "Ben"]);
  await W.say(cs[0], { t: "start" });
  await W.say(cs[1], { t: "leave" }); assert.equal(W.hub.phase, "play");
  await W.say(cs[0], { t: "leave" }); assert.equal(W.hub.phase, "done");
  await W.run(LIMITS.doneKeep + 1000);
  assert.equal(W.store.size, 0);
});

test("Schlafen zwischen jedem Wecker: Zugzeit läuft trotzdem ab, untätige Spieler halten den Raum nicht auf", async () => {
  const W = await world();
  const cs = await lobby(W, ["Anna", "Ben"]);
  await W.say(cs[0], { t: "start" });
  const n0 = (await W.store.get("room")).log.length;
  for (let i = 0; i < 300; i++) { await W.run(1000); await W.hibernate(); }      // 300 s, niemand tippt
  const r = await W.store.get("room");
  assert.ok(r.log.length > n0 + 5, `Partie steht: ${n0} → ${r.log.length}`);
  assert.ok(r.auto[0] && r.auto[1], "Auto-Play nach zwei verpassten Zügen");
});

test("Aufgeben per act wird abgewiesen (beendete sonst die Partie für alle)", async () => {
  const W = await world();
  const cs = await lobby(W, ["Anna", "Ben"]);
  await W.say(cs[0], { t: "start" });
  await W.say(cs[1], { t: "act", a: { t: "resign" } });
  assert.equal(W.hub.phase, "play"); assert.equal(last(cs[1], "reject").a.t, "resign");
});

test("Nach Ende und Schlafen zurückkommen: Endstand und Seed kommen trotzdem", async () => {
  const W2 = await world(); const ds = await lobby(W2, ["Cleo", "Dora"]); await W2.say(ds[0], { t: "start" });
  const ps = ds.map(c => Object.assign(player(W2, c), { c })); await play(W2, ps);
  assert.equal(W2.hub.phase, "done");
  const tokD = last(ds[1], "lobby").token; await W2.drop(ds[1]); await W2.hibernate();
  const d2 = W2.connect("Dora"); await W2.say(d2, { t: "hello", name: "Dora", token: tokD });
  assert.ok(last(d2, "start") && last(d2, "end") && last(d2, "ev").view.finished, "nichts bekommen");
});

test("„Selbst spielen“ wird gemeldet und gespeichert (übersteht das Schlafen)", async () => {
  const W = await world();
  const cs = await lobby(W, ["Anna", "Ben"]);
  await W.say(cs[0], { t: "start" });
  for (let i = 0; i < 200 && !(await W.store.get("room")).auto[1]; i++) await W.run(1000);
  assert.ok((await W.store.get("room")).auto[1]);
  const before = cs[1].inbox.length;
  await W.say(cs[1], { t: "act", a: { t: "self" } });
  assert.ok(cs[1].inbox.slice(before).some(m => m.t === "ev" && m.view.auto === false), "Sicht nicht geschickt");
  assert.equal((await W.store.get("room")).auto[1], false, "nicht gespeichert");
});

test("Eine Verbindung bekommt nur einen Platz (zweites hello ohne token)", async () => {
  const W = await world();
  const [a] = await lobby(W, ["Anna"], { mode: "grund", n: 4 });
  await W.say(a, { t: "hello", name: "Anna2" }); await W.say(a, { t: "hello", name: "Anna3" });
  assert.equal(last(a, "lobby").seats.filter(Boolean).length, 1);
});

test("Bots ziehen zügig, auch mit Cloudflares ganzen Millisekunden (Wecker nie zu früh)", async () => {
  const W = await world();
  const cs = await lobby(W, ["Anna"], { mode: "grund", n: 4, bot: "leicht" });
  await W.say(cs[0], { t: "start" });
  const n0 = (await W.store.get("room")).log.length;
  await W.run(60000);                    // Einleitung, Annas Zugzeit (2×, dann Auto-Play), je Bot ~1 s: gemessen 24–28 Züge, mit dem Fehler 5–18
  const r = await W.store.get("room");
  assert.ok(r.log.length >= n0 + 21, `Bots stehen: ${n0} → ${r.log.length}`);
});

const TK = ["a".repeat(32), "b".repeat(32), "c".repeat(32)];
test("Schnelles Spiel: startet von selbst, sobald alle Eintrittskarten eingelöst sind – mit Einsatz; kein Gastgeber-Start", async () => {
  assert.equal(checkOpts({ mode: "grund", quick: { tickets: TK.slice(0, 2), m: 3 } }).ok, false, "Einsatz nur aus der Liste");
  assert.equal(checkOpts({ mode: "grund", n: 2, quick: { tickets: TK, m: 4 } }).ok, false, "höchstens n Karten");
  assert.equal(checkOpts({ mode: "grund", quick: { tickets: [TK[0], TK[0]], m: 4 } }).ok, false, "Karten verschieden");
  assert.equal(checkOpts({ mode: "grund", quick: { tickets: ["xyz"], m: 4 } }).ok, false, "Karten-Format");
  const W = await world();
  const r = await W.hub.init("QUICK", { mode: "grund", n: 4, quick: { tickets: TK.slice(0, 2), m: 4 } }); assert.ok(r.ok);
  const a = W.connect("Anna"); await W.say(a, { t: "hello", name: "Anna", ticket: TK[0], seed: "1".repeat(16) });
  assert.equal(W.hub.phase, "lobby"); assert.equal(last(a, "lobby").quick.expect, 2);
  await W.say(a, { t: "start" }); assert.equal(W.hub.phase, "lobby"); assert.equal(last(a, "err").why, "startet von selbst");
  // ohne oder mit falscher/schon benutzter Karte kein Platz – auch nicht mit dem Code (zweite Verbindung desselben Spielers)
  for (const tk of [undefined, "f".repeat(32), TK[0]]) {
    const x = W.connect("X"); await W.say(x, { t: "hello", name: "X", ...(tk ? { ticket: tk } : {}) });
    assert.equal(x.code, 4007, "kein Zutritt " + tk); assert.equal(last(x, "err").why, "kein Zutritt");
  }
  assert.equal(W.hub.phase, "lobby", "keine fremden Plätze");
  const b = W.connect("Ben"); await W.say(b, { t: "hello", name: "Ben", ticket: TK[1], seed: "2".repeat(16) });
  assert.equal(W.hub.phase, "play");
  const st = last(b, "start");
  assert.equal(st.stake, 4); assert.equal(st.chips, undefined, "kein Guthaben im Protokoll"); assert.deepEqual(st.levels.map(Boolean), [false, false, true, true]);
  assert.ok(last(a, "ev") && last(b, "ev"));
});

test("Schnelles Spiel: Erwartete kommen nicht alle – nach der Wartezeit mit denen, die da sind; keiner da → Raum weg", async () => {
  const W = await world();
  await W.hub.init("QUICK", { mode: "paar", n: 4, quick: { tickets: TK, m: 1 } });
  const a = W.connect("Anna"); await W.say(a, { t: "hello", name: "Anna", ticket: TK[2] });
  await W.run(9000); assert.equal(W.hub.phase, "lobby");
  await W.run(1500); assert.equal(W.hub.phase, "play", "nach 10 s gestartet");
  assert.deepEqual(last(a, "start").levels.map(Boolean), [false, true, true, true]);
  const W2 = await world();
  await W2.hub.init("LEER1", { mode: "grund", n: 4, quick: { tickets: TK.slice(0, 2), m: 1 } });
  const idle = W2.connect("nie hello");
  await W2.run(11000); assert.equal(W2.hub.exists, false); assert.equal(W2.alarm, null);
  assert.equal(idle.code, 4000, "auch Verbindungen ohne Platz werden geschlossen");
});

test("Alte App (Protokoll zu alt) bekommt „Update“; Verbindungen ohne hello werden aufgeräumt und sperren niemanden aus", async () => {
  assert.ok(PROTOCOL >= MIN_PROTOCOL, "aktuelle App passt zum Server");
  const W = await world();
  const [a, b] = await lobby(W, ["Anna", "Ben"], { mode: "grund", n: 2 });
  const old = W.connect("Alt"); await W.hub.message(old, { t: "hello", name: "Alt" });
  assert.equal(old.code, 4006); assert.equal(last(old, "err").why, "Update");
  // App neuer als der Server (Server noch nicht aktualisiert): klar abweisen statt nach alten Regeln spielen
  const neu = W.connect("Neu"); await W.hub.message(neu, { t: "hello", v: PROTOCOL + 1, name: "Neu" });
  assert.equal(neu.code, 4006); assert.equal(last(neu, "err").why, "Server-Update");
  await W.say(a, { t: "start" }); assert.equal(W.hub.phase, "play");
  const tokB = last(b, "start") && last(b, "lobby").token;
  await W.drop(b);
  const junk = []; for (let i = 0; i < LIMITS.extraConns + 3; i++) { junk.push(W.connect("leer")); await W.hub.opened(); }
  const nb = W.connect("Neu"); await W.say(nb, { t: "hello", name: "Neu" });
  assert.equal(nb.code, 4002, "neue Plätze: Grenze greift");
  const b2 = W.connect("Ben"); await W.say(b2, { t: "hello", name: "Ben", token: tokB });
  assert.ok(!b2.closed, "mit Schlüssel trotzdem zurück"); assert.ok(last(b2, "start"));
  await W.run(11000);
  assert.ok(junk.every(c => c.code === 4009), "ohne hello nach 10 s zu");
  assert.ok(!a.closed && !b2.closed);
});

test("Dauerfeuer: Nachrichten-Eimer schließt die Verbindung; derselbe Seed wird nicht neu gespeichert", async () => {
  const W = await world();
  const [a] = await lobby(W, ["Anna"], { mode: "grund", n: 4 });
  const w0 = W.writes;
  for (let i = 0; i < 20; i++) await W.say(a, { t: "seed", seed: "0123456789abcdef" });
  assert.equal(W.writes, w0, "unveränderter Seed: kein Schreiben");
  for (let i = 0; i < 6; i++) { W.t += 1000; await W.say(a, { t: "seed", seed: (i % 2 ? "0" : "f").repeat(16) }); }
  assert.equal(W.writes, w0, "Seed steht fest: Wechseln schreibt nicht");
  const tok = last(a, "lobby").token;
  for (let i = 0; i < 6; i++) { W.t += 1000; await W.say(a, { t: "hello", name: "Anna", token: tok }); }
  assert.equal(W.writes, w0, "wiederholtes hello in der Lobby: nur selten speichern");
  for (let i = 0; i < 60 && !a.closed; i++) await W.say(a, { t: "say", text: "Uff!" });
  assert.equal(a.code, 4008);
  // mit Pausen (normales Spiel) nie
  const W2 = await world(); const [b] = await lobby(W2, ["Ben"], { mode: "grund", n: 4 });
  for (let i = 0; i < 200; i++) { W2.t += 200; await W2.say(b, { t: "say", text: "Uff!" }); }
  assert.ok(!b.closed);
});

test("Zug nach Ablauf der Zugzeit zählt nicht (auch wenn der Wecker nachhinkt)", async () => {
  const W = await world();
  // drei Plätze: bei zwei käme Anna nach einem Aussetzen/Richtungswechsel des Auto-Zugs gleich wieder dran (dann zählt ihr Zug zu Recht)
  const cs = await lobby(W, ["Anna"], { mode: "grund", n: 3, bot: "leicht" });
  await W.say(cs[0], { t: "start" });
  const p = player(W, cs[0]); p.c = cs[0];
  // bis Anna eine Karte legen kann (ohne passende Karte zöge der Raum vor der Zugzeit von selbst – anderer Fall)
  let a = null;
  for (let i = 0; i < 400; i++) {
    a = p.step();
    if (a?.t === "play" && last(cs[0], "ev").view.turnLeft > 5000) break;
    if (a) await W.say(cs[0], { t: "act", a }); a = null; await W.run(300);
  }
  assert.ok(a, "Anna kann legen");
  const n0 = (await W.store.get("room")).log.length;
  const alarm = W.alarm; W.alarm = null;                  // Wecker hinkt nach
  W.t += last(cs[0], "ev").view.turnLeft + 1500 + 100;     // Zugzeit samt Kulanz gerade vorbei (Bot denkt noch)
  await W.say(cs[0], { t: "act", a });
  assert.ok(last(cs[0], "reject"), "verspäteter Zug abgewiesen");
  assert.ok(cs[0].inbox.some(m => m.t === "ev" && m.ev.some(e => e.e === "timeout")), "Zeitablauf gemeldet");
  assert.ok((await W.store.get("room")).log.length > n0, "Auto-Zug statt des verspäteten");
  void alarm;
});

test("Jeder Mensch hat seinen Seed im Deck – auch wenn der Raum sofort startet (sonst „nicht nachgerechnet“)", async () => {
  // Schnelles Spiel allein: Karte eingelöst, Seed kommt erst nach „lobby“ → Start wartet auf ihn
  const W = await world();
  await W.hub.init("SOLO1", { mode: "grund", n: 4, quick: { tickets: [TK[0]], m: 1 } });
  const a = W.connect("Anna"); await W.say(a, { t: "hello", name: "Anna", ticket: TK[0] });
  assert.equal(W.hub.phase, "lobby", "wartet auf den Seed");
  await W.say(a, { t: "seed", seed: "abcdef0123456789" });
  assert.equal(W.hub.phase, "play", "Seed da → los");
  // Seed gleich mit hello (App kennt den Fingerabdruck vom Matchmaker): sofort los
  const W2 = await world();
  await W2.hub.init("SOLO2", { mode: "grund", n: 4, quick: { tickets: [TK[1]], m: 1 } });
  const b = W2.connect("Ben"); await W2.say(b, { t: "hello", name: "Ben", ticket: TK[1], seed: "0123456789abcdef" });
  assert.equal(W2.hub.phase, "play");
  await W2.say(b, { t: "act", a: { t: "self" } });
  // Partie zu Ende spielen lassen (Auto-Play) und offengelegte Seeds prüfen
  for (let i = 0; i < 400 && W2.hub.phase === "play"; i++) await W2.run(5000);
  const end = last(b, "end"); assert.ok(end, "Ende");
  assert.equal(end.playerSeeds[0], "0123456789abcdef");
  assert.equal(end.seed, await sha256Hex(`${(await W2.store.get("hub")).serverSeed}:0123456789abcdef:1`));
  // Seed kommt nie: nach kurzer Wartezeit trotzdem los
  const W3 = await world();
  await W3.hub.init("SOLO3", { mode: "grund", n: 4, quick: { tickets: [TK[2]], m: 1 } });
  const c = W3.connect("Cem"); await W3.say(c, { t: "hello", name: "Cem", ticket: TK[2] });
  await W3.run(2900); assert.equal(W3.hub.phase, "lobby");
  await W3.run(200); assert.equal(W3.hub.phase, "play", "nach 3 s ohne Seed gestartet");
  // Mit Freunden: Gastgeber startet, der Neue hat noch keinen Seed → kurz warten, mit Seed sofort
  const W4 = await world();
  await W4.hub.init("FREUN", { mode: "grund", n: 4 });
  const h = W4.connect("Host"); await W4.say(h, { t: "hello", name: "Host", seed: "1".repeat(16) });
  const g = W4.connect("Gast"); await W4.say(g, { t: "hello", name: "Gast" });
  await W4.say(h, { t: "start" }); assert.equal(W4.hub.phase, "lobby");
  await W4.say(g, { t: "seed", seed: "2".repeat(16) }); assert.equal(W4.hub.phase, "play");
  const st4 = await W4.store.get("hub"); assert.deepEqual(st4.seeds.slice(0, 2), ["1".repeat(16), "2".repeat(16)]);
});

test("Labor: nur echte Sonderkarten – andere Kartentypen werden aussortiert, der Raum startet trotzdem", async () => {
  assert.deepEqual(checkOpts({ mode: "labor", specials: ["swap", "rev", "w4", "half", "trick", "wr4"] }).opts.specials, ["trick", "wr4"]);
  const W = await world();
  await W.hub.init("ABCDE", { mode: "labor", n: 2, specials: ["swap", "d2"] });
  const a = W.connect("A"); await W.say(a, { t: "hello", name: "A", seed: "0123456789abcdef" });
  await W.say(a, { t: "start" });
  assert.equal(W.store.get("hub").phase, "play"); assert.ok(last(a, "start"), "Partie läuft");
});

test("Nach dem Aufwachen: neue Verbindung stellt den Wecker nicht hinter den fälligen Bot-Zug", async () => {
  const W = await world();
  await W.hub.init("ABCDE", { mode: "grund", n: 4 });
  const a = W.connect("A"); await W.say(a, { t: "hello", name: "A", seed: "0123456789abcdef" });
  const b = W.connect("B"); await W.say(b, { t: "hello", name: "B", seed: "fedcba9876543210" });
  await W.say(a, { t: "start" });
  let due = null;
  for (let i = 0; i < 300 && due == null; i++) { await W.run(100); const d = W.alarm - W.t; if (d > 0 && d < 2000) due = W.alarm; }
  assert.ok(due, "ein Bot-Zug steht an");
  await W.hibernate(); W.connect("X"); await W.hub.opened();
  assert.equal(W.alarm, due, "Wecker bleibt beim fälligen Zug");
});
