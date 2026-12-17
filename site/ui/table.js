// Der Spieltisch: verbindet Engine, Bots, Animationen und Eingaben. Sitz 0 ist immer der Mensch.
// Teile: tableview.js (DOM, Zwischenstand), tablegl.js (3D-Anbindung), tablechat.js (Sprüche, Uhr), tableanim.js (Ereignis-Animationen).
import { lsGet } from "./store.js";
import { levelName } from "../engine/bots.js";
import { TOP_N } from "../engine/game.js";
import { localLink } from "../engine/link.js";
import { createClient } from "../engine/client.js";
import { COLOR_NAMES, isWild, cardLabel } from "../engine/cards.js";
import { PAL, shapeSvg } from "./cardart.js";
import * as fx from "./fx.js";
import { play as snd } from "./sound.js";
import * as modal from "./modal.js";
import { optsHtml, bindOpts } from "./ingame.js";
import { faceSvg } from "./avatar.js";
import { $, buildDom, renderSnap, sortHand, renderHand, showPlayable, uiState } from "./tableview.js";
import { placeGl, keyActivate, esc, isPartner, seatEl, seatRect, callFx, resetCardW, faceHtml } from "./tablegl.js";
import { say, blinkLoop, finalMinute, startClock } from "./tablechat.js";
import { intro, animate } from "./tableanim.js";

export let ME = 0;                                                // eigener Platz (offline immer 0, online der vom Server)
export const HAND_K = 1.4;                                        // eigene Karten im Verhältnis zur Ablage-Grundgröße (CSS: .hand .c)
export const THEMES = ["stube", "wiese", "arena", "nacht"];
export const LAND = window.matchMedia?.("(orientation: landscape)");
export const BOT_ICON = `<svg class="bot-i" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><rect x="6" y="9" width="20" height="16" rx="5"/><rect x="15" y="3" width="2" height="6" rx="1"/><circle cx="16" cy="3" r="2.2"/><circle cx="12" cy="17" r="2.6" fill="#14204a"/><circle cx="20" cy="17" r="2.6" fill="#14204a"/></svg>`;             // Tisch-Kulissen (Einstellung „Tisch“)
export const POS = { 2: ["me", "top"], 3: ["me", "left", "right"], 4: ["me", "left", "top", "right"] };
export const kindOrder = ["n", "d2", "skip", "dskip", "rev", "clear", "dclear", "fuse", "w", "w4", "w6", "wr4", "wr6", "trick", "punch", "press", "wclear", "swap", "half"];
export const ICON = {
  skip: `<svg viewBox="0 0 48 48" fill="none" stroke="#fff" stroke-width="5.5" stroke-linecap="round"><circle cx="24" cy="24" r="17"/><path d="M12 36L36 12"/></svg>`,
  rev: `<svg viewBox="0 0 48 48" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><path d="M10 20a15 15 0 0 1 26-7"/><path d="M38 6v8h-8"/><path d="M38 28a15 15 0 0 1-26 7"/><path d="M10 42v-8h8"/></svg>`,
};
// Lage einer Karte auf der Ablage: etwas zu dem Spieler hin, der sie gelegt hat, und ein Stück in seine Richtung gedreht
// (gegenüber höchstens gut ein Drittel, damit alles lesbar bleibt), dazu ein fester kleiner Zufall je Karte.
// Die Lage ändert sich danach nicht mehr – auch nicht, wenn weitere Karten darauf landen.
export const SEAT_DEG = { me: 180, top: 0, left: -60, right: 60 };
// Eigene Handkarte und 3D-Flug: die Szene liegt hinter der Hand – eine fliegende Karte würde unter den Nachbarkarten
// durchrutschen (wirkt halb durchsichtig). Deshalb übernimmt die Szene erst eine Kartenhöhe über der Hand: beim Ausspielen
// hebt sich die Karte zuerst im Bildschirm heraus, beim Austeilen und Ziehen fällt sie das letzte Stück im Bildschirm an
// ihren Platz und blendet dabei über die Szenen-Karte ein (kein harter Wechsel von Licht und Farbe).
export const LIFT = .9;
export const above = (r, k = LIFT) => new DOMRect(r.left, r.top - r.height * k, r.width, r.height);
// Karte kommt von oben an ihrem Platz an und rutscht ohne Halt hinein (übernimmt den Schwung der fliegenden Karte)
export function dropIn(el, k = LIFT) {
  if (!el) return; el.style.visibility = ""; const up = -el.getBoundingClientRect().height * k;
  el.animate([{ transform: `translateY(${up}px)` }, { transform: "translateY(0)" }], { duration: fx.dur(150), easing: "cubic-bezier(.2,.6,.35,1)", composite: "add" });
}
export const DROP = .32;                                                  // gezogene Karten: so weit über ihrem Platz übernimmt die Hand
// Übergabe Hand → Szene: die Handkarte blendet kurz über der schon fliegenden 3D-Karte aus (kein harter Wechsel)
export function fadeOut(el) {
  if (!el) return;
  el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: fx.dur(110), easing: "ease-in", fill: "forwards" }).finished
    .then(() => { el.style.visibility = "hidden"; }, () => { el.style.visibility = "hidden"; });
}
export function liftOut(el) {
  const up = -el.getBoundingClientRect().height * LIFT;
  return el.animate([{ transform: "translateY(0)" }, { transform: `translateY(${up}px)` }], { duration: fx.dur(90), easing: "ease-out", composite: "add", fill: "forwards" }).finished.catch(() => { });
}
// Lage einer Karte auf der Ablage: eng um die Mitte, leicht zum Spieler hin, der sie gelegt hat (fest je Karte).
// Nutzerwunsch: der Stapel bleibt klein – kein mit jeder Karte auseinanderdriftender Haufen mehr (war 0.31–0.34).
export const PILE_N = TOP_N;                                       // so viele Karten zeigt die Ablage höchstens (= was der Server schickt)
export function discPose(id) {
  const from = T?.discFrom.get(id), j1 = (((id * 53) % 23) - 11) / 11, j2 = (((id * 29) % 17) - 8) / 8, j3 = (((id * 37) % 49) - 24) / 24;
  if (from == null) return { ox: j1 * .06, oy: j2 * .05, rot: j3 * 20 };
  const a = from * Math.PI / 180;
  let w = from - 180; while (w > 180) w -= 360; while (w <= -180) w += 360;   // Drehung, mit der die Karte genau zum Spieler zeigen würde
  if (w === -180) w = j3 < 0 ? -180 : 180;
  return { ox: Math.sin(a) * .11 + j1 * .04, oy: -Math.cos(a) * .08 + j2 * .03, rot: Math.max(-34, Math.min(34, w * .22)) + j3 * 9 };
}
// Sprüche & Emojis am Tisch (wie im Original mit 10 s Abklingzeit). Bots reagieren gelegentlich – reine Zierde, ohne Einfluss aufs Spiel.
export const EMOTE_CD = 10000;
export const PHRASES = ["Gut gespielt!", "Glück gehabt!", "Schnell!", "Danke!", "Uff!", "Haha!", "Oh nein!", "Gleich hab ich dich!"];
export const EMOJI = ["😀", "😂", "😮", "😢", "😡", "👍", "🔥", "🙏"];
export const BOT_SAY = {
  hit: ["Autsch!", "Na warte!", "Ernsthaft?", "😡", "😢"], caught: ["Mist!", "Oh nein!", "😮", "Vergessen…"],
  catcher: ["Erwischt!", "Hab dich!", "😂"], win: ["Gut gespielt!", "Gewonnen!", "🔥", "😀"], challenged: ["Ertappt…", "😮", "Uff!"],
};
export const REPLY = { "Gut gespielt!": ["Danke!", "👍", "Du auch!"], "Danke!": ["👍", "Gern!"], "Glück gehabt!": ["Können!", "😂", "Abwarten!"],
  "Schnell!": ["Ich denk noch!", "🙏", "Ja ja…"], "Gleich hab ich dich!": ["Abwarten!", "😂", "Träum weiter!"] };
