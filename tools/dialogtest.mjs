// Browser-Prüfungen aus der zweiten Gesamtprüfung: Dialoge mittig und bedienbar, verdrängte Auswahl kommt wieder,
// Zurück-Taste nach mehreren Partien, Hintergrund pausiert, Meldungen bei „Bewegung reduzieren“, Quer- und Tablet-Format.
// Aufruf (Server muss laufen): node tools/dialogtest.mjs [outdir]
import { open, goto, sleep } from "./cdp.mjs";
import { humanStep, playUntilBot } from "./player.mjs";
const out = process.argv[2] || process.env.TEMP + "/claude";
let fails = 0;
const check = (ok, msg) => { console.log((ok ? "  ✔ " : "  ✘ ") + msg); if (!ok) fails++; };
const URL = "http://127.0.0.1:8765/index.html";
const base = { v: 2, name: "Test", wallet: { chips: 5000, supplies: [], dailyLast: null, dailyCount: 0 }, exp: 2000,
  settings: { sound: false, speed: "schnell", turnTime: 0, botLevel: "gemischt", playerSeed: "" }, last: { mode: "labor", table: {}, house: { sevenZero: true }, specials: [] } };   // Hausregeln gibt es nur noch im Labor
const errors = [];
async function fresh(b, prof = base) {
  await goto(b, URL + "#lobby", 800);
  await b.q(`localStorage.clear(); localStorage.setItem("fk:profil", ${JSON.stringify(JSON.stringify(prof))}); true`);
  await b.cmd("Page.reload", { ignoreCache: true }); await sleep(1500);
}
const prof = b => b.q(`JSON.parse(localStorage.getItem("fk:profil"))`);
// Ist der Dialog vollständig im Bild?
const inView = b => b.q(`(() => { const m = document.querySelector("#modal"), sh = m.querySelector(".sheet"); if (m.hidden || !sh) return "zu";
  const r = sh.getBoundingClientRect(); return getComputedStyle(m).transform === "none" && r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 ? "ok" : JSON.stringify([r.left, r.top, r.right, r.bottom]); })()`);
async function resignNow(b) {
  await b.click("#tMenu"); await sleep(300); await b.click('[data-m="resign"]'); await sleep(300); await b.click("#modal [data-y]"); await sleep(2200);
}

