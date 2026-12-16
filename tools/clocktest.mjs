// Partie-Uhr wie im Original: Uhr läuft, Restzeit übersteht Neuladen, letzte Minute (Zugzeit 6 s), zwei verpasste Züge → Auto-Play,
// „Selbst spielen“ schaltet es ab, bei 0:00 werden alle Hände aufgedeckt und nach Punkten gewertet. Aufruf: node tools/clocktest.mjs
import { open, goto, sleep } from "./cdp.mjs";
import { humanStep } from "./player.mjs";
const b = await open({ w: 844, h: 390 });
let fails = 0;
const check = (ok, msg) => { console.log((ok ? "  ✔ " : "  ✘ ") + msg); if (!ok) fails++; };
const prof = () => b.q(`JSON.parse(localStorage.getItem("fk:profil"))`);
const clock = () => b.q(`document.querySelector("#clock")?.textContent || ""`);
const secs = t => { const m = /(\d+):(\d\d)/.exec(t); return m ? +m[1] * 60 + +m[2] : NaN; };
try {
  await goto(b, "http://127.0.0.1:8765/index.html#lobby", 800);
  await b.q(`localStorage.clear(); localStorage.setItem("fk:profil", JSON.stringify({ v: 2, name: "Test", wallet: { chips: 900, supplies: [] }, exp: 0,
    settings: { sound: false, speed: "schnell", turnTime: 10, matchTime: 180 } })); true`);
  await b.cmd("Page.reload", { ignoreCache: true }); await sleep(1200);
  await b.tap(`[data-mode="grund"]`, { wait: 250 }); await b.tap("[data-play]", { wait: 3500 });
  const c0 = secs(await clock()); await sleep(2200); const c1 = secs(await clock());
  check(c0 <= 180 && c1 < c0, `Uhr läuft (${c0} s → ${c1} s)`);
  // Pause hält die Uhr an
  await b.tap("#tMenu", { wait: 400 }); const p0 = secs(await clock()); await sleep(2200); const p1 = secs(await clock());
  check(p0 === p1, `Uhr steht in der Pause (${p0} → ${p1})`);
  await b.tap('[data-m="on"]', { wait: 400 });
  let n = 0; while (n < 2) { const r = await humanStep(b); if (!["wait", "idle", "modal?"].includes(r)) n++; await sleep(400); }
  // Restzeit auf 64 s setzen und neu laden: Fortsetzen übernimmt sie
  // (die App sichert beim Verlassen selbst die Restzeit – darum erst in die Lobby, dann den Stand ändern)
  await b.q(`location.hash = "#lobby"; true`); await sleep(800);
  check(await b.q(`!document.querySelector(".table")`), "Tisch beim Wechsel in die Lobby geschlossen");
  await b.q(`(() => { const p = JSON.parse(localStorage.getItem("fk:profil")); const r = p.running; r.clockLeft = 58000; if (r.room) r.room.clockStart = r.room.at - (r.cfg.matchTime * 1000 - 58000); localStorage.setItem("fk:profil", JSON.stringify(p)); return true; })()`);
  await b.cmd("Page.reload", { ignoreCache: true }); await sleep(1500);
  if (await b.q(`!!document.querySelector("[data-resume]")`)) await b.tap("[data-resume]", { wait: 1200 });
  const r0 = secs(await clock());
  check(r0 <= 58 && r0 >= 52, `Restzeit nach Neuladen übernommen (${r0} s)`);
  // Nichts tun: in der letzten Minute 6 s Zugzeit, nach zwei verpassten Zügen übernimmt Auto-Play
  let low = false, auto = false, maxTurn = 0, t0;
  for (let i = 0; i < 160 && !auto; i++) {
    const st = await b.q(`({ low: document.querySelector("#clock")?.classList.contains("low"), auto: !document.querySelector("#autoplay").hidden, t: +(document.querySelector("#timer:not([hidden]) span")?.textContent || 0) })`);
    low ||= st.low; auto = st.auto; maxTurn = Math.max(maxTurn, st.t);
    await sleep(250);
  }
  check(low, "letzte Minute markiert");
  check(maxTurn > 0 && maxTurn <= 6, `Zugzeit in der letzten Minute höchstens 6 s (gesehen ${maxTurn})`);
  check(auto, "nach zwei verpassten Zügen Auto-Play an");
  const logA = (await prof()).running?.log.length || 0; await sleep(6000); const logB = (await prof()).running?.log.length || 0;
  check(logB > logA, `Auto-Play spielt weiter (Log ${logA} → ${logB})`);
  for (let i = 0; i < 60 && await b.q(`!document.querySelector("#modal").hidden`); i++) await sleep(250);   // eine +4-Nachfrage liegt über dem Knopf
  await b.tap("#autoplay", { wait: 400 });
  check(await b.q(`document.querySelector("#autoplay").hidden`), "„Selbst spielen“ schaltet Auto-Play ab");
  // Bis zum Ende selbst spielen; erwartet: Ende durch Zeit (oder vorher leere Hand)
  let r = ""; t0 = Date.now();
  while (Date.now() - t0 < 90000) {
    r = await humanStep(b); if (r === "done") break; await sleep(300);
  }
  let p = await prof();
  check(r === "done" && p.stats.games === 1 && !p.running, "Partie 1 beendet und abgerechnet");
  // Partie 2: kurz vor 0:00 fortsetzen, die Uhr beendet die Partie
  await b.tap(`.result [data-go="lobby"]`, { wait: 800 });
  await b.tap(`[data-mode="grund"]`, { wait: 250 }); await b.tap("[data-play]", { wait: 3500 });
  n = 0; while (n < 2) { const r2 = await humanStep(b); if (r2 === "done") break; if (!["wait", "idle", "modal?"].includes(r2)) n++; await sleep(400); }
  await b.q(`location.hash = "#lobby"; true`); await sleep(800);
  await b.q(`(() => { const p = JSON.parse(localStorage.getItem("fk:profil")); p.running.clockLeft = 8000; delete p.running.room; localStorage.setItem("fk:profil", JSON.stringify(p)); return true; })()`);
  await b.cmd("Page.reload", { ignoreCache: true }); await sleep(1500);
  if (await b.q(`!!document.querySelector("[data-resume]")`)) await b.tap("[data-resume]", { wait: 800 });
  let sawPts = false, sawFaces = false; t0 = Date.now(); r = "";
  while (Date.now() - t0 < 40000) {
    const st = await b.q(`({ pts: document.querySelectorAll(".table .pts").length, faces: [...document.querySelectorAll(".seat .fan i")].filter(i => i.dataset.id).length })`);
    sawPts ||= st.pts >= 4; sawFaces ||= st.faces > 0;
    if (await b.q(`!!document.querySelector(".result")`)) { r = "done"; break; }
    await sleep(150);
  }
  p = await prof();
  const res = await b.q(`document.querySelector(".result")?.textContent || ""`);
  check(r === "done" && p.stats.games === 2 && !p.running, "Partie 2 durch die Uhr beendet und abgerechnet");
  check(/Zeit abgelaufen/.test(res), "Ergebnis nennt den Zeitablauf");
  check(sawPts && sawFaces, `Hände aufgedeckt (${sawFaces}) und Punkte an allen Plätzen (${sawPts})`);
  check(p.fair[0].log.at(-1)?.t === "timeup", "Zeitablauf steht im Protokoll (nachprüfbar)");
  await b.q(`document.querySelector(".result details").open = true; true`);
  await b.tap("[data-verify]", { wait: 1500 });
  const vr = await b.q(`document.querySelector("#vres")?.textContent || ""`);
  check(vr.length > 0 && !vr.includes("✘"), "Nachrechnen bestätigt die Partie: " + vr.replace(/\s+/g, " ").slice(0, 120));
  if (b.tapFails.length) { console.log("Tipp-Fehler:\n  " + b.tapFails.join("\n  ")); fails += b.tapFails.length; }
  console.log("Fehler:", b.realErrors().join("\n") || "keine");
  if (b.realErrors().length) fails++;
} finally { b.close(); }
console.log(fails ? `\n✘ ${fails} Probleme` : "\n✔ Uhr-Test bestanden");
process.exit(fails ? 1 : 0);
