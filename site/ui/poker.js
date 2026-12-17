// Poker: Menü (#poker) und Tisch (#pokertisch). Regeln in engine/poker.js, Platz und Chips in engine/pokerseat.js.
// Raum und Tisch sind vorab gerechnete Bilder (pokerroom.js), darüber zeichnet pokerscene.js Karten und Chips in 3D; Gesichter, Schilder, eigene Hand und Knöpfe sind
// HTML und liegen auf denselben Punkten (pokerview.js). Ohne 3D (kein Grafikchip, zu langsam, fk:gl=0) liegen die Karten als HTML auf demselben Bild. Bewegt wird nur, was sich ändert – bist du dran, läuft nichts im Hintergrund (kein Takt, keine Schleife).
import { VARIANTS, legal, potOf, handValue, handText, bestFive, CATS, cardName, chances, showStrength } from "../engine/poker.js";
import { endStory, POKER_TABLES, PLACES, pokerTable, canSit, sitDown, rebuy, dealHand, openHand, play as playMove, standUp, verifyHand, fillSeats, seatMove, loudness, bookOf } from "../engine/pokerseat.js";
import { castAt, castOf, crew } from "../engine/pokercast.js";
import { randomHex, commitment } from "../engine/rng.js";
import { debtBlocks, canEnter, loanOpen, takeLoan, payDebt, payable, LOAN } from "../engine/economy.js";
import { COSMETICS } from "../engine/cosmetics.js";
import { P, esc, fmt, ICON, topbar, screen, save, myFace, frameCls, bindGo, backLink } from "./shell.js";
import { go, redirect, tableOf } from "./app.js";
import { giftsHtml, bindGifts } from "./home.js";
import { gaunerSvg, quip } from "./gauner.js";
import { createRoom, preloadRoom } from "./pokerroom.js";
import { spot } from "./pokerview.js";
import { optsHtml, bindOpts } from "./ingame.js";
import { glWanted } from "./tablegl.js";
import { lsGet } from "./store.js";
import { BACK_SVG } from "./cardart.js";
import { pback, pcard, setFour } from "./pokerart.js";
import { storyState } from "../engine/story.js";
import { goalLine, tellEnd } from "./story.js";
import { LOOKS, applyLook, lookNow, lookSheet } from "./looks.js";
import { play as snd } from "./sound.js";
import * as fx from "./fx.js";
import * as modal from "./modal.js";

const VT = { holdem: "2 eigene, 5 offene Karten", draw: "5 Karten, einmal tauschen" };
// Läuft bei UNOK noch eine Partie mit Einsatz, ist das Guthaben dort die Sicherheit: so lange keine Chips an den Pokertisch holen
const unokStake = () => { if (!(P.running && tableOf(P.running).m || P.onlinePending)) return false; fx.toast("Erst die offene UNOK-Partie beenden – dein Guthaben ist dort der Einsatz.", 3600); return true; };
const PT = { hof: "Feuertonne, Regenrinne, kleine Einsätze", keller: "Rauch, Tresor und ein klemmendes Schloss", casino: "Kronleuchter, Samt und große Scheine" };
// Schauplatz im Menü schon bauen, sobald Ruhe ist – dann steht der Tisch beim Hinsetzen sofort da
let preT = 0;
const prebuild = place => { clearTimeout(preT); preT = setTimeout(() => { if (!document.querySelector(".pkmenu")) return; const look = lookNow(P.poker.seat); preloadRoom(place, look); if (glWanted()) import("./pokerscene.js").then(m => m.prebuildPoker(place, look)).catch(() => { }); }, 900); };
const stakeText = t => t.m ? `×${t.m}` : "Übung";

// ---------- Menü ----------
export function pokerMenu() {
  topbar(); setFour(P.settings.fourColor);
  const seat = P.poker.seat, sel = { ...P.poker.last }, look = P.settings.stil; applyLook(lookNow(seat));
  const s = screen(`<div class="lobby lb2 pkmenu">
    ${seat ? `<button class="hero resume" data-go="pokertisch"><b>Dein Tisch wartet</b><small>${PLACES[seat.place].name} · ${VARIANTS[seat.variant].name} · ${seat.story ? "Story" : stakeText(pokerTable(seat.m))} · ${fmt(seat.stacks[0])} Chips am Tisch</small></button>` : ""}
    <div class="places" role="radiogroup" aria-label="Ort">${Object.entries(PLACES).map(([k, v]) => `<button class="place p-${k}" data-place="${k}" role="radio"><img src="assets/poker/${look}/${k}.webp" alt="" width="480" height="300" draggable="false"><span><b>${v.name}</b><small>${v.tables.filter(m => m).map(m => `×${m}`).join(" · ")}</small></span><i class="pl-book" aria-label="Ausgenommen">${bookOf(P, k).n}/${bookOf(P, k).of}</i></button>`).join("")}</div>
    <section class="playbox" aria-live="polite"></section>
    ${giftsHtml()}
    <nav class="tiles" aria-label="Bereiche">
      <button class="tile" data-go="pokerregeln">${ICON.book}Regeln</button>
      <button class="tile" data-stats>${ICON.cup}Statistik</button>
      <button class="tile" data-go="shop">${ICON.bag}Shop</button>
      <button class="tile" data-look>${ICON.eye}Optik</button>
      <button class="tile" data-go="gaunerbuch">${ICON.star || ICON.flag}Gaunerbuch</button>
    </nav></div>`, "lobbyscr");
  const box = s.querySelector(".playbox"), ok = t => canSit(P, t);
  const draw = () => {
    const list = PLACES[sel.place].tables.map(pokerTable), t = list.find(x => x.m === sel.m && ok(x)) || [...list].reverse().find(x => x.m <= sel.m && ok(x)) || list[0], o = P.poker.out;
    s.querySelectorAll("[data-place]").forEach(b => { const on = b.dataset.place === sel.place; b.classList.toggle("pick", on); b.setAttribute("aria-checked", String(on)); });
    box.innerHTML = `<div class="pb-head"><b>${PLACES[sel.place].name}</b><small>${PT[sel.place]}</small></div>
      <div class="pk-var" role="radiogroup" aria-label="Spielart">${Object.entries(VARIANTS).map(([k, v]) => `<button class="${k === sel.variant ? "pick" : ""}" data-v="${k}" role="radio" aria-checked="${k === sel.variant}"><b>${v.name}</b><small>${VT[k]}</small></button>`).join("")}</div>
      ${seat ? `<button class="btn green big play" data-go="pokertisch">Weiterspielen</button><button class="btn ghost small" data-up>Aufstehen</button>` : `
      <div class="stakes pkst" role="radiogroup" aria-label="Einsatz">${list.map(x => `<button class="stake ${x === t ? "sel" : ""} ${ok(x) ? "" : "locked"}" role="radio" aria-checked="${x === t}" data-m="${x.m}"><b>${stakeText(x)}</b><small>${x.m ? fmt(x.entry) : "gratis"}</small></button>`).join("")}</div>
      <p class="pk-fact">${t.m ? `Einkauf ${fmt(t.entry)} Chips` : "Übungs-Chips, ohne Einsatz"} · Blinds ${fmt(t.sb)} / ${fmt(t.bb)}</p>
      <button class="btn green big play" data-sit>Hinsetzen</button>
      ${o && o.hands ? `<p class="pk-fact">Zuletzt: ${fmt(o.hands)} ${o.hands === 1 ? "Hand" : "Hände"}, <b class="${o.net >= 0 ? "pos" : "neg"}">${o.net >= 0 ? "+" : "−"}${fmt(Math.abs(o.net))}</b>${o.m ? "" : " (Übung)"}${o.repaid ? ` · ${fmt(o.repaid)} an den Kredithai` : ""}${o.top ? ` · größter Topf ${fmt(o.top)}` : ""}${o.rank ? ` · ${o.up ? "Neuer Rang" : "Abgestiegen"}: <b>${o.rank}</b>` : ""}</p>${o.took?.length ? `<p class="pk-fact">Ausgenommen: <b translate="no">${[...new Set(o.took)].map(esc).join(", ")}</b>${o.frame ? ` · Neuer Rahmen: <b>${o.frame}</b>` : ""}</p>` : ""}` : ""}`}`;
    bindGo(box); prebuild(sel.place);
    box.querySelectorAll("[data-v]").forEach(b => b.onclick = () => { if (seat && seat.variant !== b.dataset.v) { fx.toast("Erst am offenen Tisch aufstehen."); return; } sel.variant = b.dataset.v; draw(); });
    box.querySelectorAll("[data-m]").forEach(b => b.onclick = () => { const x = pokerTable(+b.dataset.m);
      if (!ok(x)) { fx.shake(b); fx.toast(debtBlocks(P.wallet, x) ? `Erst den Kredithai bezahlen – bis dahin nur bis ×${LOAN.maxM}.` : `×${x.m} braucht ${fmt(x.entry)} Chips.`); return; } sel.m = x.m; draw(); });
    box.querySelector("[data-up]")?.addEventListener("click", () => leave(() => pokerMenu()));
    box.querySelector("[data-sit]")?.addEventListener("click", () => {
      if (t.m && unokStake()) return;
      if (sitDown(P, sel.variant, t.m, crew(sel.place), Math.random, sel.place)) { save(); snd("pkchip"); go("pokertisch"); } else pokerMenu();
    });
  };
  s.querySelectorAll("[data-place]").forEach(b => b.onclick = () => { if (seat && seat.place !== b.dataset.place) { fx.toast("Erst am offenen Tisch aufstehen."); return; } sel.place = b.dataset.place; snd("click"); draw(); });
  if (seat) Object.assign(sel, { variant: seat.variant, place: seat.place });
  draw(); bindGifts(s, pokerMenu);
  s.querySelector("[data-look]").onclick = () => lookSheet(() => pokerMenu());
  s.querySelector("[data-stats]").onclick = () => { const x = P.poker.stats, S = (v, l) => `<div class="stat"><b>${v}</b><small>${l}</small></div>`;
    modal.open(`<h2>Poker-Statistik</h2><div class="stats pkstats">${S(fmt(x.hands), "Hände")}${S(fmt(x.won), "gewonnen")}${S(x.hands ? Math.round(x.won / x.hands * 100) + " %" : "–", "Siegquote")}${S((x.net > 0 ? "+" : x.net < 0 ? "−" : "") + fmt(Math.abs(x.net)), "Chips netto")}${S(fmt(x.bigPot), "größter Topf")}${S(x.best >= 0 ? CATS[x.best] : "–", "beste Hand")}</div><button class="btn wide" data-ok style="margin-top:12px">Schließen</button>`, { center: true })
      .querySelector("[data-ok]").onclick = () => modal.close(); };
}

