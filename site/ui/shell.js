// Gemeinsames der App-Seiten: Spielstand P, Hilfen (esc, fmt, Symbole), Seitenrahmen (screen, topbar), Speichern, Vollbild.
import { levelOf } from "../engine/progress.js";
import { LOGO_SVG, installDefs, setBack } from "./cardart.js";
import { faceSeed, lookOf } from "../engine/cosmetics.js";
import * as store from "./store.js";
import * as fx from "./fx.js";
import { faceSvg } from "./avatar.js";
import { setSound, setVolume, setPack } from "./sound.js";
import { setLang, numFmt } from "./i18n.js";
import { go } from "./app.js";
export const MIC = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>`;

installDefs();
export const P = store.load();
setLang(P.settings.lang);                        // vor dem ersten Bild: Sprache (Standard: Systemsprache)
export const $ = s => document.querySelector(s);
export const esc = t => String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const fmt = n => numFmt(Math.round(n));
export const lvl = () => levelOf(P.exp);
export const BOTS = ["Ada", "Bo", "Cem", "Dana", "Emil", "Fia", "Gus", "Hanna", "Ivo", "Juna", "Kai", "Lio"];
export const MODE_ART = {
  grund: [["#7b5cff", "#4528c9"], [{ k: "n", c: 0, v: 7 }, { k: "n", c: 3, v: 2 }]],
  tagesdeck: [["#ffc23d", "#c4621a"], [{ k: "n", c: 1, v: 1 }, { k: "w", c: -1 }]],
  tag: [["#f75fa8", "#7a3fd1"], [{ k: "n", c: 3, v: 0 }, { k: "n", c: 1, v: 7 }]],
  doppel: [["#ff7a59", "#d6336c"], [{ k: "clear", c: 1 }, { k: "w4", c: -1 }]],
  paar: [["#19b884", "#0b7a72"], [{ k: "d2", c: 2 }, { k: "n", c: 2, v: 5 }]],
  startwahl: [["#2fa4ff", "#2948c9"], [{ k: "n", c: 1, v: 9 }, { k: "w", c: -1 }]],
  woche: [["#ffb020", "#e2541c"], [{ k: "punch", c: -1 }, { k: "fuse", c: 0 }]],
  wochenende: [["#ff8a1f", "#b0246a"], [{ k: "w6", c: -1 }, { k: "n", c: 1, v: 7 }]],
  eskalation: [["#ff4d6d", "#9b1b5a"], [{ k: "w6", c: -1 }, { k: "wr4", c: -1 }]],
  nachbar: [["#00c2b8", "#1d6fa3"], [{ k: "rev", c: 3 }, { k: "skip", c: 0 }]],
  ueberleben: [["#7d8590", "#2d3340"], [{ k: "swap", c: -1 }, { k: "half", c: -1 }]],
  labor: [["#c56bff", "#6a2bc9"], [{ k: "trick", c: -1 }, { k: "press", c: -1 }]],
};
export const ICON = {
  note: `<svg viewBox="0 0 24 24" fill="none" stroke="#8ec5ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/></svg>`,
  gearw: `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/></svg>`,
  gear: `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>`,
  cup: `<svg viewBox="0 0 24 24" fill="none" stroke="#ffc23d" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3M12 14v4M8 21h8M9 18h6"/></svg>`,
  user: `<svg viewBox="0 0 24 24" fill="none" stroke="#9ff5c8" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/></svg>`,
  book: `<svg viewBox="0 0 24 24" fill="none" stroke="#8ec5ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M8 7h7M8 11h7"/></svg>`,
  road: `<svg viewBox="0 0 24 24" fill="none" stroke="#ffd98a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21l3-18M19 21L16 3M12 5v2M12 11v2M12 17v2"/></svg>`,
  gift: `<svg viewBox="0 0 24 24" fill="none" stroke="#ffc23d" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="5" rx="1"/><path d="M5 13v8h14v-8M12 8v13M12 8c-2-4-6-4-6-1.5S9 8 12 8c3 0 6 0 6-1.5S14 4 12 8"/></svg>`,
  bag: `<svg viewBox="0 0 24 24" fill="none" stroke="#ffc23d" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8h14l-1.2 12H6.2z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>`,
  coins: `<svg viewBox="0 0 24 24" fill="none" stroke="#9ff5c8" stroke-width="2" stroke-linecap="round"><ellipse cx="9" cy="7" rx="6" ry="3"/><path d="M3 7v4c0 1.7 2.7 3 6 3s6-1.3 6-3V7"/><path d="M9 17c0 1.7 2.7 3 6 3s6-1.3 6-3v-4c0-1.7-2.7-3-6-3"/></svg>`,
  puzzle: `<svg viewBox="0 0 24 24" fill="none" stroke="#9ef0c4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h4a2 2 0 1 1 4 0h4v4a2 2 0 1 1 0 4v4H4v-4a2 2 0 1 0 0-4z"/></svg>`,
  flag: `<svg viewBox="0 0 24 24" fill="none" stroke="#ffd56a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>`,
  globe: `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18"/></svg>`,
  eye: `<svg viewBox="0 0 24 24" fill="none" stroke="#ffb27a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="3"/></svg>`,
  shield: `<svg viewBox="0 0 24 24" fill="none" stroke="#f7a8ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/></svg>`,
};

