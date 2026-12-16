// Animationen: Kartenflug, Sprechblasen, Farbwelle, Konfetti, Hochzählen. Nur transform/opacity, 60 fps-tauglich.
import { numFmt, t } from "./i18n.js";
export const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
let speed = 1;
export const setSpeed = s => { speed = s === "schnell" ? 0.55 : s === "ruhig" ? 1.35 : 1; };
export const dur = ms => reduced() ? 1 : Math.round(ms * speed);
// Spieltempo (Bedenkzeit der Bots usw.) – bleibt auch bei „Bewegung reduzieren“ erhalten, sonst wird das Spiel unlesbar
export const pace = ms => Math.round(ms * speed);
export const wait = ms => new Promise(r => setTimeout(r, dur(ms)));
const layer = () => document.getElementById("layer");
// Gesicht reagiert kurz: "ouch" (Schreck) oder "joy" (Freude). el: das Element mit dem Gesicht darin
export function react(el, kind, ms = 1700) {
  if (!el) return; el.classList.remove("ouch", "joy"); el.classList.add(kind);
  clearTimeout(el._react); el._react = setTimeout(() => el.classList.remove(kind), ms);
}
// Ende einer Animation – ältere WebViews kennen Animation.finished nicht
const done = anim => anim.finished || new Promise(r => { anim.onfinish = r; anim.oncancel = r; });

// Karte von Rechteck a nach Rechteck b fliegen lassen (Bogen + Drehung)
export const TILT = 48;                                        // Neigung der Tischebene (Grad) – wie .mid im CSS
export const LAND = () => matchMedia("(orientation: landscape)").matches;
export function fly(html, a, b, { ms = 380, rot = 0, rot0 = 0, arc = -40, delay = 0, scale1 = 1, flipTo = null, lay = 0, pop = 1.1 } = {}) {
  if (!a || !b) return Promise.resolve();
  // Verzögerte Flüge erst bauen, wenn sie losgehen: sonst lagen alle wartenden Karten als großer Packen auf dem Stapel
  if (delay > 0) return wait(delay).then(() => fly(html, a, b, { ms, rot, rot0, arc, scale1, flipTo, lay, pop }));
  const el = document.createElement("div");
  el.className = "fly"; el.innerHTML = html;
  el.style.width = a.width + "px"; el.style.height = a.height + "px";
  layer().appendChild(el);
  const sx = b.width / a.width * scale1, sy = b.height / a.height * scale1;
  const dx = b.left - a.left + (b.width - a.width) / 2, dy = b.top - a.top + (b.height - a.height) / 2;
  // Reihenfolge wie am Tisch: erst in der Kartenebene drehen, dann kippen (lay = flach auf die Tischebene legen)
  const t = (x, y, r, s1, s2, rx, ry) => `translate(${a.left + x}px, ${a.top + y}px) perspective(1000px) rotateX(${rx}deg) rotate(${r}deg) rotateY(${ry}deg) scale(${s1}, ${s2})`;
  const ry = flipTo ? 90 : (dx > 0 ? -14 : 14), lx = lay && LAND() ? lay : 0;
  const anim = el.animate([
    { transform: t(0, 0, rot0, 1, 1, 0, 0) },
    { transform: t(dx * 0.5, dy * 0.5 + arc, (rot0 + rot) / 2, (1 + sx) / 2 * pop, (1 + sy) / 2 * pop, -16, ry), offset: 0.5 },
    ...(lx ? [{ transform: t(dx * 0.92, dy * 0.92 - 6, rot, sx * 1.06, sy * 1.06, lx * 0.55, 0), offset: 0.8 }] : []),
    { transform: t(dx, dy, rot, sx, sy, lx, 0) },
  ], { duration: dur(ms), easing: "cubic-bezier(.3,.7,.4,1)", fill: "both" });
  if (flipTo) setTimeout(() => { el.innerHTML = flipTo; }, dur(ms * 0.5));
  return done(anim).then(() => el.remove(), () => el.remove());
}
// Fenstergröße als Schlüssel für gemerkte Maße. innerWidth/innerHeight selbst abzufragen erzwingt eine Layout-Berechnung
// (am Tisch bei jedem Zug) – darum nur beim Start und wenn das Fenster sich ändert.
let vk = ""; const readView = () => { vk = `${innerWidth}x${innerHeight}`; };
if (typeof window !== "undefined") addEventListener("resize", readView);
export const viewKey = () => { if (!vk) readView(); return vk; };
export const rectOf = el => el ? el.getBoundingClientRect() : null;