{
  const b = await open({ w: 844, h: 390 });
  try {
    await fresh(b);
    console.log("1) Dialoge stehen mittig im Bild");
    await b.tap(`#topbar [data-go="einst"]`, { wait: 700 });
    await b.tap('[data-x="reset"]');
    check(await inView(b) === "ok", "Zurücksetzen-Dialog vollständig sichtbar (" + await inView(b) + ")");
    await b.shot(out + "/dlg-reset.png");
    await b.click("#modal [data-n]"); await sleep(200);
    await b.tap(`#topbar .logo`, { wait: 600 }); await b.tap(`.game[data-go="lobby"]`, { wait: 700 });
    await b.click(`[data-mode="labor"]`); await sleep(250); await b.click("[data-play]"); await sleep(700); await b.click("#modal [data-start]"); await sleep(3500);
    await b.click("#tMenu"); await sleep(400);
    check(await inView(b) === "ok", "Pause-Menü vollständig sichtbar");
    await b.shot(out + "/dlg-pause.png");
    // Tab bleibt im Dialog
    const tabs = [];
    for (let i = 0; i < 6; i++) { await b.cmd("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 }); await b.cmd("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 }); tabs.push(await b.q(`!!document.activeElement.closest("#modal")`)); }
    check(tabs.every(Boolean), "Tab-Taste bleibt im Dialog " + JSON.stringify(tabs));
    await b.click('[data-m="on"]'); await sleep(300);

    console.log("2) Verdrängte Auswahl kommt nach der Pause wieder");
    let seen = false;
    for (let i = 0; i < 120 && !seen; i++) {
      // 7 auf der Hand und spielbar? Dann antippen und noch im Flug der Karte das Menü öffnen
      const seven = await b.q(`!!document.querySelector("#hint.me") && !document.querySelector("#modal:not([hidden])") && [...document.querySelectorAll("#hand .c.ok")].some(c => /(^| )7(,|$)/.test(c.getAttribute("aria-label")))`);
      let st = "zug";
      if (seven) { await b.playPick(`[...document.querySelectorAll("#hand .c.ok")].find(c => /(^| )7(,|$)/.test(c.getAttribute("aria-label")))`, { wait: 0 }); await b.tap("#tMenu", { wait: 0 }); st = "sieben"; }
      else { const r = await humanStep(b); if (r === "done") break; }
      if (st === "sieben") {
        seen = true; await sleep(400);
        const wasMenu = await b.q(`document.querySelector("#modal .sheet h2")?.textContent`);
        await b.click('[data-m="rules"]'); await sleep(600);
        await b.tapAt(8, 8); await sleep(1500);
        const pend = await b.q(`(() => { const m = document.querySelector("#modal"); return m.hidden ? "kein Dialog" : m.querySelector("h2")?.textContent || "?"; })()`);
        check(wasMenu === "Pause" && /tausch/i.test(pend), `7 gelegt → Menü → Regeln → zu: Tauschauswahl wieder da („${pend}“)`);
        await b.shot(out + "/dlg-target-back.png");
      }
      await sleep(350);
    }
    if (!seen) console.log("  (keine 7 bekommen – Prüfung 2 übersprungen)");
    await b.tap("#modal [data-q]", { optional: true, wait: 800 });

    console.log("3) App im Hintergrund: Spiel hält an");
    if (!(await prof(b)).running) {                              // Partie in Teil 2 schon zu Ende gespielt → neue starten
      await sleep(1500);
      await b.tap(`.result [data-go="lobby"]`, { wait: 600 });
      await b.tap(`[data-mode="grund"]`, { wait: 250 }); await b.tap("[data-play]", { wait: 3500 });
    }
    await playUntilBot(b, sleep);
    await b.q(`Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange")); true`);
    const l0 = (await prof(b)).running?.log.length;
    await sleep(4000);
    const l1 = (await prof(b)).running?.log.length;
    await b.q(`Object.defineProperty(document, "hidden", { configurable: true, get: () => false }); document.dispatchEvent(new Event("visibilitychange")); true`);
    let l2 = l1;
    for (let i = 0; i < 20 && l2 === l1; i++) { await sleep(400); l2 = (await prof(b)).running?.log.length; }
    check(l0 === l1 && l2 > l1, `4 s im Hintergrund keine Züge (${l0} → ${l1}), danach geht es weiter (${l2})`);

    console.log("4) Zurück-Taste nach zwei Partien");
    await resignNow(b);
    check(await b.q(`location.hash === "#lobby" && document.querySelector(".result h2")?.textContent === "Aufgegeben"`), "Ergebnis steht auf #lobby");
    await b.click("[data-again]"); await sleep(800);    // „Nochmal“ wie „Spielen“ – im Labor erst dessen Auswahl
    if (await b.q(`!!document.querySelector("#modal:not([hidden]) [data-start]")`)) await b.click("#modal [data-start]");
    await sleep(2500);
    await resignNow(b);
    const len = await b.q(`history.length`);
    await b.q(`history.back(); true`); await sleep(900);
    const after = await b.q(`({ h: location.hash, res: !!document.querySelector(".result") })`);
    check(after.h === "#einst" || !after.res, `ein „Zurück“ verlässt das Ergebnis (Verlauf ${len}, jetzt ${JSON.stringify(after)})`);
    errors.push(...b.realErrors(), ...b.tapFails);
  } finally { b.close(); }
}

