// Spielstand lokal im Gerät (localStorage). Kein Konto, kein Server, keine Datenübertragung.
import { newWallet, LADDERS, QUICK_STAKES, LOAN, worth } from "../engine/economy.js";
import { newStats, TOURNEY, newTrophies, ROAD } from "../engine/progress.js";
import { MODES, SPECIALS, HOUSE_RULES } from "../engine/modes.js";
import { newGame, apply } from "../engine/game.js";
import { newSkill, SKILL } from "../engine/skill.js";
import { newDaily, DAILY_DECK } from "../engine/daily.js";
import { PUZZLES } from "../engine/puzzle.js";
import { newQuests, questOf, QUEST_SLOTS } from "../engine/quests.js";
import { newPoker, cleanPoker } from "../engine/pokerseat.js";
import { newStory, cleanStory } from "../engine/story.js";
import { COSMETICS, LOOK_DEFAULT, FACES, SHOP_IDS } from "../engine/cosmetics.js";
import { PACK_KEYS } from "./soundpacks.js";
// Einzelne Schlüssel lesen/schreiben – nie werfen (Speicher gesperrt, z. B. „alle Cookies blockieren“, oder voll)
export const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
export const lsSet = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
export const lsDel = k => { try { localStorage.removeItem(k); } catch { /* egal */ } };
import { curLang } from "./i18n.js";

const KEY = "fk:profil";
export const STORE_KEY = KEY;
export const VERSION = 3;
// Zufallsname statt „Du“ (online sehen ihn die anderen): z. B. „FlinkerFuchs42“ / „SwiftFox42“ – in der Sprache der App,
// höchstens 16 Zeichen. Ein einmal vergebener Name bleibt auch nach einem Sprachwechsel.
const NAMES = {
  de: [["Flinker", "Wilder", "Kühner", "Schlauer", "Rasanter", "Lässiger", "Munterer", "Frecher", "Stiller", "Cooler", "Listiger", "Tapferer"],
    ["Fuchs", "Dachs", "Luchs", "Otter", "Rabe", "Igel", "Wal", "Panda", "Falke", "Biber", "Uhu", "Elch", "Hai", "Tiger"]],
  en: [["Swift", "Wild", "Bold", "Clever", "Speedy", "Chill", "Lively", "Cheeky", "Quiet", "Cool", "Sly", "Brave"],
    ["Fox", "Badger", "Lynx", "Otter", "Raven", "Hedgehog", "Whale", "Panda", "Falcon", "Beaver", "Owl", "Moose", "Shark", "Tiger"]],
};
export function randomName(rnd = Math.random, lang = curLang()) {
  const p = a => a[Math.floor(rnd() * a.length)], [adj, ani] = NAMES[lang] || NAMES.en;
  return (p(adj) + p(ani)).slice(0, 14) + (10 + Math.floor(rnd() * 90));
}
export const defaultName = n => !n || n === "Du";
export function freshProfile() {
  return { v: VERSION, name: randomName(), wallet: newWallet(), exp: 0, stats: newStats(), achievements: {}, trophies: newTrophies(),
    settings: { lang: "auto", sound: true, volume: 100, groupVol: {}, soundPack: "stube", autoDraw: false, speed: "normal", ambient: true, stil: "foto", lage: "auto", fourColor: false, turnTime: 10, matchTime: 180, chat: true, botLevel: "passend", playerSeed: "", theme: "stube", fullscreen: true },
    skill: newSkill(), daily: newDaily(), puzzles: { solved: {} }, quests: newQuests(), stars: {}, look: { ...LOOK_DEFAULT }, owned: [], fair: [], tourney: null, running: null, onlinePending: null, poker: newPoker(), story: newStory(), gameNo: 0, last: { mode: "grund", table: {}, house: {}, specials: [] }, created: Date.now() };
}
// Es gibt genau ein Profil-Objekt; Import/Zurücksetzen ersetzen seinen Inhalt, nicht das Objekt (die App hält eine Referenz darauf)
const mem = {};
let loaded = false;
const replaceWith = p => { for (const k of Object.keys(mem)) delete mem[k]; Object.assign(mem, p); return mem; };