// ---------- Regeln ----------
const EX = [["Royal Flush", [48 + 2, 44 + 2, 40 + 2, 36 + 2, 32 + 2], "Zehn bis Ass in einer Farbe"], ["Straight Flush", [28 + 3, 24 + 3, 20 + 3, 16 + 3, 12 + 3], "fünf in Folge, eine Farbe"], ["Vierling", [40, 41, 42, 43, 9], "vier gleiche Werte"],
  ["Full House", [36, 37, 38, 20, 23], "Drilling und Paar"], ["Flush", [49, 37, 29, 17, 5], "fünf Karten einer Farbe"], ["Straße", [32, 29, 26, 23, 16], "fünf Werte in Folge"], ["Drilling", [24, 25, 27, 46, 9], "drei gleiche Werte"],
  ["Zwei Paare", [44, 46, 13, 15, 34], "zweimal zwei gleiche"], ["Paar", [48, 51, 33, 22, 7], "zwei gleiche Werte"], ["Höchste Karte", [50, 41, 31, 20, 5], "nichts davon"]];
const ranksHtml = () => `<div class="pk-ranks">${EX.map(([n, cs, d], i) => `<div class="pk-rank"><span class="no">${i + 1}</span><span class="cs">${cs.map(pcard).join("")}</span><span><b>${n}</b><small>${d}</small></span></div>`).join("")}</div>`;
export function pokerRules() {
  topbar();
  const s = screen(`${backLink}<h2>Poker: Regeln & Zahlen</h2>
    <h3>Reihenfolge der Hände</h3>${ranksHtml()}
    <h3>Texas Hold’em</h3><p>Jeder bekommt 2 eigene Karten. In der Mitte liegen nach und nach 5 offene Karten: erst 3, dann je 1. Davor und danach wird gesetzt. Es zählt die beste Hand aus 5 von 7 Karten.</p>
    <h3>Five Card Draw</h3><p>Jeder bekommt 5 eigene Karten. Nach der ersten Setzrunde darf jeder einmal beliebig viele Karten tauschen, dann wird noch einmal gesetzt.</p>
    <h3>Setzen</h3><p>Die zwei Plätze links vom Geber (D) zahlen vorab die Blinds. Danach reihum: <b>Schieben</b> (nichts setzen, wenn niemand gesetzt hat), <b>Mitgehen</b>, <b>Erhöhen</b> (mindestens um die letzte Erhöhung) oder <b>Passen</b>. Ohne Höchstgrenze: Du kannst jederzeit alles setzen (All-in). Wer weniger hat, spielt nur um den Teil des Topfs mit, den er mitbezahlt hat (Nebentopf).</p>
    <h3>Chips</h3><p>Poker und UNOK nutzen dasselbe Guthaben. Beim Hinsetzen nimmst du den Einkauf mit an den Tisch, beim Aufstehen kommt dein Stapel zurück. Mehr als deinen Stapel kannst du nie verlieren. Es gibt keine Gebühr und keine Höchstgrenze für Gewinne. Trophäen und Erfahrung gibt es hier nicht.</p>
    <p>Die Orte unterscheiden sich nur in Runde, Stimmung und Einsatz: ${Object.values(PLACES).map(p => `${p.name} ${p.tables.filter(m => m).map(m => "×" + m).join(" und ")}`).join(", ")}. Üben geht überall. Wer Schulden beim Kredithai hat, kommt nur an Tische bis ×${LOAN.maxM}.</p>
    <table class="t"><tr><th>Tisch</th><th class="r">Einkauf</th><th class="r">Blinds</th></tr>${POKER_TABLES.map(t => `<tr><td>${stakeText(t)}</td><td class="r">${t.m ? fmt(t.entry) : "gratis"}</td><td class="r">${fmt(t.sb)} / ${fmt(t.bb)}</td></tr>`).join("")}</table>
    <h3>Bots und Fairness</h3><p>Die Bots sehen nur ihre eigenen Karten und das, was offen liegt. Sie schätzen ihre Gewinnchance und entscheiden danach. Jede Figur spielt auf ihre Art: manche fast nie, manche fast immer, manche bluffen gern. An höheren Tischen schätzen alle genauer.</p><p>Große Einsätze beeindrucken die meisten – aber nur, solange du sie selten machst. Alle sehen, wie oft du in den letzten acht Händen groß gesetzt hast. Wer dauernd alles setzt, dem glaubt bald keiner mehr, und es wird mitgegangen.</p><p> Was sie sagen, ist nur Gerede und verrät nichts über ihre Karten.</p>
    <p>Das „Ass im Ärmel“ ist Show: Gewinnst du mit einem eigenen Ass, kommt es beim Aufdecken zuletzt. Die Karten selbst ändert niemand – das kannst du nachrechnen.</p>
    <p>Vor jeder Hand steht der Fingerabdruck des geheimen Seeds fest. Nach der Hand wird der Seed gezeigt, und du kannst die letzten 12 Hände am Tisch nachrechnen (Schild-Symbol).</p>`);
  s.querySelector(".back").onclick = () => go("poker");
}

// ---------- Tisch ----------
let G = null;                                                        // { h, root, bets, shown, fast, wake, fair, sel, raise, S: 3D-Szene oder null }
export function stopPoker() { if (!G) return; const g = G; G = null; clearTimeout(g.timer); g.wake?.(null); g.S?.dispose(); g.late?.dispose(); g.room?.dispose(); g.S = g.late = null; }
const live = g => G === g;
// Solange ein Fenster offen ist (Aufstehen?, Fairness, Reihenfolge), wartet der Tisch – sonst liefe dahinter schon die nächste Hand
const hold = g => { let done; g.hold = new Promise(r => { done = r; }); g.room?.still(true); return () => { g.hold = null; g.room?.still(false); done(); }; };
// Pause, die sich durch Antippen oder Verlassen sofort beenden lässt
const pause = async (g, ms) => { if (!g.skip || g.skip !== g.h) await wait(g, ms); while (live(g) && g.hold) await g.hold; };
const wait = (g, ms) => new Promise(res => { if (!live(g)) return res(); const end = () => { clearTimeout(g.timer); g.wake = null; res(); }; g.wake = end; g.timer = setTimeout(end, fx.pace(g.fast ? ms * .4 : ms)); });
const seatEl = (g, p) => g.root.querySelector(`[data-p="${p}"]`);
const set = (el, html) => { if (el && el._h !== html) { el._h = html; el.innerHTML = html; } };
const coins = n => `<span class="chip-ico"></span><b>${fmt(n)}</b>`;

