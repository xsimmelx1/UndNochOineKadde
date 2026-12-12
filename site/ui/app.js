// App-Hülle: Router, Lobby, Tischwahl, Abrechnung (gegen Bots und online), Partie-Ende, Start.
import { MODES, WEEKLY, HOUSE_RULES, SPECIALS, buildConfig, weekIndex, DAY_RULES, DAY_NAMES, dayIndex, dayRulesText } from "../engine/modes.js";
import { pickStages } from "../engine/skill.js";
import { LADDERS, QUICK_TABLES, fee, maxLoss, settle, supplyState, claimSupply, dailyState, claimDaily, canEnter, MIN_LOSS, SUPPLY, COMEBACK, comebackOpen, PRACTICE, practiceState, claimPractice } from "../engine/economy.js";
import { unlocked, TOURNEY, tourneyResult, tourneyPrize, TROPHY, medalOf } from "../engine/progress.js";
import { newGame, apply, team, handPoints } from "../engine/game.js";
import { questOf, refreshQuests } from "../engine/quests.js";
import { reviewGame } from "../engine/review.js";
import { scoreGame, rewardGame } from "../engine/result.js";
import { PUZZLES } from "../engine/puzzle.js";
import { DAILY_DECK, dailyFair, dailyNames, dailyScore, recordDaily } from "../engine/daily.js";
import { randomHex, commitment, gameSeed } from "../engine/rng.js";
import { KIND_NAMES, KIND_HELP } from "../engine/cards.js";
import { cardSvg } from "./cardart.js";
import { faceSeed, lookOf } from "../engine/cosmetics.js";
import { startTable, stopTable, rulesHtml, tableState, tableClock, tableSave, warmCards } from "./table.js";
import { onlinePage, onlineTable, onlineReady, onlineSaved, onlineRejoin, onlineAway, onlineQuick, onlineRoute } from "./online.js";
import * as store from "./store.js";
import * as fx from "./fx.js";
import * as modal from "./modal.js";
import { faceSvg } from "./avatar.js";
import { play as snd, unlock } from "./sound.js";
import { P, $, esc, fmt, lvl, BOTS, MODE_ART, ICON, topbar, pl, screen, backLink, save, myFace, frameCls } from "./shell.js";
import { puzzleList, puzzleView } from "./puzzles.js";
import { cosLines, collection, starStr, feedbackHtml, questCtx, QUEST_SLOTS_DONE, questSheet, dailyLobbyText, dailyShareText, shareText, dailySheet } from "./meta.js";
import { verify, verifyText, fairness, profil, regeln, trophaeen, tourneyLabel, turnier } from "./pages.js";
import { sounds, settings } from "./settings.js";
// tischPushed: der Tisch wurde von einer App-Seite aus als neuer Verlaufseintrag geöffnet → nach der Partie per „Zurück“ dorthin
export let tischPushed = false, pendingResult = null;
export function go(r) { if (location.hash !== "#" + r) { if (r === "tisch") tischPushed = true; location.hash = r; } else route(); }
// Umleitung ohne neuen Verlaufseintrag – sonst landet „Zurück“ immer wieder auf derselben Seite
export function redirect(r) { if (location.hash !== "#" + r) location.replace("#" + r); else route(); }
// Hilfen für ausgelagerte Seiten (online.js)
export const ui = { screen: (...a) => screen(...a), topbar: (...a) => topbar(...a), go: r => go(r), esc, backLink, fmt, get P() { return P; },
  replace: r => { history.replaceState(null, "", "#" + r); route(); },        // ohne neuen Verlaufseintrag (Zurück führt nicht an den alten Tisch)
  level: () => lvl().level, onlineBegin: (...a) => onlineBegin(...a), onlineSettle: (...a) => onlineSettle(...a), snd: (...a) => snd(...a) };
