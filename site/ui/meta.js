// Sammlung, Rückmeldung & Sterne, Wochenaufgaben, Tagesdeck.
import { MODES } from "../engine/modes.js";
import { stageName } from "../engine/bots.js";
import { questOf, refreshQuests, progressQuests } from "../engine/quests.js";
import { luckOf } from "../engine/review.js";
import { PUZZLES } from "../engine/puzzle.js";
import { DAILY_DECK, DAILY_POINTS, dayKey, dailyNames, dailySummary } from "../engine/daily.js";
import { setBack, backSvg } from "./cardart.js";
import { COSMETICS, MAT_COLORS, FACES, faceSeed, lookOf, unlockedSet, isUnlocked, buyItem, KIND_NAMES as COS_NAMES } from "../engine/cosmetics.js";
import * as fx from "./fx.js";
import * as modal from "./modal.js";
import { faceSvg } from "./avatar.js";
import { play as snd } from "./sound.js";
import { P, $, esc, lvl, fmt, BOTS, topbar, screen, backLink, save, myFace } from "./shell.js";
import { runningSheet, begin, go, tableOf } from "./app.js";
import { locale, t } from "./i18n.js";
// ---------- Sammlung ----------
export const cosLines = cos => cos.map(c => `<div class="unlock">Neu in der <a href="#sammlung">Sammlung</a>: ${COS_NAMES[c.kind]} <b>„${esc(c.name)}“</b></div>`).join("");
export function cosPreview(kind, key) {
  if (kind === "back") return `<div class="c">${backSvg(key)}</div>`;
  if (kind === "frame") return `<span class="avatar ${key === "none" ? "" : "fr fr-" + key}">${myFace()}</span>`;
  const c = MAT_COLORS[key];
  return `<span class="matsw" style="${c ? `background:radial-gradient(circle at 50% 45%, ${c[0]}, ${c[1]})` : ""}">${c ? "" : "–"}</span>`;
}
export function collection() {
  topbar();
  const L = lookOf(P), got = unlockedSet(P), total = Object.values(COSMETICS).flat().length;
  const sec = kind => `<h3>${COS_NAMES[kind]}${kind === "mat" ? " <small>(am 3D-Tisch)</small>" : ""}</h3><div class="cos-grid cos-${kind}">${COSMETICS[kind].map(x => {
    const ok = got.has(kind + ":" + x.key), sel = L[kind] === x.key;
    return `<button class="cos ${sel ? "sel" : ""} ${ok ? "" : "locked"}" data-k="${kind}" data-v="${x.key}" aria-pressed="${sel}" ${ok ? "" : `aria-disabled="true"`}>
      ${cosPreview(kind, x.key)}<b>${esc(x.name)}</b><small>${ok ? (sel ? "gewählt" : "frei") : x.shop ? `Shop · ${fmt(x.shop.price)} Chips` : "🔒 " + esc(x.req.text)}</small></button>`; }).join("")}</div>`;
  const s = screen(`${backLink}<h2>Sammlung</h2>
    <p>${got.size} von ${total} gesammelt. Vieles gibt es durchs Spielen, den Rest im <a href="#shop">Shop</a> für Chips – nichts davon ändert die Spielregeln.</p>
    <h3>Gesicht</h3><div class="cos-grid cos-face">${Array.from({ length: FACES }, (_, i) => `<button class="cos ${L.face === i ? "sel" : ""}" data-k="face" data-v="${i}" aria-pressed="${L.face === i}" aria-label="Gesicht ${i + 1}"><span class="avatar">${faceSvg(faceSeed(P.name, i))}</span><small>${i ? "" : "aus Name"}</small></button>`).join("")}</div>
    ${sec("frame")}${sec("back")}${sec("mat")}`);
  s.querySelectorAll(".cos").forEach(b => b.onclick = () => {
    const k = b.dataset.k, v = k === "face" ? +b.dataset.v : b.dataset.v;
    if (k !== "face" && !isUnlocked(P, k, v)) { if (COSMETICS[k].find(x => x.key === v)?.shop) return go("shop"); fx.shake(b); return; }
    P.look = { ...P.look, [k]: v }; save(); snd("click");
    if (k === "back") setBack(lookOf(P).back);
    const y = $("#screen").scrollTop; collection(); $("#screen").scrollTop = y;
  });
}