export function pokerTablePage() {
  const s = P.poker.seat; if (!s) return redirect("poker");
  topbar("none"); setFour(P.settings.fourColor);
  const t = pokerTable(s.m), V = VARIANTS[s.variant], look = applyLook(lookNow(s));
  const root = screen(`<div class="pk ${s.variant} at-${s.place} look-${look}"><div class="pk-room"></div><div class="pk-gl"></div><div class="pk-felt"></div>
    <div class="pk-top"><button class="icon-btn" data-menu aria-label="Pause und Optionen">${ICON.gear}</button>
      <span class="pk-info">${s.story ? goalLine(s) : `<b>${V.name}</b><small><span class="pk-at">${PLACES[s.place].name} · </span>${t.m ? `×${t.m}` : "Übung"} · Blinds ${fmt(t.sb)} / ${fmt(t.bb)}</small>`}</span><span class="grow"></span>
      <button class="icon-btn" data-ranks aria-label="Reihenfolge der Hände">${ICON.book}</button></div>
    <div class="pk-deck" aria-hidden="true">${pback(BACK_SVG)}</div><div class="pk-mid"><div class="pk-pot" aria-live="off"></div><div class="pk-board">${s.variant === "holdem" ? "<i></i>".repeat(5) : ""}</div><div class="pk-msg" aria-live="polite"></div></div>
    ${[1, 2, 3, 4].map(p => `<div class="pk-seat s${p}" data-p="${p}"><div class="pk-cards"></div><span class="avatar" data-foe="${p}" role="button" tabindex="0" aria-label="${esc(s.names[p])}">${gaunerSvg(s.names[p])}</span><span class="pk-plate"><b translate="no">${esc(s.names[p])}</b><span class="pk-stack"></span></span><span class="pk-act"></span><span class="pk-odds"></span></div>`).join("")}
    ${[0, 1, 2, 3, 4].map(p => `<div class="pk-bet b${p}" data-b="${p}"></div>`).join("")}<span class="pk-dealer" translate="no">D</span>
    <div class="pk-me" data-p="0"><span class="avatar ${frameCls()}">${myFace()}</span><span class="pk-plate"><b translate="no">${esc(P.name)}</b><span class="pk-stack"></span></span><span class="pk-act"></span><span class="pk-odds"></span></div>
    <div class="pk-hand"></div><div class="pk-val"></div><div class="pk-raise" hidden></div><div class="pk-bar"></div></div>`, "full").firstElementChild;
  const g = G = { root, h: null, bets: [0, 0, 0, 0, 0], shown: 0, fast: false, sel: new Set(), wake: null, timer: 0, fair: null, skip: null, rush: false, open: null, beat: new Set(), odds: null };
  root.querySelector("[data-menu]").onclick = () => pauseMenu(g);
  root.querySelector("[data-ranks]").onclick = () => modal.open(`<h2>Reihenfolge der Hände</h2>${ranksHtml()}<button class="btn wide" data-ok>Schließen</button>`, { cls: "wide", onclose: hold(g) }).querySelector("[data-ok]").onclick = () => modal.close();
  root.addEventListener("click", e => {
    const f = e.target.closest("[data-foe]"); if (f) return foeSheet(P.poker.seat.names[+f.dataset.foe], g);
    if (e.target.closest("[data-skip]") && g.h?.folded[0]) { g.skip = g.h; g.wake?.(); return; }
    if (!e.target.closest("button") && g.h?.turn !== 0) { g.rush = true; g.wake?.(); } });   // Tipp auf den Tisch: nicht warten
  root.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.matches?.("[data-foe]")) { e.preventDefault(); e.target.click(); } });
  enter(g).catch(e => console.error("Poker", e));
}

// ---------- 3D-Tisch ----------
// Erst der Raum und die Szene, dann die Karten. Ist die Szene nach 5 s nicht da, geht es mit HTML-Karten los und sie kommt zwischen zwei Händen dazu.
async function enter(g) {
  const s = P.poker.seat; let p = null;
  g.root.insertAdjacentHTML("beforeend", `<div class="pk-veil"><span class="avatar">${gaunerSvg(s.names[2])}</span><b>Tisch wird gedeckt …</b></div>`);
  g.room = createRoom(g.root, s.place, { look: lookNow(s), moving: P.settings.ambient, onResize: () => place3(g), onTone: t => { g.tone = t; g.S?.tone(t); if (t && lookNow(s) === "foto") g.root.style.setProperty("--tone", `rgb(${t.map(x => Math.round(255 * Math.min(1, (1 + (x - 1) * .95) * .94) ** (1 / 2.2))).join(",")})`); } });
  const room = await Promise.race([g.room.ready.then(() => true, e => { console.error("Poker", e); return false; }), new Promise(r => setTimeout(r, 6000))]); if (!live(g)) return;
  if (room) { g.root.classList.add("room"); place3(g); }               // ohne Bild (offline, nie geladen): gezeichneter Filztisch
  if (room && glWanted()) {
    p = import("./pokerscene.js").then(m => m.createPoker(g.root.querySelector(".pk-gl"), { place: s.place, look: lookNow(s), onLost: () => flat(g), onSlow: lsGet("fk:gl") === "1" ? null : () => flat(g) }))
      .then(S => { if (!live(g)) S.dispose(); else if (g.gone) g.late = S; else use(g, S); }, e => console.error("Poker 3D", e));
    await Promise.race([p, new Promise(r => setTimeout(r, 5000))]); g.gone = true;
  }
  const v = g.root.querySelector(".pk-veil"); if (v) { v.classList.add("off"); setTimeout(() => v.remove(), 350); }
  if (live(g)) await loop(g);
}
function use(g, S) { g.S = S; g.late = null; const s = P.poker.seat; S.setUp(s.variant, pokerTable(s.m).sb); S.tone(g.tone); g.root.classList.add("gl3"); if (lsGet("fk:test") === "1") window.__pk3 = S; }
// zu langsam oder Grafikspeicher weg: Karten als HTML auf demselben Bild, mitten in der Hand ohne Verlust
function flat(g) { if (!live(g) || !g.S) return; const S = g.S; g.S = null; S.dispose(true); g.root.classList.remove("gl3"); g.root.querySelector(".pk-hand.gone")?.classList.replace("gone", "shown"); repaint(g); }
// HTML-Teile auf die Punkte des Tischs legen (nur beim Aufbau und wenn sich die Fläche ändert)
function place3(g) {
  const v = g.room?.view(); if (!v || !live(g) || !g.root.classList.contains("room")) return; const R = g.root, W = R.clientWidth, vr = P.poker.seat.variant, at = (k, p) => spot(v, k, p, vr), put = (el, q) => { el.style.left = q.x.toFixed(1) + "px"; el.style.top = q.y.toFixed(1) + "px"; };
  for (let p = 1; p < 5; p++) { const q = at("seat", p), el = seatEl(g, p), av = el.querySelector(".avatar").offsetWidth, m = Math.max(av * .56, el.querySelector(".pk-plate").offsetWidth / 2 + 4); el.style.setProperty("--x", Math.min(W - m, Math.max(m, q.x)).toFixed(1) + "px"); el.style.setProperty("--y", Math.max(av * .62, q.y).toFixed(1) + "px"); }
  for (let p = 0; p < 5; p++) put(R.querySelector(`[data-b="${p}"]`), at("bet", p));
  put(R.querySelector(".pk-pot"), at("pot")); const m = R.querySelector(".pk-msg"), w = at("won"); put(m, at("msg")); m.style.setProperty("--wx", w.x.toFixed(1) + "px"); m.style.setProperty("--wy", w.y.toFixed(1) + "px");
  // HTML-Karten (ohne 3D) so groß und so flach wie ihre Plätze auf dem Bild
  const b = spot(v, "cards"), d = spot(v, "stack"); for (const [k, n] of [["--bw", b.w], ["--bg", b.gap], ["--dw", d.w]]) R.style.setProperty(k, n.toFixed(1) + "px"); R.style.setProperty("--bk", b.k.toFixed(3)); put(R.querySelector(".pk-board"), b); put(R.querySelector(".pk-deck"), d);
  for (let p = 0; p < 5; p++) { const q = at("dealer", p); R.style.setProperty("--dx" + p, q.x.toFixed(1) + "px"); R.style.setProperty("--dy" + p, q.y.toFixed(1) + "px"); }
}
// Stand in die Szene übernehmen (am Ende von paint)
function sync3(g, stacks, { open, hold, dealing, win, hots, still }) {
  const S = g.S, h = g.h; g.room?.mood(!!h && !win && !h.done && h.allin.some((x, p) => x && !h.folded[p])); if (!S) return; const inBets = g.bets.reduce((a, b) => a + b, 0);
  // Stapel und Ablage: gegeben sind h.at Karten; was niemand mehr hält und nicht offen liegt, ist abgelegt
  if (h) { const k = h.holes[0].length, hidden = h.board.length - g.shown, act = h.holes.filter((x, p) => !p || !h.folded[p]).length * k; S.stock(h.deck.length - h.at + hidden, Math.max(0, h.at - hidden - act - g.shown)); }
  S.piles(stacks, g.bets, h && !win ? Math.max(0, potOf(h) - inBets) : 0); S.dealer(h ? h.button : P.poker.seat.button);
  if (!dealing) for (let p = 1; p < 5; p++) S.hole(p, h?.holes[p] || null, { out: !!h?.folded[p], show: open[p], hot: win && open[p] ? (win.includes(p) ? bestFive([...h.holes[p], ...h.board]) : []) : open[p] && g.beat.has(p) ? [] : null });
  S.board(h ? h.board.slice(0, g.shown) : [], hots, still);
}
// Sprüche der Runde: selten, kurz und ohne Hinweis auf Karten (aus mit „Sprüche & Emojis“ in den Einstellungen)
function talk(g, p, what, chance = .14) {
  const s = P.poker.seat, n = s?.names[p]; if (n === "Schweige-Gitta" && chance < 1) chance /= 2;
  if (!p || !s || P.settings.chat === false || Math.random() > chance || performance.now() - (g.saidAt || 0) < 4500) return;
  const t = quip(n, s.place, what); if (!t) return; g.saidAt = performance.now(); fx.bubble(t, fx.rectOf(seatEl(g, p).querySelector(".avatar")), "pkb", 1900);
}

