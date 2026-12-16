// Startseite: Spiel wählen (UNOK oder Poker) – von hier rutscht man ins Menü des Spiels. Chips, Geschenke und Profil gelten für beide.
import { supplyState, claimSupply, dailyState, claimDaily, SUPPLY } from "../engine/economy.js";
import { unlocked } from "../engine/progress.js";
import { MODES } from "../engine/modes.js";
import { refreshQuests } from "../engine/quests.js";
import { VARIANTS } from "../engine/poker.js";
import { P, esc, fmt, lvl, ICON, topbar, screen, save } from "./shell.js";
import { whenText } from "./app.js";
import { questCtx, questSheet, QUEST_SLOTS_DONE } from "./meta.js";
import { cardSvg, LOGO_SVG } from "./cardart.js";
import { pcard } from "./pokerart.js";
import { play as snd } from "./sound.js";
import * as fx from "./fx.js";

export function home() {
  topbar();
  if (refreshQuests(P.quests, questCtx())) save();
  const run = P.running, seat = P.poker.seat;
  const s = screen(`<div class="lobby home">
    <div class="games">
      <button class="game g-unok" data-go="lobby"><span class="g-art">${[{ k: "n", c: 0, v: 7 }, { k: "w", c: -1 }, { k: "n", c: 3, v: 2 }].map(c => `<i>${cardSvg({ v: 0, ...c })}</i>`).join("")}</span>
        <span class="g-name">${LOGO_SVG(34)}<b translate="no">UNOK</b></span><small>${run ? `Partie läuft · ${esc(run.tourney ? "Turnier" : MODES[run.mode]?.name)}` : "Allein, online oder mit Freunden"}</small></button>
      <button class="game g-poker" data-go="poker"><span class="g-art">${[51, 46, 41].map(c => `<i>${pcard(c)}</i>`).join("")}</span>
        <span class="g-name"><b>Poker</b></span><small>${seat ? `Dein Tisch wartet · ${fmt(seat.stacks[0])} Chips` : Object.values(VARIANTS).map(v => v.name).join(" · ")}</small></button>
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

// Geschenke (Tagesbonus, Wochenaufgaben, Nachschub): gleich auf der Startseite und in beiden Spielmenüs
export function giftsHtml() {
  const L = lvl().level, sup = supplyState(P.wallet), day = dailyState(P.wallet), q = QUEST_SLOTS_DONE(), bonus = day.can && unlocked(L, "daily");
  return `<div class="gifts">
      <button class="gift ${bonus ? "on" : ""}" data-daily aria-label="Tagesbonus">${ICON.gift}<b>Bonus</b>${bonus ? `<i class="dot">+${day.amount}</i>` : ""}</button>
      <button class="gift quest" data-quests aria-label="Wochenaufgaben: ${q} von 3">${ICON.flag}<b>Aufgaben</b><i class="cnt">${q}/3</i></button>
      <button class="gift ${sup.eligible ? "on" : ""}" data-supply aria-label="Nachschub">${ICON.coins}<b>Nachschub</b>${sup.eligible ? `<i class="dot">+${SUPPLY.amount}</i>` : ""}</button>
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
  s.querySelector("[data-supply]").onclick = e => {
    const st = supplyState(P.wallet);
    if (!claimSupply(P.wallet)) { fx.toast(P.wallet.chips >= SUPPLY.below ? `Nachschub gibt es unter ${SUPPLY.below} Chips.` : P.wallet.table && !st.eligible && st.left ? "Deine Chips liegen noch am Pokertisch." : "Nachschub wieder " + whenText(st.nextAt) + "."); return; }
    got(e);
  };
}
