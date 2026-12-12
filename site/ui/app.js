// App-Hülle: Lobby, Tischwahl, Ergebnis, Profil, Regeln & Zahlen, Fairness, Einstellungen, Stufenturnier.
import { MODES, WEEKLY, HOUSE_RULES, SPECIALS, buildConfig, weekIndex, DAY_RULES, DAY_NAMES, dayIndex, dayRulesText } from "../engine/modes.js";
import { LADDERS, QUICK_TABLES, fee, maxLoss, settle, supplyState, claimSupply, dailyState, claimDaily, canEnter, START_CHIPS, FEE_FACTOR, MIN_LOSS, SUPPLY, DAILY, COMEBACK, comebackOpen, PRACTICE, practiceState, claimPractice } from "../engine/economy.js";
import { levelOf, expFor, expNeed, recordGame, checkAchievements, ACHIEVEMENTS, UNLOCKS, unlocked, EXP_FFA, EXP_TEAM, TOURNEY, newTourney, tourneyResult, tourneyPrize, applyTrophies, TROPHY, BONUS_MIN, ROAD, medalOf, trophyFloor } from "../engine/progress.js";
import { newGame, apply, team, handPoints } from "../engine/game.js";
import { STAGES, stageName } from "../engine/bots.js";
import { rateGame, pickStages, STAGE_ELO, SKILL } from "../engine/skill.js";
import { questOf, refreshQuests, progressQuests } from "../engine/quests.js";
import { reviewGame, luckOf, starsFor } from "../engine/review.js";
import { PUZZLES, CHAPTERS, buildPuzzle, puzzleAct, hint as puzzleHint } from "../engine/puzzle.js";
import { DAILY_DECK, DAILY_POINTS, dayKey, dailyFair, dailyNames, dailyScore, recordDaily, dailySummary } from "../engine/daily.js";
import { randomHex, commitment, gameSeed } from "../engine/rng.js";
import { buildDeck, KIND_NAMES, KIND_HELP, cardPoints, COLOR_NAMES, isWild } from "../engine/cards.js";
import { cardSvg, LOGO_SVG, PAL, installDefs, shapeSvg, setBack, backSvg } from "./cardart.js";
import { COSMETICS, MAT_COLORS, FACES, faceSeed, lookOf, unlockedSet, newlyUnlocked, isUnlocked, KIND_NAMES as COS_NAMES } from "../engine/cosmetics.js";
import { startTable, stopTable, rulesHtml, tableState, tableClock, tableSave, warmCards } from "./table.js";
import { onlinePage, onlineTable, onlineReady, onlineSaved, onlineRejoin, onlineAway, onlineQuick, onlineRoute } from "./online.js";
import * as store from "./store.js";
import * as fx from "./fx.js";
import * as modal from "./modal.js";
import { faceSvg } from "./avatar.js";
import { record, canRecord } from "./recorder.js";
import { play as snd, setSound, unlock, SOUNDS, OWN_MAX_MB, OWN_MAX_S, sfxState, setOwnFile, setSfx, clearOwnSounds, preview, SOUND_KEYS, setVolLive } from "./sound.js";
const MIC = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>`;

installDefs();
const P = store.load();
const $ = s => document.querySelector(s);
const esc = t => String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const fmt = n => Math.round(n).toLocaleString("de-DE");
const lvl = () => levelOf(P.exp);
const BOTS = ["Ada", "Bo", "Cem", "Dana", "Emil", "Fia", "Gus", "Hanna", "Ivo", "Juna", "Kai", "Lio"];
const MODE_ART = {
  grund: [["#7b5cff", "#4528c9"], [{ k: "n", c: 0, v: 7 }, { k: "n", c: 3, v: 2 }]],
  tagesdeck: [["#ffc23d", "#c4621a"], [{ k: "n", c: 1, v: 1 }, { k: "w", c: -1 }]],
  tag: [["#f75fa8", "#7a3fd1"], [{ k: "n", c: 3, v: 0 }, { k: "n", c: 1, v: 7 }]],
  doppel: [["#ff7a59", "#d6336c"], [{ k: "clear", c: 1 }, { k: "w4", c: -1 }]],
  paar: [["#19b884", "#0b7a72"], [{ k: "d2", c: 2 }, { k: "n", c: 2, v: 5 }]],
  startwahl: [["#2fa4ff", "#2948c9"], [{ k: "n", c: 1, v: 9 }, { k: "w", c: -1 }]],
  woche: [["#ffb020", "#e2541c"], [{ k: "punch", c: -1 }, { k: "fuse", c: 0 }]],
  eskalation: [["#ff4d6d", "#9b1b5a"], [{ k: "w6", c: -1 }, { k: "wr4", c: -1 }]],
  nachbar: [["#00c2b8", "#1d6fa3"], [{ k: "rev", c: 3 }, { k: "skip", c: 0 }]],
  ueberleben: [["#7d8590", "#2d3340"], [{ k: "swap", c: -1 }, { k: "half", c: -1 }]],
  labor: [["#c56bff", "#6a2bc9"], [{ k: "trick", c: -1 }, { k: "press", c: -1 }]],
};
const ICON = {
  gear: `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>`,
  cup: `<svg viewBox="0 0 24 24" fill="none" stroke="#ffc23d" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3M12 14v4M8 21h8M9 18h6"/></svg>`,
  user: `<svg viewBox="0 0 24 24" fill="none" stroke="#9ff5c8" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/></svg>`,
  book: `<svg viewBox="0 0 24 24" fill="none" stroke="#8ec5ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M8 7h7M8 11h7"/></svg>`,
  road: `<svg viewBox="0 0 24 24" fill="none" stroke="#ffd98a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21l3-18M19 21L16 3M12 5v2M12 11v2M12 17v2"/></svg>`,
  gift: `<svg viewBox="0 0 24 24" fill="none" stroke="#ffc23d" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="5" rx="1"/><path d="M5 13v8h14v-8M12 8v13M12 8c-2-4-6-4-6-1.5S9 8 12 8c3 0 6 0 6-1.5S14 4 12 8"/></svg>`,
  coins: `<svg viewBox="0 0 24 24" fill="none" stroke="#9ff5c8" stroke-width="2" stroke-linecap="round"><ellipse cx="9" cy="7" rx="6" ry="3"/><path d="M3 7v4c0 1.7 2.7 3 6 3s6-1.3 6-3V7"/><path d="M9 17c0 1.7 2.7 3 6 3s6-1.3 6-3v-4c0-1.7-2.7-3-6-3"/></svg>`,
  puzzle: `<svg viewBox="0 0 24 24" fill="none" stroke="#9ef0c4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h4a2 2 0 1 1 4 0h4v4a2 2 0 1 1 0 4v4H4v-4a2 2 0 1 0 0-4z"/></svg>`,
  flag: `<svg viewBox="0 0 24 24" fill="none" stroke="#ffd56a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>`,
  globe: `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18"/></svg>`,
  shield: `<svg viewBox="0 0 24 24" fill="none" stroke="#f7a8ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/></svg>`,
};

// ---------- Rahmen ----------
function topbar(mode = "app") {
  document.body.dataset.theme = P.settings.theme;
  setBack(lookOf(P).back);                        // jede Seite: Rücken passend zur Auswahl (auch nach Import/Zurücksetzen)
  const tb = $("#topbar");
  if (mode === "none") { tb.hidden = true; return; }
  tb.hidden = false;
  const L = lvl();
  tb.innerHTML = `<button class="logo" data-go="lobby" aria-label="Lobby">${LOGO_SVG(30)}<span>UNOK</span></button>
    <button class="mechip" data-go="profil" aria-label="Profil: ${esc(P.name)}, Level ${L.level}"><span class="avatar ${frameCls()}">${myFace()}</span><span class="mc-t"><b>${esc(P.name)}</b><span class="mc-bar"><i style="width:${(L.into / L.need * 100).toFixed(0)}%"></i></span></span><span class="mc-lv">${L.level}</span></button><div class="grow"></div>
    <button class="pill tro" data-go="trophaeen" aria-label="Trophäen: ${fmt(P.trophies.cur)}">${ICON.cup}<span>${fmt(P.trophies.cur)}</span></button>
    <div class="pill"><span class="chip-ico"></span><span id="chips">${fmt(P.wallet.chips)}</span></div>
    <button class="lvl" style="--p:${(L.into / L.need * 100).toFixed(0)}" data-go="profil" aria-label="Level ${L.level}"><span>${L.level}</span></button>
    <button class="icon-btn" data-go="einst" aria-label="Einstellungen">${ICON.gear}</button>`;
  bindGo(tb);
}
function bindGo(root) { root.querySelectorAll("[data-go]").forEach(b => b.onclick = () => go(b.dataset.go)); }
// tischPushed: der Tisch wurde von einer App-Seite aus als neuer Verlaufseintrag geöffnet → nach der Partie per „Zurück“ dorthin
let tischPushed = false, pendingResult = null;
function go(r) { if (location.hash !== "#" + r) { if (r === "tisch") tischPushed = true; location.hash = r; } else route(); }
// Umleitung ohne neuen Verlaufseintrag – sonst landet „Zurück“ immer wieder auf derselben Seite
function redirect(r) { if (location.hash !== "#" + r) location.replace("#" + r); else route(); }
const pl = (n, one, many) => `${fmt(n)} ${n === 1 ? one : many}`;
function screen(html, cls = "") { const s = $("#screen"); s.className = cls; s.innerHTML = html; s.scrollTop = 0; if (!cls) pageLayout(s); bindGo(s); return s; }
// Einheitlicher Aufbau aller Unterseiten: „Zurück“ + Titel in einer Kopfzeile; jeder Abschnitt (ab h3 bzw. weiterem h2)
// in einer Papier-Karte. Elemente werden nur umgehängt (nicht neu erzeugt) – Verweise und Ereignisse bleiben gültig.
function pageLayout(s) {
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
const backLink = `<button class="back" data-go="lobby">‹ Zurück</button>`;
// Hilfen für ausgelagerte Seiten (online.js)
const ui = { screen: (...a) => screen(...a), topbar: (...a) => topbar(...a), go: r => go(r), esc, backLink, fmt, get P() { return P; },
  replace: r => { history.replaceState(null, "", "#" + r); route(); },        // ohne neuen Verlaufseintrag (Zurück führt nicht an den alten Tisch)
  level: () => lvl().level, onlineBegin: (...a) => onlineBegin(...a), onlineSettle: (...a) => onlineSettle(...a) };
let saveWarned = false;
function save() { if (store.save()) { saveWarned = false; return; } if (!saveWarned) { saveWarned = true; fx.toast("Speichern im Browser nicht möglich – Spielstand geht beim Schließen verloren.", 5000); } }
// Zweiter Tab/zweites Fenster hat gespeichert: neu laden, damit kein alter Stand zurückgeschrieben wird
addEventListener("storage", e => { if (e.key === store.STORE_KEY) location.reload(); });

window.addEventListener("hashchange", route);
document.addEventListener("pointerdown", unlock, { once: true });

// ---------- Vollbild ----------
// Handy-Browser: beim ersten Tippen (und nach dem Verlassen beim nächsten) ins Vollbild, dazu quer festhalten.
// Braucht eine echte Nutzergeste – pointerdown zählt bei Touch nicht, darum pointerup. Installiert (display fullscreen) nicht nötig.
const fsRoot = document.documentElement;
const fsReq = fsRoot.requestFullscreen || fsRoot.webkitRequestFullscreen;
const fsOn = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
const FS_APP = matchMedia("(display-mode: fullscreen)").matches && !(document.fullscreenElement || document.webkitFullscreenElement);
const fsApp = () => FS_APP;
const fsTouch = matchMedia("(pointer: coarse)").matches;
// window.screen: „screen“ ist in dieser Datei die Seiten-Funktion
function enterFs() {
  if (!fsReq || fsOn() || fsApp()) return;
  try { Promise.resolve(fsReq.call(fsRoot, { navigationUI: "hide" })).then(() => { try { window.screen.orientation?.lock?.("landscape")?.catch(() => {}); } catch { /* nicht unterstützt */ } }, () => {}); } catch { /* abgelehnt */ }
}
function exitFs() { if (!fsOn()) return; try { Promise.resolve((document.exitFullscreen || document.webkitExitFullscreen).call(document)).catch(() => {}); } catch { /* egal */ } }
if (fsReq && fsTouch) document.addEventListener("pointerup", e => { if (P.settings.fullscreen && !e.target.closest?.('[data-k="fullscreen"]')) enterFs(); }, true);   // der Schalter selbst entscheidet
setSound(P.settings.sound); fx.setSpeed(P.settings.speed);

function route() {
  if (pendingResult) { const d = pendingResult; pendingResult = null; stopTable(); modal.close(); results(d); return; }
  const r = (location.hash || "#lobby").slice(1);
  if (r !== "tisch") { stopTable(); modal.close(); tischPushed = false; }
  onlineRoute(r);                                         // Online-Zustand aufräumen, wenn man die Online-Seiten verlässt
  if (r.startsWith("raetsel-")) return puzzleView(r.slice(8));
  if (r === "sammlung") return collection();
  if (r === "online" || r.startsWith("online-")) return onlinePage(ui, r.slice(6));
  ({ lobby, profil, regeln, fair: fairness, einst: settings, klaenge: sounds, turnier, trophaeen, raetsel: puzzleList, tisch: () => (tableState() ? null : onlineTable(ui) || onlineRejoin(ui) || resume() || redirect("lobby")) }[r] || lobby)();
}

// ---------- Lobby ----------
function whenText(t) {
  const d = new Date(t), now = new Date(), tm = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return "um " + tm;
  const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
  return (d.toDateString() === tomorrow.toDateString() ? "morgen " : d.toLocaleDateString("de-DE", { day: "numeric", month: "numeric" }) + " ") + tm;
}
function lobby() {
  topbar(); warmCards({ theme: P.settings.theme, mat: lookOf(P).mat });
  if (refreshQuests(P.quests, questCtx())) save();
  const L = lvl(), sup = supplyState(P.wallet), day = dailyState(P.wallet), qOpen = P.quests.slots.filter(x => !x.done), qNext = qOpen.map(x => [x, questOf(x.k)]).sort((a, b) => b[0].p / b[1].goal - a[0].p / a[1].goal)[0];
  const modes = Object.entries(MODES).map(([k, m]) => {
    const [g, cards] = MODE_ART[k], lock = L.level < m.level;
    return `<button class="mode ${lock ? "locked" : ""}" data-mode="${k}" style="--m1:${g[0]};--m2:${g[1]}">
      ${lock ? `<span class="lock">ab Level ${m.level}</span>` : P.stars[k] ? `<span class="mstars" aria-label="${P.stars[k]} von 3 Sternen">${starStr(P.stars[k])}</span>` : ""}
      <div class="art">${cards.map((c, i) => `<div class="mini" style="right:${8 + i * 26}px;top:${10 + i * 6}px;transform:rotate(${i ? -14 : 12}deg)">${cardSvg({ v: 0, ...c })}</div>`).join("")}</div>
      <b>${m.name}</b><small>${m.dailyDeck ? dailyLobbyText() : k === "woche" ? "Diese Woche: " + WEEKLY[weekIndex()].name : k === "tag" ? `${DAY_NAMES[dayIndex()]}: ${DAY_RULES[dayIndex()].name}` : m.short}</small></button>`;
  }).join("");
  const s = screen(`<div class="lobby">
    ${P.running ? `<button class="hero resume" data-resume style="width:100%;margin-bottom:10px;border-color:rgba(255,194,61,.6)"><div class="grow" style="text-align:left"><b>Partie läuft</b><br><small>${P.running.tourney ? "Turnier – " + tourneyLabel(P.tourney) : esc(MODES[P.running.mode]?.name)} – tippen zum Fortsetzen</small></div><span class="btn gold small">Weiter</span></button>` : ""}
    <div class="hero profilecard"><button class="avatar ${frameCls()}" data-go="sammlung" aria-label="Sammlung: Avatar, Kartenrücken, Spielmatte">${myFace()}</button>
      <div class="grow"><b style="font-size:18px">${esc(P.name)}</b> <small>· Level ${L.level}</small>
        <div class="bar" style="margin:6px 0 3px"><i style="width:${(L.into / L.need * 100).toFixed(0)}%"></i></div>
        <small>${L.into}/${L.need} EXP · ${pl(P.stats.wins, "Sieg", "Siege")} aus ${pl(P.stats.games, "Partie", "Partien")}</small></div>
      <button class="trobox" data-go="trophaeen">${ICON.cup}<b>${fmt(P.trophies.cur)}</b><small>${medalOf(P.trophies.best) || "Trophäen"}</small></button></div>
    ${onlineReady() ? onlineHero() : ""}
    <div class="gifts">
      <button class="gift ${day.can && unlocked(L.level, "daily") ? "on" : ""}" data-daily>${ICON.gift}<b>Tagesbonus</b><small>${!unlocked(L.level, "daily") ? "ab Level 3" : day.can ? `Tag ${day.day}: +${day.amount} Chips abholen` : "heute schon abgeholt"}</small></button>
      <button class="gift quest" data-quests>${ICON.flag}<b>Wochenaufgaben</b><small>${qNext ? `${QUEST_SLOTS_DONE()}/3 erledigt · ${qNext[1].short} ${qNext[0].p}/${qNext[1].goal}` : "alle 3 erledigt – neue ab Montag"}</small></button>
      <button class="gift ${sup.eligible ? "on" : ""}" data-supply>${ICON.coins}<b>Nachschub</b><small>${sup.eligible ? `+${SUPPLY.amount} Chips abholen` : P.wallet.chips < SUPPLY.below ? "wieder " + whenText(sup.nextAt) : `unter ${SUPPLY.below} Chips: +${SUPPLY.amount} (${sup.left}× frei)`}</small></button>
    </div>
    <h2 class="lb-h">${onlineReady() ? "Gegen Bots" : "Spielen"}</h2><div class="modes">${modes}</div>
    <nav class="tiles" aria-label="Bereiche">
      <button class="tile" data-go="turnier">${ICON.cup}Turnier</button>
      <button class="tile" data-go="trophaeen">${ICON.road}Trophäen</button>
      <button class="tile" data-go="profil">${ICON.user}Profil</button>
      <button class="tile" data-go="raetsel">${ICON.puzzle}Rätsel</button>
      <button class="tile" data-go="regeln">${ICON.book}Regeln</button>
      <button class="tile" data-go="fair">${ICON.shield}Fairness</button>
    </nav>
    <p class="note">Nur Spielgeld – nicht kaufbar, nicht auszahlbar. Keine Werbung. Alle Gegner sind als Bots markiert und sehen nur, was du auch siehst.</p></div>`, "lobbyscr");
  s.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => {
    const m = MODES[b.dataset.mode];
    if (L.level < m.level) { fx.shake(b); fx.toast(`${m.name} wird mit Level ${m.level} frei.`); return; }
    if (m.dailyDeck) return dailySheet();
    setupSheet(b.dataset.mode);
  });
  s.querySelector("[data-resume]")?.addEventListener("click", () => go("tisch"));
  s.querySelectorAll("[data-quick]").forEach(b => b.onclick = () => { onlineQuick(b.dataset.quick); go("online"); });
  s.querySelector("[data-daily]").onclick = e => {
    if (!unlocked(L.level, "daily")) return;
    const got = claimDaily(P.wallet); if (!got) return;
    save(); snd("chip", { sub: "gift" }); fx.confetti({ n: 40, chips: true, x: e.clientX, y: e.clientY }); lobby();
  };
  s.querySelector("[data-quests]").onclick = questSheet;
  s.querySelector("[data-supply]").onclick = e => {
    const got = claimSupply(P.wallet); if (!got) return;
    save(); snd("chip", { sub: "gift" }); fx.confetti({ n: 40, chips: true, x: e.clientX, y: e.clientY }); lobby();
  };
}

