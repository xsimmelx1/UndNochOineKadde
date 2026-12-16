// Spielraum mit Uhr: führt eine Partie allein – ohne Bildschirm, mit eingespeister Zeit (now in ms).
// Für den späteren Server (und Tests): Eingaben prüfen, Bots ziehen lassen, „Letzte!“-Fenster, Zugzeit, Auto-Play und
// Partie-Uhr. Zeitpunkte wie am Tisch (table.js): Bots denken 0,5–1 s, das Ruf-Fenster dauert 3 s, Bots erwischen je
// nach Stufe nach 0,9–2,9 s, passt nichts, zieht das Spiel nach 0,9 s selbst, zwei verpasste Züge schalten Auto-Play an.
// Kein Pausieren (am echten Tisch warten die anderen nicht). Animationen kennt der Raum nicht: Die Zugzeit bekommt dafür
// einen Zuschlag (grace), die Partie beginnt erst nach der Startanzeige (intro).
// Ablauf: createRoom(...) → room.initial (Austeilen) · room.act(p, aktion, now) · room.tick(now) · room.nextAt()
// Jede Antwort ist die Liste der Ereignisse; was ein Sitz davon sehen darf, liefert room.outFor(ev, p) (net.js).
import { newGame, apply, legal, view, team, playable, snapshot } from "./game.js";
import { decide, wantsCall, wantsCatch, wantsJump, stageOf } from "./bots.js";
import { makeRng } from "./rng.js";
import { seatView, eventsFor } from "./net.js";

export const ROOM_TIMES = { intro: 4000, think: [500, 1000], jumpHuman: [1500, 2700], jumpBot: [300, 600], jumpWait: 1700, lapse: 3000, autoDraw: 900, auto: 1600, grace: 1500, finalTurn: 6, turn: 15 };
// Erwischen: Stufe 1: 1,7–2,9 s · 4: 1,3–2,5 s · 7: 0,9–2,0 s (wie am Tisch)
const catchDelay = (lv, r) => { const k = stageOf(lv) - 1, lo = 1700 - k * 800 / 6, hi = 2900 - k * 150; return lo + r * (hi - lo); };
const INT = x => Number.isInteger(x);

// Eingabe eines Spielers prüfen und auf erlaubte Felder kürzen; null = abgelehnt (nichts wird protokolliert)
export function sanitize(s, p, a) {
  if (!a || typeof a !== "object" || typeof a.t !== "string" || !INT(p) || p < 0 || p >= s.hands.length) return null;
  if (a.t === "resign") return s.finished ? null : { t: "resign", p };
  if (s.finished || s.out[p]) return null;
  const L = legal(s, p);
  switch (a.t) {
    case "play": case "jump": case "pick": {
      if (!L.some(x => x.t === a.t && x.id === a.id)) return null;
      const out = { t: a.t, p, id: a.id };
      if (a.t === "play" && INT(a.color) && a.color >= 0 && a.color < 4) out.color = a.color;
      return out;
    }
    case "color": return L.some(x => x.t === "color" && x.color === a.color) ? { t: "color", p, color: a.color } : null;
    case "target": return L.some(x => x.t === "target" && x.q === a.q) ? { t: "target", p, q: a.q } : null;
    case "give": {
      if (!L.some(x => x.t === "give")) return null;
      if (a.ids == null) return { t: "give", p, ids: null };          // „Automatisch“: die Regel wählt die Karten
      if (!Array.isArray(a.ids) || a.ids.length > s.hands[p].length) return null;
      const ids = [...new Set(a.ids)]; if (!ids.every(id => s.hands[p].includes(id))) return null;
      return { t: "give", p, ids };
    }
    case "draw": case "keep": case "call": case "catch": case "challenge":
      return L.some(x => x.t === a.t) ? { t: a.t, p } : null;
    default: return null;                                           // lapse, timeup u. a. setzt nur der Raum selbst
  }
}

