// Der Spieltisch: verbindet Engine, Bots, Animationen und Eingaben. Sitz 0 ist immer der Mensch.
import { team } from "../engine/game.js";
import { stageName, levelName } from "../engine/bots.js";
import { localLink } from "../engine/link.js";
import { createClient } from "../engine/client.js";
import { COLOR_NAMES, KIND_NAMES, KIND_HELP, isWild, drawValue, cardLabel, cardPoints, buildDeck } from "../engine/cards.js";
import { cardSvg, BACK_SVG, PAL, shapeSvg, LOGO_SVG } from "./cardart.js";
import * as fx from "./fx.js";
import { play as snd } from "./sound.js";
import * as modal from "./modal.js";
import { faceSvg } from "./avatar.js";

let ME = 0;                                                // eigener Platz (offline immer 0, online der vom Server)
const BOT_NAMES = ["Ada", "Bo", "Cem", "Dana", "Emil", "Fia", "Gus", "Hanna", "Ivo", "Juna", "Kai", "Lio"];
const HAND_K = 1.4;                                        // eigene Karten im Verhältnis zur Ablage-Grundgröße (CSS: .hand .c)
const THEMES = ["stube", "wiese", "arena", "nacht"];
const LAND = window.matchMedia?.("(orientation: landscape)");
const BOT_ICON = `<svg class="bot-i" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><rect x="6" y="9" width="20" height="16" rx="5"/><rect x="15" y="3" width="2" height="6" rx="1"/><circle cx="16" cy="3" r="2.2"/><circle cx="12" cy="17" r="2.6" fill="#14204a"/><circle cx="20" cy="17" r="2.6" fill="#14204a"/></svg>`;             // Tisch-Kulissen (Einstellung „Tisch“)
const POS = { 2: ["me", "top"], 3: ["me", "left", "right"], 4: ["me", "left", "top", "right"] };
const kindOrder = ["n", "d2", "skip", "dskip", "rev", "clear", "dclear", "fuse", "w", "w4", "w6", "wr4", "wr6", "trick", "punch", "press", "wclear", "swap", "half"];
const ICON = {
  skip: `<svg viewBox="0 0 48 48" fill="none" stroke="#fff" stroke-width="5.5" stroke-linecap="round"><circle cx="24" cy="24" r="17"/><path d="M12 36L36 12"/></svg>`,
  rev: `<svg viewBox="0 0 48 48" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><path d="M10 20a15 15 0 0 1 26-7"/><path d="M38 6v8h-8"/><path d="M38 28a15 15 0 0 1-26 7"/><path d="M10 42v-8h8"/></svg>`,
};
// Lage einer Karte auf der Ablage: etwas zu dem Spieler hin, der sie gelegt hat, und ein Stück in seine Richtung gedreht
// (gegenüber höchstens gut ein Drittel, damit alles lesbar bleibt), dazu ein fester kleiner Zufall je Karte.
// Die Lage ändert sich danach nicht mehr – auch nicht, wenn weitere Karten darauf landen.
const SEAT_DEG = { me: 180, top: 0, left: -60, right: 60 };
// Eigene Handkarte und 3D-Flug: die Szene liegt hinter der Hand – eine fliegende Karte würde unter den Nachbarkarten
// durchrutschen (wirkt halb durchsichtig). Deshalb übernimmt die Szene erst eine Kartenhöhe über der Hand: beim Ausspielen
// hebt sich die Karte zuerst im Bildschirm heraus, beim Austeilen und Ziehen fällt sie das letzte Stück im Bildschirm an
// ihren Platz und blendet dabei über die Szenen-Karte ein (kein harter Wechsel von Licht und Farbe).
const LIFT = .9;
const above = (r, k = LIFT) => new DOMRect(r.left, r.top - r.height * k, r.width, r.height);
// Karte kommt von oben an ihrem Platz an und rutscht ohne Halt hinein (übernimmt den Schwung der fliegenden Karte)
function dropIn(el, k = LIFT) {
  if (!el) return; el.style.visibility = ""; const up = -el.getBoundingClientRect().height * k;
  el.animate([{ transform: `translateY(${up}px)` }, { transform: "translateY(0)" }], { duration: fx.dur(150), easing: "cubic-bezier(.2,.6,.35,1)", composite: "add" });
}
const DROP = .32;                                                  // gezogene Karten: so weit über ihrem Platz übernimmt die Hand
// Übergabe Hand → Szene: die Handkarte blendet kurz über der schon fliegenden 3D-Karte aus (kein harter Wechsel)
function fadeOut(el) {
  if (!el) return;
  el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: fx.dur(110), easing: "ease-in", fill: "forwards" }).finished
    .then(() => { el.style.visibility = "hidden"; }, () => { el.style.visibility = "hidden"; });
}
function liftOut(el) {
  const up = -el.getBoundingClientRect().height * LIFT;
  return el.animate([{ transform: "translateY(0)" }, { transform: `translateY(${up}px)` }], { duration: fx.dur(90), easing: "ease-out", composite: "add", fill: "forwards" }).finished.catch(() => { });
}
// k: wievielte gelegte Karte (absolut) – je größer der Haufen, desto weiter landen die Karten auseinander und desto
// wilder liegen sie verdreht (der Haufen driftet auseinander). Ohne k: wie früher eng (flacher Tisch).
function discPose(id, k = 0) {
  const from = T?.discFrom.get(id), j1 = (((id * 53) % 23) - 11) / 11, j2 = (((id * 29) % 17) - 8) / 8, j3 = (((id * 37) % 49) - 24) / 24, j4 = (((id * 61 + k * 7) % 31) - 15) / 15;
  const f = 1 + Math.min(2.4, Math.sqrt(k) * .34), wild = Math.min(50, Math.sqrt(k) * 7) * j4;
  if (from == null) return { ox: j1 * .06 * f, oy: j2 * .05 * f, rot: j3 * 20 + wild };
  const a = from * Math.PI / 180;
  let w = from - 180; while (w > 180) w -= 360; while (w <= -180) w += 360;   // Drehung, mit der die Karte genau zum Spieler zeigen würde
  if (w === -180) w = j3 < 0 ? -180 : 180;
  return { ox: (Math.sin(a) * .11 + j1 * .04) * f, oy: (-Math.cos(a) * .08 + j2 * .03) * f, rot: Math.max(-34, Math.min(34, w * .22)) + j3 * 9 + wild };
}
// absolute Nummer einer Karte auf der Ablage (sn.top sind nur die obersten)
const absOf = (sn, id) => (sn.discardN ?? sn.top.length) - sn.top.length + Math.max(0, sn.top.lastIndexOf(id));
// Sprüche & Emojis am Tisch (wie im Original mit 10 s Abklingzeit). Bots reagieren gelegentlich – reine Zierde, ohne Einfluss aufs Spiel.
const EMOTE_CD = 10000;
const PHRASES = ["Gut gespielt!", "Glück gehabt!", "Schnell!", "Danke!", "Uff!", "Haha!", "Oh nein!", "Gleich hab ich dich!"];
const EMOJI = ["😀", "😂", "😮", "😢", "😡", "👍", "🔥", "🙏"];
const BOT_SAY = {
  hit: ["Autsch!", "Na warte!", "Ernsthaft?", "😡", "😢"], caught: ["Mist!", "Oh nein!", "😮", "Vergessen…"],
  catcher: ["Erwischt!", "Hab dich!", "😂"], rage: ["DA!", "Nimm das!", "😤", "Grrr!", "Verdient!"], ragehit: ["Hey!", "Aua!", "Spinnst du?", "😠"], win: ["Gut gespielt!", "Gewonnen!", "🔥", "😀"], challenged: ["Ertappt…", "😮", "Uff!"],
};
const REPLY = { "Gut gespielt!": ["Danke!", "👍", "Du auch!"], "Danke!": ["👍", "Gern!"], "Glück gehabt!": ["Können!", "😂", "Abwarten!"],
  "Schnell!": ["Ich denk noch!", "🙏", "Ja ja…"], "Gleich hab ich dich!": ["Abwarten!", "😂", "Träum weiter!"] };
