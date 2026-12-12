// Online spielen: „Schnelles Spiel“ (Matchmaking mit Einsatz, freie Plätze füllen Bots) und „Mit Freunden“ (Raum mit
// Code/Einladungslink, ohne Einsatz). Lobby, Tisch über den Server, Ergebnis.
// Der Server (server/) läuft im Gratis-Tarif von Cloudflare; lokal spielt tools/devserver.mjs ihn nach (Port 8766).
// Chips/Trophäen rechnet app.js ab (ui.onlineBegin/onlineSettle) – nach denselben Regeln wie offline.
import { MODES } from "../engine/modes.js";
import { handPoints, team } from "../engine/game.js";
import { randomHex } from "../engine/rng.js";
import { faceSeed, lookOf } from "../engine/cosmetics.js";
import { QUICK_TABLES, QUICK_MODES as QUICK_KEYS, maxLoss, settle } from "../engine/economy.js";
import { faceSvg } from "./avatar.js";
import { createRoomOnServer, connectRoom, findMatch } from "../engine/remote.js";
import { startTable, stopTable, rulesHtml, tableState } from "./table.js";
import * as modal from "./modal.js";
import * as fx from "./fx.js";

const SERVER_DEFAULT = "https://api.unokspiel.workers.dev";   // Cloudflare-Server (server/, Gratis-Tarif)
const KEY = "fk:online", QKEY = "fk:quick", FRESH = 3 * 3600e3;
export const serverUrl = () => localStorage.getItem("fk:server") || (location.port === "8766" ? location.origin : SERVER_DEFAULT);
export const onlineReady = () => !!serverUrl();
const ONLINE_MODES = ["grund", "doppel", "paar", "startwahl", "eskalation", "nachbar", "ueberleben", "labor"].filter(k => MODES[k]);
const QUICK_LABEL = { grund: ["Jeder gegen jeden", "4 Spieler"], paar: ["2 gegen 2", "mit Partner gegenüber"] };
const QUICK_MODES = QUICK_KEYS.map(k => [k, ...(QUICK_LABEL[k] || [MODES[k].name, MODES[k].short])]);   // Liste wie der Matchmaker

let R = null, F = null, result = null, form = { mode: "grund", n: 4, matchTime: 0, bot: "mittel" }, tick = null;
let quick = (() => { try { const q = JSON.parse(localStorage.getItem(QKEY)); return { mode: QUICK_MODES.some(x => x[0] === q?.mode) ? q.mode : "grund", m: QUICK_TABLES.some(t => t.m === q?.m) ? q.m : 1 }; } catch { return { mode: "grund", m: 1 }; } })();
const saved = () => { try { const x = JSON.parse(localStorage.getItem(KEY)); return x && Date.now() - x.at < FRESH ? x : null; } catch { return null; } };
const remember = () => { if (R?.token) localStorage.setItem(KEY, JSON.stringify({ code: R.code, token: R.token, seed: R.seed, at: Date.now(), table: !!R.tableShown })); };
// laufende Online-Partie (für „Zurück in Raum“ in der App-Lobby)
export const onlineSaved = () => saved()?.code || null;
// Startseite: „Schnelles Spiel“/„2 gegen 2“ – ein Tipp, und die Suche läuft (Einsatz: zuletzt gewählter, der passt)
let autoGo = false;
export function onlineQuick(mode) { if (QUICK_MODES.some(x => x[0] === mode)) { quick.mode = mode; localStorage.setItem(QKEY, JSON.stringify(quick)); autoGo = true; } }
// gemerkter Einsatz passt nicht mehr (Guthaben/Level): der höchste, der passt
function fitStake(ui) { if (!stakeOk(ui, QUICK_TABLES.find(t => t.m === quick.m))) quick.m = [...QUICK_TABLES].reverse().find(t => stakeOk(ui, t))?.m ?? quick.m; }
// Neu geladen oder App neu geöffnet, während eine Online-Partie lief: mit dem Schlüssel zurück an den eigenen Platz
export function onlineRejoin(ui) {
  const sv = saved(); if (!sv?.table || R) return false;
  join(ui, sv.code, sv.token, sv.seed); ui.go("online-" + sv.code); return true;
}
// eine Partie gegen Bots beginnt: eine liegengebliebene Online-Partie nicht mehr automatisch öffnen
export function onlineAway() { const sv = saved(); if (sv?.table) localStorage.setItem(KEY, JSON.stringify({ ...sv, table: false })); }
const forget = () => localStorage.removeItem(KEY);
const stopTick = () => { clearInterval(tick); tick = null; };
// offener Einsatz aus einer Partie, deren Raum noch gemerkt ist (dann erst zu Ende spielen, keine neue Suche)
const busyCode = ui => { const p = ui.P.onlinePending; return p && saved()?.code === p.code ? p.code : null; };
// Router (app.js): wer die Online-Seiten und den Tisch verlässt, lässt Suche, Ergebnis und beendete Verbindung zurück
export function onlineRoute(r) {
  if (r === "tisch" || r === "online" || r.startsWith("online-")) return;
  stopTick();
  if (F) { F.cancel(); F = null; }
  result = null;
  if (!R || R.state !== "reconnecting") { const nb = document.getElementById("netbar"); if (nb) nb.hidden = true; }
  if (R && (R.ended || R.left || R.state === "closed" || R.state === "error")) { R.close(); R = null; }
}