// Ein Chip fliegt im hohen Bogen von a nach b und dreht sich dabei um sich selbst (Münzwurf)
export function chip(a, b, { ms = 620, delay = 0 } = {}) {
  if (!a || !b || reduced()) return Promise.resolve();
  const el = document.createElement("div"); el.className = "chip3d"; el.innerHTML = "<i></i>";
  const s = Math.max(24, Math.min(38, b.width * 0.38));
  el.style.width = el.style.height = s + "px";
  layer().appendChild(el);
  const j = () => (Math.random() - 0.5) * b.width * 0.35;
  const x0 = a.left + a.width / 2 - s / 2 + j(), y0 = a.top + a.height / 2 - s / 2 + j();
  const x1 = b.left + b.width / 2 - s / 2 + j(), y1 = b.top + b.height / 2 - s / 2 + j() * 0.6;
  const up = Math.max(-Math.max(70, Math.abs(x1 - x0) * 0.22), 6 - Math.min(y0, y1)), spin = 540 + Math.round(Math.random() * 360);
  const at = (x, y, k, r, sc) => `translate(${x}px, ${y}px) perspective(400px) rotateX(${k}deg) rotateY(${r}deg) scale(${sc})`;
  const anim = el.animate([
    { transform: at(x0, y0, 50, 0, 0.6), opacity: 0 },
    { transform: at(x0 + (x1 - x0) * 0.12, y0 + (y1 - y0) * 0.12 + up * 0.5, 30, spin * 0.2, 1), opacity: 1, offset: 0.12 },
    { transform: at((x0 + x1) / 2, (y0 + y1) / 2 + up, 10, spin * 0.6, 1.25), offset: 0.5 },
    { transform: at(x1, y1, 55, spin, 0.9), opacity: 1, offset: 0.92 },
    { transform: at(x1, y1 + 4, 60, spin, 0.85), opacity: 0 },
  ], { duration: dur(ms), delay: dur(delay), easing: "cubic-bezier(.35,.1,.45,1)", fill: "both" });
  return done(anim).then(() => el.remove(), () => el.remove());
}
export const centerRect = (r, w, h) => r ? new DOMRect(r.left + r.width / 2 - w / 2, r.top + r.height / 2 - h / 2, w, h) : null;

export function bubble(text, r, cls = "", ms = 1100) {
  if (!r) return;
  const el = document.createElement("div");
  el.className = "bubble " + cls; el.textContent = text;
  const cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), x = r.left + r.width / 2, y = r.top + r.height / 2;
  el.style.left = x + "px"; el.style.top = y + "px";
  document.body.appendChild(el);
  // Am Bildrand nicht abschneiden (z. B. Meldungen am eigenen Bild unten links). Größe NICHT sofort messen (offsetWidth
  // erzwang Stil+Layout der ganzen Seite – am Spielende der größte Hänger), sondern nach dem regulären Layout des Bildes
  // (ResizeObserver, noch vor dem Zeichnen) – dann ist auch die Übersetzung schon eingesetzt
  const ro = new ResizeObserver(([e]) => { ro.disconnect(); const b = e.borderBoxSize?.[0], w = b ? b.inlineSize : el.offsetWidth, h = b ? b.blockSize : el.offsetHeight;
    el.style.left = cl(x, w / 2 + 6, innerWidth - w / 2 - 6) + "px"; el.style.top = cl(y, h + 6, innerHeight - h / 2 - 6) + "px"; });
  ro.observe(el);
  // Bei „Bewegung reduzieren“: keine Bewegung, aber die Meldung bleibt gleich lang lesbar
  const anim = reduced()
    ? el.animate([{ transform: "translate(-50%,-80%)", opacity: 1 }, { transform: "translate(-50%,-80%)", opacity: 1, offset: 0.85 }, { transform: "translate(-50%,-80%)", opacity: 0 }], { duration: Math.round(ms * 1.3), fill: "forwards" })
    : el.animate([
      { transform: "translate(-50%,-50%) scale(.3)", opacity: 0 },
      { transform: "translate(-50%,-70%) scale(1.12)", opacity: 1, offset: 0.18 },
      { transform: "translate(-50%,-80%) scale(1)", opacity: 1, offset: 0.8 },
      { transform: "translate(-50%,-110%) scale(.9)", opacity: 0 },
    ], { duration: dur(ms), easing: "ease-out", fill: "forwards" });
  done(anim).then(() => el.remove(), () => el.remove());
}

