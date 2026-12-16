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
//   { t: "hello", v, name, token?, seed?, ticket? }  beitreten oder zurückkommen (v: Protokoll-Version der App;
//                                         ticket: Eintrittskarte vom Matchmaker – nur damit kommt man in ein Schnelles Spiel)
//   { t: "seed", seed }                   eigener Spieler-Seed (nur in der Lobby)
//   { t: "start" }                        nur Gastgeber, nur in der Lobby
//   { t: "act", a }                       Zug (der Raum prüft alles)
//   { t: "say", text }                    Spruch aus der festen Liste
//   { t: "leave" }                        Lobby: Platz freigeben · Partie: verlassen, ein Bot übernimmt (der Letzte gibt auf)
// Server → Client:
//   { t: "lobby", code, mode, n, matchTime, commit, seats: [{ name, online } | null], you, host, token }
//   { t: "start", cfg, names, levels, you, commit, stake }   danach { t: "ev", ev, view } wie bei localLink
// Schnelles Spiel (opts.quick, nur vom Matchmaker): kein Gastgeber-Start – los geht's, sobald alle Eintrittskarten
// eingelöst sind oder nach LIMITS.quickJoin; stake = Multiplikator der Chips-Abrechnung. Guthaben meldet niemand: jedes
// Gerät rechnet für alle Menschen mit dem Höchstverlust des Tisches – nichts zu fälschen.
//   { t: "ev", ev, view } · { t: "say", p, text } · { t: "end", serverSeed, playerSeeds, seed, commit, log } · { t: "err", why }
import { createRoom } from "../site/engine/room.js";
import { buildConfig, MODES, HOUSE_RULES, SPECIALS } from "../site/engine/modes.js";
import { sha256Hex, randomHex } from "../site/engine/rng.js";
import { QUICK_STAKES } from "../site/engine/economy.js";
import { PROTOCOL } from "../site/engine/remote.js";

export const LIMITS = { name: 16, lobbyIdle: 30 * 60e3, playIdle: 2 * 3600e3, doneKeep: 3 * 3600e3, quickJoin: 10e3,
  extraConns: 4, msgBurst: 40, msgPerSec: 8 };          // Verbindungen ohne Platz · Nachrichten je Verbindung (Eimer)
// Älteste App-Version (PROTOCOL in site/engine/remote.js), die noch mitspielen darf – ältere bekommen „Update nötig“
// statt falsch zu rechnen (Regeln und Abrechnung laufen auf jedem Gerät). Erhöhen, wenn sich Regeln/Protokoll ändern.
export const MIN_PROTOCOL = 7;      // 3: +2 auf +2 immer (rules.stack2); 4: Wutmodus entfernt (Eskalation ohne Wutwurf); 5: Zeitablauf zieht offenen Stapel; 6: Partner nicht erwischen; 7: Zwangsspiel ruft automatisch, Zeitablauf in der Farbwahl
export { QUICK_STAKES };
export const SAYINGS = ["Gut gespielt!", "Glück gehabt!", "Schnell!", "Danke!", "Uff!", "Haha!", "Oh nein!", "Gleich hab ich dich!", "😀", "😂", "😮", "😢", "😡", "👍", "🔥", "🙏"];
const BOT_NAMES = ["Ada", "Bo", "Cem", "Dana"];
const CLOCKS = [0, 120, 180, 300, 600];
const SAY_CD = 3000;
const SEED_WAIT = 3000;
// online spielbar: alles außer Tagesdeck/Tagesregeln/Woche (hängen am Datum des Geräts) – Teams brauchen vier Plätze
export const ONLINE_MODES = Object.keys(MODES).filter(k => !MODES[k].daily && !MODES[k].dailyDeck && !MODES[k].weekly && !MODES[k].weekend);

const clean = (x, max) => (typeof x === "string" ? x.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max) : "");
const isHex = (x, n) => typeof x === "string" && new RegExp(`^[0-9a-f]{${n}}$`).test(x);