// ---------- Rahmen ----------
export function topbar(mode = "app") {
  document.body.dataset.theme = P.settings.theme;
  setBack(lookOf(P).back);                        // jede Seite: Rücken passend zur Auswahl (auch nach Import/Zurücksetzen)
  const tb = $("#topbar");
  if (mode === "none") { tb.hidden = true; return; }
  tb.hidden = false;
  const L = lvl();
  tb.innerHTML = `<button class="logo" data-go="home" aria-label="Startseite">${location.hash && location.hash !== "#home" ? `<span class="up" aria-hidden="true">‹</span>` : ""}${LOGO_SVG(30)}<span translate="no">UNOK</span></button>
    <button class="mechip" data-go="profil" aria-label="Profil: ${esc(P.name)}, Level ${L.level}"><span class="avatar ${frameCls()}">${myFace()}</span><span class="mc-t"><b>${esc(P.name)}</b><span class="mc-bar"><i style="width:${(L.into / L.need * 100).toFixed(0)}%"></i></span></span><span class="mc-lv">${L.level}</span></button><div class="grow"></div>
    <button class="pill tro" data-go="trophaeen" aria-label="Trophäen: ${fmt(P.trophies.cur)}">${ICON.cup}<span>${fmt(P.trophies.cur)}</span></button>
    <button class="pill" data-kasse aria-label="Kasse: ${fmt(P.wallet.chips)} Chips"><span class="chip-ico"></span><span id="chips">${fmt(P.wallet.chips)}</span></button>
    <button class="lvl" style="--p:${(L.into / L.need * 100).toFixed(0)}" data-go="profil" aria-label="Level ${L.level}"><span>${L.level}</span></button>
    <button class="icon-btn" data-go="einst" aria-label="Einstellungen">${ICON.gear}</button>`;
  bindGo(tb); tb.querySelector("[data-kasse]").onclick = () => { const b = document.querySelector("#screen [data-kasse]"); if (b) b.click(); else import("./kasse.js").then(m => m.kasse()); };
}
// Menü, aus dem man zuletzt kam (Startseite, UNOK, Poker): dorthin führt „Zurück“ auf den gemeinsamen Seiten
let hub = "home";
export const setHub = h => { hub = h; };
export function bindGo(root) { root.querySelectorAll("[data-go]").forEach(b => b.onclick = () => go(b.dataset.go === "hub" ? hub : b.dataset.go)); }
export const pl = (n, one, many) => `${fmt(n)} ${n === 1 ? one : many}`;
// Scrollposition VOR dem Austausch zurücksetzen: danach gesetzt, erzwang sie ein sofortiges Layout der neuen Seite – und
// pageLayout() verschob gleich darauf alles wieder (zweites Layout)
export function screen(html, cls = "") { const s = $("#screen"); s.scrollTop = 0; s.className = cls + (document.body.dataset.slide ? " to-" + document.body.dataset.slide : ""); document.body.dataset.slide = ""; s.innerHTML = html; if (!cls) pageLayout(s); bindGo(s); return s; }
// Einheitlicher Aufbau aller Unterseiten: „Zurück“ + Titel in einer Kopfzeile; jeder Abschnitt (ab h3 bzw. weiterem h2)
// in einer Papier-Karte. Elemente werden nur umgehängt (nicht neu erzeugt) – Verweise und Ereignisse bleiben gültig.
export function pageLayout(s) {
  const back = s.querySelector(":scope > .back"), title = back?.nextElementSibling;
  if (back && title?.tagName === "H2") { const hd = document.createElement("div"); hd.className = "pghead"; back.before(hd); hd.append(back, title); }
  let card = null;
  for (const el of [...s.children]) {
    if (el.classList.contains("pghead")) continue;
    if (el.tagName === "H3" || (el.tagName === "H2" && !el.classList.contains("keep"))) { card = document.createElement("section"); card.className = "card"; el.before(card); }
    else if (el.classList.contains("note") || el.tagName === "INPUT" && el.type === "file") { card = null; continue; }
    if (card) card.append(el);
  }
}
export const backLink = `<button class="back" data-go="hub">‹ Zurück</button>`;
export let saveWarned = false;
export function save() { if (store.save()) { saveWarned = false; return; } if (!saveWarned) { saveWarned = true; fx.toast("Speichern im Browser nicht möglich – Spielstand geht beim Schließen verloren.", 5000); } }


