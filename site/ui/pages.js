// Fairness, Profil, Regeln & Zahlen, Trophäenstraße, Stufenturnier.
import { MODES, HOUSE_RULES, DAY_RULES, DAY_NAMES, dayRulesText } from "../engine/modes.js";
import { LADDERS, fee, maxLoss, START_CHIPS, FEE_FACTOR, MIN_LOSS, LOAN, RANKS, DAILY, COMEBACK, PRACTICE } from "../engine/economy.js";
import { ACHIEVEMENTS, UNLOCKS, unlocked, EXP_FFA, EXP_TEAM, TOURNEY, newTourney, TROPHY, BONUS_MIN, ROAD, medalOf, trophyFloor } from "../engine/progress.js";
import { newGame, apply } from "../engine/game.js";
import { STAGES } from "../engine/bots.js";
import { STAGE_ELO, SKILL } from "../engine/skill.js";
import { DAILY_DECK, DAILY_POINTS } from "../engine/daily.js";
import { commitment, gameSeed } from "../engine/rng.js";
import { buildDeck, KIND_NAMES, KIND_HELP, cardPoints } from "../engine/cards.js";
import { cardSvg } from "./cardart.js";
import { COSMETICS, unlockedSet } from "../engine/cosmetics.js";
import { P, $, esc, fmt, lvl, ICON, topbar, screen, backLink, save, myFace, frameCls } from "./shell.js";
import { go, freshFair, begin } from "./app.js";
import { locale, t } from "./i18n.js";
// ---------- Fairness ----------
export async function verify(rec) {
  try { return await verifyInner(rec); } catch { return { commitOk: false, seedOk: false, runOk: false, hand0: [] }; }
}
export async function verifyInner(rec) {
  const commitOk = (await commitment(rec.serverSeed)) === rec.commit;
  const seedOk = (await gameSeed(rec.serverSeed, rec.playerSeed, rec.gameNo)) === rec.seed;
  const { s } = newGame({ ...rec.cfg, snap: false }, rec.seed);
  for (const a of rec.log) apply(s, a);
  const runOk = s.finished && JSON.stringify(s.ranking) === JSON.stringify(rec.ranking);
  return { commitOk, seedOk, runOk, hand0: s.initial.hands[0].map(id => s.cards[id]) };
}
export const verifyText = r => `${r.commitOk ? "✔" : "✘"} Fingerabdruck passt zum Seed<br>${r.seedOk ? "✔" : "✘"} Partie-Seed richtig berechnet<br>${r.runOk ? "✔" : "✘"} Partie Zug für Zug nachgespielt – gleiches Ergebnis
  <div class="row wrap" style="gap:4px;margin-top:8px">${r.hand0.map(c => `<div class="c" style="width:34px;height:51px">${cardSvg(c)}</div>`).join("")}</div><small>deine Starthand</small>`;
