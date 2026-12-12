// Online-Spielraum, Server-Seite – ohne Cloudflare-Abhängigkeit (worker.js ist nur die Hülle, Tests laufen in Node).
// Ein Hub = ein Raum mit Code: Lobby (Sitze, Spieler-Seeds) → Start (freie Plätze werden Bots) → Partie über engine/room.js
// → Ende (Server-Seed wird offengelegt, die Partie lässt sich nachrechnen). Wer die Verbindung verliert, kommt mit seinem
// Schlüssel (token) auf denselben Platz zurück; solange spielt nach zwei verpassten Zügen Auto-Play für ihn.
//
// Umgebung (env):
//   storage: { get(k), put(k, v), delete(k), deleteAll() }  – async, Werte als JSON-fähige Objekte
//   now(): ms (Wanduhr) · setAlarm(at | null) · conns(): Verbindungen dieses Raums
// Verbindung (conn): { meta: { seat, token } | {} (les- und schreibbar), send(nachricht), close(code, grund) }
//
// Nachrichten Client → Server:
//   { t: "hello", name, token?, seed?, chips? }   beitreten oder zurückkommen (chips: Guthaben für die Abrechnung)
//   { t: "seed", seed }                   eigener Spieler-Seed (nur in der Lobby)
//   { t: "start" }                        nur Gastgeber, nur in der Lobby
//   { t: "act", a }                       Zug (der Raum prüft alles)
//   { t: "say", text }                    Spruch aus der festen Liste
//   { t: "leave" }                        Lobby: Platz freigeben · Partie: verlassen, ein Bot übernimmt (der Letzte gibt auf)
// Server → Client:
//   { t: "lobby", code, mode, n, matchTime, commit, seats: [{ name, online } | null], you, host, token }
//   { t: "start", cfg, names, levels, you, commit, stake, chips }   danach { t: "ev", ev, view } wie bei localLink
// Schnelles Spiel (opts.quick, nur vom Matchmaker): kein Gastgeber-Start – los geht's, sobald alle erwarteten Spieler
// da sind oder nach LIMITS.quickJoin; stake = Multiplikator der Chips-Abrechnung (alle Geräte rechnen mit denselben Guthaben)
//   { t: "ev", ev, view } · { t: "say", p, text } · { t: "end", serverSeed, playerSeeds, seed, commit, log } · { t: "err", why }
import { createRoom } from "../site/engine/room.js";
import { buildConfig, MODES, HOUSE_RULES } from "../site/engine/modes.js";
import { KIND_NAMES } from "../site/engine/cards.js";
import { sha256Hex, randomHex } from "../site/engine/rng.js";

export const LIMITS = { name: 16, lobbyIdle: 30 * 60e3, playIdle: 2 * 3600e3, doneKeep: 3 * 3600e3, quickJoin: 10e3, chips: 1e9 };
export const QUICK_STAKES = [1, 4, 20, 80];
export const SAYINGS = ["Gut gespielt!", "Glück gehabt!", "Schnell!", "Danke!", "Uff!", "Haha!", "Oh nein!", "Gleich hab ich dich!", "😀", "😂", "😮", "😢", "😡", "👍", "🔥", "🙏"];
const BOT_NAMES = ["Ada", "Bo", "Cem", "Dana"];
const CLOCKS = [0, 120, 180, 300, 600];
const SAY_CD = 3000;
// online spielbar: alles außer Tagesdeck/Tagesregeln/Woche (hängen am Datum des Geräts) – Teams brauchen vier Plätze
export const ONLINE_MODES = Object.keys(MODES).filter(k => !MODES[k].daily && !MODES[k].dailyDeck && !MODES[k].weekly);

const clean = (x, max) => (typeof x === "string" ? x.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max) : "");
const isHex = (x, n) => typeof x === "string" && new RegExp(`^[0-9a-f]{${n}}$`).test(x);