// Aufstehen – mitten in der Hand erst nachfragen (nur wenn schon etwas im Topf liegt)
function leave(after) {
  const g = G, h = g?.h || openHand(P), run = P.poker.seat?.hand && h && !h.done, stake = run ? h.put[0] : 0;
  // immer die Hand, die jetzt läuft (nicht die vom Öffnen des Fensters)
  const out = () => { const now = G?.h && !G.h.done ? G.h : undefined, at = P.poker.seat.place; stopPoker(); const r = standUp(P, now);
    if (r?.took.some(n => P.poker.foes[n].out === r.took.filter(x => x === n).length) && bookOf(P, at).n === bookOf(P, at).of) r.frame = COSMETICS.frame.find(x => x.key === { hof: "blech", keller: "messing", casino: "samt" }[at]).name;
    save(); after(); };
  if (!run || h.folded[0] || !stake) return out();
  const sh = modal.open(`<h2>Aufstehen?</h2><p>${h.allin[0] ? "Du hast schon alles gesetzt. Die Hand wird ohne dich zu Ende gespielt, und du bekommst, was du gewinnst." : `Du passt damit. Die ${fmt(stake)} Chips, die du in dieser Hand gesetzt hast, bleiben im Topf.`}</p>
    <div class="row"><button class="btn red" style="flex:1" data-y>Aufstehen</button><button class="btn gold" style="flex:1" data-n>Weiterspielen</button></div>`, { center: true, onclose: g ? hold(g) : null });
  sh.querySelector("[data-n]").onclick = () => modal.close();
  sh.querySelector("[data-y]").onclick = () => { modal.close(); out(); };
}

// Bedenkzeit nach der Art des Zugs: Passen geht schnell, über viel Geld wird länger nachgedacht. Der Zug ist gleich danach zu sehen –
// die Zeit verrät also nichts zusätzlich.
const thinkTime = (h, p, a) => { const r = (x, y) => x + Math.random() * (y - x), stack = h.stacks[p] + h.bets[p], cost = a.t === "raise" ? a.to - h.bets[p] : a.t === "call" ? h.cur - h.bets[p] : 0;
  return cost > stack / 2 ? r(1200, 2000) : a.t === "fold" ? r(300, 550) : a.t === "check" ? r(350, 650) : a.t === "call" ? r(500, 900) : r(800, 1400); };
const h0 = g => g.h || {};
async function loop(g) {
  g.h = openHand(P);
  if (g.h) { for (const p of g.bets.keys()) g.bets[p] = g.h.bets[p]; g.shown = g.h.board.length; paint(g, { still: true }); }
  while (live(g)) {
    if (!g.h && P.poker.seat.story) { const z = storyState(P.poker.seat); if (z.done || z.lost) { tellEnd(endStory(P, z.done)); save(); stopPoker(); return redirect("story"); } }
    if (!g.h) { if (P.poker.seat.stacks[0] <= 0) { paint(g); return broke(g); } if (!await deal(g)) return; }
    while (live(g) && !g.h.done) {
      const h = g.h, p = h.turn; let a;
      paint(g);
      if (p === 0) { a = await myTurn(g); if (!live(g) || !a) return; }
      else if (g.skip === h) { while (!h.done && playMove(P, h, seatMove(P.poker.seat, h, h.turn))); save(); break; }   // nach dem Passen „Nächste Hand“: Rest ohne Anzeige
      else { a = seatMove(P.poker.seat, h, p); await pause(g, h.drawing ? 450 : thinkTime(h, p, a)); if (!live(g)) return; }
      await step(g, p, a);
    }
    if (!live(g)) return;
    if (g.skip !== h0(g)) await finish(g);
    if (!live(g)) return;
    g.h = null;
  }
}

// Wo der Kartenstapel auf dem Bildschirm liegt (3D: Punkt der Szene, flach: das Bild neben den offenen Karten)
function deckRect(g) { if (!g.S) return g.root.querySelector(".pk-deck").getBoundingClientRect(); const q = spot(g.room.view(), "deck"), r = g.root.getBoundingClientRect(); return { left: r.left + q.x, top: r.top + q.y - 20, width: 0, height: 0 }; }
const fromDeck = (g, el) => { const a = deckRect(g), r = el.getBoundingClientRect(); return `translate(${a.left + a.width / 2 - r.left - r.width / 2}px, ${a.top + a.height / 2 - r.top - r.height / 2}px) scale(.5) rotate(-40deg)`; };
async function deal(g) {
  const s = P.poker.seat;
  const mine = g.S && g.old0 && !g.root.querySelector(".pk-hand.gone") ? g.old0 : 0, S0 = g.S;
  g.fast = g.rush = false; g.skip = g.open = g.odds = null; g.beat.clear(); g.sel.clear(); g.shown = 0; g.bets.fill(0); clearTable(g, true);
  const moved = swapSeats(g, fillSeats(P));
  // einsammeln und mischen – dabei wird schon die neue Hand ausgelost
  const swept = S0 && !fx.reduced() ? S0.collect(mine, () => { snd("shuffle"); for (let i = 0; i < 5; i++) setTimeout(() => live(g) && snd("tick"), 150 + i * 55); }) : null; if (!swept) S0?.clear();
  const serverSeed = randomHex(32); g.fair = { serverSeed, commit: await commitment(serverSeed) };
  const h = await dealHand(P, g.fair, P.settings.playerSeed || randomHex(8)); if (!live(g) || !h) return false;
  await Promise.all([swept, moved]); if (!live(g)) return false; g.old0 = h.holes[0].length;
  if (g.late) use(g, g.late);                                        // Szene war beim Start noch nicht fertig: jetzt, zwischen zwei Händen
  g.h = h; save(); if (s.story) set(g.root.querySelector(".pk-info"), goalLine(s));
  for (const p of g.bets.keys()) g.bets[p] = h.bets[p];
  paint(g, { dealing: true }); snd("pkdeal");
  // Karten kommen reihum vom Geber: nur eine kurze, gestaffelte Bewegung je Karte
  const from = deckRect(g), els = [], order = []; const n = h.holes[0].length;
  for (let r = 0; r < n; r++) for (let i = 1; i <= h.n; i++) { const p = (h.button + i) % h.n, el = (p ? seatEl(g, p).querySelector(".pk-cards") : g.root.querySelector(".pk-hand")).children[r]; order.push([p, r]); if (el) els.push(el); }
  if (!fx.reduced()) { const rects = els.map(e => e.getBoundingClientRect());
    els.forEach((el, i) => { const r = rects[i]; el.animate([{ transform: `translate(${from.left + from.width / 2 - r.left - r.width / 2}px, ${from.top - r.top}px) scale(.6) rotate(-40deg)`, opacity: 0 }, { opacity: 1, offset: .25 }, { transform: "none", opacity: 1 }], { duration: fx.dur(300), delay: fx.dur(i * 55), easing: "cubic-bezier(.2,.7,.3,1)", fill: "backwards" }); }); }
  if (g.S) { const S = g.S, quick = fx.reduced(); h.bets.forEach((n, p) => { if (n) S.toss("s" + p, "b" + p, n); }); S.deal(order, n, quick ? 0 : fx.dur(55), quick ? 1 : fx.dur(320)); S.preload([...h.holes.flat(), ...h.deck.slice(h.at, h.at + 8)], () => live(g) && g.S === S); }
  await pause(g, els.length * 55 + 320); if (!live(g)) return false;
  // Wiedersehen: höchstens ein solcher Satz je Sitzung
  if (!s.hi) { const p = [1, 2, 3, 4].find(p => P.poker.foes[s.names[p]]?.out) || 0, q = p || [1, 2, 3, 4].find(p => P.poker.foes[s.names[p]]?.by) || 0; s.hi = true; if (q) { g.saidAt = -1e9; talk(g, q, p ? "again" : "rob", 1); } }
  return true;
}
// Wer pleite ist, kauft nach oder steht auf (pokerseat.js); dann setzt sich eine andere Figur. Namen und Stapel sind schon getauscht.
async function swapSeats(g, list) {
  if (!list.length) return; save();
  await Promise.all(list.map(async ({ p, gone, next, rich, again }, i) => { const el = seatEl(g, p), av = el.querySelector(".avatar");
    await wait2(i * 200); if (!live(g)) return;
    if (again) { snd("pkchip", { p }); if (P.settings.chat !== false && Math.random() < .6) fx.bubble(quip(again, P.poker.seat.place, "rebuy"), fx.rectOf(av), "pkb", 1700); return wait2(350); }   // kauft sich neu ein
    if (P.settings.chat !== false) { fx.bubble(quip(gone, P.poker.seat.place, rich ? "rich" : "bye"), fx.rectOf(av), "pkb", 1700); await wait2(1100); if (!live(g)) return; }
    el.classList.add("swap"); await wait2(300); if (!live(g)) return;
    av.innerHTML = gaunerSvg(next); av.setAttribute("aria-label", next); el.querySelector(".pk-plate b").textContent = next; place3(g);
    el.classList.remove("swap"); await wait2(250); }));
}