// ---------- Shop ----------
// Aussehen gegen Chips: Preis und Mindest-Level stehen offen dran. Teures wird erst spät frei, damit ein einzelner
// Glückssieg nicht alles auf einmal kauft. Gekauftes ist sofort gewählt; Antippen von Gekauftem wählt es.
export function shop() {
  topbar();
  const L = lookOf(P), lev = lvl().level, chips = P.wallet.chips, debt = P.wallet.debt || 0;
  const item = (kind, x) => {
    const own = isUnlocked(P, kind, x.key), sel = L[kind] === x.key, { price, level } = x.shop;
    const st = own ? "own" : lev < level ? "locked" : debt || chips < price ? "poor" : "buy";
    const note = own ? (sel ? "gewählt" : "gekauft") : st === "locked" ? `ab Level ${level}` : st === "poor" && chips < price ? `noch ${fmt(price - chips)} Chips` : "";
    return `<button class="cos shopit ${st} ${sel ? "sel" : ""}" data-k="${kind}" data-v="${x.key}" aria-pressed="${sel}">${cosPreview(kind, x.key)}<b>${esc(x.name)}</b>
      ${own ? "" : `<span class="price"><span class="chip-ico"></span>${fmt(price)}</span>`}${note ? `<small>${note}</small>` : ""}</button>`;
  };
  const sec = kind => `<h3>${COS_NAMES[kind]}${kind === "mat" ? " <small>(am 3D-Tisch)</small>" : ""}</h3><div class="cos-grid cos-${kind}">${COSMETICS[kind].filter(x => x.shop).map(x => item(kind, x)).join("")}</div>`;
  const s = screen(`${backLink}<h2>Shop</h2>
    <p class="note">Hier gibst du Chips für Aussehen aus – nichts davon ändert das Spiel. Chips selbst kann man nicht kaufen.</p>
    ${debt ? `<p class="note debtnote">Erst den Kredithai bezahlen: Du schuldest ihm noch ${fmt(debt)} Chips.</p>` : ""}
    ${sec("back")}${sec("frame")}${sec("mat")}`);
  const again = () => { const y = $("#screen").scrollTop; shop(); $("#screen").scrollTop = y; };
  s.querySelectorAll(".shopit").forEach(b => b.onclick = () => {
    const k = b.dataset.k, v = b.dataset.v, x = COSMETICS[k].find(i => i.key === v);
    if (b.classList.contains("own")) { P.look = { ...P.look, [k]: v }; save(); snd("click"); if (k === "back") setBack(lookOf(P).back); return again(); }
    if (!b.classList.contains("buy")) { fx.shake(b); return; }
    // offene Partie mit Einsatz: Kaufen senkte das Guthaben und damit den möglichen Verlust (der ist durchs Guthaben gedeckelt)
    if ((P.running && tableOf(P.running).m) || P.onlinePending) {
      const sh = modal.open(`<h2>Erst zu Ende spielen</h2><p>Solange eine Partie mit Einsatz offen ist, kannst du nichts kaufen.</p><button class="btn wide" data-ok>OK</button>`, { center: true });
      sh.querySelector("[data-ok]").onclick = () => modal.close(); return;
    }
    const sh = modal.open(`<h2>„${esc(x.name)}“ kaufen?</h2><div class="shopbuy">${cosPreview(k, v)}</div>
      <p>${COS_NAMES[k]} für <b>${fmt(x.shop.price)} Chips</b>. Danach hast du noch ${fmt(P.wallet.chips - x.shop.price)} Chips.</p>
      <div class="row"><button class="btn ghost" style="flex:1" data-n>Abbrechen</button><button class="btn gold" style="flex:1" data-y>Kaufen</button></div>`, { center: true });
    sh.querySelector("[data-n]").onclick = () => modal.close();
    sh.querySelector("[data-y]").onclick = e => {
      const r = buyItem(P, k, v);
      modal.close();
      if (!r.ok) return again();
      P.look = { ...P.look, [k]: v }; save();                   // gekauft = gleich gewählt
      if (k === "back") setBack(lookOf(P).back);
      snd("chip", { sub: "gift" }); fx.confetti({ n: 30, x: e.clientX, y: e.clientY });
      again();
    };
  });
}

// ---------- Rückmeldung & Sterne ----------
export const starStr = k => "★".repeat(k) + `<i>${"★".repeat(3 - k)}</i>`;
export const num1 = x => (Math.round(x * 10) / 10).toLocaleString(locale());   // Kommazahl (selten, nicht im Bildtakt)
export function feedbackHtml(r, s, run, won, teams) {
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
  lines.push(own.length ? "Selbst verursacht: " + own.map(x => `<span>${x}</span>`).join(" · ") + "." : "Keine Strafkarten durch eigene Fehler.");
  return `<details class="fb" open><summary>Wie lief’s?</summary>${lines.map(x => `<p>${x}</p>`).join("")}</details>`;
}

