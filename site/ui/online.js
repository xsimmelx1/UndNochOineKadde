// Online mit Freunden: Raum anlegen oder mit Code beitreten, Lobby, Tisch über den Server, Ergebnis.
// Online-Partien laufen ohne Chips und Trophäen (keine Einsätze unter Freunden, nichts zum Schummeln).
// Der Server (server/) läuft im Gratis-Tarif von Cloudflare; lokal spielt tools/devserver.mjs ihn nach (Port 8766).
import { MODES } from "../engine/modes.js";
import { handPoints, team } from "../engine/game.js";
import { randomHex } from "../engine/rng.js";
import { faceSeed, lookOf } from "../engine/cosmetics.js";
import { createRoomOnServer, connectRoom } from "../engine/remote.js";
import { startTable, stopTable, rulesHtml, tableState } from "./table.js";
import * as modal from "./modal.js";
import * as fx from "./fx.js";

const SERVER_DEFAULT = "https://api.unokspiel.workers.dev";   // Cloudflare-Server (server/, Gratis-Tarif)
const KEY = "fk:online", FRESH = 3 * 3600e3;
export const serverUrl = () => localStorage.getItem("fk:server") || (location.port === "8766" ? location.origin : SERVER_DEFAULT);
export const onlineReady = () => !!serverUrl();
const ONLINE_MODES = ["grund", "doppel", "paar", "startwahl", "eskalation", "nachbar", "ueberleben", "labor"].filter(k => MODES[k]);

let R = null, result = null, form = { mode: "grund", n: 4, matchTime: 0, bot: "mittel" }, offState = null;
const saved = () => { try { const x = JSON.parse(localStorage.getItem(KEY)); return x && Date.now() - x.at < FRESH ? x : null; } catch { return null; } };
const remember = () => { if (R?.token) localStorage.setItem(KEY, JSON.stringify({ code: R.code, token: R.token, seed: R.seed, at: Date.now(), table: !!R.tableShown })); };
// laufende Online-Partie (für „Zurück in Raum“ in der App-Lobby)
export const onlineSaved = () => saved()?.code || null;
// Neu geladen oder App neu geöffnet, während eine Online-Partie lief: mit dem Schlüssel zurück an den eigenen Platz
export function onlineRejoin(ui) {
  const sv = saved(); if (!sv?.table || R) return false;
  join(ui, sv.code, sv.token, sv.seed); ui.go("online-" + sv.code); return true;
}
// eine Partie gegen Bots beginnt: eine liegengebliebene Online-Partie nicht mehr automatisch öffnen
export function onlineAway() { const sv = saved(); if (sv?.table) localStorage.setItem(KEY, JSON.stringify({ ...sv, table: false })); }
const forget = () => localStorage.removeItem(KEY);

// Verbindung aufbauen (neu oder zurück mit Schlüssel); ui: Hilfen aus app.js (screen, topbar, go, esc, backLink, P)
function join(ui, code, token = null, seed = randomHex(8)) {
  R?.close();
  R = connectRoom({ base: serverUrl(), code, name: ui.P.name, token, seed });
  R.seed = seed;
  R.on(m => {
    if (m.t === "lobby") remember();
    netBar(R.state === "reconnecting");
    if (m.t === "verified" && result) { result.verified = R.verified; if (location.hash.startsWith("#online")) page(ui); return; }
    // Partie beginnt: einmal an den Tisch holen (wer danach zurückgeht, kommt über „Zurück an den Tisch“ wieder hin)
    if ((R.state === "play" || R.state === "done") && R.view && R.link && !R.tableShown && !tableState()) { R.tableShown = true; remember(); ui.go("tisch"); }
    else if ((m.t === "lobby" || m.t === "state" || m.t === "err") && location.hash.startsWith("#online")) page(ui);
  });
  return R;
}
function netBar(on) {
  let el = document.getElementById("netbar");
  if (!el) { el = document.createElement("div"); el.id = "netbar"; el.className = "netbar"; el.setAttribute("role", "status"); document.body.appendChild(el); }
  el.textContent = "Verbindung weg – verbinde neu…"; el.hidden = !on;
}

