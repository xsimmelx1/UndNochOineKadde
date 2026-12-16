// Poker: Menü (#poker) und Tisch (#pokertisch). Regeln in engine/poker.js, Platz und Chips in engine/pokerseat.js.
// Der Raum mit Tisch, Karten und Chips ist 3D (pokerscene.js, Orte in pokerrooms.js); Gesichter, Schilder, eigene Hand und Knöpfe sind
// HTML und liegen auf den Punkten der Szene. Ohne 3D (kein Grafikchip, zu langsam, fk:gl=0) bleibt der flache Tisch in HTML/CSS. Bewegt wird nur, was sich ändert – bist du dran, läuft nichts im Hintergrund (kein Takt, keine Schleife).
import { VARIANTS, legal, viewOf, potOf, handValue, handText, bestFive, CATS, cardName } from "../engine/poker.js";
import { botMove } from "../engine/pokerbots.js";
import { POKER_TABLES, PLACES, pokerTable, canSit, sitDown, rebuy, dealHand, openHand, play as playMove, standUp, verifyHand } from "../engine/pokerseat.js";
import { randomHex, commitment } from "../engine/rng.js";
import { debtBlocks, LOAN } from "../engine/economy.js";
import { P, esc, fmt, lvl, ICON, topbar, screen, save, myFace, frameCls, bindGo, backLink } from "./shell.js";
import { go, redirect, tableOf } from "./app.js";
import { giftsHtml, bindGifts } from "./home.js";
import { gaunerSvg, crew, quip } from "./gauner.js";
import { glWanted } from "./tablegl.js";
import { lsGet } from "./store.js";
import { BACK_SVG } from "./cardart.js";
import { pcard } from "./pokerart.js";
import { play as snd } from "./sound.js";
import * as fx from "./fx.js";
import * as modal from "./modal.js";

const VT = { holdem: "2 eigene, 5 offene Karten", draw: "5 Karten, einmal tauschen" };
// Läuft bei UNOK noch eine Partie mit Einsatz, ist das Guthaben dort die Sicherheit: so lange keine Chips an den Pokertisch holen
const unokStake = () => { if (!(P.running && tableOf(P.running).m || P.onlinePending)) return false; fx.toast("Erst die offene UNOK-Partie beenden – dein Guthaben ist dort der Einsatz.", 3600); return true; };
const PT = { hof: "Feuertonne, Regenrinne, kleine Einsätze", keller: "Rauch, Tresor und ein klemmendes Schloss", casino: "Kronleuchter, Samt und große Scheine" };
// Schauplatz im Menü schon bauen, sobald Ruhe ist – dann steht der Tisch beim Hinsetzen sofort da
let preT = 0;
const prebuild = place => { clearTimeout(preT); if (!glWanted()) return; preT = setTimeout(() => { if (document.querySelector(".pkmenu")) import("./pokerscene.js").then(m => m.prebuildPoker(place)).catch(() => { }); }, 900); };
const stakeText = t => t.m ? `×${t.m}` : "Übung";