const GEAR_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#ffc531" stroke="#7a4a00" stroke-width="1.3" stroke-linejoin="round" d="M10.3 2h3.4l.5 2.6 1.6.7 2.2-1.5 2.4 2.4-1.5 2.2.7 1.6 2.6.5v3.4l-2.6.5-.7 1.6 1.5 2.2-2.4 2.4-2.2-1.5-1.6.7-.5 2.6h-3.4l-.5-2.6-1.6-.7-2.2 1.5-2.4-2.4 1.5-2.2-.7-1.6L2 13.7v-3.4l2.6-.5.7-1.6-1.5-2.2 2.4-2.4 2.2 1.5 1.6-.7z"/><circle cx="12" cy="12" r="3.6" fill="#fff6d6" stroke="#7a4a00" stroke-width="1.3"/></svg>`;
const SMILE_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#fff" stroke="#9aa7c4" stroke-width="1.4"/><circle cx="8.6" cy="10" r="1.4" fill="#4a5470"/><circle cx="15.4" cy="10" r="1.4" fill="#4a5470"/><path d="M7.5 14q4.5 4.5 9 0" fill="none" stroke="#4a5470" stroke-width="1.6" stroke-linecap="round"/></svg>`;
const SAY_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/></svg>`;

let T = null;   // aktueller Tisch

// opts: { cfg, seed, title, sub, levels[], names[], restore (Raum-Speicherstand) | resumeLog + clockLeft (ältere Stände), settings,
//         onAction(save) – nach jeder Nachricht des Raums, onEnd(s) – voller Endstand, onInfo(), payout(s) → Abrechnung { gain, delta } je Sitz }
// Der Tisch spielt nicht mehr selbst: Bots, Zeitfenster, Zugzeit und Partie-Uhr führt der Spielraum (engine/room.js) über die
// Verbindung (engine/link.js). Der Tisch kennt nur, was dieser Sitz sehen darf (engine/client.js) – genau wie später online.
export function startTable(opts) {
  stopTable();
  ME = opts.me ?? 0;
  const cfg = { ...opts.cfg, snap: true };
  let restore = opts.restore?.log?.length ? opts.restore : opts.resumeLog?.length ? legacyRestore(cfg, opts) : null;
  // nach dem Neuladen spielst du wieder selbst (wie bisher): Auto-Play und verpasste Züge zurücksetzen
  if (restore?.auto) restore = { ...restore, auto: restore.auto.map((x, q) => q !== ME && x), timeouts: (restore.timeouts || []).map((x, q) => (q === ME ? 0 : x)) };
  // Wartezeiten wie früher am Tisch: mit dem Spieltempo skaliert; Bots denken erst, wenn die Animation fertig ist (link.busy)
  const P = ms => fx.pace(ms);
  const times = { intro: 0, grace: 0, think: [P(500), P(1000)], jumpHuman: [P(1500), P(2700)], jumpBot: [P(300), P(600)], autoDraw: P(900), auto: P(1600) };
  // online (opts.link aus engine/remote.js): der Server führt den Raum, sein Platz ist immer Sitz 0 dieses Tisches – die
  // Plätze sind dafür so gedreht, dass der eigene vorne liegt (seatOf/seatIn in app.js)
  const online = !!opts.link;
  const link = opts.link || localLink({ cfg, seed: opts.seed, seat: ME, turnTime: opts.settings?.turnTime || 0, times, restore, autoDraw: !!opts.settings?.autoDraw });
  const cl = createClient({ cfg });
  T = { link, cl, cfg, online, queue: [], s: null, opts, n: cfg.players.length, gen: 0, timers: [], busy: false, handEls: new Map(), turnTimer: null,
    paused: false, deferred: [], pendingAdvance: false, turnKey: null, turnLeft: 0, turnNew: false, autoplay: false, sayAt: {}, discFrom: new Map(),
    // neue Partie: Raumzeit steht beim Austeilen (Uhr erst ab der Startkarte, Ereignis „start“)
    dealing: !online && !restore, clockLeft: cfg.matchTime ? cfg.matchTime * 1000 : 0, clockOn: false, clockTimer: null };
  if (localStorage.getItem("fk:test") === "1") window.__T = T;   // nur in Tests (Flag fk:test): Tischzustand erreichbar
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
function legacyRestore(cfg, opts) {
  const full = (cfg.matchTime || 0) * 1000, left = full ? Math.max(0, Math.min(full, opts.clockLeft ?? full)) : 0;
  return { log: opts.resumeLog, at: 0, readyAt: 0, clockStart: full && left < full ? left - full : null };
}
// Sitz-Sicht in der Form, die der Tisch vom vollen Spielstand gewohnt ist (fremde Hände: nur Anzahl, Ablage: die obersten Karten)
const facade = v => ({ ...v, cfg: T.cfg, cards: T.cl.cards, discard: v.top });
function syncClock(v, age = 0) {
  if (!T || !T.cfg.matchTime) return;
  if (v.clockLeft != null) T.clockLeft = Math.max(0, v.clockLeft - age);
  T.clockEnd = Date.now() + T.clockLeft;                          // online zählt die Uhr nach der Wanduhr (auch nach dem Hintergrund)
  T.clockOn = !T.dealing && v.discardN > 0;
}
// Raumzeit steht, solange pausiert ist oder noch ausgeteilt wird
function syncLink() { if (!T) return; if (T.paused || T.dealing) T.link.pause(); else T.link.resume(); }
// Nachricht des Raums: neuer Stand + Ereignisse zum Abspielen
function onMsg(m) {
  if (!T) return;
  if (m.t === "say") { if (m.p !== ME) say(m.p, m.text); return; }
  if (m.t === "left") { fx.bubble("Hat verlassen – ein Bot spielt weiter", seatRect(m.p), "gold", 2600); T.opts.levels[m.p] ||= "mittel"; return; }
  if (m.t !== "ev") { if (!T.busy) controls(); return; }            // abgewiesen (z. B. Doppeltipp): Stand bleibt
  // online wartet der Server nicht auf die Animationen: Nachrichten anstellen und der Reihe nach abspielen
  if (T.online) { m.at ??= Date.now(); if (T.busy || T.queue.length) { T.queue.push(m); return; } }
  take(m);
}
function take(m) {
  const ev = T.cl.take(m), v = T.cl.view, age = T.online ? Date.now() - m.at : 0;   // online laufen Uhr und Zugzeit inzwischen weiter
  T.s = facade(v); syncClock(v, age);
  T.turnOn = v.turnLeft != null; T.turnLeft = Math.max(0, (v.turnLeft ?? 0) - age); T.turnNew = true; T.turnAt = Date.now();
  setAutoplay(!!v.auto);
  try { T.opts.onAction?.(T.link.save()); } catch (err) { console.error(err); }
  // nur die Sicht hat sich geändert (z. B. „Selbst spielen“) und es läuft noch eine Animation: nicht abbrechen –
  // der laufende Ablauf zeichnet am Ende ohnehin den neuen Stand
  if (!ev.length && T.busy) return;
  clearTimers(); T.gen++;
  if (!T.paused && ev.length) modal.close();                       // Auswahl-Dialoge schließen, Pause-Dialoge nicht
  run(ev);
}
export const tableSave = () => T?.link.save();
export function stopTable() {
  if (!T) return;
  clearTimers(); T.gen++; clearInterval(T.turnTimer); clearInterval(T.clockTimer); T.link.close(); T.gl?.dispose(); T.handRO?.disconnect(); T = null;
  document.body.classList.remove("tablemode");
  document.getElementById("layer").innerHTML = "";
  document.querySelectorAll("body > .bubble, body > .wave").forEach(el => el.remove());
}
// Pause: solange ein Dialog (Menü, Regeln, Fairness) offen oder die App im Hintergrund ist, ziehen keine Bots und die Zugzeit steht.
// Laufende Timer werden mit ihrer Restzeit angehalten (z. B. das 3-s-Ruf-Fenster) und danach fortgesetzt.
function pause(on) {
  if (!T || T.paused === on) return;
  T.paused = on; syncLink();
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
const PORTRAIT = window.matchMedia?.("(orientation: portrait)");
function autoPause() {
  if (!T) return;
  const want = document.hidden || (!!PORTRAIT?.matches && !document.body.classList.contains("allow-portrait"));
  hold("auto", want);
}
// Pause-Gründe getrennt führen (Menü, hochkant/Hintergrund): erst wenn keiner mehr gilt, läuft die Partie weiter.
// Vorher hob das Schließen des Menüs auch die Hochkant-Pause auf (und Drehen bei offenem Menü die Menü-Pause).
function hold(why, on) {
  if (!T) return;
  T.holds ??= new Set(); if (on) T.holds.add(why); else T.holds.delete(why);
  pause(T.holds.size > 0);
}
document.addEventListener("visibilitychange", () => { autoPause(); if (document.hidden) T?.opts.onSuspend?.(); });
addEventListener("pagehide", () => T?.opts.onSuspend?.());          // Restzeit der Uhr sichern
PORTRAIT?.addEventListener?.("change", autoPause);
addEventListener("resize", () => { cardWC = 0; if (T && !T.busy) renderHand(T.s.hands[ME]); requestAnimationFrame(placeGl); });
export const tableState = () => T?.s;
export const tableClock = () => (T?.cfg.matchTime ? Math.round(T.clockLeft) : undefined);

// ---------- DOM ----------
const $ = sel => document.querySelector(sel);
function seatPos(p) { return POS[T.n][(p - ME + T.n) % T.n]; }    // eigener Platz immer vorne, die anderen reihum
function buildDom() {
  const scr = $("#screen"); scr.className = "full";
  document.body.classList.add("tablemode");
  const { s, opts } = T;
  const seats = s.hands.map((_, p) => p === ME ? "" : `
    <div class="seat pos-${seatPos(p)}" data-seat="${p}">
      <div class="avatar">${faceSvg(opts.faces?.[p] || opts.names[p])}<div class="ring"></div><div class="cnt">0</div><div class="think" aria-hidden="true"><i></i><i></i><i></i></div></div>
      <div class="nm">${opts.levels[p] ? BOT_ICON : ""}<span>${esc(opts.names[p])}</span></div>
      <div class="badge ${isPartner(p) ? "team" : ""}">${isPartner(p) ? "Partner · " : ""}${opts.levels[p] ? "Bot · " + esc(stageName(opts.levels[p])) : "Online"}</div>
      <div class="fan"></div>
    </div>`).join("");
  scr.innerHTML = `<div class="table th-${themeOf()}${glWanted() ? " gl" : ""}${opts.settings?.turnTime ? " timed" : ""}" style="--turn-s:${opts.settings?.turnTime || 10}s"><div class="stage3d" aria-hidden="true"></div>
    <div class="rotate-hint" role="status"><div><svg viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="7" width="19" height="10" rx="2"/><path d="M18.5 11v2"/></svg><p>Bitte dreh dein Gerät quer.<br><small>${T.online ? "Online spielen die anderen weiter – deine Zugzeit läuft." : "Das Spiel ist so lange angehalten."}</small></p></div></div>
    <div class="scene" aria-hidden="true"><i></i><i></i><i></i><i></i></div><div class="felt"></div><div class="tabletop" aria-hidden="true"><i></i></div><div class="tintglow"></div><div class="vig" aria-hidden="true"></div>
    <div class="tbar">
      ${s.cfg.matchTime ? `<div class="clock" id="clock" role="timer" aria-label="Restzeit der Partie"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/></svg><span></span></div>` : ""}
      <span class="grow"></span>
      <button class="icon-btn gear" id="tMenu" aria-label="Menü">${GEAR_ICON}</button>
    </div>
    <div class="arena">
      ${seats}
      <div class="dirring" aria-hidden="true"><svg viewBox="-8 -8 116 116"><g fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"><path d="M58 6.6A44 44 0 0 1 92 38"/><path d="M42 93.4A44 44 0 0 1 8 62"/></g><g fill="currentColor"><path d="M83 38h19L94 54z"/><path d="M-2 62h19L6 46z"/></g></svg></div>
      <div class="turnptr" aria-hidden="true" hidden><i></i></div>
      <div class="floor" aria-hidden="true">${LOGO_SVG(100)}</div>
      <div class="colorring"></div>
      <div class="pile drawpile" id="drawpile" role="button" aria-label="Nachziehstapel"><div class="c">${BACK_SVG}</div><div class="c">${BACK_SVG}</div><div class="c">${BACK_SVG}</div><div class="n"></div></div>
      <div class="mid">
        <div class="pile discard" id="discard"></div>
      </div>
      <div class="colortag" id="colortag"></div>
      <div class="stackbadge" id="stackbadge" hidden></div>
      <div class="extras" id="extras"></div>
      <div id="offer"></div>
    </div>
    <div class="hint" id="hint" aria-live="polite"></div>
    <div class="actions" id="actions"></div>
    <div class="hand" id="hand"><div class="hand-track"></div></div>
    <div class="me-info" id="meinfo"><div class="avatar ${opts.look?.frame && opts.look.frame !== "none" ? "fr fr-" + opts.look.frame : ""}">${faceSvg(opts.faces?.[ME] || opts.names[ME])}<div class="cnt" aria-label="Karten auf deiner Hand">0</div><div class="timer" id="timer" hidden><span></span></div></div><span>${esc(opts.names[ME])}</span></div>
    <div class="mytools"><button class="emo" id="tSay" aria-label="Spruch senden" aria-expanded="false">${SMILE_ICON}</button><div class="mypts" id="mypts" title="Deine Handpunkte – zählen, wenn die Zeit abläuft"></div></div>
    <button class="bigcall" id="bigcall" disabled aria-label="Letzte! rufen"><span>Letzte!</span></button>
    <div class="emotes" id="emotes" hidden role="menu" aria-label="Sprüche"><div class="em-ph">${PHRASES.map(t => `<button role="menuitem" data-say="${esc(t)}">${esc(t)}</button>`).join("")}</div><div class="em-em">${EMOJI.map(t => `<button role="menuitem" data-say="${t}" aria-label="Emoji ${t}">${t}</button>`).join("")}</div></div>
    <button class="autoplay" id="autoplay" hidden><span class="ap-dot"></span>Auto-Play spielt für dich · <b>Selbst spielen</b></button>
  </div>`;
  $("#autoplay").onclick = () => T?.link.send({ t: "self" });
  $("#tSay").onclick = () => toggleEmotes();
  $("#emotes").querySelectorAll("[data-say]").forEach(b => b.onclick = () => sendEmote(b.dataset.say));
  $("#drawpile").onclick = () => tapDraw();
  const hb = $("#hand");
  hb.addEventListener("scroll", handEdges, { passive: true });
  // Karte greifen und werfen: nach oben ziehen löst sie aus der Hand, danach folgt sie dem Finger frei (seitlich wischen
  // scrollt weiter die Hand). Loslassen weit genug oben oder mit Schwung nach oben → sie fliegt von dort auf den Stapel;
  // sonst (oder wenn sie nicht passt) gleitet sie zurück an ihren Platz.
  hb.addEventListener("pointerdown", e => { const c = e.target.closest(".c"); T.drag = c ? { el: c, id: +c.dataset.id, x: e.clientX, y: e.clientY, pid: e.pointerId, live: false, pts: [[e.clientX, e.clientY, e.timeStamp]] } : null; });
  hb.addEventListener("pointermove", e => {
    const d = T?.drag; if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.live) { if (dy > -10 || Math.abs(dy) < Math.abs(dx) * .8) return;
      d.live = true; d.el.classList.add("held"); hb.classList.add("grab"); try { hb.setPointerCapture(d.pid); } catch { } }
    d.pts.push([e.clientX, e.clientY, e.timeStamp]); if (d.pts.length > 6) d.pts.shift();
    const [ox, , ot] = d.pts[0], vx = (e.clientX - ox) / Math.max(8, e.timeStamp - ot);
    d.el.style.translate = `${dx}px ${dy}px`; d.el.style.rotate = `${Math.max(-18, Math.min(18, vx * 9)).toFixed(1)}deg`;
  });
  const settle = el => { el.classList.remove("held"); el.classList.add("back"); el.style.translate = el.style.rotate = "";
    setTimeout(() => el.classList.remove("back"), 260); };
  const dragEnd = e => {
    const d = T?.drag; if (!d) return; T.drag = null;
    if (!d.live) return;
    setTimeout(() => hb.classList.remove("grab"), 300);
    const dy = e.clientY - d.y, [, oy, ot] = d.pts[0], vy = (e.clientY - oy) / Math.max(8, e.timeStamp - ot);
    const st = uiState(), fits = st.play.has(d.id) && !T.busy && !T.paused && !isWild(T.s.cards[d.id]);
    const thrown = e.type === "pointerup" && (dy < -cardW() * 1.1 || (vy < -.45 && dy < -24));
    T.swipeAt = performance.now();
    const q = e.type === "pointerup" ? rageTarget(d, e) : null;
    if (q != null) {                                         // Wutmodus: Wurf ins Gesicht statt auf den Stapel
      T.rageFrom = fx.rectOf(d.el); d.el.classList.remove("held"); d.el.style.visibility = "hidden"; d.el.style.translate = d.el.style.rotate = "";
      return act({ t: "rage", p: ME, q, id: d.id });
    }
    if (thrown && fits) { d.el.classList.remove("held"); tapCard(d.id, true);
      setTimeout(() => { if (d.el.isConnected && d.el.style.visibility !== "hidden") settle(d.el); }, 1500); return; }
    settle(d.el);
    if (thrown) tapCard(d.id, true);                       // Joker: Farbrad öffnet sich; passt nicht: Karte wackelt
  };
  hb.addEventListener("pointerup", dragEnd); hb.addEventListener("pointercancel", dragEnd);
  $(".table").addEventListener("pointerdown", e => { if (T?.sel != null && !e.target.closest("#hand .c")) { T.sel = null; renderHand(T.s.hands[ME]); } });
  // Mausrad scrollt die Hand seitlich (am Rechner)
  hb.addEventListener("wheel", e => { if (!hb.classList.contains("scroll") || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; hb.scrollLeft += e.deltaY; e.preventDefault(); }, { passive: false });
  keyActivate($("#drawpile"));
  $("#tMenu").onclick = () => menu();
  T.glP = initGl();
}
const themeOf = () => THEMES.includes(T.opts.settings?.theme) ? T.opts.settings.theme : THEMES[0];

// ---------- 3D-Tisch (three.js) ----------
// Tisch, Ablage, Ziehstapel, Mitspieler-Karten, Richtungsring und Zeiger zeichnet die Szene. Die HTML-Elemente bleiben
// als unsichtbare Anker (Klickfläche, Ziel der Flüge, Sprechblasen) und werden auf die projizierten Punkte gelegt.
// Ohne WebGL (oder mit localStorage „fk:gl“ = "0") bleibt der flache CSS-Tisch.
// In der Lobby (nichts animiert) die Kartenbilder für den 3D-Tisch vorbereiten – sonst rastert der Tisch sie
// mitten im Spiel und hält dabei kurz an. Bricht ab, sobald ein Tisch aufgeht, und macht beim nächsten Mal weiter.
// Danach den Tisch selbst vorbauen (Kulisse und Matte wie in der nächsten Partie) – er wird geparkt und dort übernommen.
let warming = false, warmed = false;
export function warmCards(look = {}) {
  if (warming || T || !glWanted()) return; warming = true;
  setTimeout(() => import("./scene3d.js").then(async m => {
    if (!warmed) warmed = !!await m.warmFaces(buildDeck("doppel", ["clear"]), () => !!T);
    if (warmed && !T) await m.prebuildScene({ theme: THEMES.includes(look.theme) ? look.theme : THEMES[0], mat: look.mat || "none" });
  }).catch(() => { }).finally(() => { warming = false; }), 1200);
}
function glWanted() {
  try {
    const want = localStorage.getItem("fk:gl");
    if (want === "0") return false;
    const c = document.createElement("canvas"), gl = c.getContext("webgl2") || c.getContext("webgl");
    if (!gl) return false;
    // reine Software-Grafik (kein Grafikchip) wäre zu langsam für die Szene
    const ext = gl.getExtension("WEBGL_debug_renderer_info"), name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return want === "1" || !/swiftshader|llvmpipe|software|basic render/i.test(name);
  } catch { return false; }
}
async function initGl() {
  const t = T, tbl = $(".table");
  if (!tbl?.classList.contains("gl")) return;
  try {
    const m = await import("./scene3d.js");
    if (T !== t) return;
    const S = await m.createScene($(".stage3d"), { theme: themeOf(), mat: T.opts.look?.mat || "none", onSlow: localStorage.getItem("fk:gl") === "1" ? null : () => dropGl(t), onResize: () => requestAnimationFrame(placeGl) });   // erzwungen (Test): nie zurückfallen
    if (T !== t) { S.dispose(); return; }
    t.gl = S; t.glAngle = m.SEAT_ANGLE; t.glSeat = {}; t.glTop = null; t.glDraw = null;
    if (localStorage.getItem("fk:gl") === "1") window.__glS = S;   // nur im erzwungenen 3D-Testbetrieb: Szene für Messungen erreichbar
    if (t.lastSnap) syncGl(t.lastSnap);
    tbl.classList.add("glready");
    const mine = new Set(t.s.hands[ME]);                             // Kartenbilder vorladen, eigene Hand zuerst
    S.preload([...t.s.hands[ME].map(id => t.s.cards[id]), ...t.s.cards.filter((c, id) => !mine.has(id))],
      () => T !== t || t.gl !== S ? null : !t.busy && !t.paused && t.ready && uiState().myTurn);
    // erst fertig melden, wenn die ersten Bilder gezeichnet sind (das erste lädt noch Texturen auf die Grafikkarte)
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
  } catch (err) {
    console.error(err);
    if (T === t) { tbl.classList.remove("gl"); renderSnap(t.lastSnap || t.cl.snap()); }
  }
}
// Zurück zum flachen Tisch (Gerät zu langsam): Szene weg, Anker wieder dem CSS überlassen
function dropGl(t) {
  if (T !== t || !t.gl) return;
  t.gl.dispose(true); t.gl = null;                  // zu langsam: ganz freigeben, nicht parken
  const tbl = $(".table"); tbl?.classList.remove("gl", "glready");
  document.querySelectorAll(".seat").forEach(el => Object.assign(el.style, { left: "", top: "", right: "", transform: "" }));
  const mid = $(".mid"); if (mid) Object.assign(mid.style, { left: "", top: "" });
  const dp = $("#drawpile"); if (dp) Object.assign(dp.style, { left: "", top: "", width: "", height: "" });
  renderSnap(t.lastSnap || t.cl.snap());
}
function syncGl(sn) {
  const S = T?.gl; if (!S) return;
  const { s } = T;
  for (let p = 0; p < T.n; p++) { if (p === ME) continue;
    const pos = seatPos(p), el = $(`.seat[data-seat="${p}"]`);
    const show = isPartner(p) || sn.out[p] || el?.classList.contains("revealed") ? 0 : Math.min(sn.hands[p].length, 12);
    if (T.glSeat[p] !== show) { T.glSeat[p] = show; S.setSeat(pos, T.glAngle[pos] ?? 0, show); }
  }
  const key = sn.top.join(",");
  if (key !== T.glTop) {
    T.glTop = key;
    S.setDiscard(sn.top.map(id => ({ card: s.cards[id], ...discPose(id, absOf(sn, id)) })));
  }
  if (T.glDraw !== sn.drawN) { T.glDraw = sn.drawN; S.setDraw(sn.drawN); }
  S.setRing(sn.top.length > 0);
  S.setDir(sn.dir, sn.top.length ? (PAL[sn.color] || PAL[0]).b : "#ffffff");
  S.setTurn(sn.top.length && !s.finished && !sn.out[sn.cur] ? (sn.cur === ME ? "me" : seatPos(sn.cur)) : null);
  placeGl();
}
// HTML-Anker auf die Szene legen: Avatare an die Plätze, Ablage und Ziehstapel auf die Tischplatte
function placeGl() {
  const S = T?.gl, ar = fx.rectOf($(".arena")); if (!S || !ar) return;
  // erst alles messen, dann alles schreiben (abwechselnd erzwang jedes Messen eine neue Layout-Berechnung)
  const seats = [];
  for (let p = 0; p < T.n; p++) { if (p === ME) continue;
    const el = $(`.seat[data-seat="${p}"]`), av = el?.querySelector(".avatar"); if (!av) continue;
    if (el.style.right !== "auto") Object.assign(el.style, { right: "auto", transform: "none" });
    seats.push({ el, av, pt: S.project(S.seatPoint(seatPos(p))) });
  }
  for (const o of seats) { o.r0 = o.el.getBoundingClientRect(); o.ra = o.av.getBoundingClientRect(); }
  const d = S.discardRect(), q = S.drawRect();
  for (const { el, pt, r0, ra } of seats) {
    const l = (pt.x - ar.left - (ra.left + ra.width / 2 - r0.left)).toFixed(1) + "px", t = (pt.y - ar.top - (ra.top + ra.height / 2 - r0.top)).toFixed(1) + "px";
    if (el.style.left !== l) el.style.left = l; if (el.style.top !== t) el.style.top = t;
  }
  const mid = $(".mid");
  if (mid) { mid.style.left = (d.left + d.width / 2 - ar.left).toFixed(1) + "px"; mid.style.top = (d.top + d.height / 2 - ar.top).toFixed(1) + "px"; }
  const dp = $("#drawpile");
  if (dp) Object.assign(dp.style, { left: (q.left - ar.left).toFixed(1) + "px", top: (q.top - ar.top).toFixed(1) + "px", width: q.width.toFixed(1) + "px", height: q.height.toFixed(1) + "px" });
}
// Ziel eines Flugs auf die Ablage: die oberste Karte in der Szene (sonst die CSS-Ablage)
// Flacher Tisch: genau auf den späteren Platz der Karte (Versatz wie in renderSnap, Höhe in der gekippten Mitte gestaucht)
const discTarget = id => { const r = T?.gl?.discardRect(); if (r) return fx.centerRect(r, r.w, r.w * 1.5);
  const c = cardRectAt(fx.rectOf($("#discard")), DK()); if (!c || id == null) return c;
  const { ox, oy } = discPose(id); return new DOMRect(c.left + ox * c.width, c.top + oy * c.height * (LAND?.matches ? .7 : 1), c.width, c.height); };
// Tastatur: Enter/Leertaste lösen „Klick“ aus (für role=button)
function keyActivate(el) { el.tabIndex = 0; el.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); el.click(); } }; }
const esc = t => String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const isPartner = p => !!T.s.cfg.teams && p !== ME && team(T.s, p) === team(T.s, ME);
const seatEl = p => p === ME ? $("#meinfo .avatar") : $(`.seat[data-seat="${p}"] .avatar`);
const seatRect = p => fx.rectOf(seatEl(p));
// Letzte Karte schlägt ein: Beben, Blitz, mehrere Druckwellen, Funkenregen und Konfetti von der Ablage
// Unterklänge fürs Legen: Kartenart, dann „eigene Karte“; Strafkarten nach Stufe (+2 … +12 und mehr)
const cardSub = (id, p) => ({ p, sub: [T?.s.cards[id]?.k, p === ME ? "me" : null] });
const hitStep = n => String(n <= 2 ? 2 : n <= 4 ? 4 : n <= 6 ? 6 : n <= 8 ? 8 : n <= 10 ? 10 : 12);
function slam(id, i, p, k = 0) {
  const c = T.s.cards[id], col = isWild(c) ? "#ffc23d" : (PAL[c.c] || PAL[0]).b, r = fx.rectOf($("#discard"));
  T.slammed = true; snd("boom", { p, sub: "last" }); snd("card", cardSub(id, p));
  if (T.gl) T.gl.quake(.16, 850); else fx.quake($(".table"), 9, 650);   // allerletzte Karte: der Tisch bebt
  fx.pulse(seatEl(p), 1.2);
  fx.burst(r, col, 28, 2.6); fx.burst(r, "#ffc23d", 20, 1.8); fx.ring(col, r, { size: 4, ms: 800, flat: true }); fx.wave(col, r); fx.edgeFlash("#ffd34d", 900, .7);
  if (r) fx.confetti({ n: 90, x: r.left + r.width / 2, y: r.top + r.height / 2 });
  if (T.gl) { T.gl.ripple(col, { ...discPose(id, k), i }); T.gl.flash(900, .7); T.gl.shock(col, { size: 14, ms: 900 }); T.gl.shock("#ffc23d", { size: 10, ms: 800, delay: 120 }); T.gl.shock("#ffffff", { size: 6, ms: 650, delay: 240 }); }
}
// „Letzte!“ wie im Original groß: Ruf springt in der Tischmitte auf und fliegt zum Rufer, dort Funken und Ring
function callFx(p) {
  const r = seatRect(p), mid = fx.rectOf($("#discard"));
  snd(p === ME ? "callme" : "last", { p }); fx.pulse(seatEl(p), 1.25);   // dein Ruf: Tippen auf „Letzte!“ (einmal; Standard wie „Letzte!“)
  fx.stamp(`<b>Letzte!</b>`, mid || r, { cls: "call", size: p === ME ? 190 : 150, spin: 20, to: r, ms: 1150 });
  setTimeout(() => { if (!T) return; fx.burst(r, "#ffc23d", 18, 1.6); fx.burst(r, "#ff4d5e", 10, 1.2); fx.ring("#ffd34d", r, { size: 2.4, ms: 600 }); }, fx.dur(700));
}
// Platz kurz grau und durchgestrichen (wurde übersprungen)
function block(p, ms = 1200) { const el = seatEl(p); if (!el) return; el.classList.add("blocked"); setTimeout(() => el.classList.remove("blocked"), fx.dur(ms)); }
// Kartenbreite hängt nur an der Fenstergröße (CSS --cw): einmal je Größe messen – nach DOM-Änderungen erzwänge jedes Messen ein Layout
let cardWC = 0;                                                     // Rücksetzen im resize-Handler oben (läuft vor dem Neuzeichnen der Hand)
const cardW = () => cardWC || (cardWC = ($("#discard")?.offsetWidth || 0) / 1.15) || 62;
const DK = () => (LAND?.matches ? 1.3 : 1) * 1.15;                 // Ablage-Größe: quer liegt die Mitte vergrößert auf dem Tisch (.mid scale)
const cardRectAt = (r, k = 1) => r && fx.centerRect(r, cardW() * k, cardW() * 1.5 * k);
const faceHtml = id => cardSvg(T.s.cards[id]);

// ---------- Darstellung eines Zwischenstands ----------
function renderSnap(sn) {
  if (!T) return;
  const { s } = T;
  T.lastSnap = sn;
  for (let p = 0; p < T.n; p++) { if (p === ME) continue;
    const el = $(`.seat[data-seat="${p}"]`); if (!el) continue;
    const k = sn.hands[p].length;
    el.classList.toggle("out", sn.out[p]);
    el.classList.toggle("turn", sn.cur === p && !s.finished && !T.dealing);
    const cnt = el.querySelector(".cnt");
    if (cnt.textContent !== String(k)) { const grew = +cnt.textContent < k; cnt.textContent = k; if (T.ready) fx.pulse(cnt, grew ? 1.35 : 1.2); }
    cnt.classList.toggle("one", k === 1);
    // Partner (Teams): Karten liegen offen, wie für das gegnerische Team auch
    const partner = isPartner(p), ids = partner ? sortHand(sn.hands[p]) : null;
    el.classList.toggle("partner", partner);
    const fan = el.querySelector(".fan"), show = Math.min(k, partner ? 14 : 10), added = [];
    while (fan.childElementCount < show) { const c = document.createElement("i"); c.innerHTML = BACK_SVG; fan.appendChild(c); added.push(c); }
    while (fan.childElementCount > show) fan.lastElementChild.remove();
    const spread = show > 1 ? Math.min(partner ? 8 : 10, (partner ? 56 : 64) / (show - 1)) : 0;
    const side = !partner && LAND?.matches ? (el.classList.contains("pos-left") ? -1 : el.classList.contains("pos-right") ? 1 : 0) : 0;
    const len = Math.min(1, (show - 1) / 7) * (side ? .62 : 1);    // wenige Karten → kürzeres Band; seitlich nie bis vor zur Hand
    const rstep = show > 1 ? Math.min(30, 170 / (show - 1)) : 0;   // Reihe gegenüber: mehr Karten rücken enger zusammen
    const row = !side && !partner && LAND?.matches;                // quer gegenüber: gerade Reihe
    [...fan.children].forEach((c, i) => {
      const t = show > 1 ? i / (show - 1) * len : 0;
      // seitlich wie im Original: jede Karte ein schräges Parallelogramm (Längskanten 15° zur Mitte geneigt,
      // Oberkante steigt zur Mitte an, Breite ×0,6); die Reihe läuft lang von hinten innen nach vorn außen,
      // vordere Karten etwas größer; links liegen die hinteren Karten oben
      c.style.transformOrigin = row ? "50% 100%" : "";
      c.style.zIndex = side < 0 ? show - i : "";
      c.style.transform = side ? `translate(${(side * (t * 200 - 110)).toFixed(1)}%, ${(t * 160).toFixed(1)}%) matrix(0.548, ${(side * 0.244).toFixed(3)}, ${(side * 0.259).toFixed(3)}, 0.966, 0, 0) scale(${(1.25 + t * 0.4).toFixed(3)})`
        : row ? `translateX(${((i - (show - 1) / 2) * rstep).toFixed(1)}%) rotate(${((i - (show - 1) / 2) * 1.2).toFixed(1)}deg)`
        : `rotate(${((i - (show - 1) / 2) * spread).toFixed(1)}deg)`;
      if (partner && c.dataset.id !== String(ids[i])) { c.dataset.id = ids[i]; c.innerHTML = faceHtml(ids[i]); }
    });
    if (partner) { fan.setAttribute("role", "img"); fan.setAttribute("aria-label", `Karten von ${T.opts.names[p]}: ` + ids.map(id => cardLabel(T.s.cards[id])).join(", ")); }
    if (T.ready) added.forEach(fx.popIn);
  }
  $("#meinfo").classList.toggle("turn", sn.cur === ME && !s.finished && !T.dealing);   // beim Austeilen ist noch niemand dran
  const mc = $("#meinfo .cnt"), mk = sn.hands[ME].length;
  if (mc.textContent !== String(mk)) { const grew = +mc.textContent < mk; mc.textContent = mk; if (T.ready) fx.pulse(mc, grew ? 1.35 : 1.2); }
  mc.classList.toggle("one", mk === 1); mc.setAttribute("aria-label", `${mk} Karte${mk === 1 ? "" : "n"} auf deiner Hand`);
  const pts = sn.hands[ME].reduce((a, id) => a + cardPoints(s.cards[id]), 0), mp = $("#mypts");
  if (mp.dataset.v !== String(pts)) { mp.dataset.v = pts; mp.innerHTML = `<b>${pts}</b> Pkt`; mp.setAttribute("aria-label", `Deine Handpunkte: ${pts}`); }
  // Ablage: die obersten Karten leicht verdreht
  // Ablage, Farbschild und Extras nur bei echter Änderung neu bauen: jedes Neusetzen (große SVGs) kostet eine Stilberechnung
  // der ganzen Seite, die die folgenden Messungen (Hand, 3D-Anker) sonst sofort erzwingen – das waren die Hänger nach jedem Zug
  const d = $("#discard"), top6 = sn.top.slice(-6), dk = top6.join(",");          // flacher Tisch: nur die obersten 6
  if (d.dataset.k !== dk) d.dataset.k = dk, d.innerHTML = top6.map((id, i) => { const last = i === top6.length - 1, { ox, oy, rot } = discPose(id);
    return `<div class="c" style="transform:translate(${(ox * 100).toFixed(1)}%,${(oy * 100).toFixed(1)}%) rotate(${rot.toFixed(1)}deg)${last ? "" : ";filter:brightness(.88)"}">${faceHtml(id)}</div>`; }).join("");
  const dp = $("#drawpile"); dp.querySelector(".n").textContent = sn.drawN;
  dp.style.setProperty("--th", Math.max(2, Math.min(16, Math.round(sn.drawN / 6))) + "px");   // Stapelhöhe im 3D-Block
  dp.style.opacity = sn.drawN ? 1 : 0.35;
  const col = PAL[sn.color] || PAL[0];
  $(".colorring").style.setProperty("--cc", col.b);
  $(".table").style.setProperty("--tint", sn.top.length ? col.b : "#ffffff");
  $(".colorring").hidden = !sn.top.length;
  const ct = $("#colortag"); ct.hidden = !sn.top.length || !isWild(s.cards[sn.top[sn.top.length - 1]]);
  if (ct.dataset.c !== String(sn.color)) ct.dataset.c = sn.color, ct.innerHTML = `${shapeSvg(sn.color, 9, `transform="translate(12 12)" fill="${col.b}"`).replace("<g", `<svg viewBox="0 0 24 24"><g`)}</svg>${COLOR_NAMES[sn.color]}`;
  $(".dirring").classList.toggle("ccw", sn.dir < 0);
  turnPointer(sn);
  // +-Stapel: die Zahl wird mit jeder draufgelegten Zieh-Karte größer (bis etwa doppelt so groß)
  const sb = $("#stackbadge"); sb.hidden = !sn.stack; sb.textContent = "+" + sn.stack; sb.style.setProperty("--grow", (1 + Math.min(16, sn.stack || 0) * .028).toFixed(3));
  const ex = [];
  if (sn.trick) ex.push(`<span>Falle ×${sn.trick}</span>`);
  if (sn.fuses.length) ex.push(`<span>Zündschnur ${sn.fuses.map(f => "💣" + f).join(" ")}</span>`);
  if (sn.countdown != null) ex.push(`<span>Countdown ${sn.countdown}</span>`);
  const exh = ex.join(""), exEl = $("#extras"); if (exEl.dataset.h !== exh) { exEl.dataset.h = exh; exEl.innerHTML = exh; }
  renderHand(sn.hands[ME]);
  syncGl(sn);
}

// Zeiger auf dem (flach liegenden) Ring zeigt auf den, der dran ist (kürzester Drehweg)
function turnPointer(sn) {
  const ptr = $(".turnptr"); if (!ptr) return;
  if (T.gl) { ptr.hidden = true; return; }                       // 3D-Tisch hat einen eigenen Zeiger – hier nichts messen (erzwänge Layout)
  const ar = fx.rectOf($(".arena")); if (!ar) return;
  const rr = fx.rectOf($(".dirring")), tr = seatRect(sn.cur);
  if (!rr || !tr || !sn.top.length || T.s.finished || sn.out[sn.cur]) { ptr.hidden = true; return; }
  const cx = rr.left + rr.width / 2, cy = rr.top + rr.height / 2, rx = rr.width * 0.43, ry = rr.height * 0.43;
  const dx = tr.left + tr.width / 2 - cx, dy = tr.top + tr.height / 2 - cy;
  const th = Math.atan2(dy / ry, dx / rx);                         // Punkt auf der Ellipse in Richtung des Spielers
  let a = Math.atan2(dy, dx) * 180 / Math.PI;
  const prev = T.ptrAng ?? a; while (a - prev > 180) a -= 360; while (a - prev < -180) a += 360; T.ptrAng = a;
  ptr.style.left = (cx - ar.left + rx * Math.cos(th)).toFixed(1) + "px"; ptr.style.top = (cy - ar.top + ry * Math.sin(th)).toFixed(1) + "px";
  ptr.style.setProperty("--ang", a.toFixed(1) + "deg");
  ptr.hidden = false;
}

function sortHand(ids) {
  const c = id => T.s.cards[id];
  return [...ids].sort((a, b) => { const x = c(a), y = c(b);
    return (isWild(x) - isWild(y)) || (x.c - y.c) || (kindOrder.indexOf(x.k) - kindOrder.indexOf(y.k)) || (x.v - y.v) || (a - b); });
}
function renderHand(ids) {
  const box = $("#hand"); if (!box) return;
  const sorted = sortHand(ids);
  const keep = new Set(sorted);
  for (const [id, el] of T.handEls) if (!keep.has(id)) { el.remove(); T.handEls.delete(id); }
  if (!T.handRO) {                                                // Breite der Hand: gemessen, wenn der Browser ohnehin neu gelegt hat
    T.handRO = new ResizeObserver(() => { const w = box.clientWidth; if (T && w !== T.handW) { T.handW = w; if (!T.busy) renderHand(T.s.hands[ME]); } });
    T.handRO.observe(box);
  }
  const W = T.handW ??= box.clientWidth, cw = cardW() * HAND_K, n = sorted.length, pad = 8 + cw * 0.28;   // äußere Karten sind gedreht und ragen über
  // Karten rücken enger zusammen, statt aus dem Bild zu laufen; erst unter 0,2 Kartenbreite (Ecke mit dem Wert gerade noch frei) scrollt die Hand
  const fit = n > 1 ? (W - 2 * pad - cw) / (n - 1) : 0, minGap = Math.max(12, cw * 0.2);
  const scroll = n > 1 && fit < minGap;
  const gap = n > 1 ? (scroll ? minGap : Math.min(cw * 0.5, fit)) : 0;
  T.crowded = n > 1 && gap < cw * 0.3;                             // so schmal, dass man sich leicht vertippt: dann erst anheben
  const x0 = scroll ? 12 : (W - (cw + gap * (n - 1))) / 2;
  box.classList.toggle("scroll", scroll);
  box.querySelector(".hand-track").style.width = scroll ? `${Math.ceil(x0 * 2 + cw + gap * (n - 1))}px` : "";
  if (!scroll) box.scrollLeft = 0;
  handEdges(); placeCall(box, scroll ? W : x0 + cw + gap * Math.max(0, n - 1));
  const st = uiState();
  if (T.sel != null && !st.play.has(T.sel)) T.sel = null;
  const ch = cw * 1.5;
  sorted.forEach((id, i) => {
    let el = T.handEls.get(id);
    if (!el) { el = document.createElement("div"); el.className = "c"; el.innerHTML = faceHtml(id); el.dataset.id = id; el.onclick = () => tapCard(id); el.setAttribute("role", "button"); el.setAttribute("aria-label", cardLabel(T.s.cards[id])); keyActivate(el); box.appendChild(el); T.handEls.set(id, el); }
    const a = 0;                                                 // Hand liegt gerade wie im Original, ohne Fächer
    el.dataset.x = Math.round(x0 + i * gap);
    const sel = T.sel === id, lift = sel ? -ch * 0.3 : st.play.has(id) ? -14 : 0;
    el.style.zIndex = sel ? n + 5 : i + 1;
    el.style.transform = `translate(${x0 + i * gap}px, ${lift + a}px) scale(${sel ? 1.08 : 1})`;
    el.classList.toggle("sel", sel);
    el.classList.toggle("dim", st.myTurn && !st.play.has(id) && !st.jump.has(id));
    el.classList.toggle("jump", st.jump.has(id));
    el.classList.toggle("ok", st.play.has(id));
    el.setAttribute("aria-label", cardLabel(T.s.cards[id]) + (sel ? ", angehoben – nochmal tippen zum Spielen" : st.play.has(id) ? ", spielbar" : st.jump.has(id) ? ", reinwerfen möglich" : ""));
  });
}

// „Letzte!“-Knopf wie im Original nah an der Hand: direkt rechts neben der letzten Karte (mit wenigen Karten also nahe der Mitte),
// nie über den Karten und nie aus dem Bild. Nur, wenn die Hand unten frei liegt (Querformat).
function placeCall(box, right) {
  const bc = $("#bigcall"), par = bc?.offsetParent; if (!bc || !par) return;
  if (getComputedStyle(box).position !== "absolute") { bc.classList.remove("near"); return; }
  const pr = par.getBoundingClientRect(), br = box.getBoundingClientRect(), w = bc.offsetWidth, corner = pr.width - 12 - safeRight() - w;
  const x = Math.min(corner - Math.max(0, w * .17 - 10), Math.max(br.left - pr.left + right + 14 + w * .17, pr.width * .5));
  bc.style.setProperty("--callx", `${Math.round(x)}px`); bc.classList.add("near");
}
// rechter Sicherheitsabstand (Notch/abgerundete Ecke) in Pixeln
let safeEl = null;
function safeRight() {
  if (!safeEl) { safeEl = document.createElement("i"); safeEl.setAttribute("aria-hidden", "true"); safeEl.style.cssText = "position:fixed;left:0;top:0;height:0;visibility:hidden;pointer-events:none;width:env(safe-area-inset-right,0px)"; document.body.appendChild(safeEl); }
  return safeEl.offsetWidth;
}
// Wischbare Hand: Ränder blenden aus, wo noch Karten folgen
function handEdges() {
  const box = $("#hand"); if (!box) return;
  const on = box.classList.contains("scroll");
  box.classList.toggle("more-l", on && box.scrollLeft > 4);
  box.classList.toggle("more-r", on && box.scrollLeft + box.clientWidth < box.scrollWidth - 4);
}
// Erste spielbare Karte ins Bild holen, falls sie außerhalb liegt
function showPlayable() {
  const box = $("#hand"); if (!box?.classList.contains("scroll")) return;
  const xs = [...box.querySelectorAll(".c.ok")].map(el => +el.dataset.x);
  if (!xs.length) return;
  const cw = cardW() * HAND_K, l = box.scrollLeft, r = l + box.clientWidth;
  if (xs.some(x => x >= l && x + cw * .42 <= r)) return;
  box.scrollTo({ left: Math.max(0, xs[0] - box.clientWidth / 3), behavior: fx.dur(300) > 1 ? "smooth" : "auto" });
}
// Was darf der Mensch gerade? (nur im Ruhezustand)
function uiState() {
  const out = { play: new Set(), jump: new Set(), myTurn: false, acts: [] };
  if (!T || T.busy || T.s.finished) return out;
  const L = T.cl.legal;
  out.acts = L;
  const pd = T.s.pend;
  out.myTurn = (pd ? pd.p === ME : T.s.cur === ME) && !T.s.lastOpen;
  for (const a of L) { if (a.t === "play" && out.myTurn) out.play.add(a.id); if (a.t === "jump") out.jump.add(a.id); }
  return out;
}

// ---------- Steuerung ----------
function clearTimers() { if (!T) return; $("#meinfo")?.classList.remove("hurry"); T.timers.forEach(j => clearTimeout(j.id)); T.timers = []; T.deferred = []; clearInterval(T.turnTimer); T.turnTimer = null; const tm = $("#timer"); if (tm) tm.hidden = true; }
// Zeitgesteuerte Aufrufe gehören genau zu diesem Tisch und dieser Generation; während der Pause werden sie zurückgestellt
function later(ms, f) {
  const t = T, g = t.gen, job = { at: Date.now() + ms, left: ms, f, g, id: 0 };
  if (t.paused) { t.deferred.push(job); return; }
  job.id = setTimeout(() => { t.timers = t.timers.filter(j => j !== job); if (T !== t || t.gen !== g) return; if (t.paused) t.deferred.push({ ...job, left: 0 }); else f(); }, ms);
  t.timers.push(job);
}
const think = (base = 1) => fx.pace((500 + Math.random() * 500) * base);

// Eigener Zug: an den Raum schicken; die Antwort (Ereignisse + neue Sicht) kommt über onMsg zurück
function act(a) {
  if (!T || T.s.finished && a.t !== "resign") return;
  if (T.busy && a.t === "pick") return;                          // Doppeltipp auf Angebotskarten
  const { p, ...rest } = a;
  if (T.link.send(rest) === false && T.online) fx.bubble("Keine Verbindung – gleich nochmal", seatRect(ME), "red", 1600);
}
async function run(ev) {
  const t = T, g = t.gen;
  t.busy = true; t.link.busy(true); controls();
  for (const e of ev) {
    while (t.paused && T === t && t.gen === g) await new Promise(r => setTimeout(r, 200));   // Pause: nach dem laufenden Ereignis stehen bleiben
    if (T !== t || t.gen !== g) return; try { await animate(e); } catch (err) { console.error(err); } }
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

function advance() {
  if (!T) return;
  const { s } = T;
  controls();
  if (T.paused) { T.pendingAdvance = true; return; }
  if (s.finished) { later(fx.pace(900), () => T.opts.onEnd(full())); return; }
  if (s.lastOpen) return;                                         // „Letzte!“-Fenster: Rufen/Erwischen über den Knopf, Ablauf im Raum
  const actor = s.pend ? s.pend.p : s.cur;
  if (actor === ME) return humanTurn();
  botRing(actor, `${s.turn}:${actor}`);
}
// voller Stand nach dem Ende (Abrechnung); vorher nur die eigene Sicht
const full = () => T.link.final() || T.s;

// Zugzeit-Ring am Bot: startet mit jedem neuen Zug von vorn (auch wenn derselbe Bot gleich wieder dran ist)
function botRing(p, key) {
  const tb = $(".table"), r = $(`.seat[data-seat="${p}"] .ring`); if (!tb?.classList.contains("timed") || !r || T.ringKey === key) return;
  T.ringKey = key; const tt = T.opts.settings?.turnTime || 10;
  tb.style.setProperty("--turn-s", `${finalMinute() ? Math.min(6, tt) : tt}s`);
  r.style.animation = "none"; void r.offsetWidth; r.style.animation = "";
}

function humanTurn() {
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
const mtime = () => (T?.turnOn && !T.autoplay ? ` <span class="mtime${T.turnLeft <= 3000 ? " low" : ""}">${Math.ceil(T.turnLeft / 1000)} s</span>` : "");
function turnClock(s) {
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
function setAutoplay(on) {
  if (!T || T.autoplay === on) return;
  T.autoplay = on;
  $("#autoplay").hidden = !on;
  if (!on) T.turnKey = null;                                       // zurück am Zug: wie ein frischer Zug zeigen
}

// ---------- Sprüche ----------
function toggleEmotes(force) {
  const el = $("#emotes"), btn = $("#tSay"); if (!el) return;
  const open = force ?? el.hidden;
  if (open && btn.classList.contains("cd")) return;
  el.hidden = !open; btn.setAttribute("aria-expanded", String(open));
  if (open) setTimeout(() => document.addEventListener("pointerdown", function off(e) { if (!el.contains(e.target) && e.target.closest("#tSay") == null) toggleEmotes(false); if (el.hidden) document.removeEventListener("pointerdown", off); }), 0);
}
function sendEmote(text) {
  if (!T) return;
  toggleEmotes(false);
  say(ME, text);
  if (T.online) T.link.say?.(text);
  const btn = $("#tSay"); btn.classList.add("cd"); btn.disabled = true;
  const t = T; setTimeout(() => { if (T === t) { btn.classList.remove("cd"); btn.disabled = false; } }, EMOTE_CD);
  // Ein Bot antwortet manchmal
  const bots = T.online ? [] : [...Array(T.n).keys()].filter(q => q !== ME && !T.s.out[q]);
  if (bots.length && Math.random() < 0.45) {
    const q = bots[Math.floor(Math.random() * bots.length)];
    const opts = REPLY[text] || (EMOJI.includes(text) ? [text, "😀", "👍"] : ["Haha!", "😀", "👍", "Abwarten!"]);
    setTimeout(() => botSay(q, opts, 1), 900 + Math.random() * 1300);
  }
}
// Sprechblase über einem Platz
function say(p, text) {
  if (!T) return;
  const r = seatRect(p); if (!r) return;
  T.sayAt[p] = Date.now(); snd("say", { p, sub: p === ME ? "me" : null });
  fx.bubble(text, new DOMRect(r.left, r.top - r.height * 0.75, r.width, r.height), "say", 2200);
}
// Bot-Spruch: nur wenn eingeschaltet, mit Wahrscheinlichkeit und eigener Abklingzeit
// Wutmodus: sehr schneller Wurf, deutlich am Stapel vorbei und genau auf ein Gesicht gezielt → Ziel-Platz, sonst null
function rageTarget(d, e) {
  const s = T.s;
  if (s.cfg.rage === false || s.cur !== ME || s.pend || T.busy || T.paused || s.finished) return null;
  const [ox, oy, ot] = d.pts[0], mx = e.clientX - ox, my = e.clientY - oy, v = Math.hypot(mx, my) / Math.max(8, e.timeStamp - ot);
  if (v < (window.__rageV || 1.5) || Math.hypot(e.clientX - d.x, e.clientY - d.y) < 110) return null;   // __rageV: nur für Tests (langsamer Testbrowser)
  const dir = Math.atan2(my, mx), off = r => { const a = Math.atan2(r.top + r.height / 2 - e.clientY, r.left + r.width / 2 - e.clientX) - dir; return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); };
  const pile = fx.rectOf($("#discard")); if (pile && off(pile) < .35) return null;          // Richtung Stapel: normaler Wurf
  let best = null, bestOff = .4;
  for (let q = 0; q < T.n; q++) { if (q === ME || s.out[q]) continue; const r = seatRect(q); if (!r) continue; const o = off(r); if (o < bestOff) { best = q; bestOff = o; } }
  return best;
}
// Wurf ins Gesicht: Karte fliegt wirbelnd zum Ziel, prallt ab und kommt zurück; Ziel erschrickt, Werfer bekommt 2 Strafkarten
async function rageFx(e) {
  const t = T, ce = e.p === ME ? t.handEls.get(e.id) : null;
  const src = e.p === ME ? (t.rageFrom || fx.rectOf(ce)) : cardRectAt(seatRect(e.p), 0.5); t.rageFrom = null;
  const tr = seatRect(e.q); if (!src || !tr) return;
  const w = src.width * .85, h = src.height * .85, face = { left: tr.left + tr.width / 2 - w / 2, top: tr.top + tr.height / 2 - h / 2, width: w, height: h };
  if (ce) ce.style.visibility = "hidden";
  if (e.p !== ME) botSay(e.p, BOT_SAY.rage, .8);
  snd("rage", { p: e.p });
  await fx.fly(faceHtml(e.id), src, face, { ms: fx.pace(330), rot: 720, arc: -20, pop: 1.25 });
  if (T !== t) return;
  snd("boom", { p: e.q, sub: "rage" }); fx.burst(tr, "#ff5a3d", 16, 1.6); fx.ring("#ff8a3d", tr, { size: 2.2, ms: 480 }); fx.shake(seatEl(e.q)); react(e.q, "ouch", 2000);
  fx.bubble("Autsch!", tr, "red", 1200); if (e.q === ME) fx.edgeFlash("#ff4a1a", 700, .85); else botSay(e.q, BOT_SAY.ragehit, .6);
  const back = ce && ce.isConnected ? fx.rectOf(ce) : cardRectAt(seatRect(e.p), 0.5);
  await fx.fly(faceHtml(e.id), face, back, { ms: fx.pace(420), rot: -540, arc: -70, pop: 1.1 });
  if (ce) ce.style.visibility = "";
  if (T !== t) return;
  fx.bubble("Wurf! +2 Strafe", seatRect(e.p), "red", 1400);
}
// Gesicht reagiert kurz: "ouch" (Schreck) oder "joy" (Freude)
function react(p, kind, ms = 1700) {
  const el = seatEl(p); if (!el) return;
  el.classList.remove("ouch", "joy"); el.classList.add(kind);
  clearTimeout(el._react); el._react = setTimeout(() => el.classList.remove(kind), ms);
}
// Blinzeln: alle paar Sekunden ein zufälliges Gesicht, sehr kurz – ohne Dauer-Animation (kostet zwischendurch nichts)
function blinkLoop(t) {
  if (!T || T !== t) return;
  t.blinking = true;
  const all = [...document.querySelectorAll(".table .avatar")].filter(a => !a.classList.contains("ouch"));
  const el = all[Math.floor(Math.random() * all.length)];
  if (el && !fx.reduced()) { el.classList.add("blink"); setTimeout(() => el.classList.remove("blink"), 140); }
  setTimeout(() => blinkLoop(t), 700 + Math.random() * 1600);
}
function botSay(p, list, prob = 0.35) {
  if (!T || p === ME || !T.opts.levels[p] || T.s.out[p] || T.opts.settings?.chat === false) return;
  if (Date.now() - (T.sayAt[p] || 0) < EMOTE_CD || Math.random() >= prob) return;
  say(p, list[Math.floor(Math.random() * list.length)]);
}

// ---------- Partie-Uhr ----------
const finalMinute = () => !!T?.s.cfg.matchTime && T.clockLeft <= 60000;
function startClock() {
  let last = Date.now(), lastSec = -1;
  renderClock();
  T.clockTimer = setInterval(() => {
    // höchstens ein kurzer Schritt: im Hintergrund friert das Handy den Takt ein – beim Zurückkommen zählt die Zeit
    // weg sonst auf einen Schlag mit ab, auch wenn die Partie pausiert war
    const now = Date.now(), dt = Math.min(500, now - last); last = now;
    if (!T || !T.clockOn || (T.paused && !T.online) || T.s.finished || !T.clockLeft) return;
    const before = T.clockLeft;
    T.clockLeft = T.online ? Math.max(0, T.clockEnd - now) : Math.max(0, T.clockLeft - dt);
    renderClock();
    if (before > 60000 && T.clockLeft <= 60000 && T.s.cfg.matchTime > 60) { fx.bubble("Letzte Minute!", fx.rectOf($("#clock")), "red", 1600); snd("minute"); }
    const sec = Math.ceil(T.clockLeft / 1000);
    if (sec <= 10 && sec !== lastSec && sec > 0) { snd("clock", { sub: "match" }); fx.stamp(`<span class="num">${sec}</span>`, fx.rectOf($("#discard")), { cls: "ghost" + (sec <= 3 ? " red" : ""), size: sec <= 3 ? 150 : 120, ms: 900 }); }
    lastSec = sec;
  }, 250);
}
function renderClock() {
  const el = $("#clock"); if (!el) return;
  const sec = Math.ceil(T.clockLeft / 1000), txt = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
  const sp = el.querySelector("span"); if (sp.textContent !== txt) sp.textContent = txt;
  el.classList.toggle("low", sec <= 60); el.classList.toggle("crit", sec <= 10);
  el.setAttribute("aria-label", `Restzeit der Partie: ${txt}`);
}

// ---------- Eingaben ----------
function tapCard(id, swipe = false) {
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
function tapDraw() {
  if (!T || T.busy || T.paused) return;
  const st = uiState();
  if (!st.myTurn || !st.acts.some(a => a.t === "draw")) return;
  act({ t: "draw", p: ME });
}
function controls() {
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
      h = `+${pd.amount} auf dich – ` + [st.play.size && (s.cfg.rules?.stack ? "weitergeben" : "kontern"), "ziehen", pd.canChallenge && "prüfen"].filter(Boolean).join(" oder ");
      b.push(`<button class="btn red" data-a="draw">+${pd.amount} ziehen</button>`);
      if (pd.canChallenge) b.push(`<button class="btn gold" data-a="challenge">Prüfen</button>`);
    } else if (!pd) h = st.play.size ? "Du bist dran" : "Nichts passt – Stapel antippen";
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
const colorAdj = c => c >= 0 && c < 4 ? `<b class="cname" style="--cc:${PAL[c].b}">${COLOR_NAMES[c].toLowerCase()}e</b>` : "passende";
function challengeAsk(pd, key) {
  const { s } = T, st = uiState(), off = pd.from ?? s.stack?.from, nm = esc(T.opts.names[off] ?? "?");
  const top = s.discard[s.discard.length - 1];
  const sh = modal.open(`<div class="chal"><div class="chal-card">${faceHtml(top)}</div><div>
    <h2>+4 von ${nm}${mtime()}</h2>
    <p>Glaubst du, ${nm} hatte noch eine ${colorAdj(pd.prevColor)} Karte?</p>
    <p class="chal-note">Ein +4 darf man nur legen, wenn man keine Karte der Farbe hat, die vorher lag.</p></div></div>
    <div class="chal-btns">
      <button class="btn green" data-ch="yes">Ja, prüfen<small>Treffer: ${nm} zieht 4 · Daneben: du ziehst 6</small></button>
      <button class="btn red" data-ch="no">Nein<small>du ziehst 4</small></button>
      ${st.play.size ? `<button class="btn ghost" data-ch="stack">${s.cfg.rules?.stack ? "Weitergeben" : "Kontern"}<small>Karte drauflegen</small></button>` : ""}
    </div>`, { center: true, dismiss: false });
  sh.querySelector('[data-ch="yes"]').onclick = () => { T.askDone = key; act({ t: "challenge", p: ME }); };
  sh.querySelector('[data-ch="no"]').onclick = () => { T.askDone = key; act({ t: "draw", p: ME }); };
  sh.querySelector('[data-ch="stack"]')?.addEventListener("click", () => { T.askDone = key; modal.close(); fx.hop([...document.querySelectorAll("#hand .c.ok")]); });
}
// Ergebnis der Prüfung: großer Stempel, kurze Erklärung – wie im Original nur Ergebnis und Farbe, die Hand bleibt verdeckt
async function challengeShow(e) {
  const tbl = $(".table"); if (!tbl) return;
  const nm = p => p === ME ? "Du" : esc(T.opts.names[p]);
  const had = p => p === ME ? "hattest" : "hatte", draws = (p, n) => p === ME ? `du ziehst ${n}` : `${nm(p)} zieht ${n}`;
  if (e.off === ME) { fx.stamp(`<b>${nm(e.p)} prüft dein +4</b>`, fx.rectOf(tbl), { cls: "gold", size: 150, ms: 1100 }); await fx.wait(fx.pace(900)); if (!T) return; }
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
function colorPicker(id) {
  // Farbrad wie im Original: vier Viertel um die Mitte, Abbrechen in der Mitte
  const sh = modal.open(`<h2>Farbe wählen${mtime()}</h2><div class="colors wheel">${[0, 1, 2, 3].map(c => `<button data-c="${c}" style="background:linear-gradient(145deg,${PAL[c].a},${PAL[c].b})"><svg viewBox="-12 -12 24 24">${shapeSvg(c, 10, 'fill="#fff"')}</svg>${COLOR_NAMES[c]}</button>`).join("")}
    ${id != null ? `<button class="wheel-x" data-x aria-label="Abbrechen"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"><path d="M7 7l10 10M17 7L7 17"/></svg></button>` : ""}</div>`, { center: true, dismiss: id != null, cls: "bare" });
  sh.querySelectorAll("[data-c]").forEach(b => b.onclick = () => {
    const color = +b.dataset.c; modal.close();
    if (id == null) act({ t: "color", p: ME, color }); else act({ t: "play", p: ME, id, color });
  });
  sh.querySelector("[data-x]")?.addEventListener("click", () => modal.close());
}
function targetPicker(why) {
  const { s } = T;
  const opts = [...Array(T.n).keys()].filter(q => q !== ME && !s.out[q]);
  const sh = modal.open(`<h2>${why === "seven" ? "7: Hand tauschen mit…" : "Handtausch mit…"}${mtime()}</h2><div class="targets">${opts.map(q => `<button class="target" data-q="${q}"><div class="avatar">${faceSvg(T.opts.faces?.[q] || T.opts.names[q])}</div><div><b>${esc(T.opts.names[q])}</b><br><small>${s.hands[q].length} Karte${s.hands[q].length === 1 ? "" : "n"}${isPartner(q) ? " · Partner" : ""}</small></div></button>`).join("")}</div>`, { center: true, dismiss: false });
  sh.querySelectorAll("[data-q]").forEach(b => b.onclick = () => act({ t: "target", p: ME, q: +b.dataset.q }));
}
function givePicker(n) {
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
function renderOffer() {
  if (!T) return;
  const { s } = T, box = $("#offer");
  if (!box) return;
  if (s.pend?.type !== "pick") { box.innerHTML = ""; return; }
  const mine = s.pend.p === ME && !T.busy;
  box.innerHTML = `<div class="offerbox"><div class="offer-title">${mine ? "Nimm eine Karte" : esc(T.opts.names[s.pend.p]) + " wählt…"} <small>· Runde ${s.pend.round + 1}/4</small></div><div class="offer">${s.offer.map(id => `<div class="c" data-id="${id}">${faceHtml(id)}</div>`).join("")}</div></div>`;
  if (mine) box.querySelectorAll(".c").forEach(el => { el.setAttribute("role", "button"); el.setAttribute("aria-label", cardLabel(s.cards[+el.dataset.id])); keyActivate(el);
    el.onclick = () => { box.querySelectorAll(".c").forEach(x => x.onclick = null); act({ t: "pick", p: ME, id: +el.dataset.id }); }; });
}
function menu() {
  if (!T || T.s.finished) return;
  const out = T.s.out[ME];
  hold("menu", true);
  const who = T.opts.names.map((nm, p) => p === ME ? null : `${esc(nm)} (${isPartner(p) ? "Partner · " : ""}${T.opts.levels[p] ? "Bot · " + esc(levelName(T.opts.levels[p])) : "online"})`).filter(Boolean).join(", ");
  const sh = modal.open(`<h2>${T.online ? "Menü" : "Pause"}</h2><p class="hint-s">${esc(T.opts.title)} · ${esc(T.opts.sub)}<br>Mitspieler: ${who}${T.online ? "<br>Online läuft die Partie weiter, auch während dieses Menü offen ist." : ""}</p><div class="stack">
    <button class="btn wide" data-m="on">Weiterspielen</button>
    <div class="row"><button class="btn ghost" style="flex:1" data-m="rules">Regeln</button><button class="btn ghost" style="flex:1" data-m="fair">Fairness</button></div>
    <button class="btn red wide" data-m="resign">${T.online ? "Partie verlassen" : out ? "Partie beenden (dein Platz bleibt)" : "Aufgeben"}</button></div>`, { center: true, onclose: () => hold("menu", false) });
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

// ---------- Animation je Ereignis ----------
// Vor dem Austeilen: alle Mitspieler kurz vorstellen (Bots offen markiert); Tippen überspringt
async function intro() {
  const { opts } = T, tbl = $(".table"); if (!tbl) return;
  const el = document.createElement("div"); el.className = "intro";
  el.innerHTML = `<div class="intro-t">${esc(opts.title)}<small>${esc(opts.sub || "")}</small></div><div class="intro-p">${opts.names.map((nm, p) => `<div class="ip" style="--i:${p}"><div class="avatar">${faceSvg(opts.faces?.[p] || nm)}</div><b>${esc(nm)}</b><small>${p === ME ? "Du" : (isPartner(p) ? "Partner · " : "") + (opts.levels[p] ? "Bot · " + esc(levelName(opts.levels[p])) : "online")}</small></div>`).join("")}</div><div class="intro-go">Los geht's!</div>`;
  tbl.appendChild(el);
  await Promise.race([new Promise(r => setTimeout(r, fx.pace(1500))), new Promise(r => { el.onclick = r; })]);
  el.classList.add("out");
  await new Promise(r => setTimeout(r, 260));
  el.remove();
}
// Karte ist auf der Ablage gelandet: Ring in Kartenfarbe, Ablage federt kurz
// Aufprall auf der Ablage: Funken und Druckwelle (kein Beben des ganzen Tischs – das wirkte wie Ruckeln)
function landFx(id, i = 0, sn = null) {
  if (!T) return;                                                 // Tisch wurde während des Flugs geschlossen
  const D = $("#discard"), c = T.s.cards[id];
  const col = isWild(c) ? "#ffffff" : (PAL[c.c] || PAL[0]).b, action = c.k !== "n", plus = drawValue(c), total = plus ? (sn?.stack || 0) + plus : 0;
  // Aktionskarten: Druckwelle über den Tisch und Funken
  if (action) fx.burst(fx.rectOf(D), col, 10 + Math.min(10, total), 1.3 + Math.min(.8, total * .06));
  if (T.gl) { T.gl.ripple(col, { ...discPose(id, sn ? absOf(sn, id) : 0), i }); if (action) T.gl.shock(col, { size: plus ? Math.min(13, 6 + total) : 7 }); return; }
  fx.ring(col, fx.rectOf(D), { flat: true, size: action ? 2.8 : 1.9 });
  if (action) fx.wave(col, fx.rectOf(D));
  fx.pulse(D, action ? 1.14 : 1.07);
}
// Mischen mit Ton im Takt: Stapel teilt sich (Schieben), dann raschelt jede Karte genau, wenn sie einfällt
function shuffleFx(ms) {
  const P = $("#drawpile");
  if (T.gl) return T.gl.shuffle(fx.dur(ms), { onSplit: () => snd("shuffle"), onTick: () => snd("tick") });
  snd("shuffle"); for (let i = 0; i < 12; i++) setTimeout(() => T && snd("tick"), fx.dur(ms * (.3 + i * .03)));   // flach: Hälften fallen ab ~30 % zurück
  return fx.riffle(P, ms);
}
async function animate(e) {
  const sn = e.snap, D = $("#discard"), P = $("#drawpile");
  const dr = () => fx.rectOf(D), pr = () => T?.gl ? T.gl.drawRect() : fx.rectOf(P.querySelector(".c"));   // 3D: Karte startet in Stapelgröße
  const handTarget = () => { const r = fx.rectOf($("#hand")); return r && cardRectAt(new DOMRect(r.left + r.width / 2 - 1, r.top + r.height / 2 - 1, 2, 2), 1.22); };
  const target = p => p === ME ? handTarget() : cardRectAt(seatRect(p), 0.5);
  // 3D-Tisch noch im Aufbau (z. B. gleich nach dem Fortsetzen): kurz warten, sonst liefe der Zug am flachen Tisch
  // und die fertige Szene zeigte danach den Stand von vorher (Austeilen wartet selbst, erst nach der Startanzeige)
  if (e.e !== "deal" && T.glP && !T.gl) { await Promise.race([T.glP, new Promise(r => setTimeout(r, 4000))]); if (!T) return; }
  switch (e.e) {
    case "deal": {
      T.dealing = true;                                             // Zwischenstand nennt Sitz 0 als „dran“ – das bist du: nicht leuchten lassen
      const empty = { ...sn, hands: sn.hands.map(() => []), top: [] };
      renderSnap(empty);
      await intro(); if (!T) return;
      // 3D-Tisch noch im Aufbau: kurz darauf warten, damit Mischen und Austeilen schon in der Szene laufen
      if (T.glP && !T.gl) await Promise.race([T.glP, new Promise(r => setTimeout(r, 5000))]);
      if (!T) return;
      await shuffleFx(700); if (!T) return; await shuffleFx(560); if (!T) return; snd("square");
      if (!T) return;
      const per = sn.hands[0].length, jobs = [], S = T.gl, got = Array(T.n).fill(0);
      // 3D-Tisch: eigene Hand schon auslegen, aber unsichtbar – jede Karte fliegt genau auf ihren Platz und erscheint dort
      if (S) { renderSnap({ ...empty, hands: empty.hands.map((h, i) => i === ME ? sn.hands[ME] : h) }); T.handEls.forEach(el => { el.style.visibility = "hidden"; }); }
      T.ready = true;
      let pile = sn.drawN + per * T.n; if (S) { S.setDraw(pile); T.glDraw = pile; }
      for (let r = 0; r < per; r++) for (let i = 0; i < T.n; i++) {
        const p = (e.first + i) % T.n, k = r * T.n + i;
        setTimeout(() => T && snd("deal"), fx.dur(k * 34 + 290));   // jede Karte gleitet hörbar an, wenn sie ankommt
        // 3D-Tisch: Bot-Karten fliegen in der Szene in den Fächer, der dabei Karte für Karte wächst; der Stapel wird kleiner
        if (S && p !== ME && T.glSeat[p] !== undefined && !isPartner(p)) {
          const pos = seatPos(p);
          jobs.push(fx.wait(k * 34).then(() => { if (T?.gl !== S) return;
            pile--; if (k % 4 === 3) { S.setDraw(pile); T.glDraw = pile; }
            return S.dealTo(pos, fx.dur(420)).then(() => { if (T?.gl !== S) return; const show = Math.min(++got[p], 12); if (T.glSeat[p] !== show) { T.glSeat[p] = show; S.setSeat(pos, T.glAngle[pos] ?? 0, show); } }); }));
          continue;
        }
        if (S) jobs.push(fx.wait(k * 34).then(() => { pile--; if (k % 4 === 3 && T?.gl === S) { S.setDraw(pile); T.glDraw = pile; } }));
        // eigene Karten: fliegen in der Szene vom Stapel zur Hand und drehen sich dabei um
        if (S && p === ME) { const id = sn.hands[ME][r], el = T.handEls.get(id);
          jobs.push(fx.wait(k * 34).then(() => T?.gl === S && S.fly({ pile: true }, { rect: el ? above(fx.rectOf(el), DROP) : handTarget() }, T.s.cards[id], fx.dur(420), { onLand: () => dropIn(el, DROP) }))); continue; }
        jobs.push(fx.fly(BACK_SVG, pr(), target(p), { ms: 420, delay: k * 34, arc: -70, rot0: ((k * 47) % 70) - 35, rot: p === ME ? 0 : 10, flipTo: p === ME ? faceHtml(sn.hands[ME][r]) : null }));
      }
      await Promise.all(jobs);
      if (S && T) T.handEls.forEach(el => { el.style.visibility = ""; });
      if (T && T.s.cfg.rules?.draft) { T.dealing = false; syncLink(); }   // Startauswahl: gleich geht's mit dem Angebot los
      break;
    }
    case "start":
      if (T.gl) await T.gl.fly({ pile: true }, { disc: { ...discPose(e.card, absOf(sn, e.card)), i: Math.max(0, sn.top.lastIndexOf(e.card)) } }, T.s.cards[e.card], fx.dur(460), { keep: true });
      else await fx.fly(BACK_SVG, pr(), discTarget(e.card), { ms: 420, rot: discPose(e.card).rot, flipTo: faceHtml(e.card), lay: fx.TILT });
      snd("card", cardSub(e.card)); if (T) { T.dealing = false; T.clockOn = !!T.cfg.matchTime; syncLink(); } break;
    case "play": case "jump": {
      // „jump“ meldet nur das Reinwerfen (ohne Karte) – Flug und Klang kommen mit dem folgenden „play“
      if (e.e === "jump") { fx.bubble("Reingeworfen!", seatRect(e.p), "gold"); break; }
      T.discFrom.set(e.id, e.p === ME ? 180 : SEAT_DEG[seatPos(e.p)] ?? 0);
      const el = e.p === ME ? T.handEls.get(e.id) : null, S = T.gl, at = Math.max(0, sn.top.lastIndexOf(e.id));
      // Partner (offene Karten): die Karte startet genau dort in seinem Fächer, offen, und verschwindet dort beim Abflug
      const pel = !el && isPartner(e.p) ? document.querySelector(`.seat[data-seat="${e.p}"] .fan [data-id="${e.id}"]`) : null;
      const from = el ? fx.rectOf(el) : pel ? fx.rectOf(pel) : cardRectAt(seatRect(e.p), 0.5);
      const leave = () => pel && pel.animate([{ opacity: 1 }, { opacity: 0 }], { duration: fx.dur(110), fill: "forwards" }).finished.then(() => pel.remove(), () => pel.remove());
      if (el && !S) el.style.visibility = "hidden";
      // letzte Karte der Hand: holt hoch aus, fliegt langsamer und schlägt mit voller Wucht ein
      const last = !sn.hands[e.p].length, heavy = last ? 1 : drawValue(T.s.cards[e.id]) >= 4 ? .7 : 0;
      const ms = (el ? 330 : 370) * (last ? 1.6 : heavy ? 1.35 : 1);   // schwere Karten: holen aus, hängen kurz, fallen dann
      // Ton und Aufprall dann, wenn die Karte sichtbar aufsetzt – nicht erst, wenn der Flug ganz ausgeglitten ist
      let landed = false; const impact = () => { if (landed || !T) return; landed = true; if (last) slam(e.id, at, e.p, absOf(sn, e.id)); else { snd("card", cardSub(e.id, e.p)); landFx(e.id, at, sn); } };
      if (S) {
        // 3D-Tisch: die Karte fliegt in der Szene aus der Hand bzw. dem Fächer genau an ihren späteren Platz auf der Ablage
        const fan = e.p !== ME && T.glSeat[e.p] > 0, pos = seatPos(e.p);
        if (fan) { const show = Math.min(sn.hands[e.p].length, 12); T.glSeat[e.p] = show; S.setSeat(pos, T.glAngle[pos] ?? 0, show); }
        let src = from; if (el) { await liftOut(el); if (!T) return; src = fx.rectOf(el); }
        await S.fly(el ? { rect: src } : fan ? { seat: pos } : pel ? { rect: from } : { rect: from, back: true }, { disc: { ...discPose(e.id, absOf(sn, e.id)), i: at } }, T.s.cards[e.id], fx.dur(ms), { keep: true, lift: last ? (el ? 1.15 : 1.6) : 1, heavy, onHit: impact, onStart: () => { fadeOut(el); leave(); } });
      }
      // eigene Karte: kommt groß zur Kamera und klappt dann flach auf den Stapel
      else { setTimeout(impact, fx.dur(ms * .72));                   // flacher Tisch: Karte setzt bei gut 70 % der Flugzeit auf
        if (el || pel) { leave(); await fx.fly(faceHtml(e.id), from, discTarget(e.id), { ms, rot: discPose(e.id).rot, arc: last ? -110 : -46, pop: last ? 1.6 : 1.35, lay: fx.TILT }); }
        else await fx.fly(BACK_SVG, from, discTarget(e.id), { ms, rot: discPose(e.id).rot, rot0: -30, arc: last ? -120 : -60, flipTo: faceHtml(e.id), pop: last ? 1.5 : 1.25, lay: fx.TILT }); }
      if (!T) return;
      impact(); if (last) await fx.wait(420);
      break;
    }
    case "clear": {
      e.ids.forEach(id => T.discFrom.set(id, e.p === ME ? 180 : SEAT_DEG[seatPos(e.p)] ?? 0));
      // Karten fliegen einzeln (im 3D-Tisch in der Szene, aus Hand bzw. Fächer) auf die Ablage, jede mit Ton beim Aufsetzen
      const S = T.gl, ids = e.ids.slice(0, 10), at = Math.max(0, sn.top.length - 1), pos = seatPos(e.p);
      const src = cardRectAt(seatRect(e.p), 0.5), fan = S && e.p !== ME && T.glSeat[e.p] > 0, els = ids.map(id => e.p === ME ? T.handEls.get(id) : null);
      await Promise.all(ids.map((id, i) => fx.wait(i * 90).then(() => {
        if (!T) return; const el = els[i], from = el ? fx.rectOf(el) : src, hide = () => { if (el) el.style.visibility = "hidden"; };
        if (S && T.gl === S) return S.fly(el ? { rect: from } : fan ? { seat: pos } : { rect: from, back: true }, { disc: { ...discPose(id), i: at } }, T.s.cards[id], fx.dur(340), { onStart: hide, onHit: () => T && snd("card", cardSub(id, e.p)) });
        hide(); setTimeout(() => T && snd("card", cardSub(id, e.p)), fx.dur(340 * .72));
        return fx.fly(faceHtml(id), from, discTarget(id), { ms: 340, rot: discPose(id).rot, lay: fx.TILT });
      })));
      if (!T) return;
      renderSnap(sn);
      fx.bubble(`${e.ids.length} Karte${e.ids.length > 1 ? "n" : ""} weg!`, dr(), "green");
      break;
    }
    case "draw": {
      const ids = e.ids.slice(0, 8), to = target(e.p);
      if (!ids.length) break;
      // Zieh-Stapel aufgenommen: eigene Stufenklänge (+2 … +12) auch hier – eingebaut bleibt es beim Ziehen-Klang
      if (e.why === "stack") snd("hit", { p: e.p, n: e.ids.length, sub: [hitStep(e.ids.length), e.p === ME ? "me" : null], quiet: true });
      ids.forEach((_, i) => setTimeout(() => T && snd("draw", { sub: e.p === ME ? "me" : null }), fx.dur(i * 60)));   // jede gezogene Karte einzeln
      const S = T.gl, pos = seatPos(e.p);
      if (e.p === ME) {
        // eigene Hand: die Lücke öffnet sich, während die Karte fliegt (Karten rutschen genau so lange auseinander),
        // die Karte kommt knapp über ihrem Platz an und gleitet ohne Halt hinein – im 3D- wie im flachen Tisch
        const box = $("#hand"), FLY = 290, room = fx.dur(FLY + 60 * (ids.length - 1) + 60);
        box?.style.setProperty("--room", `${room}ms`); box?.classList.add("room");
        renderSnap(sn);
        const els = ids.map(id => T.handEls.get(id));
        els.forEach(el => el && (el.style.visibility = "hidden"));
        setTimeout(() => box?.classList.remove("room"), room + 40);
        try {
          await Promise.all(ids.map((id, i) => fx.wait(i * 60).then(() => {
            if (!T) return; const el = els[i], r = el ? above(fx.rectOf(el), DROP) : to;
            if (S && T.gl === S) return S.fly({ pile: true }, { rect: r }, T.s.cards[id], fx.dur(FLY), { onLand: () => dropIn(el, DROP) });
            return fx.fly(BACK_SVG, pr(), r, { ms: FLY, arc: -25, flipTo: faceHtml(id) }).then(() => dropIn(el, DROP));
          })));
        } finally { els.forEach(el => el && (el.style.visibility = "")); }
      } else if (S && T.glSeat[e.p] !== undefined && !isPartner(e.p)) {
        // 3D-Tisch: in den Fächer, der mit jeder Karte wächst
        let shown = T.glSeat[e.p] ?? 0;
        await Promise.all(ids.map((id, i) => fx.wait(i * 60).then(() => T?.gl !== S ? null : S.dealTo(pos, fx.dur(280)).then(() => { if (T?.gl !== S || shown >= 12) return; T.glSeat[e.p] = ++shown; S.setSeat(pos, T.glAngle[pos] ?? 0, shown); }))));
      }
      else await Promise.all(ids.map((id, i) => fx.fly(BACK_SVG, pr(), to, { ms: 300, delay: i * 60, arc: -25, flipTo: isPartner(e.p) ? faceHtml(id) : null })));
      if (e.ids.length >= 3) fx.bubble("+" + e.ids.length, seatRect(e.p), "red");
      break;
    }
    case "color": snd("color", { sub: String(e.color) });
      fx.stamp(`<div class="wheel" style="background:conic-gradient(${PAL.slice(0, 4).map((c, i) => `${c.b} ${i * 25}% ${(i + 1) * 25}%`).join(",")})"></div><b>${COLOR_NAMES[e.color]}!</b>`, dr(), { color: PAL[e.color].b, size: 140, spin: 540, ms: 1100 });
      await fx.wait(300); if (!T) return; fx.wave(PAL[e.color].b, dr()); renderSnap(sn); fx.pulse($(".colorring"), 1.12); fx.burst(dr(), PAL[e.color].b, 22, 1.8);
      T.gl?.shock(PAL[e.color].b, { size: 12, ms: 800 }); T.gl?.shock(PAL[e.color].b, { size: 7, ms: 700, delay: 140 }); fx.edgeFlash(PAL[e.color].b, 800, .45);
      await fx.wait(220); break;
    case "reverse": {
      snd("reverse"); renderSnap(sn);                               // Pfeile klappen in die neue Richtung um
      // Ring dreht eine schnelle Extrarunde in die neue Richtung, Funken wirbeln um die Ablage
      const col = (PAL[sn.color] || PAL[0]).b, dir = $(".dirring");
      if (T.gl) T.gl.whirl(fx.dur(950));
      else if (dir && !matchMedia("(prefers-reduced-motion: reduce)").matches) dir.animate([{ opacity: 0.45, rotate: "0deg" }, { opacity: 1, offset: .3 }, { opacity: 0.45, rotate: `${sn.dir < 0 ? -360 : 360}deg` }], { duration: fx.dur(950), easing: "cubic-bezier(.2,.7,.3,1)" });
      fx.stamp(ICON.rev + "<b>Richtung!</b>", dr(), { color: col, size: 150, spin: 360, ms: 1050 });
      fx.burst(dr(), col, 20, 2.2); setTimeout(() => fx.burst(dr(), "#fff", 12, 1.4), fx.dur(220));
      await fx.wait(480); break;
    }
    case "skip": snd("skip", { p: e.p, sub: [e.n === 2 ? "2" : null, e.p === ME ? "me" : null] });
      // trifft sofort: Platz wird grau („gesperrt“), Zeichen springt direkt dort auf; trifft es dich, glühen die Bildränder rot
      block(e.p, 1400); react(e.p, "ouch", 1300); fx.stamp(ICON.skip + `<b>${e.n === 2 ? "2× Aussetzen" : "Aussetzen"}</b>`, seatRect(e.p), { cls: "red", size: 92, ms: 1300 });
      fx.ring("#ff4d5e", seatRect(e.p), { size: 2.4, ms: 560 }); if (e.p === ME) fx.edgeFlash("#ff3040", 700, .8);
      fx.shake(seatEl(e.p)); await fx.wait(520); break;
    case "hit": { snd("hit", { p: e.p, n: e.n, sub: [hitStep(e.n), e.p === ME ? "me" : null] });
      // Feuerball „+n“ fliegt zum Platz und schlägt dort ein: Tisch bebt (je mehr Karten, desto stärker), Funken, Ring
      const big = e.n >= 4;
      const k = Math.min(e.n, 5), pen = Array.from({ length: k }, (_, i) => `<i style="--r:${((i - (k - 1) / 2) * 14).toFixed(1)}deg">${BACK_SVG}</i>`).join("");
      fx.stamp(`<div class="pen">${pen}</div><span class="num">+${e.n}</span>`, dr(), { cls: "hot", size: big ? 200 : 170, to: seatRect(e.p), ms: 1000 }); T.gl?.shock("#ff7a1a", { size: big ? 9 : 6, ms: 520 });
      await fx.wait(620); if (!T) return;
      fx.burst(seatRect(e.p), "#ff8a1a", big ? 22 : 16, big ? 1.9 : 1.5); fx.ring("#ffb52e", seatRect(e.p), { size: big ? 3 : 2.4, ms: 560 });
      if (e.p === ME) fx.edgeFlash("#ff4a1a", big ? 900 : 700, big ? 1 : .75);
      fx.shake(seatEl(e.p)); react(e.p, "ouch", big ? 2200 : 1500); if (big) botSay(e.p, BOT_SAY.hit); break; }
    case "stack": renderSnap(sn); snd("hit", { sub: "stack" }); fx.pulse($("#stackbadge"), 1.3); await fx.wait(200); break;
    case "trick": snd("trick", { p: e.p }); fx.bubble(`Falle! +${e.extra}`, seatRect(e.p), "red"); await fx.wait(300); break;
    case "rage": await rageFx(e); break;
    case "trickset": fx.bubble("Falle gestellt", dr(), "gold"); await fx.wait(250); break;
    case "fuse": fx.bubble("Zündschnur brennt", dr(), "gold"); await fx.wait(250); break;
    case "pop": snd("boom", { p: e.p, sub: "pop" }); fx.shake(seatEl(e.p)); react(e.p, "ouch", 2000); fx.burst(seatRect(e.p), "#ff6b3d", 18, 1.6); fx.bubble(`Bumm! +${2 * e.n}`, seatRect(e.p), "red", 1300); await fx.wait(450); break;
    case "countdown": renderSnap(sn); break;
    case "forced": fx.bubble("Countdown: alle ziehen", dr(), "red"); await fx.wait(400); break;
    case "out": snd("out", { p: e.p }); renderSnap(sn); fx.bubble("Raus!", seatRect(e.p), "red", 1400); react(e.p, "ouch", 2400); await fx.wait(500); break;
    case "bonus": snd("bonus", { p: e.p }); fx.bubble("Nochmal dran!", seatRect(e.p), "gold"); await fx.wait(350); break;
    case "punch": snd("hit", { sub: "punch" }); fx.bubble("Konter!", seatRect(e.p), "gold"); await fx.wait(300); break;
    case "swap": case "rotate": case "give": {
      const pairs = e.e === "swap" ? [[e.a, e.b], [e.b, e.a]] : e.e === "give" ? e.given.slice(0, 8).map(g => [e.p, g.to]) : [...Array(T.n).keys()].filter(q => !sn.out[q]).map(q => [q, (q + e.dir + T.n) % T.n]);
      snd("swap", { sub: e.e });
      fx.bubble(e.e === "swap" ? "Handtausch!" : e.e === "give" ? "Karten verteilt" : "Alle Hände weiter!", dr(), "gold");
      await Promise.all(pairs.map(([a, b], i) => fx.fly(BACK_SVG, cardRectAt(seatRect(a), 0.5), cardRectAt(seatRect(b), 0.5), { ms: 450, delay: i * 60 })));
      break;
    }
    case "caught": snd("caught", { p: e.p, sub: e.p === ME ? "me" : null }); fx.burst(seatRect(e.p), "#ff5a6a", 12); fx.bubble("Erwischt! +2", seatRect(e.p), "red", 1300); react(e.p, "ouch"); fx.shake(seatEl(e.p)); await fx.wait(350);
      if (e.p === ME) botSay(e.by, BOT_SAY.catcher, 0.5); else botSay(e.p, BOT_SAY.caught, 0.4); break;
    case "called": case "call": react(e.p, "joy", 1400); if (e.p !== ME) callFx(e.p); await fx.wait(e.p !== ME ? 450 : 250); break;
    case "challenge": await challengeShow(e); if (e.ok) botSay(e.off, BOT_SAY.challenged, 0.4); break;
    case "offer": renderSnap(sn); break;
    case "timeout": if (e.p === ME && !e.auto) fx.bubble("Zeit! Automatischer Zug", seatRect(ME), "gold"); break;   // ab dem zweiten in Folge: Auto-Play-Leiste
    case "pick": {
      const el = $(`#offer .c[data-id="${e.id}"]`);
      const from = fx.rectOf(el);
      if (el) el.style.visibility = "hidden";
      await fx.fly(e.p === ME ? faceHtml(e.id) : BACK_SVG, from, target(e.p), { ms: 320 });
      break;
    }
    case "reshuffle":
      // 3D: Haufen wandert zum Stapel, Stapel ist wieder voll, dann wird gemischt
      if (T.gl) { snd("shuffle"); await T.gl.gather(fx.dur(700)); if (!T) return; T.gl.setDraw(e.n); T.glDraw = e.n; T.glTop = null; }
      fx.bubble("Neu gemischt", pr(), "", 900); await shuffleFx(700); snd("square"); break;
    case "end": renderSnap(sn); toggleEmotes(false); if (e.ranking[0] >= 0) react(e.ranking[0], "joy", 6000); if (e.ranking[0] !== ME) botSay(e.ranking[0], BOT_SAY.win, 0.5); await reveal(e, sn); break;
  }
  // Zieh-Druck hält vom Legen der +-Karte bis zum Treffer (Farbwahl, Stapeln und Zugwechsel dazwischen lassen ihn stehen)
  renderSnap(sn);
  if (e.e === "offer" || e.e === "pickturn" || e.e === "pick") renderOffer();
  if (e.e === "start" || e.e === "end") { const o = $("#offer"); if (o) o.innerHTML = ""; }
}