// Ein Zug: ausführen, speichern, zeigen. Setzt die Engine dabei eine neue Runde an, wandern die Einsätze sichtbar in den Topf.
async function step(g, p, a) {
  const h = g.h, put = h.put[p], street = h.street, drawing = h.drawing;
  if (!playMove(P, h, a)) { console.error("Poker: Zug abgelehnt", a, legal(h)); if (p === 0) return; playMove(P, h, { t: h.drawing ? "draw" : "fold", ids: [] }); }
  save();
  const add = h.put[p] - put, over = h.street !== street || h.done || drawing && !h.drawing;
  g.bets[p] += add;
  const L = h.last[p];
  if (L?.t === "fold") snd("pkfold", { p }); else if (L?.t === "check") snd("pkcheck", { p }); else if (L?.t === "draw") { if (L.n) snd("pkdeal"); } else if (add) { snd("pkchip", { p }); if (L?.allin) snd("pkallin", { p }); }
  if (p === 0 && L?.t === "fold") g.fast = true;
  const S = g.S; if (S && L?.t === "draw" && L.n) S.swap(p, L.n);
  paint(g, { hold: over, actor: p });
  if (S && add) S.toss("s" + p, "b" + p, add);
  if (p && L?.t === "call" && h.aggressor === 0 && L.n >= h.bb * 5 && loudness(P.poker.seat) >= .5) talk(g, p, "loud", .7);
  talk(g, p, L?.allin ? "allin" : L?.t === "bet" ? "raise" : L?.t, L?.allin ? .6 : .14);
  if (p === 0 && L?.t === "draw" && L.n) { [...g.root.querySelector(".pk-hand").children].forEach((el, i) => { if (a.ids && g.old?.[i] !== h.holes[0][i]) el.animate?.([{ transform: fromDeck(g, el), opacity: 0 }, { opacity: 1, offset: .25 }, { transform: "none", opacity: 1 }], { duration: fx.dur(320), delay: fx.dur(120 + i * 50), fill: "backwards", easing: "ease-out" }); }); }
  if (!over) return pause(g, p === 0 ? 120 : 160);
  await pause(g, 480); if (!live(g)) return;
  await gather(g);
  // offene Karten nacheinander (bei All-in laufen alle restlichen Runden durch, dann liegen die Hände schon offen)
  const runout = h.board.length - g.shown > (g.shown ? 1 : 3) || h.done && h.board.length > g.shown;
  // Durchlauf: alle Hände offen, an jedem Schild die Gewinnchance – gerechnet nur aus dem, was offen liegt. Die letzte Karte lässt warten;
  // ist alles entschieden, geht es schnell.
  const all = runout && h.result?.show, hands = all ? h.holes.map((x, q) => h.folded[q] ? null : x) : null, sure = () => g.odds?.some(x => x >= .9995);
  if (all) { g.odds = chances(hands, h.board.slice(0, g.shown)); g.open = null; paint(g, { reveal: true }); await pause(g, 1100); }
  while (live(g) && g.shown < h.board.length) {
    if (all && g.shown === 4 && !sure()) await pause(g, 900); if (!live(g)) return;
    g.shown = g.shown ? g.shown + 1 : 3; if (all) g.odds = chances(hands, h.board.slice(0, g.shown)); snd("pkflip"); paint(g, { reveal: all, hold: true });
    await pause(g, !runout ? 380 : sure() ? 320 : g.shown === 3 ? 1100 : 1200);
  }
}
async function gather(g) {
  const to = fx.rectOf(g.root.querySelector(".pk-pot")); let any = false;
  const bets = [...g.bets]; g.bets.forEach((n, p) => { if (!n) return; any = true; if (g.S) return; const r = fx.rectOf(g.root.querySelector(`[data-b="${p}"]`)); fx.chip(r, to, { ms: 380, delay: p * 30 }); });
  g.bets.fill(0); if (!any) return; paint(g, { hold: true }); if (g.S) bets.forEach((n, p) => { if (n) g.S.toss("b" + p, "pot", n, 360); }); await pause(g, 380); if (live(g)) snd("pkchip");
}