// ---------- Menü ----------
export function pokerMenu() {
  topbar();
  const L = lvl().level, seat = P.poker.seat, sel = { ...P.poker.last };
  const s = screen(`<div class="lobby lb2 pkmenu">
    ${seat ? `<button class="hero resume" data-go="pokertisch"><b>Dein Tisch wartet</b><small>${PLACES[seat.place].name} · ${VARIANTS[seat.variant].name} · ${stakeText(pokerTable(seat.m))} · ${fmt(seat.stacks[0])} Chips am Tisch</small></button>` : ""}
    <div class="places" role="radiogroup" aria-label="Ort">${Object.entries(PLACES).map(([k, v]) => `<button class="place p-${k}" data-place="${k}" role="radio"><img src="assets/poker/${k}.webp" alt="" width="480" height="300" draggable="false"><span><b>${v.name}</b><small>${v.tables.filter(m => m).map(m => `×${m}`).join(" · ")}</small></span></button>`).join("")}</div>
    <section class="playbox" aria-live="polite"></section>
    ${giftsHtml()}
    <nav class="tiles" aria-label="Bereiche">
      <button class="tile" data-go="pokerregeln">${ICON.book}Regeln</button>
      <button class="tile" data-stats>${ICON.cup}Statistik</button>
      <button class="tile" data-go="shop">${ICON.bag}Shop</button>
      <button class="tile" data-go="profil">${ICON.user}Profil</button>
      <button class="tile" data-go="klaenge">${ICON.note}Klänge</button>
    </nav></div>`, "lobbyscr");
  const box = s.querySelector(".playbox"), ok = t => canSit(P, t, L);
  const draw = () => {
    const list = PLACES[sel.place].tables.map(pokerTable), t = list.find(x => x.m === sel.m && ok(x)) || [...list].reverse().find(x => x.m <= sel.m && ok(x)) || list[0], o = P.poker.out;
    s.querySelectorAll("[data-place]").forEach(b => { const on = b.dataset.place === sel.place; b.classList.toggle("pick", on); b.setAttribute("aria-checked", String(on)); });
    box.innerHTML = `<div class="pb-head"><b>${PLACES[sel.place].name}</b><small>${PT[sel.place]}</small></div>
      <div class="pk-var" role="radiogroup" aria-label="Spielart">${Object.entries(VARIANTS).map(([k, v]) => `<button class="${k === sel.variant ? "pick" : ""}" data-v="${k}" role="radio" aria-checked="${k === sel.variant}"><b>${v.name}</b><small>${VT[k]}</small></button>`).join("")}</div>
      ${seat ? `<button class="btn green big play" data-go="pokertisch">Weiterspielen</button><button class="btn ghost small" data-up>Aufstehen</button>` : `
      <div class="stakes pkst" role="radiogroup" aria-label="Einsatz">${list.map(x => `<button class="stake ${x === t ? "sel" : ""} ${ok(x) ? "" : "locked"}" role="radio" aria-checked="${x === t}" data-m="${x.m}"><b>${stakeText(x)}</b><small>${L < x.level ? `Level ${x.level}` : x.m ? fmt(x.entry) : "gratis"}</small></button>`).join("")}</div>
      <p class="pk-fact">${t.m ? `Einkauf ${fmt(t.entry)} Chips` : "Übungs-Chips, ohne Einsatz"} · Blinds ${fmt(t.sb)} / ${fmt(t.bb)}</p>
      <button class="btn green big play" data-sit>Hinsetzen</button>
      ${o && o.hands ? `<p class="pk-fact">Zuletzt: ${fmt(o.hands)} ${o.hands === 1 ? "Hand" : "Hände"}, <b class="${o.net >= 0 ? "pos" : "neg"}">${o.net >= 0 ? "+" : "−"}${fmt(Math.abs(o.net))}</b>${o.m ? "" : " (Übung)"}${o.repaid ? ` · ${fmt(o.repaid)} an den Kredithai` : ""}</p>` : ""}`}`;
    bindGo(box); prebuild(sel.place);
    box.querySelectorAll("[data-v]").forEach(b => b.onclick = () => { if (seat && seat.variant !== b.dataset.v) { fx.toast("Erst am offenen Tisch aufstehen."); return; } sel.variant = b.dataset.v; draw(); });
    box.querySelectorAll("[data-m]").forEach(b => b.onclick = () => { const x = pokerTable(+b.dataset.m);
      if (!ok(x)) { fx.shake(b); fx.toast(L < x.level ? `×${x.m} ab Level ${x.level}.` : debtBlocks(P.wallet, x) ? `Erst den Kredithai bezahlen – bis dahin nur bis ×${LOAN.maxM}.` : `×${x.m} braucht ${fmt(x.entry)} Chips.`); return; } sel.m = x.m; draw(); });
    box.querySelector("[data-up]")?.addEventListener("click", () => leave(() => pokerMenu()));
    box.querySelector("[data-sit]")?.addEventListener("click", () => {
      if (t.m && unokStake()) return;
      if (sitDown(P, sel.variant, t.m, crew(sel.place), Math.random, sel.place)) { save(); snd("pkchip"); go("pokertisch"); } else pokerMenu();
    });
  };
  s.querySelectorAll("[data-place]").forEach(b => b.onclick = () => { if (seat && seat.place !== b.dataset.place) { fx.toast("Erst am offenen Tisch aufstehen."); return; } sel.place = b.dataset.place; snd("click"); draw(); });
  if (seat) Object.assign(sel, { variant: seat.variant, place: seat.place });
  draw(); bindGifts(s, pokerMenu);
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
    <table class="t"><tr><th>Tisch</th><th class="r">Einkauf</th><th class="r">Blinds</th><th class="r">Level</th></tr>${POKER_TABLES.map(t => `<tr><td>${stakeText(t)}</td><td class="r">${t.m ? fmt(t.entry) : "gratis"}</td><td class="r">${fmt(t.sb)} / ${fmt(t.bb)}</td><td class="r">${t.level}</td></tr>`).join("")}</table>
    <h3>Bots und Fairness</h3><p>Die Bots sehen nur ihre eigenen Karten und das, was offen liegt. Sie schätzen ihre Gewinnchance und entscheiden danach; manche spielen lockerer, manche bluffen öfter. An höheren Tischen sitzen stärkere Bots. Was sie sagen, ist nur Gerede und verrät nichts über ihre Karten.</p>
    <p>Das „Ass im Ärmel“ ist Show: Gewinnst du mit einem eigenen Ass, kommt es beim Aufdecken zuletzt. Die Karten selbst ändert niemand – das kannst du nachrechnen.</p>
    <p>Vor jeder Hand steht der Fingerabdruck des geheimen Seeds fest. Nach der Hand wird der Seed gezeigt, und du kannst die letzten 12 Hände am Tisch nachrechnen (Schild-Symbol).</p>`);
  s.querySelector(".back").onclick = () => go("poker");
}

// ---------- Tisch ----------
let G = null;                                                        // { h, root, bets, shown, fast, wake, fair, sel, raise, S: 3D-Szene oder null }
export function stopPoker() { if (!G) return; const g = G; G = null; clearTimeout(g.timer); g.wake?.(null); g.S?.dispose(); g.late?.dispose(); g.S = g.late = null; }
const live = g => G === g;
// Solange ein Fenster offen ist (Aufstehen?, Fairness, Reihenfolge), wartet der Tisch – sonst liefe dahinter schon die nächste Hand
const hold = g => { let done; g.hold = new Promise(r => { done = r; }); return () => { g.hold = null; done(); }; };
// Pause, die sich durch Antippen oder Verlassen sofort beenden lässt
const pause = async (g, ms) => { await wait(g, ms); while (live(g) && g.hold) await g.hold; };
const wait = (g, ms) => new Promise(res => { if (!live(g)) return res(); const end = () => { clearTimeout(g.timer); g.wake = null; res(); }; g.wake = end; g.timer = setTimeout(end, fx.pace(g.fast ? ms * .4 : ms)); });
const seatEl = (g, p) => g.root.querySelector(`[data-p="${p}"]`);
const set = (el, html) => { if (el && el._h !== html) { el._h = html; el.innerHTML = html; } };
const coins = n => `<span class="chip-ico"></span><b>${fmt(n)}</b>`;

export function pokerTablePage() {
  const s = P.poker.seat; if (!s) return redirect("poker");
  topbar("none");
  const t = pokerTable(s.m), V = VARIANTS[s.variant];
  const root = screen(`<div class="pk ${s.variant} at-${s.place}"><div class="pk-gl"></div><div class="pk-felt"></div>
    <div class="pk-top"><button class="icon-btn" data-leave aria-label="Aufstehen"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button>
      <span class="pk-info"><b>${V.name}</b><small>${PLACES[s.place].name} · ${t.m ? `×${t.m}` : "Übung"} · Blinds ${fmt(t.sb)} / ${fmt(t.bb)}</small></span><span class="grow"></span>
      <button class="icon-btn" data-ranks aria-label="Reihenfolge der Hände">${ICON.book}</button><button class="icon-btn" data-fair aria-label="Fairness">${ICON.shield}</button></div>
    <div class="pk-mid"><div class="pk-pot" aria-live="off"></div><div class="pk-board">${s.variant === "holdem" ? "<i></i>".repeat(5) : ""}</div><div class="pk-msg" aria-live="polite"></div></div>
    ${[1, 2, 3, 4].map(p => `<div class="pk-seat s${p}" data-p="${p}"><div class="pk-cards"></div><span class="avatar">${gaunerSvg(s.names[p])}</span><span class="pk-plate"><b translate="no">${esc(s.names[p])}</b><span class="pk-stack"></span></span><span class="pk-act"></span></div>`).join("")}
    ${[0, 1, 2, 3, 4].map(p => `<div class="pk-bet b${p}" data-b="${p}"></div>`).join("")}<span class="pk-dealer" translate="no">D</span>
    <div class="pk-me" data-p="0"><span class="avatar ${frameCls()}">${myFace()}</span><span class="pk-plate"><b translate="no">${esc(P.name)}</b><span class="pk-stack"></span></span><span class="pk-act"></span></div>
    <div class="pk-hand"></div><div class="pk-val"></div><div class="pk-raise" hidden></div><div class="pk-bar"></div></div>`, "full").firstElementChild;
  const g = G = { root, h: null, bets: [0, 0, 0, 0, 0], shown: 0, fast: false, sel: new Set(), wake: null, timer: 0, fair: null };
  root.querySelector("[data-leave]").onclick = () => leave(() => redirect("poker"));
  root.querySelector("[data-ranks]").onclick = () => modal.open(`<h2>Reihenfolge der Hände</h2>${ranksHtml()}<button class="btn wide" data-ok>Schließen</button>`, { cls: "wide", onclose: hold(g) }).querySelector("[data-ok]").onclick = () => modal.close();
  root.querySelector("[data-fair]").onclick = () => fairSheet(g);
  root.addEventListener("click", e => { if (!e.target.closest("button") && g.wake && g.h?.turn !== 0) g.wake(); });   // Tipp auf den Tisch: nicht warten
  enter(g).catch(e => console.error("Poker", e));
}

// ---------- 3D-Tisch ----------
// Erst die Szene, dann die Karten. Ist sie nach 7 s nicht da, geht es flach los und sie kommt zwischen zwei Händen dazu.
async function enter(g) {
  const s = P.poker.seat; let p = null;
  if (glWanted()) {
    g.root.insertAdjacentHTML("beforeend", `<div class="pk-veil"><span class="avatar">${gaunerSvg(s.names[2])}</span><b>Tisch wird gedeckt …</b></div>`);
    p = import("./pokerscene.js").then(m => m.createPoker(g.root.querySelector(".pk-gl"), { place: s.place, onSlow: lsGet("fk:gl") === "1" ? null : () => flat(g), onResize: () => place3(g) }))
      .then(S => { if (!live(g)) S.dispose(); else if (g.gone) g.late = S; else use(g, S); }, e => console.error("Poker 3D", e));
    await Promise.race([p, new Promise(r => setTimeout(r, 7000))]); g.gone = true;
    const v = g.root.querySelector(".pk-veil"); if (v) { v.classList.add("off"); setTimeout(() => v.remove(), 350); }
  }
  if (live(g)) await loop(g);
}
function use(g, S) { g.S = S; g.late = null; const s = P.poker.seat; S.setUp(s.variant, pokerTable(s.m).sb); g.root.classList.add("gl3"); place3(g); if (lsGet("fk:test") === "1") window.__pk3 = S; }
// zu langsam: zurück zum flachen Tisch, mitten in der Hand ohne Verlust
function flat(g) { if (!live(g) || !g.S) return; const S = g.S; g.S = null; S.dispose(true); g.root.classList.remove("gl3"); g.root.querySelectorAll("[style]").forEach(e => { if (e.matches(".pk-seat,.pk-bet,.pk-mid,.pk-msg,.pk-pot")) e.removeAttribute("style"); }); paint(g); }
// HTML-Teile auf die Punkte der Szene legen (nur beim Aufbau und wenn sich die Fläche ändert)
function place3(g) {
  const S = g.S; if (!S || !live(g)) return; const R = g.root, W = R.clientWidth, put = (el, q) => { el.style.left = q.x.toFixed(1) + "px"; el.style.top = q.y.toFixed(1) + "px"; };
  for (let p = 1; p < 5; p++) { const q = S.at("seat", p), el = seatEl(g, p), av = el.querySelector(".avatar").offsetWidth, m = Math.max(av * .56, el.querySelector(".pk-plate").offsetWidth / 2 + 4); el.style.setProperty("--x", Math.min(W - m, Math.max(m, q.x)).toFixed(1) + "px"); el.style.setProperty("--y", Math.max(av * .62, q.y).toFixed(1) + "px"); }
  for (let p = 0; p < 5; p++) put(R.querySelector(`[data-b="${p}"]`), S.at("bet", p));
  put(R.querySelector(".pk-pot"), S.at("pot")); const m = R.querySelector(".pk-msg"), w = S.at("won"); put(m, S.at("msg")); m.style.setProperty("--wx", w.x.toFixed(1) + "px"); m.style.setProperty("--wy", w.y.toFixed(1) + "px");
}
// Stand in die Szene übernehmen (am Ende von paint)
function sync3(g, stacks, { open, hold, dealing, win, hots, still }) {
  const S = g.S; if (!S) return; const h = g.h, inBets = g.bets.reduce((a, b) => a + b, 0);
  S.piles(stacks, g.bets, h && !win ? Math.max(0, potOf(h) - inBets) : 0); S.dealer(h ? h.button : P.poker.seat.button);
  if (!dealing) for (let p = 1; p < 5; p++) S.hole(p, h?.holes[p] || null, { out: !!h?.folded[p], show: open[p], hot: win && open[p] ? (win.includes(p) ? bestFive([...h.holes[p], ...h.board]) : []) : null });
  S.board(h ? h.board.slice(0, g.shown) : [], hots, still);
  S.mood(h && !win && !h.done && h.allin.some((x, p) => x && !h.folded[p]) ? "allin" : null);
}
// Sprüche der Runde: selten, kurz und ohne Hinweis auf Karten (aus mit „Sprüche & Emojis“ in den Einstellungen)
function talk(g, p, what, chance = .14) {
  if (!p || P.settings.chat === false || Math.random() > chance || performance.now() - (g.saidAt || 0) < 4500) return;
  const t = quip(P.poker.seat.place, what); if (!t) return; g.saidAt = performance.now(); fx.bubble(t, fx.rectOf(seatEl(g, p).querySelector(".avatar")), "pkb", 1900);
}

// Aufstehen – mitten in der Hand erst nachfragen (nur wenn schon etwas im Topf liegt)
function leave(after) {
  const g = G, h = g?.h || openHand(P), run = P.poker.seat?.hand && h && !h.done, stake = run ? h.put[0] : 0;
  // immer die Hand, die jetzt läuft (nicht die vom Öffnen des Fensters)
  const out = () => { const now = G?.h && !G.h.done ? G.h : undefined; stopPoker(); standUp(P, now); save(); after(); };
  if (!run || h.folded[0] || !stake) return out();
  const sh = modal.open(`<h2>Aufstehen?</h2><p>${h.allin[0] ? "Du hast schon alles gesetzt. Die Hand wird ohne dich zu Ende gespielt, und du bekommst, was du gewinnst." : `Du passt damit. Die ${fmt(stake)} Chips, die du in dieser Hand gesetzt hast, bleiben im Topf.`}</p>
    <div class="row"><button class="btn red" style="flex:1" data-y>Aufstehen</button><button class="btn gold" style="flex:1" data-n>Weiterspielen</button></div>`, { center: true, onclose: g ? hold(g) : null });
  sh.querySelector("[data-n]").onclick = () => modal.close();
  sh.querySelector("[data-y]").onclick = () => { modal.close(); out(); };
}

async function loop(g) {
  g.h = openHand(P);
  if (g.h) { for (const p of g.bets.keys()) g.bets[p] = g.h.bets[p]; g.shown = g.h.board.length; paint(g, { still: true }); }
  while (live(g)) {
    if (!g.h) { if (P.poker.seat.stacks[0] <= 0) { paint(g); return broke(g); } if (!await deal(g)) return; }
    while (live(g) && !g.h.done) {
      const h = g.h, p = h.turn; let a;
      paint(g);
      if (p === 0) { a = await myTurn(g); if (!live(g) || !a) return; }
      else { const v = viewOf(h, p); await pause(g, h.drawing ? 450 : 520 + Math.random() * 480); if (!live(g)) return; a = botMove(v, P.poker.seat.styles[p]); }
      await step(g, p, a);
    }
    if (!live(g)) return;
    await finish(g);
    if (!live(g)) return;
    g.h = null;
  }
}

async function deal(g) {
  const s = P.poker.seat;
  g.fast = false; g.sel.clear(); g.shown = 0; g.bets.fill(0); clearTable(g);
  const serverSeed = randomHex(32); g.fair = { serverSeed, commit: await commitment(serverSeed) };
  const h = await dealHand(P, g.fair, P.settings.playerSeed || randomHex(8)); if (!live(g) || !h) return false;
  if (g.late) use(g, g.late);                                        // Szene war beim Start noch nicht fertig: jetzt, zwischen zwei Händen
  g.h = h; save();
  for (const p of g.bets.keys()) g.bets[p] = h.bets[p];
  paint(g, { dealing: true }); snd("pkdeal");
  // Karten kommen reihum vom Geber: nur eine kurze, gestaffelte Bewegung je Karte
  const from = g.root.querySelector(".pk-pot").getBoundingClientRect(), els = [], order = []; const n = h.holes[0].length;
  for (let r = 0; r < n; r++) for (let i = 1; i <= h.n; i++) { const p = (h.button + i) % h.n, el = (p ? seatEl(g, p).querySelector(".pk-cards") : g.root.querySelector(".pk-hand")).children[r]; order.push([p, r]); if (el) els.push(el); }
  if (!fx.reduced()) { const rects = els.map(e => e.getBoundingClientRect());
    els.forEach((el, i) => { const r = rects[i]; el.animate([{ transform: `translate(${from.left + from.width / 2 - r.left - r.width / 2}px, ${from.top - r.top}px) scale(.6) rotate(-40deg)`, opacity: 0 }, { opacity: 1, offset: .25 }, { transform: "none", opacity: 1 }], { duration: fx.dur(300), delay: fx.dur(i * 55), easing: "cubic-bezier(.2,.7,.3,1)", fill: "backwards" }); }); }
  if (g.S) { const S = g.S, quick = fx.reduced(); h.bets.forEach((n, p) => { if (n) S.toss("s" + p, "b" + p, n); }); S.deal(order, n, quick ? 0 : fx.dur(55), quick ? 1 : fx.dur(320)); S.preload([...h.holes.flat()], () => live(g) && g.S === S); }
  await pause(g, els.length * 55 + 320);
  return live(g);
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
  const S = g.S; if (S && p && L?.t === "draw" && L.n) S.swap(p, L.n);
  paint(g, { hold: over, actor: p });
  if (S && add) S.toss("s" + p, "b" + p, add);
  talk(g, p, L?.allin ? "allin" : L?.t === "bet" ? "raise" : L?.t, L?.allin ? .6 : .14);
  if (p === 0 && L?.t === "draw" && L.n) { [...g.root.querySelector(".pk-hand").children].forEach((el, i) => { if (a.ids && g.old?.[i] !== h.holes[0][i]) el.animate?.([{ transform: "translateY(-60%) scale(.8)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: fx.dur(260), delay: fx.dur(i * 50), fill: "backwards", easing: "ease-out" }); }); }
  if (!over) return pause(g, p === 0 ? 120 : 160);
  await pause(g, 480); if (!live(g)) return;
  await gather(g);
  // offene Karten nacheinander (bei All-in laufen alle restlichen Runden durch, dann liegen die Hände schon offen)
  const runout = h.board.length - g.shown > (g.shown ? 1 : 3) || h.done && h.board.length > g.shown;
  if (runout && h.result?.show) { paint(g, { reveal: true }); await pause(g, 700); }
  while (live(g) && g.shown < h.board.length) {
    g.shown = g.shown ? g.shown + 1 : 3; snd("pkflip"); paint(g, { reveal: runout && h.result?.show, hold: true });
    await pause(g, runout ? 900 : 380);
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
    const txt = win && p && h.result.values[p] != null ? handText(h.result.values[p]) : round && !win ? actText(L, h, p) : "";
    set(el.querySelector(".pk-act"), txt ? `<span class="${L?.t || ""}${win && h.result.values[p] != null ? " val" : ""}">${txt}</span>` : "");
    set(root.querySelector(`[data-b="${p}"]`), g.bets[p] ? coins(g.bets[p]) : "");
    if (p) { const open = (reveal || win) && h?.result?.show && !out; opened[p] = !!open;
      const hot = win && open && win.includes(p) ? bestFive([...h.holes[p], ...h.board]) : null;
      set(el.querySelector(".pk-cards"), h && !out ? h.holes[p].map(c => `<span class="${open ? "o" : ""}${hot ? hot.includes(c) ? " hot" : " dim" : ""}">${open ? pcard(c) : BACK_SVG}</span>`).join("") : "");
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
  if (!h || h.turn !== 0 || hold || h.done || dealing) { set(root.querySelector(".pk-bar"), ""); root.querySelector(".pk-raise").hidden = true; }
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
  const pre = [["Minimum", L.minTo], ["½ Topf", of(.5)], ["Topf", of(1)], ["All-in", L.maxTo]];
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
  paint(g, { win: winners, reveal: true });
  const line = x => `${x.winners.map(p => p ? `<b translate="no">${esc(names(p))}</b>` : "<b>Du</b>").join(" + ")}: <span class="chip-ico"></span><b>${fmt(x.sum)}</b>`;
  // getrennte Töpfe nur nennen, wenn sie verschiedene Gewinner haben
  const same = R.pots.every(x => String(x.winners) === String(R.pots[0].winners));
  set(g.root.querySelector(".pk-msg"), `<span class="pk-won">${(same ? [{ winners: R.pots[0].winners, sum: R.pots.reduce((a, x) => a + x.sum, 0) }] : R.pots).map(line).join("<br>")}</span>`);
  const from = fx.rectOf(g.root.querySelector(".pk-board")); const c = fx.centerRect(from, 60, 40), S = g.S;
  if (S) { winners.forEach(p => S.toss("pot", "s" + p, R.win[p], 620)); if (R.show && !h.folded[0]) table(g, { ace, hot: best || (won ? null : []) }); }
  else winners.forEach((p, i) => { const to = fx.rectOf((p ? seatEl(g, p) : g.root.querySelector(".pk-me")).querySelector(".avatar")); for (let k = 0; k < 4; k++) fx.chip(c, to, { ms: 520, delay: 120 + k * 60 + i * 40 }); });
  snd(winners.includes(0) ? "pkwin" : "pkchip");
  const rival = winners.find(p => p) ?? [1, 2, 3, 4].find(p => !h.folded[p]) ?? 1 + Math.floor(Math.random() * 4);
  if (!won) talk(g, rival, "win", .35); else if (ace == null) talk(g, rival, "lose", R.show ? .35 : .12);
  if (winners.includes(0) && s.m && R.delta[0] >= pokerTable(s.m).bb * 20) fx.confetti({ n: 60, chips: true });
  g.fast = false;
  // ohne Aufdecken gewonnen: zeigen, womit (oder womit nicht)
  const tease = won && !R.show && !h.folded[0];
  set(g.root.querySelector(".pk-bar"), `${tease ? `<button class="btn ghost" data-show>Karten zeigen</button>` : ""}<button class="btn gold" data-next>Nächste Hand</button>`);
  if (tease) g.root.querySelector("[data-show]").onclick = e => { e.currentTarget.remove(); const a = mine.find(c => c >= 48) ?? null; table(g, { ace: a }); if (a == null) talk(g, rival, "show", 1); g.more = true; };
  g.root.querySelector("[data-next]").onclick = () => g.wake?.();
  g.more = false; await pause(g, (R.show ? 5200 : tease ? 3400 : 2400) + (ace != null ? 900 : 0));
  if (g.more && live(g)) { g.more = false; await pause(g, 2600); }
}
// Eigene Karten auf den Tisch legen. ace: fliegt zuletzt, mit Schwung – die Runde ist fassungslos.
async function table(g, { ace = null, hot = null } = {}) {
  const h = g.h, S = g.S, hand = g.root.querySelector(".pk-hand"), rival = [1, 2, 3, 4].filter(p => !h.folded[p])[0] || 1 + Math.floor(Math.random() * 4);
  g.saidAt = 0; hand.classList.add(S ? "gone" : "shown"); snd("pkdeal");
  if (S) await S.showMine(h.holes[0], { ace, hot }); else await wait2(ace != null ? 500 : 0);
  if (!live(g) || g.h !== h || ace == null) return;
  snd("pkflip"); g.root.querySelector(".pk-won")?.insertAdjacentHTML("afterbegin", `<b class="pk-ace">Ass im Ärmel!</b>`); talk(g, rival, "ace", .8);
}
const wait2 = ms => new Promise(r => setTimeout(r, fx.dur(ms)));
function clearTable(g) { g.h = null; g.S?.clear(); g.root.querySelector(".pk-hand").classList.remove("gone", "shown"); g.root.querySelectorAll(".pk-board > i").forEach(e => { e._c = null; e.innerHTML = ""; e.className = ""; }); set(g.root.querySelector(".pk-msg"), ""); set(g.root.querySelector(".pk-bar"), ""); }
function broke(g) {
  const s = P.poker.seat, t = pokerTable(s.m), can = !t.m || P.wallet.chips >= t.entry;
  const sh = modal.open(`<h2>Dein Stapel ist leer</h2><p>${can ? t.m ? `Für ${fmt(t.entry)} Chips kaufst du dich wieder ein. Dein Guthaben: ${fmt(P.wallet.chips)} Chips.` : "Am Übungstisch bekommst du gratis einen neuen Stapel." : `Für diesen Tisch brauchst du ${fmt(t.entry)} Chips. Dein Guthaben: ${fmt(P.wallet.chips)} Chips.`}</p>
    <div class="row"><button class="btn ${can ? "ghost" : "gold"}" style="flex:1" data-up>Aufstehen</button>${can ? `<button class="btn gold" style="flex:1" data-re>${t.m ? "Nachkaufen" : "Neuer Stapel"}</button>` : ""}</div>`, { center: true, dismiss: false });
  sh.querySelector("[data-up]").onclick = () => { modal.close(); leave(() => redirect("poker")); };
  sh.querySelector("[data-re]")?.addEventListener("click", () => { if (t.m && unokStake()) return; modal.close(); if (rebuy(P)) { save(); snd("pkchip"); loop(g).catch(e => console.error("Poker", e)); } });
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