export function load() {
  if (loaded) return mem;
  loaded = true;
  let raw = null, p = null;
  try { raw = localStorage.getItem(KEY); } catch { raw = null; }
  if (raw) {
    try { p = migrate(JSON.parse(raw)); } catch { p = null; }
    // Unlesbarer Spielstand: nicht stillschweigend überschreiben, sondern beiseitelegen
    if (!p) try { localStorage.setItem(KEY + ":defekt:" + Date.now(), raw); } catch { /* voll */ }
  }
  replaceWith(p || freshProfile());
  // neuer oder umbenannter Standardname: gleich merken (sonst würfelte jedes Neuladen einen anderen)
  try { if (!raw || JSON.parse(raw)?.name !== mem.name) save(); } catch { save(); }
  return mem;
}

const num = (x, d = 0) => (typeof x === "number" && Number.isFinite(x) ? x : d);
const int = (x, d = 0, lo = 0, hi = Number.MAX_SAFE_INTEGER) => Math.min(hi, Math.max(lo, Math.floor(num(x, d))));
const obj = (x, d) => (x && typeof x === "object" && !Array.isArray(x) ? x : d);
const arr = (x, d = []) => (Array.isArray(x) ? x : d);
const str = (x, d = "", max = 64) => (typeof x === "string" ? x.slice(0, max) : d);
const oneOf = (x, list) => (list.includes(x) ? x : list[0]);