// Partie-Ende: alle Hände aufdecken und Handpunkte zeigen (bei Zeitablauf entscheiden sie über die Plätze)
// Bildschirm-Rechtecke der aufgedeckten Karten eines Mitspielers: eine gerade, leicht überlappende Reihe dort, wo sein Fächer war,
// ganz im Bild, über der eigenen Hand und neben (nicht über) den Plätzen mit Namen und Punkten
function spreadRects(p, n) {
  // Fest am eigenen Platz statt am (je nach Kamera wandernden) Fächerpunkt: links/rechts sitzende Spieler bekommen die Reihe
  // neben ihr Bild zur Tischmitte hin, der Spieler oben direkt unter sein Namensschild. So liegt jede Hand eindeutig vor
  // ihrem Besitzer (vorher landete die Reihe von oben auf kleinen Bildschirmen neben dem rechten Spieler).
  const vw = innerWidth, vh = innerHeight;
  // Grenze unten: Oberkante der sichtbaren Handkarten (der Hand-Kasten selbst reicht höher, als die Karten liegen)
  const cards = [...document.querySelectorAll("#hand .c")].map(c => c.getBoundingClientRect().top).filter(Number.isFinite);
  const top = cards.length ? Math.min(...cards) : fx.rectOf($("#hand"))?.top ?? vh, seat = $(`.seat[data-seat="${p}"]`), pos = seatPos(p);
  const r = seat.getBoundingClientRect(), av = (seat.querySelector(".avatar") || seat).getBoundingClientRect();
  let ch = Math.min(vh * .18, vw * .1, 80);
  if (pos === "top") ch = Math.max(34, Math.min(ch, top - 10 - (r.bottom + 32)));   // oben wenig Platz (Handy): kleiner statt unter den Chip-Betrag
  const cw = ch * 144 / 224, step = n > 1 ? Math.min(cw * .56, (Math.min(vw * .3, 280) - cw) / (n - 1)) : 0, w = cw + step * (n - 1);
  let x, y;
  if (pos === "left") { x = r.right + 8; y = av.top + av.height / 2 - ch / 2; }
  else if (pos === "right") { x = r.left - 8 - w; y = av.top + av.height / 2 - ch / 2; }
  else { x = r.left + r.width / 2 - w / 2; y = r.bottom + 32; }       // unter dem Chip-Betrag (hängt unter den Punkten)
  x = Math.max(8, Math.min(vw - 8 - w, x)); y = Math.max(8, Math.min(top - ch - 10, y));
  return Array.from({ length: n }, (_, i) => new DOMRect(x + i * step, y, cw, ch));
}
async function reveal(e, sn) {
  const tbl = $(".table"); if (!tbl || e.reason === "resign") return;
  $("#autoplay").hidden = true; $("#timer").hidden = true; $("#mypts").hidden = true;
  if (e.reason === "deck") { snd("boom", { sub: "deck" }); fx.stamp(`<b>Stapel leer!</b>`, fx.rectOf($("#discard")), { cls: "red", size: 150, ms: 1300 }); await fx.wait(700); if (!T) return; }
  if (e.reason === "time") { snd("boom", { sub: "time" }); fx.stamp(`<span class="num">0:00</span><b>Zeit!</b>`, fx.rectOf($("#discard")), { cls: "red", size: 150, ms: 1300 }); await fx.wait(700); if (!T) return; }
  // 3D-Tisch noch im Aufbau (Partie endet gleich nach dem Fortsetzen): kurz warten, damit die Hände in der Szene aufgedeckt werden
  if (T.glP && !T.gl) { await Promise.race([T.glP, new Promise(r => setTimeout(r, 4000))]); if (!T) return; syncGl(sn); }
  // Letzte Karte liegt: der Sieger leuchtet auf (im 3D-Tisch blitzt die ganze Szene kurz hell)
  const S = T.gl, w = e.winner;
  if (w >= 0) {
    const r = seatRect(w);
    if (w === ME) snd("win"); if (!T.slammed) S?.flash();
    fx.stamp(`<b>${w === ME ? "Geschafft!" : "Fertig!"}</b>`, r, { cls: "gold", size: 120, ms: 1100 }); fx.burst(r, "#ffc23d", 18, 1.3); fx.pulse(seatEl(w), 1.15);
    await fx.wait(750); if (!T) return;
  }
  // Danach Platz für Platz: die Hand liegt offen auf dem Tisch (3D: Karten fliegen aus dem Fächer vor den Spieler),
  // dann erscheinen Platz und Punkte und zählen hoch
  const order = [...Array(T.n).keys()].map(i => (Math.max(0, w) + i) % T.n), spreads = [];
  for (const p of order) {
    const seat = p === ME ? $("#meinfo") : $(`.seat[data-seat="${p}"]`); if (!seat) continue;
    let laid = false;
    // Platz und Punkte: bei Bots anstelle des Bot-Schilds (bleibt so immer im Bild), bei dir über dem eigenen Bild.
    // Schon jetzt einsetzen (noch unsichtbar), damit die aufgedeckte Reihe unter Punkte und Chip-Betrag passt
    const rank = e.ranking.indexOf(p);
    const b = p === ME ? document.createElement("div") : seat.querySelector(".badge");
    b.className = (p === ME ? "pts" : "badge pts") + (rank === 0 ? " best" : ""); b.innerHTML = `<b>${rank + 1}.</b> <span>0</span> Pkt`;
    b.style.visibility = "hidden"; if (p === ME) seat.appendChild(b);
    if (p !== ME && !sn.out[p] && sn.hands[p].length) {
      const ids = sortHand(sn.hands[p]), fan = seat.querySelector(".fan"), pos = seatPos(p);
      seat.classList.add("revealed");
      if (S && T.glSeat[p] > 0 && !isPartner(p)) {
        seat.classList.add("laid"); laid = true;
        spreads.push(S.spread(pos, ids.map(id => T.s.cards[id]), spreadRects(p, ids.length), { ms: fx.dur(420), gap: fx.dur(Math.max(18, 60 - ids.length * 2)), onStart: () => { T.glSeat[p] = 0; S.setSeat(pos, T.glAngle[pos] ?? 0, 0); } }));
        snd("deal");
      } else [...fan.children].forEach((c, i) => { if (ids[i] != null && c.dataset.id !== String(ids[i])) { c.dataset.id = ids[i]; c.innerHTML = faceHtml(ids[i]); fx.popIn(c); } });
      fan.setAttribute("role", "img"); fan.setAttribute("aria-label", `Karten von ${T.opts.names[p]}: ` + ids.map(id => cardLabel(T.s.cards[id])).join(", "));
    }
    if (laid) await fx.wait(380); if (!T) return;
    b.style.visibility = ""; fx.popIn(b); fx.countUp(b.querySelector("span"), 0, e.points[p], 650);
    await fx.wait(laid ? 260 : 180); if (!T) return;
  }
  await Promise.all(spreads); if (!T) return;
  syncGl(sn);
  chipRain(e);
  await Promise.race([new Promise(r => setTimeout(r, fx.pace(e.reason === "time" || e.reason === "deck" ? 2900 : 2200))), new Promise(r => { tbl.addEventListener("click", r, { once: true }); })]);
}
// Chips fliegen von jedem anderen Platz zum Sieger (Menge nach Handpunkten) und stapeln sich dort
// Chips fliegen genau so, wie abgerechnet wird: von jedem, der zahlt, anteilig zu jedem, der bekommt
// (am Vierertisch auch zu Platz 2); an jedem Platz steht danach der Betrag. Ohne Einsatz fliegen keine Chips.
async function chipRain(e) {
  let st = null; try { st = T.opts.payout?.(full()); } catch { st = null; }
  const g = st?.gain, shown = st?.delta;                          // Beträge wie auf der Ergebnisseite (nach Tischgebühr)
  if (!g || !shown?.some(x => x)) return;
  await fx.wait(450); if (!T) return;
  if (!g.some(x => x)) { shown.forEach((v, p) => v && chipDelta(p, v)); return; }
  const payers = g.map((v, p) => v < 0 ? p : -1).filter(p => p >= 0), takers = g.map((v, p) => v > 0 ? p : -1).filter(p => p >= 0);
  const big = Math.max(...g.map(Math.abs)), got = takers.map(() => 0), want = takers.map(p => g[p]);
  shown.forEach((v, p) => { if (v && g[p] <= 0) chipDelta(p, v); });
  const jobs = []; let k = 0, last = 0;
  for (const p of payers) {
    const from = seatRect(p); if (!from) continue;
    const m = Math.max(2, Math.min(8, Math.round(8 * -g[p] / big)));
    for (let i = 0; i < m; i++, k++) {
      // nächster Chip an den, dessen Anteil am wenigsten erfüllt ist
      let j = 0; takers.forEach((_, x) => { if (got[x] / want[x] < got[j] / want[j]) j = x; }); got[j] += -g[p] / m;
      const to = seatRect(takers[j]); if (!to) continue;
      jobs.push(fx.chip(from, to, { delay: k * 55 + p * 30 }).then(() => { const t = performance.now(); if (t - last > 90) { last = t; snd("chip", { sub: "end" }); } }));
    }
  }
  await Promise.all(jobs); if (!T) return;
  for (const p of takers) { fx.pulse(seatEl(p), 1.12); fx.burst(seatRect(p), "#ffc23d", 14, 1.1); chipDelta(p, shown[p]); }
}
// Betrag am Platz: steigt kurz auf und bleibt dann stehen
function chipDelta(p, v) {
  const seat = p === ME ? $("#meinfo") : $(`.seat[data-seat="${p}"]`); if (!seat) return;
  const d = document.createElement("div"); d.className = "chipdelta " + (v >= 0 ? "pos" : "neg");
  d.innerHTML = `<i></i>${v >= 0 ? "+" : "−"}${Math.abs(v).toLocaleString("de-DE")}`;
  seat.appendChild(d); fx.popIn(d);
}

