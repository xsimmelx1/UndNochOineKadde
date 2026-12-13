// Ruckel-Messung am 3D-Tisch wie auf einem Handy: CPU gedrosselt, hohe Pixeldichte. Spielt eine Partie (gegen Bots,
// spielt +4/Joker bevorzugt aus) und misst jedes Bild: Bildzeiten, lange Aufgaben, welches Ereignis gerade lief,
// ob der Tisch die Auflösung absenkt (→ unscharfe Karten) oder ganz auf den flachen Tisch ausweicht.
// Aufruf (Server tools/serve.mjs muss laufen): node tools/lagtest.mjs [sekunden=60] [cpu-drossel=4] [pixeldichte=2.6] [thema]
import { open, goto, sleep } from "./cdp.mjs";
const secs = +(process.argv[2] || 60), rate = +(process.argv[3] || 4), dpr = +(process.argv[4] || 2.6), theme = process.argv[5] || "";
const b = await open({ w: 915, h: 412, dpr, gpu: true, port: 9480 });
let res = null;
try {
  await goto(b, "http://127.0.0.1:8765/index.html", 600);
  const settings = { sound: false, speed: "normal", turnTime: 0, matchTime: 0, fullscreen: false, ...(theme ? { theme } : {}) };
  await b.q(`localStorage.clear(); localStorage.setItem("fk:profil", JSON.stringify({ v: 3, name: "Lag", wallet: { chips: 5000, supplies: [] }, exp: 2000, settings: ${JSON.stringify(settings)} })); history.replaceState(null, "", "#lobby"); true`);
  await b.cmd("Page.reload", { ignoreCache: true }); await sleep(1500);
  await b.cmd("Emulation.setCPUThrottlingRate", { rate });
  await b.cmd("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });   // wie am Handy: (pointer: coarse)
  await b.tap('[data-mode="grund"]', { wait: 300 }); await b.tap("[data-practice]", { wait: 800 }); await b.tap("[data-start]", { wait: 200 });
  await b.q(`(() => { window.__f = []; window.__lt = []; let l = performance.now();
    window.__calls = 0; window.__prog = [];
    const f = t => { window.__f.push([t - l, window.__fkEv || "", t]); l = t; const i = window.__fkInfo; if (i) { window.__calls = Math.max(window.__calls, i.render.calls);
      const p = i.programs?.length || 0; if (p !== window.__progN) { window.__progN = p; window.__prog.push([Math.round(t / 1000), p, window.__fkEv || ""]); } } requestAnimationFrame(f); }; requestAnimationFrame(f);
    try { new PerformanceObserver(li => li.getEntries().forEach(e => window.__lt.push([Math.round(e.duration), window.__fkEv || ""]))).observe({ type: "longtask" }); } catch {}
    return true; })()`);
  const PROF = !!process.env.FK_PROF;                                // FK_PROF=1: Rechenzeit je Funktion aufschlüsseln
  if (PROF) { await b.cmd("Profiler.enable"); await b.cmd("Profiler.setSamplingInterval", { interval: 500 }); await b.cmd("Profiler.start"); }
  const t0 = Date.now();
  while (Date.now() - t0 < secs * 1000) {
    await b.q(`(() => { const m = document.querySelector("#modal:not([hidden])");
      if (m) { const x = m.querySelector("[data-c], [data-q], [data-auto], [data-ch='no'], [data-x]"); if (x) x.click(); return; }
      const ok = [...document.querySelectorAll("#hand .c.ok")]; const w = ok.find(c => /Joker|\\+4|\\+2/.test(c.getAttribute("aria-label") || "")) || ok[0];
      if (w) return w.click(); const d = document.querySelector("#drawpile.can"); if (d) d.click(); })(); true`);
    await sleep(700);
    if (await b.q(`!!document.querySelector(".result")`)) {                // Partie vorbei → nächste
      await b.tap('.result [data-go="lobby"]', { wait: 800, optional: true }); await b.tap('[data-mode="grund"]', { wait: 300, optional: true });
      await b.tap("[data-practice]", { wait: 800, optional: true }); await b.tap("[data-start]", { wait: 500, optional: true });
    }
  }
  res = await b.q(`(() => { const all = window.__f.slice(60), f = all.map(x => x[0]).sort((a, c) => a - c), n = f.length, q = p => f[Math.min(n - 1, Math.floor(n * p))];
    const by = {}; for (const [dt, ev] of all) { const o = by[ev || "-"] ??= { n: 0, jank: 0, worst: 0 }; o.n++; if (dt > 34) o.jank++; o.worst = Math.max(o.worst, Math.round(dt)); }
    const cv = document.querySelector("#table canvas, .table canvas, canvas");
    let gpu = "?"; try { const gl = document.createElement("canvas").getContext("webgl2"), x = gl.getExtension("WEBGL_debug_renderer_info"); gpu = gl.getParameter(x.UNMASKED_RENDERER_WEBGL); } catch {}
    return { frames: n, p50: +q(.5).toFixed(1), p95: +q(.95).toFixed(1), p99: +q(.99).toFixed(1), max: Math.round(f[n - 1]), over34: f.filter(x => x > 34).length, over50: f.filter(x => x > 50).length,
      longTasks: window.__lt.length, longMs: window.__lt.reduce((a, x) => a + x[0], 0), longBy: window.__lt.reduce((o, [d, ev]) => (o[ev || "-"] = (o[ev || "-"] || 0) + d, o), {}),
      byEvent: Object.fromEntries(Object.entries(by).filter(([, o]) => o.jank).sort((a, c) => c[1].jank - a[1].jank)),
      maxDrawCalls: window.__calls, programs: window.__prog.map(x => x.join(" ")).join(" | "), coarse: matchMedia("(pointer: coarse)").matches,
      threeD: !!cv, pixelRatio: cv ? +(cv.width / cv.clientWidth).toFixed(2) : null, deviceRatio: devicePixelRatio, gpu }; })()`);
  console.log(JSON.stringify(res, null, 1));
  if (PROF) {
    const profile = (await b.cmd("Profiler.stop")).result.profile, self = new Map(), dt = profile.timeDeltas, cnt = new Map();
    for (let i = 0; i < profile.samples.length; i++) cnt.set(profile.samples[i], (cnt.get(profile.samples[i]) || 0) + (dt[i] || 0));
    for (const n of profile.nodes) { const c = n.callFrame, k = `${c.functionName || "(anonym)"} ${(c.url || "").split("/").slice(-1)[0]}:${c.lineNumber + 1}`; self.set(k, (self.get(k) || 0) + (cnt.get(n.id) || 0) / 1000); }
    const tot = [...self.values()].reduce((a, x) => a + x, 0);
    console.log("Rechenzeit gesamt " + Math.round(tot) + " ms; meiste Eigenzeit:");
    for (const [k, v] of [...self].sort((a, c) => c[1] - a[1]).slice(0, 30)) console.log(`  ${Math.round(v).toString().padStart(6)} ms  ${k}`);
  }
  console.log("Fehler:", b.realErrors().join(" | ") || "keine");
} finally { await b.cmd("Emulation.setCPUThrottlingRate", { rate: 1 }).catch(() => { }); b.close(); }