// Alte oder fremde Stände in die aktuelle Form bringen. Jedes Feld wird auf Typ und Wertebereich geprüft –
// Unsinn wird verworfen, statt später einen Bildschirm abstürzen zu lassen oder als HTML im Bild zu landen.
function migrate(p) {
  if (!obj(p, null) || !obj(p.wallet, null)) return null;
  const f = freshProfile(), now = Date.now();
  const w = p.wallet;
  const wallet = { chips: int(w.chips, f.wallet.chips), debt: int(w.debt, 0, 0, LOAN.max), peak: int(w.peak, int(w.chips)),
    dailyLast: typeof w.dailyLast === "string" ? w.dailyLast.slice(0, 12) : null, dailyCount: int(w.dailyCount),
    practiceDay: typeof w.practiceDay === "string" ? w.practiceDay.slice(0, 12) : null, practiceN: int(w.practiceN, 0, 0, 99) };
  const s0 = obj(p.stats, {}), stats = newStats();
  for (const k of Object.keys(stats)) if (typeof stats[k] === "number") stats[k] = int(s0[k]);
  for (const [k, m] of Object.entries(obj(s0.modes, {}))) if (MODES[k] && obj(m, null)) stats.modes[k] = { games: int(m.games), wins: int(m.wins) };
  stats.history = arr(s0.history).filter(h => obj(h, null)).slice(-200)
    .map(h => ({ t: num(h.t, now), mode: MODES[h.mode] ? h.mode : "grund", m: int(h.m), place: int(h.place, 0, 0, 3), delta: Math.round(num(h.delta)), chips: h.chips == null ? null : int(h.chips) }));
  const fair = arr(p.fair).filter(r => obj(r, null) && typeof r.serverSeed === "string" && typeof r.seed === "string" && typeof r.commit === "string" && obj(r.cfg, null)
    && Array.isArray(r.log) && Array.isArray(r.ranking) && MODES[r.mode]).slice(0, 20).map(r => ({ ...r, t: num(r.t, now), gameNo: int(r.gameNo), playerSeed: str(r.playerSeed) }));
  const s1 = obj(p.settings, {});
  // Ab Version 2 wie im Original: Zugzeit 10 s und Partie-Uhr 3 Minuten (beides in den Einstellungen abschaltbar)
  const old = int(p.v, 1) < 2;
  const settings = { lang: oneOf(s1.lang, ["auto", "de", "en"]), sound: typeof s1.sound === "boolean" ? s1.sound : f.settings.sound, volume: int(s1.volume, 100, 0, 150), groupVol: Object.fromEntries(["karten", "aktion", "rufe", "ende", "poker", "menue"].filter(k => typeof obj(s1.groupVol, {})[k] === "number").map(k => [k, int(s1.groupVol[k], 100, 0, 150)])), soundPack: oneOf(s1.soundPack, PACK_KEYS), autoDraw: s1.autoDraw === true, speed: oneOf(s1.speed, ["normal", "schnell", "ruhig"]), ambient: s1.ambient !== false, stil: oneOf(s1.stil, ["foto", "comic", "spiel", "trick", "strich"]), lage: oneOf(s1.lage, ["auto", "quer", "hoch"]), fourColor: s1.fourColor === true,
    turnTime: old && !s1.turnTime ? 10 : oneOf(s1.turnTime, [10, 0, 15, 25]), matchTime: oneOf(s1.matchTime, [180, 300, 0]), chat: typeof s1.chat === "boolean" ? s1.chat : true, botLevel: oneOf(s1.botLevel, ["gemischt", "leicht", "stark", "passend"]), playerSeed: str(s1.playerSeed), fullscreen: typeof s1.fullscreen === "boolean" ? s1.fullscreen : true, theme: int(p.v, 1) < 3 && (s1.theme ?? "wiese") === "wiese" ? "stube" : oneOf(s1.theme, ["stube", "wiese", "arena", "nacht"]) };   // ab Version 3: Wohnzimmer statt Wiese als Standard
  if (settings.matchTime && !settings.turnTime) settings.turnTime = 10;   // Partie-Uhr nie ohne Zugzeit
  const achievements = {};
  for (const [k, v] of Object.entries(obj(p.achievements, {}))) if (typeof v === "number") achievements[k] = v;
  // abgeleitete Zählwerte immer aus den Quelldaten (Sterne, Rätsel) – nie auseinanderlaufen lassen
  const stars = cleanStars(p.stars), puz = cleanPuzzles(p.puzzles);
  stats.stars = Object.values(stars).reduce((a, b) => a + b, 0); stats.star3 = Object.values(stars).filter(v => v >= 3).length;
  stats.puzzles = Object.keys(puz.solved).length; stats.puzzlesClean = Object.values(puz.solved).filter(x => !x.hint).length;
  return { ...f, v: VERSION, created: num(p.created, now), name: typeof p.name === "string" && !defaultName(p.name.trim()) ? p.name.trim().slice(0, 16) : f.name, wallet, exp: int(p.exp), stats,
    achievements, settings, fair, trophies: cleanTrophies(p.trophies), running: cleanRunning(p.running), onlinePending: cleanPending(p.onlinePending), poker: cleanPoker(p.poker, wallet), story: cleanStory(p.story), tourney: cleanTourney(p.tourney), skill: cleanSkill(p.skill), daily: cleanDaily(p.daily), puzzles: puz, quests: cleanQuests(p.quests), stars, look: cleanLook(p.look), owned: Array.isArray(p.owned) ? [...new Set(p.owned.filter(x => SHOP_IDS.includes(x)))] : [], gameNo: int(p.gameNo), last: cleanLast(p.last, f.last) };
}
const DAY = /^\d{4}-\d{2}-\d{2}$/;
// offener Online-Einsatz (Schnelles Spiel läuft): { code, stake, mode, at }
function cleanPending(x) {
  if (!x || typeof x !== "object" || typeof x.code !== "string" || !/^[A-Z0-9]{5}$/.test(x.code)) return null;
  const stake = int(x.stake); if (!QUICK_STAKES.includes(stake)) return null;
  return { code: x.code, stake, mode: MODES[x.mode] ? x.mode : "grund", at: num(x.at, Date.now()) };
}
function cleanDaily(d) {
  d = obj(d, {});
  const days = {};
  for (const [k, r] of Object.entries(obj(d.days, {})).filter(([k]) => DAY.test(k)).sort(([a], [b]) => a < b ? -1 : 1).slice(-DAILY_DECK.keep))
    if (obj(r, null)) days[k] = { score: int(r.score, 0, 0, 100000), place: int(r.place, 3, 0, 3) };
  const b = obj(d.best, null), best = b && DAY.test(b.day) ? { score: int(b.score, 0, 0, 100000), day: b.day } : null;
  return { days, best };
}
// Auswahl merken (auch noch Gesperrtes bleibt nicht – lookOf() prüft beim Benutzen ohnehin die Freischaltung)
function cleanLook(z) {
  const o = obj(z, {}), out = { ...LOOK_DEFAULT };
  for (const k of ["back", "frame", "mat"]) if (COSMETICS[k].some(x => x.key === o[k])) out[k] = o[k];
  out.face = int(o.face, 0, 0, FACES - 1);
  return out;
}
function cleanStars(z) {
  const o = obj(z, {}), out = {};
  for (const k of Object.keys(MODES)) { const v = int(o[k], 0, 0, 3); if (v && !MODES[k].dailyDeck) out[k] = v; }
  return out;
}
function cleanQuests(z) {
  const q = obj(z, {}), out = newQuests();
  out.week = typeof q.week === "string" && DAY.test(q.week) ? q.week : null;
  out.picks = int(q.picks); out.done = int(q.done);
  const seen = new Set();
  for (const s of arr(q.slots).slice(0, 20)) {
    if (out.slots.length >= QUEST_SLOTS) break;
    const x = obj(s, null), def = x && questOf(x.k);
    if (!def || seen.has(x.k) && !x.done) continue;
    if (!x.done) seen.add(x.k);
    const sl = { k: x.k, p: int(x.p, 0, 0, def.goal), done: x.done === true };
    if (sl.p >= def.goal) sl.done = true;
    if (x.k === "modes") sl.seen = arr(x.seen).filter(m => typeof m === "string" && MODES[m]).slice(0, def.goal);
    out.slots.push(sl);
  }
  return out;
}
function cleanPuzzles(z) {
  const s0 = obj(obj(z, {}).solved, {}), solved = {};
  for (const p of PUZZLES) { const r = obj(s0[p.id], null); if (r) solved[p.id] = { hint: r.hint !== false, t: num(r.t, 0) }; }
  return { solved };
}
function cleanSkill(k) {
  k = obj(k, {});
  const clamp = x => Math.min(SKILL.hi, Math.max(SKILL.lo, x));
  return { r: clamp(num(k.r, SKILL.start)), n: int(k.n), hist: arr(k.hist).filter(x => typeof x === "number" && Number.isFinite(x)).map(x => Math.round(clamp(x))).slice(-SKILL.hist) };
}
function cleanTrophies(t) {
  t = obj(t, {});
  const cur = int(t.cur, 0, 0, 10_000_000), best = Math.max(cur, int(t.best, 0, 0, 10_000_000));
  // erreichte Stufen ergeben sich aus dem Höchststand (deren Belohnung gilt als ausgezahlt)
  return { cur, best, road: ROAD.filter(r => r.at <= best).length, lastWinDay: typeof t.lastWinDay === "string" ? t.lastWinDay.slice(0, 10) : null };
}
function cleanLast(l, f) {
  l = obj(l, {});
  const table = {}, house = {}, h0 = obj(l.house, {});
  for (const [k, v] of Object.entries(obj(l.table, {}))) if (MODES[k]?.ladder && Number.isInteger(v) && LADDERS[MODES[k].ladder][v]) table[k] = v;
  for (const h of HOUSE_RULES) if (h0[h.key] === true) house[h.key] = true;
  const specials = [...new Set(arr(l.specials).filter(k => SPECIALS.some(x => x.key === k)))];
  return { mode: MODES[l.mode] ? l.mode : f.mode, table, house, specials };
}
function cleanTourney(t) {
  t = obj(t, null);
  if (!t || !["quali", "semi", "final", "done"].includes(t.phase)) return null;
  const r = { phase: t.phase, round: int(t.round, 0, 0, TOURNEY.targets.length - 1), score: int(t.score, TOURNEY.start, -100000, 100000),
    results: arr(t.results).filter(x => Number.isInteger(x) && x >= 0 && x <= 3), place: Number.isInteger(t.place) && t.place >= 0 && t.place <= 3 ? t.place : null };
  if (t.out === "quali" || t.out === "semi") r.out = t.out;
  return r;
}
// Laufende Partie nur übernehmen, wenn sie sich vollständig nachspielen lässt – sonst wäre sie weder fortsetzbar noch aufzugeben
// Raum-Stand einer laufenden Partie (engine/room.js save() ohne Protokoll): Zeiten in ms Raumzeit
function cleanRoom(x, n) {
  x = obj(x, null); if (!x) return undefined;
  const t = v => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  return { at: t(x.at), readyAt: t(x.readyAt), clockStart: x.clockStart == null ? null : t(x.clockStart), loId: int(x.loId), loAt: t(x.loAt),
    timeouts: Array.from({ length: n }, (_, i) => int(arr(x.timeouts)[i])), auto: Array.from({ length: n }, (_, i) => arr(x.auto)[i] === true) };
}
function cleanRunning(r) {
  r = obj(r, null);
  if (!r || typeof r.seed !== "string" || !Array.isArray(r.log) || !obj(r.cfg, null) || !Array.isArray(r.cfg.players) || !MODES[r.mode]) return null;
  try { const { s } = newGame({ ...r.cfg, snap: false }, r.seed); for (const a of r.log) apply(s, a); } catch { return null; }
  const ladder = MODES[r.mode].ladder || null, n = r.cfg.players.length;
  return { ...r, ladder, tableIdx: ladder && LADDERS[ladder][r.tableIdx] ? r.tableIdx : 0, comeback: !!ladder && r.comeback === true, gameNo: int(r.gameNo), tourney: r.tourney === true,
    serverSeed: str(r.serverSeed, "", 128), commit: str(r.commit, "", 128), playerSeed: str(r.playerSeed), started: num(r.started, Date.now()),
    chips0: r.chips0 == null ? undefined : int(r.chips0), room: cleanRoom(r.room, n), clockLeft: r.clockLeft == null ? undefined : int(r.clockLeft, 0, 0, 3600_000),
    ...(typeof r.daily === "string" && DAY.test(r.daily) ? { daily: r.daily, counted: r.counted === true } : { daily: undefined, counted: undefined }),
    names: Array.from({ length: n }, (_, i) => str(arr(r.names)[i], i ? "Bot" : "Du", 16)), levels: Array.from({ length: n }, (_, i) => str(arr(r.levels)[i], "mittel", 12)) };
}
export function save() {
  if (mem?.wallet) mem.wallet.peak = Math.max(mem.wallet.peak || 0, worth(mem.wallet));   // Rekord (Kasse)
  try { localStorage.setItem(KEY, JSON.stringify(mem)); return true; } catch { return false; }
}
export function exportJson() { return JSON.stringify({ app: "farbkaskade", exported: new Date().toISOString(), profile: mem }, null, 1); }
export function importJson(text) {
  const d = JSON.parse(text);
  const p = migrate(d?.profile || d);
  if (!p) throw new Error("Datei enthält keinen Spielstand.");
  replaceWith(p); save(); return mem;
}
export function reset() { replaceWith(freshProfile()); save(); return mem; }
