// Bot-Simulation: viele Partien je Modus, prüft Invarianten.
// Aufruf: node tools/simulate.mjs [partienJeKonfig=2000]
import { playOut } from "../site/engine/runner.js";
import { buildDeck } from "../site/engine/cards.js";
import { MODES, WEEKLY, DAY_RULES, buildConfig, SPECIALS } from "../site/engine/modes.js";
import { createHash } from "node:crypto";
import { settle, LADDERS } from "../site/engine/economy.js";
import { team, handPoints } from "../site/engine/game.js";

const N = +(process.argv[2] || 2000);
const seed = (tag, i) => createHash("sha256").update(tag + ":" + i).digest("hex");
const bots = lv => [0, 1, 2, 3].map(i => ({ name: "B" + i, bot: lv[i % lv.length] }));
const LV = process.argv[3] === "gleich" ? ["mittel"] : ["leicht", "mittel", "stark", "mittel"];

const configs = [];
for (const k of Object.keys(MODES)) {
  if (k === "woche") WEEKLY.forEach((w, i) => configs.push({ tag: "woche-" + w.name, cfg: buildConfig(k, { week: i, players: bots(LV) }) }));
  else if (k === "tag") DAY_RULES.forEach((d, i) => configs.push({ tag: "tag-" + i, cfg: buildConfig(k, { day: i, players: bots(LV) }) }));
  else if (k === "labor") {
    configs.push({ tag: "labor-alle", cfg: buildConfig(k, { specials: SPECIALS.map(s => s.key), house: { stack: true, sevenZero: true, jumpIn: true }, players: bots(LV) }) });
    configs.push({ tag: "labor-ohneStapel", cfg: buildConfig(k, { specials: SPECIALS.map(s => s.key), house: { force: true, clear: true }, players: bots(LV) }) });
  } else configs.push({ tag: k, cfg: buildConfig(k, { players: bots(LV) }) });
}
configs.push({ tag: "grund-hausregeln", cfg: buildConfig("grund", { house: { stack: true, sevenZero: true, force: true, clear: true, jumpIn: true }, players: bots(LV) }) });
const ALLH = { stack: true, sevenZero: true, force: true, clear: true, jumpIn: true };
for (const n of [4, 3, 2]) configs.push({ tag: "labor-ALLES-" + n + "sp", cfg: buildConfig("labor", { specials: SPECIALS.map(s => s.key), house: ALLH, players: bots(LV).slice(0, n) }) });
configs.push({ tag: "paar-ALLE-haus", cfg: buildConfig("paar", { house: ALLH, players: bots(LV) }) });
configs.push({ tag: "grund-2spieler", cfg: buildConfig("grund", { players: bots(LV).slice(0, 2) }) });
configs.push({ tag: "grund-3spieler", cfg: buildConfig("grund", { house: { sevenZero: true, jumpIn: true }, players: bots(LV).slice(0, 3) }) });

let bad = 0;
const fail = (tag, i, msg) => { bad++; if (bad <= 15) console.log(`  FEHLER [${tag} #${i}] ${msg}`); };
for (const { tag, cfg } of configs) {
  const size = buildDeck(cfg.deck, cfg.extras).length;
  let steps = 0, maxSteps = 0, ends = {}, wins = Array(cfg.players.length).fill(0), t0 = Date.now(), turns = 0, maxHand = 0;
  for (let i = 0; i < N; i++) {
    let r;
    try { r = playOut(cfg, seed(tag, i)); }
    catch (e) { fail(tag, i, e.message.slice(0, 300)); continue; }
    const { s } = r;
    steps += r.steps; maxSteps = Math.max(maxSteps, r.steps); turns += s.turn;
    if (!s.finished) { fail(tag, i, `nicht beendet nach ${r.steps} Schritten (Zug ${s.turn})`); continue; }
    const total = s.draw.length + s.discard.length + s.offer.length + s.hands.reduce((a, h) => a + h.length, 0);
    if (total !== size) fail(tag, i, `Kartenzahl ${total} statt ${size}`);
    const all = [...s.draw, ...s.discard, ...s.offer, ...s.hands.flat()];
    if (new Set(all).size !== all.length) fail(tag, i, "doppelte Karten-ID");
    if (!s.ranking || new Set(s.ranking).size !== cfg.players.length || s.ranking.length !== cfg.players.length) fail(tag, i, "Rangliste ungültig " + JSON.stringify(s.ranking));
    if (s.endReason === "empty" && s.hands[s.winner].length) fail(tag, i, "Sieger hat noch Karten");
    if (cfg.teams && s.winTeam == null) fail(tag, i, "kein Siegerteam");
    // Chips: Nullsumme minus Gebühren, Verlust nie über Guthaben oder Einlass
    const table = LADDERS.doppel[1 + (i % 9)];
    const balances = cfg.players.map((_, q) => (i * 7919 + q * 104729) % (table.entry * 3) + 1);
    const st = settle({ ranking: s.ranking, points: s.hands.map((_, q) => handPoints(s, q)), table, balances, teams: cfg.teams, teamOf: q => team(s, q) });
    if (st.gain.reduce((a, b) => a + b, 0) !== 0) fail(tag, i, "Chips nicht nullsummig " + JSON.stringify(st.gain));
    st.delta.forEach((d, q) => { if (-d > balances[q] || -st.gain[q] > table.entry || d !== st.gain[q] - st.fee[q] || !Number.isInteger(d)) fail(tag, i, "Chip-Grenze verletzt Sitz " + q); });
    ends[s.endReason] = (ends[s.endReason] || 0) + 1;
    wins[s.ranking[0]]++;
    maxHand = Math.max(maxHand, ...s.hands.map(h => h.length));
  }
  const ms = Date.now() - t0;
  console.log(`${tag.padEnd(28)} ${size}K  Ø${(steps / N).toFixed(0)} Schritte (max ${maxSteps}), Ø${(turns / N).toFixed(0)} Züge, Enden ${JSON.stringify(ends)}, Platz1 je Sitz ${wins.join("/")}, maxHand ${maxHand}, ${ms} ms`);
}
console.log(bad ? `\n${bad} Fehler` : "\nAlle Invarianten erfüllt.");
process.exit(bad ? 1 : 0);