// Raum-Optionen prüfen (beim Anlegen) → { ok, opts } | { ok: false, why }
export function checkOpts(o) {
  o = o && typeof o === "object" ? o : {};
  const mode = ONLINE_MODES.includes(o.mode) ? o.mode : null;
  if (!mode) return { ok: false, why: "Modus" };
  const m = MODES[mode], n = m.teams ? 4 : Math.max(2, Math.min(4, Math.floor(+o.n || 4)));
  const matchTime = m.noClock ? 0 : CLOCKS.includes(+o.matchTime) ? +o.matchTime : 0;
  const house = {}; if (m.houseRules || m.custom) for (const h of HOUSE_RULES) if (o.house?.[h.key] === true) house[h.key] = true;
  const specials = m.custom && Array.isArray(o.specials) ? [...new Set(o.specials.filter(k => typeof k === "string" && KIND_NAMES[k] && k !== "n"))].slice(0, 12) : [];
  const bot = ["leicht", "mittel", "stark"].includes(o.bot) ? o.bot : "mittel";
  let quick = null;
  if (o.quick) {
    const expect = Math.floor(+o.quick.expect), st = +o.quick.m;
    if (!(expect >= 1 && expect <= n) || !QUICK_STAKES.includes(st)) return { ok: false, why: "Schnelles Spiel" };
    quick = { expect, m: st };
  }
  return { ok: true, opts: { mode, n, matchTime, house, specials, bot, quick } };
}