export const GEAR_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#ffc531" stroke="#7a4a00" stroke-width="1.3" stroke-linejoin="round" d="M10.3 2h3.4l.5 2.6 1.6.7 2.2-1.5 2.4 2.4-1.5 2.2.7 1.6 2.6.5v3.4l-2.6.5-.7 1.6 1.5 2.2-2.4 2.4-2.2-1.5-1.6.7-.5 2.6h-3.4l-.5-2.6-1.6-.7-2.2 1.5-2.4-2.4 1.5-2.2-.7-1.6L2 13.7v-3.4l2.6-.5.7-1.6-1.5-2.2 2.4-2.4 2.2 1.5 1.6-.7z"/><circle cx="12" cy="12" r="3.6" fill="#fff6d6" stroke="#7a4a00" stroke-width="1.3"/></svg>`;
export const SMILE_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#fff" stroke="#9aa7c4" stroke-width="1.4"/><circle cx="8.6" cy="10" r="1.4" fill="#4a5470"/><circle cx="15.4" cy="10" r="1.4" fill="#4a5470"/><path d="M7.5 14q4.5 4.5 9 0" fill="none" stroke="#4a5470" stroke-width="1.6" stroke-linecap="round"/></svg>`;

export let T = null;   // aktueller Tisch

// opts: { cfg, seed, title, sub, levels[], names[], restore (Raum-Speicherstand) | resumeLog + clockLeft (ältere Stände), settings,
//         onAction(save) – nach jeder Nachricht des Raums, onEnd(s) – voller Endstand, onInfo(), payout(s) → Abrechnung { gain, delta } je Sitz }
// Der Tisch spielt nicht mehr selbst: Bots, Zeitfenster, Zugzeit und Partie-Uhr führt der Spielraum (engine/room.js) über die
// Verbindung (engine/link.js). Der Tisch kennt nur, was dieser Sitz sehen darf (engine/client.js) – genau wie später online.
// Wartezeiten wie früher am Tisch: mit dem Spieltempo skaliert; Bots denken erst, wenn die Animation fertig ist (link.busy)
const paceTimes = () => { const P = ms => fx.pace(ms); return { intro: 0, grace: 0, think: [P(500), P(1000)], jumpHuman: [P(1500), P(2700)], jumpBot: [P(300), P(600)], jumpWait: P(1700), autoDraw: P(900), auto: P(1600) }; };
export function startTable(opts) {
  stopTable();
  ME = opts.me ?? 0;
  const cfg = { ...opts.cfg, snap: true };
  let restore = opts.restore?.log?.length ? opts.restore : opts.resumeLog?.length ? legacyRestore(cfg, opts) : null;
  // nach dem Neuladen spielst du wieder selbst (wie bisher): Auto-Play und verpasste Züge zurücksetzen
  if (restore?.auto) restore = { ...restore, auto: restore.auto.map((x, q) => q !== ME && x), timeouts: (restore.timeouts || []).map((x, q) => (q === ME ? 0 : x)) };
  const times = paceTimes();
  // online (opts.link aus engine/remote.js): der Server führt den Raum, sein Platz ist immer Sitz 0 dieses Tisches – die
  // Plätze sind dafür so gedreht, dass der eigene vorne liegt (seatOf/seatIn in app.js)
  const online = !!opts.link;
  const link = opts.link || localLink({ cfg, seed: opts.seed, seat: ME, turnTime: opts.settings?.turnTime || 0, times, restore, autoDraw: !!opts.settings?.autoDraw });
  const cl = createClient({ cfg });
  T = { link, cl, cfg, online, queue: [], s: null, opts, n: cfg.players.length, gen: 0, timers: [], busy: false, handEls: new Map(), turnTimer: null,
    paused: false, deferred: [], pendingAdvance: false, turnKey: null, turnLeft: 0, turnNew: false, autoplay: false, sayAt: {}, discFrom: new Map(),
    // neue Partie: Raumzeit steht beim Austeilen (Uhr erst ab der Startkarte, Ereignis „start“)
    dealing: !online && !restore, clockLeft: cfg.matchTime ? cfg.matchTime * 1000 : 0, clockOn: false, clockTimer: null };
  if (lsGet("fk:test") === "1") window.__T = T;   // nur in Tests (Flag fk:test): Tischzustand erreichbar
  cl.view = link.view(); T.s = facade(cl.view); syncClock(cl.view);
  buildDom();
  if (cfg.matchTime) startClock();
  syncLink();
  link.on(onMsg);
  link.start();
  if (!T.blinking) setTimeout(() => T && !T.blinking && blinkLoop(T), 2500);
  autoPause();
  return T;
}
// Spielstand älterer Versionen: nur Protokoll und Restzeit der Uhr
export function legacyRestore(cfg, opts) {
  const full = (cfg.matchTime || 0) * 1000, left = full ? Math.max(0, Math.min(full, opts.clockLeft ?? full)) : 0;
  return { log: opts.resumeLog, at: 0, readyAt: 0, clockStart: full && left < full ? left - full : null };
}
// Sitz-Sicht in der Form, die der Tisch vom vollen Spielstand gewohnt ist (fremde Hände: nur Anzahl, Ablage: die obersten Karten)
export const facade = v => ({ ...v, cfg: T.cfg, cards: T.cl.cards, discard: v.top });
export function syncClock(v, age = 0) {
  if (!T || !T.cfg.matchTime) return;
  if (v.clockLeft != null) T.clockLeft = Math.max(0, v.clockLeft - age);
  T.clockEnd = Date.now() + T.clockLeft;                          // online zählt die Uhr nach der Wanduhr (auch nach dem Hintergrund)
  T.clockOn = !T.dealing && v.discardN > 0;
}
// Raumzeit steht, solange pausiert ist oder noch ausgeteilt wird
export function syncLink() { if (!T) return; if (T.paused || T.dealing) T.link.pause(); else T.link.resume(); }
// Nachricht des Raums: neuer Stand + Ereignisse zum Abspielen
export function onMsg(m) {
  if (!T) return;
  if (m.t === "say") { if (m.p !== ME) say(m.p, m.text); return; }
  if (m.t === "left") { fx.bubble("Hat verlassen – ein Bot spielt weiter", seatRect(m.p), "gold", 2600); T.opts.levels[m.p] ||= "mittel"; return; }
  if (m.t !== "ev") { if (!T.busy) controls(); return; }            // abgewiesen (z. B. Doppeltipp): Stand bleibt
  // online wartet der Server nicht auf die Animationen: Nachrichten anstellen und der Reihe nach abspielen
  if (T.online) { m.at ??= Date.now(); if (T.busy || T.queue.length) { T.queue.push(m); return; } }
  take(m);
}
export function take(m) {
  const ev = T.cl.take(m), v = T.cl.view, age = T.online ? Date.now() - m.at : 0;   // online laufen Uhr und Zugzeit inzwischen weiter
  T.s = facade(v); syncClock(v, age);
  T.turnOn = v.turnLeft != null; T.turnLeft = Math.max(0, (v.turnLeft ?? 0) - age); T.turnNew = true; T.turnAt = Date.now();
  setAutoplay(!!v.auto);
  try { T.opts.onAction?.(T.link.save()); } catch (err) { console.error(err); }
  // nur die Sicht hat sich geändert (z. B. „Selbst spielen“) und es läuft noch eine Animation: nicht abbrechen –
  // der laufende Ablauf zeichnet am Ende ohnehin den neuen Stand
  if (!ev.length && T.busy) return;
  clearTimers(); T.gen++; T.evAt = Date.now();
  if (!T.paused && ev.length) modal.close();                       // Auswahl-Dialoge schließen, Pause-Dialoge nicht
  run(ev);
}
export const tableSave = () => T?.link.save();
export function stopTable() {
  if (!T) return;
  clearTimers(); T.gen++; clearInterval(T.turnTimer); clearInterval(T.clockTimer); clearTimeout(T.blinkT); T.link.close(); T.gl?.dispose(); T.handRO?.disconnect(); T = null;
  // erst den Tisch (Hunderte SVG-Teile) aus dem Dokument nehmen, dann die Seitenklasse ändern – sonst rechnet der Browser beim
  // Wechsel zum Ergebnis alle Stile des Tischs noch einmal neu (gemessen ~100 ms am Handy); jeder Aufrufer baut danach neu auf
  document.querySelector(".table")?.remove();
  document.body.classList.remove("tablemode");
  document.getElementById("layer").innerHTML = "";
  document.querySelectorAll("body > .bubble, body > .wave").forEach(el => el.remove());
}
// Pause: solange ein Dialog (Menü, Regeln, Fairness) offen oder die App im Hintergrund ist, ziehen keine Bots und die Zugzeit steht.
// Laufende Timer werden mit ihrer Restzeit angehalten (z. B. das 3-s-Ruf-Fenster) und danach fortgesetzt.
export function pause(on) {
  if (!T || T.paused === on) return;
  T.paused = on; syncLink();
  // offline steht mit der Pause auch die Zugzeit der Bots: der Ring (CSS-Animation) muss mit anhalten
  $(".table")?.classList.toggle("paused", on && !T.online);
  $(".table")?.classList.toggle("still", on);                     // Leuchten, Hüpfen, Denkpunkte: in der Pause steht alles
  T.gl?.setPaused?.(on);                                          // 3D: in der Pause nichts zeichnen, was sich nicht bewegt
  // Takte, die in der Pause nur leer liefen (Blinzeln, Partie-Uhr, Zugzeit), ganz anhalten; online laufen die Uhren weiter
  if (on) { clearTimeout(T.blinkT); if (!T.online) { clearInterval(T.clockTimer); T.clockTimer = null; T.turnHeld = !!T.turnTimer; clearInterval(T.turnTimer); T.turnTimer = null; } }
  else { if (T.blinking) blinkLoop(T); if (T.cfg.matchTime && !T.clockTimer) startClock(); if (T.turnHeld) { T.turnHeld = false; if (!T.turnTimer) turnClock(T.s); } }
  const now = Date.now();
  if (on) { for (const j of T.timers) { clearTimeout(j.id); j.left = Math.max(0, j.at - now); T.deferred.push(j); } T.timers = []; return; }
  const due = T.deferred.filter(d => d.g === T.gen).sort((a, b) => a.left - b.left); T.deferred = [];
  due.forEach(d => later(250 + d.left, d.f));
  if (T.pendingAdvance) { T.pendingAdvance = false; advance(); }
  // Eine Auswahl (Farbe, Tauschpartner, Karten abgeben) wurde von einem anderen Dialog verdrängt → wieder öffnen
  else if (!T.busy && !modal.isOpen() && T.s.pend?.p === ME && (["color", "target", "give"].includes(T.s.pend.type) || T.s.pend.canChallenge)) humanTurn();
}
// Automatisch anhalten: App im Hintergrund (Tab gewechselt, Handy gesperrt) oder Gerät hochkant gehalten (der Tisch ist für
// Querformat gebaut; dann steht ein Hinweis „quer drehen“ darüber). Eine Pause durch das Menü bleibt davon unberührt.
// body.allow-portrait schaltet die (vorbereitete) Hochkant-Ansicht frei.
export const PORTRAIT = window.matchMedia?.("(orientation: portrait)");
export function autoPause() {
  if (!T) return;
  const want = document.hidden || (!!PORTRAIT?.matches && !document.body.classList.contains("allow-portrait"));
  hold("auto", want);
}
// Pause-Gründe getrennt führen (Menü, hochkant/Hintergrund): erst wenn keiner mehr gilt, läuft die Partie weiter.
// Vorher hob das Schließen des Menüs auch die Hochkant-Pause auf (und Drehen bei offenem Menü die Menü-Pause).
export function hold(why, on) {
  if (!T) return;
  T.holds ??= new Set(); if (on) T.holds.add(why); else T.holds.delete(why);
  pause(T.holds.size > 0);
}
document.addEventListener("visibilitychange", () => { autoPause(); if (document.hidden) T?.opts.onSuspend?.(); });
addEventListener("pagehide", () => T?.opts.onSuspend?.());          // Restzeit der Uhr sichern
PORTRAIT?.addEventListener?.("change", autoPause); addEventListener("fk-lage", autoPause);
addEventListener("resize", () => { resetCardW(); if (T && !T.busy) renderHand(T.s.hands[ME]); requestAnimationFrame(placeGl); });
export const tableState = () => T?.s;
export const tableClock = () => (T?.cfg.matchTime ? Math.round(T.clockLeft) : undefined);

