// Optik des Pokertischs: dieselben drei Orte in fünf Zeichenarten. Jede hat ihre Raumbilder (assets/poker/<optik>/), eigene Karten, Chips
// und Schilder. Comic, Zeichentrick und Strich kommen ohne Lichtberechnung aus – sie laufen auch auf schwachen Geräten leicht.
import * as modal from "./modal.js";
import { P, save } from "./shell.js";
import { setArt } from "./pokerart.js";
import { play as snd } from "./sound.js";

export const LOOKS = {
  foto: { name: "Foto", text: "Wie echt fotografiert" },
  comic: { name: "Comic", text: "Tusche, Raster, Knallfarben" },
  spiel: { name: "Spielspaß", text: "Rund und bunt in 3D" },
  trick: { name: "Zeichentrick", text: "Flach wie im Trickfilm" },
  strich: { name: "Strich", text: "Nur eine Linie" },
};
// Am Tisch gilt die Optik des Kapitels, sonst die eingestellte
export const lookNow = (seat = null) => seat?.look && LOOKS[seat.look] ? seat.look : P.settings.stil;
export const applyLook = k => { setArt(k); return k; };
// Auswahl mit Bildern. done(): nach einem Wechsel
export function lookSheet(done, { onclose = null } = {}) {
  const now = P.settings.stil, sh = modal.open(`<h2>Optik</h2><div class="lk-grid" role="radiogroup" aria-label="Optik">${Object.entries(LOOKS).map(([k, v]) => `<button class="lk ${k === now ? "pick" : ""}" role="radio" aria-checked="${k === now}" data-lk="${k}"><img src="assets/poker/${k}/hof.webp" alt="" width="480" height="300" draggable="false"><span><b>${v.name}</b><small>${v.text}</small></span></button>`).join("")}</div>`, { center: true, cls: "looks", onclose });
  sh.querySelectorAll("[data-lk]").forEach(b => b.onclick = () => { const k = b.dataset.lk, neu = k !== P.settings.stil; P.settings.stil = k; save(); snd("click"); modal.close(); if (neu) done?.(k); });
}