export function fairness() {
  topbar();
  const s = screen(`${backLink}<h2>Fairness</h2>
    <p>So stellt UNOK sicher, dass niemand dreht – auch die App selbst nicht:</p>
    <div class="stack" style="font-size:15px">
      <p><b>1. Vor dem Austeilen:</b> Ein geheimer Zufalls-Seed wird erzeugt. Sein SHA-256-Fingerabdruck wird dir sofort gezeigt. Ändern lässt er sich danach nicht mehr, ohne dass der Fingerabdruck nicht mehr passt.</p>
      <p><b>2. Dein Seed:</b> Du kannst eigenen Text beisteuern. Gemischt wird mit SHA-256(geheimer Seed : dein Seed : Partie-Nr.).</p>
      <p><b>3. Nach der Partie:</b> Der geheime Seed wird offengelegt. „Nachrechnen“ mischt neu und spielt alle Züge nach.</p>
      <p><b>Bots</b> sehen nur ihre Hand, die offenen Karten und die Kartenzahlen – und merken sich höchstens, was alle am Tisch gesehen haben. Es gibt keine Kopplung an dein Guthaben, keine Werbung und keine Käufe.</p>
      <p><b>Tagesdeck:</b> Hier ist der Seed kein Geheimnis, sondern das Datum („UNOK-Tagesdeck:JJJJ-MM-TT“). So bekommt jeder am selben Tag dasselbe Deck und dieselben Bot-Würfe – auch die App kann es für dich nicht ändern.</p>
      <p><b>Passende Gegner:</b> Vor der Partie werden die Bot-Stufen nach deiner offenen Spielstärke gewählt. Deck, Mischen und Ablauf bleiben davon unberührt, und während der Partie wird nichts nachgesteuert.</p>
    </div>
    <h3>Letzte Partien</h3>
    ${P.fair.length ? P.fair.map((r, i) => `<div class="rank"><div class="nm">${esc(MODES[r.mode]?.name)} · ${r.mode === "tagesdeck" ? esc(String(r.serverSeed).split(":")[1] || "") : "Nr. " + esc(r.gameNo)}<small>${new Date(r.t).toLocaleString(locale())} · Platz ${r.ranking.indexOf(0) + 1}</small><div class="hash" style="margin-top:4px">${esc(r.commit)}</div><p data-res="${i}" style="font-size:13px"></p></div><button class="btn ghost small" data-v="${i}">Prüfen</button></div>`).join("") : `<p class="muted">Noch keine Partie gespielt.</p>`}`);
  s.querySelectorAll("[data-v]").forEach(b => b.onclick = async () => { const i = +b.dataset.v; s.querySelector(`[data-res="${i}"]`).innerHTML = verifyText(await verify(P.fair[i])); });
}