// ---------- Rätsel „Letzter Zug“ ----------
const PZ_NAMES = ["Ada", "Bo"];
const chapterOpen = i => i === 0 || CHAPTERS[i - 1].list.filter((_, j) => P.puzzles.solved[`${CHAPTERS[i - 1].key}-${j + 1}`]).length >= 3;
function puzzleList() {
  topbar();
  const solved = PUZZLES.filter(p => P.puzzles.solved[p.id]).length;
  const s = screen(`${backLink}<h2>Rätsel: Letzter Zug</h2>
    <p>Lege <b>alle Karten in einem einzigen Zug</b> ab – mit den echten Spielregeln. Jedes Rätsel ist geprüft lösbar. ${solved} von ${PUZZLES.length} gelöst · ★ = ohne Tipp.</p>
    ${CHAPTERS.map((ch, i) => { const open = chapterOpen(i), n = ch.list.filter((_, j) => P.puzzles.solved[`${ch.key}-${j + 1}`]).length;
      return `<h3>${i + 1}. ${ch.name} <small>${n}/${ch.list.length}</small></h3><p class="hint-s">${open ? ch.help : `Öffnet sich, wenn du 3 Rätsel aus „${CHAPTERS[i - 1].name}“ gelöst hast.`}</p>
      <div class="pz-grid">${ch.list.map((_, j) => { const id = `${ch.key}-${j + 1}`, r = P.puzzles.solved[id];
        return `<button class="pz-btn ${r ? "done" : ""}" data-pz="${id}" ${open ? "" : "disabled"} aria-label="Rätsel ${j + 1}${r ? ", gelöst" : ""}"><b>${j + 1}</b><small>${r ? (r.hint ? "✓" : "★") : ""}</small></button>`; }).join("")}</div>`; }).join("")}`);
  s.querySelectorAll("[data-pz]").forEach(b => b.onclick = () => go("raetsel-" + b.dataset.pz));
}
let PZ = null;                                            // { id, path, st, msg, hinted, hintId }
function puzzleView(id) {
  const pz = PUZZLES.find(p => p.id === id), ci = CHAPTERS.findIndex(c => c.key === pz?.ch);
  if (!pz || !chapterOpen(ci)) return redirect("raetsel");
  topbar();
  if (!PZ || PZ.id !== id) PZ = { id, path: [], st: "go", msg: "", hinted: false, hintId: null };
  const s = buildPuzzle(pz); let last = { st: "go" };
  for (const a of PZ.path) last = puzzleAct(s, a);
  const ch = CHAPTERS[ci], top = s.cards[s.discard.at(-1)], col = s.color;
  const hand = [...s.hands[0]].sort((a, b) => { const x = s.cards[a], y = s.cards[b]; return (x.c < 0 ? 9 : x.c) - (y.c < 0 ? 9 : y.c) || x.k.localeCompare(y.k) || (x.v ?? 0) - (y.v ?? 0); });
  const over = PZ.st !== "go", next = PUZZLES[PUZZLES.indexOf(pz) + 1];
  const scr = screen(`<div class="pz">
    <div class="pz-top"><button class="back" data-go="raetsel">‹ Rätsel</button><b>${ch.name} ${pz.no}/${ch.list.length}</b><small>${esc(ch.help)}</small></div>
    <div class="pz-mid">
      <div class="pz-opp">${s.hands.slice(1).map((h, i) => `<div class="pz-o"><span class="avatar sm">${faceSvg(PZ_NAMES[i])}</span><b>${PZ_NAMES[i]}</b><small>${h.length} Karten</small></div>`).join("")}</div>
      <div class="pz-pile"><div class="c">${cardSvg(top)}</div><span class="pz-col" style="background:linear-gradient(145deg,${PAL[col].a},${PAL[col].b})"><svg viewBox="-12 -12 24 24">${shapeSvg(col, 9, 'fill="#fff"')}</svg>${COLOR_NAMES[col]}</span></div>
      <div class="pz-side"><p class="pz-msg ${PZ.st}" aria-live="polite">${PZ.msg || `Du bist dran. Noch ${hand.length} Karte${hand.length === 1 ? "" : "n"}.`}</p>
        <div class="pz-btns">${PZ.st === "won" ? `<button class="btn ghost small" data-reset>Nochmal</button>` + (next ? `<button class="btn gold small" data-next>Nächstes Rätsel</button>` : `<button class="btn gold small" data-go="raetsel">Zur Übersicht</button>`) : `<button class="btn ghost small" data-undo ${PZ.path.length ? "" : "disabled"}>Zurück</button><button class="btn ghost small" data-reset ${PZ.path.length ? "" : "disabled"}>Neu</button><button class="btn ghost small" data-hint ${over ? "disabled" : ""}>Tipp</button>`}</div></div>
    </div>
    <div class="pz-hand">${hand.map(h => `<button class="c pz-c ${h === PZ.hintId ? "pz-hint" : ""}" data-id="${h}" ${over ? "disabled" : ""} aria-label="${esc(cardLabelOf(s.cards[h]))}">${cardSvg(s.cards[h])}</button>`).join("")}</div>
  </div>`, "pzscr");
  void last;
  const act = a => {
    const t = buildPuzzle(pz); for (const x of PZ.path) puzzleAct(t, x);
    const r = puzzleAct(t, a);
    if (r.st === "bad") { fx.shake(scr.querySelector(`[data-id="${a.id}"]`)); return; }
    PZ.path.push(a); PZ.hintId = null; snd("card");
    if (r.st === "won") return solvedPuzzle(pz);
    if (r.st === "lost") { PZ.st = "lost"; PZ.msg = r.why === "challenge" ? "Geprüft! Du hattest noch eine Karte der liegenden Farbe – die +4 war nicht erlaubt. 4 Strafkarten, Zug weg." : `Der Zug ist an ${PZ_NAMES[t.cur - 1] || "den Gegner"} gegangen. Nimm den Zug zurück oder fang neu an.`; }
    else PZ.msg = "";
    puzzleView(id);
  };
  scr.querySelectorAll(".pz-c").forEach(b => b.onclick = () => {
    const cid = +b.dataset.id, c = s.cards[cid];
    if (!isWild(c)) return act({ id: cid });
    const sh = modal.open(`<h2>Farbe wählen</h2><div class="colors wheel">${[0, 1, 2, 3].map(k => `<button data-c="${k}" style="background:linear-gradient(145deg,${PAL[k].a},${PAL[k].b})"><svg viewBox="-12 -12 24 24">${shapeSvg(k, 10, 'fill="#fff"')}</svg>${COLOR_NAMES[k]}</button>`).join("")}
      <button class="wheel-x" data-x aria-label="Abbrechen"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"><path d="M7 7l10 10M17 7L7 17"/></svg></button></div>`, { center: true, cls: "bare" });
    sh.querySelectorAll("[data-c]").forEach(x => x.onclick = () => { modal.close(); act({ id: cid, color: +x.dataset.c }); });
    sh.querySelector("[data-x]").onclick = () => modal.close();
  });
  scr.querySelector("[data-undo]")?.addEventListener("click", () => { PZ.path.pop(); PZ.st = "go"; PZ.msg = ""; PZ.hintId = null; puzzleView(id); });
  scr.querySelector("[data-reset]")?.addEventListener("click", () => { PZ = null; puzzleView(id); });
  scr.querySelector("[data-hint]")?.addEventListener("click", () => {
    const h = puzzleHint(pz, PZ.path); PZ.hinted = true;
    if (!h) { PZ.msg = "Von hier aus geht es nicht mehr auf – nimm einen Zug zurück."; PZ.hintId = null; }
    else { PZ.hintId = h.id; const c = s.cards[h.id]; PZ.msg = `Tipp: ${esc(cardLabelOf(c))}${h.color != null ? ` und dann <b>${COLOR_NAMES[h.color]}</b> wählen` : ""}.`; }
    puzzleView(id);
  });
  scr.querySelector("[data-next]")?.addEventListener("click", () => { const ni = CHAPTERS.findIndex(c => c.key === next.ch); go(chapterOpen(ni) ? "raetsel-" + next.id : "raetsel"); });
}
const cardLabelOf = c => (c.c >= 0 ? COLOR_NAMES[c.c] + " " : "") + (c.k === "n" ? c.v : KIND_NAMES[c.k]) + (c.k === "dclear" ? "/" + COLOR_NAMES[c.c2] : "");
function solvedPuzzle(pz) {
  const was = P.puzzles.solved[pz.id], cosBefore = unlockedSet(P);
  P.puzzles.solved[pz.id] = { hint: (was ? was.hint : true) && PZ.hinted, t: was?.t || Date.now() };   // einmal ohne Tipp gelöst bleibt ★
  P.stats.puzzles = Object.keys(P.puzzles.solved).length;
  P.stats.puzzlesClean = Object.values(P.puzzles.solved).filter(x => !x.hint).length;
  const quests = was ? [] : questEvent({ t: "puzzle" });
  const achs = checkAchievements(P); for (const a of achs) P.wallet.chips += a.reward;
  const cos = newlyUnlocked(cosBefore, unlockedSet(P));
  save();
  PZ.st = "won";
  PZ.msg = `<b>Geschafft!</b> ${PZ.hinted ? "Mit Tipp gelöst – ohne Tipp gibt es den ★." : "Ohne Tipp – ★."}${quests.map(q => `<br>Wochenaufgabe: <b>${esc(q.text)}</b> · +${q.reward} Chips`).join("")}${achs.map(a => `<br>Erfolg: <b>${esc(a.name)}</b> · +${a.reward} Chips`).join("")}${cos.map(c => `<br>Neu in der Sammlung: ${COS_NAMES[c.kind]} <b>„${esc(c.name)}“</b>`).join("")}`;
  snd("win"); fx.confetti({ n: 70 });
  puzzleView(pz.id);
}

// ---------- Sammlung ----------
const myFace = () => faceSvg(faceSeed(P.name, lookOf(P).face));
const frameCls = () => { const f = lookOf(P).frame; return f === "none" ? "" : "fr fr-" + f; };
const cosLines = cos => cos.map(c => `<div class="unlock">Neu in der <a href="#sammlung">Sammlung</a>: ${COS_NAMES[c.kind]} <b>„${esc(c.name)}“</b></div>`).join("");
function cosPreview(kind, key) {
  if (kind === "back") return `<div class="c">${backSvg(key)}</div>`;
  if (kind === "frame") return `<span class="avatar ${key === "none" ? "" : "fr fr-" + key}">${myFace()}</span>`;
  const c = MAT_COLORS[key];
  return `<span class="matsw" style="${c ? `background:radial-gradient(circle at 50% 45%, ${c[0]}, ${c[1]})` : ""}">${c ? "" : "–"}</span>`;
}
function collection() {
  topbar();
  const L = lookOf(P), got = unlockedSet(P), total = Object.values(COSMETICS).flat().length;
  const sec = kind => `<h3>${COS_NAMES[kind]}${kind === "mat" ? " <small>(am 3D-Tisch)</small>" : ""}</h3><div class="cos-grid cos-${kind}">${COSMETICS[kind].map(x => {
    const ok = got.has(kind + ":" + x.key), sel = L[kind] === x.key;
    return `<button class="cos ${sel ? "sel" : ""} ${ok ? "" : "locked"}" data-k="${kind}" data-v="${x.key}" aria-pressed="${sel}" ${ok ? "" : `aria-disabled="true"`}>
      ${cosPreview(kind, x.key)}<b>${esc(x.name)}</b><small>${ok ? (sel ? "gewählt" : "frei") : "🔒 " + esc(x.req.text)}</small></button>`; }).join("")}</div>`;
  const s = screen(`${backLink}<h2>Sammlung</h2>
    <p>${got.size} von ${total} freigespielt. Alles hier gibt es <b>nur durchs Spielen</b> – nichts davon ist käuflich, und nichts ändert die Spielregeln.</p>
    <h3>Gesicht</h3><div class="cos-grid cos-face">${Array.from({ length: FACES }, (_, i) => `<button class="cos ${L.face === i ? "sel" : ""}" data-k="face" data-v="${i}" aria-pressed="${L.face === i}" aria-label="Gesicht ${i + 1}"><span class="avatar">${faceSvg(faceSeed(P.name, i))}</span><small>${i ? "" : "aus Name"}</small></button>`).join("")}</div>
    ${sec("frame")}${sec("back")}${sec("mat")}`);
  s.querySelectorAll(".cos").forEach(b => b.onclick = () => {
    const k = b.dataset.k, v = k === "face" ? +b.dataset.v : b.dataset.v;
    if (k !== "face" && !isUnlocked(P, k, v)) { fx.shake(b); return; }
    P.look = { ...P.look, [k]: v }; save(); snd("click");
    if (k === "back") setBack(lookOf(P).back);
    const y = $("#screen").scrollTop; collection(); $("#screen").scrollTop = y;
  });
}