// Seite „#online“ bzw. „#online-CODE“ (Einladungslink)
export function onlinePage(ui, arg = "") {
  const code = arg.replace(/^-/, "").toUpperCase();
  if (/^[A-Z0-9]{5}$/.test(code) && R?.code !== code) { const sv = saved(); join(ui, code, sv?.code === code ? sv.token : null, sv?.code === code ? sv.seed : undefined); }
  page(ui);
}
function page(ui) {
  const { esc } = ui; ui.topbar();
  if (result) return resultPage(ui);
  if (!R || R.state === "closed" && !R.lobby) return startPage(ui);
  if (R.state === "closed" || R.state === "error") {
    const why = { "voll": "Der Raum ist voll.", "läuft schon": "Die Partie in diesem Raum läuft schon.", "nicht erreichbar": "Raum nicht gefunden oder Server nicht erreichbar.", "Raum unbekannt": "Raum nicht gefunden." }[R.error] || "Die Verbindung wurde beendet.";
    const s = ui.screen(`${ui.backLink}<h2>Mit Freunden</h2><p>${esc(why)}</p><button class="btn wide" data-again>Zurück</button>`);
    s.querySelector("[data-again]").onclick = () => { R = null; forget(); page(ui); };
    return;
  }
  if (R.state === "play" || R.state === "done") {
    const s = ui.screen(`${ui.backLink}<h2>Mit Freunden</h2><p>Die Partie in Raum <b>${esc(R.code)}</b> läuft.</p><button class="btn gold wide" data-t>Zurück an den Tisch</button>`);
    s.querySelector("[data-t]").onclick = () => ui.go("tisch");
    return;
  }
  if (!R.lobby) { ui.screen(`${ui.backLink}<h2>Mit Freunden</h2><p>Verbinde mit Raum ${esc(R.code)} …</p>`); return; }
  lobbyPage(ui);
}

function startPage(ui) {
  const { esc } = ui, sv = saved(), m = MODES[form.mode];
  const seg = (k, opts) => `<div class="seg" data-seg="${k}">${opts.map(([v, l]) => `<button class="${form[k] === v ? "sel" : ""}" data-v="${v}">${l}</button>`).join("")}</div>`;
  const s = ui.screen(`${ui.backLink}<h2>Mit Freunden</h2>
    <p>Spiel online mit Freunden: Raum anlegen, Code weitergeben – freie Plätze übernehmen Bots. Ohne Chips und Trophäen.</p>
    ${sv ? `<button class="btn gold wide" data-back>Zurück in Raum ${esc(sv.code)}</button>` : ""}
    <h3>Raum anlegen</h3>
    <h4 class="opt">Spielart</h4><div class="online-modes">${ONLINE_MODES.map(k => `<button class="omode ${form.mode === k ? "sel" : ""}" data-mode="${k}"><b>${esc(MODES[k].name)}</b><small>${esc(MODES[k].short)}</small></button>`).join("")}</div>
    ${m.teams ? "<p class=\"hint-s\">2 gegen 2 – immer vier Plätze.</p>" : `<h4 class="opt">Plätze</h4>${seg("n", [[2, "2"], [3, "3"], [4, "4"]])}`}
    ${m.noClock ? "" : `<h4 class="opt">Partie-Uhr</h4>${seg("matchTime", [[0, "Aus"], [180, "3 Min"], [300, "5 Min"]])}`}
    <h4 class="opt">Bots auf freien Plätzen</h4>${seg("bot", [["leicht", "Leicht"], ["mittel", "Mittel"], ["stark", "Stark"]])}
    <button class="btn green wide" data-create style="margin-top:12px">Raum anlegen</button>
    <h3>Beitreten</h3>
    <div class="row"><input id="ocode" class="codein" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="CODE" aria-label="Raum-Code"><button class="btn" data-join>Beitreten</button></div>
    <p class="hint-s" id="oerr" role="alert"></p>`);
  s.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => { form.mode = b.dataset.mode; startPage(ui); });
  s.querySelectorAll("[data-seg]").forEach(g => g.querySelectorAll("[data-v]").forEach(b => b.onclick = () => {
    const k = g.dataset.seg; form[k] = k === "bot" ? b.dataset.v : +b.dataset.v;
    g.querySelectorAll("[data-v]").forEach(x => x.classList.toggle("sel", x === b));
  }));
  const err = t => { s.querySelector("#oerr").textContent = t; };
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

