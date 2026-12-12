// Screenshot des Tischs auf kleinem Bildschirm (Kartenrückseiten, Knopfleiste). Aufruf: node tools/shotsmall.mjs <datei.png>
import { open, goto, sleep } from "./cdp.mjs";
const b = await open({ w: 360, h: 640 });
try {
  await goto(b, "http://127.0.0.1:8765/index.html#lobby", 800);
  await b.q(`localStorage.clear(); localStorage.setItem("fk:profil", JSON.stringify({ v: 2, name: "Maximilian Lang", wallet: { chips: 5000, supplies: [] }, exp: 2000, settings: { sound: false, speed: "schnell", turnTime: 10 } })); true`);
  await b.cmd("Page.reload", { ignoreCache: true }); await sleep(1500);
  await b.click(`[data-mode="grund"]`); await sleep(250); await b.click("[data-practice]"); await sleep(600); await b.click("[data-start]"); await sleep(4500);
  await b.shot(process.argv[2]);
  console.log("Rückseite gefüllt:", await b.q(`(() => { const r = document.querySelector("#drawpile .c svg rect:nth-of-type(2)"); return getComputedStyle(r).fill; })()`));
  console.log("Fehler:", b.realErrors().join("\n") || "keine");
} finally { b.close(); }