const actText = (L, h, p) => { if (!L) return ""; switch (L.t) { case "fold": return "Passt"; case "check": return "Schiebt"; case "call": return L.allin ? "All-in" : "Geht mit"; case "bet": return L.allin ? "All-in" : `Setzt ${fmt(L.n)}`; case "raise": return L.allin ? "All-in" : `Erhöht auf ${fmt(L.n)}`; case "draw": return L.n ? `Tauscht ${L.n}` : "Tauscht nicht"; } return ""; };
// Alles zeichnen, was sich geändert hat (set() fasst nur geänderte Stellen an)
function paint(g, { reveal = false, hold = false, dealing = false, actor = -1, win = null, still = false } = {}) {
  const h = g.h, s = P.poker.seat, root = g.root; if (!s) return;
  const stacks = h ? h.stacks : s.stacks, seen = [], opened = [];
  for (let p = 0; p < 5; p++) {
    const el = p ? seatEl(g, p) : root.querySelector(".pk-me"), out = !!h?.folded[p], L = h?.last[p];
    el.classList.toggle("out", out); el.classList.toggle("turn", !!h && !h.done && !hold && !dealing && h.turn === p); el.classList.toggle("win", !!win?.includes(p));
    seen[p] = win || !h?.done ? stacks[p] : h.stacks[p] - h.result.win[p] - h.result.back[p];
    set(el.querySelector(".pk-stack"), h?.allin[p] && !h.done && !stacks[p] ? "<b>All-in</b>" : coins(seen[p]));
    // Was jemand getan hat, steht da, bis die Runde vorbei ist (gepasst: bis zum Ende der Hand)
    const round = out || p === actor || !!L && (g.bets[p] > 0 || L.t === "check" || L.t === "draw") && h.acted[p] || h?.drawing && L?.t === "draw";
    const known = p && h?.result?.values[p] != null && (win || g.open?.has(p)), txt = known ? handText(h.result.values[p]) : round && !win ? actText(L, h, p) : "";
    set(el.querySelector(".pk-act"), txt ? `<span class="${L?.t || ""}${known ? " val" : ""}">${txt}</span>` : "");
    const odd = h && !win && !out ? g.odds?.[p] : null; set(el.querySelector(".pk-odds"), odd == null ? "" : `<span class="${odd >= .5 ? "up" : ""}">${g.shown < 3 ? "≈ " : ""}${Math.round(odd * 100)} %</span>`); el.classList.toggle("beat", !win && g.beat.has(p));
    set(root.querySelector(`[data-b="${p}"]`), g.bets[p] ? coins(g.bets[p]) : "");
    if (p) { const open = (win || reveal && (!g.open || g.open.has(p))) && h?.result?.show && !out; opened[p] = !!open;
      const hot = win && open && win.includes(p) ? bestFive([...h.holes[p], ...h.board]) : null;
      set(el.querySelector(".pk-cards"), h && !out ? h.holes[p].map(c => `<span class="${open ? "o" : ""}${hot ? hot.includes(c) ? " hot" : " dim" : ""}">${open ? pcard(c) : pback(BACK_SVG)}</span>`).join("") : "");
      el.classList.toggle("open", !!open); }
  }
  const mine = h?.holes[0] || [], canSel = !!h && !h.done && h.drawing && h.turn === 0 && !hold;
  const myHot = win && h.result.show && win.includes(0) ? bestFive([...mine, ...h.board]) : null, hots = win && h.result.show ? bestFive([...h.holes[win[0]], ...h.board]) : null;
  set(root.querySelector(".pk-hand"), mine.map(c => `<button class="pc ${canSel ? "sel-ok" : ""} ${g.sel.has(c) ? "off" : ""} ${h.folded[0] ? "out" : ""}${myHot ? myHot.includes(c) ? " hot" : " dim" : ""}" data-c="${c}" ${canSel ? "" : `tabindex="-1"`} aria-label="${cardName(c)}" ${canSel ? `aria-pressed="${g.sel.has(c)}"` : ""}>${pcard(c)}</button>`).join(""));
  if (canSel) root.querySelectorAll(".pk-hand [data-c]").forEach(b => b.onclick = () => { const c = +b.dataset.c; g.sel.has(c) ? g.sel.delete(c) : g.sel.add(c); snd("lift"); paint(g); bar(g); root.querySelector(`.pk-hand [data-c="${c}"]`)?.focus({ preventScroll: true }); });
  // Mitte: Topf, offene Karten
  set(root.querySelector(".pk-pot"), h && !win ? `<small>Topf</small>${coins(potOf(h))}` : "");
  if (s.variant === "holdem") { const bd = root.querySelector(".pk-board"); [...bd.children].forEach((el, i) => { const c = h && i < g.shown ? h.board[i] : null, cls = c == null ? "" : `on${hots ? hots.includes(c) ? " hot" : " dim" : ""}`;
    if (el._c !== c) { el._c = c; el.innerHTML = c == null ? "" : pcard(c); if (c != null) { el.setAttribute("aria-label", cardName(c)); if (!fx.reduced()) el.animate([{ transform: "rotateY(90deg) scale(.9)" }, { transform: "none" }], { duration: fx.dur(240), delay: fx.dur(g.shown === 3 ? i * 90 : 0), fill: "backwards", easing: "ease-out" }); } }
    if (el.className !== cls) el.className = cls; }); }
  // eigene Hand in Worten – hilft beim Einschätzen
  const val = win && h.result.values[0] != null ? handText(h.result.values[0]) : h && !h.folded[0] && !dealing && !win ? s.variant === "draw" ? handText(handValue(mine)) : g.shown >= 3 ? handText(handValue([...mine, ...h.board.slice(0, g.shown)])) : "" : "";
  set(root.querySelector(".pk-val"), val ? `<span>${val}</span>` : "");
  const d = root.querySelector(".pk-dealer"), at = "pk-dealer d" + (h ? h.button : s.button); if (d.className !== at) d.className = at;
  if (!h || h.turn !== 0 || hold || h.done || dealing) { set(root.querySelector(".pk-bar"), h && h.folded[0] && !h.done && !dealing ? `<button class="btn ghost" data-skip>Nächste Hand</button>` : ""); root.querySelector(".pk-raise").hidden = true; }
  if (h && !win) set(root.querySelector(".pk-msg"), !h.done && !hold && !dealing && h.drawing && h.turn === 0 ? "Karten zum Tauschen antippen" : "");
  sync3(g, seen, { open: opened, hold, dealing, win, hots: s.variant === "holdem" ? hots : null, still });
}

// ---------- Dein Zug ----------
function myTurn(g) { return new Promise(res => { g.wake = x => { g.wake = null; res(x); }; snd("pkturn"); bar(g); }); }
function choose(g, a) { const w = g.wake; if (!w || g.h?.turn !== 0) return; g.old = [...g.h.holes[0]]; g.root.querySelector(".pk-raise").hidden = true; w(a); }
function bar(g) {
  const h = g.h, L = legal(h), el = g.root.querySelector(".pk-bar"), rz = g.root.querySelector(".pk-raise"); if (!L || L.p !== 0) return;
  if (L.draw) {
    const n = g.sel.size;
    set(el, `<button class="btn green" data-a="draw">${n ? `${n} ${n === 1 ? "Karte" : "Karten"} tauschen` : "Alle behalten"}</button>`);
    el.querySelector("[data-a]").onclick = () => { const ids = [...g.sel]; g.sel.clear(); choose(g, { t: "draw", ids }); };
    return;
  }
  const all = L.call >= h.stacks[0] && L.call > 0, bet = h.cur === 0;
  set(el, `${L.check ? "" : `<button class="btn red" data-a="fold">Passen</button>`}
    <button class="btn green" data-a="${L.check ? "check" : "call"}">${L.check ? "Schieben" : all ? "All-in" : "Mitgehen"}${L.check ? "" : `<small>${fmt(L.call)}</small>`}</button>
    ${L.raise ? `<button class="btn gold" data-a="raise" aria-expanded="false">${L.minTo >= L.maxTo ? "All-in" : bet ? "Setzen" : "Erhöhen"}${L.minTo >= L.maxTo ? `<small>${fmt(L.maxTo - h.bets[0])}</small>` : ""}</button>` : ""}`);
  el.querySelectorAll("[data-a]").forEach(b => b.onclick = () => {
    const t = b.dataset.a; if (t !== "raise") return choose(g, { t });
    if (L.minTo >= L.maxTo) return choose(g, { t: "raise", to: L.maxTo });
    rz.hidden = !rz.hidden; b.setAttribute("aria-expanded", String(!rz.hidden)); if (!rz.hidden) raisePanel(g, L, bet, rz);
  });
}
// Höhe wählen: Regler und vier feste Höhen, ein Knopf zum Bestätigen
function raisePanel(g, L, bet, el) {
  const h = g.h, pot = potOf(h) + L.call, unit = Math.max(1, h.sb), snap = x => x >= L.maxTo ? L.maxTo : Math.min(L.maxTo, Math.max(L.minTo, Math.round(x / unit) * unit)), of = k => snap(h.cur + pot * k);
  let to = snap(L.minTo);
  const pre = h.street === 0 && h.cur <= h.bb && h.variant === "holdem" ? [["Minimum", L.minTo], ["3 Blinds", snap(h.bb * 3)], ["5 Blinds", snap(h.bb * 5)], ["All-in", L.maxTo]] : [["Minimum", L.minTo], ["½ Topf", of(.5)], ["Topf", of(1)], ["All-in", L.maxTo]];
  el.innerHTML = `<div class="pk-pre">${pre.map(([l, v]) => `<button class="btn ghost small" data-to="${v}">${l}</button>`).join("")}</div>
    <input type="range" min="${L.minTo}" max="${L.maxTo}" step="1" value="${to}" aria-label="Höhe"><button class="btn gold" data-ok></button>`;
  const r = el.querySelector("input"), ok = el.querySelector("[data-ok]");
  const show = () => { ok.innerHTML = to >= L.maxTo ? `All-in<small>${fmt(to)}</small>` : `${bet ? "Setzen" : "Erhöhen auf"}<small>${fmt(to)}</small>`; };
  r.oninput = () => { to = snap(+r.value); show(); };
  el.querySelectorAll("[data-to]").forEach(b => b.onclick = () => { to = +b.dataset.to; r.value = to; show(); snd("click"); });
  ok.onclick = () => choose(g, { t: "raise", to }); show();
}

