// Bildergalerie mit Layout-Prüfung: jeder Bildschirm und jeder Dialog, per echtem Tippen erreicht, in sechs Formaten.
// Je Zustand: Screenshot + automatische Prüfung (abgeschnitten, verdeckt, zu klein, überlappend, Text abgeschnitten, Seite zu breit).
// Am Ende Übersichtsbögen (bogen-<format>-<n>.png) zum Ansehen. Aufruf (Server muss laufen): node tools/gallery.mjs <outdir> [format…]
import { open, goto, sleep } from "./cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { newGame, canPlay } from "../site/engine/game.js";
import { buildConfig, MODES } from "../site/engine/modes.js";
import { commitment, gameSeed } from "../site/engine/rng.js";

const out = process.argv[2] || process.env.TEMP + "/claude/galerie";
const only = process.argv.slice(3);
mkdirSync(out, { recursive: true });
const SIZES = [[640, 360, "s640"], [844, 390, "m844"], [915, 412, "l915"], [1024, 768, "tab-quer"], [1280, 720, "breit"], [390, 844, "handy-hoch"]].filter(s => !only.length || only.includes(s[2]));
const URL = "http://127.0.0.1:8765/index.html";
const players = [{ name: "Maximilian", bot: false }, { name: "Ada", bot: "mittel" }, { name: "Bo", bot: "leicht" }, { name: "Cem", bot: "stark" }];

// Laufende Partie mit passender Starthand suchen (deterministisch), damit Farbwahl/Tausch/Abgeben sicher erreichbar sind
async function findRunning(mode, house, want) {
  const cfg = buildConfig(mode, { house, players });
  for (let i = 0; i < 20000; i++) {
    const serverSeed = createHash("sha256").update("galerie:" + mode + ":" + i).digest("hex");
    const seed = await gameSeed(serverSeed, "galerie", 1);
    const { s } = newGame({ ...cfg, snap: false }, seed);
    if (s.cur !== 0 || s.pend || s.stack) continue;
    const hand = s.hands[0].map(id => s.cards[id]);
    if (want(s, hand)) return { mode, tableIdx: 0, ladder: MODES[mode].ladder || null, cfg, seed, serverSeed, commit: await commitment(serverSeed), playerSeed: "galerie", gameNo: 1, log: [],
      names: players.map(p => p.name), levels: ["gemischt", "mittel", "leicht", "stark"], tourney: false, started: Date.now(), chips0: 5000 };
  }
  throw new Error("kein passender Seed für " + mode);
}
const R1 = await findRunning("grund", { sevenZero: true }, (s, h) => h.some(c => c.k === "w") && h.some(c => c.k === "n" && c.v === 7 && canPlay(s, 0, c)));
const R2 = await findRunning("ueberleben", {}, (s, h) => h.some(c => c.k === "half"));
const prof = (extra = {}) => ({ v: 2, name: "Maximilian", wallet: { chips: 5000, supplies: [], dailyLast: null, dailyCount: 3 }, exp: 2000, gameNo: 1,
  settings: { sound: false, speed: "schnell", turnTime: 0, botLevel: "gemischt", playerSeed: "" }, ...extra });