{
  console.log("5) „Bewegung reduzieren“: Meldungen bleiben lesbar");
  const b = await open({ w: 844, h: 390, port: 9334 });
  try {
    await b.cmd("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await fresh(b);
    const vis = await b.q(`(async () => { const fx = await import("./ui/fx.js"); fx.bubble("Test", new DOMRect(100, 300, 50, 50)); await new Promise(r => setTimeout(r, 700));
      const el = document.querySelector("body > .bubble"); return el ? +getComputedStyle(el).opacity : -1; })()`);
    check(vis > 0.9, "Sprechblase nach 0,7 s noch sichtbar (Deckkraft " + vis + ")");
    errors.push(...b.realErrors(), ...b.tapFails);
  } finally { b.close(); }
}

for (const [w, h, name] of [[390, 844, "hochkant"], [1024, 768, "tablet"], [640, 360, "klein"], [1280, 720, "breit"]]) {
  console.log(`6) Tisch ${w}×${h} (${name})`);
  const b = await open({ w, h, port: 9335 });
  try {
    await fresh(b);
    await b.click(`[data-mode="grund"]`); await sleep(250); await b.click("[data-play]"); await sleep(4500);
    if (name === "hochkant") {                                        // Standard: hochkant wird gespielt; wer „Quer“ wählt, sieht den Hinweis und die Partie ruht
      const on = await b.q(`({ hint: getComputedStyle(document.querySelector(".rotate-hint")).display, raus: [...document.querySelectorAll(".seat .avatar, .seat .nm, #bigcall, #meinfo .avatar, #hand .c, .drawpile, .discard")].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1); }).map(e => e.className) })`);
      check(on.hint === "none" && !on.raus.length, `Hochkant: Tisch läuft ohne Hinweis, alles im Bild ${JSON.stringify(on.raus)}`); await b.shot(`${out}/tisch-${name}.png`);
      await b.q(`import("./ui/shell.js").then(m => { m.P.settings.lage = "quer"; m.hold(); return true; })`); await sleep(600);
      const st = await b.q(`({ hint: getComputedStyle(document.querySelector(".rotate-hint")).display, log: JSON.parse(localStorage.getItem("fk:profil")).running.log.length })`); await sleep(3000);
      const l2 = (await prof(b)).running.log.length; check(st.hint === "grid" && st.log === l2, `Ansicht „Quer“: Hinweis sichtbar, Spiel angehalten (${st.log} → ${l2})`);
      errors.push(...b.realErrors(), ...b.tapFails); continue;
    }
    const ov = await b.q(`(() => { const r = s => document.querySelector(s)?.getBoundingClientRect(); const a = r("#drawpile"), t = r(".tbar"), top = r(".seat.pos-top .avatar") || r(".seat .avatar"), hand = [...document.querySelectorAll("#hand .c")].map(e => e.getBoundingClientRect());
      const hit = (x, y) => x && y && x.left < y.right && y.left < x.right && x.top < y.bottom && y.top < x.bottom;
      const call = r("#bigcall"), me = r("#meinfo .avatar"), seats = [...document.querySelectorAll(".seat .avatar")].map(e => e.getBoundingClientRect());
      return { stapelÜberLeiste: hit(a, t), stapelÜberBot: hit(a, top), handRaus: hand.some(c => c.left < -2 || c.right > innerWidth + 2),
        handÜberKnopf: hand.some(c => hit(c, call)), handÜberIch: hand.some(c => hit(c, me)), botsÜberStapel: seats.some(s => hit(s, a) || hit(s, r("#discard"))) }; })()`);
    check(Object.values(ov).every(v => !v), "keine Überlappung / nichts abgeschnitten " + JSON.stringify(ov));
    await b.shot(`${out}/tisch-${name}.png`);
    errors.push(...b.realErrors(), ...b.tapFails);
  } finally { b.close(); }
}

console.log("Fehler (Konsole / Tippen):", errors.join("\n") || "keine");
if (errors.length) fails++;
console.log(fails ? `\n${fails} Prüfungen fehlgeschlagen` : "\nAlle Dialog-Prüfungen bestanden.");
process.exit(fails ? 1 : 0);
