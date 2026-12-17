// Startseite: Spiel wählen (UNOK oder Poker) – von hier rutscht man ins Menü des Spiels. Chips, Geschenke und Profil gelten für beide.
import { dailyState, claimDaily, loanOpen, LOAN } from "../engine/economy.js";
import { unlocked } from "../engine/progress.js";
import { MODES } from "../engine/modes.js";
import { refreshQuests } from "../engine/quests.js";
import { VARIANTS } from "../engine/poker.js";
import { P, esc, fmt, lvl, ICON, topbar, screen, save } from "./shell.js";
import { questCtx, questSheet, QUEST_SLOTS_DONE } from "./meta.js";
import { cardSvg, LOGO_SVG } from "./cardart.js";
import { STAGES, WORLDS, openTo, doneAll } from "../engine/story.js";
import { pcard } from "./pokerart.js";
import { play as snd } from "./sound.js";
import * as fx from "./fx.js";

export function home() {
  topbar();
  if (refreshQuests(P.quests, questCtx())) save();
  const run = P.running, seat = P.poker.seat, at = STAGES[seat?.story?.no ?? openTo(P.story)], all = doneAll(P.story);
  const s = screen(`<div class="lobby home">
    <div class="games">
      <button class="game g-unok" data-go="lobby"><span class="g-art">${[{ k: "n", c: 0, v: 7 }, { k: "w", c: -1 }, { k: "n", c: 3, v: 2 }].map(c => `<i>${cardSvg({ v: 0, ...c })}</i>`).join("")}</span>
        <span class="g-name">${LOGO_SVG(34)}<b translate="no">UNOK</b></span><small>${run ? `Partie läuft · ${esc(run.tourney ? "Turnier" : MODES[run.mode]?.name)}` : "Allein, online oder mit Freunden"}</small></button>
      <button class="game g-poker" data-go="poker"><span class="g-art">${[51, 46, 41].map(c => `<i>${pcard(c)}</i>`).join("")}</span>
        <span class="g-name"><b>Poker</b></span><small>${seat && !seat.story ? `Dein Tisch wartet · ${fmt(seat.stacks[0])} Chips` : Object.values(VARIANTS).map(v => v.name).join(" · ")}</small></button>
      <button class="game g-story" data-go="story"><img src="assets/poker/story.webp" alt="" width="640" height="400" draggable="false">
        <span class="g-name"><b>Story</b></span><small>${all ? "Fünf Asse" : P.story.stars[0] || seat?.story ? `${WORLDS[at.w].name} · Tisch ${at.i + 1} von 3` : "Fünf Welten, fünf Asse"}</small></button>
    </div>
    ${giftsHtml()}
    <nav class="tiles" aria-label="Bereiche">
      <button class="tile" data-go="shop">${ICON.bag}Shop</button>
      <button class="tile" data-go="sammlung">${ICON.user}Sammlung</button>
      <button class="tile" data-go="trophaeen">${ICON.road}Trophäen</button>
      <button class="tile" data-go="klaenge">${ICON.note}Klänge</button>
      <button class="tile" data-go="einst">${ICON.gearw}Einstellungen</button>
    </nav></div>`, "lobbyscr");
  bindGifts(s, home);
}

// Geschenke (Tagesbonus, Wochenaufgaben) und die Kasse: gleich auf der Startseite und in beiden Spielmenüs
export function giftsHtml() {
  const L = lvl().level, debt = P.wallet.debt, lend = loanOpen(P.wallet), day = dailyState(P.wallet), q = QUEST_SLOTS_DONE(), bonus = day.can && unlocked(L, "daily");
  return `<div class="gifts">
      <button class="gift ${bonus ? "on" : ""}" data-daily aria-label="Tagesbonus">${ICON.gift}<b>Bonus</b>${bonus ? `<i class="dot">+${day.amount}</i>` : ""}</button>
      <button class="gift quest" data-quests aria-label="Wochenaufgaben: ${q} von 3">${ICON.flag}<b>Aufgaben</b><i class="cnt">${q}/3</i></button>
      <button class="gift ${lend ? "on" : ""}" data-kasse aria-label="Kasse">${ICON.coins}<b>Kasse</b>${debt ? `<i class="dot debt">−${fmt(debt)}</i>` : lend ? `<i class="dot">+${LOAN.amount}</i>` : ""}</button>
    </div>`;
}
export function bindGifts(s, redraw) {
  const got = e => { save(); snd("chip", { sub: "gift" }); fx.confetti({ n: 40, chips: true, x: e.clientX, y: e.clientY }); redraw(); };
  s.querySelector("[data-daily]").onclick = e => {
    if (!unlocked(lvl().level, "daily")) { fx.toast("Tagesbonus ab Level 3."); return; }
    if (!claimDaily(P.wallet)) { fx.toast("Heute schon abgeholt."); return; }
    got(e);
  };
  s.querySelector("[data-quests]").onclick = questSheet;
  s.querySelector("[data-kasse]").onclick = () => import("./kasse.js").then(m => m.kasse(redraw));
}
