// Spielraum mit Uhr (site/engine/room.js): Bots, Zeitfenster, Eingabeprüfung, Partie-Uhr, Wiederherstellen
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { newGame, apply, legal } from "../site/engine/game.js";
import { buildConfig, MODES } from "../site/engine/modes.js";
import { createRoom, sanitize, ROOM_TIMES } from "../site/engine/room.js";

const seed = x => createHash("sha256").update(String(x)).digest("hex");
const players = (humans, n = 4, lv = "4") => Array.from({ length: n }, (_, p) => ({ name: "S" + p, bot: humans.includes(p) ? false : lv }));
// Zeit vorspulen: immer zum nächsten Zeitauftrag; human(p, room, now) darf handeln
function runRoom(room, { start = 0, until = 3600e3, human = null } = {}) {
  let now = start, steps = 0;
  room.tick(now);
  while (!room.state.finished && steps++ < 20000) {
    if (human) { const r = human(room, now); if (r) { now = r; continue; } }
    const t = room.nextAt(); if (t === Infinity || t > until) break;
    now = Math.max(now, t); room.tick(now);
  }
  return now;
}
// Nachspielen aus Seed + Protokoll ergibt dieselbe Partie (fair nachprüfbar)
function replays(cfg, sd, room) {
  const { s } = newGame(cfg, sd); for (const a of room.state.log) apply(s, a);
  assert.equal(s.finished, room.state.finished); assert.deepEqual(s.ranking, room.state.ranking); assert.deepEqual(s.hands, room.state.hands);
}

test("Nur Bots: jede Partie läuft im Raum bis zum Ende, Zeitpunkte steigen, Nachspielen stimmt (alle Modi)", () => {
  for (const k of Object.keys(MODES)) for (let g = 0; g < 3; g++) {
    const n = MODES[k].teams ? 4 : 2 + g;
    const cfg = buildConfig(k, { players: players([], n, String(1 + g * 3)), matchTime: g === 2 ? 0 : 600 });
    const sd = seed(k + g), room = createRoom({ cfg, seed: sd, now: 1000 });
    assert.ok(room.initial.some(e => e.e === "deal"));
    const end = runRoom(room, { start: 1000 });
    assert.ok(room.state.finished, `${k} ${g}: beendet`);
    assert.ok(end >= 1000 + ROOM_TIMES.intro, "nichts vor der Startanzeige");
    assert.ok(!room.state.log.some(a => a.t === "rage"), `${k}: kein Wutwurf (Wutmodus entfernt)`);
    replays(cfg, sd, room);
  }
});

test("Eingaben: fremde Züge, fremde Karten, Server-Aktionen und Unsinn werden abgelehnt und nicht protokolliert", () => {
  const cfg = buildConfig("grund", { players: players([0, 1], 4) });
  const room = createRoom({ cfg, seed: seed("in"), now: 0 }), s = room.state;
  const p = s.cur, q = (p + 1) % 4, logN = s.log.length;
  const notMine = s.hands[q][0];
  for (const [who, a] of [[p, { t: "play", id: notMine }], [p, { t: "lapse", p }], [p, { t: "timeup" }], [p, null], [p, { t: "play" }], [p, { t: "rage", q, id: s.hands[p][0] }],
    [p, { t: "color", color: 2 }], [p, { t: "give", ids: [notMine] }], [7, { t: "draw" }], [p, { t: "hack", p: q }]]) {
    assert.equal(room.act(who, a, 5000).ok, false, JSON.stringify(a));
  }
  if (q === 0 || q === 1) assert.equal(room.act(q, { t: "draw" }, 5000).ok, false, "nicht am Zug");
  assert.equal(s.log.length, logN, "nichts protokolliert");
  // Erlaubtes geht durch, fremdes Feld p wird überschrieben
  const L = legal(s, p).find(x => x.t === "draw");
  if ([0, 1].includes(p)) { const r = room.act(p, { ...L, p: 3, junk: 1 }, 5000); assert.ok(r.ok); assert.equal(s.log[logN].p, p); assert.ok(!("junk" in s.log[logN])); }
  assert.equal(sanitize(s, 0, { t: "resign" }).t, "resign");
});

