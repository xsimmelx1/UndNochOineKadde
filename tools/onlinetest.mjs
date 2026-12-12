// Online im Browser: lokaler Testserver (devserver.mjs, Port 8766) + Gastgeber als Node-Client + Browser tritt per Link bei.
// Der Browser sitzt auf Platz 1 (nicht 0): prüft, dass der Tisch den eigenen Platz vorne zeigt und alles richtig zuordnet.
// Aufruf: node tools/onlinetest.mjs  (startet den Testserver selbst)
import { spawn } from "node:child_process";
import { open, goto, sleep } from "./cdp.mjs";
import { createRoomOnServer, connectRoom } from "../site/engine/remote.js";
import { createClient } from "../site/engine/client.js";

const PORT = 8766, BASE = `http://127.0.0.1:${PORT}`;
let bad = 0; const check = (ok, m) => { console.log((ok ? "  ✔ " : "  ✘ ") + m); if (!ok) bad++; };
const until = async (f, ms = 20000) => { const t = Date.now(); while (!(await f())) { if (Date.now() - t > ms) return false; await sleep(150); } return true; };
const srv = spawn(process.execPath, [new URL("./devserver.mjs", import.meta.url).pathname.replace(/^\/(\w:)/, "$1"), String(PORT)], { stdio: "pipe" });
await new Promise((res, rej) => { srv.stdout.on("data", d => String(d).includes("http://") && res()); srv.on("exit", c => rej(new Error("Server weg " + c))); });
const b = await open({ w: 844, h: 390, gpu: false });
let A = null;
try {
  // Profil vorbelegen (Name, Sprüche an), Lobby: Kachel „Mit Freunden“ ist da
  await goto(b, BASE + "/index.html", 800);
  await b.q(`localStorage.clear(); localStorage.setItem("fk:profil", JSON.stringify({ v: 3, name: "Bea", wallet: { chips: 5000, supplies: [], dailyLast: null, dailyCount: 0 }, exp: 2000, settings: { sound: false, speed: "schnell", turnTime: 0, matchTime: 0, botLevel: "passend", playerSeed: "o", theme: "stube" } })); true`);
  await b.q(`history.replaceState(null, "", "#lobby"); true`); await b.cmd("Page.reload", { ignoreCache: true }); await sleep(1500);
  check(await b.q(`!!document.querySelector('[data-go="online"]')`), "Lobby zeigt „Mit Freunden“");

  // Gastgeber (Node) legt an und sitzt auf Platz 0
  const { code } = await createRoomOnServer(BASE, { mode: "grund", n: 3, bot: "leicht" });
  A = connectRoom({ base: BASE, code, name: "Anna", seed: "aaaaaaaaaaaaaaaa" });
  await until(() => A.lobby);
  // Browser tritt über den Einladungslink bei
  await b.q(`location.hash = "#online-${code}"; true`);
  check(await until(() => b.q(`document.querySelectorAll(".oseat b").length === 2`)), "Lobby im Browser zeigt beide Spieler");
  const lob = await b.q(`({ code: document.querySelector(".roomcode")?.textContent, seats: [...document.querySelectorAll(".oseat")].map(x => x.textContent.trim()), start: !!document.querySelector("[data-start]") })`);
  console.log("   Lobby", JSON.stringify(lob));
  if (process.env.SHOT) await b.shot(process.env.SHOT + "/online-lobby.png");
  check(lob.code === code && /Bea.*\(du\)/.test(lob.seats[1]) && /Gastgeber/.test(lob.seats[0]) && !lob.start, "Code, eigener Platz 2, Gastgeber Anna, kein Startknopf für Gäste");
  check(await until(() => A.lobby?.seats.filter(Boolean).length === 2), "Gastgeber sieht den Beitritt");

  // Gastgeber startet; Node-Spieler spielt nach seiner Sicht
  A.startGame();
  await until(() => A.link);
  const cl = createClient({ cfg: A.start.cfg }); let wait = false;
  A.link.on(m => {
    if (m.t !== "ev") return; cl.take(m); const v = cl.view;
    if (wait || !v || v.finished || v.lastOpen || (v.pend ? v.pend.p : v.cur) !== v.me) return;
    const L = cl.legal.filter(a => !["catch", "call", "jump"].includes(a.t)); if (!L.length) return;
    const a = L.find(x => x.t === "play") || L.find(x => x.t === "draw") || L[0];
    wait = true; setTimeout(() => { wait = false; A.link.send(a.t === "give" ? { t: "give", ids: null } : a.t === "play" && cl.cards[a.id].c < 0 ? { ...a, color: 2 } : a); }, 600);
  });
  A.link.start();
  check(await until(() => b.q(`location.hash === "#tisch" && !!document.querySelector(".table")`), 15000), "Browser geht an den Tisch");
  await sleep(4000);
  const tb = await b.q(`({ hand: document.querySelectorAll("#hand .c").length, me: document.querySelector("#meinfo > span")?.textContent,
    seats: [...document.querySelectorAll(".seat")].map(x => ({ p: x.dataset.seat, nm: x.querySelector(".nm")?.textContent, badge: x.querySelector(".badge")?.textContent, pos: [...x.classList].find(c => c.startsWith("pos-")) })) })`);
  console.log("   Tisch", JSON.stringify(tb));
  if (process.env.SHOT) await b.shot(process.env.SHOT + "/online-tisch.png");
  check(tb.hand === 7, `eigene Hand liegt vorne (${tb.hand} Karten)`);
  check(tb.me === "Bea", "unten steht der eigene Name");
  const anna = tb.seats.find(x => x.p === "0"), bot = tb.seats.find(x => x.p === "2");
  check(anna && /Anna/.test(anna.nm) && /Online/.test(anna.badge) && bot && /Bot/.test(bot.badge), "Anna als Online-Spielerin, Platz 3 als Bot");
  check(anna?.pos === "pos-right" && bot?.pos === "pos-left", `Reihenfolge reihum vom eigenen Platz aus (Anna ${anna?.pos}, Bot ${bot?.pos})`);

  // Browser spielt: spielbare Karte antippen, sonst Stapel; Farbrad bedienen – bis zur Ergebnisseite.
  // Nach ein paar Zügen verlässt der Gastgeber die Partie (Nachricht ohne Ereignisse, oft mitten in einer Animation):
  // ein Bot übernimmt, der Tisch darf dabei nicht stehen bleiben
  let taps = 0, leftAt = Date.now() + 12000, hostLeft = false;
  const done = await until(async () => {
    const st = await b.q(`({ res: !!document.querySelector(".oresult"), color: !!document.querySelector("#modal:not([hidden]) .colors"),
      ok: document.querySelector("#hand .c.ok")?.dataset.id ?? null, draw: !!document.querySelector("#drawpile.can") })`);
    if (st.res) return true;
    if (!hostLeft && Date.now() > leftAt) { hostLeft = true; A.leave(); }
    if (st.color) await b.q(`document.querySelector("#modal [data-c]")?.click(); true`);
    else if (st.ok != null) { await b.q(`document.querySelector('#hand .c[data-id="${st.ok}"]')?.click(); true`); taps++; }
    else if (st.draw) await b.q(`document.querySelector("#drawpile")?.click(); true`);
    return false;
  }, 420000);
  check(done, `Partie zu Ende, Ergebnisseite da (${taps} eigene Karten gelegt)`);
  const res = await b.q(`({ rows: [...document.querySelectorAll(".oresult li")].map(x => x.textContent), fair: document.querySelector("p.ok, p.bad")?.textContent })`);
  console.log("   Ergebnis", JSON.stringify(res));
  if (process.env.SHOT) await b.shot(process.env.SHOT + "/online-ergebnis.png");
  check(res.rows?.length === 3 && /Nachgerechnet/.test(res.fair || ""), "Rangliste mit drei Plätzen, Partie nachgerechnet ✔");
  check(hostLeft, "Gastgeber hat mittendrin verlassen, Partie lief weiter");
  const annaNow = await b.q(`document.querySelector('.oresult')?.textContent || ""`);
  check(/Anna/.test(annaNow), "verlassener Platz bleibt in der Wertung (Bot hat zu Ende gespielt)");
  // Mit Freunden zählt alles außer Chips/Trophäen – genau einmal (auch nach Neuladen)
  const pf = await b.q(`JSON.parse(localStorage.getItem("fk:profil"))`);
  check(pf.stats.games === 1 && pf.stats.history.length === 1 && pf.trophies.cur === 0 && pf.exp > 2000, `Freunde-Partie gezählt (Partien ${pf.stats.games}, EXP ${pf.exp}, Trophäen ${pf.trophies.cur})`);
  check(pf.quests.slots.some(x => x.k === "games") ? pf.quests.slots.find(x => x.k === "games").p === 1 : true, "Wochenaufgabe „Partien“ zählt");
  check(/zählen für Statistik/.test(await b.q(`document.body.innerText`)), "Ergebnisseite sagt, was zählt");
  await b.cmd("Page.reload", {}); await sleep(2500);
  check((await b.q(`JSON.parse(localStorage.getItem("fk:profil")).stats.games`)) === 1, "nach Neuladen nicht doppelt gezählt");
  check(!b.realErrors().length, "keine Fehler " + JSON.stringify(b.realErrors()));
} finally { A?.close(); await b.close?.(); srv.kill(); }
console.log(bad ? `✘ ${bad} Probleme` : "✔ Online-Test bestanden"); process.exit(0);