export function wave(color, r) {
  if (!r || reduced()) return;
  const el = document.createElement("div");
  el.className = "wave";
  const size = Math.max(innerWidth, innerHeight) * 1.6;
  Object.assign(el.style, { width: size + "px", height: size + "px", left: r.left + r.width / 2 - size / 2 + "px", top: r.top + r.height / 2 - size / 2 + "px",
    background: `radial-gradient(closest-side, transparent 70%, ${color} 86%, transparent 100%)` });
  document.body.appendChild(el);
  done(el.animate([{ transform: "scale(.05)", opacity: 0.8 }, { transform: "scale(1)", opacity: 0 }], { duration: dur(700), easing: "ease-out" }))
    .then(() => el.remove(), () => el.remove());
}

export function pulse(el, scale = 1.15) {
  if (!el || reduced()) return;
  el.animate([{ transform: "scale(1)" }, { transform: `scale(${scale})` }, { transform: "scale(1)" }], { duration: dur(380), easing: "ease-out", composite: "add" });
}
export function shake(el) {
  if (!el || reduced()) return;
  el.animate([{ transform: "translateX(0)" }, { transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "translateX(-4px)" }, { transform: "translateX(0)" }], { duration: dur(360), composite: "add" });
}

// Beben des flachen Tischs: reine Verschiebung (ohne Aufaddieren), damit sie auf der Grafikkarte läuft und nicht ruckelt
export function quake(el, amp = 8, ms = 600) {
  if (!el || reduced()) return;
  const f = [[0, 0], [-1, .5], [.85, -.7], [-.6, .45], [.4, -.3], [-.2, .15], [0, 0]];
  el.style.willChange = "transform";
  const k = 1 + amp / 250;                                         // leicht vergrößert: am Rand blitzt kein Hintergrund auf
  done(el.animate(f.map(([x, y], i) => ({ transform: `translate3d(${(x * amp).toFixed(1)}px, ${(y * amp).toFixed(1)}px, 0) scale(${i && i < f.length - 1 ? k : 1})` })), { duration: dur(ms), easing: "ease-out" }))
    .then(() => { el.style.willChange = ""; }, () => { el.style.willChange = ""; });
}
// Farbiger Schein an den Bildrändern (Treffer auf dich, Farbwahl)
export function edgeFlash(color, ms = 700, strength = 1) {
  if (reduced()) return;
  const el = document.createElement("div"); el.className = "edgeflash"; el.style.setProperty("--ef", color);
  document.body.appendChild(el);
  done(el.animate([{ opacity: 0 }, { opacity: strength, offset: .18 }, { opacity: 0 }], { duration: dur(ms), easing: "ease-out" })).then(() => el.remove(), () => el.remove());
}

