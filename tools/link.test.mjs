// Sitz-Verbindung (site/engine/link.js) + Sitz-Seite (site/engine/client.js): ein Sitz spielt ganze Partien
// nur mit dem, was er geschickt bekommt – in allen Modi; Pause hält die Zeit an; Speichern/Fortsetzen; Abweisen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { buildConfig, MODES } from "../site/engine/modes.js";
import { localLink, fakeClock } from "../site/engine/link.js";
import { createClient } from "../site/engine/client.js";
import { snapshot, team } from "../site/engine/game.js";

const seed = x => createHash("sha256").update(String(x)).digest("hex");
const players = (n = 4, lv = "4") => Array.from({ length: n }, (_, p) => ({ name: "S" + p, bot: p ? lv : false }));
// einfache Spielweise nur aus der eigenen Sicht: rufen, legen, ziehen, sonst das Erste, was erlaubt ist
const choose = cl => { const L = cl.legal; if (!L.length) return null;
  if (cl.pend?.type === "give") return { t: "give", ids: cl.view.hands[cl.me].slice(0, cl.pend.n) };   // Vorlage: Karten selbst wählen
  return (cl.view.hands[cl.me].length <= 2 && L.find(a => a.t === "call")) || L.find(a => a.t === "play") || L.find(a => a.t === "draw") || L[0]; };

function play(cfg, k, { think = 350, until = Infinity, onMsg = null } = {}) {
  const clock = fakeClock(), link = localLink({ cfg, seed: seed(k), seat: 0, turnTime: 10, clock }), cl = createClient({ cfg });
  const msgs = []; let planned = -1;
  link.on(m => {
    msgs.push(m); const ev = cl.take(m); onMsg?.(m, ev, cl, link);
    // wie ein Mensch: kurz nachdenken, dann handeln (einmal je Stand)
    if (cl.legal.length && planned !== cl.view.logN) { const at = cl.view.logN; planned = at;
      clock.set(() => { if (cl.view.logN === at && !cl.finished) { const a = choose(cl); if (a) link.send(a); } }, think); }
  });
  link.start();
  for (let i = 0; i < 200000 && !link.final() && clock.now() < until; i++) if (!clock.step()) break;
  return { link, cl, msgs, clock };
}

test("Ein Sitz spielt jede Partie nur über die Verbindung zu Ende (alle Modi, auch Teams)", () => {
  let games = 0;
  for (const mk of Object.keys(MODES)) for (let g = 0; g < 3; g++) {
    const cfg = { ...buildConfig(mk, { players: players(4), matchTime: 0 }), snap: true };   // wie am Tisch: Zwischenstände in den Ereignissen
    const { link, cl, msgs } = play(cfg, mk + g);
    const s = link.final(); assert.ok(s, `${mk}/${g}: nicht beendet`); games++;
    assert.equal(cl.finished, true); assert.deepEqual(cl.view.ranking, s.ranking);
    // jede Sicht unterwegs: fremde Hände verdeckt (außer Teampartner), Anzahl stimmt; eigene Hand vollständig
    for (const m of msgs) if (m.t === "ev" && !m.view.finished) m.view.hands.forEach((h, q) => {
      if (q === 0 || (cfg.teams && team({ cfg }, q) === team({ cfg }, 0))) assert.ok(h.every(x => typeof x === "number"), `${mk}: Sitz ${q} sollte offen sein`);
      else assert.ok(h.every(x => x === null), `${mk}: Sitz ${q} offen`);
    });
    // auch die Zwischenstände in den Ereignissen: fremde Hände verdeckt
    const open = q => q === 0 || (cfg.teams && team({ cfg }, q) === team({ cfg }, 0));
    let snaps = 0;
    for (const m of msgs) for (const e of m.ev || []) {
      if (m.view.finished) continue;
      if (e.snap) { snaps++; e.snap.hands.forEach((h, q) => { if (!open(q)) assert.ok(h.every(x => x === null), `${mk}: Ereignis ${e.e} zeigt Sitz ${q}`); }); }
      // gezogene Karten anderer: nur Anzahl; „kann legen“ anderer: ohne Karte; Weitergeben: nur eigene/an mich
      if (e.e === "draw" && !open(e.p)) assert.ok((e.ids || []).every(x => x === null), `${mk}: fremde gezogene Karte sichtbar`);
      if (e.e === "canplay" && !open(e.p)) assert.equal(e.id, undefined, `${mk}: fremde legbare Karte sichtbar`);
      if (e.e === "give") for (const gv of e.given) if (!open(e.p) && !open(gv.to)) assert.equal(gv.id, null, `${mk}: fremde weitergegebene Karte`);
    }
    assert.ok(snaps > 10, mk + ": keine Zwischenstände in den Ereignissen");
    // selbst gespielt: keine Zeitüberschreitung, und Sitz 0 hat im Protokoll gehandelt
    assert.equal(msgs.flatMap(m => m.ev || []).filter(e => e.e === "timeout").length, 0, mk + ": Zeitüberschreitung");
    assert.ok(s.log.filter(a => a.p === 0 && ["play", "draw"].includes(a.t)).length > 0, mk + ": Sitz 0 hat nie gespielt");
    // Ende: Sicht = voller Stand
    const real = snapshot(s), mine = cl.snap();
    assert.deepEqual(mine.hands, real.hands); assert.deepEqual(mine.top, real.top);
  }
  assert.ok(games >= Object.keys(MODES).length * 3);
});