// Verbindung aufbauen (neu oder zurück mit Schlüssel); ui: Hilfen aus app.js (screen, topbar, go, esc, backLink, P, …)
function join(ui, code, token = null, seed = randomHex(8), ticket = null, commit = null) {
  R?.close();
  const r = R = connectRoom({ base: serverUrl(), code, name: ui.P.name, token, seed, ticket, commit, autoDraw: !!ui.P.settings.autoDraw });
  R.seed = seed;
  R.on(m => {
    if (R !== r) return;                                  // alte Verbindung (schon ersetzt)
    if (m.t === "lobby") remember();
    // Schnelles Spiel mit Einsatz: ab dem Start zählt der Einsatz (Verlassen = Höchstverlust)
    if (m.t === "start" && R.start?.stake) ui.onlineBegin({ code: R.code, stake: R.start.stake, mode: R.start.cfg.mode });
    // mitten in der Partie aufgegeben (lange keine Verbindung): Leiste mit „Neu verbinden“ statt still einzufrieren
    netBar(R.state === "reconnecting" ? "wait" : R.state === "closed" && R.start && !R.ended && !R.left && tableState() ? "lost" : null, ui);
    // Ende: Endstand ist nachgerechnet – war der Tisch schon fertig, jetzt abschließen
    if (m.t === "verified") { if (R.ended && !result) finish(ui, R); if (location.hash.startsWith("#online")) page(ui); return; }
    // Partie beginnt: einmal an den Tisch holen (wer danach zurückgeht, kommt über „Zurück an den Tisch“ wieder hin)
    if ((R.state === "play" || R.state === "done") && R.view && R.link && !R.tableShown && !tableState()) { R.tableShown = true; remember(); stopTick(); ui.go("tisch"); }
    else if ((m.t === "lobby" || m.t === "state" || m.t === "err") && location.hash.startsWith("#online")) page(ui);
  });
  return R;
}
function netBar(kind, ui) {
  let el = document.getElementById("netbar");
  if (!el) { el = document.createElement("div"); el.id = "netbar"; el.className = "netbar"; el.setAttribute("role", "status"); document.body.appendChild(el); }
  el.hidden = !kind; if (!kind) return;
  if (kind === "wait") { el.textContent = "Verbindung weg – verbinde neu…"; return; }
  el.innerHTML = `Keine Verbindung zum Server. <button class="btn small" data-re>Neu verbinden</button>`;
  el.querySelector("[data-re]").onclick = () => { const sv = saved(); el.hidden = true; if (!sv) return; stopTable(); R = null; join(ui, sv.code, sv.token, sv.seed); ui.replace("online-" + sv.code); };
}
// Partie vorbei und Endstand da: abrechnen (einmal) und das Ergebnis merken
function finish(ui, r) {
  if (!r.final || r.finished) return;
  const st = r.start; r.finished = true;
  // mit Einsatz: Chips/Trophäen + alles andere; mit Freunden: alles außer Chips/Trophäen (wie ein Übungstisch)
  const money = ui.onlineSettle({ code: r.code, s: r.final, me: r.you, levels: st.levels, friends: !st.stake });
  result = { s: r.final, names: st.names, levels: st.levels || [], you: r.you, verified: r.verified, code: r.code, stake: st.stake, mode: st.cfg.mode, money, fresh: true };
  forget();
}

