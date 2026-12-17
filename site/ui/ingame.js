// Optionen am laufenden Tisch – für UNOK und Poker gleich: nur, was mitten im Spiel sinnvoll ist und sofort wirkt.
// Alles andere (Kulisse, Soundpaket, Uhren …) steht weiter in den Einstellungen.
import { P, save, fsReq, fsApp, enterFs, exitFs, canTurn, hold } from "./shell.js";
import { setSound, setVolume, preview } from "./sound.js";
import * as fx from "./fx.js";

const LIES = [["auto", "Auto"], ["quer", "Quer"], ["hoch", "Hoch"]];
export const SPEEDS = [["ruhig", "Ruhig"], ["normal", "Normal"], ["schnell", "Schnell"]];
const sw = (k, label, on) => `<button class="og-sw ${on ? "on" : ""}" data-og="${k}" aria-pressed="${!!on}"><span>${label}</span><i class="sw"></i></button>`;
// game: "unok" | "poker"; online: Tempo und Nachrichten laufen dort über den Server, das Automatische Ziehen gilt je Raum
export function optsHtml(game, { online = false } = {}) {
  const st = P.settings;
  return `<div class="og"><div class="og-vol">${sw("sound", "Ton", st.sound)}<input type="range" min="0" max="150" step="5" value="${st.volume}" data-ogvol aria-label="Lautstärke" ${st.sound ? "" : "disabled"}></div>
    <div class="og-seg"><span>Tempo</span><div class="seg" role="radiogroup" aria-label="Tempo">${SPEEDS.map(([v, l]) => `<button class="${st.speed === v ? "sel" : ""}" role="radio" aria-checked="${st.speed === v}" data-ogspeed="${v}">${l}</button>`).join("")}</div></div>
    ${canTurn ? `<div class="og-seg"><span>Ansicht</span><div class="seg" role="radiogroup" aria-label="Ansicht">${LIES.map(([v, l]) => `<button class="${st.lage === v ? "sel" : ""}" role="radio" aria-checked="${st.lage === v}" data-oglie="${v}">${l}</button>`).join("")}</div></div>` : ""}
    ${sw("chat", "Sprüche der Bots", st.chat)}${game === "unok" && !online ? sw("autoDraw", "Automatisch ziehen", st.autoDraw) : ""}
    ${game === "poker" ? sw("fourColor", "Vierfarbige Karten", st.fourColor) + sw("ambient", "Bewegter Raum", st.ambient) : ""}
    ${fsReq && !fsApp() ? sw("fullscreen", "Vollbild", st.fullscreen) : ""}</div>`;
}
// changed(schlüssel, wert): was der Tisch zusätzlich sofort anpassen muss
export function bindOpts(sh, changed = null) {
  const st = P.settings, vol = sh.querySelector("[data-ogvol]");
  sh.querySelectorAll("[data-og]").forEach(b => b.onclick = () => { const k = b.dataset.og, v = st[k] = !st[k]; b.classList.toggle("on", v); b.setAttribute("aria-pressed", String(v)); save();
    if (k === "sound") { setSound(v); vol.disabled = !v; if (v) preview("card"); } if (k === "fullscreen") v ? enterFs() : exitFs(); changed?.(k, v); });
  sh.querySelector("[data-oglook]")?.addEventListener("click", () => changed?.("look"));
  vol.oninput = () => { st.volume = +vol.value; setVolume(st.volume, st.groupVol); }; vol.onchange = () => { save(); preview("card"); };
  sh.querySelectorAll("[data-oglie]").forEach(b => b.onclick = () => { st.lage = b.dataset.oglie; save(); sh.querySelectorAll("[data-oglie]").forEach(x => { x.classList.toggle("sel", x === b); x.setAttribute("aria-checked", String(x === b)); }); hold(); });
  sh.querySelectorAll("[data-ogspeed]").forEach(b => b.onclick = () => { st.speed = b.dataset.ogspeed; fx.setSpeed(st.speed); save(); sh.querySelectorAll("[data-ogspeed]").forEach(x => { x.classList.toggle("sel", x === b); x.setAttribute("aria-checked", String(x === b)); }); changed?.("speed", st.speed); });
}
