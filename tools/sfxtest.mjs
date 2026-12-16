// Klang-Regler: Gesamt-, Gruppen- und Einzel-Lautstärke, Tonhöhe, Ausschnitt eigener Dateien – gemessen an den wirklich
// gestarteten Tonquellen. Server tools/serve.mjs muss laufen. Aufruf: node tools/sfxtest.mjs [bild.png]
import { open, goto, sleep } from "./cdp.mjs";
const URL = "http://127.0.0.1:8765/index.html"; let bad = 0; const check = (ok, m) => { console.log((ok ? "  ✔ " : "  ✘ ") + m); if (!ok) bad++; };
const b = await open({ w: 844, h: 390, port: 9475 });
// Mitschreiben: jede Quelle mit Tempo und dem Produkt aller Verstärker bis zum Ausgang
const HOOK = `(() => { window.__src = []; const C = AudioNode.prototype.connect; AudioNode.prototype.connect = function (n, ...a) { this.__to = n; return C.call(this, n, ...a); };
  const S = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { let g = 1, n = this.__to; while (n && n !== n.context.destination) { if (n.gain) g *= n.gain.value; n = n.__to; } __src.push({ rate: this.playbackRate.value, g, dur: this.buffer.duration }); return S.apply(this, a); }; })()`;
try {
  await b.cmd("Page.addScriptToEvaluateOnNewDocument", { source: HOOK });
  await goto(b, URL, 500); await b.q(`localStorage.clear(); localStorage.setItem("fk:profil", ${JSON.stringify(JSON.stringify({ v: 3, name: "Test", wallet: { chips: 900, supplies: [] }, exp: 2000, settings: { lang: "de", sound: true, fullscreen: false } }))}); true`);
  await goto(b, URL + "?x=1#klaenge", 1200);
  const hit = async (n, o = "{}") => { await b.q(`__src.length = 0; import("./ui/sound.js").then(m => { m.play(${JSON.stringify(n)}, ${o}); return true; })`); await sleep(120); return b.q(`__src`); };
  const avg = async (n, key, o) => { let s = 0; for (let i = 0; i < 12; i++) s += (await hit(n, o))[0]?.[key] ?? 0; return s / 12; };
  const set = async (sel, v) => { await b.q(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); i.value = ${v}; i.dispatchEvent(new Event("input")); i.dispatchEvent(new Event("change")); return true; })()`); await sleep(250); };
  const near = (a, x, t = .06) => Math.abs(a / x - 1) < t;
  await b.tap(`[data-n="card"] [data-play]`, { wait: 900 });
  const g0 = await avg("pkflip", "g"), c0 = await avg("card", "g"), r0 = await avg("card", "rate"); check(c0 > 0 && g0 > 0, `Standard: Karte ${c0.toFixed(3)}, offene Karte ${g0.toFixed(3)}`);
  await set(`[data-vol="all"]`, 50); check(near(await avg("card", "g"), c0 / 2), "Gesamtlautstärke 50 % halbiert");
  await set(`[data-vol="all"]`, 100); await set(`[data-vol="g:karten"]`, 40); check(near(await avg("card", "g"), c0 * .4) && near(await avg("pkflip", "g"), g0), "Gruppe Karten 40 % wirkt nur auf Karten");
  await set(`[data-vol="g:karten"]`, 100);
  await b.tap(`[data-n="card"] [data-tune]`, { wait: 300 }); await set(`[data-n="card"] [data-r="vol"]`, 20); check(near(await avg("card", "g"), c0 * .2), "Einzel-Lautstärke 20 % für einen eingebauten Klang");
  await set(`[data-n="card"] [data-r="rate"]`, 150); check(near(await avg("card", "rate"), r0 * 1.5), "Tonhöhe 150 %");
  await b.q(`document.querySelector('[data-n="card"]').closest(".sfx-grp").querySelector("details").open = true`); await b.q(`document.querySelector('[data-n="card.w4"] [data-tune]').click()`); await set(`[data-n="card.w4"] [data-r="vol"]`, 50);
  check(near(await avg("card", "g", `{ sub: ["w4"] }`), c0 * .1) && near(await avg("card", "g", `{ sub: ["n"] }`), c0 * .2), "Unterklang +4 zusätzlich halb so laut");
  // eigene Datei: 2 s, Ausschnitt 0,5–1,2 s
  await b.q(`(async () => { const sr = 8000, n = sr * 2, d = new DataView(new ArrayBuffer(44 + n * 2)), w = (o, s) => [...s].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0))); w(0, "RIFF"); d.setUint32(4, 36 + n * 2, true); w(8, "WAVEfmt "); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, sr, true); d.setUint32(28, sr * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); w(36, "data"); d.setUint32(40, n * 2, true); for (let i = 0; i < n; i++) d.setInt16(44 + i * 2, Math.sin(i / 5) * 9000, true);
    const m = await import("./ui/sound.js"); await m.setOwnFile("pkcheck", new File([d.buffer], "test.wav")); location.hash = "#einst"; return true; })()`); await sleep(500); await b.q(`location.hash = "#klaenge"; true`); await sleep(900);
  await b.q(`document.querySelector('[data-n="pkcheck"] [data-tune]').click()`); await set(`[data-n="pkcheck"] [data-r="from"]`, .5); await set(`[data-n="pkcheck"] [data-r="to"]`, 1.2); await sleep(300);
  const own = (await hit("pkcheck"))[0]; check(own && Math.abs(own.dur - .7) < .02, `eigene Datei: Ausschnitt ${own?.dur.toFixed(2)} s statt 2 s`);
  await b.q(`document.querySelector('[data-n="pkcheck"]').scrollIntoView({ block: "center" })`); await sleep(200); if (process.argv[2]) { await b.shot(process.argv[2]); await b.q(`document.querySelector("#screen").scrollTop = 0; true`); await sleep(150); await b.shot(process.argv[2].replace(".png", "-oben.png")); }
  await b.cmd("Page.reload"); await sleep(1300); await b.tap(`[data-n="deal"] [data-play]`, { wait: 700 });
  check(near(await avg("card", "g"), c0 * .2) && Math.abs((await hit("pkcheck"))[0].dur - .7) < .02, "nach dem Neuladen gespeichert");
  for (const p of ["taverne", "lofi", "spielhalle", "weltall"]) { await b.q(`import("./ui/sound.js").then(m => { m.setPack("${p}"); for (const [k] of m.SOUNDS) m.preview(k); return true; })`); await sleep(350); }
  await b.q(`import("./ui/sound.js").then(m => { m.setPack("stube"); return true; })`);
  await b.q(`document.querySelector("[data-allstd]").click()`); await sleep(1500); check(near(await avg("card", "g"), c0), "„Alle auf Standard“ setzt auch die Regler zurück");
  check(!b.realErrors().length, "keine Fehler " + JSON.stringify(b.realErrors().slice(0, 3)));
} finally { b.close(); }
console.log(bad ? `${bad} Prüfungen fehlgeschlagen` : "Alle Klang-Prüfungen bestanden."); process.exit(bad ? 1 : 0);