// Seite „#online“ bzw. „#online-CODE“ (Einladungslink)
export function onlinePage(ui, arg = "") {
  const code = arg.replace(/^-/, "").toUpperCase();
  if (/^[A-Z0-9]{5}$/.test(code) && R?.code !== code) {
    const sv = saved(), busy = busyCode(ui) || (R?.start && !R.ended && !R.left && R.state !== "closed" ? R.code : null);
    // Einladung, während eine eigene Partie läuft: nicht still verlassen (mit Einsatz wäre das der Höchstverlust)
    if (busy && busy !== code) return busyPage(ui, busy);
    if (F) { F.cancel(); F = null; }
    result = null; join(ui, code, sv?.code === code ? sv.token : null, sv?.code === code ? sv.seed : undefined);
  }
  if (autoGo) { autoGo = false; if (!code && !F && !result && !busyCode(ui) && !(R && !R.ended && R.state !== "closed" && R.state !== "error")) { fitStake(ui); return startSearch(ui); } }
  page(ui);
}
function busyPage(ui, code) {
  const s = ui.screen(`${ui.backLink}<h2>Online</h2><p>Du spielst gerade noch eine Online-Partie. Erst die zu Ende spielen (oder dort verlassen), dann kannst du einem anderen Raum beitreten.</p>
    <button class="btn gold wide" data-back>Zurück in die Partie</button>`);
  s.querySelector("[data-back]").onclick = () => { const sv = saved(); if (R?.code === code && R.link) return ui.go("tisch"); if (sv) { join(ui, sv.code, sv.token, sv.seed); ui.replace("online-" + sv.code); } };
}
function page(ui) {
  const { esc } = ui; ui.topbar(); stopTick();
  if (result) return resultPage(ui);
  if (F) return searchPage(ui);
  if (R?.ended) {                                         // Tisch fertig, Endstand noch unterwegs
    ui.screen(`<h2>Partie vorbei</h2><p role="status">Ergebnis wird geladen …</p>`);
    return;
  }
  if (!R || R.state === "closed" && !R.lobby && !R.start) return startPage(ui);
  if (R.state === "closed" || R.state === "error") {
    const why = { "voll": "Der Raum ist voll.", "läuft schon": "Die Partie in diesem Raum läuft schon.", "nicht erreichbar": "Raum nicht gefunden oder Server nicht erreichbar.",
      "Raum unbekannt": "Raum nicht gefunden.", "Update": "Diese App-Version ist zu alt für Online-Partien – bitte die App neu laden.",
      "kein Zutritt": "Dieser Raum ist für ein Schnelles Spiel reserviert." }[R.error] || "Die Verbindung wurde beendet.";
    // offener Einsatz für genau diesen Raum: nicht vergessen (sonst zählte es beim nächsten Start als verlassen) – nochmal versuchen
    const mine = ui.P.onlinePending?.code === R.code && saved()?.code === R.code;
    const s = ui.screen(`${ui.backLink}<h2>Online</h2><p>${esc(why)}</p>
      ${mine ? `<p class="hint-s">Deine Partie mit Einsatz läuft auf dem Server weiter (ein Bot spielt für dich), bis du zurück bist.</p>
        <button class="btn gold wide" data-retry>Nochmal verbinden</button><button class="btn red ghost wide" data-giveup>Partie verlassen</button>`
        : `<button class="btn wide" data-again>Zurück</button>`}`);
    s.querySelector("[data-again]")?.addEventListener("click", () => { R = null; forget(); page(ui); });
    s.querySelector("[data-retry]")?.addEventListener("click", () => { const sv = saved(); join(ui, sv.code, sv.token, sv.seed); page(ui); });
    s.querySelector("[data-giveup]")?.addEventListener("click", () => { const r = R; ui.onlineSettle({ code: r.code, left: true }); r.leave(); R = null; forget(); ui.go("lobby"); });
    return;
  }
  if (R.state === "play" || R.state === "done") {
    const s = ui.screen(`${ui.backLink}<h2>Online</h2><p>Die Partie ${R.start?.stake ? "" : `in Raum <b>${esc(R.code)}</b> `}läuft.</p><button class="btn gold wide" data-t>Zurück an den Tisch</button>`);
    s.querySelector("[data-t]").onclick = () => ui.go("tisch");
    return;
  }
  if (!R.lobby) { ui.screen(`${ui.backLink}<h2>Online</h2><p>Verbinde …</p>`); return; }
  lobbyPage(ui);
}

