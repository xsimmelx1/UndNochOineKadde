// Schnelles Spiel im Browser (lokaler Testserver devserver.mjs mit Matchmaker, Port 8766):
// 1) Startseite → „Schnelles Spiel“ ×1 → Suche; ein Node-Spieler sucht mit → Raum startet von selbst, Browser spielt
//    bis zum Ende; Chips/Trophäen stimmen mit der Abrechnung, die der Node-Spieler für den Browser-Platz nachrechnet.
// 2) Allein suchen → nach 3 s (oder „Jetzt mit Bots starten“) auf dem eigenen Gerät gegen Bots, „Nochmal“ mit denselben Gegnern.
//    Zu zweit „Jetzt starten“ → Raum mit Bots → Partie verlassen (Hinweis auf den Einsatz) → Höchstverlust abgezogen.
// 3) Offener Einsatz ohne Raum (App lange zu) → beim Start als verlassen abgerechnet.
// Aufruf: node tools/quicktest.mjs   [SHOT=Ordner]
import { spawn } from "node:child_process";
import { open, goto, sleep } from "./cdp.mjs";
import { findMatch, connectRoom } from "../site/engine/remote.js";
import { createClient } from "../site/engine/client.js";
import { settle, QUICK_TABLES, maxLoss } from "../site/engine/economy.js";
import { handPoints, team } from "../site/engine/game.js";

const PORT = 8766, BASE = `http://127.0.0.1:${PORT}`, SHOT = process.env.SHOT;
let bad = 0; const check = (ok, m) => { console.log((ok ? "  ✔ " : "  ✘ ") + m); if (!ok) bad++; };
const until = async (f, ms = 20000) => { const t = Date.now(); while (!(await f())) { if (Date.now() - t > ms) return false; await sleep(200); } return true; };
const srv = spawn(process.execPath, [new URL("./devserver.mjs", import.meta.url).pathname.replace(/^\/(\w:)/, "$1"), String(PORT)], { stdio: "pipe" });
await new Promise((res, rej) => { srv.stdout.on("data", d => String(d).includes("http://") && res()); srv.on("exit", c => rej(new Error("Server weg " + c))); });
const b = await open({ w: 844, h: 390 });
const prof = () => b.q(`JSON.parse(localStorage.getItem("fk:profil"))`);
const step = st => b.q(`(() => { if (document.querySelector("#modal:not([hidden]) .colors")) return document.querySelector("#modal [data-c]").click();
  const ok = document.querySelector("#hand .c.ok"); if (ok) return ok.click(); if (document.querySelector("#drawpile.can")) document.querySelector("#drawpile").click(); })(); true`);