// ---------- Steuerung ----------
export function clearTimers() { if (!T) return; $("#meinfo")?.classList.remove("hurry"); T.timers.forEach(j => clearTimeout(j.id)); T.timers = []; T.deferred = []; clearInterval(T.turnTimer); T.turnTimer = null; T.turnHeld = false; const tm = $("#timer"); if (tm) tm.hidden = true; }
// Zeitgesteuerte Aufrufe gehören genau zu diesem Tisch und dieser Generation; während der Pause werden sie zurückgestellt
export function later(ms, f) {
  const t = T, g = t.gen, job = { at: Date.now() + ms, left: ms, f, g, id: 0 };
  if (t.paused) { t.deferred.push(job); return; }
  job.id = setTimeout(() => { t.timers = t.timers.filter(j => j !== job); if (T !== t || t.gen !== g) return; if (t.paused) t.deferred.push({ ...job, left: 0 }); else f(); }, ms);
  t.timers.push(job);
}
export const think = (base = 1) => fx.pace((500 + Math.random() * 500) * base);

// Eigener Zug: an den Raum schicken; die Antwort (Ereignisse + neue Sicht) kommt über onMsg zurück
export function act(a) {
  if (!T || T.s.finished && a.t !== "resign") return;
  if (T.busy && a.t === "pick") return;                          // Doppeltipp auf Angebotskarten
  const { p, ...rest } = a;
  if (T.link.send(rest) === false && T.online) fx.bubble("Keine Verbindung – gleich nochmal", seatRect(ME), "red", 1600);
}
export async function run(ev) {
  const t = T, g = t.gen;
  t.busy = true; t.link.busy(true); controls();
  for (let i = 0; i < ev.length; i++) { const e = ev[i];
    while (t.paused && T === t && t.gen === g) await new Promise(r => setTimeout(r, 200));   // Pause: nach dem laufenden Ereignis stehen bleiben
    if (T !== t || t.gen !== g) return; t.evNext = ev[i + 1] || null; try { await animate(e); } catch (err) { console.error(err); } }
  if (T !== t || t.gen !== g) return;
  // Austeilen vorbei (auch falls eine Animation scheiterte): Raumzeit läuft
  if (t.dealing && (t.s.discardN > 0 || t.s.pend?.type === "pick")) { t.dealing = false; t.clockOn = !!t.cfg.matchTime && t.s.discardN > 0; syncLink(); }
  if (t.queue.length) {
    // Rückstand (z. B. nach dem Hintergrund): ältere Nachrichten nur übernehmen, die letzten zwei abspielen
    while (t.queue.length > 2) t.cl.take(t.queue.shift());
    t.busy = false;                                               // sonst bliebe eine Nachricht ohne Ereignisse hängen
    return take(t.queue.shift());
  }
  t.busy = false; t.ready = true;
  renderSnap(t.cl.snap());
  t.link.busy(false);                                             // erst jetzt läuft die Bedenkzeit der Bots
  advance();
}

