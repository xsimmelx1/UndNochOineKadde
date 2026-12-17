// Zwei echte Browser gegeneinander über die echte Website und den echten Server (oder SITE=… für lokal).
// A (quer) legt einen Team-Raum an, B (hochkant) kommt per Einladungslink, beide spielen per Antippen.
// Unterwegs: Spruch kommt beim anderen an, B lädt mitten in der Partie neu und kommt zurück, B lässt zwei Züge
// verstreichen (Auto-Play) und spielt wieder selbst, A verlässt die Partie über das Menü, B spielt zu Ende.
// Danach: Beitritt per Code-Eingabe (Kleinschreibung), Gastgeber verlässt die Lobby.
// Aufruf: node tools/duotest.mjs   [SHOT=Ordner für Bildschirmfotos]
import { open, goto, sleep } from "./cdp.mjs";
const SITE = process.env.SITE || "https://xsimmelx1.github.io/UndNochOineKadde/";
const SHOT = process.env.SHOT;
let bad = 0; const check = (ok, m) => { console.log((ok ? "  ✔ " : "  ✘ ") + m); if (!ok) bad++; };
const until = async (f, ms = 20000) => { const t = Date.now(); while (!(await f())) { if (Date.now() - t > ms) return false; await sleep(250); } return true; };
const profile = name => JSON.stringify({ v: 3, name, wallet: { chips: 5000, supplies: [], dailyLast: null, dailyCount: 0 }, exp: 2000, settings: { sound: false, speed: "schnell", turnTime: 0, matchTime: 0, botLevel: "passend", playerSeed: "o", theme: "stube" } });
async function boot(b, name) {
  await goto(b, SITE + "index.html", 1500);
  await b.q(`localStorage.clear(); localStorage.setItem("fk:test", "1"); localStorage.setItem("fk:profil", ${JSON.stringify(profile(name))}); true`);
  await b.q(`history.replaceState(null, "", "#lobby"); true`); await b.cmd("Page.reload", { ignoreCache: true }); await sleep(2000);
}
const state = b => b.q(`({ res: !!document.querySelector(".oresult"), color: !!document.querySelector("#modal:not([hidden]) .colors"),
  ok: document.querySelector("#hand .c.ok")?.dataset.id ?? null, draw: !!document.querySelector("#drawpile.can"),
  auto: !!document.querySelector("#autoplay") && !document.querySelector("#autoplay").hidden, hash: location.hash,
  modal: !!document.querySelector("#modal:not([hidden])"), net: !!document.querySelector("#netbar:not([hidden])") })`);