// autoDraw: je Platz (oder true für alle) – ohne spielbare Karte zieht der Raum von selbst. Standard: selbst ziehen.
export function createRoom({ cfg, seed, botSeed = seed, now = 0, turnTime = 0, times = {}, restore = null, autoDraw = false }) {
  const T = { ...ROOM_TIMES, ...times };
  const levels = cfg.players.map(x => x.bot || null);                // null = Mensch
  // online: wer die Partie verlässt, wird durch einen Bot ersetzt (bleibt beim Speichern erhalten)
  if (Array.isArray(restore?.bots)) restore.bots.forEach((lv, q) => { if (lv && q < levels.length && !levels[q]) levels[q] = String(lv); });
  const n = cfg.players.length;
  // Zugzeit ist nur allein gegen Bots ohne Partie-Uhr abschaltbar: mit Uhr oder mehreren Menschen gilt immer eine
  // (sonst könnte einer die Uhr bzw. die anderen durch Nichtstun aufhalten)
  if (!turnTime && (cfg.matchTime || levels.filter(x => x === null).length > 1)) turnTime = T.turn;
  let s, initial;
  if (restore) {
    ({ s } = newGame({ ...cfg, snap: false }, seed)); for (const a of restore.log) apply(s, a); s.snap = !!cfg.snap; initial = [];
  } else ({ s, ev: initial } = newGame(cfg, seed));
  // Bot-Zufall: aus dem Seed, nach dem Wiederherstellen an der Log-Länge weitergedreht (wie am Tisch)
  const rng = makeRng(botSeed.slice(32, 56) + s.log.length.toString(16).padStart(8, "0"));
  const R = {
    readyAt: restore?.readyAt ?? now + T.intro,
    clockStart: restore?.clockStart ?? null,
    timeouts: restore?.timeouts ? [...restore.timeouts] : Array(n).fill(0),
    auto: restore?.auto ? [...restore.auto] : Array(n).fill(false),
    adraw: Array.isArray(restore?.adraw) ? restore.adraw.map(Boolean) : Array.from({ length: n }, (_, q) => autoDraw === true || !!autoDraw?.[q]),
    // gespeicherte Aufträge behalten ihren Zeitpunkt (Zugzeit, Bot-Bedenkzeit): sonst begänne nach jedem Aufwachen
    // des Servers alles von vorn, und ein untätiger Spieler hielte den Raum für immer auf
    jobs: new Map(Array.isArray(restore?.jobs) ? restore.jobs.filter(x => Array.isArray(x) && typeof x[0] === "string" && x[1] && typeof x[1] === "object").map(([k, j]) => [k, { ...j }]) : []),
    lo: null, loId: restore?.loId ?? 0, loAt: restore?.loAt ?? 0,
  };
  if (restore && s.lastOpen) R.lo = s.lastOpen;
  const isBot = p => !!levels[p];
  const between = ([a, b]) => a + rng.float() * (b - a);
  const clockEnd = () => (cfg.matchTime && R.clockStart != null ? R.clockStart + cfg.matchTime * 1000 : Infinity);
  const finalMinute = now => cfg.matchTime && R.clockStart != null && clockEnd() - now <= 60000;
  const actor = () => (s.pend ? s.pend.p : s.cur);
  const turnKey = () => { const p = actor(); return `${s.turn}:${s.cur}:${s.pend?.type || ""}:${s.log.filter(a => a.p === p && a.t !== "call").length}`; };

  // Neu planen: welche Zeitaufträge gelten im jetzigen Zustand? Bestehende behalten ihren Zeitpunkt (und ihre Entscheidung)
  function plan(now) {
    const want = new Map(), base = Math.max(now, R.readyAt);
    const keep = (key, make) => { if (R.jobs.has(key)) want.set(key, R.jobs.get(key)); else { const j = make(); want.set(key, j || { kind: "none" }); } };
    if (!s.finished) {
      if (cfg.matchTime && R.clockStart != null) keep("timeup", () => ({ kind: "timeup", at: clockEnd() }));
      if (s.lastOpen) {
        const owner = s.lastOpen.p, id = R.loId;
        keep(`lapse:${id}`, () => ({ kind: "lapse", p: owner, at: R.loAt + T.lapse }));
        for (let q = 0; q < n; q++) {
          if (!isBot(q) || q === owner || s.out[q] || (cfg.teams && team(s, q) === team(s, owner))) continue;
          keep(`catch:${id}:${q}`, () => (wantsCatch(view(s, q), rng, levels[q]) ? { kind: "catch", p: q, at: R.loAt + catchDelay(levels[q], rng.float()) } : null));
        }
        // Bot ohne Gelegenheit zum Ruf vorher (Räumer, halbes Abgeben, Reinwerfen – nicht von 2 auf 1 im eigenen Zug):
        // ruft nachträglich – etwas schneller als andere erwischen (sonst wäre er hier immer fällig; Menschen bleibt knapp 1 s)
        if (isBot(owner)) keep(`call:${id}`, () => (R.loLate && wantsCall(view(s, owner), rng, levels[owner]) ? { kind: "act", a: { t: "call", p: owner }, at: R.loAt + 0.6 * catchDelay(levels[owner], rng.float()) } : null));
      } else {
        const p = actor(), tk = turnKey();
        if (cfg.rules?.jumpIn && !s.pend && !s.stack) keep(`jump:${s.log.length}`, () => {
          for (let q = 0; q < n; q++) {
            if (!isBot(q) || q === s.cur || s.out[q]) continue;
            const j = wantsJump(view(s, q), rng, levels[q]);
            if (j) return { kind: "act", a: { ...j, p: q }, at: base + between(isBot(p) ? T.jumpBot : T.jumpHuman) };
          }
          return null;
        });
        // nichts zu entscheiden (keine Karte passt bzw. gerade gezogen): nur halb so lange „überlegen“ – sonst wartet man nur
        // kann ein Mensch gerade reinwerfen, wartet der Bot etwas länger – in einer halben Sekunde schafft das niemand
        const canJump = () => !!cfg.rules?.jumpIn && !s.pend && !s.stack && s.hands.some((_, q) => q !== p && !s.out[q] && !isBot(q) && !R.auto[q] && legal(s, q).some(a => a.t === "jump"));
        if (isBot(p)) keep(`bot:${tk}:${s.log.length}`, () => ({ kind: "bot", p, at: base + Math.max(canJump() ? T.jumpWait : 0, between(T.think) * (s.pend?.type === "drawn" || (!s.pend && !s.stack && !playable(s, p).length) ? .5 : 1)) }));
        else if (R.auto[p]) keep(`auto:${tk}:${s.log.length}`, () => ({ kind: "auto", p, at: base + T.auto }));
        else {
          if (R.adraw[p] && !s.pend && !s.stack && !playable(s, p).length) keep(`adraw:${s.log.length}`, () => ({ kind: "act", a: { t: "draw", p }, at: base + T.autoDraw }));
          let secs = turnTime; if (secs && finalMinute(now)) secs = Math.min(secs, T.finalTurn);
          if (secs) keep(`turn:${tk}`, () => ({ kind: "timeout", p, at: base + secs * 1000 + T.grace }));
        }
      }
    }
    R.jobs = want;
  }
  // eine Aktion anwenden und Folgen nachhalten (Uhr startet mit der Startkarte, Ruf-Fenster öffnet sich)
  // chance: der Handelnde konnte vorher „Letzte!“ rufen (Bot-Zug mit 2 Karten) – sonst darf ein Bot nachträglich rufen
  function run(a, now, chance = false) {
    const ev = apply(s, a);
    if (R.clockStart == null && s.discard.length) R.clockStart = Math.max(now, R.readyAt);
    if (s.lastOpen && s.lastOpen !== R.lo) { R.loId++; R.loAt = Math.max(now, R.readyAt); R.loLate = !chance; }
    R.lo = s.lastOpen;
    return ev;
  }
  function botMove(p, now) {
    const ev = [], lv = levels[p];
    let v = view(s, p);
    const chance = v.hand.length === 2 && v.legal.some(a => a.t === "call");
    if (chance && wantsCall(v, rng, lv)) run({ t: "call", p }, now);   // still: erst beim Legen sichtbar (wie am Tisch)
    v = view(s, p);
    ev.push(...run({ ...decide(v, rng, lv), p }, now, chance));
    return ev;
  }
  function autoMove(p, now) {                                        // wie am Tisch: ruft nicht, prüft kein +4, behält Gezogenes
    let a = s.pend?.type === "drawn" ? { t: "keep" } : decide(view(s, p), rng, "mittel");
    if (a.t === "challenge") a = { t: "draw" };
    return run({ ...a, p }, now);
  }
  function fire(j, now) {
    switch (j.kind) {
      case "timeup": return run({ t: "timeup" }, now);
      case "lapse": return s.lastOpen?.p === j.p ? run({ t: "lapse", p: j.p }, now) : [];
      case "catch": return s.lastOpen && s.lastOpen.p !== j.p ? run({ t: "catch", p: j.p }, now) : [];
      case "bot": return actor() === j.p ? botMove(j.p, now) : [];
      case "auto": return actor() === j.p ? autoMove(j.p, now) : [];
      case "timeout": if (actor() !== j.p) return [];
        if (++R.timeouts[j.p] >= 2) R.auto[j.p] = true;
        return [{ e: "timeout", p: j.p, auto: R.auto[j.p], ...(s.snap ? { snap: snapshot(s) } : {}) }, ...autoMove(j.p, now)];
      case "act": { const a = sanitize(s, j.a.p, j.a); return a ? run(a, now) : []; }
      default: return [];
    }
  }
  if (!restore && s.discard.length) R.clockStart = R.readyAt;         // Startkarte liegt (sonst: Startauswahl, Uhr später)
  if (restore && R.clockStart == null && s.discard.length) R.clockStart = Math.max(now, R.readyAt);   // älterer Stand ohne Uhrbeginn
  plan(now);

  const room = {
    get state() { return s; },
    initial,
    // Eingabe von Sitz p; abgelehnt → { ok: false } und nichts ändert sich
    act(p, a, now) {
      // „Selbst spielen“: Auto-Play aus, ohne zu ziehen oder zu legen (nicht im Protokoll); die Zugzeit beginnt neu
      if (a?.t === "self" && INT(p) && p >= 0 && p < n && !isBot(p) && !s.finished) {
        if (!R.auto[p]) return { ok: false, ev: [] };
        R.auto[p] = false; R.timeouts[p] = 0;
        for (const [k, j] of R.jobs) if ((j.kind === "auto" || j.kind === "timeout") && j.p === p) R.jobs.delete(k);
        plan(now); return { ok: true, ev: room.tick(now) };
      }
      if (isBot(p)) return { ok: false, ev: [] };                     // für einen Bot-Platz zieht nur der Raum
      const clean = sanitize(s, p, a);
      if (!clean) return { ok: false, ev: [] };
      if (!isBot(p)) { R.timeouts[p] = 0; R.auto[p] = false; }       // selbst gespielt: Auto-Play aus
      const ev = run(clean, now); plan(now);
      return { ok: true, ev: [...ev, ...room.tick(now)] };
    },
    // alle fälligen Zeitaufträge ausführen (in Zeitreihenfolge)
    tick(now) {
      const ev = [];
      for (let guard = 0; guard < 500; guard++) {
        let next = null;
        for (const j of R.jobs.values()) if (j.kind !== "none" && j.at <= now && (!next || j.at < next.at)) next = j;
        if (!next) break;
        const job = { ...next }; next.kind = "none";                 // nicht doppelt ausführen
        ev.push(...fire(job, job.at)); plan(job.at);
        if (s.finished) break;
      }
      return ev;
    },
    // Wartende Aufträge (Bots, Fenster, Zugzeit) um ms verschieben – nicht die Partie-Uhr. Für den Tisch im selben
    // Programm: solange er Karten fliegen lässt, soll niemand weiterspielen (wie früher am Tisch); die Uhr läuft weiter.
    shift(ms) {
      if (!(ms > 0)) return;
      for (const j of R.jobs.values()) if (j.kind !== "none" && j.kind !== "timeup") j.at += ms;
      if (s.lastOpen) R.loAt += ms;
    },
    // Platz an einen Bot geben (Spieler hat die Online-Partie verlassen); Auto-Play/Zugzeit-Aufträge weichen den Bot-Aufträgen
    toBot(p, lv, now) {
      if (!INT(p) || p < 0 || p >= n || isBot(p) || s.finished) return [];
      levels[p] = lv; R.auto[p] = false; R.timeouts[p] = 0;
      for (const [k, j] of R.jobs) if (((j.kind === "auto" || j.kind === "timeout") && j.p === p) || (j.kind === "act" && j.a?.p === p)) R.jobs.delete(k);
      plan(now); return room.tick(now);
    },
    // Einstellung „Automatisch ziehen“ eines Platzes (online: kommt mit hello, auch beim Wiederverbinden)
    setAutoDraw(p, on, now) {
      if (!INT(p) || p < 0 || p >= n || R.adraw[p] === !!on) return [];
      R.adraw[p] = !!on; if (s.finished) return [];
      plan(now); return room.tick(now);
    },
    // Spieltempo mitten in der Partie geändert: gilt ab dem nächsten geplanten Zug
    setTimes(t) { Object.assign(T, t); },
    get humans() { return levels.map((x, q) => (x ? -1 : q)).filter(q => q >= 0); },
    nextAt() { let t = Infinity; for (const j of R.jobs.values()) if (j.kind !== "none" && j.at < t) t = j.at; return t; },
    outFor: (ev, p) => eventsFor(ev, s, p),
    // Sicht für Sitz p samt Uhren (Restzeiten in ms)
    viewFor(p, now) {
      const v = seatView(s, p), turn = [...R.jobs.values()].find(j => j.kind === "timeout" && j.p === p);
      v.clockLeft = cfg.matchTime ? Math.max(0, Math.min(cfg.matchTime * 1000, clockEnd() - now)) : null;
      v.turnLeft = turn ? Math.max(0, turn.at - T.grace - now) : null;
      v.lastLeft = s.lastOpen ? Math.max(0, R.loAt + T.lapse - now) : null;
      v.auto = R.auto[p];
      return v;
    },
    // zum Speichern (z. B. im Server-Speicher): aus Seed + Protokoll lässt sich alles wieder aufbauen
    save: () => ({ log: s.log.map(a => ({ ...a })), jobs: [...R.jobs].map(([k, j]) => [k, { ...j }]), bots: cfg.players.map((x, q) => (!x.bot && levels[q] ? levels[q] : null)), readyAt: R.readyAt, clockStart: R.clockStart, timeouts: [...R.timeouts], auto: [...R.auto], adraw: [...R.adraw], loId: R.loId, loAt: R.loAt }),
  };
  return room;
}
