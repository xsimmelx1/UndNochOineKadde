// Randfälle (Server tools/serve.mjs muss laufen, Grafikchip nötig; Aufruf: node tools/edgetest.mjs [bilderordner]): Drehen mitten in Poker-Hand und UNOK-Partie, Grafikverlust bis Showdown, „Später weiter“ nach Handende, Rätsel hochkant
import { mkdirSync, writeFileSync } from "node:fs";
import { open, goto, sleep } from "./cdp.mjs";
const out = process.argv[2] || "", U = "http://127.0.0.1:8765/index.html"; if (out) mkdirSync(out, { recursive: true });
let bad = 0; const check = (ok, m) => { console.log((ok ? "  ✔ " : "  ✘ ") + m); if (!ok) bad++; };
const b = await open({ w: 844, h: 390, dpr: 2, gpu: true, port: 9497 });
const shot = async n => { if (!out) return; const s = await b.cmd("Page.captureScreenshot", { format: "jpeg", quality: 85 }); writeFileSync(`${out}/${n}.jpg`, Buffer.from(s.data || s.result.data, "base64")); };
const size = async (w, h) => { await b.cmd("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: true, screenOrientation: w > h ? { type: "landscapePrimary", angle: 90 } : { type: "portraitPrimary", angle: 0 } }); await sleep(900); };
const click = q => b.q(`(()=>{const e=document.querySelector(${JSON.stringify(q)}); e?.click(); return !!e;})()`), until = async (q, ms = 15000) => { for (const t = Date.now() + ms; Date.now() < t;) { if (await b.q(`!!document.querySelector(${JSON.stringify(q)})`)) return true; await sleep(80); } return false; };
const mine = `.pk-bar [data-a="call"],.pk-bar [data-a="check"]`, seat = () => b.q(`JSON.parse(localStorage.getItem("fk:profil")).poker.seat`);
const inView = q => b.q(`[...document.querySelectorAll(${JSON.stringify(q)})].filter(e=>e.offsetParent).every(e=>{const r=e.getBoundingClientRect();return r.left>=-2&&r.top>=-2&&r.right<=innerWidth+2&&r.bottom<=innerHeight+2})`);
const fan = () => b.q(`[...document.querySelectorAll("#hand .c")].every(e=>{const r=e.getBoundingClientRect();return r.left>=-2&&r.right<=innerWidth+2&&r.top<innerHeight-60})`);
const playOut = async () => { for (let i = 0; i < 60; i++) { if (await b.q(`!!document.querySelector(".pk-bar [data-next]")`)) return true; await click(`.pk-bar [data-a="check"]`) || await click(`.pk-bar [data-a="call"]`); await sleep(400); } return false; };
try {
  await goto(b, U, 300); await b.q(`localStorage.clear(); localStorage.setItem("fk:gl","1"); localStorage.setItem("fk:test","1"); localStorage.setItem("fk:profil", ${JSON.stringify(JSON.stringify({ v: 3, name: "Simon", wallet: { chips: 90000 }, exp: 20000, settings: { lang: "de", sound: false, fullscreen: false } }))}); true`);
  await goto(b, "about:blank", 100); await goto(b, U + "#poker", 3000); await click("[data-sit]"); await until(mine, 40000);
  // 1) drehen mitten in der Hand
  const h0 = (await seat()).hand.no, cards = () => b.q(`[...document.querySelectorAll(".pk-hand [data-c]")].map(e=>e.dataset.c).join()`), c0 = await cards();
  await size(390, 844); await until(".pk.gl3 .pk-bar .btn"); await sleep(600); await shot("poker-hoch");
  check((await seat()).hand.no === h0 && await cards() === c0, "Poker: nach Drehen gleiche Hand");
  check(await inView(".pk-bar .btn, .pk-seat .avatar"), "Poker hochkant: Knöpfe und Plätze im Bild");
  await size(844, 390); await sleep(600); await shot("poker-quer"); check(await inView(".pk-bar .btn, .pk-seat .avatar"), "Poker zurück quer: alles im Bild");
  // 2) Grafik weg mitten in der Hand → flacher Tisch, Hand spielt zu Ende
  await b.q(`__pk3.renderer.getContext().getExtension("WEBGL_lose_context").loseContext(); true`); await sleep(1200);
  check(await b.q(`!document.querySelector(".pk.gl3") && document.querySelectorAll(".pk-hand.shown [data-c], .pk-hand:not(.gone) [data-c]").length >= 2`), "Grafikverlust: Karten als HTML weiter sichtbar");
  check(await playOut(), "Grafikverlust: Hand bis zum Ende gespielt"); await shot("flach-ende");
  // 3) „Später weiter“ nach Handende: Stapel bleiben, nichts doppelt ausgezahlt
  const s1 = await seat(), sum1 = s1.stacks.reduce((a, x) => a + x, 0), w1 = await b.q(`JSON.parse(localStorage.getItem("fk:profil")).wallet.chips`);
  await click("[data-menu]"); await sleep(300); check(await click("[data-later]"), "Später weiter im Pausenmenü"); await sleep(1500);
  await goto(b, U + "#poker", 2500); const s2 = await seat(), w2 = await b.q(`JSON.parse(localStorage.getItem("fk:profil")).wallet.chips`);
  check(s2.stacks.reduce((a, x) => a + x, 0) === sum1 && s2.stacks[0] === s1.stacks[0] && w2 === w1, `Später weiter: Chips unverändert (${sum1}/${w1})`);
  await b.q(`[...document.querySelectorAll("[data-go]")].find(e=>e.textContent.includes("Weiterspielen"))?.click(); true`); await sleep(3000); await shot("rueck2"); check(await until(mine + ", .pk-bar [data-next], .pk-seat.turn", 30000), "Tisch geht nach Rückkehr weiter");
  // 4) UNOK: Partie starten, drehen
  await goto(b, U + "#lobby", 2000); await click("[data-mode='grund']"); await sleep(300); await click(".playbox [data-play]"); await sleep(4000); await shot("unok-quer");
  const n0 = await b.q(`document.querySelectorAll("#hand .c").length`);
  await size(390, 844); await sleep(800); await shot("unok-hoch"); const n1 = await b.q(`document.querySelectorAll("#hand .c").length`);
  check(n0 > 0 && n1 === n0, `UNOK: nach Drehen gleiche Handkarten (${n0}/${n1})`); check(await fan(), "UNOK hochkant: Handkarten im Bild");
  await size(844, 390); await sleep(800); await shot("unok-quer2"); check(await fan(), "UNOK zurück quer: Handkarten im Bild");
  // 5) Rätsel hochkant
  await size(390, 844); await goto(b, U + "#raetsel", 2500); await shot("raetsel-hoch"); check(await b.q(`document.documentElement.scrollWidth <= innerWidth + 1`), "Rätsel hochkant: nichts seitlich abgeschnitten");
  check(!b.realErrors().length, "keine Fehler " + b.realErrors().join(" | ").slice(0, 600));
} catch (e) { bad++; console.log("  ✘ Abbruch: " + e.stack); } finally { b.close(); }
console.log(bad ? `${bad} Fehler` : "alles gut"); setTimeout(() => process.exit(bad ? 1 : 0), 500);
