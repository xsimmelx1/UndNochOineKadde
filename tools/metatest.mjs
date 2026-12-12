// Trophäen, Trophäenstraße, Tagesregeln und Sprüche am Tisch. Aufruf: node tools/metatest.mjs [outdir]
import { open, goto, sleep } from "./cdp.mjs";
import { humanStep } from "./player.mjs";
const out = process.argv[2] || process.env.TEMP + "/claude";
const b = await open({ w: 844, h: 390 });
let fails = 0;
const check = (ok, msg) => { console.log((ok ? "  ✔ " : "  ✘ ") + msg); if (!ok) fails++; };
const prof = () => b.q(`JSON.parse(localStorage.getItem("fk:profil"))`);
try {
  await goto(b, "http://127.0.0.1:8765/index.html", 800);
  await b.q(`localStorage.clear(); localStorage.setItem("fk:profil", JSON.stringify({ v: 2, name: "Test", wallet: { chips: 2000, supplies: [] }, exp: 400,
    trophies: { cur: 98, best: 98 }, settings: { sound: false, speed: "schnell", turnTime: 0, matchTime: 180, chat: true } })); true`);
  await b.cmd("Page.reload", { ignoreCache: true }); await sleep(1200);
  check(await b.q(`document.querySelector("#topbar .pill.tro")?.textContent.trim() === "98"`), "Kopfleiste zeigt 98 Trophäen");
  await b.tap(`[data-mode="tag"]`, { wait: 400 });
  const day = await b.q(`document.querySelector('.playbox .pb-head small')?.textContent || ""`);
  check(/^(Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag): /.test(day), "Tagesregeln zeigen den heutigen Tag: " + day);
  await b.shot(out + "/meta-lobby.png");
  await b.tap(`#topbar .pill.tro`, { wait: 500 });
  const road = await b.q(`({ steps: document.querySelectorAll(".path .step").length, done: document.querySelectorAll(".path .step.done").length, cur: document.querySelectorAll(".path .step.cur").length, h: location.hash })`);
  check(road.h === "#trophaeen" && road.steps === 21 && road.done === 3 && road.cur === 1, `Trophäenstraße: ${road.steps} Stufen, ${road.done} erreicht, nächste markiert`);
  await b.shot(out + "/meta-strasse.png");
  await b.tap(".back", { wait: 400 }); await b.tap(`.tile[data-go="regeln"]`, { wait: 500 });
  check(await b.q(`/Trophäen/.test(document.querySelector("#screen").textContent) && document.querySelectorAll("#screen table.t").length >= 5`), "Regeln & Zahlen nennen Trophäen-Formeln und Tagesregeln");
  await b.tap(".back", { wait: 400 });
  // Tagesregeln-Partie ×1
  await b.tap(`[data-mode="tag"]`, { wait: 250 }); await b.tap("[data-practice]", { wait: 700 });
  await b.tap(`[data-t="1"]`, { wait: 300 });
  await b.tap("[data-start]", { wait: 3500 });
  const run = (await prof()).running;
  const want = await b.q(`import("./engine/modes.js").then(m => m.DAY_RULES[m.dayIndex()])`);
  check(run?.mode === "tag" && JSON.stringify(run.cfg.rules) === JSON.stringify({ ...want.rules, stack2: true }) && JSON.stringify(run.cfg.extras) === JSON.stringify(want.extras), "Partie nutzt die heutigen Regeln: " + want.name);
  check(await b.q(`!!document.querySelector(".table.th-stube") && document.querySelectorAll(".seat .avatar svg.face").length >= 1 && !!document.querySelector("#meinfo .avatar svg.face")`), "Tisch in der Kulisse „Wohnzimmer“ (altes Profil mit „Wiese“ umgestellt) mit gezeichneten Avataren");
  // Sprüche
  await b.tap("#tSay", { wait: 300 });
  check(await b.q(`!document.querySelector("#emotes").hidden`), "Spruch-Auswahl öffnet sich");
  await b.shot(out + "/meta-emotes.png");
  await b.tap(`#emotes [data-say="Gut gespielt!"]`, { wait: 150 });
  const sayNow = await b.q(`({ bubble: [...document.querySelectorAll(".bubble.say")].map(x => x.textContent), hidden: document.querySelector("#emotes").hidden, cd: document.querySelector("#tSay").disabled })`);
  if (!sayNow) console.log("  Zustand:", JSON.stringify(await b.q(`({ h: location.hash, em: !!document.querySelector("#emotes"), modal: document.querySelector("#modal")?.innerText.slice(0, 200) })`)), JSON.stringify(b.realErrors()));
  check(sayNow?.bubble.includes("Gut gespielt!") && sayNow?.hidden && sayNow?.cd, "Spruch erscheint als Sprechblase, Auswahl zu, 10 s Abklingzeit");
  await sleep(200); await b.shot(out + "/meta-say.png");
  await sleep(10500);
  check(await b.q(`!document.querySelector("#tSay").disabled`), "nach 10 s wieder frei");
  // zu Ende spielen
  let r = ""; const t0 = Date.now();
  while (Date.now() - t0 < 240000) { r = await humanStep(b); if (r === "done") break; await sleep(["wait", "idle"].includes(r) ? 250 : 400); }
  await sleep(1500);
  const p = await prof();
  const res = await b.q(`({ tro: document.querySelector(".trores")?.textContent.replace(/\\s+/g, " ").trim() || "", road: [...document.querySelectorAll(".unlock")].map(x => x.textContent).filter(t => /Trophäenstraße/.test(t)) })`);
  const place = p.fair[0].ranking.indexOf(0);
  const exp = place === 0 ? 98 + 16 + 2 : place === 1 ? 98 : place === 2 ? 97 : 96;
  check(r === "done" && p.trophies.cur === exp, `Trophäen nach Platz ${place + 1}: 98 → ${p.trophies.cur} (erwartet ${exp})`);
  check(!!res.tro, "Ergebnis zeigt die Trophäen: " + res.tro);
  check(place === 0 ? res.road.length === 1 && p.trophies.road === 4 : res.road.length === 0, place === 0 ? "Stufe 100 erreicht und gemeldet: " + res.road[0] : "keine neue Stufe");
  await b.shot(out + "/meta-ergebnis.png");
  await b.q(`location.hash = "#einst"; true`); await sleep(600);
  check(await b.q(`!!document.querySelector('[data-k="chat"]')`), "Einstellung „Sprüche der Bots“ vorhanden");
  await b.tap(`[data-seg="theme"] [data-v="arena"]`, { wait: 200 });
  check(await b.q(`document.body.dataset.theme === "arena" && JSON.parse(localStorage.getItem("fk:profil")).settings.theme === "arena"`), "Tisch-Kulisse umschaltbar (Arena) und gespeichert");
  if (b.tapFails.length) { console.log("Tipp-Fehler:\n  " + b.tapFails.join("\n  ")); fails += b.tapFails.length; }
  console.log("Fehler:", b.realErrors().join("\n") || "keine");
  if (b.realErrors().length) fails++;
} finally { b.close(); }
console.log(fails ? `\n✘ ${fails} Probleme` : "\n✔ Meta-Test bestanden");
process.exit(fails ? 1 : 0);