// Raum-Optionen prüfen (beim Anlegen) → { ok, opts } | { ok: false, why }
// nur echte Labor-Sonderkarten: andere Kartentypen (swap, rev, w4 …) ließen den Start mit TypeError scheitern (Raum hing)
const SPECIAL_KEYS = new Set(SPECIALS.map(x => x.key));
export function checkOpts(o) {
  o = o && typeof o === "object" ? o : {};
  const mode = ONLINE_MODES.includes(o.mode) ? o.mode : null;
  if (!mode) return { ok: false, why: "Modus" };
  const m = MODES[mode], n = m.teams ? 4 : Math.max(2, Math.min(4, Math.floor(+o.n || 4)));
  const matchTime = m.noClock ? 0 : CLOCKS.includes(+o.matchTime) ? +o.matchTime : 0;
  const house = {}; if (m.houseRules || m.custom) for (const h of HOUSE_RULES) if (o.house?.[h.key] === true) house[h.key] = true;
  const specials = m.custom && Array.isArray(o.specials) ? [...new Set(o.specials.filter(k => typeof k === "string" && SPECIAL_KEYS.has(k)))].slice(0, 12) : [];
  const bot = ["leicht", "mittel", "stark"].includes(o.bot) ? o.bot : "mittel";
  let quick = null;
  if (o.quick) {
    const t = o.quick.tickets, st = +o.quick.m;
    if (!Array.isArray(t) || t.length < 1 || t.length > n || !t.every(x => isHex(x, 32)) || new Set(t).size !== t.length || !QUICK_STAKES.includes(st)) return { ok: false, why: "Schnelles Spiel" };
    quick = { tickets: [...t], m: st };
  }
  return { ok: true, opts: { mode, n, matchTime, house, specials, bot, quick } };
}