export function advance() {
  if (!T) return;
  const { s } = T;
  controls();
  if (T.paused) { T.pendingAdvance = true; return; }
  if (s.finished) { later(fx.pace(120), () => T.opts.onEnd(full())); return; }
  if (s.lastOpen) return;                                         // „Letzte!“-Fenster: Rufen/Erwischen über den Knopf, Ablauf im Raum
  const actor = s.pend ? s.pend.p : s.cur;
  if (actor === ME) return humanTurn();
  botRing(actor, `${s.turn}:${actor}`);
}
// voller Stand nach dem Ende (Abrechnung); vorher nur die eigene Sicht
export const full = () => T.link.final() || T.s;

// Zugzeit-Ring am Bot: startet mit jedem neuen Zug von vorn (auch wenn derselbe Bot gleich wieder dran ist)
export function botRing(p, key) {
  const tb = $(".table"), r = $(`.seat[data-seat="${p}"] .ring`); if (!tb?.classList.contains("timed") || !r || T.ringKey === key) return;
  T.ringKey = key; const tt = T.opts.settings?.turnTime || 10;
  tb.style.setProperty("--turn-s", `${finalMinute() ? Math.min(6, tt) : tt}s`);
  // von vorn (ohne erzwungenes Layout wie früher mit offsetWidth): läuft schon eine, zurück auf 0 – sonst startet sie mit .turn neu
  for (const a of r.getAnimations()) a.currentTime = 0;
}

