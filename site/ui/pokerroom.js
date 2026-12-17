// Raum am Pokertisch: vorab gerechnetes Bild (assets/poker/<optik>/<ort>-<quer|hoch>.webp), darüber eine stumme Videoschleife des oberen Teils –
// Feuer, Neonlicht, Kerzen. Das Video spielt der Videochip des Geräts ab, gezeichnet wird dafür nichts. Es hält an, sobald niemand
// hinschaut: Fenster offen, App im Hintergrund, 25 s nichts angetippt, „Bewegter Raum“ aus oder weniger Bewegung gewünscht.
import { view } from "./pokerview.js";
import * as fx from "./fx.js";

const IDLE = 25e3;
const load = src => new Promise((ok, no) => { const i = new Image(); i.decoding = "async"; i.alt = ""; i.draggable = false; i.onload = () => (i.decode ? i.decode().catch(() => { }) : Promise.resolve()).then(() => ok(i)); i.onerror = () => no(new Error("Bild fehlt: " + src)); i.src = src; });
// Bild schon im Menü holen, damit der Raum beim Hinsetzen sofort da ist
const still = (look, place, fmt) => load(`assets/poker/${look}/${place}-${fmt}.webp`).catch(e => { if (look === "foto") throw e; return load(`assets/poker/foto/${place}-${fmt}.webp`); });
export const preloadRoom = (place, look) => still(look, place, innerWidth >= innerHeight ? "quer" : "hoch").catch(() => { });

export function createRoom(root, place, { look = "foto", moving = true, onResize = null } = {}) {
  const box = root.querySelector(".pk-room"), glow = document.createElement("i"); glow.className = "pk-glow"; box.append(glow);
  let v = null, key = "", img = null, vid = null, url = "", gone = false, held = false, plain = !moving, idle = false, idleT = 0, startT = 0, frame = 0; const off = new AbortController();
  const size = () => { if (!v) return; for (const e of [img, vid]) if (e) { e.style.width = v.img.w.toFixed(1) + "px"; e.style.left = ((v.w - v.img.w) / 2).toFixed(1) + "px"; e.style.top = ((v.h - v.img.h) / 2).toFixed(1) + "px"; if (e === img) e.style.height = v.img.h.toFixed(1) + "px"; } };
  const run = () => !gone && !held && !plain && !idle && !document.hidden && !fx.reduced();
  const tick = () => { if (!vid) return; if (run()) vid.play().catch(() => { }); else vid.pause(); };
  const drop = () => { clearTimeout(startT); if (vid) { vid.pause(); vid.removeAttribute("src"); vid.load(); vid.remove(); vid = null; } if (url) { URL.revokeObjectURL(url); url = ""; } };
  // Das Video kommt erst, wenn der Tisch steht – als Ganzes geholt, weil es dann ohne Nachladen im Kreis läuft (auch offline)
  const film = () => { clearTimeout(startT); if (plain || gone || fx.reduced() || navigator.connection?.saveData) return; const k = key;
    startT = setTimeout(async () => { try {
      const r = await fetch(`assets/poker/${look}/${place}-${k}.mp4`); if (!r.ok) return; const b = await r.blob(); if (gone || key !== k || vid || plain) return;
      url = URL.createObjectURL(b); vid = document.createElement("video"); Object.assign(vid, { muted: true, loop: true, playsInline: true, preload: "auto", src: url, disablePictureInPicture: true }); vid.setAttribute("playsinline", ""); vid.setAttribute("aria-hidden", "true"); vid.tabIndex = -1;
      vid.addEventListener("playing", () => vid?.classList.add("on"), { once: true }); glow.before(vid); size(); tick();
    } catch { /* ohne Video bleibt das Bild */ } }, 900); };
  const fit = async () => { const w = root.clientWidth, h = root.clientHeight; if (!w || !h) return; v = view(w, h); size(); onResize?.();
    if (key === v.lay.key) return; const k = key = v.lay.key, i = await still(look, place, k); if (gone || key !== k) return; drop(); img?.remove(); img = i; box.prepend(i); size(); film(); };
  const ready = fit(); ready.catch(() => { });
  const ro = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { if (!gone) fit().catch(() => { }); }); }); ro.observe(root);
  const touched = () => { clearTimeout(idleT); idleT = setTimeout(() => { idle = true; tick(); }, IDLE); if (idle) { idle = false; tick(); } };
  document.addEventListener("visibilitychange", tick, { signal: off.signal }); for (const e of ["pointerdown", "keydown"]) addEventListener(e, touched, { signal: off.signal, passive: true }); touched();
  return {
    ready, view: () => v, get playing() { return !!vid && !vid.paused; },
    still(on) { held = on; tick(); },
    plain(on) { plain = on; if (on) drop(); else if (!vid) film(); tick(); },
    mood(on) { glow.classList.toggle("on", on); },
    dispose() { gone = true; off.abort(); ro.disconnect(); clearTimeout(idleT); cancelAnimationFrame(frame); drop(); },
  };
}