// Einsatz-Stufe wählbar? (Level und Guthaben wie an den Tischen offline)
const stakeOk = (ui, t) => ui.level() >= t.level && ui.P.wallet.chips >= t.entry;

function startPage(ui) {
  const { esc, fmt } = ui, sv = saved(), m = MODES[form.mode];
  fitStake(ui);
  const qt = QUICK_TABLES.find(t => t.m === quick.m), busy = busyCode(ui), can = stakeOk(ui, qt) && !busy;
  const pr = on => `aria-pressed="${on}"`;
  const seg = (k, opts) => `<div class="seg" data-seg="${k}">${opts.map(([v, l]) => `<button class="${form[k] === v ? "sel" : ""}" ${pr(form[k] === v)} data-v="${v}">${l}</button>`).join("")}</div>`;
  const s = ui.screen(`${ui.backLink}<h2>Online spielen</h2>
    ${sv ? `<button class="btn gold wide" data-back>Zurück in Raum ${esc(sv.code)}</button>` : ""}
    <section class="quickbox"><h3>Schnelles Spiel</h3>
    <div class="qmodes">${QUICK_MODES.map(([k, nm, sub], i) => `<button class="btn ${i ? "" : "green"} big qplay" data-find="${k}" ${can ? "" : "disabled"}><b>${esc(nm)}</b><small>${esc(sub)}</small></button>`).join("")}</div>
    <details class="qstake"><summary>Einsatz ×${qt.m} · ändern</summary>
    <div class="stakes">${QUICK_TABLES.map(t => { const ok = stakeOk(ui, t); return `<button class="stake ${t.m === quick.m ? "sel" : ""} ${ok ? "" : "locked"}" ${pr(t.m === quick.m)} data-stake="${t.m}" ${ok ? "" : "aria-disabled=\"true\""}><b>×${t.m}</b><small>${ui.level() < t.level ? `ab Level ${t.level}` : `ab ${fmt(t.entry)} Chips`}</small></button>`; }).join("")}</div>
    <p class="hint-s">Abrechnung wie an den Tischen: Handpunkte × ${qt.m} (2 gegen 2: das Siegerteam teilt) · Verlust höchstens ${fmt(Math.min(maxLoss(qt), ui.P.wallet.chips))} Chips · Wer die Partie verlässt, zahlt den Höchstverlust.</p></details>
    ${busy ? `<p class="hint-s">Erst die laufende Partie in Raum ${esc(busy)} zu Ende spielen.</p>` : can ? "" : `<p class="hint-s">Zu wenig Chips für diesen Einsatz – wähle einen kleineren oder hol dir Nachschub in der Lobby.</p>`}
    <p class="hint-s">Gegen Leute, die gerade auch suchen – nach spätestens 15 Sekunden geht es los, freie Plätze spielen Bots. Klassische Regeln mit Stapeln (+2 auf +2).</p>
    </section>
    <section class="friendsbox"><h3>Mit Freunden</h3>
    <p class="hint-s">Raum anlegen, Code oder Link weitergeben – ohne Einsatz (zählt für Erfahrung, Aufgaben und Erfolge). Freie Plätze übernehmen Bots.</p>
    <h4 class="opt">Spielart</h4><div class="online-modes">${ONLINE_MODES.map(k => `<button class="omode ${form.mode === k ? "sel" : ""}" ${pr(form.mode === k)} data-mode="${k}"><b>${esc(MODES[k].name)}</b><small>${esc(MODES[k].short)}</small></button>`).join("")}</div>
    ${m.teams ? "<p class=\"hint-s\">2 gegen 2 – immer vier Plätze.</p>" : `<h4 class="opt">Plätze</h4>${seg("n", [[2, "2"], [3, "3"], [4, "4"]])}`}
    ${m.noClock ? "" : `<h4 class="opt">Partie-Uhr</h4>${seg("matchTime", [[0, "Aus"], [180, "3 Min"], [300, "5 Min"]])}`}
    <h4 class="opt">Bots auf freien Plätzen</h4>${seg("bot", [["leicht", "Leicht"], ["mittel", "Mittel"], ["stark", "Stark"]])}
    <button class="btn wide" data-create style="margin-top:12px">Raum anlegen</button>
    <h4 class="opt">Beitreten</h4>
    <div class="row"><input id="ocode" class="codein" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="CODE" aria-label="Raum-Code"><button class="btn" data-join>Beitreten</button></div>
    <p class="hint-s" id="oerr" role="alert"></p></section>`);
  const err = t => { s.querySelector("#oerr").textContent = t; };
  s.querySelectorAll("[data-stake]").forEach(b => b.onclick = () => {
    const t = QUICK_TABLES.find(x => x.m === +b.dataset.stake);
    if (!stakeOk(ui, t)) { fx.shake(b); return; }
    quick.m = t.m; localStorage.setItem(QKEY, JSON.stringify(quick)); startPage(ui);
    document.querySelector(".qstake")?.setAttribute("open", "");
  });
  s.querySelectorAll("[data-find]").forEach(b => b.onclick = () => { quick.mode = b.dataset.find; localStorage.setItem(QKEY, JSON.stringify(quick)); startSearch(ui); });
  s.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => { form.mode = b.dataset.mode; startPage(ui); });
  s.querySelectorAll("[data-seg]").forEach(g => g.querySelectorAll("[data-v]").forEach(b => b.onclick = () => {
    const k = g.dataset.seg; form[k] = k === "bot" ? b.dataset.v : +b.dataset.v;
    g.querySelectorAll("[data-v]").forEach(x => { x.classList.toggle("sel", x === b); x.setAttribute("aria-pressed", String(x === b)); });
  }));
  s.querySelector("[data-back]")?.addEventListener("click", () => join(ui, sv.code, sv.token, sv.seed) && page(ui));
  s.querySelector("[data-create]").onclick = async e => {
    e.currentTarget.disabled = true; err("");
    try { const d = await createRoomOnServer(serverUrl(), { ...form, n: m.teams ? 4 : form.n }); join(ui, d.code); page(ui); }
    catch (x) { err("Raum konnte nicht angelegt werden (" + (x.message || "Server") + ")."); e.currentTarget.disabled = false; }
  };
  const inp = s.querySelector("#ocode");
  inp.oninput = () => { inp.value = inp.value.toUpperCase().replace(/[^A-Z0-9]/g, ""); };
  const go = () => { const c = inp.value.trim(); if (!/^[A-Z0-9]{5}$/.test(c)) return err("Der Code hat 5 Zeichen."); join(ui, c); page(ui); };
  s.querySelector("[data-join]").onclick = go; inp.onkeydown = e => { if (e.key === "Enter") go(); };
}

