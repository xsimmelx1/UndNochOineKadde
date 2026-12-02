// Animationen: Kartenflug, Sprechblasen, Farbwelle, Konfetti, Hochzählen. Nur transform/opacity, 60 fps-tauglich.
const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
let speed = 1;
export const setSpeed = s => { speed = s === "schnell" ? 0.55 : 1; };
export const dur = ms => reduced() ? 1 : Math.round(ms * speed);
// Spieltempo (Bedenkzeit der Bots usw.) – bleibt auch bei „Bewegung reduzieren“ erhalten, sonst wird das Spiel unlesbar
export const pace = ms => Math.round(ms * speed);
export const wait = ms => new Promise(r => setTimeout(r, dur(ms)));
const layer = () => document.getElementById("layer");
// Ende einer Animation – ältere WebViews kennen Animation.finished nicht
const done = anim => anim.finished || new Promise(r => { anim.onfinish = r; anim.oncancel = r; });

// Karte von Rechteck a nach Rechteck b fliegen lassen (Bogen + Drehung)
export function fly(html, a, b, { ms = 380, rot = 0, rot0 = 0, arc = -40, delay = 0, scale1 = 1, flipTo = null } = {}) {
  if (!a || !b) return Promise.resolve();
  const el = document.createElement("div");
  el.className = "fly"; el.innerHTML = html;
  el.style.width = a.width + "px"; el.style.height = a.height + "px";
  layer().appendChild(el);
  const sx = b.width / a.width * scale1, sy = b.height / a.height * scale1;
  const dx = b.left - a.left + (b.width - a.width) / 2, dy = b.top - a.top + (b.height - a.height) / 2;
  const t = (x, y, r, s1, s2) => `translate(${a.left + x}px, ${a.top + y}px) rotate(${r}deg) scale(${s1}, ${s2})`;
  const anim = el.animate([
    { transform: t(0, 0, rot0, 1, 1) },
    { transform: t(dx * 0.5, dy * 0.5 + arc, (rot0 + rot) / 2, (1 + sx) / 2 * 1.08, (1 + sy) / 2 * 1.08), offset: 0.5 },
    { transform: t(dx, dy, rot, sx, sy) },
  ], { duration: dur(ms), delay: dur(delay), easing: "cubic-bezier(.3,.7,.4,1)", fill: "forwards" });
  if (flipTo) setTimeout(() => { el.innerHTML = flipTo; }, dur(delay + ms * 0.5));
  return done(anim).then(() => el.remove(), () => el.remove());
}
export const rectOf = el => el ? el.getBoundingClientRect() : null;
export const centerRect = (r, w, h) => r ? new DOMRect(r.left + r.width / 2 - w / 2, r.top + r.height / 2 - h / 2, w, h) : null;

export function bubble(text, r, cls = "", ms = 1100) {
  if (!r) return;
  const el = document.createElement("div");
  el.className = "bubble " + cls; el.textContent = text;
  el.style.left = r.left + r.width / 2 + "px"; el.style.top = r.top + r.height / 2 + "px";
  document.body.appendChild(el);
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

export function countUp(el, from, to, ms = 900, fmt = n => n.toLocaleString("de-DE")) {
  if (!el) return Promise.resolve();
  if (reduced() || from === to) { el.textContent = fmt(to); return Promise.resolve(); }
  return new Promise(res => {
    const t0 = performance.now(), d = dur(ms);
    const step = t => { const k = Math.min(1, (t - t0) / d), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(Math.round(from + (to - from) * e)); if (k < 1) requestAnimationFrame(step); else res(); };
    requestAnimationFrame(step);
  });
}

// Konfetti / Chipregen auf dem Canvas
let parts = [], running = false;
export function confetti({ n = 140, x = innerWidth / 2, y = innerHeight * 0.35, chips = false, colors = ["#e23a45", "#f2a900", "#17a868", "#2a6ae6", "#fff"] } = {}) {
  if (reduced()) return;
  const cv = document.getElementById("fx"); if (!cv) return;
  const dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = 4 + Math.random() * 9;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 7, r: Math.random() * 6.3, vr: (Math.random() - 0.5) * 0.3,
      w: chips ? 14 : 6 + Math.random() * 6, h: chips ? 14 : 4 + Math.random() * 5, c: chips ? "#ffc23d" : colors[i % colors.length], chip: chips, life: 0 });
  }
  if (running) return;
  running = true;
  const ctx = cv.getContext("2d");
  const tick = () => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, innerWidth, innerHeight);
    parts = parts.filter(p => p.y < innerHeight + 40 && p.life < 400);
    for (const p of parts) {
      p.life++; p.vy += 0.32; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
      if (p.chip) { ctx.scale(1, Math.abs(Math.cos(p.r * 2)) * 0.9 + 0.1); ctx.fillStyle = "#ff9500"; ctx.beginPath(); ctx.arc(0, 0, 8, 0, 7); ctx.fill(); ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(0, 0, 6, 0, 7); ctx.fill(); }
      else { ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); }
      ctx.restore();
    }
    if (parts.length) requestAnimationFrame(tick); else { running = false; ctx.clearRect(0, 0, innerWidth, innerHeight); }
  };
  requestAnimationFrame(tick);
}

export function toast(text, ms = 2600) {
  const el = document.createElement("div"); el.className = "toast"; el.textContent = text;
  document.body.appendChild(el); setTimeout(() => el.remove(), ms);
}