function lobbyPage(ui) {
  const { esc } = ui, L = R.lobby, m = MODES[L.mode], me = L.you, host = L.host === me;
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
  if (!R?.link || !R.view || R.left) return false;
  const st = R.start, P = ui.P, look = lookOf(P), m = MODES[st.cfg.mode];
  ui.topbar("none");
  startTable({
    link: R.link, me: R.you, cfg: st.cfg, names: st.names, levels: st.levels,
    faces: st.names.map((nm, q) => (q === R.you ? faceSeed(P.name, look.face) : nm)), look,
    title: `Online · ${m.name}`, sub: `Raum ${R.code}`, settings: { ...P.settings, turnTime: 15 },
    onEnd: async () => {
      const r = R; for (let i = 0; i < 50 && !r.final; i++) await new Promise(f => setTimeout(f, 100));   // Endstand kommt mit „end“
      if (!r.final) return;
      result = { s: r.final, names: st.names, you: r.you, verified: r.verified, code: r.code }; forget(); stopTable(); ui.go("online");
    },
    onLeave: () => { R.left = true; R.leave(); R = null; forget(); stopTable(); ui.go("lobby"); },
    onInfo: () => modal.open(`<h2>${ui.esc(m.name)}</h2>${rulesHtml(tableState())}`),
    onFair: () => modal.open(`<h2>Fairness</h2><p>Das Deck mischt der Server aus seinem geheimen Seed und den Seeds aller Spieler. Fingerabdruck des Server-Seeds:</p><div class="hash">${ui.esc(st.commit)}</div><p>Nach der Partie wird der Seed offengelegt und deine App rechnet die ganze Partie Zug für Zug nach.</p>`, { center: true }),
  });
  return true;
}

function resultPage(ui) {
  const { esc } = ui, r = result, s0 = r.s, me = r.you;
  const pts = s0.hands.map((_, q) => handPoints(s0, q));
  const won = s0.cfg.teams ? s0.winTeam === team(s0, me) : s0.ranking?.[0] === me;
  const s = ui.screen(`${ui.backLink}<h2>${won ? "Gewonnen!" : "Partie vorbei"}</h2>
    <ol class="oresult">${(s0.ranking || []).map(q => `<li class="${q === me ? "me" : ""}"><b>${esc(r.names[q])}</b>${q === me ? " (du)" : ""}<span>${pts[q]} Punkte</span></li>`).join("")}</ol>
    <p class="${r.verified ? "ok" : "bad"}">${r.verified === null || r.verified === undefined ? "Nachrechnen läuft …" : r.verified ? "✔ Nachgerechnet: Deck und alle Züge stimmen mit dem offengelegten Seed überein." : "✘ Nachrechnen fehlgeschlagen – diese Partie ist nicht bestätigt."}</p>
    <p class="hint-s">Online-Partien zählen nicht für Chips und Trophäen.</p>
    <div class="row"><button class="btn" style="flex:1" data-lobby>Zur Lobby</button><button class="btn green" style="flex:1" data-new>Neuer Raum</button></div>`);
  s.querySelector("[data-lobby]").onclick = () => { result = null; R?.close(); R = null; ui.go("lobby"); };
  s.querySelector("[data-new]").onclick = () => { result = null; R?.close(); R = null; page(ui); };
}
export const onlineVerified = () => result?.verified;