// ---------- Schnelles Spiel: suchen ----------
function startSearch(ui) {
  const t = QUICK_TABLES.find(x => x.m === quick.m);
  if (!stakeOk(ui, t) || busyCode(ui)) return page(ui);
  // offener Einsatz ohne gemerkten Raum (kommt nicht mehr zurück): zählt wie verlassen, bevor eine neue Partie beginnt
  const p = ui.P.onlinePending; if (p) ui.onlineSettle({ code: p.code, left: true });
  R?.close(); R = null;
  const f = F = findMatch({ base: serverUrl(), mode: quick.mode, m: quick.m });
  f.mode = quick.mode; f.m = quick.m; f.t0 = Date.now();
  f.on(x => {
    if (F !== f) return;
    if (x.t === "match") { F = null; join(ui, x.code, null, undefined, x.ticket, x.commit); if (location.hash === "#online") page(ui); return; }   // sonst holt der Start an den Tisch
    if (x.t === "fail") {
      F = null; if (location.hash !== "#online") return;
      page(ui); fx.toast(x.why === "Update" ? "Diese App-Version ist zu alt – bitte neu laden." : x.why === "voll" ? "Gerade zu viele Suchende – gleich nochmal." : "Server nicht erreichbar – gleich nochmal."); return;
    }
    if (location.hash === "#online") searchPage(ui);
  });
  page(ui);
}
function searchPage(ui) {
  const { esc } = ui, f = F, w = f.wait, size = w?.size || 4, n = w?.n || 1;
  const left = () => Math.max(0, Math.ceil(((w?.startAt || f.t0 + 15000) - Date.now()) / 1000));
  const s = ui.screen(`<h2>Schnelles Spiel</h2>
    <div class="searching"><div class="spinner" aria-hidden="true"></div>
      <div role="status"><p><b>Suche Mitspieler …</b></p>
      <div class="qseats" aria-hidden="true">${Array.from({ length: size }, (_, i) => `<span class="qs ${i < n ? "on" : ""}"></span>`).join("")}</div>
      <p class="hint-s">${n} von ${size} gefunden · ${esc(QUICK_MODES.find(x => x[0] === f.mode)?.[1] || "")} · Einsatz ×${f.m}</p></div>
      <p class="hint-s" id="qleft">Spätestens in ${left()} s geht es los – freie Plätze spielen Bots.</p></div>
    <button class="btn red ghost wide" data-cancel>Abbrechen</button>`);
  s.querySelector("[data-cancel]").onclick = () => { f.cancel(); F = null; page(ui); };
  stopTick();
  tick = setInterval(() => {
    const el = document.getElementById("qleft"); if (!el || F !== f) return stopTick();
    // hängt die Verbindung (z. B. WLAN mit Anmeldeseite): nach 20 s über der Zeit aufgeben
    if (Date.now() > (w?.startAt || f.t0 + 15000) + 20000) { stopTick(); f.cancel(); F = null; page(ui); fx.toast("Keine Antwort vom Server – gleich nochmal."); return; }
    el.textContent = `Spätestens in ${left()} s geht es los – freie Plätze spielen Bots.`;
  }, 500);
}

