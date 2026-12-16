// Menü-Tempo wie am Handy (CPU gedrosselt, Touch, hohe Pixeldichte): wie lange dauert es vom Tippen bis zum nächsten
// gezeichneten Bild (Spielart, Einsatz, Seitenwechsel), und wie viel blockiert der Hauptfaden dabei.
// Aufruf (Server tools/serve.mjs muss laufen): node tools/menulag.mjs [cpu-drossel=4] [pixeldichte=2.6]
import { open, goto, sleep } from "./cdp.mjs";
const rate = +(process.argv[2] || 4), dpr = +(process.argv[3] || 2.6);
const b = await open({ w: 915, h: 412, dpr, gpu: true, port: 9483 });
try {
  await goto(b, "http://127.0.0.1:8765/index.html#lobby", 600);
  await b.q(`localStorage.clear(); localStorage.setItem("fk:profil", JSON.stringify({ v: 3, name: "Menu", wallet: { chips: 25000, supplies: [] }, exp: 9000, settings: { sound: false, fullscreen: false } })); history.replaceState(null, "", "#lobby"); true`);
  await b.cmd("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await b.cmd("Emulation.setCPUThrottlingRate", { rate });
  const t0 = Date.now(); await b.cmd("Page.reload", { ignoreCache: true });
  await b.q(`new Promise(r => { const f = () => document.querySelector("[data-play]") ? requestAnimationFrame(() => r(1)) : setTimeout(f, 20); f(); })`);
  console.log(`Start bis Menü sichtbar: ${Date.now() - t0} ms`);
  await sleep(1500);
  if (process.env.FK_PROF) { await b.cmd("Profiler.enable"); await b.cmd("Profiler.setSamplingInterval", { interval: 500 }); await b.cmd("Profiler.start"); }
  await b.q(`(() => { window.__lt = []; try { new PerformanceObserver(l => l.getEntries().forEach(e => window.__lt.push(Math.round(e.duration)))).observe({ type: "longtask" }); } catch {} return true; })()`);
  // Tipp → Antwort: Zeit bis zum zweiten Bild nach dem Ereignis (dann ist die Änderung gezeichnet)
  const tapTime = async (sel, label, wait = 500) => {
    const r = await b.q(`new Promise(res => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return res(null);
      const t = performance.now(); el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); el.click(); requestAnimationFrame(() => requestAnimationFrame(() => res(Math.round(performance.now() - t)))); })`);
    console.log(`  ${label.padEnd(28)} ${r == null ? "fehlt" : r + " ms"}`); await sleep(wait); return r;
  };
  const go = async (hash, label) => { const r = await b.q(`new Promise(res => { const t = performance.now(); document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); location.hash = ${JSON.stringify(hash)};
    requestAnimationFrame(() => requestAnimationFrame(() => res(Math.round(performance.now() - t)))); })`); console.log(`  ${label.padEnd(28)} ${r} ms`); await sleep(600); return r; };
  const all = [];
  for (let round = 0; round < 2; round++) {
    all.push(await tapTime('[data-mode="doppel"]', "Spielart Doppeldeck"));
    all.push(await tapTime('[data-mode="grund"]', "Spielart Grundspiel"));
    all.push(await tapTime('.playbox [data-stake]:not(.sel):not(.locked)', "Einsatz wechseln"));
    all.push(await go("#profil", "→ Profil"));
    all.push(await go("#lobby", "→ Lobby"));
    all.push(await go("#einst", "→ Einstellungen"));
    all.push(await go("#regeln", "→ Regeln"));
    all.push(await go("#sammlung", "→ Sammlung"));
    all.push(await go("#trophaeen", "→ Trophäen"));
    all.push(await go("#lobby", "→ Lobby"));
  }
  for (const [h, l] of [["#home", "→ Startseite"], ["#poker", "→ Poker-Menü"], ["#home", "→ Startseite"], ["#lobby", "→ UNOK-Menü"], ["#klaenge", "→ Klänge"], ["#shop", "→ Shop"]]) all.push(await go(h, l));
  const ok = all.filter(x => x != null).sort((a, c) => a - c);
  console.log(JSON.stringify({ median: ok[ok.length >> 1], max: ok[ok.length - 1], over100: ok.filter(x => x > 100).length, longTasks: await b.q("window.__lt.length"), longMs: await b.q("window.__lt.reduce((a, x) => a + x, 0)") }));
  if (process.env.FK_PROF) {
    const profile = (await b.cmd("Profiler.stop")).result.profile, self = new Map(), dt = profile.timeDeltas, cnt = new Map();
    for (let i = 0; i < profile.samples.length; i++) cnt.set(profile.samples[i], (cnt.get(profile.samples[i]) || 0) + (dt[i] || 0));
    for (const n of profile.nodes) { const c = n.callFrame, k = `${c.functionName || "(anonym)"} ${(c.url || "").split("/").slice(-1)[0]}:${c.lineNumber + 1}`; self.set(k, (self.get(k) || 0) + (cnt.get(n.id) || 0) / 1000); }
    for (const [k, v] of [...self].sort((a, c) => c[1] - a[1]).slice(0, 25)) console.log(`  ${Math.round(v).toString().padStart(6)} ms  ${k}`);
  }
  console.log("Fehler:", b.realErrors().join(" | ") || "keine");
} finally { await b.cmd("Emulation.setCPUThrottlingRate", { rate: 1 }).catch(() => { }); b.close(); }
