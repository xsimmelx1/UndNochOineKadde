// Optik mitten in der Hand wechseln: gleiche Hand, neue Karten und neuer Raum, kein Speicher bleibt liegen, in Ruhe läuft nichts.
// Aufruf (Server tools/serve.mjs muss laufen, Grafikchip nötig): node tools/looktest.mjs [bilderordner]
import { mkdirSync, writeFileSync } from "node:fs";
import { open, goto, sleep } from "./cdp.mjs";
const out = process.argv[2] || "", U = "http://127.0.0.1:8765/index.html"; if (out) mkdirSync(out, { recursive: true });
let bad = 0; const check = (ok, m) => { console.log((ok ? "  ✔ " : "  ✘ ") + m); if (!ok) bad++; };
const b = await open({ w: 844, h: 390, dpr: 2, gpu: true, port: 9496 });
const shot = async n => { if (!out) return; const s = await b.cmd("Page.captureScreenshot", { format: "jpeg", quality: 88 }); writeFileSync(`${out}/${n}.jpg`, Buffer.from(s.data || s.result.data, "base64")); };
const click = q => b.q(`(()=>{const e=document.querySelector(${JSON.stringify(q)}); e?.click(); return !!e;})()`), until = async (q, ms = 15000) => { for (const t = Date.now() + ms; Date.now() < t;) { if (await b.q(`!!document.querySelector(${JSON.stringify(q)})`)) return true; await sleep(80); } return false; };
const mine = `.pk-bar [data-a="call"],.pk-bar [data-a="check"]`, hand = () => b.q(`[...document.querySelectorAll(".pk-hand [data-c]")].map(e=>e.dataset.c).join()+"|"+JSON.parse(localStorage.getItem("fk:profil")).poker.seat.hand.no`);
try {
  await goto(b, U, 300); await b.q(`localStorage.clear(); localStorage.setItem("fk:gl","1"); localStorage.setItem("fk:test","1"); localStorage.setItem("fk:profil", ${JSON.stringify(JSON.stringify({ v: 3, name: "Simon", wallet: { chips: 90000 }, exp: 20000, settings: { lang: "de", sound: false, fullscreen: false } }))}); true`);
  await goto(b, "about:blank", 100); await goto(b, U + "#poker", 3000); await click("[data-sit]"); await until(mine, 40000); const h0 = await hand(), mem = [];
  for (let r = 0; r < 3; r++) for (const l of ["comic", "spiel", "trick", "strich", "foto"]) {
    await click("[data-menu]"); await sleep(250); await click("[data-oglook]"); await until(`[data-lk="${l}"]`); await sleep(250); if (!r && l === "comic") await shot("auswahl"); const t0 = Date.now(); await click(`[data-lk="${l}"]`); const ok = await until(`.pk.look-${l}.gl3 .pk-bar .btn`); const t = Date.now() - t0; await sleep(500);
    if (!r) { check(ok && await hand() === h0, `${l}: gleiche Hand nach ${t} ms`); await shot(`wechsel-${l}`); await sleep(1500); const a = await b.q(`__pk3.renderer.info.render.frame`); await sleep(1200); check(await b.q(`__pk3.renderer.info.render.frame`) === a, `${l}: in Ruhe kein Bild`); }
    if (l === "foto") { await b.cmd("HeapProfiler.collectGarbage", {}); const x = await b.q(`({t:__pk3.renderer.info.memory.textures,g:__pk3.renderer.info.memory.geometries,h:Math.round(performance.memory.usedJSHeapSize/1e6),c:document.querySelectorAll("canvas").length,v:document.querySelectorAll("video").length})`); mem.push(x); console.log("   ", JSON.stringify(x)); } }
  check(mem[2].t <= mem[0].t + 2 && mem[2].g <= mem[0].g + 2 && mem[2].h <= mem[0].h + 12 && mem[2].c === mem[0].c && mem[2].v <= 1, "Speicher bleibt nach 15 Wechseln gleich");
  await click("[data-menu]"); await sleep(250); await click("[data-oglook]"); await sleep(300); await b.q(`(document.querySelector("#modal .scrim, #modal > .bg") || document.querySelector("#modal")).click(); true`); await sleep(400); check(await b.q(`!!document.querySelector(".pk.look-foto") && !document.querySelector("#modal .lk-grid")`), "Auswahl ohne Wahl schließen");
  await click(mine.split(",")[0]) || await click(mine.split(",")[1]); check(await until(".pk-seat.turn, [data-next], " + mine, 9000), "Spiel geht weiter");
  check(!b.realErrors().length, "keine Fehler " + b.realErrors().join(" | ").slice(0, 500));
} catch (e) { bad++; console.log("  ✘ Abbruch: " + e.stack); } finally { b.close(); }
console.log(bad ? `${bad} Fehler` : "alles gut"); setTimeout(() => process.exit(bad ? 1 : 0), 500);