export function humanTurn() {
  const { s } = T, pd = s.pend;
  if (T.autoplay && !s.out[ME]) { $("#timer").hidden = true; return; }   // Auto-Play zieht der Raum (2 s je Zug wie im Original)
  // Auswahl (Farbe, Tauschpartner, Karten abgeben): die Zugzeit läuft auch hier – sichtbar, sonst wählt der Raum still
  if (["color", "target", "give"].includes(pd?.type)) {
    turnClock(s);
    return pd.type === "color" ? colorPicker(null) : pd.type === "target" ? targetPicker(pd.why) : givePicker(pd.n);
  }
  if (pd?.type === "pick") renderOffer();
  const key = `${s.turn}:${s.cur}:${pd?.type || ""}`;
  const fresh = key !== T.turnKey; T.turnKey = key;
  if (fresh) { showPlayable(); fx.hop([...document.querySelectorAll("#hand .c.ok")]); }
  // +4 bekommen: Frage „Hatte X noch eine Karte der Farbe?“ (wie im Original); „Karte drauflegen“ schließt sie
  if (pd?.type === "stack" && pd.canChallenge && T.askDone !== key && !modal.isOpen()) challengeAsk(pd, key);
  // Passt keine Karte, zieht der Raum nach kurzer Pause selbst (wie im Original)
  turnClock(s);
}
// Zugzeit: Restzeit kommt vom Raum (derselbe Zug, z. B. nach „Letzte!“, läuft mit der Restzeit weiter); hier wird nur
// angezeigt und heruntergezählt
// Restzeit im Dialog (die Uhr am Tisch liegt unter dem abgedunkelten Hintergrund)
export const mtime = () => (T?.turnOn && !T.autoplay ? ` <span class="mtime${T.turnLeft <= 3000 ? " low" : ""}">${Math.ceil(T.turnLeft / 1000)} s</span>` : "");
export function turnClock(s) {
  const tm = $("#timer");
  if (!T.turnOn || s.out[ME]) { tm.hidden = true; return; }
  let secs = T.opts.settings?.turnTime || 10;
  if (finalMinute()) secs = Math.min(secs, 6);                     // letzte Minute: 5 (+1) s wie im Original
  if (T.turnNew && T.online) T.turnLeft = Math.max(0, T.turnLeft - (Date.now() - T.turnAt));   // online lief die Zeit während der Animation weiter
  if (T.turnNew) { T.turnNew = false; T.turnSecs = Math.max(secs, Math.ceil(T.turnLeft / 1000)); T.hurried = T.turnLeft <= T.turnSecs * 1000 - 5000; }
  secs = T.turnSecs || secs;
  tm.hidden = false; tm.querySelector("span").textContent = Math.ceil(T.turnLeft / 1000);
  clearInterval(T.turnTimer);
  let last = Date.now();
  T.turnTimer = setInterval(() => {
    const now = Date.now(), dt = Math.min(500, now - last); last = now;   // wie die Partie-Uhr: Hintergrund zählt nicht
    if ((T.paused && !T.online) || T.busy) return;
    T.turnLeft = Math.max(0, T.turnLeft - dt);
    const f = T.turnLeft / (secs * 1000), sec = Math.ceil(T.turnLeft / 1000);
    tm.style.setProperty("--t", (f * 100).toFixed(1)); tm.style.setProperty("--tc", f > .5 ? "#3ad06a" : f > .25 ? "#f5c534" : "#ff3b3b");
    const mt = document.querySelector("#modal .mtime"); if (mt) { mt.textContent = `${sec} s`; mt.classList.toggle("low", sec <= 3); }
    if (tm.querySelector("span").textContent !== String(sec)) { tm.querySelector("span").textContent = sec; if (sec <= 3 && T.turnLeft > 0) { snd("clock", { sub: "turn" }); fx.shake($("#meinfo .avatar")); } }
    $("#meinfo")?.classList.toggle("hurry", f <= .25 && T.turnLeft > 0);
    if (secs >= 10 && !T.hurried && T.turnLeft <= secs * 1000 - 5000) { T.hurried = true; fx.bubble("Beeil dich!", seatRect(ME), "gold"); }
    if (!T.turnLeft) { clearInterval(T.turnTimer); T.turnTimer = null; }   // Zeit um: den automatischen Zug macht der Raum
  }, 200);
}

// ---------- Auto-Play ----------
// Zeigt nur an, was der Raum meldet: nach zwei verpassten Zügen in Folge spielt er für dich; „Selbst spielen“ schaltet es ab
export function setAutoplay(on) {
  if (!T || T.autoplay === on) return;
  T.autoplay = on;
  $("#autoplay").hidden = !on;
  if (!on) T.turnKey = null;                                       // zurück am Zug: wie ein frischer Zug zeigen
}

