// Spieltisch: Sprüche & Emojis der Bots und die Partie-Uhr.
import * as fx from "./fx.js";
import { play as snd } from "./sound.js";
import { ME, EMOTE_CD, EMOJI, BOT_SAY, REPLY, T } from "./table.js";
import { $ } from "./tableview.js";
import { seatEl, seatRect } from "./tablegl.js";
// ---------- Sprüche ----------
export function toggleEmotes(force) {
  const el = $("#emotes"), btn = $("#tSay"); if (!el) return;
  const open = force ?? el.hidden;
  if (open && btn.classList.contains("cd")) return;
  el.hidden = !open; btn.setAttribute("aria-expanded", String(open));
  if (open) setTimeout(() => document.addEventListener("pointerdown", function off(e) { if (!el.contains(e.target) && e.target.closest("#tSay") == null) toggleEmotes(false); if (el.hidden) document.removeEventListener("pointerdown", off); }), 0);
}
export function sendEmote(text) {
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
export function say(p, text) {
  if (!T) return;
  const r = seatRect(p); if (!r) return;
  T.sayAt[p] = Date.now(); snd("say", { p, sub: p === ME ? "me" : null });
  fx.bubble(text, new DOMRect(r.left, r.top - r.height * 0.75, r.width, r.height), "say", 2200);
}
// Bot-Spruch: nur wenn eingeschaltet, mit Wahrscheinlichkeit und eigener Abklingzeit
// Gesicht reagiert kurz: "ouch" (Schreck) oder "joy" (Freude)
export function react(p, kind, ms = 1700) {
  const el = seatEl(p); if (!el) return;
  el.classList.remove("ouch", "joy"); el.classList.add(kind);
  clearTimeout(el._react); el._react = setTimeout(() => el.classList.remove(kind), ms);
}
// Blinzeln: alle paar Sekunden ein zufälliges Gesicht, sehr kurz – ohne Dauer-Animation (kostet zwischendurch nichts)
export function blinkLoop(t) {
  if (!T || T !== t) return;
  t.blinking = true; clearTimeout(t.blinkT);
  if (t.paused) return;                                            // weiter geht es mit dem Ende der Pause (pause in table.js)
  // lange nichts passiert (du überlegst): auch das Blinzeln ruht
  const idle = !t.busy && Date.now() - (t.evAt || 0) > 12000;
  const all = [...document.querySelectorAll(".table .avatar")].filter(a => !a.classList.contains("ouch"));
  const el = all[Math.floor(Math.random() * all.length)];
  if (el && !idle && !fx.reduced()) { el.classList.add("blink"); setTimeout(() => el.classList.remove("blink"), 140); }
  t.blinkT = setTimeout(() => blinkLoop(t), 700 + Math.random() * 1600);
}
export function botSay(p, list, prob = 0.35) {
  if (!T || p === ME || !T.opts.levels[p] || T.s.out[p] || T.opts.settings?.chat === false) return;
  if (Date.now() - (T.sayAt[p] || 0) < EMOTE_CD || Math.random() >= prob) return;
  say(p, list[Math.floor(Math.random() * list.length)]);
}

// ---------- Partie-Uhr ----------
export const finalMinute = () => !!T?.s.cfg.matchTime && T.clockLeft <= 60000;
export function startClock() {
  let last = Date.now(), lastSec = T.clockSec ?? -1;             // nach einer Pause dieselbe Sekunde nicht noch einmal ansagen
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
    lastSec = T.clockSec = sec;
  }, 250);
}
export function renderClock() {
  const el = $("#clock"); if (!el) return;
  const sec = Math.ceil(T.clockLeft / 1000), txt = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
  const sp = el.querySelector("span"); if (sp.textContent !== txt) sp.textContent = txt;
  el.classList.toggle("low", sec <= 60); el.classList.toggle("crit", sec <= 10);
  el.setAttribute("aria-label", `Restzeit der Partie: ${txt}`);
}