const findings = [];
const sheets = {};
for (const [w, h, size] of SIZES) {
  console.log(`== ${size} (${w}×${h})`);
  const b = await open({ w, h, port: 9340 });
  const shots = (sheets[size] = []);
  const hoch = size === "handy-hoch";              // hochkant: Tisch zeigt nur „quer drehen“
  const snap = async (name, { scrollBottom = false } = {}) => {
    await sleep(350);
    if (scrollBottom) {                                   // echt wischen (Mausrad) in der Mitte des Dialogs bzw. der Seite
      const p = await b.q(`(() => { const m = document.querySelector("#modal:not([hidden]) .su-opts") || document.querySelector("#modal:not([hidden]) .sheet"); const r = (m || document.querySelector("#screen")).getBoundingClientRect(); return { x: r.left + r.width / 2, y: Math.min(innerHeight - 20, r.top + r.height / 2) }; })()`);
      for (let i = 0; i < 4; i++) { await b.cmd("Input.dispatchMouseEvent", { type: "mouseWheel", x: p.x, y: p.y, deltaX: 0, deltaY: 2500 }); await sleep(150); }
      await sleep(300);
    }
    const file = `${out}/${size}-${String(shots.length + 1).padStart(2, "0")}-${name}.png`;
    await b.shot(file); shots.push({ file, name });
    const a = await b.audit();
    for (const x of a) findings.push(`${size} · ${name}: ${x}`);
    if (a.length) console.log(`  ${name}: ${a.length} Auffälligkeiten`);
  };
  const setProfile = async p => { await b.q(`localStorage.clear(); localStorage.setItem("fk:profil", ${JSON.stringify(JSON.stringify(p))}); true`); await goto(b, URL + "#lobby", 300); await b.cmd("Page.reload", { ignoreCache: true }); await sleep(1500); };
  const closeDlg = async () => { if (await b.q(`!document.querySelector("#modal").hidden`)) {   // Vollbild-Dialoge haben einen Zurück-Knopf statt Hintergrund
    if (await b.q(`!!document.querySelector("#modal [data-close]")`)) await b.tap("#modal [data-close]"); else await b.tapAt(6, 6); await sleep(350); } };
  const step = async (label, f) => { try { await f(); } catch (e) { findings.push(`${size} · ${label}: Abbruch – ${e.message}`); console.log("  ✘ " + label + ": " + e.message); } };
  try {
    await goto(b, URL, 600);
    await step("Neuling", async () => { await setProfile({ v: 2, name: "Du" }); await snap("lobby-neuling"); });
    await step("Lobby", async () => {
      await setProfile(prof());
      await snap("lobby"); await snap("lobby-unten", { scrollBottom: true });
    });
    await step("Tischwahl", async () => {
      await b.tap(`[data-mode="grund"]`, { wait: 250 }); await b.tap("[data-practice]", { wait: 700 }); await snap("tischwahl-grund"); await snap("tischwahl-grund-unten", { scrollBottom: true }); await closeDlg();
      await b.tap(`[data-mode="labor"]`, { wait: 250 }); await b.tap("[data-practice]", { wait: 700 }); await snap("tischwahl-labor"); await snap("tischwahl-labor-unten", { scrollBottom: true }); await closeDlg();
    });
    await step("Partie läuft", async () => {
      await setProfile(prof({ running: R1 }));
      await snap("lobby-partie-laeuft");
      await b.tap(`[data-mode="doppel"]`, { wait: 250 }); await b.tap("[data-practice]", { wait: 700 }); await snap("dialog-partie-laeuft");
      await b.tap("#modal [data-c]", { wait: 3800 }); await snap("tisch");
    });
    if (!hoch) {
      await step("Farbwahl", async () => {
        await b.playPick(`[...document.querySelectorAll("#hand .c")].find(c => /^Joker(,|$)/.test(c.getAttribute("aria-label")))`, { wait: 600 }); await snap("farbwahl");
        await b.tap("#modal [data-x]", { wait: 300 });
      });
      await step("Tausch", async () => {
        await b.playPick(`[...document.querySelectorAll("#hand .c.ok")].find(c => /(^| )7(,|$)/.test(c.getAttribute("aria-label")))`, { wait: 1400 }); await snap("tausch-7");
        await b.tap("#modal [data-q]", { wait: 1500 });
      });
      await step("Pause", async () => {
        await b.tap("#tMenu", { wait: 400 }); await snap("pause");
        await b.tap('[data-m="rules"]', { wait: 500 }); await snap("regeln-am-tisch"); await snap("regeln-am-tisch-unten", { scrollBottom: true }); await closeDlg();
        await b.tap("#tMenu", { wait: 300 }); await b.tap('[data-m="fair"]', { wait: 500 }); await snap("fairness-am-tisch"); await closeDlg();
        await b.tap("#tMenu", { wait: 400 }); await b.tap('[data-m="resign"]', { wait: 400 }); await snap("aufgeben-frage");
        await b.tap("#modal [data-y]", { wait: 2800 }); await snap("ergebnis");
        await b.tap(".result details summary", { wait: 300 }); await b.tap("[data-verify]", { wait: 900 }); await snap("ergebnis-nachgerechnet", { scrollBottom: true });
      });
      await step("Abgeben", async () => {
        await setProfile(prof({ running: R2, gameNo: 2 }));
        await b.tap("[data-resume]", { wait: 3800 }); await snap("tisch-ueberleben");
        await b.playPick(`[...document.querySelectorAll("#hand .c")].find(c => /^Halbteiler/.test(c.getAttribute("aria-label")))`, { wait: 600 });
        await b.tap('#modal [data-c="2"]', { wait: 1500 }); await snap("abgeben");
        await b.tap("#gv .c", { wait: 300 }); await snap("abgeben-1-gewaehlt");
        await b.tap("#modal [data-auto]", { wait: 1500 });
        await b.tap("#tMenu", { wait: 400 }); await b.tap('[data-m="resign"]', { wait: 400 }); await b.tap("#modal [data-y]", { wait: 2500 });
      });
    }
    await step("Seiten", async () => {
      await setProfile(prof({ fair: [], stats: undefined }));
      await b.tap(`.tile[data-go="profil"]`, { wait: 600 }); await snap("profil"); await snap("profil-unten", { scrollBottom: true }); await b.tap(".back", { wait: 500 });
      await b.tap(`.tile[data-go="regeln"]`, { wait: 600 }); await snap("regeln"); await snap("regeln-unten", { scrollBottom: true }); await b.tap(".back", { wait: 500 });
      await b.tap(`.tile[data-go="fair"]`, { wait: 600 }); await snap("fairness"); await b.tap(".back", { wait: 500 });
      await b.tap(`.tile[data-go="turnier"]`, { wait: 600 }); await snap("turnier");
      await b.tap("[data-new]", { optional: true, wait: 600 }); await snap("turnier-gestartet"); await b.tap(".back", { wait: 500 });
      await b.tap(`#topbar [data-go="einst"]`, { wait: 600 }); await snap("einstellungen"); await snap("einstellungen-unten", { scrollBottom: true });
      await b.tap('[data-x="export"]', { wait: 600 }); await snap("export"); await b.tap("#modal [data-ok]", { wait: 300 });
      await b.tap('[data-x="import"]', { wait: 400 }); await snap("import"); await closeDlg();
      await b.tap('[data-x="reset"]', { wait: 400 }); await snap("zuruecksetzen"); await b.tap("#modal [data-n]", { wait: 300 });
      await b.tap("[data-lic]", { wait: 700 }); await snap("lizenzen"); await b.tap("#modal [data-ok]", { wait: 300 });
      await b.tap('[data-go="klaenge"]', { wait: 900 }); await snap("klaenge"); await snap("klaenge-unten", { scrollBottom: true });
      await b.tap('.sfx-subs[data-g="hit"] summary', { optional: true, wait: 400 }); await snap("klaenge-unterklaenge");
      await b.tap(`#topbar [data-go="trophaeen"]`, { optional: true, wait: 700 }); await snap("trophaeen"); await snap("trophaeen-unten", { scrollBottom: true });
      await b.q(`location.hash = "raetsel"; true`); await sleep(700); await snap("raetsel"); await snap("raetsel-unten", { scrollBottom: true });
      await b.tap('[data-pz="zwei-1"]', { wait: 600 }); await snap("raetsel-tisch");
      await b.tap("[data-hint]", { wait: 400 }); await snap("raetsel-tipp");
      await b.q(`location.hash = "lobby"; true`); await sleep(700); await b.tap("[data-quests]", { wait: 500 }); await snap("wochenaufgaben"); await b.tap("#modal [data-ok]", { wait: 300 });
      await b.q(`location.hash = "sammlung"; true`); await sleep(700); await snap("sammlung"); await snap("sammlung-unten", { scrollBottom: true });
    });
    for (const f of b.tapFails) findings.push(`${size} · Tippen: ${f}`);
    for (const e of b.realErrors()) findings.push(`${size} · Konsole: ${e}`);
  } finally { b.close(); await sleep(500); }
}