// ---------- Rückmeldung & Sterne ----------
const starStr = k => "★".repeat(k) + `<i>${"★".repeat(3 - k)}</i>`;
const num1 = x => (Math.round(x * 10) / 10).toLocaleString("de-DE");
function feedbackHtml(r, s, run, won, teams) {
  const lines = [], L = luckOf(r);
  // 1. Abstand
  if (!teams && !s.out[0] && s.endReason !== "survivor") {
    if (won) { const nx = Math.min(...r.opp.map(q => r.end[q])); lines.push(nx <= 1 ? `Knapp: ${esc(run.names[r.opp.find(q => r.end[q] === nx)])} hatte nur noch ${nx} Karte.` : `Deutlich: Alle anderen hatten noch mindestens ${nx} Karten.`); }
    else if (r.end[0] > 0) lines.push(`Dir fehlten noch <b>${r.end[0]} Karte${r.end[0] === 1 ? "" : "n"}</b>.`);
  }
  // 2. Glück – nur Zählbares
  lines.push(`Startblatt: ${r.start[0]} Sonder-/Jokerkarten (Gegner Ø ${num1(L.startOpp)}) · von Gegnern aufgezwungen: ${r.forced[0]} Karten (Gegner Ø ${num1(L.forcedOpp)}). ${L.score < 0 ? "<b>Das Glück war eher gegen dich.</b>" : L.score > 0 ? "<b>Das Glück war eher auf deiner Seite.</b>" : "Glück etwa ausgeglichen."}`);
  // 3. Eigene Strafkarten / verschenkte Züge
  const own = [];
  if (r.caught[0]) own.push(`„Letzte!“ vergessen: ${r.caught[0] / 2}-mal erwischt (+${r.caught[0]} Karten)`);
  if (r.challenge[0]) own.push(`+4-Prüfung verloren: +${r.challenge[0]} Karten`);
  if (r.drewWithPlay[0] >= 2) own.push(`${r.drewWithPlay[0]}-mal gezogen, obwohl eine Karte gepasst hätte`);
  lines.push(own.length ? "Selbst verursacht: " + own.join(" · ") + "." : "Keine Strafkarten durch eigene Fehler.");
  return `<details class="fb" open><summary>Wie lief’s?</summary>${lines.map(x => `<p>${x}</p>`).join("")}</details>`;
}

// ---------- Wochenaufgaben ----------
const questCtx = () => ({ modes: Object.values(MODES).filter(m => lvl().level >= m.level).length, daily: lvl().level >= MODES.tagesdeck.level,
  puzzlesLeft: PUZZLES.length - Object.keys(P.puzzles.solved).length });
const QUEST_SLOTS_DONE = () => P.quests.slots.filter(x => x.done).length;
function questEvent(ev) {
  const done = progressQuests(P.quests, ev);
  for (const d of done) P.wallet.chips += d.reward;
  P.stats.questsDone = P.quests.done;
  return done;
}
function questSheet() {
  if (refreshQuests(P.quests, questCtx())) save();
  const sh = modal.open(`<h2>Wochenaufgaben</h2>
    <p>Drei kleine Ziele. <b>Sie verfallen nicht</b>: Was du nicht schaffst, bleibt einfach stehen. Jeden Montag gibt es für erledigte Aufgaben neue. Die Chips bekommst du sofort beim Erreichen.</p>
    <div class="qs">${P.quests.slots.map(x => { const d = questOf(x.k), pct = Math.round(x.p / d.goal * 100);
      return `<div class="q ${x.done ? "done" : ""}"><div class="q-t"><b>${esc(d.text(d.goal))}</b><small>${x.done ? "✓ geschafft – neue Aufgabe ab Montag" : `${x.p} / ${d.goal}`}</small></div>
        <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="${d.goal}" aria-valuenow="${x.p}"><i style="width:${pct}%"></i></div><span class="q-r">+${d.reward}</span></div>`; }).join("")}</div>
    <p class="muted" style="font-size:13px;margin:10px 0 0">Bisher geschafft: ${P.quests.done}</p>
    <button class="btn gold" data-ok style="width:100%;margin-top:12px">Alles klar</button>`, { center: true });
  sh.querySelector("[data-ok]").onclick = () => modal.close();
}