// ---------- Ende der Hand ----------
async function finish(g) {
  const h = g.h, R = h.result, s = P.poker.seat, names = p => p ? s.names[p] : "Du";
  const winners = [...new Set(R.pots.flatMap(x => x.winners))], mine = h.holes[0], won = winners.includes(0);
  // „Ass im Ärmel“: gewinnst du beim Aufdecken mit einem eigenen Ass, kommt es zuletzt auf den Tisch
  const best = won && R.show ? bestFive([...mine, ...h.board]) : null, ace = best ? mine.find(c => c >= 48 && best.includes(c)) ?? null : null;
  const S = g.S, mineOn = R.show && !h.folded[0], bb = h.bb; let shown = null; g.rush = false;   // frühere Tipps auf den Tisch zählen hier nicht mehr
  // Aufdecken der Reihe nach: zuerst, wer zuletzt gesetzt hat, dann reihum, du am Schluss. Wer schon geschlagen ist, wird dunkel. Erst
  // danach wandert der Topf. Nur wenn es spannend ist (du bist dabei oder viel im Topf) und die Hände nicht ohnehin schon offen liegen.
  if (R.show && !g.odds && (mineOn || potOf(h) >= bb * 20)) {
    const from = h.aggressor >= 0 && !h.folded[h.aggressor] ? h.aggressor : (h.button + 1) % h.n, seq = [...Array(h.n).keys()].map(i => (from + i) % h.n).filter(p => p && !h.folded[p]); let top = -1; g.open = new Set();
    for (const p of seq) { const v = R.values[p]; g.open.add(p); for (const q of g.open) if (R.values[q] < Math.max(top, v)) g.beat.add(q); top = Math.max(top, v); snd("pkflip"); paint(g, { reveal: true, hold: true }); if (!g.rush) await pause(g, 620); if (!live(g)) return; }
  } else if (g.odds) paint(g, { reveal: true, hold: true });
  if (mineOn) { shown = table(g, { ace }); if (!g.rush) await Promise.race([shown, new Promise(r => setTimeout(r, 1900))]); if (!live(g)) return; }
  g.open = g.odds = null; g.beat.clear(); paint(g, { win: winners, reveal: true }); if (mineOn) S?.markMine(best || (won ? null : []));
  const line = x => `${x.winners.map(p => p ? `<b translate="no">${esc(names(p))}</b>` : "<b>Du</b>").join(" + ")}: <span class="chip-ico"></span><b>${fmt(x.sum)}</b>`;
  // getrennte Töpfe nur nennen, wenn sie verschiedene Gewinner haben
  const same = R.pots.every(x => String(x.winners) === String(R.pots[0].winners));
  set(g.root.querySelector(".pk-msg"), `<span class="pk-won">${(same ? [{ winners: R.pots[0].winners, sum: R.pots.reduce((a, x) => a + x.sum, 0) }] : R.pots).map(line).join("<br>")}</span>`);
  const from = fx.rectOf(g.root.querySelector(".pk-board")); const c = fx.centerRect(from, 60, 40);
  if (g.S) winners.forEach(p => g.S.toss("pot", "s" + p, R.win[p], 620));
  else winners.forEach((p, i) => { const to = fx.rectOf((p ? seatEl(g, p) : g.root.querySelector(".pk-me")).querySelector(".avatar")); for (let k = 0; k < 4; k++) fx.chip(c, to, { ms: 520, delay: 120 + k * 60 + i * 40 }); });
  snd(winners.includes(0) ? "pkwin" : "pkchip");
  if (ace != null && mineOn) aceLine(g, h);
  for (let p = 1; p < h.n; p++) { const av = seatEl(g, p).querySelector(".avatar"); if (winners.includes(p)) fx.react(av, "joy"); else if (R.show && !h.folded[p] && -R.delta[p] >= bb * 20) fx.react(av, "ouch"); }
  const rival = winners.find(p => p) ?? [1, 2, 3, 4].find(p => !h.folded[p]) ?? [1, 2, 3, 4].sort((a, b) => h.put[b] - h.put[a])[0];   // sonst: wer am meisten im Topf hatte
  if (!won) talk(g, rival, "win", .35); else if (ace == null && R.show && !h.folded[rival]) talk(g, rival, "lose", .35);
  if (winners.includes(0) && s.m && R.delta[0] >= pokerTable(s.m).bb * 20) fx.confetti({ n: 60, chips: true });
  g.fast = false;
  // ohne Aufdecken gewonnen: zeigen, womit (oder womit nicht)
  const tease = won && !R.show && !h.folded[0];
  set(g.root.querySelector(".pk-bar"), `${tease ? `<button class="btn ghost" data-show>Karten zeigen</button>` : ""}<button class="btn gold" data-next>Nächste Hand</button>`);
  if (tease) g.root.querySelector("[data-show]").onclick = e => { e.currentTarget.remove(); const a = mine.find(c => c >= 48) ?? null; table(g, { ace: a }).then(() => { if (a != null) aceLine(g, h); }); if (a == null) { const q = showStrength(mine, h.board.slice(0, g.shown)); talk(g, rival, q > .62 ? "strong" : q < .46 ? "bluff" : "soso", 1); for (let p = 1; p < h.n; p++) if (q < .46 && h.put[p] >= bb * 3) fx.react(seatEl(g, p).querySelector(".avatar"), "ouch"); } g.more = true; };
  g.root.querySelector("[data-next]").onclick = () => g.wake?.();
  g.more = false; await pause(g, h.folded[0] ? R.show ? 2400 : 1400 : R.show ? 4200 : tease ? 3400 : 2000);
  if (g.more && live(g)) { g.more = false; await pause(g, 2600); }
}
// Eigene Karten auf den Tisch legen. ace: fliegt zuletzt, mit Schwung – die Runde ist fassungslos.
async function table(g, { ace = null, hot = null } = {}) {
  const h = g.h, S = g.S, hand = g.root.querySelector(".pk-hand");
  g.saidAt = 0; hand.classList.add(S ? "gone" : "shown"); snd("pkdeal");
  if (S) await S.showMine(h.holes[0], { ace, hot }); else await wait2(ace != null ? 500 : 0);
}
function aceLine(g, h) {
  if (!live(g) || g.h !== h) return; const rival = [1, 2, 3, 4].filter(p => !h.folded[p])[0] || 1 + Math.floor(Math.random() * 4);
  snd("pkflip"); g.root.querySelector(".pk-won")?.insertAdjacentHTML("afterbegin", `<b class="pk-ace">Ass im Ärmel!</b>`); talk(g, rival, "ace", .8);
}
const wait2 = ms => new Promise(r => setTimeout(r, fx.dur(ms)));
function clearTable(g, keep) { g.h = null; if (!keep) g.S?.clear(); g.root.querySelector(".pk-hand").classList.remove("gone", "shown"); g.root.querySelectorAll(".pk-board > i").forEach(e => { e._c = null; e.innerHTML = ""; e.className = ""; }); set(g.root.querySelector(".pk-msg"), ""); set(g.root.querySelector(".pk-bar"), ""); }
// Stapel leer: nachkaufen, erst Schulden zahlen, beim Kredithai leihen oder aufstehen – je nachdem, was gerade geht. Das Fenster bleibt, bis
// wirklich wieder Chips am Tisch liegen.
function broke(g) {
  if (P.poker.seat.story) { const sh = modal.open(`<h2>Zweite Chance</h2><p>Dein Stapel ist leer. Einen neuen bekommst du noch, er kostet dich aber einen Stern.</p><div class="row two"><button class="btn ghost" data-up>Aufgeben</button><button class="btn gold" data-re>Neuer Stapel</button></div>`, { center: true, dismiss: false });
    sh.querySelector("[data-up]").onclick = () => { modal.close(); leave(() => redirect("story")); }; sh.querySelector("[data-re]").onclick = () => { if (!rebuy(P)) return; modal.close(); save(); snd("pkchip"); loop(g).catch(e => console.error("Poker", e)); }; return; }
  const s = P.poker.seat, t = pokerTable(s.m), w = P.wallet, debt = debtBlocks(w, t), can = !t.m || canEnter(w, t), pay = payable(w), loan = !can && loanOpen(w) && t.m <= LOAN.maxM && w.chips + LOAN.amount >= t.entry;   // nur, wenn es damit für diesen Tisch reicht
  const text = can ? t.m ? `Für ${fmt(t.entry)} Chips kaufst du dich wieder ein. Dein Guthaben: ${fmt(w.chips)} Chips.` : "Am Übungstisch bekommst du gratis einen neuen Stapel."
    : debt && !loan ? `Erst den Kredithai bezahlen – bis dahin nur Tische bis ×${LOAN.maxM}. Du schuldest ihm ${fmt(w.debt)} Chips, dein Guthaben: ${fmt(w.chips)} Chips.`
    : loan ? `Nichts mehr da? Der Kredithai leiht dir ${fmt(LOAN.amount)} Chips und will ${fmt(LOAN.owe)} zurück.` : `Für diesen Tisch brauchst du ${fmt(t.entry)} Chips. Dein Guthaben: ${fmt(w.chips)} Chips.`;
  const main = can ? `<button class="btn gold" data-re>${t.m ? "Nachkaufen" : "Neuer Stapel"}</button>` : debt && pay && !loan ? `<button class="btn gold" data-pay>${fmt(pay)} Chips zurückzahlen</button>` : loan ? `<button class="btn gold" data-loan>${fmt(LOAN.amount)} Chips leihen</button>` : "";
  const sh = modal.open(`<h2>Dein Stapel ist leer</h2><div class="pk-shark" hidden></div><p>${text}</p><div class="row two"><button class="btn gold" data-up>Aufstehen</button>${main}</div>`, { center: true, dismiss: false });
  if (loan || debt) import("./kasse.js").then(m => { const b = sh.querySelector(".pk-shark"); b.innerHTML = m.sharkSvg(); b.hidden = false; });
  const act = (k, f) => sh.querySelector(`[data-${k}]`)?.addEventListener("click", f), again = () => { save(); snd("pkchip"); broke(g); };
  act("up", () => { modal.close(); leave(() => redirect("poker")); });
  act("re", () => { if (t.m && unokStake()) return; if (!rebuy(P)) return broke(g); modal.close(); save(); snd("pkchip"); loop(g).catch(e => console.error("Poker", e)); });
  act("pay", () => { if (unokStake()) return; if (payDebt(w)) again(); });
  act("loan", () => { if (takeLoan(w)) again(); });
}