// ---------- Wochenaufgaben ----------
export const questCtx = () => ({ modes: Object.values(MODES).filter(m => lvl().level >= m.level).length, daily: lvl().level >= MODES.tagesdeck.level,
  puzzlesLeft: PUZZLES.length - Object.keys(P.puzzles.solved).length });
export const QUEST_SLOTS_DONE = () => P.quests.slots.filter(x => x.done).length;
export function questEvent(ev) {
  const done = progressQuests(P.quests, ev);
  for (const d of done) P.wallet.chips += d.reward;
  P.stats.questsDone = P.quests.done;
  return done;
}
export function questSheet() {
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
export const dateDe = key => new Date(key + "T12:00:00Z").toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "numeric", timeZone: "UTC" });
export const placeText = r => r.place === 0 ? "gewonnen" : `Platz ${r.place + 1}`;
export function dailyLobbyText() { const r = P.daily.days[dayKey()]; return r ? `Heute: ${placeText(r)} · ${r.score} Punkte` : "Heute noch offen – ein Deck für alle"; }
export function dailyShareText(key, r) {
  return t(`UNOK Tagesdeck ${new Date(key + "T12:00:00Z").toLocaleDateString(locale(), { timeZone: "UTC" })}: ${placeText(r)}, ${r.score} Punkte. Gleiches Deck für alle – schaffst du mehr?`);   // geht nach außen: hier übersetzen
}
export async function shareText(btn, text) {
  try { if (navigator.share) { await navigator.share({ text }); return; } } catch (e) { if (e?.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(text); btn.textContent = "Kopiert ✓"; } catch { btn.textContent = "Teilen geht hier nicht"; }
}
export function dailySheet() {
  if (P.running) return runningSheet();
  const key = dayKey(), sm = dailySummary(P.daily, key), names = dailyNames(key, BOTS);
  const wk = sm.week.map(x => `<div class="dd-day ${x.r ? (x.r.place === 0 ? "win" : "on") : ""} ${x.key === key ? "today" : ""}" title="${x.key}"><i style="height:${x.r ? Math.max(8, Math.min(100, x.r.score / 2)) : 0}%"></i><small>${new Date(x.key + "T12:00:00Z").toLocaleDateString(locale(), { weekday: "short", timeZone: "UTC" }).slice(0, 2)}</small></div>`).join("");
  const sh = modal.open(`<h2>Tagesdeck · ${dateDe(key)}</h2>
    <p>Heute spielen alle mit <b>demselben Deck</b> gegen dieselben Bots: ${names.map((nm, i) => `${esc(nm)} (${stageName(DAILY_DECK.stages[i])})`).join(", ")}. Grundspiel, 7 Karten, 3-Minuten-Uhr. <b>Gewertet wird dein erster Versuch</b> – danach darfst du üben.</p>
    ${sm.today ? `<div class="dd-today"><b>Heute: ${placeText(sm.today)} · ${sm.today.score} Punkte</b><button class="btn ghost small" data-share>Ergebnis teilen</button></div>` : ""}
    <div class="dd-week" aria-label="Letzte 7 Tage">${wk}</div>
    <p class="hint-s">Punkte: Sieg = ${DAILY_POINTS.win} + Handpunkte der Gegner · Platz 2 = ${DAILY_POINTS.place[1]} · Platz 3 = ${DAILY_POINTS.place[2]} · Platz 4 = 0. Aufgeben = 0.
      ${sm.played ? `<br>Bisher: ${sm.played} Tag${sm.played === 1 ? "" : "e"} gespielt, ${sm.wins} gewonnen, Schnitt ${sm.avg}, Rekord ${sm.best.score} (${new Date(sm.best.day + "T12:00:00Z").toLocaleDateString(locale(), { timeZone: "UTC" })}).` : ""} Verpasste Tage kosten nichts.</p>
    <div class="row"><button class="btn ghost" style="flex:1" data-close>Zurück</button><button class="btn gold" style="flex:1.4" data-play>${sm.today ? "Üben (zählt nicht)" : "Spielen"}</button></div>`, { center: true });
  sh.querySelector("[data-close]").onclick = () => modal.close();
  sh.querySelector("[data-share]")?.addEventListener("click", e => shareText(e.currentTarget, dailyShareText(key, sm.today)));
  sh.querySelector("[data-play]").onclick = () => { modal.close(); begin({ modeKey: DAILY_DECK.mode, daily: key }); };
}