export async function createHub(env) {
  let H = await env.storage.get("hub") || null;            // Raumdaten (ohne Spielprotokoll)
  let room = null;                                         // Spielraum im Speicher (nach dem Aufwachen neu aus „room“)
  let starting = false;                                    // startGame wartet auf sha256 – solange keine neuen Plätze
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
    room = createRoom({ cfg: H.cfg, seed: H.seed, now: env.now(), turnTime: H.turnTime, restore: saved || { log: [] }, autoDraw: H.seats.map(x => !!x?.autoDraw) });
    return room;
  }
  // nächster Weckzeitpunkt: Spielauftrag oder Aufräumen
  async function arm() {
    // nach dem Aufwachen ist die Partie noch nicht geladen – ohne sie fehlte der nächste Bot-Zug im Wecker (bis 10 s Stillstand)
    if (H?.phase === "play") await getRoom();
    let at = H ? (H.touched || env.now()) + (H.phase === "lobby" ? LIMITS.lobbyIdle : H.phase === "play" ? LIMITS.playIdle : LIMITS.doneKeep) : null;
    if (H?.phase === "lobby" && H.opts.quick) at = Math.min(at, H.created + LIMITS.quickJoin);
    if (H?.phase === "lobby" && H.startAt) at = Math.min(at, H.startAt);
    if (H?.phase === "play" && room && !room.state.finished) at = Math.min(at, room.nextAt());
    // Verbindungen ohne „hello“ aufräumen (siehe alarm)
    if (H) for (const c of env.conns()) if (!c.closed && c.meta?.token == null && c.meta?.at != null) at = Math.min(at, c.meta.at + 10e3 + 1);
    // aufrunden: Cloudflare kürzt auf ganze Millisekunden – ein Wecker kurz vor dem Auftrag fände nichts Fälliges,
    // und ein im Wecker sofort neu gestellter Wecker käme erst ~30 s später (Bots standen live still)
    await env.setAlarm(at === Infinity || at == null ? null : Math.ceil(at));
  }
  function lobbyMsg(c) {
    return { t: "lobby", code: H.code, mode: H.opts.mode, n: H.opts.n, matchTime: H.opts.matchTime, house: H.opts.house, specials: H.opts.specials, commit: H.commit,
      quick: H.opts.quick ? { expect: H.opts.quick.tickets.length, m: H.opts.quick.m, startAt: H.created + LIMITS.quickJoin } : null,
      seats: H.seats.map((x, q) => (x ? { name: x.name, online: online(q) } : null)), you: c.meta.seat, host: H.host, token: c.meta.token };
  }
  const lobbyAll = () => { for (const c of live()) c.send(lobbyMsg(c)); };
  function startMsg(c) {
    return { t: "start", cfg: H.cfg, names: H.cfg.players.map(p => p.name), levels: H.cfg.players.map(p => p.bot || (p.left ? H.opts.bot : null)), you: c.meta.seat, commit: H.commit,
      stake: H.opts.quick?.m || 0 };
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
    // neue Verbindung angenommen: Wecker fürs Aufräumen (falls sie nie „hello“ schickt)
    async opened() { if (H) await arm(); },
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
      if (!budget(c)) { c.send({ t: "err", why: "zu viele Nachrichten" }); return c.close(4008, "zu viele Nachrichten"); }
      if (m.t === "hello") return hello(c, m);
      if (c.meta?.token == null || seatOf(c.meta.token) !== c.meta.seat) return c.send({ t: "err", why: "erst hello" });
      const p = c.meta.seat;
      switch (m.t) {
        case "seed":
          if (H.phase === "lobby" && !starting && isHex(m.seed, 16) && !H.seeds[p]) {   // einmal je Platz (die App schickt ihn nur einmal)
            H.seeds[p] = m.seed; H.touched = env.now(); await saveHub();
            if (H.startAt && seedsReady()) await startGame();         // Start wartete nur noch auf diesen Seed
          }
          return;
        case "leave": if (H.phase === "play") return quit(c, p);
          if (H.phase === "lobby" && starting) return;                 // Start läuft schon (Sitze und Seeds stehen fest) – gleich „play“
          if (H.phase === "lobby") { H.seats[p] = null; H.seeds[p] = null; if (H.host === p) H.host = H.seats.findIndex(Boolean); c.meta = {}; await saveHub(); lobbyAll(); c.close(1000, "verlassen"); } return;
        case "start": return start(c);              // Schnelles Spiel: startet von selbst
        case "act": {
          if (H.phase !== "play") return c.send({ t: "err", why: "keine Partie" });
          // Aufgeben beendete die Partie für alle – online heißt das „verlassen“ (ein Bot übernimmt)
          if (m.a?.t === "resign") return c.send({ t: "reject", a: m.a });
          // erst Fälliges (der Wecker kann nachhinken): ein Zug nach Ablauf der Zugzeit oder des „Letzte!“-Fensters zählt nicht mehr
          const now = env.now(), r = await getRoom(), n0 = r.state.log.length, pre = r.tick(now);
          const res = r.state.finished ? { ok: false, ev: [] } : r.act(p, m.a, now);
          if (!res.ok) { c.send({ t: "reject", a: m.a }); if (pre.length || r.state.log.length !== n0) { await afterGame(pre, n0); await arm(); } return; }   // auch Ablauf ohne Ereignis (Ruf-Fenster zu)
          await afterGame([...pre, ...res.ev], m.a?.t === "self" ? -1 : n0); await arm(); return;   // „Selbst spielen“: Sicht ändert sich ohne Zug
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
      // Start wartete auf Seeds, die nicht kamen: jetzt trotzdem (fehlende würfelt der Server)
      if (H.phase === "lobby" && H.startAt && now >= H.startAt) await startGame();
      // Schnelles Spiel: Wartezeit um – mit allen, die da sind (keiner da: Raum zu)
      if (H.phase === "lobby" && H.opts.quick && now >= H.created + LIMITS.quickJoin) {
        if (H.seats.some((x, q) => x && online(q))) await startGame();
        else return drop();
      }
      const idle = now - (H.touched || H.created);
      if ((H.phase === "lobby" && idle >= LIMITS.lobbyIdle) || (H.phase === "play" && idle >= LIMITS.playIdle) || (H.phase === "done" && idle >= LIMITS.doneKeep)) return drop();
      // Verbindungen, die nie „hello“ geschickt haben, belegen nur Platz
      for (const c of env.conns()) if (!c.closed && c.meta?.token == null && now - (c.meta?.at ?? now) > 10e3) c.close(4009, "kein hello");
      await arm();
    },
  };

  // Nachrichten-Eimer je Verbindung (nur im Speicher – nach dem Schlafen wieder voll, das reicht gegen Dauerfeuer)
  function budget(c) {
    const now = env.now(), b = c.bucket ??= { n: LIMITS.msgBurst, at: now };
    b.n = Math.min(LIMITS.msgBurst, b.n + (now - b.at) / 1000 * LIMITS.msgPerSec); b.at = now;
    if (b.n < 1) return false;
    b.n -= 1; return true;
  }
  // Raum weg: alle Verbindungen zu (auch die ohne Platz), Speicher leeren
  async function drop() {
    for (const c of env.conns()) if (!c.closed) c.close(4000, "Raum geschlossen");
    await env.storage.deleteAll(); await env.setAlarm(null); H = null; room = null;
  }

  async function hello(c, m) {
    if (!(+m.v >= MIN_PROTOCOL)) { c.send({ t: "err", why: "Update" }); return c.close(4006, "App zu alt"); }
    // App neuer als der Server (Server-Deploy vergessen/läuft noch): sonst spielte der Server nach alten Regeln und die App rechnete mit neuen nach
    if (+m.v > PROTOCOL) { c.send({ t: "err", why: "Server-Update" }); return c.close(4006, "Server zu alt"); }
    const name = clean(m.name, LIMITS.name) || "Gast";
    if (c.meta?.token != null && seatOf(c.meta.token) >= 0) m = { ...m, token: c.meta.token };   // hat schon einen Platz: kein zweiter
    let p = typeof m.token === "string" ? seatOf(m.token) : -1;
    if (p >= 0) {                                          // zurück auf den eigenen Platz (auch mitten in der Partie)
      for (const o of live()) if (o !== c && o.meta.seat === p) { o.meta = {}; o.close(4001, "anderswo verbunden"); }
      c.meta = { seat: p, token: m.token };
      // Einstellung „Automatisch ziehen“ (kann sich seit dem letzten Verbinden geändert haben)
      const ad = m.autoDraw === true;
      if (!!H.seats[p].autoDraw !== ad) {
        H.seats[p].autoDraw = ad; await saveHub();
        const r = await getRoom();
        if (r && !r.state.finished) { const n0 = r.state.log.length, ev = r.setAutoDraw(p, ad, env.now()); await saveRoom(); await afterGame(ev, n0); await arm(); }
      }
      // Lobby-Uhr nur selten speichern (wiederholtes „hello“ schriebe sonst jedes Mal – Speicher-Kontingent)
      if (H.phase === "lobby" && env.now() - (H.touched || 0) > 60e3) { H.touched = env.now(); await saveHub(); }
    } else {
      // Grenze nur für neue Plätze – wer einen Schlüssel hat, kommt immer zurück
      if (env.conns().filter(x => !x.closed && x.meta?.token == null).length > LIMITS.extraConns) { c.send({ t: "err", why: "voll" }); return c.close(4002, "zu viele Verbindungen"); }
      if (H.phase !== "lobby" || starting) { c.send({ t: "err", why: "läuft schon" }); return c.close(4003, "Partie läuft"); }
      // Schnelles Spiel: nur mit unverbrauchter Eintrittskarte vom Matchmaker (sonst könnte jeder mit dem Code Plätze besetzen)
      const q = H.opts.quick, ticket = q && typeof m.ticket === "string" && q.tickets.includes(m.ticket) && !H.seats.some(x => x?.ticket === m.ticket) ? m.ticket : null;
      if (q && !ticket) { c.send({ t: "err", why: "kein Zutritt" }); return c.close(4007, "kein Zutritt"); }
      p = H.seats.findIndex(x => !x);
      if (p < 0) { c.send({ t: "err", why: "voll" }); return c.close(4002, "Raum voll"); }
      const token = randomHex(16);
      H.seats[p] = { name, token, ...(ticket ? { ticket } : {}), ...(m.autoDraw === true ? { autoDraw: true } : {}) }; if (isHex(m.seed, 16)) H.seeds[p] = m.seed;
      if (!H.seats[H.host]) H.host = p;
      c.meta = { seat: p, token };
      H.touched = env.now(); await saveHub();
    }
    if (H.phase === "lobby") {
      lobbyAll();
      // Schnelles Spiel: alle Eintrittskarten eingelöst und verbunden → los (sobald alle Seeds da sind)
      if (H.opts.quick && H.seats.filter((x, q) => x && online(q)).length >= H.opts.quick.tickets.length) await requestStart();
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
    return requestStart();
  }
  // Jeder Mensch, der da ist, soll seinen Seed im Deck haben (sonst kann seine App die Partie nicht als fair bestätigen):
  // fehlt noch einer (kommt gleich nach „lobby“), kurz warten – höchstens SEED_WAIT, dann würfelt der Server.
  const seedsReady = () => H.seats.every((x, q) => !x || !online(q) || H.seeds[q]);
  async function requestStart() {
    if (H.phase !== "lobby" || starting) return;
    if (seedsReady()) return startGame();
    if (!H.startAt) { H.startAt = env.now() + SEED_WAIT; await saveHub(); await arm(); }
  }
  async function startGame() {
    if (H.phase !== "lobby" || starting) return;
    starting = true;
    try { await startInner(); } finally { starting = false; }
  }
  async function startInner() {
    const o = H.opts; let b = 0;
    delete H.startAt;
    // wer in der Lobby nicht mehr verbunden ist, wird durch einen Bot ersetzt (sonst spielte Auto-Play die ganze Partie)
    H.seats = H.seats.map((x, q) => (x && online(q) ? x : null));
    const players = H.seats.map(x => (x ? { name: x.name, bot: false } : { name: "Bot " + BOT_NAMES[b++], bot: o.bot }));
    H.cfg = { ...buildConfig(o.mode, { players, matchTime: o.matchTime, house: o.house, specials: o.specials }), snap: true };
    H.seeds = H.seeds.map((x, q) => (H.seats[q] ? x || randomHex(8) : null));
    // Partie-Seed: geheimer Server-Seed (vorher als Fingerabdruck gezeigt) + Seeds aller Menschen
    H.seed = await sha256Hex(`${H.serverSeed}:${H.seeds.filter(Boolean).join(",")}:1`);
    // erst die Partie bauen, dann umschalten: wirft der Aufbau, bleibt der Raum eine Lobby (vorher „play“ ohne Partie – jeder Zug warf)
    const r = createRoom({ cfg: H.cfg, seed: H.seed, now: env.now(), turnTime: 15, autoDraw: H.seats.map(x => !!x?.autoDraw) });
    H.turnTime = 15; H.phase = "play"; H.touched = env.now(); room = r;
    await saveHub(); await saveRoom();
    for (const x of live()) x.send(startMsg(x));
    broadcast(room.initial);
    await arm();
  }

  return hub;
}
