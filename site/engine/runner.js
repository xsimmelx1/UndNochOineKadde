// Synchroner Bot-Ablauf ohne Oberfläche – für Simulationen, Tests und den Auto-Zug.
import { newGame, apply, legal, view, team } from "./game.js";
import { decide, wantsCall, wantsCatch, wantsJump, wantsRage } from "./bots.js";
import { makeRng } from "./rng.js";

// Ein Schritt: Reaktionen (Ruf, Erwischen, Reinwerfen) und dann die Pflichtaktion des Handelnden
export function botStep(s, botRng, levels) {
  const ev = [];
  const n = s.hands.length;
  if (s.lastOpen) {
    const owner = s.lastOpen.p;
    if (wantsCall(view(s, owner), botRng, levels[owner])) ev.push(...apply(s, { t: "call", p: owner }));
    else for (let q = 0; q < n && s.lastOpen; q++) if (q !== owner && !s.out[q] && !(s.cfg.teams && team(s, q) === team(s, owner)) && wantsCatch(view(s, q), botRng, levels[q])) ev.push(...apply(s, { t: "catch", p: q }));
    if (s.lastOpen) apply(s, { t: "lapse", p: s.lastOpen.p });    // Fenster ist vorbei (protokolliert)
  }
  if (s.finished) return ev;
  if (s.cfg.rules?.jumpIn && !s.pend && !s.stack) {
    for (let q = 0; q < n; q++) { if (q === s.cur || s.out[q]) continue; const j = wantsJump(view(s, q), botRng, levels[q]); if (j) { ev.push(...apply(s, { ...j, p: q })); break; } }
    if (s.finished) return ev;
  }
  const actor = s.pend ? s.pend.p : s.cur;
  const rage = wantsRage(view(s, actor), botRng, levels[actor]);
  if (rage) { ev.push(...apply(s, { ...rage, p: actor })); if (s.finished) return ev; }
  const v = view(s, actor);
  if (v.hand.length === 2 && v.legal.some(a => a.t === "call") && wantsCall(v, botRng, levels[actor])) ev.push(...apply(s, { t: "call", p: actor }));
  const a = decide(view(s, actor), botRng, levels[actor]);
  const before = s.log.length, snap = s.turn + ":" + s.cur + ":" + (s.pend?.type || "") + ":" + s.hands[actor].length;
  ev.push(...apply(s, { ...a, p: actor }));
  const after = s.turn + ":" + s.cur + ":" + (s.pend?.type || "") + ":" + s.hands[actor].length;
  if (after === snap && !s.finished && s.log.length === before + 1) {
    // Aktion wurde abgelehnt – darf nicht passieren; als Fehler melden
    const err = new Error("Abgelehnte Bot-Aktion " + JSON.stringify(a) + " legal=" + JSON.stringify(legal(s, actor)));
    err.state = s; throw err;
  }
  return ev;
}

export function playOut(cfg, seedHex, botSeed = seedHex, maxSteps = 5000) {
  const { s } = newGame(cfg, seedHex);
  const rng = makeRng(botSeed.split("").reverse().join(""));
  const levels = cfg.players.map(p => p.bot || "mittel");
  let steps = 0;
  while (!s.finished && steps++ < maxSteps) botStep(s, rng, levels);
  return { s, steps };
}