function lobbyPage(ui) {
  const { esc } = ui, L = R.lobby, m = MODES[L.mode], me = L.you, host = L.host === me;
  if (L.quick) {                                      // Schnelles Spiel: startet von selbst
    const left = () => Math.max(0, Math.ceil((L.quick.startAt - Date.now()) / 1000));
    const s = ui.screen(`<h2>Mitspieler gefunden</h2>
      <p class="hint-s">${esc(m.name)} · Einsatz ×${L.quick.m}</p>
      <div class="oseats">${L.seats.map((x, q) => `<div class="oseat ${x ? "" : "free"}">${x ? `<span class="dot ${x.online ? "on" : ""}"></span><b>${esc(x.name)}</b>${q === me ? " <small>(du)</small>" : ""}` : `<span class="dot"></span><i>Bot</i>`}</div>`).join("")}</div>
      <p class="hint-s" id="qleft">Gleich geht's los …</p>
      <button class="btn red ghost wide" data-leave>Abbrechen</button>`);
    s.querySelector("[data-leave]").onclick = () => { R.leave(); R = null; forget(); page(ui); };
    stopTick(); tick = setInterval(() => { const el = document.getElementById("qleft"); if (!el) return stopTick(); el.textContent = left() ? `Gleich geht's los … (${left()} s)` : "Gleich geht's los …"; }, 500);
    return;
  }
  const link = `${location.origin}${location.pathname}#online-${L.code}`;
  const s = ui.screen(`${ui.backLink}<h2>Raum ${esc(L.code)}</h2>
    <div class="roomcode" aria-label="Raum-Code ${esc(L.code.split("").join(" "))}">${esc(L.code)}</div>
    <button class="btn wide" data-share>Freunde einladen</button>
    <p class="hint-s">${esc(m.name)} · ${L.n} Plätze${L.matchTime ? ` · Uhr ${L.matchTime / 60} Min` : ""} · freie Plätze spielen Bots</p>
    <h3>Plätze</h3>
    <div class="oseats">${L.seats.map((x, q) => `<div class="oseat ${x ? "" : "free"}">${x ? `<span class="dot ${x.online ? "on" : ""}" aria-label="${x.online ? "verbunden" : "nicht verbunden"}"></span><b>${esc(x.name)}</b>${q === me ? " <small>(du)</small>" : ""}${q === L.host ? " <small>· Gastgeber</small>" : ""}` : `<span class="dot"></span><i>frei – wird ein Bot</i>`}</div>`).join("")}</div>
    ${host ? `<button class="btn green wide" data-start>Partie starten</button>` : `<p class="hint-s">Warte, bis ${esc(L.seats[L.host]?.name || "der Gastgeber")} startet …</p>`}
    <p class="hint-s">Fingerabdruck des Server-Seeds: <code>${esc(L.commit.slice(0, 16))}…</code> – nach der Partie wird der Seed offengelegt und alles nachgerechnet.</p>
    <button class="btn red ghost wide" data-leave>Raum verlassen</button>`);
  s.querySelector("[data-share]").onclick = async () => {
    const text = `UNOK: Spiel mit mir! Raum ${L.code}`;
    try { if (navigator.share) { await navigator.share({ title: "UNOK", text, url: link }); return; } } catch { return; }
    try { await navigator.clipboard.writeText(link); fx.bubble("Link kopiert", fx.rectOf(s.querySelector("[data-share]")), "green", 1400); }
    catch { modal.open(`<h2>Einladen</h2><p>Code: <b>${esc(L.code)}</b></p><p class="hint-s">${esc(link)}</p>`, { center: true }); }
  };
  s.querySelector("[data-start]")?.addEventListener("click", e => { e.currentTarget.disabled = true; R.startGame(); });
  s.querySelector("[data-leave]").onclick = () => { R.leave(); R = null; forget(); page(ui); };
}