// ---------- Pause ----------
// Gegen Bots wartet der Tisch, so lange du willst: Er ist samt laufender Hand gespeichert. „Später weiter“ geht ins Menü, der Platz bleibt.
function pauseMenu(g) {
  const s = P.poker.seat, hub = s.story ? "story" : "poker", t = pokerTable(s.m), stack = g.h && !g.h.done ? g.h.stacks[0] : s.stacks[0], net = stack + (g.h && !g.h.done ? g.h.put[0] : 0) - s.bought;
  const sh = modal.open(`<h2>Pause</h2><p class="hint-s">${PLACES[s.place].name} · ${VARIANTS[s.variant].name} · ${s.story ? "Story" : stakeText(t)} · Hand ${Math.max(1, s.no)} · <b class="${net > 0 ? "pos" : net < 0 ? "neg" : ""}">${net > 0 ? "+" : net < 0 ? "−" : "±"}${fmt(Math.abs(net))}</b></p>
    <div class="ig">${optsHtml("poker")}<div class="ig-go">${s.look ? "" : `<button class="og-sw" data-oglook><span>Optik</span><b class="og-val">${LOOKS[lookNow(s)].name} ›</b></button>`}<button class="btn gold wide" data-n>Weiterspielen</button>
      <button class="btn ghost wide" data-later>Später weiter<small>Tisch, Stapel und Hand bleiben gespeichert</small></button>
      <div class="row two"><button class="btn ghost" data-fair>Fairness</button><button class="btn red" data-leave>Aufstehen</button></div></div></div>`, { center: true, cls: "ingame", onclose: hold(g) });
  bindOpts(sh, k => { if (k === "ambient") g.room?.plain(!P.settings.ambient); if (k === "fourColor") { setFour(P.settings.fourColor); repaint(g); } if (k === "look") { modal.close(); lookSheet(() => pokerTablePage(), { onclose: hold(g) }); } });
  sh.querySelector("[data-n]").onclick = () => modal.close();
  sh.querySelector("[data-later]").onclick = () => { modal.close(); stopPoker(); save(); redirect(hub); };
  sh.querySelector("[data-fair]").onclick = () => { modal.close(); fairSheet(g); };
  sh.querySelector("[data-leave]").onclick = () => { modal.close(); leave(() => redirect(hub)); };
}
// Kartenfarben gewechselt: Karten auf dem Tisch neu zeichnen, ohne den Zug anzufassen
function repaint(g) {
  const h = g.h; if (!h) return; g.S?.recolor(); g.root.querySelectorAll(".pk-cards").forEach(e => { e._h = null; });
  g.root.querySelectorAll(".pk-hand [data-c]").forEach(b => { b.innerHTML = pcard(+b.dataset.c); }); g.root.querySelector(".pk-hand")._h = null;
  g.root.querySelectorAll(".pk-board > i").forEach(e => { if (e._c != null) e.innerHTML = pcard(e._c); });
}

// ---------- Figuren ----------
// Karte einer Figur: nur, was man selbst gesehen hat. Wie sie spielt, steht nirgends – man merkt es.
function foeSheet(name, g = null) {
  const c = castOf(name); if (!c) return; const f = P.poker.foes[name] || { n: 0, v: 0, r: 0, out: 0, by: 0 }, up = f.n ? f.r / f.n : 0;
  const sh = modal.open(`<div class="foe"><span class="avatar">${gaunerSvg(name)}</span><div><h2 translate="no">${esc(name)}</h2><small>${PLACES[c.at].name}</small></div></div><p class="foe-m">${c.motto}</p>
    <p>${f.n < 15 ? `Noch zu früh für ein Urteil (${f.n} ${f.n === 1 ? "Hand" : "Hände"}).` : `Spielt ${Math.round(f.v / f.n * 10)} von 10 Händen mit, erhöht ${up < .06 ? "selten" : up < .15 ? "manchmal" : "oft"}.`}</p>
    <dl class="ka-list"><dt>Von dir ausgenommen</dt><dd>${f.out}×</dd><dt>Hat dich ausgenommen</dt><dd>${f.by}×</dd></dl><button class="btn wide" data-ok>Schließen</button>`, { center: true, onclose: g ? hold(g) : null });
  sh.querySelector("[data-ok]").onclick = () => modal.close();
}
export function pokerBook() {
  topbar();
  const s = screen(`${backLink}<h2>Gaunerbuch</h2><p>Nimm einem Gauner am Pokertisch den letzten Chip ab, dann bekommt sein Bild einen Stempel. Alle acht eines Ortes bringen einen Rahmen für dein Bild. Es zählt nur an Tischen mit Einsatz.</p>
    ${Object.entries(PLACES).map(([k, v]) => { const b = bookOf(P, k); return `<h3 class="bk-h"><span>${v.name}</span><small>${b.n} von ${b.of}</small></h3><div class="book">${castAt(k).map(n => { const o = P.poker.foes[n]?.out || 0; return `<button class="bk ${o ? "done" : ""}" data-n="${esc(n)}"><span class="avatar">${gaunerSvg(n)}</span><b translate="no">${esc(n)}</b>${o ? `<i>Ausgenommen${o > 1 ? ` ${o}×` : ""}</i>` : ""}</button>`; }).join("")}</div>`; }).join("")}`);
  s.querySelector(".back").onclick = () => go("poker");
  s.querySelectorAll("[data-n]").forEach(b => b.onclick = () => foeSheet(b.dataset.n));
}

// ---------- Fairness ----------
function fairSheet(g) {
  const s = P.poker.seat, cur = s.hand, past = [...s.past];
  const sh = modal.open(`<h2>Fairness</h2><p>Der Kartenstapel jeder Hand steht vorher fest. Das zeigt der Fingerabdruck (SHA-256 des geheimen Seeds).</p>
    ${cur ? `<p>Hand ${cur.no} (läuft):</p><div class="hash">${esc(cur.commit)}</div>` : ""}
    ${past.length ? `<h3>Letzte Hände</h3><div class="pk-past">${past.map((x, i) => `<div><span>Hand ${x.no}</span> <b class="${x.after[0] >= x.stacks[0] ? "pos" : "neg"}">${x.after[0] >= x.stacks[0] ? "+" : "−"}${fmt(Math.abs(x.after[0] - x.stacks[0]))}</b><button class="btn ghost small" data-i="${i}">Nachrechnen</button><p hidden></p></div>`).join("")}</div>` : "<p>Nach jeder Hand wird der geheime Seed gezeigt und lässt sich hier nachrechnen.</p>"}
    <button class="btn wide" data-ok style="margin-top:10px">Schließen</button>`, { center: true, onclose: hold(g) });
  sh.querySelector("[data-ok]").onclick = () => modal.close();
  sh.querySelectorAll("[data-i]").forEach(b => b.onclick = async () => { const x = past[+b.dataset.i], r = await verifyHand(s, x), o = b.nextElementSibling;
    o.innerHTML = `${r.commitOk ? "✔" : "✘"} Fingerabdruck passt zum Seed<br>${r.runOk ? "✔" : "✘"} Hand Zug für Zug nachgespielt, gleiches Ergebnis<br><span class="hash">${esc(x.serverSeed)}</span>`; o.hidden = false; b.remove(); });
}
