// Kasse: was du hast, welchen Rang das gibt, und der Kredithai für den Fall, dass nichts mehr da ist.
import { LOAN, loanOpen, takeLoan, payDebt, payable, rankOf, RANKS } from "../engine/economy.js";
import { P, fmt, save } from "./shell.js";
import { tableOf } from "./app.js";
import { play as snd } from "./sound.js";
import * as fx from "./fx.js";
import * as modal from "./modal.js";

const SHARK = `<svg class="ka-shark" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="31" fill="#25384a"/><path d="M10 64c1-16 8-22 22-22s21 6 22 22z" fill="#1b1b22"/><path d="M26 43l6 9 6-9-2 21h-8z" fill="#f4efe2"/><path d="M30.5 49h3l1.6 13h-6.2z" fill="#c8283a"/>
<path d="M13 34C13 20 22 12 32 8c10 4 19 12 19 26 0 8-7 13-19 13S13 42 13 34z" fill="#8fa6b8" stroke="#1a2733" stroke-width="1.4"/><path d="M17 37c3-6 9-8 15-8s12 2 15 8c-2 6-8 9-15 9s-13-3-15-9z" fill="#e8eef2"/>
<path d="M20 37.5q12 5 24 0-2 6-12 6t-12-6z" fill="#5b1420"/><path d="M21 38l2 3 2-2.2 2 3 2-2.6 3 2.8 3-2.8 2 2.6 2-3 2 2.2 2-3" fill="#fff" stroke="#fff" stroke-width=".6" stroke-linejoin="round"/>
<path d="M19 25l9 3M45 25l-9 3" stroke="#1a2733" stroke-width="2.2" stroke-linecap="round"/><circle cx="25" cy="29.5" r="2" fill="#10161c"/><circle cx="39" cy="29.5" r="2" fill="#10161c"/><path d="M14 18c4-9 11-13 18-13s14 4 18 13c-6-2-12-3-18-3s-12 1-18 3z" fill="#14141a"/><path d="M8 19.5c7-4 16-5 24-5s17 1 24 5c-7 1.5-16 2-24 2s-17-.5-24-2z" fill="#14141a"/><path d="M16 15.5q16-4.5 32 0" stroke="#c9973f" stroke-width="2" fill="none"/></svg>`;
export const sharkSvg = () => SHARK;

export function kasse(redraw) {
  const w = P.wallet, r = rankOf(w), lo = r.i ? RANKS[r.i][0] : 0, pct = r.next ? Math.max(0, Math.min(100, (r.worth - lo) / (r.next[0] - lo) * 100)) : 100, pay = payable(w), lend = `<button class="btn gold wide" data-loan>${fmt(LOAN.amount)} Chips leihen</button>`;
  const loan = w.debt ? `<p>Du schuldest ihm noch <b>${fmt(w.debt)} Chips</b>. Von jedem Gewinn behält er ein Viertel. Bis alles bezahlt ist: kein Shop und keine Tische über ×${LOAN.maxM}.</p>${pay ? `<button class="btn gold wide" data-pay>${fmt(pay)} Chips zurückzahlen</button>` : ""}${loanOpen(w) ? `<p>Nichts mehr da? Er leiht dir noch einmal ${fmt(LOAN.amount)} Chips. Dann schuldest du ihm ${fmt(w.debt + LOAN.owe)}.</p>${lend}` : ""}`
    : loanOpen(w) ? `<p>Nichts mehr da? Er leiht dir ${fmt(LOAN.amount)} Chips und will <b>${fmt(LOAN.owe)}</b> zurück: ein Viertel von jedem Gewinn. Bis dahin gibt es keinen Shop und keine Tische über ×${LOAN.maxM}.</p>${lend}`
    : `<p>Er hilft erst, wenn du unter ${LOAN.below} Chips hast – und nicht umsonst.</p>`;
  const sh = modal.open(`<h2>Kasse</h2><div class="ka"><div>
    <div class="ka-rank"><small>Dein Rang</small><b>${r.name}</b><div class="bar"><i style="width:${pct.toFixed(0)}%"></i></div><small>${r.next ? `noch ${fmt(r.next[0] - r.worth)} Chips bis ${r.next[1]}` : "höher geht es nicht"}</small></div>
    <dl class="ka-list"><dt>Guthaben</dt><dd>${fmt(w.chips)}</dd>${w.table ? `<dt>Am Pokertisch</dt><dd>${fmt(w.table)}</dd>` : ""}${w.debt ? `<dt>Schulden</dt><dd class="neg">−${fmt(w.debt)}</dd>` : ""}<dt>Dein Rekord</dt><dd>${fmt(Math.max(w.peak || 0, r.worth))}</dd></dl></div>
    <div class="ka-loan">${SHARK}<div><h3>Kredithai</h3>${loan}</div></div></div>
    <button class="btn wide" data-ok>Schließen</button>`, { center: true });
  sh.querySelector("[data-ok]").onclick = () => modal.close();
  const done = () => { save(); snd("chip", { sub: "gift" }); modal.close(); const c = document.getElementById("chips"); if (c) c.textContent = fmt(w.chips); redraw?.(); };
  sh.querySelector("[data-loan]")?.addEventListener("click", () => { if (takeLoan(w)) done(); });
  sh.querySelector("[data-pay]")?.addEventListener("click", () => {
    // offene UNOK-Partie mit Einsatz: das Guthaben ist dort die Sicherheit (wie beim Kaufen im Shop)
    if (P.running && tableOf(P.running).m || P.onlinePending) { fx.toast("Erst die offene UNOK-Partie beenden – dein Guthaben ist dort der Einsatz.", 3600); return; }
    if (payDebt(w)) done(); });
}