let N = null;
try {
  await goto(b, BASE + "/index.html", 1000);
  await b.q(`localStorage.clear(); localStorage.setItem("fk:test","1"); localStorage.setItem("fk:profil", JSON.stringify({ v: 3, name: "Bea", wallet: { chips: 3000, supplies: [], dailyLast: null, dailyCount: 0 }, exp: 2000, settings: { sound: false, speed: "schnell", turnTime: 0, matchTime: 0, botLevel: "passend", playerSeed: "o", theme: "stube" } })); true`);
  await b.q(`history.replaceState(null, "", "#lobby"); true`); await b.cmd("Page.reload", { ignoreCache: true }); await sleep(1500);
  check(await b.q(`!!document.querySelector(".playbox [data-play]") && !!document.querySelector(".playbox [data-go='online']") && !document.querySelector(".onlinehero")`), "Hauptmenü: ein Spielen-Knopf, „Mit Freunden“ klein daneben, kein eigener Online-Bereich");
  check(await b.q(`document.querySelectorAll(".modes [data-mode] .mnet").length >= 2`), "Spielarten, die online gehen, sind markiert");
  if (SHOT) await b.shot(SHOT + "/quick-start.png");
  const audit0 = await b.audit(); check(!audit0.length, "Startseite ohne Überlappungen " + JSON.stringify(audit0));

  // 0) Einsatz im Hauptmenü; „2 gegen 2“ wählen → Spielen sucht sofort
  const stakes = await b.q(`[...document.querySelectorAll("[data-stake]")].map(x => x.dataset.stake + (x.classList.contains("locked") ? "L" : "") + (x.classList.contains("sel") ? "*" : ""))`);
  console.log("   Einsätze", JSON.stringify(stakes));
  check(stakes.join() === "1*,4,20,80L", "×1 gewählt, ×4/×20 frei (3000 Chips, Level), ×80 gesperrt");
  await b.q(`document.querySelector("[data-mode='paar']").click(); true`); await sleep(300);
  await b.q(`document.querySelector(".playbox [data-play]").click(); true`);
  check(await until(() => b.q(`!!document.querySelector(".searching") && /2 gegen 2/.test(document.body.innerText)`), 3000), "„2 gegen 2“ wählen → Spielen sucht sofort");
  await b.q(`document.querySelector("[data-cancel]").click(); true`);
  check(await until(() => b.q(`location.hash === "#lobby" && !!document.querySelector(".playbox")`), 3000), "Abbrechen führt zurück ins Hauptmenü");
  // 1) Suche mit Node-Mitspieler: Spielart wählen, ein Tipp auf Spielen
  await b.q(`document.querySelector("[data-mode='grund']").click(); true`); await sleep(300);
  await b.q(`document.querySelector(".playbox [data-play]").click(); true`);
  check(await until(() => b.q(`location.hash === "#online" && !!document.querySelector(".searching")`), 3000), "Startseite: ein Tipp → Suche läuft (keine Einstellungen dazwischen)");
  const NF = findMatch({ base: BASE, mode: "grund", m: 1 });
  check(await until(() => b.q(`document.querySelectorAll(".qs.on").length === 2`), 5000), "Suche zeigt 2 von 4 gefunden");
  if (SHOT) await b.shot(SHOT + "/quick-suche.png");
  check(await until(() => NF.state === "matched", 20000), "nach der Wartezeit gefunden");
  N = connectRoom({ base: BASE, code: NF.code, name: "Nils", ticket: NF.ticket, commit: NF.commit, seed: "0f0f0f0f0f0f0f0f" });
  check(await until(() => b.q(`location.hash === "#tisch" && document.querySelectorAll("#hand .c").length > 0`), 20000), "Raum startet von selbst, Browser am Tisch");
  await until(() => N.link, 5000);
  const cl = createClient({ cfg: N.start.cfg }); let wait = false;
  N.link.on(m => { if (m.t !== "ev") return; cl.take(m); const v = cl.view;
    if (wait || !v || v.finished || v.lastOpen || (v.pend ? v.pend.p : v.cur) !== v.me) return;
    const L = cl.legal.filter(a => !["catch", "call", "jump"].includes(a.t)); if (!L.length) return;
    const a = L.find(x => x.t === "play") || L.find(x => x.t === "draw") || L[0];
    wait = true; setTimeout(() => { wait = false; N.link.send(a.t === "give" ? { t: "give", ids: null } : a.t === "play" && cl.cards[a.id].c < 0 ? { ...a, color: 2 } : a); }, 500); });
  N.link.start();
  const sub = await b.q(`document.querySelector("#meinfo")?.closest(".table") ? (document.body.innerText.match(/Einsatz ×\\d+/) || [""])[0] : ""`);
  const pend = (await prof()).onlinePending;
  check(pend && pend.stake === 1, "Einsatz läuft (offener Einsatz gespeichert) " + JSON.stringify(pend));
  const done = await until(async () => { if (await b.q(`!!document.querySelector(".oresult")`)) return true; await step(); return false; }, 400000);
  check(done, "Partie zu Ende, Ergebnisseite");
  await until(() => N.final, 5000);
  const s = N.final, lv = N.start.levels;                        // Browser-Platz: der andere Mensch
  const bSeat = N.start.levels.findIndex((x, q) => !x && q !== N.you);
  const st = settle({ ranking: s.ranking, points: s.hands.map((_, q) => handPoints(s, q)), table: QUICK_TABLES[0], balances: s.hands.map((_, q) => (lv[q] ? Infinity : maxLoss(QUICK_TABLES[0]))), teams: s.cfg.teams, teamOf: q => team(s, q) });
  const p1 = await prof();
  await sleep(1500);                                   // Zahl zählt hoch
  const shown = await b.q(`document.querySelector(".gain span:last-child")?.textContent || ""`);
  console.log("   Abrechnung Browser-Platz", bSeat, "delta", st.delta[bSeat], "· angezeigt", shown, "· Chips", p1.wallet.chips, "· Trophäen", p1.trophies.cur);
  check(N.start.chips === undefined && lv.filter(x => !x).length === 2, "zwei Menschen, kein Guthaben im Protokoll");
  check(p1.wallet.chips >= 3000 + st.delta[bSeat] && p1.onlinePending === null, "Chips nach Abrechnung (plus evtl. Belohnungen), Einsatz erledigt");
  check(shown.replace(/[^\d-]/g, "") === String(st.delta[bSeat]), "Ergebnisseite zeigt dieselbe Abrechnung");
  check(await until(() => b.q(`/Nachgerechnet/.test(document.querySelector("p.ok")?.textContent || "")`), 5000), "Browser: Partie nachgerechnet ✔ (eigener Seed im Deck)");
  const win = await b.q(`({ head: document.querySelector(".owin h2")?.textContent, crown: document.querySelectorAll(".ow-f").length, rows: document.querySelectorAll(".oresult li .avatar").length, dl: [...document.querySelectorAll(".oresult .dl")].map(x => +x.textContent.replace(/[^\\d-]/g, "")) })`);
  console.log("   Sieger", JSON.stringify(win));
  check(/gewinn/.test(win.head || "") && win.crown >= 1 && win.rows === 4 && win.dl.length === 4, "Siegerbereich: wer gewonnen hat, Krone, Rangliste mit Avataren und Chips");
  check(win.dl.join() === s.ranking.map(q => st.delta[q]).join(), `Chips in der Rangliste = Abrechnung aller Plätze (${win.dl.join()} / ${s.ranking.map(q => st.delta[q]).join()})`);
  if (SHOT) await b.shot(SHOT + "/quick-ergebnis.png");
  check(N.verified === true, "Node-Spieler: nachgerechnet ✔");
  const gq = p1.quests.slots.find(x => x.k === "games");
  check(p1.stats.games === 1 && p1.exp > 2000 && (!gq || gq.p === 1) && p1.skill.n === 1, `alles zählt: Statistik, EXP, Aufgaben, Spielstärke (${JSON.stringify({ games: p1.stats.games, exp: p1.exp, quest: gq?.p, skill: p1.skill.n })})`);
  if (SHOT) await b.shot(SHOT + "/quick-ergebnis.png");
  N.close(); N = null;
  // Zurück im Browser: nicht an den fertigen Tisch; „#tisch“ öffnet die beendete Partie nicht wieder
  await b.q(`history.back(); true`); await sleep(800);
  check(await b.q(`location.hash !== "#tisch" && !document.querySelector("#hand")`), "Zurück führt nicht an den fertigen Tisch (" + await b.q(`location.hash`) + ")");
  await b.q(`location.hash = "#tisch"; true`); await sleep(1000);
  check(await b.q(`location.hash === "#lobby" && !document.querySelector("#hand")`), "beendete Online-Partie öffnet sich nicht wieder");
  const chipsAfter1 = (await prof()).wallet.chips;
  check(chipsAfter1 === p1.wallet.chips, "keine zweite Abrechnung");

  // 2) allein suchen: startet von selbst gegen Bots auf dem eigenen Gerät (kein Raum, kein offener Online-Einsatz)
  const run = async () => (await prof()).running, atTable = () => b.q(`location.hash === "#tisch" && document.querySelectorAll("#hand .c").length > 0`);
  const giveUp = async () => { await sleep(1200); await b.q(`document.querySelector("#tMenu").click(); true`); await sleep(400); await b.q(`document.querySelector('#modal [data-m="resign"]').click(); true`); await sleep(400); await b.q(`document.querySelector('#modal [data-y]').click(); true`); return until(() => b.q(`!!document.querySelector("[data-again]")`), 6000); };
  const t2 = Date.now(); await b.q(`document.querySelector(".playbox [data-play]").click(); true`);
  check(await until(atTable, 9000), `allein: nach ${Date.now() - t2} ms am Tisch gegen Bots`);
  let r2 = await run(); check(r2?.quick && r2.cfg.rules?.stack !== false && (await prof()).onlinePending === null, "auf dem eigenen Gerät, ohne Online-Einsatz"); const n2 = r2.names.join();
  check(await b.q(`!document.querySelector(".toast")`), "kein Hinweis „Server nicht erreichbar“");
  check(await giveUp(), "aufgegeben → Ergebnis"); await b.q(`document.querySelector("[data-again]").click(); true`);
  check(await until(atTable, 6000) && (await run()).names.join() === n2, "„Nochmal“: sofort weiter mit denselben Gegnern (" + n2 + ")"); await giveUp();
  await b.q(`document.querySelector("[data-go='lobby']").click(); true`); await sleep(600);
  await b.q(`document.querySelector(".playbox [data-play]").click(); true`); await until(() => b.q(`!!document.querySelector("[data-now]")`), 3000); await b.q(`document.querySelector("[data-now]").click(); true`);
  check(await until(atTable, 2500), "„Jetzt mit Bots starten“ geht sofort los"); await giveUp(); await b.q(`document.querySelector("[data-go='lobby']").click(); true`); await sleep(600);

  // 2b) zu zweit suchen → „Jetzt mit Bots starten“ → Raum → verlassen
  const c0 = (await prof()).wallet.chips, l0 = (await prof()).stats.chipsLost;
  await b.q(`document.querySelector(".playbox [data-play]").click(); true`); await sleep(600);
  check(await until(() => b.q(`!!document.querySelector(".searching [data-now], [data-now]")`), 3000), "Suche zeigt „Jetzt mit Bots starten“");
  const N2 = findMatch({ base: BASE, mode: "grund", m: 1 }); check(await until(() => b.q(`document.querySelectorAll(".qs.on").length === 2`), 2500), "jemand kommt dazu: weiter online");
  const tNow = Date.now(); await b.q(`document.querySelector("[data-now]").click(); true`); await until(() => N2.state === "matched", 5000); N = connectRoom({ base: BASE, code: N2.code, name: "Nils", ticket: N2.ticket, commit: N2.commit, seed: "0f0f0f0f0f0f0f0e" });
  check(await until(() => b.q(`location.hash === "#tisch" && document.querySelectorAll("#hand .c").length > 0`), 8000), "„Jetzt mit Bots starten“ → sofort am Tisch");
  check(Date.now() - tNow < 4000, `ohne Warten (${Date.now() - tNow} ms bis zur Hand)`);
  const badges = await b.q(`[...document.querySelectorAll(".seat .badge")].map(x => x.textContent)`);
  check(badges.filter(x => /Bot/.test(x)).length === 2, "zwei Bots, als Bot markiert " + JSON.stringify(badges));
  // während der Einsatz läuft: keine neue Suche, Einladung verlässt die Partie nicht still
  await b.q(`location.hash = "#lobby"; true`); await sleep(800);
  await b.q(`document.querySelector(".playbox [data-play]").click(); true`); await sleep(900);
  check(await b.q(`!document.querySelector(".searching") && /^#(tisch|online-)/.test(location.hash)`), "keine neue Suche, solange der Einsatz läuft – Spielen führt zurück an den Tisch (" + await b.q(`location.hash`) + ")");
  await b.q(`location.hash = "#online-ABCDE"; true`); await sleep(800);
  check(await b.q(`/noch eine Online-Partie/.test(document.body.innerText)`), "Einladung: Hinweis statt still verlassen");
  await b.q(`document.querySelector("[data-back]").click(); true`);
  check(await until(() => b.q(`location.hash === "#tisch" && document.querySelectorAll("#hand .c").length > 0`), 8000), "zurück an den Tisch");
  await sleep(1500);
  await b.q(`document.querySelector("#tMenu").click(); true`); await sleep(500);
  await b.q(`document.querySelector('#modal [data-m="resign"]').click(); true`); await sleep(500);
  const note = await b.q(`document.querySelector("#modal")?.innerText || ""`);
  check(/zahlst 105 Chips/.test(note), "Verlassen-Frage nennt den Einsatz: " + JSON.stringify(note.replace(/\s+/g, " ").slice(0, 160)));
  await b.q(`document.querySelector('#modal [data-y]').click(); true`);
  await until(() => b.q(`location.hash === "#lobby"`), 5000);
  const c1 = (await prof()).wallet.chips;
  const l1 = (await prof()).stats.chipsLost;   // über die Statistik: die fünfte Partie kann zugleich eine Belohnung bringen
  check(l1 - l0 === maxLoss(QUICK_TABLES[0]) && c1 >= c0 - maxLoss(QUICK_TABLES[0]), `Höchstverlust abgezogen (${c0} → ${c1}, verloren ${l1 - l0}, maxLoss ${maxLoss(QUICK_TABLES[0])})`);

  // 3) offener Einsatz, Raum vergessen → beim Start abgerechnet
  await b.q(`(() => { const p = JSON.parse(localStorage.getItem("fk:profil")); p.onlinePending = { code: "ZZZZZ", stake: 4, mode: "grund", at: Date.now() - 5 * 3600e3 }; localStorage.setItem("fk:profil", JSON.stringify(p)); localStorage.removeItem("fk:online"); })(); true`);
  await b.cmd("Page.reload", {}); await sleep(1500);
  const p3 = await prof();
  check(p3.onlinePending === null && p3.wallet.chips === c1 - maxLoss(QUICK_TABLES[1]), `liegengebliebener Einsatz beim Start abgerechnet (${c1} → ${p3.wallet.chips})`);
  check(!b.realErrors().length, "keine Fehler " + JSON.stringify(b.realErrors()));
} finally { N?.close(); await b.close?.(); srv.kill(); }
console.log(bad ? `✘ ${bad} Probleme` : "✔ Schnelles-Spiel-Test bestanden"); process.exit(0);