// Regeln dieser Partie als Text (für Info-Dialog)
export function rulesHtml(s) {
  const r = s.cfg.rules || {}, kinds = [...new Set(s.cards.map(c => c.k))].filter(k => k !== "n");
  const on = [r.stack && "Stapeln (jede Zieh-Karte auf jede, +2 nur in passender Farbe)", r.sevenZero && "0-7-Tausch", r.force && "Zwangsspiel", r.jumpIn && "Reinwerfen", r.draft && "Startauswahl", r.survival && "Überleben (ab 16 Karten raus, Countdown ab Zug 40)"].filter(Boolean);
  const mt = s.cfg.matchTime, clock = mt ? `<p>Partie-Uhr ${Math.floor(mt / 60)}:${String(mt % 60).padStart(2, "0")}: Ist die Zeit um, werden alle Hände aufgedeckt. Es gewinnt, wer die wenigsten Punkte hat (Zahl = Augenwert, farbige Aktion 20, schwarze Karte 50). In der letzten Minute ist die Zugzeit höchstens 6 s.</p>` : "";
  return `<h3>Regeln</h3><p>${on.length ? on.join(" · ") : "Klassische Regeln ohne Hausregeln."}</p>${clock}${s.cfg.teams ? "<p>Team: Die Karten deines Partners liegen offen. Das gilt für beide Teams – auch die Bots sehen die Karten ihres Partners.</p>" : ""}<p>${s.cards.length} Karten. „Letzte!“ rufen, sobald du nur noch eine Karte hast – sonst kann man dich 3 Sekunden lang erwischen (+2).</p>
  <h3>Sonderkarten</h3>${kinds.map(k => { const c = s.cards.find(x => x.k === k); return `<div class="cardrow"><div class="c">${cardSvg(c)}</div><div><b>${KIND_NAMES[k]}</b>${KIND_HELP[k] || ""}</div></div>`; }).join("")}`;
}