// ein Schritt „spielen wie ein Mensch“: Farbe wählen, spielbare Karte, sonst ziehen; andere Dialoge (z. B. Behalten?) mit erster Taste
async function step(b, st) {
  if (st.color) return b.q(`document.querySelector("#modal [data-c]")?.click(); true`);
  if (st.modal) return b.q(`(document.querySelector("#modal .btn.green, #modal [data-play], #modal .btn") )?.click(); true`);
  if (st.ok != null) return b.q(`document.querySelector('#hand .c[data-id="${st.ok}"]')?.click(); true`);
  if (st.draw) return b.q(`document.querySelector("#drawpile")?.click(); true`);
}
const A = await open({ w: 844, h: 390, port: 9333 }), B = await open({ w: 390, h: 844, port: 9334 });
// Gerät drehen (Ausrichtung folgt dem Seitenverhältnis)
const turn = (b, w, h) => b.cmd("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
const caughtUp = b => b.q(`!!window.__T && !window.__T.busy && !window.__T.queue.length && !window.__T.paused`);
try {
  await boot(A, "Anna"); await boot(B, "Ben");
  // A: Raum „Paare“ anlegen
  await A.q(`document.querySelector('[data-go="online"]').click(); true`); await sleep(800);
  const hasPaar = await A.q(`!!document.querySelector('[data-mode="paar"]')`);
  check(hasPaar, "Spielart „Paare“ wählbar");
  await A.q(`document.querySelector('[data-mode="paar"]').click(); true`); await sleep(300);
  await A.q(`document.querySelector("[data-create]").click(); true`);
  check(await until(() => A.q(`!!document.querySelector(".roomcode")`)), "A: Raum angelegt (echte Website → echter Server)");
  const code = (await A.q(`document.querySelector(".roomcode").textContent`)).replace(/\s/g, "");
  console.log("   Raum", code);
  // B: Einladungslink öffnen (wie aus WhatsApp: frische Seite mit #online-CODE)
  await goto(B, SITE + "index.html#online-" + code, 2500);
  check(await until(() => B.q(`document.querySelectorAll(".oseat b").length === 2`)), "B: per Einladungslink in der Lobby");
  check(await until(() => A.q(`document.querySelectorAll(".oseat b").length === 2`)), "A sieht B in der Lobby");
  const auditB = await B.audit(); check(!auditB.length, "Lobby hochkant ohne Überlappungen " + JSON.stringify(auditB));
  if (SHOT) await B.shot(SHOT + "/duo-lobby-hoch.png");
  const lobB = await B.q(`[...document.querySelectorAll(".oseat")].map(x => x.textContent.trim())`);
  console.log("   Lobby B", JSON.stringify(lobB));
  check(lobB.length === 4 && /Ben.*\(du\)/.test(lobB[1]), "vier Plätze (Paare), B auf Platz 2");
  await turn(B, 844, 390); await sleep(500);                       // gespielt wird quer
  // A startet
  await A.q(`document.querySelector("[data-start]").click(); true`);
  check(await until(() => A.q(`location.hash === "#tisch" && document.querySelectorAll("#hand .c").length > 0`)), "A am Tisch");
  check(await until(() => B.q(`location.hash === "#tisch" && document.querySelectorAll("#hand .c").length > 0`)), "B am Tisch");
  await sleep(1500);
  const tB = await B.q(`[...document.querySelectorAll(".seat")].map(x => ({ p: x.dataset.seat, nm: x.querySelector(".nm")?.textContent, badge: x.querySelector(".badge")?.textContent }))`);
  console.log("   B sieht", JSON.stringify(tB));
  check(tB.some(x => x.p === "0" && /Anna/.test(x.nm) && /Online/.test(x.badge)), "B sieht Anna als Online-Gegnerin");
  check(tB.some(x => x.p === "3" && /Partner/i.test(x.badge + x.nm)), "B sieht seinen Partner (Platz 4)");
  const auditT = await B.audit(); check(!auditT.length, "Tisch ohne Überlappungen " + JSON.stringify(auditT));
  // Spruch von A kommt bei B an
  await A.q(`document.querySelector("#tSay").click(); true`); await sleep(300);
  const said = await A.q(`(() => { const b = document.querySelector("#emotes [data-say]"); b.click(); return b.dataset.say; })()`);
  check(await until(() => B.q(`[...document.querySelectorAll(".bubble")].some(x => x.textContent.includes(${JSON.stringify(said)}))`), 6000), `Spruch „${said}“ kommt bei B an`);

  // beide spielen; Ereignisse unterwegs
  const T0 = Date.now(); let phase = "play", reloadAt = T0 + 20000, autoSince = 0, leaveAt = 0, tapsA = 0, tapsB = 0;
  const log = m => console.log(`   [${((Date.now() - T0) / 1000).toFixed(0)} s] ${m}`);
  let done = false, diagAt = 0;
  const diag = async (b, who) => console.log(`   ${who}:`, JSON.stringify(await b.q(`({ hand: document.querySelectorAll("#hand .c").length, ok: document.querySelectorAll("#hand .c.ok").length,
    turn: [...document.querySelectorAll(".seat.turn, .seat.cur, .seat.active")].map(x => x.dataset.seat), me: document.querySelector("#meinfo")?.className,
    hint: document.querySelector(".turnhint, #hint, .hint")?.textContent, modal: document.querySelector("#modal:not([hidden])")?.innerText?.slice(0, 80),
    counts: [...document.querySelectorAll(".seat")].map(x => x.dataset.seat + ":" + (x.querySelector(".cnt, .count, .n")?.textContent || "?")), hash: location.hash })`)));
  while (Date.now() - T0 < 600000) {
    if (phase === "solo" && Date.now() > diagAt) { diagAt = Date.now() + 30000; await diag(B, "B"); }
    const [sa, sb] = [A ? await state(A).catch(() => null) : null, await state(B)];
    if (sb.res) { done = true; break; }
    if (phase === "play" && Date.now() > reloadAt) {
      log("B lädt die Seite neu"); await B.cmd("Page.reload", {}); await sleep(3000);
      const back = await until(() => B.q(`location.hash === "#tisch" && document.querySelectorAll("#hand .c").length > 0`), 15000);
      const where = await B.q(`location.hash + " · " + (document.querySelector("[data-back]")?.textContent || "")`);
      check(back, "B ist nach dem Neuladen von selbst wieder am Tisch (" + where + ")");
      if (!back) {                                            // Notweg über „Zurück in Raum“, damit der Rest weiterläuft
        await B.q(`location.hash = "#online"; true`); await sleep(800);
        await B.q(`document.querySelector("[data-back]")?.click(); true`);
        check(await until(() => B.q(`location.hash === "#tisch" && document.querySelectorAll("#hand .c").length > 0`), 15000), "B über „Zurück in Raum“ wieder am Tisch");
      }
      phase = "idle"; log("B tippt jetzt nichts mehr"); continue;
    }
    if (phase === "idle") {
      if (sb.auto) {
        log("Auto-Play bei B an"); if (SHOT) await B.shot(SHOT + "/duo-autoplay.png");
        await B.q(`document.querySelector("#autoplay").click(); true`);
        check(await until(async () => !(await state(B)).auto, 8000), "„Selbst spielen“ schaltet Auto-Play aus");
        phase = "rotate"; continue;
      }
      if (sa && !sa.res) { await step(A, sa); tapsA++; }
      await sleep(300); continue;
    }
    if (phase === "rotate") {
      log("B hält das Handy 20 s hochkant (Ansicht „Quer“)");
      await B.q(`import("./ui/shell.js").then(m => { m.P.settings.lage = "quer"; m.hold(); return true; })`); await turn(B, 390, 844); await sleep(1500);   // Ansicht „Quer“: nur dann kommt der Hinweis
      const hint = await B.q(`getComputedStyle(document.querySelector(".rotate-hint")).display !== "none" ? document.querySelector(".rotate-hint").innerText : ""`);
      check(/Online spielen die anderen weiter/.test(hint), "Hochkant-Hinweis sagt online die Wahrheit: " + JSON.stringify(hint.replace(/\s+/g, " ")));
      if (SHOT) await B.shot(SHOT + "/duo-hochkant.png");
      const t1 = Date.now(); while (Date.now() - t1 < 18000) { const x = await state(A); if (!x.res) await step(A, x); await sleep(300); }
      const qn = await B.q(`window.__T.queue.length`);
      await turn(B, 844, 390);
      const ok = await until(() => caughtUp(B), 10000);
      check(ok, `nach dem Zurückdrehen holt der Tisch auf (${qn} Nachrichten angestaut)`);
      phase = "play2"; leaveAt = Date.now() + 10000; continue;
    }
    if (phase === "play2" && Date.now() > leaveAt && A) {
      log("A verlässt die Partie über das Menü");
      await A.q(`document.querySelector("#modal:not([hidden])") && document.querySelector("#modal .btn")?.click(); document.querySelector("#tMenu").click(); true`); await sleep(600);
      await A.q(`document.querySelector('#modal [data-m="resign"]').click(); true`); await sleep(600);
      await A.q(`document.querySelector('#modal [data-y]').click(); true`);
      check(await until(() => A.q(`location.hash === "#lobby"`), 5000), "A ist zurück in der App-Lobby");
      check(await until(() => B.q(`[...document.querySelectorAll(".bubble")].some(x => /verlassen/.test(x.textContent))`), 8000), "B bekommt „Hat verlassen – ein Bot spielt weiter“");
      check(await A.q(`!document.querySelector("[data-back]") && !localStorage.getItem("fk:online")`), "A: Raum vergessen (kein „Zurück in Raum“)");
      phase = "solo"; continue;
    }
    if (sa && phase !== "solo" && !sa.res) { await step(A, sa); tapsA++; }
    if (!sb.auto) { await step(B, sb); tapsB++; }
    await sleep(250);
  }
  check(done, `B: Ergebnisseite nach ${((Date.now() - T0) / 1000).toFixed(0)} s`);
  const res = await B.q(`({ rows: [...document.querySelectorAll(".oresult li")].map(x => x.textContent), fair: document.querySelector("p.ok, p.bad")?.textContent })`);
  console.log("   Ergebnis", JSON.stringify(res));
  check(res.rows?.length === 4 && /Nachgerechnet/.test(res.fair || ""), "vier Plätze in der Wertung, nachgerechnet ✔");
  if (SHOT) await B.shot(SHOT + "/duo-ergebnis-hoch.png");
  const auditR = await B.audit(); check(!auditR.length, "Ergebnis hochkant ohne Überlappungen " + JSON.stringify(auditR));

  // Teil 2: Beitritt per Code-Eingabe; Gastgeber verlässt die Lobby
  await B.q(`[...document.querySelectorAll(".oresult ~ * button, button")].find(x => /Neuer Raum/.test(x.textContent))?.click(); true`); await sleep(800);
  if (!(await B.q(`!!document.querySelector("[data-create]")`))) { await B.q(`location.hash = "#online"; true`); await sleep(800); }
  await B.q(`document.querySelector("[data-create]").click(); true`);
  check(await until(() => B.q(`!!document.querySelector(".roomcode")`)), "B legt einen neuen Raum an");
  const code2 = (await B.q(`document.querySelector(".roomcode").textContent`)).replace(/\s/g, "");
  // Partie war evtl. schon vorbei, bevor A verlassen konnte: dann steht A auf der Ergebnisseite → über „Zur Lobby“
  await A.q(`document.querySelector("[data-lobby]")?.click(); true`); await sleep(600);
  await A.q(`location.hash = "#online"; true`); await sleep(800);
  await A.q(`document.querySelector("#ocode").focus(); true`);
  await A.cmd("Input.insertText", { text: code2.toLowerCase() });
  const typed = await A.q(`document.querySelector("#ocode").value`);
  check(typed === code2, `Code-Eingabe wird groß geschrieben (${typed})`);
  await A.q(`document.querySelector("[data-join]").click(); true`);
  check(await until(() => A.q(`document.querySelectorAll(".oseat b").length === 2`)), "A per Code beigetreten");
  await B.q(`document.querySelector("[data-leave]").click(); true`);
  const after = await until(async () => { const t = await A.q(`document.body.innerText`); return /Gastgeber|geschlossen|beendet|Partie starten/.test(t) && !(await A.q(`[...document.querySelectorAll(".oseat")].some(x => /Ben/.test(x.textContent))`)); }, 8000);
  const aView = await A.q(`(document.querySelector(".screen, main, body")?.innerText || "").slice(0, 300)`);
  console.log("   A nach Gastgeber-Abgang:", JSON.stringify(aView));
  check(after, "Gastgeber weg: A sieht das (wird Gastgeber oder Raum zu)");
  check(!A.realErrors().length && !B.realErrors().length, "keine Fehler " + JSON.stringify([...A.realErrors(), ...B.realErrors()]));
} finally { await A.close?.(); await B.close?.(); }
console.log(bad ? `✘ ${bad} Probleme` : "✔ Zwei-Browser-Test bestanden"); process.exit(0);