// ---------- Eingaben ----------
export function tapCard(id, swipe = false) {
  if (!T || T.busy || T.paused) return;
  if (!swipe && T.swipeAt && performance.now() - T.swipeAt < 450) return;      // Klick nach dem Wischen nicht doppelt zählen
  const st = uiState(), c = T.s.cards[id];
  if (st.jump.has(id) && !st.myTurn) return act({ t: "jump", p: ME, id });     // Reinwerfen bleibt sofort (Wettlauf mit den Bots)
  if (!st.play.has(id)) { fx.shake(T.handEls.get(id)); return; }
  // Ein Tipp legt die Karte. Nur bei sehr voller Hand (Karten schmaler als 0,3 Kartenbreite, Fehlgriff leicht)
  // hebt der erste Tipp an und der zweite legt. Farbwahl-Karten öffnen gleich das Farbrad (dort mit × abbrechen).
  if (!swipe && !isWild(c) && T.sel !== id && T.crowded) { T.sel = id; snd("lift"); renderHand(T.s.hands[ME]); return; }
  T.sel = null;
  if (isWild(c)) { renderHand(T.s.hands[ME]); return colorPicker(id); }
  act({ t: "play", p: ME, id });
}
export function tapDraw() {
  if (!T || T.busy || T.paused) return;
  const st = uiState();
  if (!st.myTurn || !st.acts.some(a => a.t === "draw")) return;
  act({ t: "draw", p: ME });
}
export function controls() {
  if (!T) return;
  const { s } = T, st = uiState(), pd = s.pend, box = $("#actions"), hint = $("#hint");
  if (!box) return;
  if (!T.busy) renderHand(s.hands[ME]);
  const b = [];
  const name = p => p === ME ? "Du" : T.opts.names[p];
  let h = "", big = null;
  if (s.finished) h = "";                                          // Ende zeigt der Ablauf selbst (Stempel, Punkte, Ergebnis)
  else if (s.out[ME] && !T.busy) h = "Du bist raus – die anderen spielen weiter (Menü: Partie beenden)";
  else if (T.busy) h = "";
  else if (s.lastOpen) {
    if (s.lastOpen.p === ME) { h = "Eine Karte übrig – schnell rufen!"; big = "call"; }
    else { h = `${name(s.lastOpen.p)} hat eine Karte und nicht gerufen!`; if (st.acts.some(a => a.t === "catch")) big = "catch"; }
  } else if (st.myTurn) {
    if (pd?.type === "pick") h = `Wähle eine Karte (Runde ${pd.round + 1} von 4)`;
    else if (pd?.type === "drawn") { h = "Gezogene Karte gleich legen?"; b.push(`<button class="btn green" data-a="playdrawn">Legen</button>`, `<button class="btn ghost" data-a="keep">Behalten</button>`); }
    else if (pd?.type === "stack") {
      h = `+${pd.amount} auf dich – ` + [st.play.size && (s.cfg.rules?.stack || s.cfg.rules?.stack2 ? "weitergeben" : "kontern"), "ziehen", pd.canChallenge && "prüfen"].filter(Boolean).join(" oder ");
      b.push(`<button class="btn red" data-a="draw">+${pd.amount} ziehen</button>`);
      if (pd.canChallenge) b.push(`<button class="btn gold" data-a="challenge">Prüfen</button>`);
    } else if (!pd) { h = st.play.size ? "Du bist dran" : "Nichts passt"; if (!st.play.size) b.push(`<button class="btn gold" data-a="draw">Ziehen</button>`); }   // Knopf am Daumen; der Stapel geht weiterhin auch
    if (st.acts.some(a => a.t === "call")) big = "call";
  } else {
    const actor = pd ? pd.p : s.cur;
    h = `${name(actor)} ${pd?.type === "pick" ? "wählt" : "ist dran"}…`;
    if (st.jump.size) h += " – du kannst reinwerfen!";
  }
  hint.textContent = h; hint.classList.toggle("me", st.myTurn);
  // Großer runder Ruf-Knopf: immer sichtbar, nur aktiv, wenn man rufen oder erwischen kann
  const bc = $("#bigcall");
  bc.disabled = !big; bc.dataset.a = big || ""; bc.className = "bigcall" + (bc.classList.contains("near") ? " near" : "") + (big ? " on " + big : "");
  bc.querySelector("span").textContent = big === "catch" ? "Erwischt!" : "Letzte!";
  bc.setAttribute("aria-label", big === "catch" ? "Erwischt!" : "Letzte! rufen");
  bc.onclick = () => {
    if (!big) return;
    if (big === "call") callFx(ME);
    act({ t: big, p: ME });
  };
  box.innerHTML = b.join("");
  box.querySelectorAll("[data-a]").forEach(el => el.onclick = () => {
    const a = el.dataset.a;
    if (a === "playdrawn") { const id = s.pend.id; return isWild(s.cards[id]) ? colorPicker(id) : act({ t: "play", p: ME, id }); }
    if (a === "call") callFx(ME);
    act({ t: a, p: ME });
  });
  $("#drawpile").classList.toggle("can", st.myTurn && !pd && !st.play.size);
  T.gl?.setDrawGlow(st.myTurn && !pd && !st.play.size);
}