export async function createHub(env) {
  let H = await env.storage.get("hub") || null;            // Raumdaten (ohne Spielprotokoll)
  let room = null;                                         // Spielraum im Speicher (nach dem Aufwachen neu aus „room“)
  const sayAt = {};

  const live = () => env.conns().filter(c => !c.closed && c.meta?.token);
  const seatOf = token => (H?.seats || []).findIndex(x => x && x.token === token);
  const online = q => live().some(c => c.meta.seat === q);
  const saveHub = () => env.storage.put("hub", H);
  const saveRoom = () => env.storage.put("room", { ...room.save(), touched: H.touched });

  async function getRoom() {
    if (room || (H?.phase !== "play" && H?.phase !== "done")) return room;
    const saved = await env.storage.get("room");
    if (saved?.touched > (H.touched || 0)) H.touched = saved.touched;
    room = createRoom({ cfg: H.cfg, seed: H.seed, now: env.now(), turnTime: H.turnTime, restore: saved || { log: [] } });
    return room;
  }
  // nächster Weckzeitpunkt: Spielauftrag oder Aufräumen
  async function arm() {
    let at = H ? (H.touched || env.now()) + (H.phase === "lobby" ? LIMITS.lobbyIdle : H.phase === "play" ? LIMITS.playIdle : LIMITS.doneKeep) : null;
    if (H?.phase === "lobby" && H.opts.quick) at = Math.min(at, H.created + LIMITS.quickJoin);
    if (H?.phase === "play" && room && !room.state.finished) at = Math.min(at, room.nextAt());
    // aufrunden: Cloudflare kürzt auf ganze Millisekunden – ein Wecker kurz vor dem Auftrag fände nichts Fälliges,
    // und ein im Wecker sofort neu gestellter Wecker käme erst ~30 s später (Bots standen live still)
    await env.setAlarm(at === Infinity || at == null ? null : Math.ceil(at));
  }
  function lobbyMsg(c) {
    return { t: "lobby", code: H.code, mode: H.opts.mode, n: H.opts.n, matchTime: H.opts.matchTime, house: H.opts.house, specials: H.opts.specials, commit: H.commit,
      quick: H.opts.quick ? { expect: H.opts.quick.expect, m: H.opts.quick.m, startAt: H.created + LIMITS.quickJoin } : null,
      seats: H.seats.map((x, q) => (x ? { name: x.name, online: online(q) } : null)), you: c.meta.seat, host: H.host, token: c.meta.token };
  }
  const lobbyAll = () => { for (const c of live()) c.send(lobbyMsg(c)); };
  function startMsg(c) {
    return { t: "start", cfg: H.cfg, names: H.cfg.players.map(p => p.name), levels: H.cfg.players.map(p => p.bot || null), you: c.meta.seat, commit: H.commit,
      stake: H.opts.quick?.m || 0, chips: H.chips || null };
  }
  // Ereignisse an jeden Sitz – jeder bekommt nur seine Sicht
  function broadcast(ev) {
    const now = env.now();
    for (const c of live()) c.send({ t: "ev", ev: room.outFor(ev, c.meta.seat), view: room.viewFor(c.meta.seat, now) });
  }
  async function afterGame(ev, logBefore) {
    if (!ev.length && room.state.log.length === logBefore) return;
    H.touched = env.now();
    broadcast(ev);
    await saveRoom();
    if (room.state.finished && H.phase === "play") {
      H.phase = "done"; await saveHub();
      const end = { t: "end", serverSeed: H.serverSeed, playerSeeds: H.seeds, seed: H.seed, commit: H.commit, log: room.state.log };
      for (const c of live()) c.send(end);
    }
  }

  const hub = {
    get exists() { return !!H; },
    get phase() { return H?.phase || null; },
    // Raum anlegen (einmalig); code kommt vom Worker
    async init(code, o) {
      if (H) return { ok: false, why: "belegt" };
      const r = checkOpts(o); if (!r.ok) return r;
      const serverSeed = randomHex(32);
      H = { code, opts: r.opts, phase: "lobby", seats: Array(r.opts.n).fill(null), seeds: Array(r.opts.n).fill(null), host: 0,
        serverSeed, commit: await sha256Hex(serverSeed), created: env.now(), touched: env.now() };
      await saveHub(); await arm();
      return { ok: true, code, commit: H.commit };
    },
    async message(c, m) {
      if (!H) { c.send({ t: "err", why: "unbekannt" }); return c.close(4004, "Raum unbekannt"); }
      if (!m || typeof m !== "object") return;
      if (m.t === "hello") return hello(c, m);
      if (c.meta?.token == null || seatOf(c.meta.token) !== c.meta.seat) return c.send({ t: "err", why: "erst hello" });
      const p = c.meta.seat;
      switch (m.t) {
        case "seed": if (H.phase === "lobby" && isHex(m.seed, 16)) { H.seeds[p] = m.seed; await saveHub(); } return;
        case "leave": if (H.phase === "play") return quit(c, p);
          if (H.phase === "lobby") { H.seats[p] = null; H.seeds[p] = null; if (H.host === p) H.host = H.seats.findIndex(Boolean); c.meta = {}; await saveHub(); lobbyAll(); c.close(1000, "verlassen"); } return;
        case "start": return start(c);              // Schnelles Spiel: startet von selbst
        case "act": {
          if (H.phase !== "play") return c.send({ t: "err", why: "keine Partie" });
          // Aufgeben beendete die Partie für alle – online heißt das „verlassen“ (ein Bot übernimmt)
          if (m.a?.t === "resign") return c.send({ t: "reject", a: m.a });
          const r = await getRoom(), n0 = r.state.log.length, res = r.act(p, m.a, env.now());
          if (!res.ok) return c.send({ t: "reject", a: m.a });
          await afterGame(res.ev, m.a?.t === "self" ? -1 : n0); await arm(); return;   // „Selbst spielen“: Sicht ändert sich ohne Zug
        }
        case "say": {
          if (!SAYINGS.includes(m.text) || env.now() - (sayAt[p] || 0) < SAY_CD) return;
          sayAt[p] = env.now(); for (const x of live()) x.send({ t: "say", p, text: m.text }); return;
        }
        default: return c.send({ t: "err", why: "unbekannt: " + String(m.t).slice(0, 12) });
      }
    },
    async close(c) {
      c.closed = true;
      if (!H || c.meta?.token == null) return;
      if (H.phase === "lobby") lobbyAll();                 // Platz bleibt (Zurückkommen mit token); Anzeige „offline“
    },
    async alarm() {
      if (!H) return;
      const now = env.now();
      if (H.phase === "play") {
        const r = await getRoom(), n0 = r.state.log.length, ev = r.tick(now);
        await afterGame(ev, n0);
      }
      // Schnelles Spiel: Wartezeit um – mit allen, die da sind (keiner da: Raum zu)
      if (H.phase === "lobby" && H.opts.quick && now >= H.created + LIMITS.quickJoin) {
        if (H.seats.some((x, q) => x && online(q))) await startGame();
        else { await env.storage.deleteAll(); await env.setAlarm(null); H = null; room = null; return; }
      }
      const idle = now - (H.touched || H.created);
      if ((H.phase === "lobby" && idle >= LIMITS.lobbyIdle) || (H.phase === "play" && idle >= LIMITS.playIdle) || (H.phase === "done" && idle >= LIMITS.doneKeep)) {
        for (const c of live()) c.close(4000, "Raum geschlossen");
        await env.storage.deleteAll(); await env.setAlarm(null); H = null; room = null; return;
      }
      await arm();
    },
  };

  async function hello(c, m) {
    const name = clean(m.name, LIMITS.name) || "Gast";
    if (c.meta?.token != null && seatOf(c.meta.token) >= 0) m = { ...m, token: c.meta.token };   // hat schon einen Platz: kein zweiter
    if (env.conns().filter(x => !x.closed).length > H.seats.length + 4) { c.send({ t: "err", why: "voll" }); return c.close(4002, "zu viele Verbindungen"); }
    let p = typeof m.token === "string" ? seatOf(m.token) : -1;
    if (p >= 0) {                                          // zurück auf den eigenen Platz (auch mitten in der Partie)
      for (const o of live()) if (o !== c && o.meta.seat === p) { o.meta = {}; o.close(4001, "anderswo verbunden"); }
      c.meta = { seat: p, token: m.token };
    } else {
      if (H.phase !== "lobby") { c.send({ t: "err", why: "läuft schon" }); return c.close(4003, "Partie läuft"); }
      p = H.seats.findIndex(x => !x);
      if (p < 0) { c.send({ t: "err", why: "voll" }); return c.close(4002, "Raum voll"); }
      const token = randomHex(16);
      const chips = Number.isFinite(+m.chips) ? Math.max(0, Math.min(LIMITS.chips, Math.floor(+m.chips))) : 0;
      H.seats[p] = { name, token, chips }; if (isHex(m.seed, 16)) H.seeds[p] = m.seed;
      if (!H.seats[H.host]) H.host = p;
      c.meta = { seat: p, token };
      H.touched = env.now(); await saveHub();
    }
    if (H.phase === "lobby") {
      lobbyAll();
      // Schnelles Spiel: alle Erwarteten da → sofort los
      if (H.opts.quick && H.seats.filter((x, q) => x && online(q)).length >= H.opts.quick.expect) await startGame();
      return;
    }
    const r = await getRoom(); if (!r) return;
    c.send(startMsg(c));
    c.send({ t: "ev", ev: [], view: r.viewFor(p, env.now()) });
    if (H.phase === "done") c.send({ t: "end", serverSeed: H.serverSeed, playerSeeds: H.seeds, seed: H.seed, commit: H.commit, log: r.state.log });
  }

  // Partie verlassen: ein Bot spielt den Platz weiter. Geht der letzte Mensch, endet die Partie (Aufgeben).
  async function quit(c, p) {
    const r = await getRoom(), n0 = r.state.log.length, now = env.now();
    let ev;
    if (r.humans.length <= 1) ev = r.act(p, { t: "resign" }, now).ev;
    else { ev = r.toBot(p, H.opts.bot, now); H.cfg.players[p] = { ...H.cfg.players[p], left: true }; }
    H.seats[p] = null; c.meta = {}; await saveHub();               // erst danach speichern: der alte Schlüssel gilt nicht mehr
    for (const x of live()) if (x !== c) x.send({ t: "left", p });
    c.close(1000, "verlassen");
    await afterGame(ev, n0 - 1);                                 // immer melden (Sitz ist jetzt Bot)
    await arm();
  }
  async function start(c) {
    if (H.phase !== "lobby") return c.send({ t: "err", why: "läuft schon" });
    if (H.opts.quick) return c.send({ t: "err", why: "startet von selbst" });
    if (c.meta.seat !== H.host) return c.send({ t: "err", why: "nur Gastgeber" });
    return startGame();
  }
  async function startGame() {
    if (H.phase !== "lobby") return;
    const o = H.opts; let b = 0;
    // wer in der Lobby nicht mehr verbunden ist, wird durch einen Bot ersetzt (sonst spielte Auto-Play die ganze Partie)
    H.seats = H.seats.map((x, q) => (x && online(q) ? x : null));
    const players = H.seats.map(x => (x ? { name: x.name, bot: false } : { name: "Bot " + BOT_NAMES[b++], bot: o.bot }));
    H.cfg = { ...buildConfig(o.mode, { players, matchTime: o.matchTime, house: o.house, specials: o.specials }), snap: true };
    H.seeds = H.seeds.map((x, q) => (H.seats[q] ? x || randomHex(8) : null));
    H.chips = o.quick ? H.seats.map(x => (x ? x.chips || 0 : null)) : null;     // Guthaben je Mensch (Bots: null = unbegrenzt)
    // Partie-Seed: geheimer Server-Seed (vorher als Fingerabdruck gezeigt) + Seeds aller Menschen
    H.seed = await sha256Hex(`${H.serverSeed}:${H.seeds.filter(Boolean).join(",")}:1`);
    H.turnTime = 15; H.phase = "play"; H.touched = env.now();
    room = createRoom({ cfg: H.cfg, seed: H.seed, now: env.now(), turnTime: H.turnTime });
    await saveHub(); await saveRoom();
    for (const x of live()) x.send(startMsg(x));
    broadcast(room.initial);
    await arm();
  }

  return hub;
}