// ---------- Tagesdeck ----------
const dateDe = key => new Date(key + "T12:00:00Z").toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "numeric", timeZone: "UTC" });
const placeText = r => r.place === 0 ? "gewonnen" : `Platz ${r.place + 1}`;
function dailyLobbyText() { const r = P.daily.days[dayKey()]; return r ? `Heute: ${placeText(r)} · ${r.score} Punkte` : "Heute noch offen – ein Deck für alle"; }
function dailyShareText(key, r) {
  return `UNOK Tagesdeck ${new Date(key + "T12:00:00Z").toLocaleDateString("de-DE", { timeZone: "UTC" })}: ${placeText(r)}, ${r.score} Punkte. Gleiches Deck für alle – schaffst du mehr?`;
}
async function shareText(btn, text) {
  try { if (navigator.share) { await navigator.share({ text }); return; } } catch (e) { if (e?.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(text); btn.textContent = "Kopiert ✓"; } catch { btn.textContent = "Teilen geht hier nicht"; }
}
function dailySheet() {
  if (P.running) return runningSheet();
  const key = dayKey(), sm = dailySummary(P.daily, key), names = dailyNames(key, BOTS);
  const wk = sm.week.map(x => `<div class="dd-day ${x.r ? (x.r.place === 0 ? "win" : "on") : ""} ${x.key === key ? "today" : ""}" title="${x.key}"><i style="height:${x.r ? Math.max(8, Math.min(100, x.r.score / 2)) : 0}%"></i><small>${new Date(x.key + "T12:00:00Z").toLocaleDateString("de-DE", { weekday: "short", timeZone: "UTC" }).slice(0, 2)}</small></div>`).join("");
  const sh = modal.open(`<h2>Tagesdeck · ${dateDe(key)}</h2>
    <p>Heute spielen alle mit <b>demselben Deck</b> gegen dieselben Bots: ${names.map((nm, i) => `${esc(nm)} (${stageName(DAILY_DECK.stages[i])})`).join(", ")}. Grundspiel, 7 Karten, 3-Minuten-Uhr. <b>Gewertet wird dein erster Versuch</b> – danach darfst du üben.</p>
    ${sm.today ? `<div class="dd-today"><b>Heute: ${placeText(sm.today)} · ${sm.today.score} Punkte</b><button class="btn ghost small" data-share>Ergebnis teilen</button></div>` : ""}
    <div class="dd-week" aria-label="Letzte 7 Tage">${wk}</div>
    <p class="hint-s">Punkte: Sieg = ${DAILY_POINTS.win} + Handpunkte der Gegner · Platz 2 = ${DAILY_POINTS.place[1]} · Platz 3 = ${DAILY_POINTS.place[2]} · Platz 4 = 0. Aufgeben = 0.
      ${sm.played ? `<br>Bisher: ${sm.played} Tag${sm.played === 1 ? "" : "e"} gespielt, ${sm.wins} gewonnen, Schnitt ${sm.avg}, Rekord ${sm.best.score} (${new Date(sm.best.day + "T12:00:00Z").toLocaleDateString("de-DE", { timeZone: "UTC" })}).` : ""} Verpasste Tage kosten nichts.</p>
    <div class="row"><button class="btn ghost" style="flex:1" data-close>Zurück</button><button class="btn gold" style="flex:1.4" data-play>${sm.today ? "Üben (zählt nicht)" : "Spielen"}</button></div>`, { center: true });
  sh.querySelector("[data-close]").onclick = () => modal.close();
  sh.querySelector("[data-share]")?.addEventListener("click", e => shareText(e.currentTarget, dailyShareText(key, sm.today)));
  sh.querySelector("[data-play]").onclick = () => { modal.close(); begin({ modeKey: DAILY_DECK.mode, daily: key }); };
}

// ---------- Tischwahl ----------
let pendingFair = null;
async function freshFair() { const serverSeed = randomHex(32); pendingFair = { serverSeed, commit: await commitment(serverSeed) }; return pendingFair; }

async function setupSheet(modeKey, preset = null) {
  const m = MODES[modeKey], L = lvl();
  if (P.running) return runningSheet();
  const same = P.last.mode === modeKey;                              // Hausregeln/Sonderkarten nur vom selben Modus übernehmen
  const ladder = m.ladder ? LADDERS[m.ladder] : null;
  const sel = { table: preset?.table ?? P.last.table?.[modeKey] ?? (ladder ? 1 : 0), house: { ...(same ? P.last.house : {}) }, specials: [...(same ? P.last.specials || [] : [])], bots: "passend", comeback: false };   // Gegner immer passend zur Spielstärke (keine Wahl)
  const ok = i => ladder[i] && ladder[i].level <= L.level && canEnter(P.wallet, ladder[i]);
  if (!Number.isInteger(sel.table) || sel.table < 0) sel.table = ladder ? 1 : 0;
  if (ladder && !ok(sel.table)) { let i = Math.min(sel.table, ladder.length - 1); while (i > 0 && !ok(i)) i--; sel.table = Math.max(0, i); }
  // unter 100 Chips: Comeback-Tisch vorne in der Reihe und vorgewählt
  const cbOpen = !!ladder && comebackOpen(P.wallet); if (cbOpen && (!preset || preset.comeback)) sel.comeback = true;
  const fair = await freshFair();
  const gobox = t => `      <dl class="facts">${t.comeback ? `<dt>Comeback</dt><dd>nur unter ${COMEBACK.below} Chips</dd>` : ""}${t.m ? `<dt>Gebühr</dt><dd>${fmt(t.noFee ? 0 : fee(t.m))} Chips</dd><dt>Verlust höchstens</dt><dd>${fmt(Math.min(maxLoss(t), P.wallet.chips))} Chips</dd><dt>Abrechnung</dt><dd>${m.teams ? `Teampunkte × ${t.m}, je Verlierer mind. ${MIN_LOSS.team} × ${t.m}, Siegerteam teilt` : `Handpunkte × ${t.m}, Platz 3/4 mind. ${MIN_LOSS.third}/${MIN_LOSS.fourth} × ${t.m}`}</dd>` : `<dt>Einsatz</dt><dd>keiner</dd>`}
        <dt>Dein Guthaben</dt><dd>${fmt(P.wallet.chips)} Chips</dd></dl>
      <button class="btn gold wide su-go" data-start>${t.comeback ? "Comeback" : "Spielen"}${t.m ? " ×" + t.m : ""}</button>`;
  const draw = () => {
    const t = sel.comeback ? COMEBACK : ladder ? ladder[sel.table] : { m: 0, entry: 0 };
    const wk = m.weekly ? WEEKLY[weekIndex()] : null, dy = m.daily ? DAY_RULES[dayIndex()] : null;
    const html = `<div class="setup" style="--m1:${MODE_ART[modeKey][0][0]};--m2:${MODE_ART[modeKey][0][1]}"><div class="su-head"><button class="su-x" data-close aria-label="Zurück"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button><div class="grow"><h2>${m.name}</h2><p>${wk ? `Diese Woche: <b>${wk.name}</b> – ${wk.extras.map(e => KIND_NAMES[e] || e).join(", ")}` : dy ? `Heute (${DAY_NAMES[dayIndex()]}): <b>${dy.name}</b> – ${dayRulesText(dy)}. Morgen gibt es andere Regeln.` : m.short}</p></div><span class="pill"><span class="chip-ico"></span>${fmt(P.wallet.chips)}</span></div>
      <div class="su-ladder">${ladder ? `<h3>Tisch</h3><div class="ladder">${cbOpen ? `<button class="tbl cb ${sel.comeback ? "sel" : ""}" data-cb><span class="t-coins"><i></i></span><b>×${COMEBACK.m}</b><small class="t-min">Comeback</small><small>ohne Gebühr</small></button>` : ""}${ladder.map((x, i) => {
        const off = x.level > L.level || !canEnter(P.wallet, x);
        return `<button class="tbl ${i === sel.table && !sel.comeback ? "sel" : ""} ${off ? "off" : ""}" data-t="${i}"><span class="t-coins">${"<i></i>".repeat(Math.min(5, 1 + Math.floor(i / 2)))}</span><b${x.m ? "" : ' class="u"'}>${x.m ? "×" + x.m : "Übung"}</b><small class="t-min">${x.m ? `<span class="chip-ico"></span>ab ${fmt(x.entry)}` : "ohne Einsatz"}</small><small>${x.m ? `Gebühr ${fmt(fee(x.m))}` : "&nbsp;"}</small>${x.level > L.level ? `<small>Level ${x.level}</small>` : ""}</button>`; }).join("")}</div>` : `<p class="muted">Ohne Einsatz – hier geht es nur um Ehre und Erfahrung.</p>`}</div>
      <div class="su-opts">      ${m.houseRules || m.custom ? `<h3>Hausregeln</h3><div class="toggles">${HOUSE_RULES.map(h => `<button class="tg ${sel.house[h.key] ? "on" : ""}" data-h="${h.key}"><div><b>${h.name}</b><small>${h.help}</small></div><span class="sw"></span></button>`).join("")}</div>` : ""}
      ${m.custom ? `<h3>Sonderkarten</h3><div class="toggles">${SPECIALS.map(x => `<button class="tg ${sel.specials.includes(x.key) ? "on" : ""}" data-sp="${x.key}"><div><b>${x.name}</b><small>${KIND_HELP[x.key] || ""}</small></div><span class="sw"></span></button>`).join("")}</div>` : ""}
      <p class="hint-s su-stars">Sterne hier: <span class="mstars in">${starStr(P.stars[modeKey] || 0)}</span> – für einen Sieg gegen Gegner, die alle mindestens Stufe 3 (★), 5 (★★) oder 7 (★★★) haben.</p>
      <details><summary class="muted" style="font-size:13px">Fairness-Fingerabdruck dieser Partie</summary>
        <p style="font-size:13px">Das Deck wird aus einem geheimen Seed gemischt. Sein SHA-256-Fingerabdruck steht schon jetzt fest; nach der Partie wird der Seed gezeigt und du kannst alles nachrechnen.</p>
        <div class="hash">${fair.commit}</div>
        <label class="field">Dein Seed (optional, mischt mit)<input id="pseed" maxlength="64" value="${esc(P.settings.playerSeed)}" placeholder="zufällig"></label></details></div>
      <div class="su-gobox">${gobox(t)}</div></div>`;
    const sh = modal.open(html, { cls: "wide" });
    sh.querySelector("[data-close]").onclick = () => modal.close();
    // Tisch wählen: nur Markierung, Zahlen und Knopf erneuern – ein Neuaufbau würde die (seitlich scrollende) Tischreihe zurücksetzen
    const pick = (b, x) => {
      sh.querySelectorAll("[data-t], [data-cb]").forEach(o => o.classList.toggle("sel", o === b));
      const tmp = document.createElement("div"); tmp.innerHTML = gobox(x);
      sh.querySelector(".setup .facts").replaceWith(tmp.querySelector(".facts")); sh.querySelector("[data-start]").textContent = tmp.querySelector("[data-start]").textContent; };
    sh.querySelectorAll("[data-t]").forEach(b => b.onclick = () => { const x = ladder[+b.dataset.t]; if (x.level > L.level || !canEnter(P.wallet, x)) return; sel.table = +b.dataset.t; sel.comeback = false; pick(b, x); });
    sh.querySelector("[data-cb]")?.addEventListener("click", e => { sel.comeback = true; pick(e.currentTarget, COMEBACK); });
    sh.querySelectorAll("[data-h]").forEach(b => b.onclick = () => { sel.house[b.dataset.h] = !sel.house[b.dataset.h]; b.classList.toggle("on"); });
    sh.querySelectorAll("[data-sp]").forEach(b => b.onclick = () => { const k = b.dataset.sp; sel.specials = sel.specials.includes(k) ? sel.specials.filter(x => x !== k) : [...sel.specials, k]; b.classList.toggle("on"); });
    sh.querySelector("[data-start]").onclick = () => {
      const ps = sh.querySelector("#pseed")?.value.trim() || "";
      P.last = { mode: modeKey, table: { ...(P.last.table || {}), [modeKey]: sel.table }, house: sel.house, specials: sel.specials }; save();
      modal.close();
      begin({ modeKey, tableIdx: sel.table, comeback: sel.comeback, house: sel.house, specials: sel.specials, bots: sel.bots, playerSeed: ps });
    };
  };
  draw();
}

function botLevels(kind, n, rnd) {
  if (kind === "passend") return [null, ...pickStages(P.skill.r, rnd).slice(0, n - 1).map(String)];
  if (kind === "leicht" || kind === "stark" || kind === "mittel") return [null, ...Array(n - 1).fill(kind)];
  const mix = ["mittel", "leicht", "stark", "mittel"];
  return [null, ...Array.from({ length: n - 1 }, (_, i) => mix[(i + rnd) % mix.length])];
}

// Eine laufende Partie kann man fortsetzen oder aufgeben – aber nicht durch eine neue ersetzen (sonst ließe sich jede Niederlage verwerfen)
function runningSheet() {
  const run = P.running, t = tableOf(run);
  const sh = modal.open(`<h2>Es läuft noch eine Partie</h2><p>${run.tourney ? "Turnier – " + esc(tourneyLabel(P.tourney)) : esc(MODES[run.mode]?.name)}${t.m ? ` · ×${t.m}` : ""}. Erst fortsetzen oder aufgeben, dann geht eine neue.</p>
    <div class="row"><button class="btn red" style="flex:1" data-y>Aufgeben</button><button class="btn gold" style="flex:1" data-c>Fortsetzen</button></div>`, { center: true });
  sh.querySelector("[data-c]").onclick = () => { modal.close(); go("tisch"); };
  sh.querySelector("[data-y]").onclick = () => { modal.close(); resignRunning(); };
}
function resignRunning() {
  const run = P.running; if (!run) return;
  const { s } = newGame({ ...run.cfg, snap: false }, run.seed);
  for (const a of run.log) apply(s, a);
  if (!s.finished) apply(s, { t: "resign", p: 0 });
  finishGame(s);
}
let starting = false;
async function begin(o) { if (starting) return; starting = true; try { await beginInner(o); } finally { starting = false; } }
async function beginInner({ modeKey, tableIdx = 0, comeback = false, house = {}, specials = [], bots = "gemischt", playerSeed = "", tourney = false, daily = null }) {
  if (P.running) return runningSheet();
  const lad = MODES[modeKey].ladder ? LADDERS[MODES[modeKey].ladder] : null, L = lvl().level;
  if (L < MODES[modeKey].level) return;
  if (lad && (!lad[tableIdx] || lad[tableIdx].level > L || !canEnter(P.wallet, lad[tableIdx]))) tableIdx = 0;
  comeback = !!(comeback && lad && !tourney && !daily && comebackOpen(P.wallet));   // nur unter 100 Chips (beim Start geprüft)
  // Tagesdeck: Seed aus dem Datum (für alle gleich, offen nachrechenbar), feste Bots und Namen, feste Uhr
  const dd = daily ? dailyFair(daily) : null;
  const fair = dd ? { serverSeed: dd.serverSeed, commit: await commitment(dd.serverSeed) } : pendingFair || await freshFair(); pendingFair = null;
  const pseed = dd ? dd.playerSeed : playerSeed || randomHex(8);
  const gameNo = dd ? dd.gameNo : ++P.gameNo;
  const seed = await gameSeed(fair.serverSeed, pseed, gameNo);
  const start = (gameNo * 5) % BOTS.length;
  const botNames = dd ? dailyNames(daily, BOTS) : [0, 1, 2].map(i => BOTS[(start + i * 4) % BOTS.length]);
  const levels = dd ? [null, ...DAILY_DECK.stages] : botLevels(bots, 4, gameNo);
  const players = [{ name: P.name, bot: false }, ...botNames.map((nm, i) => ({ name: nm, bot: levels[i + 1] }))];
  const cfg = buildConfig(modeKey, { house, specials, players, matchTime: dd ? DAILY_DECK.matchTime : tourney ? TOURNEY.time : P.settings.matchTime, handSize: tourney ? TOURNEY.hand : 0 });
  P.running = { mode: modeKey, tableIdx, comeback, ladder: MODES[modeKey].ladder, cfg, seed, serverSeed: fair.serverSeed, commit: fair.commit, playerSeed: pseed, gameNo, chips0: P.wallet.chips, log: [], names: [P.name, ...botNames], levels: [P.settings.botLevel, ...levels.slice(1)], tourney, started: Date.now(),
    ...(dd ? { daily, counted: !P.daily.days[daily] } : {}) };
  save();
  go("tisch");
}
function resume() { if (!P.running) return false; openTable(); return true; }

// Mit Partie-Uhr gibt es immer eine Zugzeit (auch Tagesdeck/Turnier, deren Uhr nicht aus den Einstellungen kommt):
// sonst ließe sich die Uhr durch Nichtstun ausnutzen. Ohne Uhr gilt die Einstellung, auch „Aus“.
const turnTimeFor = cfg => cfg?.matchTime ? (P.settings.turnTime || 10) : P.settings.turnTime;
function tableOf(run) { if (run.comeback) return COMEBACK; const l = run.ladder ? LADDERS[run.ladder] : null; return l ? l[run.tableIdx] || l[0] : { m: 0, entry: 0 }; }
function openTable() {
  onlineAway();
  const run = P.running; if (!run) return go("lobby");
  topbar("none");
  const t = tableOf(run), m = MODES[run.mode], cap = Math.min(maxLoss(t), run.chips0 ?? P.wallet.chips);
  startTable({
    cfg: run.cfg, seed: run.seed, restore: run.room ? { ...run.room, log: run.log } : null, resumeLog: run.log, clockLeft: run.clockLeft, names: run.names, levels: run.levels, settings: { ...P.settings, turnTime: turnTimeFor(run.cfg) },
    look: lookOf(P), faces: [faceSeed(P.name, lookOf(P).face), ...run.names.slice(1)],
    title: run.tourney ? `Turnier – ${tourneyLabel(P.tourney)}` : m.name, sub: run.daily ? (run.counted ? "gewertet – erster Versuch heute" : "Übung – zählt nicht") : t.comeback ? `Comeback ×${t.m} · ohne Gebühr · max. −${fmt(cap)}` : t.m ? `×${t.m} · Gebühr ${fmt(fee(t.m))} · max. −${fmt(cap)}` : "ohne Einsatz",
    resignNote: run.daily && run.counted ? "Aufgeben zählt als heutiger Versuch mit 0 Punkten." : run.tourney ? "Aufgeben zählt im Turnier als letzter Platz." : t.m ? `Aufgeben zählt als letzter Platz und kostet bis zu ${fmt(cap)} Chips.` : "Aufgeben zählt als letzter Platz (ohne Erfahrung).",
    // Raum-Stand sichern (Protokoll + Uhren); das Protokoll bleibt zusätzlich einzeln (Aufgeben, ältere Stände)
    onAction: d => { const { log, ...room } = d; run.log = log; run.room = room; run.clockLeft = tableClock(); save(); },
    // Seite wird verlassen/verdeckt: nur die Restzeit sichern – und nur, wenn im Speicher noch genau diese Partie liegt
    // (sonst überschriebe ein alter Tab einen neueren Stand)
    onSuspend: () => {
      if (P.running !== run) return;
      try { if (JSON.parse(localStorage.getItem(store.STORE_KEY))?.running?.seed !== run.seed) return; } catch { return; }
      const d = tableSave(); if (d) { const { log, ...room } = d; run.log = log; run.room = room; }
      run.clockLeft = tableClock(); save();
    },
    onEnd: s => finishGame(s),
    // Münzfluss am Tischende genau wie die Abrechnung: wer zahlt, wer bekommt (am Vierertisch auch Platz 2)
    payout: s => t.m ? settle({ ranking: s.ranking, points: s.hands.map((_, q) => handPoints(s, q)), table: t, balances: [Math.min(P.wallet.chips, run.chips0 ?? Infinity), ...Array(s.hands.length - 1).fill(Infinity)], teams: s.cfg.teams, teamOf: q => team(s, q) }) : null,
    onInfo: () => modal.open(`<h2>${esc(m.name)}</h2>${rulesHtml(tableState())}`),
    onFair: () => modal.open(`<h2>Fairness</h2><p>Das Deck dieser Partie steht seit dem Start fest. Fingerabdruck (SHA-256 des geheimen Seeds):</p><div class="hash">${esc(run.commit)}</div>
      <p>Dein Seed: <b>${esc(run.playerSeed)}</b> · Partie Nr. ${run.gameNo}</p><p>Nach der Partie wird der geheime Seed gezeigt. Dann lässt sich die komplette Partie Zug für Zug nachrechnen.</p>`, { center: true }),
  });
}

// ---------- Online: Startseite und Abrechnung „Schnelles Spiel“ ----------
function onlineHero() {
  const sv = onlineSaved();
  return `<section class="onlinehero" aria-label="Online spielen">
    <div class="oh-head">${ICON.globe}<b>Online spielen</b><small>gegen echte Leute · freie Plätze füllen Bots auf</small></div>
    ${sv ? `<button class="btn gold wide" data-go="online-${sv}">Zurück in Raum ${esc(sv)}</button>` : ""}
    <div class="oh-btns">
      <button class="ohb main" data-quick="grund"><b>Schnelles Spiel</b><small>4 Spieler · mit Einsatz</small></button>
      <button class="ohb" data-quick="paar"><b>2 gegen 2</b><small>mit Partner</small></button>
      <button class="ohb" data-go="online"><b>Mit Freunden</b><small>Raum &amp; Code</small></button>
    </div></section>`;
}
// Einsatz gilt ab dem Start der Partie: wer verlässt oder nicht zurückkommt, zahlt den Höchstverlust (wie Aufgeben offline)
function onlineBegin({ code, stake, mode }) {
  if (!stake || P.onlinePending?.code === code) return;
  // eine andere Partie war noch offen (sollte die Online-Seite verhindern): zählt wie Verlassen – nie einfach überschreiben
  if (P.onlinePending) onlineSettle({ code: P.onlinePending.code, left: true });
  P.onlinePending = { code, stake, mode, at: Date.now() }; save();
}
// Abrechnung nach denselben Regeln wie offline (settle, Trophäen, EXP). levels: Bot-Stufe je Platz (Mensch null) aus
// der Startnachricht. Liefert die Zusammenfassung oder null (schon abgerechnet).
function onlineSettle({ code, s = null, me = 0, levels = null, left = false }) {
  const p = P.onlinePending; if (!p || p.code !== code) return null;
  P.onlinePending = null;
  const t = QUICK_TABLES.find(x => x.m === p.stake); if (!t) { save(); return null; }
  const before = P.wallet.chips, Lb = lvl().level, teams = !!MODES[p.mode]?.teams, n = s ? s.hands.length : 4;
  let delta, fee0 = 0, place = n - 1, teamWon = teams ? false : null, gain = 0;
  if (left || !s) delta = -Math.min(maxLoss(t), before);
  else {
    const points = s.hands.map((_, q) => handPoints(s, q));
    // Guthaben meldet niemand: für jeden Menschen der Höchstverlust (deckt der Mindestbestand), Bots unbegrenzt – so rechnen alle Geräte gleich
    const st = settle({ ranking: s.ranking, points, table: t, balances: s.hands.map((_, q) => (levels?.[q] ? Infinity : maxLoss(t))), teams: s.cfg.teams, teamOf: q => team(s, q) });
    delta = st.delta[me]; fee0 = st.fee[me]; place = s.ranking.indexOf(me); teamWon = teams ? s.winTeam === team(s, me) : null;
    gain = expFor({ place, n, teams, teamWon });
  }
  P.wallet.chips = Math.max(0, before + delta);
  P.exp += gain;
  const won = !left && !!s && (teams ? teamWon : place === 0), ms = s?.stats?.[me] || {};
  recordGame(P.stats, { mode: p.mode, m: t.m, place, n, teams, teamWon, played: ms.played, specials: ms.specials, drawn: ms.drawn, catches: ms.catches, caught: ms.caught,
    challengesWon: ms.challengesWon, challengesLost: ms.challengesLost, calls: ms.calls, maxHand: ms.maxHand, maxDrawOnce: ms.maxDraw, stackMax: ms.stackMax,
    delta, fee: fee0, out: !!s?.out?.[me], resigned: !!left, chips: P.wallet.chips });
  const tro = applyTrophies(P.trophies, { m: t.m, won, place, n, teams });
  for (const r of tro.road) P.wallet.chips += r.reward;
  const achs = checkAchievements(P); for (const a of achs) P.wallet.chips += a.reward;
  save();
  return { delta, before, after: P.wallet.chips, gain, trophies: tro.delta, won, place, left: !!left, levelUp: lvl().level > Lb ? lvl().level : null, achs: achs.map(a => a.name) };
}

// ---------- Partie-Ende ----------
function finishGame(s) {
  const run = P.running; if (!run) return;
  const cosBefore = unlockedSet(P);
  P.running = null;                               // sofort: selbst bei einem Fehler weiter unten wird nie doppelt abgerechnet
  modal.close(); stopTable();
  const t = tableOf(run), n = s.hands.length, resigned = s.endReason === "resign";
  const points = s.hands.map((_, q) => handPoints(s, q));
  const st = settle({ ranking: s.ranking, points, table: t, balances: [Math.min(P.wallet.chips, run.chips0 ?? Infinity), ...Array(n - 1).fill(Infinity)], teams: s.cfg.teams, teamOf: q => team(s, q) });
  const before = P.wallet.chips, Lb = lvl().level;
  P.wallet.chips = Math.max(0, P.wallet.chips + st.delta[0]);
  const place = s.ranking.indexOf(0), teams = !!s.cfg.teams, teamWon = teams ? s.winTeam === team(s, 0) : null;
  // Aufgeben bringt keine Erfahrung; auf dem Übungstisch zählt eine aufgegebene Partie gar nicht (kein Erfolge-Sammeln durch Aufgeben)
  const gain = resigned && !s.out[0] ? 0 : expFor({ place, n, teams, teamWon });
  P.exp += gain;
  const me = s.stats[0];
  const count = !(resigned && !t.m && !s.out[0]);
  if (!count) P.stats.streak = 0;                  // Aufgeben beendet trotzdem die Siegesserie
  const won = count && recordGame(P.stats, { mode: run.mode, m: t.m, place, n, teams, teamWon, played: me.played, specials: me.specials, drawn: me.drawn, catches: me.catches, caught: me.caught,
    challengesWon: me.challengesWon, challengesLost: me.challengesLost, calls: me.calls, maxHand: me.maxHand, maxDrawOnce: me.maxDraw, stackMax: me.stackMax, delta: st.delta[0], fee: st.fee[0], out: s.out[0], resigned: s.endReason === "resign", chips: P.wallet.chips });
  // Spielstärke: nur aus Ergebnissen gegen gegnerische Bots (Teams: Teamergebnis); was nicht zählt, ändert sie nicht
  let skill = null;
  if (count) {
    const res = [];
    for (let q = 1; q < n; q++) if (!(teams && team(s, q) === team(s, 0))) res.push({ level: run.levels?.[q] ?? run.cfg.players[q]?.bot, score: teams ? (teamWon ? 1 : 0) : place < s.ranking.indexOf(q) ? 1 : 0 });
    const nx = rateGame(P.skill, res);
    skill = { r: nx.r, delta: nx.delta };
    P.skill = { r: nx.r, n: nx.n, hist: nx.hist };
  }
  // Tagesdeck: erster Versuch des Tages zählt – auch aufgegeben (0 Punkte); Übungspartien danach nicht
  let daily = null;
  if (run.daily) {
    const score = dailyScore({ place, handPts: points, resigned: resigned && !s.out[0] }), res = { score, place };
    const day = run.counted ? recordDaily(P.daily, run.daily, res) : { d: P.daily, counted: false };
    P.daily = day.d;
    if (day.counted) { P.stats.dailyPlayed++; if (place === 0 && !resigned) P.stats.dailyWins++; P.stats.dailyBest = Math.max(P.stats.dailyBest, score); }
    daily = { key: run.daily, ...res, counted: day.counted };
  }
  let tour = null;
  if (run.tourney && P.tourney) {
    P.tourney = tourneyResult(P.tourney, place);
    tour = { ...P.tourney, prize: tourneyPrize(P.tourney) };
    if (P.tourney.phase === "done") { P.stats.tournaments++; if (P.tourney.place === 0) P.stats.tournamentWins++; P.wallet.chips += tour.prize; }
  }
  // Trophäen (nur Tische mit Einsatz); Aufgeben zählt als Niederlage
  const wonGame = !(resigned && !s.out[0]) && (teams ? teamWon : place === 0);
  const tro = applyTrophies(P.trophies, { m: t.comeback ? 1 : t.m, won: wonGame, place, n, teams });
  // Übungssieg: kleine Chips-Belohnung (Tisch ohne Einsatz, nicht Tagesdeck/Turnier), höchstens 5× am Tag
  let practice = null;
  if (!t.m && !run.daily && !run.tourney && wonGame && count) { const got = claimPractice(P.wallet); practice = { got, left: practiceState(P.wallet).left }; }
  for (const r of tro.road) P.wallet.chips += r.reward;
  // Wochenaufgaben: nur gezählte, nicht aufgegebene Partien
  const quests = count && !(resigned && !s.out[0]) ? questEvent({ t: "game", won: wonGame, place, teams, mode: run.mode, m: t.m, daily: !!daily?.counted,
    specials: me.specials, calls: me.calls, catches: me.catches, maxHand: me.maxHand }) : [];
  // Modus-Sterne: Sieg gegen Gegner ab Stufe 3/5/7 (nicht im Tagesdeck – dort sind die Bots fest)
  let star = null;
  if (count && wonGame && !MODES[run.mode]?.dailyDeck) {
    const opp = [...Array(n).keys()].filter(q => q && !(teams && team(s, q) === team(s, 0))).map(q => run.levels?.[q] ?? run.cfg.players[q]?.bot);
    const got = starsFor(opp), had = P.stars[run.mode] || 0;
    if (got > had) { P.stars[run.mode] = got; star = { from: had, to: got }; }
    P.stats.stars = Object.values(P.stars).reduce((a, b) => a + b, 0); P.stats.star3 = Object.values(P.stars).filter(v => v >= 3).length;
  }
  const cos = newlyUnlocked(cosBefore, unlockedSet(P));
  // Ehrliche Rückmeldung (nicht bei Aufgabe)
  let review = null;
  if (!(resigned && !s.out[0])) try { review = reviewGame(run.cfg, run.seed, s.log); } catch { review = null; }
  const achs = checkAchievements(P);
  for (const a of achs) P.wallet.chips += a.reward;
  const h = P.stats.history.at(-1); if (count && h) h.chips = P.wallet.chips;   // Verlauf mit dem Stand nach Belohnungen
  const La = lvl().level;
  const unlocks = UNLOCKS.filter(u => u.level > Lb && u.level <= La);
  P.fair.unshift({ t: Date.now(), mode: run.mode, cfg: run.cfg, seed: run.seed, serverSeed: run.serverSeed, commit: run.commit, playerSeed: run.playerSeed, gameNo: run.gameNo, log: s.log, ranking: s.ranking, names: run.names });
  P.fair = P.fair.slice(0, 20);
  save();
  // Ergebnis erscheint auf dem Eintrag vor dem Tisch (Lobby/Turnier): kein Tisch im Verlauf, keine wirkungslosen „Zurück“-Drücke
  const data = { s, st, run, t, before, gain, Lb, La, unlocks, achs, won, place, tour, tro, skill, daily, quests, star, review, cos, practice };
  if (tischPushed && location.hash === "#tisch") {
    tischPushed = false; pendingResult = data; history.back();
    setTimeout(() => { if (pendingResult === data) { pendingResult = null; history.replaceState(null, "", "#lobby"); results(data); } }, 600);
  } else { tischPushed = false; if (location.hash === "#tisch") history.replaceState(null, "", "#lobby"); results(data); }
}

function results({ s, st, run, t, before, gain, Lb, La, unlocks, achs, won, place, tour, tro, skill, daily, quests = [], star = null, review = null, cos = [], practice = null }) {
  topbar();
  const n = s.hands.length, teams = !!s.cfg.teams;
  const title = s.endReason === "resign" && !s.out[0] ? "Aufgegeben" : won ? (teams ? "Team-Sieg!" : "Gewonnen!") : teams ? "Team verloren" : `${place + 1}. Platz`;
  const L = lvl();
  const scr = screen(`<div class="result"><div class="res-l">
    <h2>${title}</h2><p style="text-align:center">${s.endReason === "survivor" ? `${s.winner === 0 ? "Du bist" : esc(run.names[s.winner]) + " ist"} als Letzter übrig geblieben.` : s.endReason === "empty" ? `${esc(run.names[s.winner])} hat alle Karten abgelegt.` : s.endReason === "time" ? "Zeit abgelaufen – gewertet nach Handpunkten (weniger ist besser)." : s.endReason === "deck" ? "Der Stapel ist leer – gewertet nach Handpunkten (weniger ist besser)." : ""}</p>
    ${t.m ? `<div class="gain"><span class="chip-ico"></span><span id="gainv" class="${st.delta[0] >= 0 ? "pos" : "neg"}">0</span></div><p style="text-align:center"><small>Guthaben: <span id="balv">${fmt(before)}</span> Chips${st.broke[0] ? " · Verlust auf dein Guthaben begrenzt" : ""}</small></p>` : ""}
    ${practice ? `<p class="res-prac">${practice.got ? `<span class="chip-ico"></span> +${practice.got} Chips für den Übungssieg · heute noch ${practice.left}×` : `Übungsbonus für heute aufgebraucht (${PRACTICE.perDay}× ${PRACTICE.reward} Chips)`}</p>` : ""}
    </div><div class="res-r"><div class="ranks">${s.ranking.map((q, i) => `<div class="rank ${q === 0 ? "me" : ""}"><span class="pl">${i + 1}</span><span class="avatar sm ${q === 0 ? frameCls() : ""}">${q === 0 ? myFace() : faceSvg(run.names[q])}</span><div class="nm">${esc(run.names[q])}${q ? ` <span class="badge">Bot</span>` : ""}<small>${s.out[q] ? "ausgeschieden · " : ""}${s.hands[q].length} Karte${s.hands[q].length === 1 ? "" : "n"} · ${handPoints(s, q)} Punkt${handPoints(s, q) === 1 ? "" : "e"}${teams ? ` · Team ${team(s, q) + 1}` : ""}</small></div>${t.m ? `<span class="dl ${st.delta[q] >= 0 ? "pos" : "neg"}">${st.delta[q] >= 0 ? "+" : ""}${fmt(st.delta[q])}</span>` : ""}</div>`).join("")}</div>
    <details style="margin:10px 0"><summary class="muted">Fairness: geheimer Seed dieser Partie</summary><div class="hash" style="margin-top:6px">${esc(run.serverSeed)}</div>
      <p style="font-size:13px">Fingerabdruck vorher: ${esc(run.commit).slice(0, 16)}…</p><button class="btn ghost small" data-verify>Jetzt nachrechnen</button><p id="vres" style="font-size:14px"></p></details></div>
    <div class="res-m">
    ${t.m ? `<div class="trores ${tro.delta > 0 ? "pos" : tro.delta < 0 ? "neg" : ""}">${ICON.cup}<b>${tro.delta > 0 ? "+" : ""}${tro.delta}</b> <span>Trophäen · jetzt ${fmt(P.trophies.cur)}</span>
      <small>${tro.delta > 0 ? `Sieg +${TROPHY.win}${tro.first ? " · erster Sieg heute ×2" : ""}${tro.bonus ? ` · Tisch-Bonus +${tro.bonus}` : ""}` : tro.loss ? `Niederlage −${tro.loss}${tro.floor ? ` · unter ${fmt(tro.floor)} fällst du nicht mehr` : ""}` : tro.floor && P.trophies.cur === tro.floor && place > 1 ? `Stufe ${fmt(tro.floor)} ist gesichert` : place === 1 ? "Platz 2: keine Trophäen verloren" : "keine Trophäen verloren"}</small></div>` : ""}
    <p><b>+${gain} EXP</b> · Level ${L.level}${La > Lb ? " – Aufstieg!" : ""}${skill ? ` · Spielstärke ${fmt(Math.round(skill.r))} <small class="${Math.round(skill.delta) >= 0 ? "pos" : "neg"}">(${Math.round(skill.delta) >= 0 ? "+" : "−"}${Math.abs(Math.round(skill.delta))})</small>` : ""}</p><div class="bar"><i style="width:${(L.into / L.need * 100).toFixed(0)}%"></i></div>
    ${daily ? `<div class="dd-res"><b>Tagesdeck: ${daily.score} Punkte</b> <small>${daily.counted ? (P.daily.best?.day === daily.key && P.daily.best.score === daily.score && Object.keys(P.daily.days).length > 1 ? "gewertet · neuer Rekord!" : "gewertet") : "Übung – gewertet bleibt " + (P.daily.days[daily.key]?.score ?? 0)}</small>${daily.counted ? `<button class="btn ghost small" data-share>Teilen</button>` : ""}</div>` : ""}
    ${review ? feedbackHtml(review, s, run, won, teams) : ""}
    <div class="unlocks">${star ? `<div class="unlock">Neuer Stern in „${esc(MODES[run.mode].name)}“: <b class="mstars in">${starStr(star.to)}</b></div>` : ""}${unlocks.map(u => `<div class="unlock">Neu frei: <b>${esc(u.what)}</b></div>`).join("")}${cosLines(cos)}
      ${tro.road.map(r => `<div class="unlock">Trophäenstraße: <b>${fmt(r.at)}</b>${r.medal ? ` – Medaille <b>${r.medal}</b>` : ""} · +${fmt(r.reward)} Chips</div>`).join("")}
      ${quests.map(q => `<div class="unlock">Wochenaufgabe geschafft: <b>${esc(q.text)}</b> · +${q.reward} Chips</div>`).join("")}
      ${achs.map(a => `<div class="unlock">Erfolg: <b>${esc(a.name)}</b> – ${esc(a.desc)} · +${a.reward} Chips</div>`).join("")}
      ${tour ? `<div class="unlock">Turnier: ${tour.phase === "done" ? (tour.place != null ? `Platz ${tour.place + 1}` : tour.out === "semi" ? "im Halbfinale ausgeschieden" : "ausgeschieden") + (tour.prize ? ` · +${fmt(tour.prize)} Chips` : "") : `${tourneyLabel(tour)} · ${tour.score} Punkte`}</div>` : ""}</div>
    </div>
    <div class="row res-btns"><button class="btn ghost" style="flex:1" data-go="lobby">Lobby</button><button class="btn gold" style="flex:1" data-again>${run.tourney ? "Weiter" : "Nochmal"}</button></div></div>`, "resultscr");
  if (won) { snd("win"); fx.confetti(); if (t.m) setTimeout(() => fx.confetti({ n: 50, chips: true }), 400); } else snd("lose");
  if (La > Lb) setTimeout(() => snd("level"), 700);
  if (t.m) { fx.countUp(scr.querySelector("#gainv"), 0, st.delta[0], 900, v => (v >= 0 ? "+" : "") + fmt(v)); fx.countUp(scr.querySelector("#balv"), before, P.wallet.chips, 1200); setTimeout(() => snd("chip"), 300); }
  scr.querySelector("[data-verify]").onclick = async () => { const r = await verify(P.fair[0]); scr.querySelector("#vres").innerHTML = verifyText(r); };
  scr.querySelector("[data-again]").onclick = () => { if (run.tourney) return go("turnier"); if (run.daily) return dailySheet(); setupSheet(run.mode, { table: run.tableIdx, comeback: !!run.comeback }); };
  scr.querySelector(".dd-res [data-share]")?.addEventListener("click", e => shareText(e.currentTarget, dailyShareText(daily.key, daily)));
}

// ---------- Fairness ----------
async function verify(rec) {
  try { return await verifyInner(rec); } catch { return { commitOk: false, seedOk: false, runOk: false, hand0: [] }; }
}
async function verifyInner(rec) {
  const commitOk = (await commitment(rec.serverSeed)) === rec.commit;
  const seedOk = (await gameSeed(rec.serverSeed, rec.playerSeed, rec.gameNo)) === rec.seed;
  const { s } = newGame({ ...rec.cfg, snap: false }, rec.seed);
  for (const a of rec.log) apply(s, a);
  const runOk = s.finished && JSON.stringify(s.ranking) === JSON.stringify(rec.ranking);
  return { commitOk, seedOk, runOk, hand0: s.initial.hands[0].map(id => s.cards[id]) };
}
const verifyText = r => `${r.commitOk ? "✔" : "✘"} Fingerabdruck passt zum Seed<br>${r.seedOk ? "✔" : "✘"} Partie-Seed richtig berechnet<br>${r.runOk ? "✔" : "✘"} Partie Zug für Zug nachgespielt – gleiches Ergebnis
  <div class="row wrap" style="gap:4px;margin-top:8px">${r.hand0.map(c => `<div class="c" style="width:34px;height:51px">${cardSvg(c)}</div>`).join("")}</div><small>deine Starthand</small>`;
function fairness() {
  topbar();
  const s = screen(`${backLink}<h2>Fairness</h2>
    <p>So stellt UNOK sicher, dass niemand dreht – auch die App selbst nicht:</p>
    <div class="stack" style="font-size:15px">
      <p><b>1. Vor dem Austeilen:</b> Ein geheimer Zufalls-Seed wird erzeugt. Sein SHA-256-Fingerabdruck wird dir sofort gezeigt. Ändern lässt er sich danach nicht mehr, ohne dass der Fingerabdruck nicht mehr passt.</p>
      <p><b>2. Dein Seed:</b> Du kannst eigenen Text beisteuern. Gemischt wird mit SHA-256(geheimer Seed : dein Seed : Partie-Nr.).</p>
      <p><b>3. Nach der Partie:</b> Der geheime Seed wird offengelegt. „Nachrechnen“ mischt neu und spielt alle Züge nach.</p>
      <p><b>Bots</b> sehen nur ihre Hand, die offenen Karten und die Kartenzahlen – und merken sich höchstens, was alle am Tisch gesehen haben. Es gibt keine Kopplung an dein Guthaben, keine Werbung und keine Käufe.</p>
      <p><b>Tagesdeck:</b> Hier ist der Seed kein Geheimnis, sondern das Datum („UNOK-Tagesdeck:JJJJ-MM-TT“). So bekommt jeder am selben Tag dasselbe Deck und dieselben Bot-Würfe – auch die App kann es für dich nicht ändern.</p>
      <p><b>Passende Gegner</b> (wenn du sie wählst): Vor der Partie werden die Bot-Stufen nach deiner offenen Spielstärke gewählt. Deck, Mischen und Ablauf bleiben davon unberührt, und während der Partie wird nichts nachgesteuert.</p>
    </div>
    <h3>Letzte Partien</h3>
    ${P.fair.length ? P.fair.map((r, i) => `<div class="rank"><div class="nm">${esc(MODES[r.mode]?.name)} · ${r.mode === "tagesdeck" ? esc(String(r.serverSeed).split(":")[1] || "") : "Nr. " + esc(r.gameNo)}<small>${new Date(r.t).toLocaleString("de-DE")} · Platz ${r.ranking.indexOf(0) + 1}</small><div class="hash" style="margin-top:4px">${esc(r.commit)}</div><p data-res="${i}" style="font-size:13px"></p></div><button class="btn ghost small" data-v="${i}">Prüfen</button></div>`).join("") : `<p class="muted">Noch keine Partie gespielt.</p>`}`);
  s.querySelectorAll("[data-v]").forEach(b => b.onclick = async () => { const i = +b.dataset.v; s.querySelector(`[data-res="${i}"]`).innerHTML = verifyText(await verify(P.fair[i])); });
}

// ---------- Profil ----------
function skillCard() {
  const k = P.skill, h = k.hist;
  const spark = h.length > 1 ? (() => { const mn = Math.min(...h, STAGE_ELO[1]), mx = Math.max(...h, STAGE_ELO[7] + SKILL.edge), w = 300, ht = 56;
    const y = v => (ht - 4 - (v - mn) / ((mx - mn) || 1) * (ht - 8)).toFixed(1);
    return `<svg class="spark" viewBox="0 0 ${w} ${ht}" preserveAspectRatio="none"><polyline points="${h.map((v, i) => `${(i / (h.length - 1) * w).toFixed(1)},${y(v)}`).join(" ")}" fill="none" stroke="#ffc23d" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`; })() : "";
  return `<p><b style="font-size:22px">${fmt(Math.round(k.r))}</b> <small class="muted">nach ${fmt(k.n)} gewerteten Partie${k.n === 1 ? "" : "n"}</small></p>${spark}
    <p class="hint-s">Steigt, wenn du vor Bots landest, die als stärker gelten, und sinkt bei Niederlagen gegen schwächere. Bei „Passende Gegner“ wählt sie die Bot-Stufen so, dass du etwa jede 3. Partie gewinnst. Sie ändert nur die Wahl der Gegner – nie das Mischen, die Chips oder Belohnungen.</p>`;
}
function profil() {
  topbar();
  const st = P.stats, L = lvl();
  const done = ACHIEVEMENTS.filter(a => P.achievements[a.key]).length;
  const hist = st.history.slice(-60).map(h => h.chips).filter(x => x != null);
  const spark = hist.length > 1 ? (() => { const mn = Math.min(...hist), mx = Math.max(...hist), w = 300, h = 70, k = (mx - mn) || 1;
    const pts = hist.map((v, i) => `${(i / (hist.length - 1) * w).toFixed(1)},${(h - 6 - (v - mn) / k * (h - 12)).toFixed(1)}`).join(" ");
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="#ffc23d" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg><small>Chips der letzten ${hist.length} Partien: ${fmt(mn)} – ${fmt(mx)}</small>`; })() : "";
  const S = (v, l) => `<div class="stat"><b>${v}</b><small>${l}</small></div>`;
  const s = screen(`${backLink}<h2>Profil</h2>
    <div class="hero"><div class="avatar ${frameCls()}">${myFace()}</div><div class="grow"><b style="font-size:18px">${esc(P.name)}</b><br><small>Level ${L.level} · ${fmt(P.exp)} EXP gesamt · ${fmt(P.wallet.chips)} Chips · ${fmt(P.trophies.cur)} Trophäen (Höchststand ${fmt(P.trophies.best)})</small></div></div>
    <button class="btn ghost" data-go="sammlung" style="width:100%;margin-top:10px">Sammlung · ${unlockedSet(P).size} von ${Object.values(COSMETICS).flat().length} freigespielt</button>
    <h3>Spielstärke</h3>${skillCard()}
    <h2>Statistik</h2><div class="stats">
      ${S(fmt(st.games), "Partien")}${S(fmt(st.wins), "Siege")}${S(st.games ? Math.round(st.wins / st.games * 100) + " %" : "–", "Siegquote")}
      ${S(st.bestStreak, "beste Serie")}${S(st.top2, "Platz 1–2")}${S(st.last, "Letzter")}
      ${S(fmt(st.played), "Karten gelegt")}${S(fmt(st.specials), "Sonderkarten")}${S(fmt(st.drawn), "gezogen")}
      ${S(st.maxHand, "größte Hand")}${S(st.maxDrawOnce, "max. auf einmal")}${S("+" + st.stackMax, "höchster Stapel")}
      ${S(st.catches, "erwischt")}${S(st.caught, "erwischt worden")}${S(`${st.challengesWon}/${st.challengesWon + st.challengesLost}`, "Prüfungen gewonnen")}
      ${S(fmt(st.bigWin), "größter Gewinn")}${S(fmt(st.chipsWon - st.chipsLost), "Chips netto")}${S(fmt(st.feesPaid), "Gebühren")}</div>
    ${spark ? `<h3>Chip-Verlauf</h3>${spark}` : ""}
    <h3>Modi</h3><table class="t"><tr><th>Modus</th><th class="r">Partien</th><th class="r">Siege</th></tr>${Object.entries(MODES).map(([k, m]) => `<tr><td>${m.name}</td><td class="r">${st.modes[k]?.games || 0}</td><td class="r">${st.modes[k]?.wins || 0}</td></tr>`).join("")}</table>
    <h2>Erfolge <small>${done}/${ACHIEVEMENTS.length}</small></h2><div class="achs">${ACHIEVEMENTS.map(a => `<div class="ach ${P.achievements[a.key] ? "done" : ""}"><div class="medal">${P.achievements[a.key] ? "★" : "☆"}</div><div><b>${esc(a.name)}</b><small>${esc(a.desc)}</small></div><small>+${a.reward}</small></div>`).join("")}</div>`);
  void s;
}

// ---------- Regeln & Zahlen ----------
function regeln() {
  topbar();
  const kinds = Object.keys(KIND_NAMES).filter(k => k !== "n");
  const sample = k => ({ k, c: ["w", "w4", "w6", "wr4", "wr6", "trick", "punch", "press", "wclear", "swap", "half"].includes(k) ? -1 : 2, v: 0, c2: 3 });
  const lad = (name, l) => `<h3>${name}</h3><table class="t"><tr><th>Tisch</th><th class="r">Gebühr</th><th class="r">Einlass</th><th class="r">max. Verlust</th><th class="r">Level</th></tr>${l.map(x => `<tr><td>${x.m ? "×" + x.m : "Übung"}</td><td class="r">${fmt(fee(x.m))}</td><td class="r">${fmt(x.entry)}</td><td class="r">${fmt(maxLoss(x))}</td><td class="r">${x.level}</td></tr>`).join("")}</table>`;
  const decks = [["basis", "Grundspiel"], ["doppel", "Doppeldeck (ohne Zusatzkarten)"], ["eskalation", "Eskalation"], ["nachbar", "Nachbarteam"], ["ueberleben", "Überleben"]].map(([k, n]) => {
    const d = buildDeck(k); const cnt = {}; d.forEach(c => cnt[c.k] = (cnt[c.k] || 0) + 1);
    return `<tr><td>${n}</td><td class="r">${d.length}</td><td>${Object.entries(cnt).map(([kk, v]) => `${KIND_NAMES[kk]} ${v}`).join(", ")}</td></tr>`; }).join("");
  screen(`${backLink}<h2>Regeln & Zahlen</h2>
    <p>Hier steht jede Zahl, nach der das Spiel rechnet. Es gibt keine versteckten Werte.</p>
    <h3>Ablauf</h3><p>Jeder bekommt 7 Karten. Gelegt wird auf gleiche Farbe, gleiche Zahl oder gleiches Symbol. Joker gehen immer. Antippen hebt eine Karte an, nochmal tippen oder nach oben wischen legt sie. Statt zu legen darfst du 1 Karte ziehen und sie sofort legen, wenn sie passt. Passt nichts, zieht das Spiel für dich. Wer zuerst keine Karten mehr hat, gewinnt. Ist der Stapel auch nach dem Mischen leer, endet die Partie und die Handpunkte entscheiden.</p>
    <p><b>Teams</b> (Paartisch, Nachbarteam): Die Karten deines Partners liegen offen. Das gilt für beide Teams gleich – auch die Bots sehen die Karten ihres Partners.</p>
    <p>Bei nur noch einer Karte rufst du <b>„Letzte!“</b> – schon vorher mit 2 Karten, wenn eine davon passt. Vergessen? Dann können dich die anderen 3 Sekunden lang erwischen: +2 Karten. Automatisch gerufen wird, wenn du eine gerade gezogene Karte legst oder nach einem Handtausch 1 Karte hast. Das Auto-Play ruft nicht für dich.</p>
    <p><b>+4-Prüfung:</b> Ein Joker +4 darf man nur legen, wenn man keine Karte der Farbe hat, die vorher lag. Wer ihn abbekommt, wird gefragt: „Hatte der Leger noch eine Karte dieser Farbe?“ <b>Nein</b> – du ziehst 4. <b>Ja, prüfen</b> – das Spiel schaut nach, seine Karten bleiben verdeckt: Hatte er eine (Treffer), zieht er 4 und du bist normal dran. Hatte er keine (daneben), ziehst du 6 und setzt aus. Läuft deine Zugzeit ab, wird nicht geprüft.</p>
    <p><b>Stapeln</b> (wenn an): ${HOUSE_RULES.find(h => h.key === "stack").help}</p>
    <p><b>Werfen:</b> Karte antippen legt sie – oder greif sie, zieh sie nach oben und lass sie mit Schwung los: Sie fliegt von dort auf den Stapel.</p>
    <h3>Wertung</h3><p>Zahlkarte = Augenwert, farbige Aktionskarte = 20, schwarze Karte = 50. Platz 2–4 nach Handpunkten (bei Gleichstand: weniger Karten, dann Sitz). Aufgeben zählt als letzter Platz und bringt keine Erfahrung (Ausnahme Überleben: Wer schon ausgeschieden ist, beendet die Partie mit seinem Platz). Auf dem Übungstisch zählt eine aufgegebene Partie nicht, beendet aber eine Siegesserie.</p>
    <h3>Abrechnung</h3><p>Platz 3 zahlt Handpunkte × M, mindestens ${MIN_LOSS.third} × M. Platz 4 zahlt Handpunkte × M, mindestens ${MIN_LOSS.fourth} × M. Kein Verlust ist größer als der Einlass des Tischs oder dein Guthaben.</p>
    <p>Platz 1 bekommt die Hälfte (abgerundet) plus Bonus: 1,5 × (Punkte Platz 2 − Punkte Platz 1), mindestens 20, höchstens 0,25 × max(P3 + P4 − 2·P1, 100) – jeweils × M. Platz 2 bekommt den Rest. Teams (Paartisch, Nachbarteam): Jeder Verlierer zahlt die Teampunkte × M (mind. ${MIN_LOSS.team} × M), das Siegerteam teilt.</p>
    <p>Dazu zahlt jeder die Gebühr ${FEE_FACTOR} × M. Gegen gleich starke Gegner verliert man also im Schnitt genau die Gebühr – mehr nicht.</p>
    ${lad("Grundspiel-Tische", LADDERS.grund)}${lad("Doppeldeck-Tische", LADDERS.doppel)}
    <h3>Chips</h3><p>Start: ${START_CHIPS} Chips. Nachschub: unter ${SUPPLY.below} Chips gibt es ${SUPPLY.amount}, höchstens ${SUPPLY.perDay}× in 24 Stunden.
    <b>Comeback-Tisch:</b> unter ${COMEBACK.below} Chips gibt es in jedem Modus mit Tischen einen Tisch ×${COMEBACK.m} ohne Gebühr. Du verlierst höchstens, was du hast; die Bots zahlen wie sonst, je Platz höchstens ${COMEBACK.entry} Chips – ein Sieg bringt bis zu ${fmt(2 * COMEBACK.entry)} Chips. Für Trophäen zählt er wie ein ×1-Tisch.
    <b>Übungssieg:</b> Gewinnst du am Übungstisch (auch Labor und Überleben), gibt es ${PRACTICE.reward} Chips, höchstens ${PRACTICE.perDay}× pro Tag. Tagesbonus ab Level 3: ${DAILY.join(" / ")} (Tag 1–7, dann von vorn, ohne Zurücksetzen). Chips sind Spielgeld: nicht kaufbar, nicht auszahlbar. Wochenaufgaben: drei kleine Ziele mit Chips als Belohnung; sie verfallen nicht, nur erledigte werden montags ersetzt.</p>
    <h3>Erfahrung & Level</h3><p>EXP je Partie: Vierertisch ${EXP_FFA[4].join(" / ")} nach Platz, Teams ${EXP_TEAM.win} (Sieg) / ${EXP_TEAM.lose}. Nächstes Level braucht max(8 + 4·L, 10·L − 30) EXP.</p>
    <table class="t"><tr><th>Level</th><th>Freischaltung</th></tr>${UNLOCKS.map(u => `<tr><td>${u.level}</td><td>${esc(u.what)}</td></tr>`).join("")}</table>
    <h3>Trophäen</h3><p>Nur an Tischen mit Einsatz. Sieg: +${TROPHY.win}, der erste Sieg des Tages (UTC) zählt doppelt. Tisch-Bonus: Spielst du mindestens am Mindest-Multiplikator für deinen Stand, gibt es +2, je Verdopplung darüber +2 mehr, höchstens +${TROPHY.bonusMax}. Mindest-Multiplikator: ${BONUS_MIN.map(([mx, mm]) => (mx === Infinity ? "darüber" : "bis " + fmt(mx)) + " ×" + mm).join(", ")}.
      Niederlage (Letzter, verlorenes Team, Aufgeben): −(${TROPHY.lossBase} + 1 je ${TROPHY.lossPer} Trophäen), höchstens −${TROPHY.lossMax}; Platz 3 am Vierertisch die Hälfte, Platz 2 nichts. Unter die höchste erreichte Stufe der Trophäenstraße fällst du nie.</p>
    <table class="t"><tr><th>Stufe</th><th>Medaille</th><th class="r">Belohnung</th></tr>${ROAD.map(r => `<tr><td>${fmt(r.at)}</td><td>${r.medal || ""}</td><td class="r">${fmt(r.reward)} Chips</td></tr>`).join("")}</table>
    <h3>Tagesregeln</h3><table class="t"><tr><th>Tag</th><th>Name</th><th>Regeln</th></tr>${DAY_RULES.map((d, i) => `<tr><td>${DAY_NAMES[i]}</td><td>${d.name}</td><td>${dayRulesText(d)}</td></tr>`).join("")}</table>
    <h3>Tagesdeck</h3><p>Jeden Tag (UTC) ein Deck für alle: Seed aus dem Datum, Bots der Stufen ${DAILY_DECK.stages.join(", ")} mit festen Namen, Grundspiel ohne Hausregeln, 7 Karten, Partie-Uhr ${DAILY_DECK.matchTime / 60} Minuten. Gewertet wird der erste Versuch des Tages (Aufgeben = 0 Punkte), weitere Partien sind Übung. Punkte: Sieg = ${DAILY_POINTS.win} + Handpunkte der Gegner, Platz 2 = ${DAILY_POINTS.place[1]}, Platz 3 = ${DAILY_POINTS.place[2]}, Platz 4 = 0. Ohne Einsatz; Erfahrung wie am Übungstisch. Verpasste Tage kosten nichts.</p>
    <h3>Stufenturnier</h3><p>Start mit ${TOURNEY.start} Punkten, je Partie ${TOURNEY.delta.map(d => (d > 0 ? "+" : "") + d).join(" / ")} nach Platz. Nach Runde 1–8 musst du mindestens ${TOURNEY.targets.join(" / ")} haben. Dann Halbfinale (Platz 1–2 kommen weiter) und Finale. Jede Partie dauert ${TOURNEY.time} s mit ${TOURNEY.hand} Startkarten, danach zählen die Handpunkte. Preise: ${TOURNEY.prizes.map(fmt).join(" / ")} Chips, Halbfinale ${TOURNEY.semiPrize}. Kein Startgeld, Neustart gratis.</p>
    <h3>Decks</h3><table class="t"><tr><th>Deck</th><th class="r">Karten</th><th>Inhalt</th></tr>${decks}</table>
    <h3>Alle Karten</h3>${kinds.map(k => `<div class="cardrow"><div class="c">${cardSvg(sample(k))}</div><div><b>${KIND_NAMES[k]}</b>${KIND_HELP[k] || ""}${["n"].includes(k) ? "" : ` <small>(${cardPoints(sample(k))} Punkte)</small>`}</div></div>`).join("")}
    <h3>Rätsel „Letzter Zug“</h3><p>Lege alle Karten in einem einzigen Zug ab – mit genau diesen Regeln. Die Gegner prüfen jede +4, „Letzte!“ wird automatisch gerufen. Jedes Rätsel ist vom Computer nachgerechnet lösbar. Ohne Tipp gelöst gibt es einen ★. Ein Kapitel öffnet sich, wenn du 3 Rätsel des vorigen gelöst hast.</p>
    <h3>Sammlung</h3><p>Gesichter sind frei wählbar. Avatar-Rahmen, Kartenrücken und Spielmatten werden nur durchs Spielen freigeschaltet (Siege, Rätsel, Tagesdeck, Sterne, Wochenaufgaben, Trophäen-Medaillen). Nichts davon ist käuflich, und nichts ändert die Regeln.</p>
    <h3>Sterne & Rückmeldung</h3><p>Jeder Modus hat 3 Sterne: Gewinne gegen Gegner, die alle mindestens Stufe 3 (★), Stufe 5 (★★) oder Stufe 7 (★★★) haben – am einfachsten mit „Stark“. Nach jeder Partie zeigt „Wie lief’s?“ nur Zählbares aus dem Protokoll: wie viele Karten dir fehlten, dein Startblatt und aufgezwungene Karten im Vergleich zu den Gegnern (Glück) und Strafkarten durch eigene Fehler.</p>
    <h3>Bots</h3><p>Sieben Stufen. Sie sehen nur ihre eigene Hand, die offenen Karten und wie viele Karten jeder hat. Ab Stufe 5 merken sie sich, was alle am Tisch gesehen haben: Wer bei einer Farbe ziehen musste, hat sie vermutlich nicht. Das vergessen sie wieder, sobald derjenige Strafkarten bekommt oder Karten tauscht.</p>
    <table class="t"><tr><th>Stufe</th><th class="r">Zufallszüge</th><th class="r">„Letzte!“</th><th class="r">Erwischen</th><th class="r">+4 prüfen</th><th class="r">Stärke</th></tr>${Object.entries(STAGES).map(([k, x]) => `<tr><td>${k} ${x.name}</td><td class="r">${Math.round(x.rand * 100)} %</td><td class="r">${Math.round(x.call * 100)} %</td><td class="r">${Math.round(x.catch * 100)} %</td><td class="r">${Math.round(x.challenge * 100)} %</td><td class="r">${fmt(STAGE_ELO[k])}</td></tr>`).join("")}</table>
    <p>„Stärke“ ist gemessen: je Stufe 8000 Partien gegen drei Bots der Stufe 4 (= 1000). Ehrlich gesagt: Bei diesem Spiel entscheidet viel das Glück – über Stufe 4 hinaus werden Bots beim Kartenlegen kaum besser, nur aufmerksamer (rufen, erwischen, prüfen, schneller reagieren).</p>
    <p><b>Gegner:</b> Leicht = alle Stufe 1, Stark = alle Stufe 7, Gemischt = Stufen 1, 4 und 7 im Wechsel. <b>Passend</b> wählt vor jeder Partie drei Stufen nach deiner <b>Spielstärke</b> (Elo-Zahl, Start ${SKILL.start}): im Schnitt ${SKILL.edge} Punkte unter dir – dann gewinnst du etwa jede 3. Partie statt jede 4. Die Zahl ändert sich nach jeder Partie um höchstens ${3 * SKILL.kNew} (die ersten ${SKILL.newGames} Partien) bzw. ${3 * SKILL.k}. Aufgeben zählt als letzter Platz, eine nicht gewertete Übungspartie gar nicht.</p>`);
}

// ---------- Klänge anpassen ----------
const SFX_HIDDEN = new Set(["rage", "boom.rage"]);                 // Wutwurf: Überraschung in Eskalation, hier nicht aufgeführt
const sfxOpen = new Set();
// Gruppen der Klänge-Seite (was nicht genannt ist, landet unter „Weitere“)
const SFX_CATS = [["Karten legen & ziehen", ["card", "deal", "draw", "lift", "shuffle", "tick", "square"]],
  ["Aktionskarten", ["skip", "reverse", "color", "hit", "boom", "swap", "trick", "bonus", "challenge"]],
  ["Rufe & Mitspieler", ["last", "callme", "caught", "say", "out"]], ["Uhr, Chips & Ende", ["clock", "minute", "chip", "win", "lose", "level"]], ["Menü", ["click"]]];                                            // aufgeklappte Unterklang-Gruppen (bleiben beim Neuzeichnen offen)
async function sounds() {
  topbar();
  const S = await sfxState();
  if (location.hash !== "#klaenge") return false;                    // inzwischen weggetippt
  const secs = d => d ? `${d < 10 ? d.toFixed(1).replace(".", ",") : Math.round(d)} s` : "";
  const labels = {};
  const desc = (k, hint, sub) => { const x = S[k]; return x.mode === "off" ? "aus" : x.mode === "own" ? `eigene Datei: ${esc(x.file)} · ${secs(x.dur)}${x.dur > OWN_MAX_S ? ` (spielt nur ${OWN_MAX_S} s)` : ""}` : sub ? "wie oben" : esc(hint); };
  const row = (k, label, hint, sub) => { const x = S[k];
    return `<div class="sfx-row ${x.mode}${sub ? " sub" : ""}" data-n="${k}"><div class="sfx-t"><b>${label}</b><small>${desc(k, hint, sub)}</small></div>
      <div class="sfx-btns">${canRecord() ? `<button class="icon-btn sfx-rec" data-rec aria-label="${esc(labels[k])} aufnehmen">${MIC}</button>` : ""}<button class="icon-btn sfx-play" data-play aria-label="${esc(labels[k])} anhören" ${x.mode === "off" ? "disabled" : ""}>▶</button></div>
      <div class="seg sfx-seg" role="group" aria-label="${esc(labels[k])}">${[["std", sub ? "Wie oben" : "Standard"], ["own", "Eigener"], ["off", "Aus"]].map(([v, l]) => `<button data-v="${v}" class="${x.mode === v ? "sel" : ""}" aria-pressed="${x.mode === v}">${l}</button>`).join("")}</div>
      ${x.file ? `<div class="sfx-own"><label>Lautstärke <input type="range" min="0" max="150" step="5" value="${Math.round(x.vol * 100)}" data-vol aria-label="Lautstärke ${esc(labels[k])}"><output>${Math.round(x.vol * 100)} %</output></label><button class="sfx-var ${x.vary ? "on" : ""}" data-vary aria-pressed="${x.vary}"><span class="sw"></span>Variationen</button><button class="btn ghost small" data-file>Andere Datei</button></div>` : ""}</div>`; };
  const group = ([k, label, hint, subs0]) => {
    const subs = subs0?.filter(([sk]) => !SFX_HIDDEN.has(k + "." + sk));
    labels[k] = label; (subs || []).forEach(([sk, sl]) => { labels[k + "." + sk] = `${label} – ${sl}`; });
    if (!subs) return row(k, label, hint);
    const set = subs.filter(([sk]) => S[k + "." + sk].mode !== "std").length;
    return `<div class="sfx-grp">${row(k, label, hint)}<details class="sfx-subs" data-g="${k}" ${sfxOpen.has(k) ? "open" : ""}>
      <summary>Feiner einstellen: ${subs.slice(0, 4).map(([, sl]) => esc(sl)).join(", ")}${subs.length > 4 ? " …" : ""}${set ? ` <span class="sfx-cnt">${set} angepasst</span>` : ""}</summary>
      ${subs.map(([sk, sl]) => row(k + "." + sk, esc(sl), "", true)).join("")}</details></div>`; };
  const inCat = new Set(SFX_CATS.flatMap(([, ks]) => ks)), cats = [...SFX_CATS, ["Weitere", SOUNDS.map(x => x[0]).filter(k => !inCat.has(k) && !SFX_HIDDEN.has(k))]];
  const list = cats.filter(([, ks]) => ks.length).map(([t, ks]) => `<section class="sfx-cat"><h3>${t}</h3>${ks.map(k => SOUNDS.find(x => x[0] === k)).filter(Boolean).map(group).join("")}</section>`).join("");
  const nOwn = SOUND_KEYS.filter(k => S[k].mode === "own").length, nOff = SOUND_KEYS.filter(k => S[k].mode === "off").length;
  const s = screen(`<button class="back" data-go="einst">‹ Zurück</button><h2>Klänge anpassen</h2>
    <div class="sfx-top">
      <p>Jedes Geräusch: <b>Standard</b>, <b>Eigener</b> (Tondatei${canRecord() ? " oder Aufnahme mit dem Mikrofon" : ""}) oder <b>Aus</b>. ▶ hört rein.</p>
      <div class="sfx-stat"><span>${nOwn || nOff ? [nOwn && `${nOwn} eigene`, nOff && `${nOff} aus`].filter(Boolean).join(" · ") : "alles Standard"}</span><button class="btn ghost small" data-allstd ${nOwn || nOff ? "" : "disabled"}>Alle auf Standard</button></div>
      ${P.settings.sound ? "" : `<p class="sfx-warn"><b>Der Ton ist gerade aus</b> (Einstellungen → Ton). Probehören geht trotzdem.</p>`}
      <details class="sfx-help"><summary>So funktioniert es</summary>
        <p><b>Eigene Datei:</b> MP3, OGG, WAV oder M4A bis ${OWN_MAX_MB} MB, gespielt werden höchstens ${OWN_MAX_S} s.${canRecord() ? " <b>Aufnahme:</b> beginnt genau beim ersten Ton und endet nach kurzer Stille – nichts ist zeitversetzt." : ""}</p>
        <p><b>Variationen:</b> lässt eine eigene Datei jedes Mal etwas anders klingen (Tonhöhe, Lautstärke, Klangfarbe; jeder Mitspieler mit eigener Stimmlage).</p>
        <p><b>Feiner einstellen:</b> eigener Klang je Kartenart, je Strafkarten-Stufe (+2 … +12 und mehr), je gewählter Farbe usw. „Wie oben“ heißt: Es gilt der Hauptklang darüber.</p>
        <p>Eigene Dateien bleiben nur in diesem Browser und sind nicht im Spielstand-Export.</p></details>
    </div>
    <div class="sfx-list">${list}</div>
    <input type="file" id="sfxfile" accept="audio/*,.mp3,.ogg,.wav,.m4a,.aac,.opus,.webm" hidden>`);
  const file = s.querySelector("#sfxfile"); let target = null;
  const rerender = () => { const y = s.scrollTop; sounds().then(ok => { if (ok) $("#screen").scrollTop = y; }); };
  const pickFile = k => { target = k; file.value = ""; file.click(); };
  file.onchange = async () => {
    const f = file.files[0], k = target; if (!f || !k) return;
    try { await setOwnFile(k, f); preview(k, "own"); rerender(); } catch (e) { fx.toast(e.message || "Datei konnte nicht übernommen werden.", 4000); }
  };
  s.querySelectorAll(".sfx-subs").forEach(d => d.addEventListener("toggle", () => { d.open ? sfxOpen.add(d.dataset.g) : sfxOpen.delete(d.dataset.g); }));
  s.querySelectorAll(".sfx-row").forEach(r => { const k = r.dataset.n;
    r.querySelector("[data-play]").onclick = () => preview(k);
    r.querySelectorAll(".sfx-seg [data-v]").forEach(b => b.onclick = async () => {
      const v = b.dataset.v;
      if (v === "own" && !S[k].file) return pickFile(k);                 // erst nach erfolgreichem Laden auf „Eigener“
      await setSfx(k, { mode: v }); rerender(); if (v !== "off") preview(k, v);
    });
    r.querySelector("[data-file]")?.addEventListener("click", () => pickFile(k));
    r.querySelector("[data-rec]")?.addEventListener("click", () => recordFor(k, labels[k], rerender));
    const vb = r.querySelector("[data-vary]");
    if (vb) vb.onclick = async () => { const on = !vb.classList.contains("on"); vb.classList.toggle("on", on); vb.setAttribute("aria-pressed", on); S[k].vary = on; await setSfx(k, { vary: on });
      if (S[k].mode === "own") preview(k, "own"); };
    const vol = r.querySelector("[data-vol]");
    if (vol) { vol.oninput = () => { r.querySelector("output").textContent = vol.value + " %"; setVolLive(k, vol.value / 100); };
      vol.onchange = async () => { await setSfx(k, { vol: vol.value / 100 }); if (S[k].mode === "own") preview(k, "own"); }; }
  });
  s.querySelector("[data-allstd]").onclick = async () => { for (const k of SOUND_KEYS) if (S[k].mode !== "std") await setSfx(k, { mode: "std" }); rerender(); };
  return true;
}

// Aufnahme-Dialog: wartet auf den ersten Ton, nimmt bis zur Stille auf, dann anhören / nochmal / übernehmen
function recordFor(k, label, after) {
  let rec = null, res = null, url = null;
  const sh = modal.open(`<h2>Aufnahme: ${esc(label)}</h2><p class="rec-msg" aria-live="polite">Mikrofon wird geöffnet …</p>
    <div class="rec-meter" aria-hidden="true"><i></i><b></b></div>
    <div class="row rec-btns"><button class="btn ghost" data-cancel>Abbrechen</button><button class="btn red" data-stop hidden>Stopp</button>
      <button class="btn ghost" data-again hidden>Nochmal</button><button class="btn ghost" data-hear hidden>▶ Anhören</button><button class="btn gold" data-take hidden>Übernehmen</button></div>`,
    { center: true, onclose: () => { rec?.cancel(); if (url) URL.revokeObjectURL(url); } });
  const msg = sh.querySelector(".rec-msg"), bar = sh.querySelector(".rec-meter i"), thr = sh.querySelector(".rec-meter b");
  const show = (...names) => { const bs = [...sh.querySelectorAll(".rec-btns [data-cancel], .rec-btns [data-stop], .rec-btns [data-again], .rec-btns [data-hear], .rec-btns [data-take]")];
    const had = bs.includes(document.activeElement);
    bs.forEach(b => { b.hidden = !names.some(n => b.hasAttribute("data-" + n)); });
    if (had || !sh.contains(document.activeElement)) bs.find(b => !b.hidden)?.focus({ preventScroll: true }); };
  const gone = () => { if (sh.isConnected) return false; rec?.cancel(); if (url) { URL.revokeObjectURL(url); url = null; } return true; };   // Dialog von einem anderen verdrängt
  const pct = v => Math.min(100, Math.sqrt(v) * 100);               // Wurzel: leise Töne sichtbar
  const start = () => {
    res = null; if (url) { URL.revokeObjectURL(url); url = null; }
    sh.classList.remove("rec-on"); show("cancel"); msg.textContent = "Mikrofon wird geöffnet …";
    rec = record({
      onLevel: (p, t) => { if (gone()) return; bar.style.width = pct(p) + "%"; thr.style.left = pct(t) + "%"; },
      onState: (st, info) => { if (gone()) return;
        if (st === "calib") msg.textContent = "Kurz still sein – Grundrauschen wird gemessen …";
        if (st === "armed") msg.innerHTML = "<b>Bereit.</b> Mach jetzt das Geräusch – die Aufnahme startet genau beim ersten Ton (Strich = Schwelle).";
        if (st === "rec") { sh.classList.add("rec-on"); msg.innerHTML = "<b>● Aufnahme</b> – endet nach kurzer Stille."; show("stop"); }
        if (st === "done") { sh.classList.remove("rec-on"); msg.textContent = `${info.dur.toFixed(2).replace(".", ",")} s aufgenommen – Stille vorn und hinten ist abgeschnitten.`; show("again", "hear", "take"); }
        if (st === "error") { sh.classList.remove("rec-on"); msg.textContent = info.msg; show("cancel", "again"); }
      } });
    rec.done.then(r => { res = r; if (r && sh.isConnected) { url = URL.createObjectURL(new Blob([r.wav], { type: "audio/wav" })); hear(); } });
  };
  const hear = () => { if (url) { const a = new Audio(url); a.play().catch(() => {}); } };
  sh.querySelector("[data-cancel]").onclick = () => modal.close();
  sh.querySelector("[data-stop]").onclick = () => rec?.stop();
  sh.querySelector("[data-again]").onclick = start;
  sh.querySelector("[data-hear]").onclick = hear;
  sh.querySelector("[data-take]").onclick = async () => {
    if (!res) return;
    const d = new Date(), name = `Aufnahme ${d.toLocaleDateString("de-DE")} ${d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}.wav`;
    try { await setOwnFile(k, new File([res.wav], name, { type: "audio/wav" })); modal.close(); after(); } catch (e) { msg.textContent = e.message || "Speichern ging nicht."; }
  };
  start();
}

// ---------- Einstellungen ----------
function settings() {
  topbar();
  const st = P.settings;
  const s = screen(`${backLink}<h2>Einstellungen</h2>
    <h3>Du</h3><button class="btn ghost" data-go="sammlung" style="width:100%;margin-bottom:10px">Gesicht, Rahmen, Kartenrücken, Spielmatte …</button><label class="field">Dein Name<input id="nm" maxlength="16" value="${esc(P.name)}"></label>
    <h3>Ton & Anzeige</h3><div class="toggles">
      <button class="tg ${st.sound ? "on" : ""}" data-k="sound"><div><b>Ton</b><small>Klänge beim Legen, Ziehen, Gewinnen</small></div><span class="sw"></span></button>
      <button class="tg" data-go="klaenge"><div><b>Klänge anpassen</b><small>Jedes Geräusch einzeln: eigene Datei, Lautstärke oder aus</small></div><span class="more">›</span></button>
      <button class="tg ${st.chat ? "on" : ""}" data-k="chat"><div><b>Sprüche der Bots</b><small>Bots kommentieren das Spiel und antworten auf deine Sprüche</small></div><span class="sw"></span></button>
      ${fsReq && !fsApp() ? `<button class="tg ${st.fullscreen ? "on" : ""}" data-k="fullscreen"><div><b>Vollbild</b><small>Im Handy-Browser ohne Adress- und Statusleiste, quer festgehalten</small></div><span class="sw"></span></button>` : ""}
    </div>
    ${!fsReq && !fsApp() && !navigator.standalone ? `<p class="hint-s">Vollbild auf dem iPhone: in Safari „Teilen“ → „Zum Home-Bildschirm“, dann startet UNOK ohne Browserleiste.</p>` : ""}
    <h3>Tisch</h3><h4 class="opt">Kulisse</h4><div class="seg" data-seg="theme">${[["stube", "Wohnzimmer"], ["wiese", "Wiese"], ["arena", "Arena"], ["nacht", "Nacht"]].map(([v, l]) => `<button class="${st.theme === v ? "sel" : ""}" data-v="${v}">${l}</button>`).join("")}</div>
    <p class="hint-s">Der Tisch steht im Wohnzimmer, im Garten, in der Arena oder bei Nacht unter einer Lampe.</p>
    <h3>Tempo & Zeit</h3><h4 class="opt">Animationen</h4><div class="seg" data-seg="speed">${["normal", "schnell"].map(v => `<button class="${st.speed === v ? "sel" : ""}" data-v="${v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join("")}</div>
    <h4 class="opt">Partie-Uhr</h4><div class="seg" data-seg="matchTime">${[[180, "3 min"], [300, "5 min"], [0, "Aus"]].map(([v, l]) => `<button class="${st.matchTime === v ? "sel" : ""}" data-v="${v}">${l}</button>`).join("")}</div>
    <p class="hint-s">Wie im Original: Ist die Zeit um, gewinnt die Hand mit den wenigsten Punkten. In der letzten Minute ist die Zugzeit kürzer (höchstens 6 s). Turnierpartien dauern immer 90 s.</p>
    <h4 class="opt">Zugzeit</h4><div class="seg" data-seg="turnTime">${[[10, "10 s"], [15, "15 s"], [25, "25 s"], [0, "Aus"]].map(([v, l]) => `<button class="${st.turnTime === v ? "sel" : ""}" data-v="${v}"${!v && st.matchTime ? " disabled" : ""}>${l}</button>`).join("")}</div>
    <p class="hint-s">Gilt für Partien gegen Bots. Mit Partie-Uhr gibt es immer eine Zugzeit („Aus“ nur ohne Uhr). Verpasst du zwei Züge hintereinander, spielt Auto-Play für dich weiter, bis du auf „Selbst spielen“ tippst.</p>
    <h3>Fairness</h3><label class="field">Eigener Seed für alle Partien (optional)<input id="ps" maxlength="64" value="${esc(st.playerSeed)}" placeholder="leer = zufällig"></label>
    <p class="hint-s">Mischt bei jeder Partie mit – so kannst du sicher sein, dass das Deck nicht vorher feststand. Mehr unter „Fairness“.</p>
    <h3>Spielstand</h3><p>Alles liegt nur auf diesem Gerät. Zum Umziehen exportieren und auf dem neuen Gerät importieren.</p>
    <div class="row wrap"><button class="btn ghost small" data-x="export">Exportieren</button><button class="btn ghost small" data-x="import">Importieren</button><button class="btn red small" data-x="reset">Zurücksetzen</button></div>
    <input type="file" id="file" accept="application/json,.json" hidden>
    <h3>Über UNOK</h3><p><b>Datenschutz:</b> UNOK sammelt keine Daten, hat keine Werbung und kein Tracking. Es gibt kein Konto. Der Spielstand bleibt im Speicher dieses Browsers bzw. dieser App.</p>
    <p><b>Lizenzen:</b> Eigener Code und eigene Grafik. Schrift „Fredoka“ unter SIL Open Font License 1.1. Klänge: Aufnahmen von Kenney (kenney.nl) unter CC0.</p><p><button class="btn ghost small" data-lic>Lizenztexte anzeigen</button></p>
    <p class="note">UNOK – UndNochOineKadde · Version 0.29.1</p>`);
  s.querySelector("[data-lic]").onclick = async () => {
    let txt = "";
    for (const f of ["assets/LIZENZEN.txt", "assets/fonts/OFL.txt"]) { try { txt += (await (await fetch(f)).text()) + "\n\n"; } catch { /* offline ohne Cache */ } }
    modal.open(`<h2>Lizenzen</h2><pre style="white-space:pre-wrap;font-size:12px;max-height:60vh;overflow:auto">${esc(txt.trim() || "Lizenztexte gerade nicht ladbar.")}</pre><button class="btn wide" data-ok>Schließen</button>`, { center: true })
      .querySelector("[data-ok]").onclick = () => modal.close();
  };
  s.querySelector("#nm").oninput = e => { P.name = e.target.value.trim().slice(0, 16) || "Du"; save(); };
  s.querySelector("#ps").onchange = e => { st.playerSeed = e.target.value.trim(); save(); };
  s.querySelectorAll("[data-k]").forEach(b => b.onclick = () => { const k = b.dataset.k; st[k] = !st[k]; b.classList.toggle("on", st[k]); setSound(st.sound); save(); if (k === "fullscreen") st.fullscreen ? enterFs() : exitFs(); if (st.sound) snd("click"); });
  s.querySelectorAll("[data-seg]").forEach(seg => seg.querySelectorAll("[data-v]").forEach(b => b.onclick = () => {
    const k = seg.dataset.seg, v = k === "turnTime" || k === "matchTime" ? +b.dataset.v : b.dataset.v; st[k] = v;
    seg.querySelectorAll("[data-v]").forEach(x => x.classList.toggle("sel", x === b));
    if (k === "matchTime") {                                         // Uhr an → Zugzeit „Aus“ gesperrt (war sie aus: 10 s)
      if (v && !st.turnTime) st.turnTime = 10;
      s.querySelectorAll('[data-seg="turnTime"] [data-v]').forEach(x => { x.classList.toggle("sel", +x.dataset.v === st.turnTime); x.disabled = !+x.dataset.v && !!v; });
    } fx.setSpeed(st.speed); document.body.dataset.theme = st.theme; save(); }));
  // Export: Datei-Download, dazu der Text zum Kopieren (in der Android-App gibt es keinen Browser-Download)
  s.querySelector('[data-x="export"]').onclick = () => {
    const json = store.exportJson();
    try {
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([json], { type: "application/json" })); a.download = `unok-spielstand-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    } catch { /* kein Download möglich */ }
    const sh = modal.open(`<h2>Spielstand exportiert</h2><p>Falls kein Download startet: Text kopieren und auf dem neuen Gerät unter „Importieren“ einfügen.</p>
      <textarea class="field" readonly style="width:100%;height:140px;font-size:11px">${esc(json)}</textarea><div class="row"><button class="btn ghost" style="flex:1" data-cp>Kopieren</button><button class="btn" style="flex:1" data-ok>Fertig</button></div>`, { center: true });
    sh.querySelector("[data-cp]").onclick = async () => { const ta = sh.querySelector("textarea"); ta.select(); try { await navigator.clipboard.writeText(json); } catch { document.execCommand?.("copy"); } fx.toast("Kopiert."); };
    sh.querySelector("[data-ok]").onclick = () => modal.close();
  };
  const file = s.querySelector("#file");
  const doImport = text => {
    try { store.importJson(text); modal.close(); setSound(P.settings.sound); fx.setSpeed(P.settings.speed); fx.toast("Spielstand importiert."); settings(); }
    catch (e) { fx.toast("Import fehlgeschlagen: " + (e instanceof SyntaxError ? "kein gültiger Spielstand-Text." : e.message)); }
  };
  s.querySelector('[data-x="import"]').onclick = () => {
    const sh = modal.open(`<h2>Spielstand importieren</h2><p>Ersetzt den Stand auf diesem Gerät.</p><button class="btn ghost wide" data-f>Datei wählen</button>
      <p style="margin:12px 0 4px">oder Text einfügen:</p><textarea class="field" style="width:100%;height:110px;font-size:11px"></textarea><button class="btn wide" data-t style="margin-top:8px">Text übernehmen</button>`, { center: true });
    sh.querySelector("[data-f]").onclick = () => file.click();
    sh.querySelector("[data-t]").onclick = () => doImport(sh.querySelector("textarea").value);
  };
  file.onchange = async () => { const f = file.files[0]; if (f) doImport(await f.text()); file.value = ""; };
  s.querySelector('[data-x="reset"]').onclick = () => {
    const sh = modal.open(`<h2>Wirklich zurücksetzen?</h2><p>Chips, Level, Statistik und Erfolge werden gelöscht.</p><div class="row"><button class="btn ghost" style="flex:1" data-n>Abbrechen</button><button class="btn red" style="flex:1" data-y>Löschen</button></div>`, { center: true });
    sh.querySelector("[data-n]").onclick = () => modal.close();
    sh.querySelector("[data-y]").onclick = () => { store.reset(); clearOwnSounds(); setSound(P.settings.sound); fx.setSpeed(P.settings.speed); modal.close(); go("lobby"); };
  };
}

// ---------- Trophäenstraße ----------
function trophaeen() {
  topbar();
  const tr = P.trophies, next = ROAD.find(r => r.at > tr.best), floor = trophyFloor(tr.best), medal = medalOf(tr.best);
  const prev = ROAD.filter(r => r.at <= tr.best).at(-1)?.at || 0;
  const pct = next ? Math.min(100, Math.max(0, (tr.cur - prev) / (next.at - prev) * 100)) : 100;
  const firstToday = tr.lastWinDay !== new Date().toISOString().slice(0, 10);
  screen(`${backLink}<h2>Trophäenstraße</h2>
    <div class="hero"><div class="trobig">${ICON.cup}</div><div class="grow"><b style="font-size:22px">${fmt(tr.cur)}</b> <small>Trophäen${medal ? " · Medaille " + medal : ""}</small>
      <div class="bar" style="margin:6px 0 3px"><i style="width:${pct.toFixed(0)}%"></i></div>
      <small>${next ? `Nächste Stufe: ${fmt(next.at)} (+${fmt(next.reward)} Chips)` : "Alle Stufen erreicht!"} · Höchststand ${fmt(tr.best)}${floor ? ` · gesichert: ${fmt(floor)}` : ""}</small></div></div>
    <p>Trophäen gibt es an Tischen mit Einsatz: +${TROPHY.win} je Sieg${firstToday ? ` – <b>dein erster Sieg heute zählt doppelt</b>` : ""}, bis zu +${TROPHY.bonusMax} Bonus an hohen Tischen (ab ×${BONUS_MIN.find(([mx]) => tr.cur <= mx)[1]} für deinen Stand). Wer verliert, gibt ein paar ab – aber nie unter die letzte erreichte Stufe.</p>
    <div class="path road">${ROAD.map(r => `<div class="step ${r.at <= tr.best ? "done" : r === next ? "cur" : ""}"><span class="dot">${r.at <= tr.best ? "✓" : ""}</span><div class="grow"><b>${fmt(r.at)}</b>${r.medal ? ` · Medaille ${r.medal}` : ""}<br><small>+${fmt(r.reward)} Chips</small></div></div>`).join("")}</div>`);
}

// ---------- Stufenturnier ----------
function tourneyLabel(t) { if (!t) return ""; return t.phase === "quali" ? `Runde ${t.round + 1}/8` : t.phase === "semi" ? "Halbfinale" : t.phase === "final" ? "Finale" : "beendet"; }
function turnier() {
  topbar();
  const L = lvl();
  if (!unlocked(L.level, "turnier")) { screen(`${backLink}<h2>Stufenturnier</h2><p>Wird mit Level 7 frei. Du bist Level ${L.level}.</p>`); return; }
  const t = P.tourney;
  const steps = [...TOURNEY.targets.map((g, i) => ({ label: `Runde ${i + 1}`, sub: `Ziel: ${fmt(g)} Punkte`, i })), { label: "Halbfinale", sub: "Platz 1–2 kommen weiter", i: 8 }, { label: "Finale", sub: `Preise ${TOURNEY.prizes.map(fmt).join(" / ")}`, i: 9 }];
  const at = !t ? -1 : t.phase === "quali" ? t.round : t.phase === "semi" ? 8 : t.phase === "final" ? 9 : 99;
  const s = screen(`${backLink}<h2>Stufenturnier</h2>
    <p>Kein Startgeld. Kurze Partien: ${TOURNEY.time} Sekunden, ${TOURNEY.hand} Startkarten – ist die Zeit um, zählen die Handpunkte. Je Partie ${TOURNEY.delta.map(d => (d > 0 ? "+" : "") + d).join(" / ")} Punkte nach Platz. Erreichst du ein Ziel nicht, ist das Turnier vorbei – Neustart ist gratis.</p>
    ${t ? `<div class="gain">${t.phase === "done" ? (t.place != null ? `Platz ${t.place + 1}` : t.out === "semi" ? "Im Halbfinale raus" : "Ausgeschieden") : `${fmt(t.score)} Punkte`}</div>` : ""}
    <div class="path">${steps.map(x => `<div class="step ${x.i < at ? "done" : x.i === at ? "cur" : ""}"><span class="dot">${x.i < at ? "✓" : x.i + 1}</span><div><b>${x.label}</b><br><small>${x.sub}</small></div></div>`).join("")}</div>
    ${!t || t.phase === "done" ? `<button class="btn gold wide" data-new>${t ? "Neues Turnier" : "Turnier starten"}</button>` : `<button class="btn gold wide" data-play>${tourneyLabel(t)} spielen</button>`}`);
  s.querySelector("[data-new]")?.addEventListener("click", () => { P.tourney = newTourney(); save(); turnier(); });
  s.querySelector("[data-play]")?.addEventListener("click", async () => {
    await freshFair();
    const bots = t.phase === "quali" && t.round < 3 ? "gemischt" : t.phase === "quali" ? "mittel" : "stark";
    begin({ modeKey: "doppel", tableIdx: 0, bots, playerSeed: P.settings.playerSeed, tourney: true });
  });
}

// ---------- Start ----------
// Nur im Web (GitHub Pages); in der Android-App liegen die Dateien ohnehin im Paket
if ("serviceWorker" in navigator && location.protocol === "https:" && !window.Capacitor) navigator.serviceWorker.register("sw.js").catch(() => {});
// Online-Einsatz offen, aber der Raum ist nicht mehr gemerkt (App über 3 Stunden zu): zählt wie Verlassen
if (P.onlinePending && onlineSaved() !== P.onlinePending.code) {
  const r = onlineSettle({ code: P.onlinePending.code, left: true });
  if (r) fx.toast(`Online-Partie nicht zu Ende gespielt: ${fmt(r.delta)} Chips`);
}
route();