// Farbname als Adjektiv („rote“, „grüne“ …), farbig hervorgehoben
export const colorAdj = c => c >= 0 && c < 4 ? `<b class="cname" style="--cc:${PAL[c].b}">${COLOR_NAMES[c].toLowerCase()}e</b>` : "passende";
export function challengeAsk(pd, key) {
  const { s } = T, st = uiState(), off = pd.from ?? s.stack?.from, nm = esc(T.opts.names[off] ?? "?");
  const top = s.discard[s.discard.length - 1];
  const sh = modal.open(`<div class="chal"><div class="chal-card">${faceHtml(top)}</div><div>
    <h2>+4 von ${nm}${mtime()}</h2>
    <p>Glaubst du, ${nm} hatte noch eine ${colorAdj(pd.prevColor)} Karte?</p>
    <p class="chal-note">Ein +4 darf man nur legen, wenn man keine Karte der Farbe hat, die vorher lag.</p></div></div>
    <div class="chal-btns">
      <button class="btn green" data-ch="yes">Ja, prüfen<small>Treffer: ${nm} zieht 4 · Daneben: du ziehst 6</small></button>
      <button class="btn red" data-ch="no">Nein<small>du ziehst 4</small></button>
      ${st.play.size ? `<button class="btn ghost" data-ch="stack">${s.cfg.rules?.stack || s.cfg.rules?.stack2 ? "Weitergeben" : "Kontern"}<small>Karte drauflegen</small></button>` : ""}
    </div>`, { center: true, dismiss: false });
  sh.querySelector('[data-ch="yes"]').onclick = () => { T.askDone = key; act({ t: "challenge", p: ME }); };
  sh.querySelector('[data-ch="no"]').onclick = () => { T.askDone = key; act({ t: "draw", p: ME }); };
  sh.querySelector('[data-ch="stack"]')?.addEventListener("click", () => { T.askDone = key; modal.close(); fx.hop([...document.querySelectorAll("#hand .c.ok")]); });
}
// Ergebnis der Prüfung: großer Stempel, kurze Erklärung – wie im Original nur Ergebnis und Farbe, die Hand bleibt verdeckt
export async function challengeShow(e) {
  const tbl = $(".table"), t0 = T; if (!tbl) return;
  const nm = p => p === ME ? "Du" : esc(t0.opts.names[p]);
  const had = p => p === ME ? "hattest" : "hatte", draws = (p, n) => p === ME ? `du ziehst ${n}` : `${nm(p)} zieht ${n}`;
  if (e.off === ME) { fx.stamp(`<b>${nm(e.p)} prüft dein +4</b>`, fx.rectOf(tbl), { cls: "gold", size: 150, ms: 1100 }); await fx.wait(fx.pace(900)); if (T !== t0) return; }
  const col = e.color >= 0 ? colorAdj(e.color) : "passende";
  const why = e.ok ? `${nm(e.off)} ${had(e.off)} eine ${col} Karte – ${draws(e.off, 4)}.` : `${nm(e.off)} ${had(e.off)} keine ${col} Karte – ${draws(e.p, 6)}.`;
  const el = document.createElement("div"); el.className = "verdict " + (e.ok ? "ok" : "bad");
  el.setAttribute("role", "status");
  el.innerHTML = `<small class="vd-who">${e.p === ME ? "Du prüfst" : nm(e.p) + " prüft"} das +4 von ${e.off === ME ? "dir" : nm(e.off)}</small><div class="vd-t">${e.ok ? "Treffer!" : "Daneben!"}</div>
    <p>${why}</p>`;
  tbl.appendChild(el);
  snd("challenge", { good: e.ok === (e.p === ME || isPartner(e.p)), sub: e.ok ? "ok" : "fail" });   // Standard: für dich gut = Erwischt-Klang, sonst Strafkarten
  if (e.ok) fx.burst(fx.rectOf(el.querySelector(".vd-t")), "#3ddc84", 18); else fx.shake(seatEl(e.p));
  await Promise.race([new Promise(r => setTimeout(r, fx.pace(1900))), new Promise(r => { el.onclick = r; })]);
  el.classList.add("out");
  await new Promise(r => setTimeout(r, 250));
  el.remove();
}
export function colorPicker(id) {
  // Farbrad wie im Original: vier Viertel um die Mitte, Abbrechen in der Mitte
  const sh = modal.open(`<h2>Farbe wählen${mtime()}</h2><div class="colors wheel">${[0, 1, 2, 3].map(c => `<button data-c="${c}" style="background:linear-gradient(145deg,${PAL[c].a},${PAL[c].b})"><svg viewBox="-12 -12 24 24">${shapeSvg(c, 10, 'fill="#fff"')}</svg>${COLOR_NAMES[c]}</button>`).join("")}
    ${id != null ? `<button class="wheel-x" data-x aria-label="Abbrechen"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"><path d="M7 7l10 10M17 7L7 17"/></svg></button>` : ""}</div>`, { center: true, dismiss: id != null, cls: "bare" });
  sh.querySelectorAll("[data-c]").forEach(b => b.onclick = () => {
    const color = +b.dataset.c; modal.close();
    if (id == null) act({ t: "color", p: ME, color }); else act({ t: "play", p: ME, id, color });
  });
  sh.querySelector("[data-x]")?.addEventListener("click", () => modal.close());
}
export function targetPicker(why) {
  const { s } = T;
  const opts = [...Array(T.n).keys()].filter(q => q !== ME && !s.out[q]);
  const sh = modal.open(`<h2>${why === "seven" ? "7: Hand tauschen mit…" : "Handtausch mit…"}${mtime()}</h2><div class="targets">${opts.map(q => `<button class="target" data-q="${q}"><div class="avatar">${faceSvg(T.opts.faces?.[q] || T.opts.names[q])}</div><div><b>${esc(T.opts.names[q])}</b><br><small>${s.hands[q].length} Karte${s.hands[q].length === 1 ? "" : "n"}${isPartner(q) ? " · Partner" : ""}</small></div></button>`).join("")}</div>`, { center: true, dismiss: false });
  sh.querySelectorAll("[data-q]").forEach(b => b.onclick = () => act({ t: "target", p: ME, q: +b.dataset.q }));
}
export function givePicker(n) {
  const { s } = T, sel = new Set();
  const ids = sortHand(s.hands[ME]);
  const sh = modal.open(`<h2>${n} Karte${n > 1 ? "n" : ""} abgeben${mtime()}</h2><p>Die Karten gehen reihum an die Gegner.</p>
    <div class="row wrap" id="gv" style="gap:6px;justify-content:center">${ids.map(id => `<div class="c" data-id="${id}" style="width:48px;height:72px;cursor:pointer;transition:transform .15s">${faceHtml(id)}</div>`).join("")}</div>
    <div class="row" style="margin-top:14px"><button class="btn ghost" data-auto style="flex:1">Automatisch</button><button class="btn green" data-ok style="flex:1" disabled>Abgeben (0/${n})</button></div>`, { center: true, dismiss: false });
  const ok = sh.querySelector("[data-ok]");
  sh.querySelectorAll("#gv .c").forEach(el => el.onclick = () => {
    const id = +el.dataset.id;
    if (sel.has(id)) sel.delete(id); else if (sel.size < n) sel.add(id);
    el.style.transform = sel.has(id) ? "translateY(-10px)" : ""; el.classList.toggle("pick", sel.has(id));
    ok.disabled = sel.size !== n; ok.textContent = `Abgeben (${sel.size}/${n})`;
  });
  sh.querySelector("[data-auto]").onclick = () => act({ t: "give", p: ME, ids: null });
  ok.onclick = () => act({ t: "give", p: ME, ids: [...sel] });
}
export function renderOffer() {
  if (!T) return;
  const { s } = T, box = $("#offer");
  if (!box) return;
  if (s.pend?.type !== "pick") { box.innerHTML = ""; return; }
  const mine = s.pend.p === ME && !T.busy;
  box.innerHTML = `<div class="offerbox"><div class="offer-title">${mine ? "Nimm eine Karte" : esc(T.opts.names[s.pend.p]) + " wählt…"} <small>· Runde ${s.pend.round + 1}/4</small></div><div class="offer">${s.offer.map(id => `<div class="c" data-id="${id}">${faceHtml(id)}</div>`).join("")}</div></div>`;
  if (mine) box.querySelectorAll(".c").forEach(el => { el.setAttribute("role", "button"); el.setAttribute("aria-label", cardLabel(s.cards[+el.dataset.id])); keyActivate(el);
    el.onclick = () => { box.querySelectorAll(".c").forEach(x => x.onclick = null); act({ t: "pick", p: ME, id: +el.dataset.id }); }; });
}
export function menu() {
  if (!T || T.s.finished) return;
  const out = T.s.out[ME];
  hold("menu", true);
  const who = T.opts.names.map((nm, p) => p === ME ? null : `${esc(nm)} (${isPartner(p) ? "Partner · " : ""}${T.opts.levels[p] ? "Bot · " + esc(levelName(T.opts.levels[p])) : "online"})`).filter(Boolean).join(", ");
  const sh = modal.open(`<h2>${T.online ? "Menü" : "Pause"}</h2><p class="hint-s"><span>${esc(T.opts.title)}</span> · <span>${esc(T.opts.sub)}</span><br>Mitspieler: ${who}${T.online ? "<br>Online läuft die Partie weiter, auch während dieses Menü offen ist." : ""}</p><div class="ig">${optsHtml("unok", { online: T.online })}<div class="ig-go">
    <button class="btn gold wide" data-m="on">Weiterspielen</button>${T.opts.onLater && !T.online ? `<button class="btn ghost wide" data-m="later">Später weiter<small>Die Partie bleibt gespeichert</small></button>` : ""}
    <div class="row"><button class="btn ghost" style="flex:1" data-m="rules">Regeln</button><button class="btn ghost" style="flex:1" data-m="fair">Fairness</button></div>
    <button class="btn red wide" data-m="resign">${T.online ? "Partie verlassen" : out ? "Partie beenden (dein Platz bleibt)" : "Aufgeben"}</button></div></div>`, { center: true, cls: "ingame", onclose: () => hold("menu", false) });
  bindOpts(sh, (k, v) => { T.opts.settings = { ...T.opts.settings, [k]: v }; if (k === "autoDraw") T.link.autoDraw?.(v); if (k === "speed") T.link.times?.(paceTimes()); });
  sh.querySelector('[data-m="later"]')?.addEventListener("click", () => { const f = T.opts.onLater; modal.whenClosed(null); modal.close(); f(); });
  sh.querySelector('[data-m="on"]').onclick = () => modal.close();
  const sub = fn => () => { modal.whenClosed(null); modal.close(); fn?.(); if (modal.isOpen()) modal.whenClosed(() => hold("menu", false)); else hold("menu", false); };
  sh.querySelector('[data-m="rules"]').onclick = sub(T.opts.onInfo);
  sh.querySelector('[data-m="fair"]').onclick = sub(T.opts.onFair);
  sh.querySelector('[data-m="resign"]').onclick = () => {
    if (T.online) {                                               // online: ein Bot übernimmt den Platz, die anderen spielen weiter
      const c = modal.open(`<h2>Partie verlassen?</h2><p>Ein Bot spielt deinen Platz zu Ende. Zurück kannst du danach nicht mehr.</p>${T.opts.leaveNote ? `<p><b>${esc(T.opts.leaveNote)}</b></p>` : ""}
        <div class="row"><button class="btn ghost" style="flex:1" data-n>Bleiben</button><button class="btn red" style="flex:1" data-y>Verlassen</button></div>`, { center: true, onclose: () => hold("menu", false) });
      hold("menu", true);
      c.querySelector("[data-n]").onclick = () => modal.close();
      c.querySelector("[data-y]").onclick = () => { modal.close(); T.opts.onLeave?.(); };
      return;
    }
    if (out) { modal.close(); return act({ t: "resign", p: ME }); }
    const c = modal.open(`<h2>Wirklich aufgeben?</h2><p>${esc(T.opts.resignNote || "Aufgeben zählt als letzter Platz.")}</p>
      <div class="row"><button class="btn ghost" style="flex:1" data-n>Weiterspielen</button><button class="btn red" style="flex:1" data-y>Aufgeben</button></div>`, { center: true, onclose: () => hold("menu", false) });
    hold("menu", true);                                           // Rückfrage ersetzt das Menü: Pause bleibt, bis auch sie zu ist
    c.querySelector("[data-n]").onclick = () => modal.close();
    c.querySelector("[data-y]").onclick = () => { modal.close(); act({ t: "resign", p: ME }); };
  };
}

export { rulesHtml } from "./tableanim.js";
export { warmCards } from "./tablegl.js";
