// Story: Startseite → Karte → Gespräch → Tisch → Sieg mit Übergang in die nächste Welt, zweite Chance, Niederlage, Weiterspielen nach Neuladen.
// Aufruf (Server tools/serve.mjs muss laufen, Grafikchip nötig): node tools/storytest.mjs [bilderordner] [größen, z. B. 844x390,390x844]
import { mkdirSync, writeFileSync } from "node:fs";
import { open, goto, sleep } from "./cdp.mjs";
const out = process.argv[2] || "", U = "http://127.0.0.1:8765/index.html"; if (out) mkdirSync(out, { recursive: true });
let bad = 0; const check = (ok, m) => { console.log((ok ? "  ✔ " : "  ✘ ") + m); if (!ok) bad++; };
const b = await open({ w: 844, h: 390, dpr: 2, gpu: true, port: 9495 });
const shot = async n => { if (!out) return; const s = await b.cmd("Page.captureScreenshot", { format: "jpeg", quality: 88 }); writeFileSync(`${out}/${n}.jpg`, Buffer.from(s.data || s.result.data, "base64")); };
const has = q => b.q(`!!document.querySelector(${JSON.stringify(q)})`), click = q => b.q(`(()=>{const e=document.querySelector(${JSON.stringify(q)}); e?.click(); return !!e;})()`), until = async (q, ms = 9000) => { for (const t = Date.now() + ms; Date.now() < t;) { if (await has(q)) return true; await sleep(80); } return false; };
const off = () => b.q(`[...document.querySelectorAll("#screen .game,#screen .place,#screen .st-row,#screen [data-play],.st-scene .btn,.st-scene .st-box,.sheet .btn")].filter(e=>{const r=e.getBoundingClientRect(); return r.width && (r.left<-1||r.right>innerWidth+1||r.bottom>innerHeight+1||(e.closest('.playbox')&&r.bottom>e.closest('.playbox').getBoundingClientRect().bottom+1)||(e.matches('.game')&&document.querySelector('#screen').scrollHeight>innerHeight+2));}).map(e=>e.className+" "+e.textContent.trim().slice(0,20))`);
const prof = () => b.q(`JSON.parse(localStorage.getItem("fk:profil"))`);
const ACT = `.pk-bar [data-a="call"],.pk-bar [data-a="check"],.pk-bar [data-a="draw"]`;
const load = async p => { await goto(b, U, 300); await b.q(`localStorage.clear(); localStorage.setItem("fk:gl","1"); localStorage.setItem("fk:profil", ${JSON.stringify(JSON.stringify({ v: 3, name: "Simon", wallet: { chips: 500 }, exp: 2000, settings: { lang: "de", sound: false, fullscreen: false }, ...p }))}); true`); await goto(b, "about:blank", 100); };
const through = async (n, name) => { for (let i = 0; i < 9 && await has(".st-scene"); i++) { await sleep(i ? 260 : 700); if (i < n) await shot(`${name}-${i}`); await click(".st-scene [data-n]"); await sleep(120); if (await has(".st-talk.off")) { await sleep(700); await shot(`${name}-uebergang`); await sleep(1400); } } };
try { for (const [w, h] of (process.argv[3] || "844x390,390x844,640x360").split(",").map(x => x.split("x").map(Number))) {
  const tag = `${w}×${h}`; await b.cmd("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: false });
  await load({}); await goto(b, U + "#home", 2200); await shot(`home-${w}`); check(!(await off()).length, `${tag}: Startseite passt ${JSON.stringify(await off())}`);
  await click(".g-story"); await sleep(900); await shot(`karte-${w}`); check(await has(".stmap [data-play]"), `${tag}: Karte offen`); check(!(await off()).length, `${tag}: Karte passt ${JSON.stringify(await off())}`);
  await click("[data-play]"); check(await until(".st-scene"), `${tag}: Gespräch beginnt`); await sleep(500); check(!(await off()).length, `${tag}: Gespräch passt ${JSON.stringify(await off())}`); await through(4, `start-${w}`);
  check(await until(".pk.look-strich .pk-bar .btn, .pk.look-strich .pk-seat.turn", 12000), `${tag}: Tisch in der Optik der Welt`); await until(ACT, 15000); await shot(`tisch-${w}`); check(/Überstehe 6 Hände/.test(await b.q(`document.querySelector(".pk-info")?.textContent||""`)), `${tag}: Ziel steht am Tisch`);
  // neu laden: Platz, Ziel und Optik bleiben
  await goto(b, "about:blank", 100); await goto(b, U + "#pokertisch", 3000); check(await has(".pk.look-strich") && (await prof()).poker.seat.story.no === 0, `${tag}: nach dem Neuladen geht es weiter`);
  // letzter Tisch der ersten Welt, gewonnen: der Gegner hat fast nichts mehr
  const seat = (story, stacks) => ({ variant: "holdem", place: "casino", m: 0, stacks, button: 0, names: ["", "Diamant-Dora", "Monsieur Bluff", "Frau Doktor", "Silberzunge"], styles: [], no: 5, bought: 100, past: [], re: [0, 0, 0, 0, 0], beat: [], story });
  await load({ story: { stars: [3, 2], seen: 1 }, poker: { seat: seat({ no: 2, beat: true, show: 0, bluff: 0, re: 0 }, [180, 100, 0, 100, 120]) } }); await goto(b, U + "#pokertisch", 1500);
  check(await until(".st-scene", 12000), `${tag}: nach dem Sieg wird erzählt`); await through(5, `sieg-${w}`); check(await until(".sheet [data-n]"), `${tag}: Ergebnis mit „Weiter“`); await sleep(500); await shot(`ergebnis-${w}`);
  const p = await prof(); check(p.story.stars.length === 15 && p.story.stars[2] === 3 && p.story.seen === 2 && !p.poker.seat && p.wallet.chips === 560, `${tag}: 3 Sterne, 60 Chips, Platz frei (${p.story.stars.slice(0, 4)} · ${p.wallet.chips})`);
  await click(".sheet [data-n]"); check(await until(".st-scene.look-trick"), `${tag}: weiter in der zweiten Welt`); await click(".st-scene [data-skip]"); check(await until(".pk.look-trick .pk-bar .btn, .pk.look-trick .pk-seat.turn", 12000), `${tag}: zweiter Tisch steht`);
  // Stapel leer: zweite Chance, danach verloren
  await load({ story: { stars: [3, 2], seen: 1 }, poker: { seat: seat({ no: 2, beat: false, show: 0, bluff: 0, re: 0 }, [0, 100, 160, 120, 120]) } }); await goto(b, U + "#pokertisch", 1500);
  check(await until(".sheet [data-re]", 12000), `${tag}: zweite Chance`); await shot(`chance-${w}`); await click(".sheet [data-re]"); check(await until(".pk-seat.turn, .pk-bar .btn", 12000) && (await prof()).poker.seat.story.re === 1, `${tag}: neuer Stapel, es geht weiter`);
  await load({ story: { stars: [3, 2], seen: 1 }, poker: { seat: seat({ no: 2, beat: false, show: 0, bluff: 0, re: 1 }, [0, 100, 160, 120, 120]) } }); await goto(b, U + "#pokertisch", 1500);
  check(await until(".sheet [data-a]", 12000) && (await prof()).story.stars[2] === 0 && (await prof()).wallet.chips === 500, `${tag}: verloren kostet nichts`); await sleep(400); await shot(`verloren-${w}`);
  // Ende der Geschichte
  await load({ story: { stars: Array(14).fill(3), seen: 5 }, poker: { seat: { ...seat({ no: 14, beat: true, show: 0, bluff: 0, re: 1 }, [380, 60, 0, 40, 20]), names: ["", "Der Baron", "Madame Rouge", "Lady Karat", "Silberzunge"] } } }); await goto(b, U + "#pokertisch", 1500); await until(".st-scene", 12000); await through(4, `ende-${w}`); await sleep(700); await shot(`finale-${w}`); check(/Fünf Asse/.test(await b.q(`document.querySelector(".sheet")?.textContent||""`)), `${tag}: Finale`);
  await click(".sheet [data-k]"); await sleep(600); await shot(`karte-voll-${w}`);
} check(!b.realErrors().length, "keine Fehler " + b.realErrors().join(" | ").slice(0, 600)); } catch (e) { bad++; console.log("  ✘ Abbruch: " + e.stack); } finally { b.close(); }
console.log(bad ? `${bad} Fehler` : "alles gut"); setTimeout(() => process.exit(bad ? 1 : 0), 500);
