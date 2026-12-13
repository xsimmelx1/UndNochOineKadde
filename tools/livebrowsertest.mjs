// Live-Server im Browser: App (lokal, Port 8765) legt über den echten Cloudflare-Server einen Raum an (Gastgeber),
// ein Node-Client tritt bei; der Browser startet und spielt bis zur Ergebnisseite. Aufruf: node tools/livebrowsertest.mjs
import { open, goto, sleep } from "./cdp.mjs";
import { connectRoom } from "../site/engine/remote.js";
import { createClient } from "../site/engine/client.js";
const SITE = "http://127.0.0.1:8765", BASE = "https://api.unokspiel.workers.dev", ORIGIN = SITE;
class WS extends WebSocket { constructor(u) { super(u, { headers: { Origin: ORIGIN } }); } }
let bad = 0; const check = (ok, m) => { console.log((ok ? "  ✔ " : "  ✘ ") + m); if (!ok) bad++; };
const until = async (f, ms = 20000) => { const t = Date.now(); while (!(await f())) { if (Date.now() - t > ms) return false; await sleep(200); } return true; };
const b = await open({ w: 844, h: 390, gpu: false }); let B = null;
try {
  await goto(b, SITE + "/index.html", 800);
  await b.q(`localStorage.clear(); localStorage.setItem("fk:server", ${JSON.stringify(BASE)}); localStorage.setItem("fk:profil", JSON.stringify({ v: 3, name: "Bea", wallet: { chips: 5000, supplies: [], dailyLast: null, dailyCount: 0 }, exp: 2000, settings: { sound: false, speed: "schnell", turnTime: 0, matchTime: 0, botLevel: "passend", playerSeed: "o", theme: "stube" } })); true`);
  await b.q(`history.replaceState(null, "", "#lobby"); true`); await b.cmd("Page.reload", { ignoreCache: true }); await sleep(1500);
  check(await b.q(`!!document.querySelector('[data-go="online"]')`), "Kachel „Mit Freunden“ ist da (Server-Adresse eingetragen)");
  await b.q(`document.querySelector('[data-go="online"]').click(); true`); await sleep(800);
  await b.q(`document.querySelector("[data-create]").click(); true`);
  check(await until(() => b.q(`!!document.querySelector(".roomcode")`)), "Raum über den Live-Server angelegt");
  const code = (await b.q(`document.querySelector(".roomcode").textContent`)).replace(/\s/g, "");
  console.log("   Raum", code);
  B = connectRoom({ base: BASE, code, name: "Ben", seed: "bbbbbbbbbbbbbbbb", WS });
  check(await until(() => b.q(`document.querySelectorAll(".oseat b").length === 2`)), "Ben erscheint in der Lobby");
  await b.q(`document.querySelector("[data-start]").click(); true`);
  await until(() => B.link);
  const cl = createClient({ cfg: B.start.cfg }); let wait = false;
  B.link.on(m => {
    if (m.t !== "ev") return; cl.take(m); const v = cl.view;
    if (wait || !v || v.finished || v.lastOpen || (v.pend ? v.pend.p : v.cur) !== v.me) return;
    const L = cl.legal.filter(a => !["catch", "call", "jump"].includes(a.t)); if (!L.length) return;
    const a = L.find(x => x.t === "play") || L.find(x => x.t === "draw") || L[0];
    wait = true; setTimeout(() => { wait = false; B.link.send(a.t === "give" ? { t: "give", ids: null } : a.t === "play" && cl.cards[a.id].c < 0 ? { ...a, color: 2 } : a); }, 600);
  });
  B.link.start();
  check(await until(() => b.q(`location.hash === "#tisch" && document.querySelectorAll("#hand .c").length > 0`), 20000), "Tisch mit eigener Hand");
  let taps = 0, autoSeen = 0;
  const done = await until(async () => {
    const st = await b.q(`({ res: !!document.querySelector(".oresult"), color: !!document.querySelector("#modal:not([hidden]) .colors"),
      ok: document.querySelector("#hand .c.ok")?.dataset.id ?? null, draw: !!document.querySelector("#drawpile.can"), auto: !document.querySelector("#autoplay")?.hidden })`);
    if (st.res) return true;
    if (st.auto) autoSeen++;
    if (st.color) await b.q(`document.querySelector("#modal [data-c]")?.click(); true`);
    else if (st.ok != null) { await b.q(`document.querySelector('#hand .c[data-id="${st.ok}"]')?.click(); true`); taps++; }
    else if (st.draw) await b.q(`document.querySelector("#drawpile")?.click(); true`);
    return false;
  }, 480000);
  check(done, `Partie zu Ende, Ergebnisseite (${taps} Karten gelegt)`);
  const res = await b.q(`({ rows: [...document.querySelectorAll(".oresult li")].map(x => x.textContent), fair: document.querySelector("p.ok, p.bad")?.textContent })`);
  console.log("   Ergebnis", JSON.stringify(res));
  check(/Nachgerechnet/.test(res.fair || "") && B.verified === true, "Browser und Ben haben nachgerechnet ✔");
  const mine = B.end.log.filter(x => x.p === 0), kinds = {}; for (const x of mine) kinds[x.t] = (kinds[x.t] || 0) + 1;
  console.log("   Bea-Züge", JSON.stringify(kinds), "· Auto-Play gesehen", autoSeen, "· eigene Klicks", taps, "· Partiezüge", B.end.log.length);
  check(!autoSeen, "Browser hat selbst gespielt (Auto-Play nie an)");
  check(!b.realErrors().length, "keine Fehler " + JSON.stringify(b.realErrors()));
} finally { B?.close(); await b.close?.(); }
console.log(bad ? `✘ ${bad} Probleme` : "✔ Live-Browser-Test bestanden"); process.exit(0);
