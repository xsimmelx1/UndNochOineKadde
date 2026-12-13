// Netz-Sicht (site/engine/net.js): kein Sitz bekommt eine Karten-ID, die er nicht sehen darf – über alle Modi und Sonderkarten
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { newGame, apply, team } from "../site/engine/game.js";
import { playOut } from "../site/engine/runner.js";
import { MODES, SPECIALS, HOUSE_RULES } from "../site/engine/modes.js";
import { seatView, eventsFor, sees } from "../site/engine/net.js";

const seed = x => createHash("sha256").update(String(x)).digest("hex");
function configs() {
  const out = [];
  for (const [k, m] of Object.entries(MODES)) for (const n of m.teams ? [4] : [2, 3, 4]) out.push({ k, cfg: { mode: k, deck: m.deck, extras: m.extras, rules: m.rules, teams: m.teams, matchTime: m.matchTime } , n });
  // Labor mit allem: alle Sonderkarten und Hausregeln
  const rules = Object.fromEntries(HOUSE_RULES.map(h => [h.key, true]));
  for (const n of [2, 3, 4]) out.push({ k: "labor-ALLES", cfg: { mode: "labor", deck: "doppel", extras: SPECIALS.map(x => x.key), rules }, n });
  out.push({ k: "paar-ALLES", cfg: { mode: "paar", deck: "doppel", extras: SPECIALS.map(x => x.key), rules, teams: "gegenueber" }, n: 4 });
  return out;
}
// alle Karten-IDs, die in einem (gekürzten) Objekt stecken
function ids(o, acc = []) {
  if (Array.isArray(o)) { for (const x of o) ids(x, acc); return acc; }
  if (!o || typeof o !== "object") return acc;
  for (const [key, v] of Object.entries(o)) {
    if (key === "snap" || key === "legal") { ids(v, acc); continue; }
    if (["id", "card"].includes(key) && typeof v === "number") acc.push(v);
    else if (["ids", "top", "offer"].includes(key) && Array.isArray(v)) acc.push(...v.filter(x => typeof x === "number"));
    else if (key === "hands" && Array.isArray(v)) { for (const h of v) if (Array.isArray(h)) acc.push(...h.filter(x => typeof x === "number")); }
    else if (v && typeof v === "object") ids(v, acc);
  }
  return acc;
}
const partnerHands = (s, p) => s.hands.flatMap((h, q) => (q !== p && s.cfg.teams && team(s, q) === team(s, p) ? h : []));

test("Keine Karten-ID landet bei jemandem, der sie nicht sehen darf (alle Modi, Teams, Labor mit allem)", () => {
  let games = 0, events = 0;
  for (const { k, cfg: base, n } of configs()) for (let g = 0; g < 6; g++) {
    const cfg = { ...base, players: Array.from({ length: n }, (_, p) => ({ name: "B" + p, bot: String(1 + (g + p * 3) % 7) })) };
    const sd = seed(k + n + g), { s: done } = playOut(cfg, sd);
    const { s, ev: ev0 } = newGame({ ...cfg, snap: true }, sd);
    const check = (ev, before) => {
      for (let p = 0; p < n; p++) {
        // before.discard: was vor dem Zug offen auf der Ablage lag, darf im Ereignis stehen – auch wenn im selben Zug neu gemischt wurde
        const ok = new Set([...s.hands[p], ...partnerHands(s, p), ...s.discard, ...s.offer, ...(before ? [...before.hands[p], ...before.partner[p], ...before.offer, ...before.discard] : []), ...(s.finished ? s.cards.map(c => c.id) : [])]);
        // die Ablage liegt offen: was ein Ereignis als Ablage zeigt (snap.top), ist öffentlich – auch wenn es danach neu gemischt wurde
        for (const e of ev) for (const id of e.snap?.top || []) ok.add(id);
        const red = eventsFor(ev, s, p);
        for (const id of ids(red)) assert.ok(ok.has(id), `${k} ${n}sp: Sitz ${p} sieht fremde Karte ${id} in ${JSON.stringify(red.find(e => ids(e).includes(id))).slice(0, 300)}`);
        const v = seatView(s, p);
        assert.deepEqual(JSON.parse(JSON.stringify(v)), v, "Sicht ist reines JSON");
        for (const id of ids(v)) assert.ok(ok.has(id), `${k}: Sicht von ${p} enthält fremde Karte ${id}`);
        if (v.stack && s.stack.from !== p) assert.equal("legal" in v.stack, false, "Ehrlichkeit der +4 bleibt geheim");
        if (v.pend && v.pend.p !== p) assert.ok(!("w4legal" in v.pend) && !("id" in v.pend), "fremde Entscheidung ohne Geheimnisse");
        for (let q = 0; q < n; q++) assert.equal(v.hands[q].length, s.hands[q].length, "Kartenzahlen stimmen");
      }
      events += ev.length;
    };
    check(ev0, null);
    for (const a of done.log) {
      const before = { hands: s.hands.map(h => [...h]), partner: s.hands.map((_, p) => partnerHands(s, p)), offer: [...s.offer], discard: [...s.discard] };
      check(apply(s, a), before);
    }
    assert.equal(s.finished, done.finished); games++;
  }
  assert.ok(games >= 100 && events > 10000, `${games} Partien, ${events} Ereignisse`);
});

test("ids() findet IDs auch verschachtelt", () => {
  assert.deepEqual(ids({ e: "give", p: 2, given: [{ to: 0, id: 134 }, { to: 1, id: 178 }] }).sort(), [134, 178]);
  assert.deepEqual(ids({ pend: { type: "drawn", id: 5 }, hands: [[1, null], [2]], snap: { top: [7] } }).sort((a, b) => a - b), [1, 2, 5, 7]);
});

test("sees: eigene Hand, Partner, nach dem Ende alle", () => {
  const cfg = { mode: "paar", deck: "basis", extras: [], rules: {}, teams: "gegenueber", players: [0, 1, 2, 3].map(p => ({ name: "B" + p, bot: "4" })) };
  const { s } = newGame(cfg, seed("t"));
  assert.equal(sees(s, 0, 0), true); assert.equal(sees(s, 0, 2), true); assert.equal(sees(s, 0, 1), false);
  s.finished = true; assert.equal(sees(s, 0, 1), true);
});
