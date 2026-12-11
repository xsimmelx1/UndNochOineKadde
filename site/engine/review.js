// Ehrliche Rückmeldung nach der Partie: spielt das Protokoll nach (wie „Nachrechnen“) und trennt Glück von eigenen Fehlern.
// Nur Zählbares, keine Vermutungen über „den besten Zug“.
import { newGame, apply, playable, team } from "./game.js";
import { stageOf } from "./bots.js";

const OWN = new Set(["caught", "challenge", "rage"]);   // selbst verursacht (wer zieht, war schuld); alles außer turn/countdown sonst: von Gegnern aufgezwungen
// Ergebnis je Sitz: start = Sonder-/Jokerkarten im Startblatt, forced = von Gegnern aufgezwungene Karten,
// caught/challenge = eigene Strafkarten, drewWithPlay = Züge „ziehen“, obwohl eine Karte gepasst hätte, end = Karten am Ende
export function reviewGame(cfg, seed, log) {
  const { s } = newGame({ ...cfg, snap: false }, seed);
  const n = s.hands.length, z = () => Array(n).fill(0);
  const r = { n, start: z(), forced: z(), caught: z(), challenge: z(), rage: z(), drewWithPlay: z(), turns: z(), end: z() };
  for (const a of log) {
    const mine = a.t === "draw" && s.cur === a.p && !s.pend && !s.finished;
    if (mine && playable(s, a.p).length) r.drewWithPlay[a.p]++;
    if ((a.t === "play" || a.t === "draw") && s.cur === a.p && !s.pend) r.turns[a.p]++;
    const ev = apply(s, a) || [];
    for (const e of ev) {
      if (e.e !== "draw" || !e.ids) continue;
      const k = e.ids.length;
      if (OWN.has(e.why)) r[e.why][e.p] += k;
      else if (e.why !== "turn" && e.why !== "countdown") r.forced[e.p] += k;
    }
  }
  const init = s.initial?.hands || s.hands;
  init.forEach((h, p) => { r.start[p] = h.filter(id => s.cards[id].k !== "n").length; });
  s.hands.forEach((h, p) => { r.end[p] = h.length; });
  r.opp = [...Array(n).keys()].filter(q => q !== 0 && !(cfg.teams && team(s, q) === team(s, 0)));
  r.size0 = init[0].length;
  return r;
}
const avg = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
// Glück aus Sicht von Sitz 0: −1 eher Pech · 0 ausgeglichen · +1 eher Glück (Startblatt und aufgezwungene Karten)
export function luckOf(r) {
  const so = avg(r.opp.map(q => r.start[q])), fo = avg(r.opp.map(q => r.forced[q]));
  let sc = 0;
  if (r.start[0] >= so + 1.5) sc++; else if (r.start[0] <= so - 1.5) sc--;
  if (r.forced[0] >= fo + 4) sc--; else if (r.forced[0] <= fo - 4) sc++;
  return { score: Math.max(-1, Math.min(1, sc)), startOpp: so, forcedOpp: fo };
}
// Sterne je Modus: Sieg gegen Gegner, die alle mindestens Stufe 3 (★), 5 (★★) oder 7 (★★★) haben
export function starsFor(levels) {
  if (!levels.length) return 0;
  const lo = Math.min(...levels.map(stageOf));
  return lo >= 7 ? 3 : lo >= 5 ? 2 : lo >= 3 ? 1 : 0;
}