// Zweiter Tab/zweites Fenster hat gespeichert: neu laden, damit kein alter Stand zurückgeschrieben wird
addEventListener("storage", e => { if (e.key === store.STORE_KEY) location.reload(); });
window.addEventListener("hashchange", route);
document.addEventListener("pointerdown", unlock, { once: true });
export function route() {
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
export function whenText(t) {
  const d = new Date(t), now = new Date(), tm = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return "um " + tm;
  const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
  return (d.toDateString() === tomorrow.toDateString() ? "morgen " : d.toLocaleDateString("de-DE", { day: "numeric", month: "numeric" }) + " ") + tm;
}
export function lobby() {
  topbar(); warmCards({ theme: P.settings.theme, mat: lookOf(P).mat });
  if (refreshQuests(P.quests, questCtx())) save();
  const L = lvl(), sup = supplyState(P.wallet), day = dailyState(P.wallet), qOpen = P.quests.slots.filter(x => !x.done), qNext = qOpen.map(x => [x, questOf(x.k)]).sort((a, b) => b[0].p / b[1].goal - a[0].p / a[1].goal)[0];
  // Spielauswahl als Kartenreihe (wischen); Rätsel stehen gleichwertig mit drin (nach dem Tagesdeck)
  const pzSolved = PUZZLES.filter(p => P.puzzles.solved[p.id]).length;
  const pzCard = `<button class="mode pzmode" data-go="raetsel" style="--m1:#2fd3c0;--m2:#1667a8">
      ${pzSolved ? `<span class="mstars">${pzSolved}/${PUZZLES.length}</span>` : ""}
      <div class="art">${[{ k: "n", c: 2, v: 4 }, { k: "skip", c: 2 }].map((c, i) => `<div class="mini" style="right:${8 + i * 26}px;top:${10 + i * 6}px;transform:rotate(${i ? -14 : 12}deg)">${cardSvg({ v: 0, ...c })}</div>`).join("")}<span class="pzq" aria-hidden="true">?</span></div>
      <b>Rätsel</b><small>Alle Karten in einem Zug – ${pzSolved} von ${PUZZLES.length} gelöst</small></button>`;
  const modes = Object.entries(MODES).map(([k, m]) => {
    const [g, cards] = MODE_ART[k], lock = L.level < m.level;
    return `<button class="mode ${lock ? "locked" : ""}" data-mode="${k}" style="--m1:${g[0]};--m2:${g[1]}">
      ${lock ? `<span class="lock">ab Level ${m.level}</span>` : P.stars[k] ? `<span class="mstars" aria-label="${P.stars[k]} von 3 Sternen">${starStr(P.stars[k])}</span>` : ""}
      <div class="art">${cards.map((c, i) => `<div class="mini" style="right:${8 + i * 26}px;top:${10 + i * 6}px;transform:rotate(${i ? -14 : 12}deg)">${cardSvg({ v: 0, ...c })}</div>`).join("")}</div>
      <b>${m.name}</b><small>${m.dailyDeck ? dailyLobbyText() : k === "woche" ? "Diese Woche: " + WEEKLY[weekIndex()].name : k === "tag" ? `${DAY_NAMES[dayIndex()]}: ${DAY_RULES[dayIndex()].name}` : m.short}</small></button>${k === "tagesdeck" ? pzCard : ""}`;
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

// ---------- Tischwahl ----------
export let pendingFair = null;
export async function freshFair() { const serverSeed = randomHex(32); pendingFair = { serverSeed, commit: await commitment(serverSeed) }; return pendingFair; }

export async function setupSheet(modeKey, preset = null) {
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

export function botLevels(kind, n, rnd) {
  if (kind === "passend") return [null, ...pickStages(P.skill.r, rnd).slice(0, n - 1).map(String)];
  if (kind === "leicht" || kind === "stark" || kind === "mittel") return [null, ...Array(n - 1).fill(kind)];
  const mix = ["mittel", "leicht", "stark", "mittel"];
  return [null, ...Array.from({ length: n - 1 }, (_, i) => mix[(i + rnd) % mix.length])];
}

// Eine laufende Partie kann man fortsetzen oder aufgeben – aber nicht durch eine neue ersetzen (sonst ließe sich jede Niederlage verwerfen)
export function runningSheet() {
  const run = P.running, t = tableOf(run);
  const sh = modal.open(`<h2>Es läuft noch eine Partie</h2><p>${run.tourney ? "Turnier – " + esc(tourneyLabel(P.tourney)) : esc(MODES[run.mode]?.name)}${t.m ? ` · ×${t.m}` : ""}. Erst fortsetzen oder aufgeben, dann geht eine neue.</p>
    <div class="row"><button class="btn red" style="flex:1" data-y>Aufgeben</button><button class="btn gold" style="flex:1" data-c>Fortsetzen</button></div>`, { center: true });
  sh.querySelector("[data-c]").onclick = () => { modal.close(); go("tisch"); };
  sh.querySelector("[data-y]").onclick = () => { modal.close(); resignRunning(); };
}
export function resignRunning() {
  const run = P.running; if (!run) return;
  const { s } = newGame({ ...run.cfg, snap: false }, run.seed);
  for (const a of run.log) apply(s, a);
  if (!s.finished) apply(s, { t: "resign", p: 0 });
  finishGame(s);
}
export let starting = false;
export async function begin(o) { if (starting) return; starting = true; try { await beginInner(o); } finally { starting = false; } }
export async function beginInner({ modeKey, tableIdx = 0, comeback = false, house = {}, specials = [], bots = "gemischt", playerSeed = "", tourney = false, daily = null }) {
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
export function resume() { if (!P.running) return false; openTable(); return true; }

// Mit Partie-Uhr gibt es immer eine Zugzeit (auch Tagesdeck/Turnier, deren Uhr nicht aus den Einstellungen kommt):
// sonst ließe sich die Uhr durch Nichtstun ausnutzen. Ohne Uhr gilt die Einstellung, auch „Aus“.
export const turnTimeFor = cfg => cfg?.matchTime ? (P.settings.turnTime || 10) : P.settings.turnTime;
export function tableOf(run) { if (run.comeback) return COMEBACK; const l = run.ladder ? LADDERS[run.ladder] : null; return l ? l[run.tableIdx] || l[0] : { m: 0, entry: 0 }; }
export function openTable() {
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
export function onlineHero() {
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
export function onlineBegin({ code, stake, mode }) {
  if (!stake || P.onlinePending?.code === code) return;
  // eine andere Partie war noch offen (sollte die Online-Seite verhindern): zählt wie Verlassen – nie einfach überschreiben
  if (P.onlinePending) onlineSettle({ code: P.onlinePending.code, left: true });
  P.onlinePending = { code, stake, mode, at: Date.now() }; save();
}
// Abrechnung online – derselbe Weg wie gegen Bots (engine/result.js): Chips, Erfahrung, Statistik, Spielstärke (gegen Bots),
// Trophäen, Wochenaufgaben, Sterne, Erfolge, Freischaltungen.
//   Schnelles Spiel (offener Einsatz für code): Einsatz-Tisch; ohne Endstand/verlassen = Höchstverlust.
//   Mit Freunden (friends): wie ein Übungstisch – alles zählt außer Chips und Trophäen; jede Partie nur einmal.
// levels: Bot-Stufe je Platz (Mensch null) aus der Startnachricht. Liefert die Zusammenfassung oder null (zählt nicht/schon gezählt).
export const SEEN = "fk:onlineSeen";
export function onlineSettle({ code, s = null, me = 0, levels = null, left = false, friends = false }) {
  let t, mode;
  const p = P.onlinePending;
  if (p?.code === code) {
    P.onlinePending = null;
    t = QUICK_TABLES.find(x => x.m === p.stake); mode = p.mode;
    if (!t) { save(); return null; }
  } else if (friends && s && !left) {
    let seen = []; try { seen = JSON.parse(localStorage.getItem(SEEN)) || []; } catch { /* leer */ }
    if (seen.includes(code)) return null;
    localStorage.setItem(SEEN, JSON.stringify([code, ...seen].slice(0, 30)));
    t = { m: 0, entry: 0 }; mode = s.cfg.mode;
  } else return null;
  const n = s ? s.hands.length : 4;
  // Guthaben meldet niemand: für jeden Menschen der Höchstverlust (deckt der Mindestbestand), Bots unbegrenzt – so rechnen alle Geräte gleich
  const ctx = { s: left ? null : s, me, t, mode, left, levels: levels || Array(n).fill(null), balances: s ? s.hands.map((_, q) => (levels?.[q] ? Infinity : maxLoss(t))) : null };
  const r = rewardGame(P, ctx, scoreGame(P, ctx));
  save();
  return { stake: t.m, mode, delta: r.delta, before: r.before, after: P.wallet.chips, gain: r.gain, trophies: r.tro.delta, won: r.wonGame, place: r.place, left: !!left,
    levelUp: r.La > r.Lb ? r.La : null, skill: r.skill, lines: rewardLines({ ...r, mode }) };
}
// Freischaltungen, Sterne, Trophäenstraße, Wochenaufgaben, Erfolge als Zeilen (Ergebnis gegen Bots und online)
export function rewardLines({ star, unlocks = [], cos = [], tro, quests = [], achs = [], mode }) {
  return `${star ? `<div class="unlock">Neuer Stern in „${esc(MODES[mode].name)}“: <b class="mstars in">${starStr(star.to)}</b></div>` : ""}${unlocks.map(u => `<div class="unlock">Neu frei: <b>${esc(u.what)}</b></div>`).join("")}${cosLines(cos)}
      ${(tro?.road || []).map(r => `<div class="unlock">Trophäenstraße: <b>${fmt(r.at)}</b>${r.medal ? ` – Medaille <b>${r.medal}</b>` : ""} · +${fmt(r.reward)} Chips</div>`).join("")}
      ${quests.map(q => `<div class="unlock">Wochenaufgabe geschafft: <b>${esc(q.text)}</b> · +${q.reward} Chips</div>`).join("")}
      ${achs.map(a => `<div class="unlock">Erfolg: <b>${esc(a.name)}</b> – ${esc(a.desc)} · +${a.reward} Chips</div>`).join("")}`;
}

// ---------- Partie-Ende ----------
export function finishGame(s) {
  const run = P.running; if (!run) return;
  P.running = null;                               // sofort: selbst bei einem Fehler weiter unten wird nie doppelt abgerechnet
  modal.close(); stopTable();
  const t = tableOf(run), n = s.hands.length;
  const points = s.hands.map((_, q) => handPoints(s, q));
  // Chips, Erfahrung, Statistik, Spielstärke – gemeinsam mit online (engine/result.js)
  const ctx = { s, me: 0, t, mode: run.mode, levels: s.hands.map((_, q) => (q ? run.levels?.[q] ?? run.cfg.players[q]?.bot : null)),
    balances: [Math.min(P.wallet.chips, run.chips0 ?? Infinity), ...Array(n - 1).fill(Infinity)] };
  const r = scoreGame(P, ctx);
  const { st, before, gain, Lb, place, teams, won, count, skill } = r, gaveUp = r.quit;
  // Tagesdeck: erster Versuch des Tages zählt – auch aufgegeben (0 Punkte); Übungspartien danach nicht
  let daily = null;
  if (run.daily) {
    const score = dailyScore({ place, handPts: points, resigned: gaveUp }), res = { score, place };
    const day = run.counted ? recordDaily(P.daily, run.daily, res) : { d: P.daily, counted: false };
    P.daily = day.d;
    if (day.counted) { P.stats.dailyPlayed++; if (place === 0 && s.endReason !== "resign") P.stats.dailyWins++; P.stats.dailyBest = Math.max(P.stats.dailyBest, score); }
    daily = { key: run.daily, ...res, counted: day.counted };
  }
  let tour = null;
  if (run.tourney && P.tourney) {
    P.tourney = tourneyResult(P.tourney, place);
    tour = { ...P.tourney, prize: tourneyPrize(P.tourney) };
    if (P.tourney.phase === "done") { P.stats.tournaments++; if (P.tourney.place === 0) P.stats.tournamentWins++; P.wallet.chips += tour.prize; }
  }
  // Übungssieg: kleine Chips-Belohnung (Tisch ohne Einsatz, nicht Tagesdeck/Turnier), höchstens 5× am Tag
  const wonGame = !gaveUp && (teams ? r.teamWon : place === 0);
  let practice = null;
  if (!t.m && !run.daily && !run.tourney && wonGame && count) { const got = claimPractice(P.wallet); practice = { got, left: practiceState(P.wallet).left }; }
  // Trophäen, Wochenaufgaben, Sterne, Erfolge, Freischaltungen – gemeinsam mit online
  const { tro, quests, star, cos, achs, La, unlocks } = rewardGame(P, ctx, r, { daily: !!daily?.counted });
  // Ehrliche Rückmeldung (nicht bei Aufgabe)
  let review = null;
  if (!gaveUp) try { review = reviewGame(run.cfg, run.seed, s.log); } catch { review = null; }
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

export function results({ s, st, run, t, before, gain, Lb, La, unlocks, achs, won, place, tour, tro, skill, daily, quests = [], star = null, review = null, cos = [], practice = null }) {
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
    <div class="unlocks">${rewardLines({ star, unlocks, cos, tro, quests, achs, mode: run.mode })}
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

// ---------- Start ----------
// Nur im Web (GitHub Pages); in der Android-App liegen die Dateien ohnehin im Paket
if ("serviceWorker" in navigator && location.protocol === "https:" && !window.Capacitor) navigator.serviceWorker.register("sw.js").catch(() => {});
// Online-Einsatz offen, aber der Raum ist nicht mehr gemerkt (App über 3 Stunden zu): zählt wie Verlassen
if (P.onlinePending && onlineSaved() !== P.onlinePending.code) {
  const r = onlineSettle({ code: P.onlinePending.code, left: true });
  if (r) fx.toast(`Online-Partie nicht zu Ende gespielt: ${fmt(r.delta)} Chips`);
}
route();
