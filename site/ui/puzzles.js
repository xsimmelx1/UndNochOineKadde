// Rätsel „Letzter Zug“: Übersicht und Rätsel-Ansicht.
import { checkAchievements } from "../engine/progress.js";
import { PUZZLES, CHAPTERS, buildPuzzle, puzzleAct, hint as puzzleHint } from "../engine/puzzle.js";
import { KIND_NAMES, COLOR_NAMES, isWild } from "../engine/cards.js";
import { cardSvg, PAL, shapeSvg } from "./cardart.js";
import { unlockedSet, newlyUnlocked, KIND_NAMES as COS_NAMES } from "../engine/cosmetics.js";
import * as fx from "./fx.js";
import * as modal from "./modal.js";
import { faceSvg } from "./avatar.js";
import { play as snd } from "./sound.js";
import { P, $, esc, topbar, screen, backLink, save } from "./shell.js";
import { go, redirect } from "./app.js";
import { questEvent } from "./meta.js";
// ---------- Rätsel „Letzter Zug“ ----------
export const PZ_NAMES = ["Ada", "Bo"];
export const chapterOpen = i => i === 0 || CHAPTERS[i - 1].list.filter((_, j) => P.puzzles.solved[`${CHAPTERS[i - 1].key}-${j + 1}`]).length >= 3;
export function puzzleList() {
  topbar();
  const solved = PUZZLES.filter(p => P.puzzles.solved[p.id]).length;
  const s = screen(`${backLink}<h2>Rätsel: Letzter Zug</h2>
    <p>Lege <b>alle Karten in einem einzigen Zug</b> ab – mit den echten Spielregeln. Jedes Rätsel ist geprüft lösbar. ${solved} von ${PUZZLES.length} gelöst · ★ = ohne Tipp.</p>
    ${CHAPTERS.map((ch, i) => { const open = chapterOpen(i), n = ch.list.filter((_, j) => P.puzzles.solved[`${ch.key}-${j + 1}`]).length;
      return `<h3>${i + 1}. ${ch.name} <small>${n}/${ch.list.length}</small></h3><p class="hint-s">${open ? ch.help : `Öffnet sich, wenn du 3 Rätsel aus „${CHAPTERS[i - 1].name}“ gelöst hast.`}</p>
      <div class="pz-grid">${ch.list.map((_, j) => { const id = `${ch.key}-${j + 1}`, r = P.puzzles.solved[id];
        return `<button class="pz-btn ${r ? "done" : ""}" data-pz="${id}" ${open ? "" : "disabled"} aria-label="Rätsel ${j + 1}${r ? ", gelöst" : ""}"><b>${j + 1}</b><small>${r ? (r.hint ? "✓" : "★") : ""}</small></button>`; }).join("")}</div>`; }).join("")}`);
  s.querySelectorAll("[data-pz]").forEach(b => b.onclick = () => go("raetsel-" + b.dataset.pz));
}
export let PZ = null;                                            // { id, path, st, msg, hinted, hintId }
export function puzzleView(id) {
  const pz = PUZZLES.find(p => p.id === id), ci = CHAPTERS.findIndex(c => c.key === pz?.ch);
  if (!pz || !chapterOpen(ci)) return redirect("raetsel");
  topbar();
  if (!PZ || PZ.id !== id) PZ = { id, path: [], st: "go", msg: "", hinted: false, hintId: null };
  const s = buildPuzzle(pz); let last = { st: "go" };
  for (const a of PZ.path) last = puzzleAct(s, a);
  const ch = CHAPTERS[ci], top = s.cards[s.discard.at(-1)], col = s.color;
  const hand = [...s.hands[0]].sort((a, b) => { const x = s.cards[a], y = s.cards[b]; return (x.c < 0 ? 9 : x.c) - (y.c < 0 ? 9 : y.c) || x.k.localeCompare(y.k) || (x.v ?? 0) - (y.v ?? 0); });
  const over = PZ.st !== "go", next = PUZZLES[PUZZLES.indexOf(pz) + 1];
  const scr = screen(`<div class="pz">
    <div class="pz-top"><button class="back" data-go="raetsel">‹ Rätsel</button><b>${ch.name} ${pz.no}/${ch.list.length}</b><small>${esc(ch.help)}</small></div>
    <div class="pz-mid">
      <div class="pz-opp">${s.hands.slice(1).map((h, i) => `<div class="pz-o"><span class="avatar sm">${faceSvg(PZ_NAMES[i])}</span><b>${PZ_NAMES[i]}</b><small>${h.length} Karten</small></div>`).join("")}</div>
      <div class="pz-pile"><div class="c">${cardSvg(top)}</div><span class="pz-col" style="background:linear-gradient(145deg,${PAL[col].a},${PAL[col].b})"><svg viewBox="-12 -12 24 24">${shapeSvg(col, 9, 'fill="#fff"')}</svg>${COLOR_NAMES[col]}</span></div>
      <div class="pz-side"><p class="pz-msg ${PZ.st}" aria-live="polite">${PZ.msg || `Du bist dran. Noch ${hand.length} Karte${hand.length === 1 ? "" : "n"}.`}</p>
        <div class="pz-btns">${PZ.st === "won" ? `<button class="btn ghost small" data-reset>Nochmal</button>` + (next ? `<button class="btn gold small" data-next>Nächstes Rätsel</button>` : `<button class="btn gold small" data-go="raetsel">Zur Übersicht</button>`) : `<button class="btn ghost small" data-undo ${PZ.path.length ? "" : "disabled"}>Zurück</button><button class="btn ghost small" data-reset ${PZ.path.length ? "" : "disabled"}>Neu</button><button class="btn ghost small" data-hint ${over ? "disabled" : ""}>Tipp</button>`}</div></div>
    </div>
    <div class="pz-hand">${hand.map(h => `<button class="c pz-c ${h === PZ.hintId ? "pz-hint" : ""}" data-id="${h}" ${over ? "disabled" : ""} aria-label="${esc(cardLabelOf(s.cards[h]))}">${cardSvg(s.cards[h])}</button>`).join("")}</div>
  </div>`, "pzscr");
  void last;
  const act = a => {
    const t = buildPuzzle(pz); for (const x of PZ.path) puzzleAct(t, x);
    const r = puzzleAct(t, a);
    if (r.st === "bad") { fx.shake(scr.querySelector(`[data-id="${a.id}"]`)); return; }
    PZ.path.push(a); PZ.hintId = null; snd("card");
    if (r.st === "won") return solvedPuzzle(pz);
    if (r.st === "lost") { PZ.st = "lost"; PZ.msg = r.why === "challenge" ? "Geprüft! Du hattest noch eine Karte der liegenden Farbe – die +4 war nicht erlaubt. 4 Strafkarten, Zug weg." : `Der Zug ist an ${PZ_NAMES[t.cur - 1] || "den Gegner"} gegangen. Nimm den Zug zurück oder fang neu an.`; }
    else PZ.msg = "";
    puzzleView(id);
  };
  scr.querySelectorAll(".pz-c").forEach(b => b.onclick = () => {
    const cid = +b.dataset.id, c = s.cards[cid];
    if (!isWild(c)) return act({ id: cid });
    const sh = modal.open(`<h2>Farbe wählen</h2><div class="colors wheel">${[0, 1, 2, 3].map(k => `<button data-c="${k}" style="background:linear-gradient(145deg,${PAL[k].a},${PAL[k].b})"><svg viewBox="-12 -12 24 24">${shapeSvg(k, 10, 'fill="#fff"')}</svg>${COLOR_NAMES[k]}</button>`).join("")}
      <button class="wheel-x" data-x aria-label="Abbrechen"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"><path d="M7 7l10 10M17 7L7 17"/></svg></button></div>`, { center: true, cls: "bare" });
    sh.querySelectorAll("[data-c]").forEach(x => x.onclick = () => { modal.close(); act({ id: cid, color: +x.dataset.c }); });
    sh.querySelector("[data-x]").onclick = () => modal.close();
  });
  scr.querySelector("[data-undo]")?.addEventListener("click", () => { PZ.path.pop(); PZ.st = "go"; PZ.msg = ""; PZ.hintId = null; puzzleView(id); });
  scr.querySelector("[data-reset]")?.addEventListener("click", () => { PZ = null; puzzleView(id); });
  scr.querySelector("[data-hint]")?.addEventListener("click", () => {
    const h = puzzleHint(pz, PZ.path); PZ.hinted = true;
    if (!h) { PZ.msg = "Von hier aus geht es nicht mehr auf – nimm einen Zug zurück."; PZ.hintId = null; }
    else { PZ.hintId = h.id; const c = s.cards[h.id]; PZ.msg = `Tipp: ${esc(cardLabelOf(c))}${h.color != null ? ` und dann <b>${COLOR_NAMES[h.color]}</b> wählen` : ""}.`; }
    puzzleView(id);
  });
  scr.querySelector("[data-next]")?.addEventListener("click", () => { const ni = CHAPTERS.findIndex(c => c.key === next.ch); go(chapterOpen(ni) ? "raetsel-" + next.id : "raetsel"); });
}
export const cardLabelOf = c => (c.c >= 0 ? COLOR_NAMES[c.c] + " " : "") + (c.k === "n" ? c.v : KIND_NAMES[c.k]) + (c.k === "dclear" ? "/" + COLOR_NAMES[c.c2] : "");
export function solvedPuzzle(pz) {
  const was = P.puzzles.solved[pz.id], cosBefore = unlockedSet(P);
  P.puzzles.solved[pz.id] = { hint: (was ? was.hint : true) && PZ.hinted, t: was?.t || Date.now() };   // einmal ohne Tipp gelöst bleibt ★
  P.stats.puzzles = Object.keys(P.puzzles.solved).length;
  P.stats.puzzlesClean = Object.values(P.puzzles.solved).filter(x => !x.hint).length;
  const quests = was ? [] : questEvent({ t: "puzzle" });
  const achs = checkAchievements(P); for (const a of achs) P.wallet.chips += a.reward;
  const cos = newlyUnlocked(cosBefore, unlockedSet(P));
  save();
  PZ.st = "won";
  PZ.msg = `<b>Geschafft!</b> ${PZ.hinted ? "Mit Tipp gelöst – ohne Tipp gibt es den ★." : "Ohne Tipp – ★."}${quests.map(q => `<br>Wochenaufgabe: <b>${esc(q.text)}</b> · +${q.reward} Chips`).join("")}${achs.map(a => `<br>Erfolg: <b>${esc(a.name)}</b> · +${a.reward} Chips`).join("")}${cos.map(c => `<br>Neu in der Sammlung: ${COS_NAMES[c.kind]} <b>„${esc(c.name)}“</b>`).join("")}`;
  snd("win"); fx.confetti({ n: 70 });
  puzzleView(pz.id);
}