// ---------- Vollbild ----------
// Handy-Browser: beim ersten Tippen (und nach dem Verlassen beim nächsten) ins Vollbild, dazu quer festhalten.
// Braucht eine echte Nutzergeste – pointerdown zählt bei Touch nicht, darum pointerup. Installiert (display fullscreen) nicht nötig.
export const fsRoot = document.documentElement;
export const fsReq = fsRoot.requestFullscreen || fsRoot.webkitRequestFullscreen;
export const fsOn = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
export const FS_APP = matchMedia("(display-mode: fullscreen)").matches && !(document.fullscreenElement || document.webkitFullscreenElement);
export const fsApp = () => FS_APP;
export const fsTouch = matchMedia("(pointer: coarse)").matches;
// window.screen: „screen“ ist in dieser Datei die Seiten-Funktion
// Lage des Geräts: quer und hochkant gehen beide (Wahl in den Optionen am Tisch: automatisch, quer, hoch). Festhalten geht nur im
// Vollbild und nicht auf iPhones – dort dreht sich alles mit dem Gerät.
let lie = "";
export const canTurn = fsTouch && !!window.screen.orientation?.lock;
const turn = () => { if (!canTurn || !fsOn() && !fsApp()) return; try { window.screen.orientation.lock(lie)?.catch(() => {}); } catch { /* nicht unterstützt */ } };
export function hold() { const want = { quer: "landscape", hoch: "portrait" }[P.settings.lage] || "any"; document.body.classList.toggle("allow-portrait", want !== "landscape"); if (want !== lie) { lie = want; turn(); dispatchEvent(new Event("fk-lage")); } }
hold();
export function enterFs() {
  if (!fsReq || fsOn() || fsApp()) return;
  try { Promise.resolve(fsReq.call(fsRoot, { navigationUI: "hide" })).then(turn, () => {}); } catch { /* abgelehnt */ }
}
export function exitFs() { if (!fsOn()) return; try { Promise.resolve((document.exitFullscreen || document.webkitExitFullscreen).call(document)).catch(() => {}); } catch { /* egal */ } }
if (fsReq && fsTouch) document.addEventListener("pointerup", e => { if (P.settings.fullscreen && !e.target.closest?.('[data-k="fullscreen"]')) enterFs(); }, true);   // der Schalter selbst entscheidet
setSound(P.settings.sound); setVolume(P.settings.volume, P.settings.groupVol); setPack(P.settings.soundPack); fx.setSpeed(P.settings.speed);

export const myFace = () => faceSvg(faceSeed(P.name, lookOf(P).face));
export const frameCls = () => { const f = lookOf(P).frame; return f === "none" ? "" : "fr fr-" + f; };