test("„Letzte!“-Fenster: Bots erwischen nach Stufe, sonst schließt es nach genau 3 s", () => {
  let caught = 0, lapsed = 0;
  for (let g = 0; g < 40; g++) {
    const cfg = buildConfig("grund", { players: players([0], 4, String(1 + g % 7)) });
    const room = createRoom({ cfg, seed: seed("lo" + g), now: 0 });
    let openAt = null;
    runRoom(room, { human: (r, now) => {
      const s = r.state;
      if (s.lastOpen?.p === 0 && openAt == null) openAt = now;
      if (openAt != null && s.lastOpen?.p !== 0) {               // Fenster zu: wie und wann?
        const last = s.log.findLast(a => a.t === "catch" || (a.t === "lapse" && a.p === 0));
        const dt = now - openAt;
        if (last?.t === "lapse") { lapsed++; assert.ok(Math.abs(dt - 3000) < 1, `lapse nach ${dt}`); } else if (last?.t === "catch") { caught++; assert.ok(dt >= 900 && dt <= 2900, `catch nach ${dt}`); }
        openAt = null;
      }
      const L = legal(s, 0); if (!L.length || s.lastOpen) return null;
      const a = L.find(x => x.t === "play") || L.find(x => x.t === "draw" || x.t === "keep") || L[0];
      if (a.t === "call") return null;                             // der Mensch ruft absichtlich nie
      const at = Math.max(now, r.nextAt() === Infinity ? now : Math.min(r.nextAt(), now + 400));
      const res = r.act(0, a.t === "play" && r.state.cards[a.id].c < 0 ? { ...a, color: 0 } : a, at);
      if (res.ok && r.state.lastOpen?.p === 0) openAt = at;        // Fenster ging mit diesem Zug auf
      return res.ok ? at + 1 : null;
    } });
    assert.ok(room.state.finished || room.state.log.length > 50);
  }
  assert.ok(caught > 0 && lapsed > 0, `erwischt ${caught}, abgelaufen ${lapsed}`);
});

test("Zugzeit: wer nichts tut, bekommt Auto-Züge, ab dem zweiten in Folge Auto-Play; selbst spielen schaltet es ab", () => {
  const cfg = buildConfig("grund", { players: players([0], 4), matchTime: 0 });
  const room = createRoom({ cfg, seed: seed("tt"), now: 0, turnTime: 10 });
  const evs = []; let now = 0;
  while (!room.state.finished && evs.filter(e => e.e === "timeout").length < 2 && now < 600e3) { now = room.nextAt(); evs.push(...room.tick(now)); }
  const to = evs.filter(e => e.e === "timeout");
  assert.equal(to.length, 2); assert.equal(to[0].auto, false); assert.equal(to[1].auto, true);
  assert.equal(room.viewFor(0, now).auto, true);
  // Auto-Play spielt weiter, ohne weitere Zeitüberschreitungen
  for (let i = 0; i < 40 && !room.state.finished; i++) { now = room.nextAt(); evs.push(...room.tick(now)); }
  assert.equal(evs.filter(e => e.e === "timeout").length, 2);
  // Ein eigener Zug schaltet Auto-Play ab
  const s = room.state;
  if (!s.finished) {
    for (let i = 0; i < 200 && !(s.cur === 0 && !s.pend && !s.lastOpen) && !s.finished; i++) { now = room.nextAt(); room.tick(now); }
    if (!s.finished) { assert.ok(room.act(0, { t: "draw" }, now).ok); assert.equal(room.viewFor(0, now).auto, false); }
  }
});

test("Partie-Uhr: endet genau mit Ablauf der Zeit (gewertet, im Protokoll), Restzeit in der Sicht", () => {
  let byTime = 0;
  for (let g = 0; g < 6; g++) {
    const cfg = buildConfig("doppel", { players: players([], 4, "7"), matchTime: 30 });
    const room = createRoom({ cfg, seed: seed("clk" + g), now: 0 });
    assert.equal(room.viewFor(0, 0).clockLeft, 30000);
    assert.equal(room.viewFor(0, ROOM_TIMES.intro + 10000).clockLeft, 20000);
    runRoom(room);
    if (room.state.log.at(-1)?.t === "timeup") { byTime++; assert.ok(room.state.finished); }
  }
  assert.ok(byTime > 0, "mindestens eine Partie endet durch die Uhr");
});

test("Speichern und Wiederherstellen mitten in der Partie: gleiches Protokoll, läuft weiter bis zum Ende", () => {
  const cfg = buildConfig("eskalation", { players: players([], 4, "2"), matchTime: 600 });
  const sd = seed("rs"), a = createRoom({ cfg, seed: sd, now: 0 });
  let now = 0; for (let i = 0; i < 60; i++) { now = a.nextAt(); a.tick(now); }
  const saved = JSON.parse(JSON.stringify(a.save()));
  const b = createRoom({ cfg, seed: sd, now, restore: saved });
  assert.deepEqual(b.state.hands, a.state.hands); assert.equal(b.state.cur, a.state.cur);
  assert.equal(b.viewFor(0, now).clockLeft, a.viewFor(0, now).clockLeft, "Uhr läuft mit gleicher Restzeit weiter");
  runRoom(b, { start: now });
  assert.ok(b.state.finished); assert.deepEqual(b.state.log.slice(0, saved.log.length), saved.log);
  replays(cfg, sd, b);
});

