// Viele Karten sammeln (immer ziehen, behalten) und prüfen: Kartenzahl sichtbar, jede Karte zeigt ihre Ecke, bis 24 Karten
// alles ohne Wischen im Bild, darüber wischbar (z. B. node tools/handtest.mjs out 844 390 34).
// Aufruf (Server muss laufen): node tools/handtest.mjs [outdir] [breite] [höhe] [kartenzahl]
import { open, goto, sleep } from "./cdp.mjs";
const out = process.argv[2] || process.env.TEMP + "/claude", W = +(process.argv[3] || 844), H = +(process.argv[4] || 390), target = +(process.argv[5] || 24);
const b = await open({ w: W, h: H });
let fails = 0; const check = (ok, m) => { console.log((ok ? "  ✔ " : "  ✘ ") + m); if (!ok) fails++; };
try {
  await goto(b, "http://127.0.0.1:8765/index.html", 800);
  await b.q(`localStorage.clear(); localStorage.setItem("fk:profil", JSON.stringify({ v: 2, name: "Test", wallet: { chips: 5000, supplies: [], dailyLast: null, dailyCount: 0 }, exp: 2000, settings: { sound: false, speed: "schnell", turnTime: 0, botLevel: "leicht", playerSeed: "" } })); true`);
  await b.cmd("Page.reload", { ignoreCache: true }); await sleep(1500);
  await b.tap(`[data-mode="grund"]`, { wait: 250 }); await b.tap("[data-practice]", { wait: 700 }); await b.tap("[data-start]", { wait: 3500 });
  const t0 = Date.now(); let games = 1;
  while (Date.now() - t0 < 420000) {
    const st = await b.q(`({ n: document.querySelectorAll("#hand .c").length, me: !!document.querySelector("#hint.me"), keep: !!document.querySelector('#actions [data-a="keep"]'), ch: !!document.querySelector('#modal:not([hidden]) [data-ch="no"]'), col: !!document.querySelector("#modal:not([hidden]) [data-c]"), stack: !!document.querySelector('#actions [data-a="draw"]'), res: !!document.querySelector(".result"), q: !!document.querySelector("#modal:not([hidden]) [data-q], #modal:not([hidden]) [data-auto]") })`);
    if (st.n >= target) break;
    if (st.res) {                                                    // ein Bot hat vorher gewonnen → neue Partie
      console.log(`  (Partie ${games} vorher zu Ende – neue Partie)`); games++;
      await sleep(1500); await b.tap(`.result [data-go="lobby"]`, { wait: 800 });
      await b.tap(`[data-mode="grund"]`, { wait: 250 }); await b.tap("[data-practice]", { wait: 700 }); await b.tap("[data-start]", { wait: 3500 }); continue;
    }
    if (st.ch) await b.tap('#modal [data-ch="no"]', { wait: 300 });
    else if (st.col) await b.tap("#modal [data-c]", { wait: 300 });
    else if (st.q) await b.tap("#modal [data-q], #modal [data-auto]", { wait: 300 });
    else if (st.keep) await b.tap('#actions [data-a="keep"]', { wait: 300 });
    else if (st.stack) await b.tap('#actions [data-a="draw"]', { wait: 300 });
    else if (st.me) await b.tap("#drawpile", { wait: 300 });
    else await sleep(250);
  }
  await sleep(1500);
  const info = await b.q(`(() => { try { const box = document.querySelector("#hand"), cs = [...box.querySelectorAll(".c")].sort((a, c) => a.dataset.x - c.dataset.x);
    const vis = cs.map((c, i) => { const r = c.getBoundingClientRect(), nx = cs[i + 1]?.getBoundingClientRect(); return Math.round((nx ? nx.left : r.right) - r.left); });
    return { n: cs.length, cnt: document.querySelector("#meinfo .cnt").textContent, scroll: box.classList.contains("scroll"), sw: box.scrollWidth, cw: box.clientWidth, minVis: Math.min(...vis), cardW: Math.round(cs[0].getBoundingClientRect().width), r: box.classList.contains("more-r"), l: box.classList.contains("more-l"), sl: Math.round(box.scrollLeft) }; } catch (e) { return { err: String(e) }; } })()`);
  console.log(JSON.stringify(info)); if (!info) { await b.shot(`${out}/hand-fehler.png`); throw new Error("kein Ergebnis"); }
  check(info.cnt === String(info.n), `Kartenzahl am eigenen Bild stimmt (${info.cnt} / ${info.n})`);
  // Karten rücken zusammen statt zu scrollen; die Ecke mit dem Wert (0,2 Kartenbreite, mind. 12px) bleibt immer frei
  check(info.minVis >= Math.max(12, info.cardW * 0.2) - 1, `jede Karte zeigt ihre Ecke (${info.minVis}px von ${info.cardW}px)`);
  if (info.n <= 24) check(!info.scroll, `bis 24 Karten passt die ganze Hand ohne Wischen ins Bild (${info.n} Karten)`);
  await b.shot(`${out}/hand-${W}-a.png`);
  if (info.scroll) {
    check(info.r || info.l, `ein Rand blendet aus (dort liegen weitere Karten; Hand steht bei ${info.sl}px)`);   // steht die spielbare Karte rechts, ist die Hand schon ans Ende gerollt
    // Wischen mit dem Finger
    const r = await b.q(`(() => { const r = document.querySelector("#hand").getBoundingClientRect(); return { x: r.left + r.width * .8, y: r.bottom - 30 }; })()`);
    await b.cmd("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: r.x, y: r.y }] });
    for (let i = 1; i <= 10; i++) { await b.cmd("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: r.x - i * 30, y: r.y }] }); await sleep(16); }
    await b.cmd("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await sleep(900);
    const sl = await b.q(`({ s: document.querySelector("#hand").scrollLeft, l: document.querySelector("#hand").classList.contains("more-l") })`);
    check(sl.s > 50 && sl.l, `Wischen scrollt die Hand (${Math.round(sl.s)}px, linker Rand blendet aus)`);
    await b.shot(`${out}/hand-${W}-b.png`);
  }
  console.log("Fehler:", [...b.realErrors(), ...b.tapFails].join(" | ") || "keine");
} finally { b.close(); }
process.exit(fails ? 1 : 0);
