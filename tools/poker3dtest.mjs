// Poker am 3D-Tisch: alle drei Orte, quer und hoch. Läuft die Szene, liegen die Schilder im Bild, stimmen die Stapel,
// steht in Ruhe alles still (kein Bild wird gezeichnet) und bleibt es beim Aufdecken flüssig?
// Aufruf (Server tools/serve.mjs muss laufen, Grafikchip nötig): node tools/poker3dtest.mjs [bilderordner] [cpu-bremse] [größen, z. B. 844x390,390x844] [optik]
import { mkdirSync, writeFileSync } from "node:fs";
import { open, goto, sleep } from "./cdp.mjs";
const out = process.argv[2] || "", cpu = +(process.argv[3] || 1), U = "http://127.0.0.1:8765/index.html"; if (out) mkdirSync(out, { recursive: true });
let bad = 0; const check = (ok, m) => { console.log((ok ? "  ✔ " : "  ✘ ") + m); if (!ok) bad++; };
const b = await open({ w: 844, h: 390, dpr: 2, gpu: true, port: 9493 });
const shot = async n => { if (!out) return; const s = await b.cmd("Page.captureScreenshot", { format: "png" }); writeFileSync(`${out}/${n}.png`, Buffer.from(s.data || s.result.data, "base64")); };
const ACT = `.pk-bar [data-a="call"],.pk-bar [data-a="check"],.pk-bar [data-a="draw"]`;
try {
  for (const [w, h] of (process.argv[4] || "844x390,390x844,640x360").split(",").map(x => x.split("x").map(Number))) for (const [place, variant] of [["hof", "holdem"], ["keller", "draw"], ["casino", "holdem"]]) {
    const tag = `${place}/${variant} ${w}×${h}`; await b.cmd("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: false });
    await b.cmd("Emulation.setCPUThrottlingRate", { rate: 1 }); await goto(b, U, 400);
    await b.q(`localStorage.clear(); localStorage.setItem("fk:gl","1"); localStorage.setItem("fk:test","1"); localStorage.setItem("fk:profil", ${JSON.stringify(JSON.stringify({ v: 3, name: "Simon", wallet: { chips: 90000 }, exp: 20000, settings: { lang: "de", sound: false, fullscreen: false, stil: process.argv[5] || "foto" } }))}); true`);
    await goto(b, "about:blank", 100); await goto(b, U + "#poker", 4200); await b.cmd("Emulation.setCPUThrottlingRate", { rate: cpu });
    await b.q(`document.querySelector('[data-place="${place}"]').click(); document.querySelector('[data-v="${variant}"]').click(); true`); await sleep(3000);
    const t0 = Date.now(); await b.q(`document.querySelector("[data-sit]").click(); true`); for (let i = 0; i < 90 && !await b.q(`!!document.querySelector(".pk.gl3")`); i++) await sleep(100);
    check(await b.q(`!!window.__pk3`), `${tag}: 3D-Tisch steht nach ${Date.now() - t0} ms`);
    await b.q(`window.__lt=[]; new PerformanceObserver(l=>l.getEntries().forEach(e=>__lt.push(Math.round(e.duration)))).observe({entryTypes:["longtask"]}); window.__fr=[]; (()=>{let a=performance.now(); const f=t=>{__fr.push(t-a); a=t; requestAnimationFrame(f);}; requestAnimationFrame(f);})(); true`);
    let hands = 0, quiet = null, film = null, off = [], sums = [], turns = 0, ace = false;
    for (const end = Date.now() + 75000; Date.now() < end && (hands < 4);) {
      const st = await b.q(`document.querySelector(".pk-ace") && !window.__ace ? (window.__ace = 1, "ass") : document.querySelector("[data-next]") ? "ende" : document.querySelector('${ACT}') ? "ich" : ""`);
      if (st === "ass" && !ace) { ace = true; await shot(`ass-${place}-${w}`); }
      if (st === "ich") {
        if (turns++ === 1) {                                         // in Ruhe: 2 s warten, dann darf kein einziges Bild mehr gezeichnet werden
          await sleep(2200); const a = await b.q(`__pk3.renderer.info.render.frame`); await sleep(1500); quiet = await b.q(`__pk3.renderer.info.render.frame`) - a; film = await b.q(`(()=>{const v=document.querySelector(".pk-room video"); return !!v&&!v.paused&&v.currentTime>0;})()`);
          const pl = await b.q(`JSON.stringify(__pk3.info().piles)`); for (const [k, n, w, c, hid] of JSON.parse(pl)) if (hid || Math.abs(n - w) >= 5) { check(false, `${tag}: Haufen ${k} zeigt ${w} statt ${n}, versteckt ${hid}`); }
          off = await b.q(`[...document.querySelectorAll(".pk-seat .avatar,.pk-seat .pk-plate,.pk-bet:not(:empty),.pk-pot:not(:empty),.pk-hand .pc,.pk-bar .btn,.pk-me .pk-plate")].filter(e=>{const r=e.getBoundingClientRect(); return r.left<-1||r.top<-1||r.right>innerWidth+1||r.bottom>innerHeight+1;}).map(e=>e.className+" "+e.textContent.slice(0,14))`); await shot(`zug-${place}-${w}`);
        }
        const all = turns === 4; if (all) await b.q(`(()=>{const r=document.querySelector('.pk-bar [data-a="raise"]'); if(!r) return; r.click(); const x=[...document.querySelectorAll(".pk-pre [data-to]")].pop(); if(x){x.click(); document.querySelector(".pk-raise [data-ok]").click();}})(); true`);
        else await b.q(`document.querySelector('${ACT}')?.click(); true`);
      }
      if (st === "ende") { await sleep(1500); hands++; sums.push(await b.q(`(()=>{const s=JSON.parse(localStorage.getItem("fk:profil")).poker.seat, t=[...document.querySelectorAll(".pk-seat .pk-stack")].map(e=>+e.textContent.replace(/\\D/g,"")); return t.length===4&&t.every(n=>n>=0)&&!!s;})()`)); await shot(`ende-${place}-${w}-${hands}`);
        if (await b.q(`!!document.querySelector("[data-show]")`)) { await b.q(`document.querySelector("[data-show]").click(); true`); await sleep(1400); await shot(`zeigen-${place}-${w}`); }
        await b.q(`document.querySelector("[data-next],.sheet [data-re]")?.click(); true`); }
      if (await b.q(`!!document.querySelector(".sheet [data-re]")`)) await b.q(`document.querySelector(".sheet [data-re]").click(); true`);
      await sleep(90);
    }
    const fr = (await b.q(`__fr`)).slice(5).sort((x, y) => x - y), lt = await b.q(`__lt`);
    check(hands >= 2, `${tag}: ${hands} Hände gespielt`); check(quiet === 0, `${tag}: bist du dran, wird nichts gezeichnet (${quiet} Bilder)`); check(film === true, `${tag}: Raumvideo läuft`); check(!off.length, `${tag}: alles im Bild ${JSON.stringify(off)}`); check(sums.every(Boolean), `${tag}: Stapel lesbar`);
    console.log(`    Bilder: p50 ${fr[fr.length >> 1].toFixed(1)} · p95 ${fr[Math.floor(fr.length * .95)].toFixed(1)} · p99 ${fr[Math.floor(fr.length * .99)].toFixed(1)} · max ${fr.at(-1).toFixed(0)} ms · lange Aufgaben ${lt.length}, längste ${Math.max(0, ...lt)} ms${ace ? " · Ass im Ärmel gesehen" : ""}`);
    await b.q(`location.hash="#home"; true`); await sleep(700); check(await b.q(`!document.querySelector(".pk canvas")`), `${tag}: Szene nach dem Verlassen weg`);
  }
  check(!b.realErrors().length, "keine Fehler " + b.realErrors().join(" | ").slice(0, 600));
} catch (e) { bad++; console.log("  ✘ Abbruch: " + e.stack); } finally { b.close(); }
console.log(bad ? `${bad} Fehler` : "alles gut"); setTimeout(() => process.exit(bad ? 1 : 0), 500);