// Am Tisch: von app.js über die Seite „tisch“ geöffnet, sobald die Partie läuft
export function onlineTable(ui) {
  if (!R?.link || !R.view || R.left || R.ended) return false;   // beendete Partie nie wieder öffnen
  const st = R.start, P = ui.P, look = lookOf(P), m = MODES[st.cfg.mode];
  ui.topbar("none");
  startTable({
    link: R.link, me: R.you, cfg: st.cfg, names: st.names, levels: st.levels,
    faces: st.names.map((nm, q) => (q === R.you ? faceSeed(P.name, look.face) : nm)), look,
    title: `Online · ${m.name}`, sub: st.stake ? `Einsatz ×${st.stake}` : `Raum ${R.code}`, settings: { ...P.settings, turnTime: 15 },
    leaveNote: st.stake ? `Mit Einsatz zählt das wie Aufgeben: du zahlst ${ui.fmt(Math.min(maxLoss(QUICK_TABLES.find(t => t.m === st.stake)), P.wallet.chips))} Chips.` : "",
    onEnd: async () => {
      const r = R; if (!r || r.ended) return;            // nur einmal
      r.ended = true;
      for (let i = 0; i < 20 && !r.final; i++) await new Promise(f => setTimeout(f, 100));   // Endstand kommt mit „end“
      finish(ui, r);                                      // sonst: „Ergebnis wird geladen“, abgeschlossen bei „verified“
      if (R === r) ui.replace("online");                  // Zurück führt nicht an den fertigen Tisch
    },
    onLeave: () => {
      const r = R, money = st.stake ? ui.onlineSettle({ code: r.code, left: true }) : null;
      r.left = true; r.leave(); R = null; forget(); stopTable(); ui.go("lobby");
    },
    onInfo: () => modal.open(`<h2>${ui.esc(m.name)}</h2>${rulesHtml(tableState())}`),
    onFair: () => modal.open(`<h2>Fairness</h2><p>Das Deck mischt der Server aus seinem geheimen Seed und den Seeds aller Spieler. Fingerabdruck des Server-Seeds:</p><div class="hash">${ui.esc(st.commit)}</div><p>Nach der Partie wird der Seed offengelegt und deine App rechnet die ganze Partie Zug für Zug nach.</p>`, { center: true }),
  });
  return true;
}