// Übersichtsbögen: je 8 Bilder (4 × 2) mit Beschriftung
const b = await open({ w: 1400, h: 900, port: 9341 });
try {
  for (const [size, list] of Object.entries(sheets)) {
    for (let i = 0; i < list.length; i += 8) {
      const part = list.slice(i, i + 8);
      const html = `<!doctype html><meta charset=utf-8><body style="margin:0;background:#111;color:#fff;font:14px sans-serif;display:grid;grid-template-columns:repeat(4,1fr);gap:8px;padding:8px">${part.map(x => `<figure style="margin:0"><img src="${pathToFileURL(x.file).href}" style="width:100%;display:block;border:1px solid #444"><figcaption>${x.name}</figcaption></figure>`).join("")}</body>`;
      const f = `${out}/_bogen.html`; writeFileSync(f, html);
      await goto(b, pathToFileURL(f).href, 1200);
      const hgt = await b.q(`document.body.scrollHeight`);
      await b.cmd("Emulation.setDeviceMetricsOverride", { width: 1400, height: Math.min(hgt, 4000), deviceScaleFactor: 1, mobile: false });
      await sleep(400);
      await b.shot(`${out}/bogen-${size}-${i / 8 + 1}.png`);
    }
  }
} finally { b.close(); }
writeFileSync(`${out}/befunde.txt`, findings.join("\n") || "keine");
console.log(`\n${findings.length} Auffälligkeiten${findings.length ? ":\n" + findings.join("\n") : ""}`);
