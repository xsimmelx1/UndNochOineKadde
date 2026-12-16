// Spieltest im Headless-Chrome mit echten Fingertipps: Lobby → Tischwahl → komplette Partie → Ergebnis → Nachrechnen → alle Seiten.
// Aufruf: node tools/uitest.mjs [modus] [outdir]   Optionen: ALLES=1 (alle Sonderkarten/Hausregeln, FORCE=1 auch Zwangsspiel), NOCALL=1, TURN=10, REDUCED=1, GL=1 (3D-Tisch erzwingen, auch ohne Grafikchip)
import { open, goto, sleep } from "./cdp.mjs";
import { humanStep } from "./player.mjs";
const mode = process.argv[2] || "grund", out = process.argv[3] || process.env.TEMP + "/claude";
const b = await open({ w: 844, h: 390, gpu: !!process.env.GL, dpr: process.env.GL ? 2 : 1 });   // GL=1: mit echter Grafikkarte (3D-Tisch)
const log = [];
let fails = 0;
if (process.env.REDUCED) await b.cmd("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
try {
  await goto(b, "http://127.0.0.1:8765/index.html#lobby", 800);
  // schnelles Tempo, hohes Level für alle Modi, genug Chips
  await b.q(`localStorage.clear(); const p = { v: 2, name: "Test", wallet: { chips: 5000, supplies: [], dailyLast: null, dailyCount: 0 }, exp: 2000, settings: { sound: false, speed: "schnell", turnTime: ${+(process.env.TURN || 0)}, botLevel: "gemischt", playerSeed: "" } }; localStorage.setItem("fk:profil", JSON.stringify(p)); ${process.env.GL ? `localStorage.setItem("fk:gl", "${process.env.GL}");` : ""} true`);
  await b.cmd("Page.reload", { ignoreCache: true }); await sleep(1500);
  await b.shot(out + "/ui-lobby.png");
  // „Spielen“ startet sofort gegen Bots (ohne Server); nur das Labor öffnet vorher seine Auswahl
  await b.tap(`[data-mode="${mode}"]`, { wait: 250 }); await b.tap("[data-play]", { wait: 700 });
  const sheet = await b.q(`!!document.querySelector("#modal [data-start]")`);
  if (sheet && process.env.ALLES) {
    const keys = await b.q(`[...document.querySelectorAll("[data-sp],[data-h]")].filter(x => !x.classList.contains("on") && (${process.env.FORCE ? "true" : "x.dataset.h !== \"force\""})).map(x => x.dataset.sp ? '[data-sp="' + x.dataset.sp + '"]' : '[data-h="' + x.dataset.h + '"]')`);
    for (const k of keys) await b.tap(k, { wait: 120 });
    console.log("Schalter an:", await b.q(`[...document.querySelectorAll("[data-sp].on,[data-h].on")].map(x => x.dataset.sp || x.dataset.h).join(" ")`));
  }
  if (sheet) { await b.shot(out + "/ui-sheet.png"); await b.tap("[data-start]", { wait: 2500 }); } else await sleep(1800);
  await b.shot(out + "/ui-table.png");
  let steps = 0, shotMid = false, res;
  const t0 = Date.now();
  while (Date.now() - t0 < 300000) {
    res = await humanStep(b, { nocall: !!process.env.NOCALL });
    if (res === "done") break;
    if (res.startsWith("fehl:")) { fails++; if (fails > 5) break; }
    if (!["wait", "idle", "modal?"].includes(res)) { steps++; log.push(res); }
    if (steps === 6 && !shotMid) { shotMid = true; await b.shot(out + "/ui-mid.png"); }
    await sleep(["wait", "idle"].includes(res) ? 250 : 450);
  }
  await sleep(1500);
  await b.shot(out + "/ui-result.png");
  console.log("Ergebnis:", res, "– Aktionen:", steps, log.slice(-12).join(","));
  const info = await b.q(`JSON.stringify({ chips: JSON.parse(localStorage.getItem("fk:profil")).wallet.chips, games: JSON.parse(localStorage.getItem("fk:profil")).stats.games, running: !!JSON.parse(localStorage.getItem("fk:profil")).running })`);
  console.log("Profil:", info);
  // Fairness-Bereich aufklappen und nachrechnen – so wie ein Mensch
  await b.tap(".result details summary", { wait: 300 });
  await b.tap("[data-verify]", { wait: 900 });
  const v = await b.q(`(document.querySelector("#vres") || {}).textContent || "kein #vres, hash=" + location.hash`);
  console.log("Prüfung:", v);
  if (!/✔.*✔.*✔/s.test(v)) fails++;
  // alle Seiten über ihre Knöpfe erreichen
  for (const [sel, name] of [[`[data-go="lobby"]`, "lobby2"], [`.tile[data-go="profil"]`, "profil"], [".back", null], [`.tile[data-go="regeln"]`, "regeln"], [".back", null], [`.tile[data-go="fair"]`, "fair"], [".back", null], [`.tile[data-go="turnier"]`, "turnier"], [".back", null], [`#topbar [data-go="einst"]`, "einst"]]) {
    if (!await b.tap(sel, { wait: 500 })) fails++;
    if (name) await b.shot(out + `/ui-${name}.png`);
  }
  if (b.tapFails.length) { console.log("Tipp-Fehler:\n  " + b.tapFails.join("\n  ")); fails += b.tapFails.length; }
  console.log("Fehler:", b.realErrors().join("\n") || "keine");
  if (b.realErrors().length) fails++;
} finally { b.close(); }
console.log(fails ? `\n✘ ${fails} Probleme` : "\n✔ Spieltest bestanden");
process.exit(fails ? 1 : 0);