// ---------- Profil ----------
export function skillCard() {
  const k = P.skill, h = k.hist;
  const spark = h.length > 1 ? (() => { const mn = Math.min(...h, STAGE_ELO[1]), mx = Math.max(...h, STAGE_ELO[7] + SKILL.edge), w = 300, ht = 56;
    const y = v => (ht - 4 - (v - mn) / ((mx - mn) || 1) * (ht - 8)).toFixed(1);
    return `<svg class="spark" viewBox="0 0 ${w} ${ht}" preserveAspectRatio="none"><polyline points="${h.map((v, i) => `${(i / (h.length - 1) * w).toFixed(1)},${y(v)}`).join(" ")}" fill="none" stroke="#ffc23d" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`; })() : "";
  return `<p><b style="font-size:22px">${fmt(Math.round(k.r))}</b> <small class="muted">nach ${fmt(k.n)} gewerteten Partie${k.n === 1 ? "" : "n"}</small></p>${spark}
    <p class="hint-s">Steigt, wenn du vor Bots landest, die als stärker gelten, und sinkt bei Niederlagen gegen schwächere. Bei „Passende Gegner“ wählt sie die Bot-Stufen so, dass du etwa jede 3. Partie gewinnst. Sie ändert nur die Wahl der Gegner – nie das Mischen, die Chips oder Belohnungen.</p>`;
}
export function profil() {
  topbar();
  const st = P.stats, L = lvl();
  const done = ACHIEVEMENTS.filter(a => P.achievements[a.key]).length;
  const hist = st.history.slice(-60).map(h => h.chips).filter(x => x != null);
  const spark = hist.length > 1 ? (() => { const mn = Math.min(...hist), mx = Math.max(...hist), w = 300, h = 70, k = (mx - mn) || 1;
    const pts = hist.map((v, i) => `${(i / (hist.length - 1) * w).toFixed(1)},${(h - 6 - (v - mn) / k * (h - 12)).toFixed(1)}`).join(" ");
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="#ffc23d" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg><small>Chips der letzten ${hist.length} Partien: ${fmt(mn)} – ${fmt(mx)}</small>`; })() : "";
  const S = (v, l) => `<div class="stat"><b>${v}</b><small>${l}</small></div>`;
  const s = screen(`${backLink}<h2>Profil</h2>
    <div class="hero"><div class="avatar ${frameCls()}">${myFace()}</div><div class="grow"><b style="font-size:18px">${esc(P.name)}</b><br><small>Level ${L.level} · ${fmt(P.exp)} EXP gesamt · ${fmt(P.wallet.chips)} Chips · ${fmt(P.trophies.cur)} Trophäen (Höchststand ${fmt(P.trophies.best)})</small></div></div>
    <button class="btn ghost" data-go="sammlung" style="width:100%;margin-top:10px">Sammlung · ${unlockedSet(P).size} von ${Object.values(COSMETICS).flat().length} freigespielt</button>
    <h3>Spielstärke</h3>${skillCard()}
    <h2>Statistik</h2><div class="stats">
      ${S(fmt(st.games), "Partien")}${S(fmt(st.wins), "Siege")}${S(st.games ? Math.round(st.wins / st.games * 100) + " %" : "–", "Siegquote")}
      ${S(st.bestStreak, "beste Serie")}${S(st.top2, "Platz 1–2")}${S(st.last, "Letzter")}
      ${S(fmt(st.played), "Karten gelegt")}${S(fmt(st.specials), "Sonderkarten")}${S(fmt(st.drawn), "gezogen")}
      ${S(st.maxHand, "größte Hand")}${S(st.maxDrawOnce, "max. auf einmal")}${S("+" + st.stackMax, "höchster Stapel")}
      ${S(st.catches, "erwischt")}${S(st.caught, "erwischt worden")}${S(`${st.challengesWon}/${st.challengesWon + st.challengesLost}`, "Prüfungen gewonnen")}
      ${S(fmt(st.bigWin), "größter Gewinn")}${S(fmt(st.chipsWon - st.chipsLost), "Chips netto")}${S(fmt(st.feesPaid), "Gebühren")}</div>
    ${spark ? `<h3>Chip-Verlauf</h3>${spark}` : ""}
    <h3>Modi</h3><table class="t"><tr><th>Modus</th><th class="r">Partien</th><th class="r">Siege</th></tr>${Object.entries(MODES).map(([k, m]) => `<tr><td>${m.name}</td><td class="r">${st.modes[k]?.games || 0}</td><td class="r">${st.modes[k]?.wins || 0}</td></tr>`).join("")}</table>
    <h2>Erfolge <small>${done}/${ACHIEVEMENTS.length}</small></h2><div class="achs">${ACHIEVEMENTS.map(a => `<div class="ach ${P.achievements[a.key] ? "done" : ""}"><div class="medal">${P.achievements[a.key] ? "★" : "☆"}</div><div><b>${esc(a.name)}</b><small>${esc(a.desc)}</small></div><small>+${a.reward}</small></div>`).join("")}</div>`);
  void s;
}

// ---------- Regeln & Zahlen ----------
export function regeln() {
  topbar();
  const kinds = Object.keys(KIND_NAMES).filter(k => k !== "n");
  const sample = k => ({ k, c: ["w", "w4", "w6", "wr4", "wr6", "trick", "punch", "press", "wclear", "swap", "half"].includes(k) ? -1 : 2, v: 0, c2: 3 });
  const lad = (name, l) => `<h3>${name}</h3><table class="t"><tr><th>Tisch</th><th class="r">Gebühr</th><th class="r">Einlass</th><th class="r">max. Verlust</th><th class="r">Level</th></tr>${l.map(x => `<tr><td>${x.m ? "×" + x.m : "Übung"}</td><td class="r">${fmt(fee(x.m))}</td><td class="r">${fmt(x.entry)}</td><td class="r">${fmt(maxLoss(x))}</td><td class="r">${x.level}</td></tr>`).join("")}</table>`;
  const decks = [["basis", "Grundspiel"], ["doppel", "Doppeldeck (ohne Zusatzkarten)"], ["eskalation", "Eskalation"], ["nachbar", "Nachbarteam"], ["ueberleben", "Überleben"]].map(([k, n]) => {
    const d = buildDeck(k); const cnt = {}; d.forEach(c => cnt[c.k] = (cnt[c.k] || 0) + 1);
    return `<tr><td>${n}</td><td class="r">${d.length}</td><td>${Object.entries(cnt).map(([kk, v]) => `${KIND_NAMES[kk]} ${v}`).join(", ")}</td></tr>`; }).join("");
  screen(`${backLink}<h2>Regeln & Zahlen</h2>
    <p>Hier steht jede Zahl, nach der das Spiel rechnet. Es gibt keine versteckten Werte.</p>
    <h3>Ablauf</h3><p>Jeder bekommt 7 Karten. Gelegt wird auf gleiche Farbe, gleiche Zahl oder gleiches Symbol. Joker gehen immer. Antippen hebt eine Karte an, nochmal tippen oder nach oben wischen legt sie. Statt zu legen darfst du 1 Karte ziehen und sie sofort legen, wenn sie passt. Passt nichts, ziehst du – oder das Spiel für dich, wenn „Automatisch ziehen“ an ist. Wer zuerst keine Karten mehr hat, gewinnt. Ist der Stapel auch nach dem Mischen leer, endet die Partie und die Handpunkte entscheiden.</p>
    <p><b>Teams</b> (Paartisch, Nachbarteam): Die Karten deines Partners liegen offen. Das gilt für beide Teams gleich – auch die Bots sehen die Karten ihres Partners.</p>
    <p>Bei nur noch einer Karte rufst du <b>„Letzte!“</b> – schon vorher mit 2 Karten, wenn eine davon passt. Vergessen? Dann können dich die anderen 3 Sekunden lang erwischen: +2 Karten. Automatisch gerufen wird, wenn du eine gerade gezogene Karte legst oder nach einem Handtausch 1 Karte hast. Das Auto-Play ruft nicht für dich.</p>
    <p><b>+4-Prüfung:</b> Ein Joker +4 darf man nur legen, wenn man keine Karte der Farbe hat, die vorher lag. Wer ihn abbekommt, wird gefragt: „Hatte der Leger noch eine Karte dieser Farbe?“ <b>Nein</b> – du ziehst 4. <b>Ja, prüfen</b> – das Spiel schaut nach, seine Karten bleiben verdeckt: Hatte er eine (Treffer), zieht er 4 und du bist normal dran. Hatte er keine (daneben), ziehst du 6 und setzt aus. Läuft deine Zugzeit ab, wird nicht geprüft.</p>
    <p><b>Stapeln</b> (bei „Spielen“ immer an): ${HOUSE_RULES.find(h => h.key === "stack").help}</p>
    <p><b>Werfen:</b> Karte antippen legt sie – oder greif sie, zieh sie nach oben und lass sie mit Schwung los: Sie fliegt von dort auf den Stapel.</p>
    <h3>Wertung</h3><p>Zahlkarte = Augenwert, farbige Aktionskarte = 20, schwarze Karte = 50. Platz 2–4 nach Handpunkten (bei Gleichstand: weniger Karten, dann Sitz). Aufgeben zählt als letzter Platz und bringt keine Erfahrung (Ausnahme Überleben: Wer schon ausgeschieden ist, beendet die Partie mit seinem Platz). Auf dem Übungstisch zählt eine aufgegebene Partie nicht, beendet aber eine Siegesserie.</p>
    <h3>Abrechnung</h3><p>Platz 3 zahlt Handpunkte × M, mindestens ${MIN_LOSS.third} × M. Platz 4 zahlt Handpunkte × M, mindestens ${MIN_LOSS.fourth} × M. Kein Verlust ist größer als der Einlass des Tischs oder dein Guthaben.</p>
    <p>Platz 1 bekommt die Hälfte (abgerundet) plus Bonus: 1,5 × (Punkte Platz 2 − Punkte Platz 1), mindestens 20, höchstens 0,25 × max(P3 + P4 − 2·P1, 100) – jeweils × M. Platz 2 bekommt den Rest. Teams (Paartisch, Nachbarteam): Jeder Verlierer zahlt die Teampunkte × M (mind. ${MIN_LOSS.team} × M), das Siegerteam teilt.</p>
    <p>Dazu zahlt jeder die Gebühr ${FEE_FACTOR} × M. Gegen gleich starke Gegner verliert man also im Schnitt genau die Gebühr – mehr nicht.</p>
    ${lad("Einsätze (online wie gegen Bots, alle Spielarten)", LADDERS.grund.filter(x => x.m))}
    <h3>Chips</h3><p>Start: ${START_CHIPS} Chips. Verlorene Chips sind weg – Nachschub geschenkt gibt es nicht.</p>
    <p><b>Kredithai:</b> Unter ${LOAN.below} Chips leiht er dir in der Kasse ${LOAN.amount} und will ${LOAN.owe} zurück. Er behält ein Viertel von jedem Gewinn, bis alles bezahlt ist. Bist du wieder blank, leiht er dir noch einmal etwas, bis höchstens ${LOAN.max} Chips offen sind. Solange du ihm etwas schuldest, gibt es keinen Shop und keine Tische über ×${LOAN.maxM}.</p>
    <p><b>Rang:</b> Dein Vermögen (Guthaben und Chips am Pokertisch, minus Schulden) bestimmt deinen Rang – er steigt und fällt: ${RANKS.slice(1).map(([min, n]) => `${n} ab ${fmt(min)}`).join(", ")}.</p>
    <p>
    <b>Comeback-Tisch:</b> unter ${COMEBACK.below} Chips spielst du in jeder Spielart mit Einsatz am Comeback-Tisch ×${COMEBACK.m} gegen Bots, ohne Gebühr. Du verlierst höchstens, was du hast; die Bots zahlen wie sonst, je Platz höchstens ${COMEBACK.entry} Chips – ein Sieg bringt bis zu ${fmt(2 * COMEBACK.entry)} Chips. Für Trophäen zählt er wie ein ×1-Tisch.
    <b>Übungssieg:</b> Gewinnst du im Labor (ohne Einsatz), gibt es ${PRACTICE.reward} Chips, höchstens ${PRACTICE.perDay}× pro Tag. Tagesbonus ab Level 3: ${DAILY.join(" / ")} (Tag 1–7, dann von vorn, ohne Zurücksetzen). Chips sind Spielgeld: nicht kaufbar, nicht auszahlbar. Im Shop gibst du sie für Aussehen aus (Kartenrücken, Rahmen, Matten) – Preis und Mindest-Level stehen dran, am Spiel ändert das nichts. Wochenaufgaben: drei kleine Ziele mit Chips als Belohnung; sie verfallen nicht, nur erledigte werden montags ersetzt.</p>
    <h3>Erfahrung & Level</h3><p>EXP je Partie: Vierertisch ${EXP_FFA[4].join(" / ")} nach Platz, Teams ${EXP_TEAM.win} (Sieg) / ${EXP_TEAM.lose}. Nächstes Level braucht max(8 + 4·L, 10·L − 30) EXP.</p>
    <table class="t"><tr><th>Level</th><th>Freischaltung</th></tr>${UNLOCKS.map(u => `<tr><td>${u.level}</td><td>${esc(u.what)}</td></tr>`).join("")}</table>
    <h3>Trophäen</h3><p>Nur an Tischen mit Einsatz. Sieg: +${TROPHY.win}, der erste Sieg des Tages (UTC) zählt doppelt. Tisch-Bonus: Spielst du mindestens am Mindest-Multiplikator für deinen Stand, gibt es +2, je Verdopplung darüber +2 mehr, höchstens +${TROPHY.bonusMax}. Mindest-Multiplikator: ${BONUS_MIN.map(([mx, mm]) => (mx === Infinity ? "darüber" : "bis " + fmt(mx)) + " ×" + mm).join(", ")}.
      Niederlage (Letzter, verlorenes Team, Aufgeben): −(${TROPHY.lossBase} + 1 je ${TROPHY.lossPer} Trophäen), höchstens −${TROPHY.lossMax}; Platz 3 am Vierertisch die Hälfte, Platz 2 nichts. Unter die höchste erreichte Stufe der Trophäenstraße fällst du nie.</p>
    <table class="t"><tr><th>Stufe</th><th>Medaille</th><th class="r">Belohnung</th></tr>${ROAD.map(r => `<tr><td>${fmt(r.at)}</td><td>${r.medal || ""}</td><td class="r">${fmt(r.reward)} Chips</td></tr>`).join("")}</table>
    <h3>Tagesregeln</h3><table class="t"><tr><th>Tag</th><th>Name</th><th>Regeln</th></tr>${DAY_RULES.map((d, i) => `<tr><td>${DAY_NAMES[i]}</td><td>${d.name}</td><td>${dayRulesText(d)}</td></tr>`).join("")}</table>
    <h3>Tagesdeck</h3><p>Jeden Tag (UTC) ein Deck für alle: Seed aus dem Datum, Bots der Stufen ${DAILY_DECK.stages.join(", ")} mit festen Namen, Grundspiel ohne Hausregeln, 7 Karten, Partie-Uhr ${DAILY_DECK.matchTime / 60} Minuten. Gewertet wird der erste Versuch des Tages (Aufgeben = 0 Punkte), weitere Partien sind Übung. Punkte: Sieg = ${DAILY_POINTS.win} + Handpunkte der Gegner, Platz 2 = ${DAILY_POINTS.place[1]}, Platz 3 = ${DAILY_POINTS.place[2]}, Platz 4 = 0. Ohne Einsatz; Erfahrung wie am Übungstisch. Verpasste Tage kosten nichts.</p>
    <h3>Stufenturnier</h3><p>Start mit ${TOURNEY.start} Punkten, je Partie ${TOURNEY.delta.map(d => (d > 0 ? "+" : "") + d).join(" / ")} nach Platz. Nach Runde 1–8 musst du mindestens ${TOURNEY.targets.join(" / ")} haben. Dann Halbfinale (Platz 1–2 kommen weiter) und Finale. Jede Partie dauert ${TOURNEY.time} s mit ${TOURNEY.hand} Startkarten, danach zählen die Handpunkte. Preise: ${TOURNEY.prizes.map(fmt).join(" / ")} Chips, Halbfinale ${TOURNEY.semiPrize}. Kein Startgeld, Neustart gratis.</p>
    <h3>Decks</h3><table class="t"><tr><th>Deck</th><th class="r">Karten</th><th>Inhalt</th></tr>${decks}</table>
    <h3>Alle Karten</h3>${kinds.map(k => `<div class="cardrow"><div class="c">${cardSvg(sample(k))}</div><div><b>${KIND_NAMES[k]}</b>${KIND_HELP[k] || ""}${["n"].includes(k) ? "" : ` <small>(${cardPoints(sample(k))} Punkte)</small>`}</div></div>`).join("")}
    <h3>Rätsel „Letzter Zug“</h3><p>Lege alle Karten in einem einzigen Zug ab – mit genau diesen Regeln. Die Gegner prüfen jede +4, „Letzte!“ wird automatisch gerufen. Jedes Rätsel ist vom Computer nachgerechnet lösbar. Ohne Tipp gelöst gibt es einen ★. Ein Kapitel öffnet sich, wenn du 3 Rätsel des vorigen gelöst hast.</p>
    <h3>Sammlung</h3><p>Gesichter sind frei wählbar. Avatar-Rahmen, Kartenrücken und Spielmatten gibt es durchs Spielen (Siege, Rätsel, Tagesdeck, Sterne, Wochenaufgaben, Trophäen-Medaillen) oder im Shop für Chips – echtes Geld kostet nichts davon, und nichts ändert die Regeln.</p>
    <h3>Sterne & Rückmeldung</h3><p>Jeder Modus hat 3 Sterne: Gewinne gegen Gegner, die alle mindestens Stufe 3 (★), Stufe 5 (★★) oder Stufe 7 (★★★) haben. Je höher deine Spielstärke, desto stärker sind deine Gegner. Nach jeder Partie zeigt „Wie lief’s?“ nur Zählbares aus dem Protokoll: wie viele Karten dir fehlten, dein Startblatt und aufgezwungene Karten im Vergleich zu den Gegnern (Glück) und Strafkarten durch eigene Fehler.</p>
    <h3>Bots</h3><p>Sieben Stufen. Sie sehen nur ihre eigene Hand, die offenen Karten und wie viele Karten jeder hat. Ab Stufe 5 merken sie sich, was alle am Tisch gesehen haben: Wer bei einer Farbe ziehen musste, hat sie vermutlich nicht. Das vergessen sie wieder, sobald derjenige Strafkarten bekommt oder Karten tauscht.</p>
    <table class="t"><tr><th>Stufe</th><th class="r">Zufallszüge</th><th class="r">„Letzte!“</th><th class="r">Erwischen</th><th class="r">+4 prüfen</th><th class="r">Stärke</th></tr>${Object.entries(STAGES).map(([k, x]) => `<tr><td>${k} ${x.name}</td><td class="r">${Math.round(x.rand * 100)} %</td><td class="r">${Math.round(x.call * 100)} %</td><td class="r">${Math.round(x.catch * 100)} %</td><td class="r">${Math.round(x.challenge * 100)} %</td><td class="r">${fmt(STAGE_ELO[k])}</td></tr>`).join("")}</table>
    <p>„Stärke“ ist gemessen: je Stufe 8000 Partien gegen drei Bots der Stufe 4 (= 1000). Ehrlich gesagt: Bei diesem Spiel entscheidet viel das Glück – über Stufe 4 hinaus werden Bots beim Kartenlegen kaum besser, nur aufmerksamer (rufen, erwischen, prüfen, schneller reagieren).</p>
    <p><b>Gegner:</b> Vor jeder Partie werden drei Bot-Stufen gewählt, passend zu deiner <b>Spielstärke</b> (Elo-Zahl, Start ${SKILL.start}): im Schnitt ${SKILL.edge} Punkte unter dir – dann gewinnst du etwa jede 3. Partie statt jede 4. Die Zahl ändert sich nach jeder Partie um höchstens ${3 * SKILL.kNew} (die ersten ${SKILL.newGames} Partien) bzw. ${3 * SKILL.k}. Aufgeben zählt als letzter Platz, eine nicht gewertete Übungspartie gar nicht.</p>`);
}

// ---------- Trophäenstraße ----------
export function trophaeen() {
  topbar();
  const tr = P.trophies, next = ROAD.find(r => r.at > tr.best), floor = trophyFloor(tr.best), medal = medalOf(tr.best);
  const prev = ROAD.filter(r => r.at <= tr.best).at(-1)?.at || 0;
  const pct = next ? Math.min(100, Math.max(0, (tr.cur - prev) / (next.at - prev) * 100)) : 100;
  const firstToday = tr.lastWinDay !== new Date().toISOString().slice(0, 10);
  screen(`${backLink}<h2>Trophäenstraße</h2>
    <div class="hero"><div class="trobig">${ICON.cup}</div><div class="grow"><b style="font-size:22px">${fmt(tr.cur)}</b> <small>Trophäen${medal ? " · Medaille " + medal : ""}</small>
      <div class="bar" style="margin:6px 0 3px"><i style="width:${pct.toFixed(0)}%"></i></div>
      <small>${next ? `Nächste Stufe: ${fmt(next.at)} (+${fmt(next.reward)} Chips)` : "Alle Stufen erreicht!"} · Höchststand ${fmt(tr.best)}${floor ? ` · gesichert: ${fmt(floor)}` : ""}</small></div></div>
    <p>Trophäen gibt es an Tischen mit Einsatz: +${TROPHY.win} je Sieg${firstToday ? ` – <b>dein erster Sieg heute zählt doppelt</b>` : ""}, bis zu +${TROPHY.bonusMax} Bonus an hohen Tischen (ab ×${BONUS_MIN.find(([mx]) => tr.cur <= mx)[1]} für deinen Stand). Wer verliert, gibt ein paar ab – aber nie unter die letzte erreichte Stufe.</p>
    <div class="path road">${ROAD.map(r => `<div class="step ${r.at <= tr.best ? "done" : r === next ? "cur" : ""}"><span class="dot">${r.at <= tr.best ? "✓" : ""}</span><div class="grow"><b>${fmt(r.at)}</b>${r.medal ? ` · Medaille ${r.medal}` : ""}<br><small>+${fmt(r.reward)} Chips</small></div></div>`).join("")}</div>`);
}

// ---------- Stufenturnier ----------
export function tourneyLabel(t) { if (!t) return ""; return t.phase === "quali" ? `Runde ${t.round + 1}/8` : t.phase === "semi" ? "Halbfinale" : t.phase === "final" ? "Finale" : "beendet"; }
export function turnier() {
  topbar();
  const L = lvl();
  if (!unlocked(L.level, "turnier")) { screen(`${backLink}<h2>Stufenturnier</h2><p>Wird mit Level 7 frei. Du bist Level ${L.level}.</p>`); return; }
  const t = P.tourney;
  const steps = [...TOURNEY.targets.map((g, i) => ({ label: `Runde ${i + 1}`, sub: `Ziel: ${fmt(g)} Punkte`, i })), { label: "Halbfinale", sub: "Platz 1–2 kommen weiter", i: 8 }, { label: "Finale", sub: `Preise ${TOURNEY.prizes.map(fmt).join(" / ")}`, i: 9 }];
  const at = !t ? -1 : t.phase === "quali" ? t.round : t.phase === "semi" ? 8 : t.phase === "final" ? 9 : 99;
  const s = screen(`${backLink}<h2>Stufenturnier</h2>
    <p>Kein Startgeld. Kurze Partien: ${TOURNEY.time} Sekunden, ${TOURNEY.hand} Startkarten – ist die Zeit um, zählen die Handpunkte. Je Partie ${TOURNEY.delta.map(d => (d > 0 ? "+" : "") + d).join(" / ")} Punkte nach Platz. Erreichst du ein Ziel nicht, ist das Turnier vorbei – Neustart ist gratis.</p>
    ${t ? `<div class="gain">${t.phase === "done" ? (t.place != null ? `Platz ${t.place + 1}` : t.out === "semi" ? "Im Halbfinale raus" : "Ausgeschieden") : `${fmt(t.score)} Punkte`}</div>` : ""}
    <div class="path">${steps.map(x => `<div class="step ${x.i < at ? "done" : x.i === at ? "cur" : ""}"><span class="dot">${x.i < at ? "✓" : x.i + 1}</span><div><b>${x.label}</b><br><small>${x.sub}</small></div></div>`).join("")}</div>
    ${!t || t.phase === "done" ? `<button class="btn gold wide" data-new>${t ? "Neues Turnier" : "Turnier starten"}</button>` : `<button class="btn gold wide" data-play>${tourneyLabel(t)} spielen</button>`}`);
  s.querySelector("[data-new]")?.addEventListener("click", () => { P.tourney = newTourney(); save(); turnier(); });
  s.querySelector("[data-play]")?.addEventListener("click", async () => {
    await freshFair();
    const bots = t.phase === "quali" && t.round < 3 ? "gemischt" : t.phase === "quali" ? "mittel" : "stark";
    begin({ modeKey: "doppel", tableIdx: 0, bots, playerSeed: P.settings.playerSeed, tourney: true });
  });
}