// Großes Effekt-Symbol (Aussetzen, Richtungswechsel, +4 …): springt auf und fliegt optional zum Ziel
export function stamp(html, r, { cls = "", ms = 950, to = null, size = 110, spin = 0, color = null } = {}) {
  if (!r) return Promise.resolve();
  const el = document.createElement("div");
  el.className = "stamp " + cls; el.innerHTML = html;
  if (color) el.style.setProperty("--st", color);
  const x = r.left + r.width / 2 - size / 2, y = r.top + r.height / 2 - size / 2;
  Object.assign(el.style, { left: x + "px", top: y + "px", width: size + "px", height: size + "px", fontSize: Math.round(size * 0.4) + "px" });
  document.body.appendChild(el);
  const dx = to ? to.left + to.width / 2 - (x + size / 2) : 0, dy = to ? to.top + to.height / 2 - (y + size / 2) : 0;
  const anim = reduced()
    ? el.animate([{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: Math.round(ms * 1.2), fill: "forwards" })
    : el.animate([
      { transform: `scale(.2) rotate(${-20 - spin}deg)`, opacity: 0 },
      { transform: `scale(1.18) rotate(${-spin * 0.3}deg)`, opacity: 1, offset: 0.22 },
      { transform: "scale(1) rotate(0deg)", opacity: 1, offset: 0.62 },
      to ? { transform: `translate(${dx}px, ${dy}px) scale(.25)`, opacity: 0.25 } : { transform: "scale(1.35)", opacity: 0 },
    ], { duration: dur(ms), easing: "cubic-bezier(.3,.7,.4,1)", fill: "forwards" });
  return done(anim).then(() => el.remove(), () => el.remove());
}

// Aufprall-Ring in Kartenfarbe (z. B. wenn eine Karte auf der Ablage landet)
export function ring(color, r, { size = 1.9, ms = 520, flat = false } = {}) {
  if (!r || reduced()) return;
  const el = document.createElement("div"); el.className = "impact";
  const d = Math.max(r.width, r.height) * 1.1;
  Object.assign(el.style, { left: r.left + r.width / 2 - d / 2 + "px", top: r.top + r.height / 2 - d / 2 + "px", width: d + "px", height: d + "px", borderColor: color, boxShadow: `0 0 18px ${color}, inset 0 0 12px ${color}` });
  document.body.appendChild(el);
  const base = flat && LAND() ? "perspective(1000px) rotateX(58deg) " : "";
  done(el.animate([{ transform: base + "scale(.6)", opacity: 0.95 }, { transform: base + `scale(${size})`, opacity: 0 }], { duration: dur(ms), easing: "ease-out" })).then(() => el.remove(), () => el.remove());
}

// Funken-Strahlen rund um ein Rechteck
export function burst(r, color = "#ffc23d", n = 12, reach = 1) {
  if (!r || reduced()) return;
  n = Math.max(4, Math.round(n * LEAN));                                // schlanker (0.41.2): halb so viele Funken – sieht kaum anders aus
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2, r0 = Math.max(r.width, r.height) / 2;
  for (let i = 0; i < n; i++) {
    const el = document.createElement("div"); el.className = "fxspark"; el.style.background = color;
    el.style.left = cx + "px"; el.style.top = cy + "px";
    const a = i / n * 360 + Math.random() * 12, d = (r0 + 24 + Math.random() * 22) * reach;
    document.body.appendChild(el);
    done(el.animate([{ transform: `rotate(${a}deg) translateX(${r0 * 0.6}px) scaleX(.3)`, opacity: 1 }, { transform: `rotate(${a}deg) translateX(${d}px) scaleX(1)`, opacity: 0 }],
      { duration: dur(560), easing: "cubic-bezier(.2,.8,.3,1)" })).then(() => el.remove(), () => el.remove());
  }
}

// Mischen: die Karten des Stapels fächern kurz auseinander und schieben sich wieder zusammen
export function riffle(pile, ms = 650) {
  if (!pile || reduced()) return Promise.resolve();
  const cs = [...pile.querySelectorAll(".c")];
  return Promise.all(cs.map((c, i) => { const s = i % 2 ? 1 : -1; return done(c.animate([
    { transform: "translate(0,0) rotate(0deg)" },
    { transform: `translate(${s * 24}px, -8px) rotate(${s * 12}deg)`, offset: 0.3 },
    { transform: `translate(${-s * 14}px, -4px) rotate(${-s * 6}deg)`, offset: 0.65 },
    { transform: "translate(0,0) rotate(0deg)" }], { duration: dur(ms), easing: "ease-in-out", composite: "add" })); }));
}

// Karten kurz hüpfen lassen (z. B. spielbare Karten, wenn man dran ist)
export function hop(els, h = 14) {
  if (reduced()) return;
  els.forEach((el, i) => el.animate([{ transform: "translateY(0)" }, { transform: `translateY(${-h}px)` }, { transform: "translateY(0)" }],
    { duration: dur(360), delay: dur(i * 55), easing: "ease-out", composite: "add" }));
}

// Kleines Aufploppen (neue Karte im Gegner-Fächer, Zähler)
export function popIn(el) {
  if (!el || reduced()) return;
  el.animate([{ transform: "translateY(-14px) scale(.3)", opacity: 0 }, { transform: "translateY(0) scale(1)", opacity: 1 }], { duration: dur(280), easing: "cubic-bezier(.3,1.4,.5,1)", composite: "add" });
}

export function countUp(el, from, to, ms = 900, fmt = numFmt) {
  if (!el) return Promise.resolve();
  if (reduced() || from === to) { el.textContent = fmt(to); return Promise.resolve(); }
  return new Promise(res => {
    const t0 = performance.now(), d = dur(ms);
    const step = t => { const k = Math.min(1, (t - t0) / d), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(Math.round(from + (to - from) * e)); if (k < 1) requestAnimationFrame(step); else res(); };
    requestAnimationFrame(step);
  });
}

// Effekte schlanker (Nutzer: „das ganze etwas schlanker“): Teilchenzahl halbiert – jedes Teilchen kostet am Handy Rechenzeit
const LEAN = .5;
// Konfetti / Chipregen auf dem Canvas
let parts = [], running = false;
export function confetti({ n = 140, x = innerWidth / 2, y = innerHeight * 0.35, chips = false, colors = ["#e23a45", "#f2a900", "#17a868", "#2a6ae6", "#fff"] } = {}) {
  if (reduced()) return;
  n = Math.round(n * LEAN);                                             // schlanker (0.41.2): halb so viele Teilchen auf der Vollbild-Fläche
  const cv = document.getElementById("fx"); if (!cv) return;
  // Größe nur bei Bedarf setzen (das Setzen löscht laufendes Konfetti); nach dem Ende wieder auf 0 – sonst blieb eine
  // unsichtbare Vollbild-Fläche über dem Tisch liegen, die in jedem Bild mit zusammengesetzt wird
  const dpr = Math.min(2, devicePixelRatio || 1), W = Math.round(innerWidth * dpr), H = Math.round(innerHeight * dpr);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = 4 + Math.random() * 9;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 7, r: Math.random() * 6.3, vr: (Math.random() - 0.5) * 0.3,
      w: chips ? 14 : 6 + Math.random() * 6, h: chips ? 14 : 4 + Math.random() * 5, c: chips ? "#ffc23d" : colors[i % colors.length], chip: chips, life: 0 });
  }
  if (running) return;
  running = true;
  const ctx = cv.getContext("2d");
  const tick = () => {
    const w = cv.width / dpr, h = cv.height / dpr;                   // nicht innerWidth/innerHeight: das erzwänge in jedem Bild ein Layout
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    parts = parts.filter(p => p.y < h + 40 && p.life < 400);
    for (const p of parts) {
      p.life++; p.vy += 0.32; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
      if (p.chip) { ctx.scale(1, Math.abs(Math.cos(p.r * 2)) * 0.9 + 0.1); ctx.fillStyle = "#ff9500"; ctx.beginPath(); ctx.arc(0, 0, 8, 0, 7); ctx.fill(); ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(0, 0, 6, 0, 7); ctx.fill(); }
      else { ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); }
      ctx.restore();
    }
    if (parts.length) requestAnimationFrame(tick); else { running = false; cv.width = cv.height = 0; }
  };
  requestAnimationFrame(tick);
}

export function toast(text, ms = 2600) {
  const el = document.createElement("div"); el.className = "toast"; el.setAttribute("role", "status"); el.textContent = text;
  document.body.appendChild(el); setTimeout(() => el.remove(), ms);
}
