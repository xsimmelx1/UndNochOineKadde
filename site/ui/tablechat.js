// Spieltisch: Sprüche & Emojis der Bots und die Partie-Uhr.
import * as fx from "./fx.js";
import { play as snd } from "./sound.js";
import { ME, EMOTE_CD, EMOJI, BOT_SAY, REPLY, T } from "./table.js";
import { $ } from "./tableview.js";
import { seatEl, seatRect, cardRectAt, faceHtml } from "./tablegl.js";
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
// Wutmodus: sehr schneller Wurf, deutlich am Stapel vorbei und genau auf ein Gesicht gezielt → Ziel-Platz, sonst null
export function rageTarget(d, e) {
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
export async function rageFx(e) {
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
export function react(p, kind, ms = 1700) {
  const el = seatEl(p); if (!el) return;
  el.classList.remove("ouch", "joy"); el.classList.add(kind);
  clearTimeout(el._react); el._react = setTimeout(() => el.classList.remove(kind), ms);
}
// Blinzeln: alle paar Sekunden ein zufälliges Gesicht, sehr kurz – ohne Dauer-Animation (kostet zwischendurch nichts)
export function blinkLoop(t) {
  if (!T || T !== t) return;
  t.blinking = true;
  const all = [...document.querySelectorAll(".table .avatar")].filter(a => !a.classList.contains("ouch"));
  const el = all[Math.floor(Math.random() * all.length)];
  if (el && !fx.reduced()) { el.classList.add("blink"); setTimeout(() => el.classList.remove("blink"), 140); }
  setTimeout(() => blinkLoop(t), 700 + Math.random() * 1600);
}
export function botSay(p, list, prob = 0.35) {
  if (!T || p === ME || !T.opts.levels[p] || T.s.out[p] || T.opts.settings?.chat === false) return;
  if (Date.now() - (T.sayAt[p] || 0) < EMOTE_CD || Math.random() >= prob) return;
  say(p, list[Math.floor(Math.random() * list.length)]);
}

// ---------- Partie-Uhr ----------
export const finalMinute = () => !!T?.s.cfg.matchTime && T.clockLeft <= 60000;
export function startClock() {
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
export function renderClock() {
  const el = $("#clock"); if (!el) return;
  const sec = Math.ceil(T.clockLeft / 1000), txt = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
  const sp = el.querySelector("span"); if (sp.textContent !== txt) sp.textContent = txt;
  el.classList.toggle("low", sec <= 60); el.classList.toggle("crit", sec <= 10);
  el.setAttribute("aria-label", `Restzeit der Partie: ${txt}`);
}
