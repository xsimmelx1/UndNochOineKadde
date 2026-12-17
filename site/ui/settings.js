// Klänge anpassen und Einstellungen.
import * as store from "./store.js";
import * as fx from "./fx.js";
import * as modal from "./modal.js";
import { record, canRecord } from "./recorder.js";
import { PACKS } from "./soundpacks.js";
import { play as snd, setSound, setPack, SOUNDS, OWN_MAX_MB, OWN_MAX_S, sfxState, setOwnFile, setSfx, clearOwnSounds, preview, SOUND_KEYS, setLive, SFX_GROUPS, setVolume } from "./sound.js";
import { MIC, ICON, P, $, esc, topbar, screen, backLink, save, fsReq, fsApp, enterFs, exitFs, canTurn, hold } from "./shell.js";
import { go } from "./app.js";
import { SPEEDS } from "./ingame.js";
import { LOOKS, lookSheet } from "./looks.js";
import { locale, t, LANGS, setLang } from "./i18n.js";
// ---------- Klänge anpassen ----------
export const SFX_HIDDEN = new Set();                                      // Klänge, die auf der Klänge-Seite nicht aufgeführt werden
export const sfxOpen = new Set();
const sfxTune = new Set();                                               // aufgeklappte Regler (bleiben beim Neuzeichnen offen)
export async function sounds() {
  topbar();
  const S = await sfxState();
  if (location.hash !== "#klaenge") return false;                    // inzwischen weggetippt
  const secs = d => d ? `${d < 10 ? d.toFixed(1).replace(".", ",") : Math.round(d)} s` : "";
  const labels = {};
  const desc = (k, hint, sub) => { const x = S[k]; return x.mode === "off" ? "aus" : x.mode === "own" ? `eigene Datei: ${esc(x.file)} · ${secs(x.dur)}${x.dur > OWN_MAX_S ? ` (spielt nur ${OWN_MAX_S} s)` : ""}` : sub ? "wie oben" : esc(hint); };
  // Regler je Geräusch: erst beim Aufklappen gebaut (die Seite hat rund hundert Zeilen)
  const tuned = x => x.vol !== 1 || x.rate !== 1 || x.from || x.to, sec1 = v => `${v.toFixed(1).replace(".", ",")} s`;
  const slider = (id, label, k, min, max, step, v, out) => `<label><span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${v}" data-r="${id}" aria-label="${label} ${esc(labels[k])}"><output>${out}</output></label>`;
  const tune = k => { const x = S[k], own = x.mode === "own" && x.file;
    return `<div class="sfx-own">${slider("vol", "Lautstärke", k, 0, 150, 5, Math.round(x.vol * 100), Math.round(x.vol * 100) + " %")}${slider("rate", "Tonhöhe", k, 50, 150, 5, Math.round(x.rate * 100), Math.round(x.rate * 100) + " %")}
      ${own && x.dur > .15 ? slider("from", "Anfang", k, 0, x.dur.toFixed(2), .05, x.from, sec1(x.from)) + slider("to", "Ende", k, 0, x.dur.toFixed(2), .05, x.to || x.dur, sec1(x.to || x.dur)) : ""}
      ${own ? `<button class="sfx-var ${x.vary ? "on" : ""}" data-vary aria-pressed="${x.vary}"><span class="sw"></span>Variationen</button>` : ""}${x.file ? `<button class="btn ghost small" data-file>Andere Datei</button>` : ""}<button class="btn ghost small" data-norm ${tuned(x) ? "" : "disabled"}>Zurücksetzen</button></div>`; };
  const row = (k, label, hint, sub) => { const x = S[k];
    return `<div class="sfx-row ${x.mode}${sub ? " sub" : ""}" data-n="${k}"><div class="sfx-t"><b>${label}</b><small>${desc(k, hint, sub)}</small></div>
      <div class="sfx-btns">${canRecord() ? `<button class="icon-btn sfx-rec" data-rec aria-label="${esc(labels[k])} aufnehmen">${MIC}</button>` : ""}<button class="icon-btn sfx-play" data-play aria-label="${esc(labels[k])} anhören" ${x.mode === "off" ? "disabled" : ""}>▶</button><button class="icon-btn sfx-play sfx-fine ${tuned(x) ? "on" : ""}" data-tune aria-expanded="${sfxTune.has(k)}" aria-label="${esc(labels[k])} fein einstellen">${ICON.gearw}</button></div>
      <div class="seg sfx-seg" role="group" aria-label="${esc(labels[k])}">${[["std", sub ? "Wie oben" : "Standard"], ["own", "Eigener"], ["off", "Aus"]].map(([v, l]) => `<button data-v="${v}" class="${x.mode === v ? "sel" : ""}" aria-pressed="${x.mode === v}">${l}</button>`).join("")}</div>
      ${sfxTune.has(k) ? tune(k) : ""}</div>`; };
  const group = ([k, label, hint, subs0]) => {
    const subs = subs0?.filter(([sk]) => !SFX_HIDDEN.has(k + "." + sk));
    labels[k] = label; (subs || []).forEach(([sk, sl]) => { labels[k + "." + sk] = `${label} – ${sl}`; });
    if (!subs) return row(k, label, hint);
    const set = subs.filter(([sk]) => S[k + "." + sk].mode !== "std").length;
    return `<div class="sfx-grp">${row(k, label, hint)}<details class="sfx-subs" data-g="${k}" ${sfxOpen.has(k) ? "open" : ""}>
      <summary>Feiner einstellen: ${subs.slice(0, 4).map(([, sl]) => esc(sl)).join(", ")}${subs.length > 4 ? " …" : ""}${set ? ` <span class="sfx-cnt">${set} angepasst</span>` : ""}</summary>
      ${subs.map(([sk, sl]) => row(k + "." + sk, esc(sl), "", true)).join("")}</details></div>`; };
  const inCat = new Set(SFX_GROUPS.flatMap(([, , ks]) => ks)), cats = [...SFX_GROUPS, ["", "Weitere", SOUNDS.map(x => x[0]).filter(k => !inCat.has(k) && !SFX_HIDDEN.has(k))]];
  const volRow = (id, label, v) => `<label class="sfx-vol"><span>${label}</span><input type="range" min="0" max="150" step="5" value="${v}" data-vol="${id}" aria-label="${label}"><output>${v} %</output></label>`;
  const list = cats.filter(([, , ks]) => ks.length).map(([g, t, ks]) => `<section class="sfx-cat"><h3>${t}</h3>${g ? volRow("g:" + g, "Lautstärke der Gruppe", P.settings.groupVol[g] ?? 100) : ""}${ks.map(k => SOUNDS.find(x => x[0] === k)).filter(Boolean).map(group).join("")}</section>`).join("");
  const nOwn = SOUND_KEYS.filter(k => S[k].mode === "own").length, nOff = SOUND_KEYS.filter(k => S[k].mode === "off").length, nFine = SOUND_KEYS.filter(k => tuned(S[k])).length;
  const s = screen(`<button class="back" data-go="einst">‹ Zurück</button><h2>Klänge anpassen</h2>
    <div class="sfx-top">
      <p>Jedes Geräusch: <b>Standard</b>, <b>Eigener</b> (Tondatei${canRecord() ? " oder Aufnahme mit dem Mikrofon" : ""}) oder <b>Aus</b>. ▶ hört rein, der Regler-Knopf daneben stellt Lautstärke, Tonhöhe und Ausschnitt ein.</p>
      ${volRow("all", "Gesamtlautstärke", P.settings.volume)}
      <div class="sfx-stat"><span>${nOwn || nOff || nFine ? [nOwn && `${nOwn} eigene`, nOff && `${nOff} aus`, nFine && `${nFine} fein eingestellt`].filter(Boolean).join(" · ") : "alles Standard"}</span><button class="btn ghost small" data-allstd ${nOwn || nOff || nFine ? "" : "disabled"}>Alle auf Standard</button></div>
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
    try { await setOwnFile(k, f); sfxTune.add(k); preview(k, "own"); rerender(); } catch (e) { fx.toast(e.message || "Datei konnte nicht übernommen werden.", 4000); }
  };
  s.querySelectorAll(".sfx-subs").forEach(d => d.addEventListener("toggle", () => { d.open ? sfxOpen.add(d.dataset.g) : sfxOpen.delete(d.dataset.g); }));
  const hear = k => { const x = S[k]; if (x.mode !== "off") preview(k, x.mode === "own" ? "own" : undefined); };
  const bindTune = (r, k) => {
    const x = S[k], mark = () => { const t = !!tuned(x); r.querySelector("[data-tune]").classList.toggle("on", t); r.querySelector("[data-norm]").disabled = !t; };
    r.querySelector("[data-file]")?.addEventListener("click", () => pickFile(k));
    r.querySelector("[data-norm]").onclick = async () => { await setSfx(k, { vol: 1, rate: 1, from: 0, to: 0 }); rerender(); };
    const vb = r.querySelector("[data-vary]");
    if (vb) vb.onclick = async () => { x.vary = !x.vary; vb.classList.toggle("on", x.vary); vb.setAttribute("aria-pressed", x.vary); await setSfx(k, { vary: x.vary }); hear(k); };
    r.querySelectorAll("[data-r]").forEach(i => { const id = i.dataset.r, pct = id === "vol" || id === "rate";
      i.oninput = () => { let v = +i.value;
        if (id === "from") v = Math.min(v, (x.to || x.dur) - .1); if (id === "to") v = Math.max(v, x.from + .1);      // mindestens ein Zehntel bleibt übrig
        if (!pct) i.value = v; x[id] = pct ? v / 100 : id === "to" && v >= x.dur - .03 ? 0 : Math.max(0, v);
        i.nextElementSibling.textContent = pct ? v + " %" : sec1(v); if (pct) setLive(k, { [id]: x[id] }); mark(); };
      i.onchange = async () => { await setSfx(k, { [id]: x[id] }); hear(k); }; });
  };
  // Gesamt- und Gruppenlautstärke: gleich hörbar, Probeklang beim Loslassen
  s.querySelectorAll("[data-vol]").forEach(i => { const id = i.dataset.vol, st = P.settings;
    i.oninput = () => { const v = +i.value; i.nextElementSibling.textContent = v + " %"; if (id === "all") st.volume = v; else st.groupVol = { ...st.groupVol, [id.slice(2)]: v }; setVolume(st.volume, st.groupVol); };
    i.onchange = () => { save(); hear(id === "all" ? "card" : SFX_GROUPS.find(g => g[0] === id.slice(2))[2].find(k => S[k].mode !== "off") || "card"); }; });
  s.querySelectorAll(".sfx-row").forEach(r => { const k = r.dataset.n;
    r.querySelector("[data-play]").onclick = () => preview(k);
    r.querySelectorAll(".sfx-seg [data-v]").forEach(b => b.onclick = async () => {
      const v = b.dataset.v;
      if (v === "own" && !S[k].file) return pickFile(k);                 // erst nach erfolgreichem Laden auf „Eigener“
      await setSfx(k, { mode: v }); rerender(); if (v !== "off") preview(k, v);
    });
    r.querySelector("[data-tune]").onclick = () => { if (sfxTune.has(k)) { sfxTune.delete(k); r.querySelector(".sfx-own")?.remove(); } else { sfxTune.add(k); r.insertAdjacentHTML("beforeend", tune(k)); bindTune(r, k); } r.querySelector("[data-tune]").setAttribute("aria-expanded", String(sfxTune.has(k))); };
    if (sfxTune.has(k)) bindTune(r, k);
    r.querySelector("[data-rec]")?.addEventListener("click", () => recordFor(k, labels[k], rerender));
  });
  s.querySelector("[data-allstd]").onclick = async () => { for (const k of SOUND_KEYS) if (S[k].mode !== "std" || tuned(S[k])) await setSfx(k, { mode: "std", vol: 1, rate: 1, from: 0, to: 0 }); sfxTune.clear(); rerender(); };
  return true;
}

// Aufnahme-Dialog: wartet auf den ersten Ton, nimmt bis zur Stille auf, dann anhören / nochmal / übernehmen
export function recordFor(k, label, after) {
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
    const d = new Date(), name = `Aufnahme ${d.toLocaleDateString(locale())} ${d.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })}.wav`;
    try { await setOwnFile(k, new File([res.wav], name, { type: "audio/wav" })); modal.close(); after(); } catch (e) { msg.textContent = e.message || "Speichern ging nicht."; }
  };
  start();
}

// ---------- Einstellungen ----------
export function settings() {
  topbar();
  const st = P.settings;
  const s = screen(`${backLink}<h2>Einstellungen</h2>
    <h3>Du</h3><button class="btn ghost" data-go="sammlung" style="width:100%;margin-bottom:10px">Gesicht, Rahmen, Kartenrücken, Spielmatte …</button><label class="field">Dein Name<input id="nm" maxlength="16" value="${esc(P.name)}"></label>
    <h4 class="opt">Sprache</h4><div class="seg" data-seg="lang">${LANGS.map(([v, l]) => `<button class="${st.lang === v ? "sel" : ""}" data-v="${v}" ${v === "auto" ? "" : 'translate="no"'}>${l}</button>`).join("")}</div>
    <h3>Ton & Anzeige</h3><div class="toggles">
      <button class="tg ${st.sound ? "on" : ""}" aria-pressed="${!!st.sound}" data-k="sound"><div><b>Ton</b><small>Klänge beim Legen, Ziehen, Gewinnen</small></div><span class="sw"></span></button>
    </div>
    <label class="sfx-vol"><span>Lautstärke</span><input type="range" min="0" max="150" step="5" value="${st.volume}" id="vol" aria-label="Lautstärke"><output>${st.volume} %</output></label>
    <h4 class="opt">Soundpaket</h4><div class="seg packs" data-seg="soundPack">${PACKS.map(([v, l, d]) => `<button class="${st.soundPack === v ? "sel" : ""}" data-v="${v}">${l}<small>${d}</small></button>`).join("")}</div>
    <div class="toggles">
      <button class="tg" data-go="klaenge"><div><b>Klänge anpassen</b><small>Jedes Geräusch einzeln: Lautstärke, Tonhöhe, eigene Datei oder aus</small></div><span class="more">›</span></button>
      <button class="tg ${st.autoDraw ? "on" : ""}" aria-pressed="${!!st.autoDraw}" data-k="autoDraw"><div><b>Automatisch ziehen</b><small>Kannst du nichts legen, zieht das Spiel für dich. Aus: du tippst selbst auf den Stapel</small></div><span class="sw"></span></button>
      <button class="tg ${st.chat ? "on" : ""}" aria-pressed="${!!st.chat}" data-k="chat"><div><b>Sprüche der Bots</b><small>Bots kommentieren das Spiel und antworten auf deine Sprüche</small></div><span class="sw"></span></button>
      ${fsReq && !fsApp() ? `<button class="tg ${st.fullscreen ? "on" : ""}" aria-pressed="${!!st.fullscreen}" data-k="fullscreen"><div><b>Vollbild</b><small>Im Handy-Browser ohne Adress- und Statusleiste</small></div><span class="sw"></span></button>` : ""}
    </div>
    ${canTurn ? `<h4 class="opt">Ansicht</h4><div class="seg" data-seg="lage">${[["auto", "Auto"], ["quer", "Quer"], ["hoch", "Hoch"]].map(([v, l]) => `<button class="${st.lage === v ? "sel" : ""}" data-v="${v}">${l}</button>`).join("")}</div>` : ""}
    ${!fsReq && !fsApp() && !navigator.standalone ? `<p class="hint-s">Vollbild auf dem iPhone: in Safari „Teilen“ → „Zum Home-Bildschirm“, dann startet UNOK ohne Browserleiste.</p>` : ""}
    <h3>Tisch</h3><div class="toggles">
      <button class="tg ${st.fourColor ? "on" : ""}" aria-pressed="${!!st.fourColor}" data-k="fourColor"><div><b>Vierfarbige Pokerkarten</b><small>Karo blau und Kreuz grün – so verwechselst du die Farben nicht</small></div><span class="sw"></span></button>
      <button class="tg" data-look><div><b>Optik beim Poker</b><small>Foto, Comic, Spielspaß, Zeichentrick oder Strich</small></div><b class="og-val">${LOOKS[st.stil].name} ›</b></button>
      <button class="tg ${st.ambient ? "on" : ""}" aria-pressed="${!!st.ambient}" data-k="ambient"><div><b>Bewegter Raum beim Poker</b><small>Feuer, Neonlicht und Walzen. Aus spart Akku</small></div><span class="sw"></span></button>
    </div><h4 class="opt">Kulisse</h4><div class="seg" data-seg="theme">${[["stube", "Wohnzimmer"], ["wiese", "Wiese"], ["arena", "Arena"], ["nacht", "Nacht"]].map(([v, l]) => `<button class="${st.theme === v ? "sel" : ""}" data-v="${v}">${l}</button>`).join("")}</div>
    <p class="hint-s">Der Tisch steht im Wohnzimmer, im Garten, in der Arena oder bei Nacht unter einer Lampe.</p>
    <h3>Tempo & Zeit</h3><h4 class="opt">Animationen</h4><div class="seg" data-seg="speed">${SPEEDS.map(([v, l]) => `<button class="${st.speed === v ? "sel" : ""}" data-v="${v}">${l}</button>`).join("")}</div>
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
    <p><b>Lizenzen:</b> Eigener Code und eigene Grafik. Schrift „Fredoka“ unter SIL Open Font License 1.1. Klänge: Aufnahmen von Kenney (kenney.nl) unter CC0; die übrigen Soundpakete erzeugt UNOK selbst.</p><p><button class="btn ghost small" data-lic>Lizenztexte anzeigen</button></p>
    <p class="note">UNOK – UndNochOineKadde · Version 0.47.0</p>`);
  s.querySelector("[data-lic]").onclick = async () => {
    let txt = "";
    for (const f of ["assets/LIZENZEN.txt", "assets/fonts/OFL.txt"]) { try { txt += (await (await fetch(f)).text()) + "\n\n"; } catch { /* offline ohne Cache */ } }
    modal.open(`<h2>Lizenzen</h2><pre translate="no" style="white-space:pre-wrap;font-size:12px;max-height:60vh;overflow:auto">${esc(txt.trim() || "Lizenztexte gerade nicht ladbar.")}</pre><button class="btn wide" data-ok>Schließen</button>`, { center: true })
      .querySelector("[data-ok]").onclick = () => modal.close();
  };
  s.querySelector("#nm").oninput = e => { P.name = e.target.value.trim().slice(0, 16) || store.randomName(); save(); topbar(); };
  const vo = s.querySelector("#vol"); vo.oninput = () => { st.volume = +vo.value; vo.nextElementSibling.textContent = vo.value + " %"; setVolume(st.volume, st.groupVol); }; vo.onchange = () => { save(); preview("card"); };
  s.querySelector("#ps").onchange = e => { st.playerSeed = e.target.value.trim(); save(); };
  s.querySelector("[data-look]").onclick = () => lookSheet(k => { s.querySelector("[data-look] .og-val").textContent = LOOKS[k].name + " ›"; });
  s.querySelectorAll("[data-k]").forEach(b => b.onclick = () => { const k = b.dataset.k; st[k] = !st[k]; b.classList.toggle("on", st[k]); b.setAttribute("aria-pressed", String(st[k])); setSound(st.sound); save(); if (k === "fullscreen") st.fullscreen ? enterFs() : exitFs(); if (st.sound) snd("click"); });
  s.querySelectorAll("[data-seg]").forEach(seg => seg.querySelectorAll("[data-v]").forEach(b => b.onclick = () => {
    const k = seg.dataset.seg, v = k === "turnTime" || k === "matchTime" ? +b.dataset.v : b.dataset.v; st[k] = v;
    seg.querySelectorAll("[data-v]").forEach(x => x.classList.toggle("sel", x === b));
    if (k === "matchTime") {                                         // Uhr an → Zugzeit „Aus“ gesperrt (war sie aus: 10 s)
      if (v && !st.turnTime) st.turnTime = 10;
      s.querySelectorAll('[data-seg="turnTime"] [data-v]').forEach(x => { x.classList.toggle("sel", +x.dataset.v === st.turnTime); x.disabled = !+x.dataset.v && !!v; });
    } fx.setSpeed(st.speed); document.body.dataset.theme = st.theme; save();
    if (k === "soundPack") { setPack(v); preview("card"); setTimeout(() => preview("last"), 350); }
    if (k === "lang") setLang(v); if (k === "lage") hold(); }));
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
  // neuer Spielstand (Import/Zurücksetzen): alle Einstellungen sofort anwenden – vorher blieben Sprache und Klang-Paket alt
  const applyAll = () => { setSound(P.settings.sound); setVolume(P.settings.volume, P.settings.groupVol); fx.setSpeed(P.settings.speed); setPack(P.settings.soundPack); setLang(P.settings.lang); };
  const doImport = text => {
    try { store.importJson(text); modal.close(); applyAll(); fx.toast("Spielstand importiert."); settings(); }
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
    sh.querySelector("[data-y]").onclick = () => {
      store.reset(); clearOwnSounds(); applyAll();
      // Merker außerhalb des Profils gehören zum alten Stand (sonst zeigte die Lobby „Zurück in Raum …“ des alten Profils)
      for (const k of ["fk:online", "fk:quick", "fk:onlineSeen", "fk:pick"]) try { localStorage.removeItem(k); } catch { }
      modal.close(); go("lobby"); };
  };
}
