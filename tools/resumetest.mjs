// Fortsetzen nach Neuladen (echte Fingertipps): Partie starten, ein paar Züge, neu laden, über das Banner fortsetzen, zu Ende spielen
import { open, goto, sleep } from "./cdp.mjs";
import { humanStep } from "./player.mjs";
const b = await open({ w: 844, h: 390 });
let fails = 0;
const check = (ok, msg) => { console.log((ok ? "  ✔ " : "  ✘ ") + msg); if (!ok) fails++; };
const prof = () => b.q(`JSON.parse(localStorage.getItem("fk:profil"))`);
try {
  await goto(b, "http://127.0.0.1:8765/index.html", 800);
  await b.q(`localStorage.clear(); localStorage.setItem("fk:profil", JSON.stringify({ v: 2, name: "Test", wallet: { chips: 900, supplies: [] }, exp: 0, settings: { sound: false, speed: "schnell" } })); true`);
  await b.cmd("Page.reload", { ignoreCache: true }); await sleep(1200);
  await b.tap(`[data-mode="grund"]`, { wait: 250 }); await b.tap("[data-practice]", { wait: 600 }); await b.tap("[data-start]", { wait: 2500 });
  let n = 0; while (n < 4) { const r = await humanStep(b); if (!["wait", "idle", "modal?"].includes(r)) n++; await sleep(500); }
  const before = (await prof()).running.log.length;
  const hand0 = await b.q(`[...document.querySelectorAll("#hand .c")].map(c => c.dataset.id).sort().join()`);
  await b.cmd("Page.reload", { ignoreCache: true }); await sleep(1500);
  const st = await b.q(`({ hash: location.hash, banner: !!document.querySelector("[data-resume]"), hand: [...document.querySelectorAll("#hand .c")].map(c => c.dataset.id).sort().join() })`);
  if (st.banner) await b.tap("[data-resume]", { wait: 1500 });
  const hand1 = await b.q(`[...document.querySelectorAll("#hand .c")].map(c => c.dataset.id).sort().join()`);
  const after = (await prof()).running?.log.length;
  check(hand1 === hand0 || after > before, `nach Neuladen dieselbe Partie (Log ${before} → ${after}, Hand ${hand1 === hand0 ? "gleich" : "weitergespielt"})`);
  const t0 = Date.now(); let r;
  while (Date.now() - t0 < 240000) { r = await humanStep(b); if (r === "done") break; if (r.startsWith("fehl:")) fails++; await sleep(["wait", "idle"].includes(r) ? 250 : 450); }
  const p = await prof();
  check(r === "done" && p.stats.games === 1 && !p.running, "Partie zu Ende gespielt und abgerechnet");
  if (b.tapFails.length) { console.log("Tipp-Fehler:\n  " + b.tapFails.join("\n  ")); fails += b.tapFails.length; }
  console.log("Fehler:", b.realErrors().join("\n") || "keine");
  if (b.realErrors().length) fails++;
} finally { b.close(); }
console.log(fails ? `\n✘ ${fails} Probleme` : "\n✔ Fortsetzen-Test bestanden");
process.exit(fails ? 1 : 0);