function resultPage(ui) {
  const { esc, fmt } = ui, r = result, s0 = r.s, me = r.you, mo = r.money;
  const pts = s0.hands.map((_, q) => handPoints(s0, q)), teams = !!s0.cfg.teams, rank = s0.ranking || [];
  const won = teams ? s0.winTeam === team(s0, me) : rank[0] === me;
  // alle Plätze nach denselben Regeln wie Server und eigene Abrechnung (Menschen: Höchstverlust, Bots: unbegrenzt)
  const tb = r.stake ? QUICK_TABLES.find(t => t.m === r.stake) : null;
  const dl = tb ? settle({ ranking: rank, points: pts, table: tb, balances: pts.map((_, q) => (r.levels[q] ? Infinity : maxLoss(tb))), teams: s0.cfg.teams, teamOf: q => team(s0, q) }).delta : null;
  if (dl && mo?.stake) dl[me] = mo.delta;
  const winners = teams ? rank.filter(q => team(s0, q) === s0.winTeam) : rank.slice(0, 1);
  const face = q => faceSvg(q === me ? faceSeed(ui.P.name, lookOf(ui.P).face) : r.names[q]);
  const nm = q => (q === me ? "Du" : esc(r.names[q]));
  const head = won ? (teams ? "Dein Team gewinnt!" : "Du gewinnst!") : teams ? `${winners.map(nm).join(" & ")} gewinnen!` : `${nm(winners[0])} gewinnt!`;
  const prize = dl ? winners.reduce((a, q) => a + Math.max(0, dl[q]), 0) : 0;
  const s = ui.screen(`${ui.backLink}<div class="owin ${won ? "me" : ""}">
      <div class="ow-faces">${winners.map((q, i) => `<div class="ow-f" style="--i:${i}"><span class="ow-crown" aria-hidden="true">♛</span><span class="avatar big">${face(q)}</span></div>`).join("")}</div>
      <h2>${head}</h2>
      <p class="ow-prize">${dl ? `${winners.length > 1 ? "zusammen " : ""}<b>+<span id="owp">${fmt(prize)}</span></b> Chips` : `alle Karten los`}${r.levels[winners[0]] ? " · Bot" : ""}</p>
    </div>
    ${mo?.stake ? `<div class="gain"><span class="chip-ico"></span><span id="owg" class="${mo.delta >= 0 ? "pos" : "neg"}">${mo.delta > 0 ? "+" : ""}${fmt(mo.delta)}</span></div>` : ""}
    ${mo ? `<p style="text-align:center"><small>${mo.stake ? `Guthaben: ${fmt(mo.after)} Chips` : ""}${mo.trophies ? ` · Trophäen ${mo.trophies > 0 ? "+" : ""}${mo.trophies}` : ""}${mo.gain ? `${mo.stake ? " · " : ""}+${mo.gain} EXP` : ""}${mo.levelUp ? ` · Level ${mo.levelUp}!` : ""}${mo.skill ? ` · Spielstärke ${fmt(Math.round(mo.skill.r))}` : ""}</small></p>
      <div class="unlocks">${mo.lines}</div>` : ""}
    <ol class="oresult">${rank.map((q, i) => `<li class="${q === me ? "me" : ""} ${winners.includes(q) ? "win" : ""}" style="--i:${i}"><span class="avatar sm">${face(q)}</span><span class="or-n"><b>${esc(r.names[q])}</b>${q === me ? " (du)" : ""}${r.levels[q] ? ` <span class="badge">Bot</span>` : ""}<small>${pts[q]} Punkte</small></span>${dl ? `<span class="dl ${dl[q] >= 0 ? "pos" : "neg"}">${dl[q] > 0 ? "+" : ""}${fmt(dl[q])}</span>` : ""}</li>`).join("")}</ol>
    <p class="${r.verified ? "ok" : "bad"}">${r.verified === null || r.verified === undefined ? "Nachrechnen läuft …" : r.verified ? "✔ Nachgerechnet: Deck und alle Züge stimmen mit dem offengelegten Seed überein." : "✘ Nachrechnen fehlgeschlagen – diese Partie ist nicht bestätigt."}</p>
    ${r.stake ? "" : `<p class="hint-s">Partien mit Freunden zählen für Statistik, Erfahrung, Aufgaben und Erfolge – nur nicht für Chips und Trophäen.</p>`}
    <div class="row"><button class="btn" style="flex:1" data-lobby>Zur Lobby</button><button class="btn green" style="flex:1" data-new>${r.stake ? "Nochmal" : "Neuer Raum"}</button></div>`);
  s.querySelector("[data-lobby]").onclick = () => { result = null; R?.close(); R = null; ui.go("lobby"); };
  s.querySelector("[data-new]").onclick = () => {
    const again = !!r.stake; result = null; R?.close(); R = null;
    if (again) { quick.mode = r.mode; startSearch(ui); } else page(ui);
  };
  // Siegerjubel nur beim ersten Anzeigen (nicht bei jedem Neuzeichnen, z. B. wenn das Nachrechnen fertig wird)
  if (r.fresh) {
    r.fresh = false;
    if (won) { ui.snd("win"); fx.confetti(); if (dl) setTimeout(() => fx.confetti({ n: 50, chips: true }), 400); }
    else { ui.snd("lose"); const f = s.querySelector(".ow-f"); if (f) setTimeout(() => fx.burst(f.getBoundingClientRect(), "#ffc23d", 16, 1.4), 250); }
    if (dl) fx.countUp(s.querySelector("#owp"), 0, prize, 1100);
    if (mo?.stake) fx.countUp(s.querySelector("#owg"), 0, mo.delta, 900, v => (v > 0 ? "+" : "") + fmt(v));
  }
}
