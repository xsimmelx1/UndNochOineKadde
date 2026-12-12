// Ablauf-Tests im Headless-Chrome mit echten Fingertipps und Tastatureingaben:
// laufende Partie nicht ersetzbar, Aufgeben aus der Lobby rechnet ab, Pause hält Bots an, Zurück-Taste ohne Schleife,
// Import/Zurücksetzen speichern weiter, Export-Dialog. Aufruf (Server muss laufen): node tools/flowtest.mjs [outdir]
import { open, goto, sleep } from "./cdp.mjs";
import { humanStep, playUntilBot } from "./player.mjs";
const out = process.argv[2] || process.env.TEMP + "/claude";
const b = await open({ w: 844, h: 390 });
let fails = 0;
const check = (ok, msg) => { console.log((ok ? "  ✔ " : "  ✘ ") + msg); if (!ok) fails++; };
const prof = () => b.q(`JSON.parse(localStorage.getItem("fk:profil"))`);
const title = () => b.q(`document.querySelector("#modal:not([hidden]) .sheet h2")?.textContent || ""`);
const base = { v: 2, name: "Test", wallet: { chips: 5000, supplies: [], dailyLast: null, dailyCount: 0 }, exp: 2000, settings: { sound: false, speed: "schnell", turnTime: 0, botLevel: "gemischt", playerSeed: "" } };
const ctrlA = async () => { for (const type of ["keyDown", "keyUp"]) await b.cmd("Input.dispatchKeyEvent", { type, key: "a", code: "KeyA", windowsVirtualKeyCode: 65, modifiers: 2 }); };
const settingsPage = () => b.tap(`#topbar [data-go="einst"]`, { wait: 600 });
const lobbyPage = () => b.tap(`#topbar [data-go="lobby"]`, { wait: 600 });
try {
  await goto(b, "http://127.0.0.1:8765/index.html#lobby", 800);
  await b.q(`localStorage.clear(); localStorage.setItem("fk:profil", ${JSON.stringify(JSON.stringify(base))}); true`);
  await b.cmd("Page.reload", { ignoreCache: true }); await sleep(1500);

  console.log("1) Laufende Partie lässt sich nicht durch eine neue ersetzen");
  await b.tap(`[data-mode="grund"]`, { wait: 250 }); await b.tap("[data-practice]", { wait: 600 });
  await b.tap(`[data-t="4"]`, { wait: 200 });                  // ×20
  await b.tap("[data-start]", { wait: 3000 });
  const run1 = (await prof()).running;
  check(run1 && run1.tableIdx === 4, "Partie ×20 läuft");
  await b.q(`history.back(); true`); await sleep(1200);
  check(await b.q(`location.hash === "#lobby" && !!document.querySelector("[data-resume]")`), "Zurück → Lobby mit „Partie läuft“");
  await b.tap(`[data-mode="doppel"]`, { wait: 250 }); await b.tap("[data-practice]", { wait: 700 });
  check(await title() === "Es läuft noch eine Partie", "Neuer Modus zeigt „Es läuft noch eine Partie“");
  await b.shot(out + "/flow-laeuft.png");
  const chipsBefore = (await prof()).wallet.chips;
  await b.tap("#modal [data-y]", { wait: 1500 });
  const p1 = await prof();
  check(!p1.running, "Aufgeben aus der Lobby beendet die Partie");
  check(p1.wallet.chips < chipsBefore && chipsBefore - p1.wallet.chips <= 100 + 1500, `Verlust abgerechnet (${chipsBefore} → ${p1.wallet.chips}, max. 1.600)`);
  check(p1.stats.games === 1 && p1.exp === 2000, "zählt als Partie, aber ohne Erfahrung");
  check(await b.q(`document.querySelector(".result h2")?.textContent === "Aufgegeben"`), "Ergebnis „Aufgegeben“ angezeigt");
  check(p1.fair.length === 1, "Fairness-Eintrag gespeichert");
  await b.tap(".result details summary", { wait: 300 });
  await b.tap("[data-verify]", { wait: 900 });
  check(/✔.*✔.*✔/s.test(await b.q(`document.querySelector("#vres")?.textContent || ""`)), "Nachrechnen der aufgegebenen Partie ✔✔✔");

  console.log("2) Zurück-Taste nach dem Ergebnis: keine Schleife über den Tisch");
  await b.tap(`.result [data-go="lobby"]`, { wait: 500 });
  const hs = [];
  for (let i = 0; i < 4; i++) { await b.q(`history.back(); true`); await sleep(600); hs.push(await b.q(`location.href.split("#")[1] ?? ""`)); }
  check(!hs.includes("tisch"), "Verlauf rückwärts: " + JSON.stringify(hs));
  await goto(b, "http://127.0.0.1:8765/index.html#lobby", 1200);

  console.log("3) Pause hält die Bots an");
  await b.tap(`[data-mode="grund"]`, { wait: 250 }); await b.tap("[data-practice]", { wait: 600 });
  await b.tap(`[data-t="0"]`, { wait: 200 });
  await b.tap("[data-start]", { wait: 3500 });
  check(await playUntilBot(b, sleep), "selbst gespielt, bis ein Bot dran ist");
  await b.tap("#tMenu", { wait: 300 });
  const l0 = (await prof()).running.log.length;
  await sleep(5000);
  const l1 = (await prof()).running.log.length;
  check(l0 === l1 && await title() === "Pause", `5 s Pause: keine Züge (${l0} → ${l1}), Menü bleibt offen`);
  await b.tap('[data-m="on"]', { wait: 200 });
  let moved = false;
  for (let i = 0; i < 40 && !moved; i++) { await humanStep(b); await sleep(400); moved = (await prof()).running?.log.length > l1; }
  check(moved, "nach „Weiterspielen“ geht es weiter");
  // Regeln-Dialog während eines Bot-Zugs bleibt offen
  await playUntilBot(b, sleep);
  await b.tap("#tMenu", { wait: 300 }); await b.tap('[data-m="rules"]', { wait: 4000 });
  check(await b.q(`!document.querySelector("#modal").hidden && /Regeln/.test(document.querySelector("#modal").textContent)`), "Regeln-Dialog wird von Bot-Zügen nicht geschlossen");
  await b.tapAt(8, 8); await sleep(300);                         // neben den Dialog tippen schließt ihn
  check(await b.q(`document.querySelector("#modal").hidden`), "Tippen neben den Dialog schließt ihn");
  // Aufgeben am Tisch mit Bestätigung
  await b.tap("#tMenu", { wait: 300 }); await b.tap('[data-m="resign"]', { wait: 300 });
  check(await title() === "Wirklich aufgeben?", "Aufgeben fragt nach");
  await b.tap("#modal [data-y]", { wait: 2500 });
  const p3 = await prof();
  check(!p3.running && p3.stats.games === 1, "Aufgeben auf dem Übungstisch: beendet, zählt nicht als Partie");

  console.log("4) Import und Zurücksetzen – danach wird weiter gespeichert");
  await b.tap(`.result [data-go="lobby"]`, { wait: 500 });
  await settingsPage();
  await b.tap('[data-x="export"]', { wait: 500 });
  const exported = await b.q(`document.querySelector("#modal textarea")?.value || ""`);
  check(exported.includes('"farbkaskade"'), "Export-Dialog zeigt den Spielstand-Text");
  await b.tap("#modal [data-ok]", { wait: 200 });
  const imp = JSON.parse(exported); imp.profile.name = "Importiert"; imp.profile.exp = 300; imp.profile.wallet.chips = 1234;
  await b.tap('[data-x="import"]', { wait: 300 });
  await b.tap("#modal textarea", { wait: 100 }); await b.type(JSON.stringify(imp));
  await b.tap("#modal [data-t]", { wait: 600 });
  const p4 = await prof();
  check(p4.name === "Importiert" && p4.wallet.chips === 1234, "Import übernommen");
  await b.tap("#nm", { wait: 100 }); await ctrlA(); await b.type("NachImport"); await sleep(200);
  await lobbyPage();
  await b.tap(`[data-mode="grund"]`, { wait: 250 }); await b.tap("[data-practice]", { wait: 600 }); await b.tap(`[data-t="0"]`, { wait: 200 }); await b.tap("[data-start]", { wait: 2500 });
  const p5 = await prof();
  check(p5.name === "NachImport" && !!p5.running && p5.gameNo === imp.profile.gameNo + 1, "nach Import: Name, laufende Partie und Partie-Nr. werden gespeichert");
  await b.cmd("Page.reload", { ignoreCache: true }); await sleep(1500);
  check(!!(await prof()).running, "laufende Partie übersteht Neuladen nach Import");
  // kaputter Import
  await b.q(`history.back(); true`); await sleep(800);
  await settingsPage();
  await b.tap('[data-x="import"]', { wait: 300 });
  await b.tap("#modal textarea", { wait: 100 }); await b.type('{"wallet":{"chips":"viel"},"fair":"x","stats":{"history":5}}');
  await b.tap("#modal [data-t]", { wait: 500 });
  const p6 = await prof();
  check(p6.wallet.chips === 500 && Array.isArray(p6.fair) && Array.isArray(p6.stats.history), "unsinniger Import wird bereinigt (Chips 500, Listen leer)");
  await b.tap(`#topbar [data-go="profil"]`, { wait: 600 });
  await b.tap(".back", { wait: 500 }); await b.tap(`.tile[data-go="fair"]`, { wait: 600 });
  // Zurücksetzen
  await settingsPage();
  await b.tap('[data-x="reset"]', { wait: 300 }); await b.tap("#modal [data-y]", { wait: 800 });
  await b.tap(`[data-mode="grund"]`, { wait: 250 }); await b.tap("[data-practice]", { wait: 600 }); await b.tap("[data-start]", { wait: 2500 });
  const p7 = await prof();
  check(p7.exp === 0 && p7.gameNo === 1 && !!p7.running, "nach Zurücksetzen wird die neue Partie gespeichert");

  console.log("5) Beschädigter Spielstand wird gesichert, nicht überschrieben");
  await b.q(`localStorage.setItem("fk:profil", "{kaputt"); true`);
  await b.cmd("Page.reload", { ignoreCache: true }); await sleep(1200);
  check(await b.q(`Object.keys(localStorage).some(k => k.startsWith("fk:profil:defekt:") && localStorage.getItem(k) === "{kaputt")`), "Sicherung fk:profil:defekt:* angelegt");

  if (b.tapFails.length) { console.log("Tipp-Fehler:\n  " + b.tapFails.join("\n  ")); fails += b.tapFails.length; }
  console.log("Fehler in der Konsole:", b.realErrors().join("\n") || "keine");
  if (b.realErrors().length) fails++;
} finally { b.close(); }
console.log(fails ? `\n${fails} Prüfungen fehlgeschlagen` : "\nAlle Ablauf-Prüfungen bestanden.");
process.exit(fails ? 1 : 0);