test("Sicht je Sitz: fremde Karten verdeckt, Ereignisse gekürzt", () => {
  const cfg = buildConfig("grund", { players: players([0], 4) });
  const room = createRoom({ cfg, seed: seed("v"), now: 0 }), s = room.state;
  const v = room.viewFor(0, 0);
  assert.deepEqual(v.hands[0], s.hands[0]); assert.ok(v.hands[1].every(x => x === null));
  const deal = room.outFor(room.initial, 2);
  assert.ok(deal.every(e => !e.snap || e.snap.hands[0].every(x => x === null)));
});

test("Zugzeit Pflicht: mit Partie-Uhr oder mehreren Menschen läuft sie auch bei turnTime 0; allein ohne Uhr nicht", () => {
  const firstTimeout = (cfg, k) => {
    const room = createRoom({ cfg, seed: seed("tp" + k), now: 0, turnTime: 0 });
    let now = 0;
    for (let i = 0; i < 400 && !room.state.finished; i++) { const t = room.nextAt(); if (t === Infinity) return null; now = t;
      const ev = room.tick(now); const to = ev.find(e => e.e === "timeout"); if (to) return { p: to.p, now }; }
    return null;
  };
  const withClock = firstTimeout(buildConfig("grund", { players: players([0], 4), matchTime: 180 }), "a");
  assert.ok(withClock, "mit Uhr: Zeitüberschreitung kommt"); assert.equal(withClock.p, 0);
  const twoHumans = firstTimeout(buildConfig("grund", { players: players([0, 2], 4), matchTime: 0 }), "b");
  assert.ok(twoHumans, "zwei Menschen: Zeitüberschreitung kommt");
  assert.equal(firstTimeout(buildConfig("grund", { players: players([0], 4), matchTime: 0 }), "c"), null, "allein ohne Uhr: keine Zugzeit");
});

test("Ziehen: standardmäßig selbst (kein Auto-Ziehen); mit autoDraw zieht der Raum; umschaltbar und gespeichert", () => {
  // Grundspiel, Platz 0 Mensch, keine Zugzeit: warten, bis Platz 0 dran ist und nichts legen kann
  for (let g = 0; g < 40; g++) {
    const cfg = buildConfig("grund", { players: players([0], 4), matchTime: 0 });
    const room = createRoom({ cfg, seed: seed("ad" + g), now: 0 }), s = room.state;
    let now = 0; room.tick(now);
    while (!s.finished && !(s.cur === 0 && !s.pend && !s.stack && !s.lastOpen) && now < 600e3) { const t = room.nextAt(); if (t === Infinity) break; now = t; room.tick(now); }
    if (s.finished || s.cur !== 0) continue;
    const canPlay = legal(s, 0).some(a => a.t === "play");
    if (canPlay) continue;
    // ohne Einstellung: kein Auftrag, der für Platz 0 zieht
    const n0 = s.hands[0].length;
    assert.equal(room.nextAt(), Infinity, "ohne Zugzeit und ohne Auto-Ziehen wartet der Raum auf den Spieler");
    // einschalten: Raum zieht nach kurzer Zeit
    room.setAutoDraw(0, true, now);
    const saved = room.save(); assert.equal(saved.adraw[0], true, "Einstellung wird gespeichert");
    now = room.nextAt(); assert.ok(now < Infinity); room.tick(now);
    assert.ok(s.hands[0].length > n0 || s.cur !== 0, "automatisch gezogen");
    // Wiederherstellen übernimmt die Einstellung
    const r2 = createRoom({ cfg, seed: seed("ad" + g), now, restore: room.save() });
    assert.equal(r2.save().adraw[0], true);
    return;
  }
  assert.fail("keine passende Lage gefunden");
});

test("„Letzte!“ nachträglich: Bots ohne Gelegenheit vorher (Räumer, Zwangsspiel) rufen auch noch im offenen Fenster", () => {
  let opened = 0, late = 0;
  for (let i = 0; i < 40; i++) {
    const cfg = buildConfig("grund", { players: players([], 4, "7"), house: { force: true, clear: true } });
    const room = createRoom({ cfg, seed: seed("spät" + i) });
    let now = 0;
    for (let k = 0; k < 20000 && !room.state.finished; k++) {
      const t = room.nextAt(); if (!isFinite(t)) break; now = t;
      for (const e of room.tick(now)) { if (e.e === "lastopen") opened++; if (e.e === "call" && !e.armed) late++; }
    }
    assert.ok(room.state.finished);
  }
  assert.ok(opened > 5, "Fenster öffnen sich"); assert.ok(late > opened / 3, `Profis rufen meist noch (${late} von ${opened})`);
});