test("Zwischenstand der Sitz-Seite = gekürzter echter Stand (Anzahl, Ablage, Farbe, Richtung, Stapel)", () => {
  const cfg = buildConfig("doppel", { players: players(4), matchTime: 0 }); let checked = 0;
  play(cfg, "snap", { onMsg: (m, ev, cl, link) => {
    const real = snapshot(link.peek()), mine = cl.snap();
    assert.deepEqual(mine.hands.map(h => h.length), real.hands.map(h => h.length));
    assert.deepEqual(mine.hands[0], real.hands[0]);
    for (const k of ["top", "color", "dir", "cur", "drawN", "stack", "out", "trick"]) assert.deepEqual(mine[k], real[k], k);
    checked++;
  } });
  assert.ok(checked > 20, "zu wenige Nachrichten: " + checked);
});

test("Pause: Raumzeit steht (Uhr, Zugzeit, Bots), danach geht es genau dort weiter", () => {
  const cfg = buildConfig("grund", { players: players(4), matchTime: 180 });
  const clock = fakeClock(), link = localLink({ cfg, seed: seed("pause"), seat: 0, turnTime: 10, clock });
  let n = 0; link.on(() => n++); link.start();
  clock.advance(20000);                                              // Austeilen, Bots, evtl. erster eigener Zug
  const v0 = link.view(), n0 = n;
  link.pause(); clock.advance(120000);
  const v1 = link.view();
  assert.equal(n, n0, "während der Pause keine Nachrichten"); assert.equal(v1.clockLeft, v0.clockLeft); assert.equal(v1.logN, v0.logN);
  link.resume(); clock.advance(30000);
  assert.ok(link.view().clockLeft < v0.clockLeft, "nach der Pause läuft die Uhr weiter");
});

test("Speichern und Fortsetzen über die Verbindung: gleicher Stand, gleiche Sicht, Partie endet", () => {
  const cfg = buildConfig("doppel", { players: players(4), matchTime: 0 });
  const half = play(cfg, "save", { until: 12000 });
  assert.ok(!half.link.final(), "schon zu Ende – Test braucht eine laufende Partie");
  const saved = half.link.save(), view = half.link.view(); half.link.close();
  const clock = fakeClock(), link = localLink({ cfg, seed: seed("save"), seat: 0, turnTime: 10, clock, restore: JSON.parse(JSON.stringify(saved)) });
  const cl = createClient({ cfg }); let first = null; link.on(m => { first ??= m; cl.take(m); }); link.start();
  assert.equal(first.ev.length, 0, "fortgesetzt: keine Austeil-Ereignisse");
  for (const k of ["hands", "top", "cur", "color", "dir", "drawN", "logN", "legal", "pend"]) assert.deepEqual(first.view[k], view[k], k);
  // weiterspielen bis zum Ende, nur mit der Sitz-Sicht
  let planned = -1;
  link.on(() => { if (cl.legal.length && planned !== cl.view.logN) { const at = cl.view.logN; planned = at;
    clock.set(() => { if (cl.view.logN === at && !cl.finished) { const a = choose(cl); if (a) link.send(a); } }, 350); } });
  if (cl.legal.length) { const a = choose(cl); link.send(a); }
  for (let i = 0; i < 200000 && !link.final(); i++) if (!clock.step()) break;
  assert.ok(link.final(), "fortgesetzte Partie endet");
  assert.deepEqual(link.peek().log.slice(0, saved.log.length), saved.log);
});

test("Abweisen: fremder Zug, unerlaubte Karte, Server-Aktion – Antwort reject, nichts ändert sich", () => {
  const cfg = buildConfig("grund", { players: players(4), matchTime: 0 });
  const clock = fakeClock(), link = localLink({ cfg, seed: seed("rej"), seat: 0, turnTime: 0, clock });
  const got = []; link.on(m => got.push(m)); link.start();
  const n0 = link.peek().log.length;
  const foreign = link.peek().hands[1][0];
  for (const a of [{ t: "play", id: foreign }, { t: "lapse", p: 0 }, { t: "timeup" }, { t: "play", id: 99999 }, null, "x"]) assert.equal(link.send(a), false);
  assert.equal(link.peek().log.length, n0, "nichts protokolliert");
  assert.equal(got.filter(m => m.t === "reject").length, 6);
});
