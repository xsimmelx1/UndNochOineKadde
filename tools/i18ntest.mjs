// Sprachen: Systemsprache wird Standard (de → Deutsch, en → Englisch, andere → Englisch), Umschalten in den Einstellungen
// wirkt sofort und bleibt gespeichert, Zahlen im Format der Sprache, und auf den Hauptseiten fehlt keine Übersetzung.
// Aufruf (Server tools/serve.mjs muss laufen): node tools/i18ntest.mjs
import { open, goto, sleep } from "./cdp.mjs";

const SITE = "http://127.0.0.1:8765";
let bad = 0; const check = (ok, m) => { console.log((ok ? "  ✔ " : "  ✘ ") + m); if (!ok) bad++; };
const PROFILE = JSON.stringify({ v: 3, name: "Test", wallet: { chips: 12345 }, exp: 2000, settings: { sound: false, fullscreen: false } });

async function withLang(lang, f) {
  process.env.FK_LANG = lang;
  const b = await open({ w: 844, h: 390, port: 9460 });
  try {
    await goto(b, SITE + "/index.html", 600);
    await b.q(`localStorage.clear(); localStorage.setItem("fk:i18nlog", "1"); localStorage.setItem("fk:profil", ${JSON.stringify(PROFILE)}); history.replaceState(null, "", "#lobby"); true`);
    await b.cmd("Page.reload", { ignoreCache: true }); await sleep(1500);
    await f(b);
    check(!b.realErrors().length, `${lang}: keine Fehler ${JSON.stringify(b.realErrors())}`);
  } finally { b.close(); }
}
const playText = b => b.q(`document.querySelector(".playbox [data-play]")?.textContent.trim()`);
const missing = b => b.q(`(window.__i18nMissing || []).filter(x => !/^[A-Z][a-z]+[A-Z][a-z]+\\d+$/.test(x))`);   // Spielernamen wie „FlinkerLuchs11“ zählen nicht

try {
  await withLang("de-DE", async b => {
    check(await b.q(`document.documentElement.lang`) === "de" && await playText(b) === "Spielen", "de-DE: Deutsch, „Spielen“");
    check(/12\.345/.test(await b.q(`document.querySelector("#topbar").textContent`)), "de-DE: Zahlen mit Punkt (12.345)");
  });
  await withLang("en-US", async b => {
    check(await b.q(`document.documentElement.lang`) === "en" && await playText(b) === "Play", "en-US: Englisch, „Play“");
    check(/12,345/.test(await b.q(`document.querySelector("#topbar").textContent`)), "en-US: Zahlen mit Komma (12,345)");
    // Hauptseiten durchgehen: nichts Unübersetztes
    for (const r of ["home", "poker", "story", "pokerregeln", "gaunerbuch", "lobby", "online", "regeln", "fair", "profil", "trophaeen", "turnier", "einst", "klaenge", "raetsel", "sammlung", "shop"]) { await b.q(`location.hash = "#${r}"; true`); await sleep(600); }
    const q = await b.q(`(async () => { const g = await import("/ui/gauner.js"), i = await import("/ui/i18n.js"); return g.ALL_QUIPS.filter(x => x !== "…" && i.t(x) === x); })()`); check(!q.length, "en-US: alle Sprüche am Pokertisch übersetzt " + JSON.stringify(q));
    const q2 = await b.q(`(async () => { const { WORLDS } = await import("/engine/story.js"), i = await import("/ui/i18n.js"); return WORLDS.flatMap(w => [w.name, ...w.intro, ...w.end, ...w.stages.flatMap(x => [x.t, x.say, x.win])]).filter(x => i.t(x) === x); })()`); check(!q2.length, "en-US: Story vollständig übersetzt " + JSON.stringify(q2));
    const miss = await missing(b);
    check(!miss.length, "en-US: Hauptseiten vollständig übersetzt" + (miss.length ? " – fehlt: " + JSON.stringify(miss.slice(0, 12)) : ""));
    // Umschalten auf Deutsch in den Einstellungen: sofort, und bleibt nach dem Neuladen
    await b.q(`location.hash = "#einst"; true`); await sleep(600);
    await b.tap('[data-seg="lang"] [data-v="de"]', { wait: 400 });
    check(/Sprache/.test(await b.q(`document.querySelector("#screen").textContent`)) && await b.q(`document.documentElement.lang`) === "de", "Umschalten auf Deutsch wirkt sofort");
    await b.q(`location.hash = "#lobby"; true`); await sleep(500);
    check(await playText(b) === "Spielen", "danach auch in der Lobby Deutsch");
    await b.cmd("Page.reload", {}); await sleep(1500);
    check(await playText(b) === "Spielen" && JSON.parse(await b.q(`localStorage.getItem("fk:profil")`)).settings.lang === "de", "Deutsch bleibt nach dem Neuladen (Einstellung gespeichert)");
    // zurück auf Automatisch → Systemsprache Englisch
    await b.q(`location.hash = "#einst"; true`); await sleep(600);
    await b.tap('[data-seg="lang"] [data-v="auto"]', { wait: 400 });
    await b.q(`location.hash = "#lobby"; true`); await sleep(500);
    check(await playText(b) === "Play", "„Automatisch“ folgt wieder der Systemsprache");
  });
  await withLang("fr-FR", async b => {
    check(await b.q(`document.documentElement.lang`) === "en" && await playText(b) === "Play", "fr-FR (nicht übersetzt): Englisch als Rückfall");
    // ganz neues Profil: der Zufallsname kommt in der Sprache der App („SwiftFox42“ statt „FlinkerFuchs42“)
    await b.q(`localStorage.removeItem("fk:profil"); history.replaceState(null, "", "#einst"); true`);
    await b.cmd("Page.reload", { ignoreCache: true }); await sleep(1500);
    const nm = await b.q(`document.querySelector("#nm")?.value || ""`);
    check(/^(Swift|Wild|Bold|Clever|Speedy|Chill|Lively|Cheeky|Quiet|Cool|Sly|Brave)[A-Z][a-z]+\d\d$/.test(nm), `frisches Profil bekommt englischen Namen (${nm})`);
  });
} catch (e) { console.log("  ✘ Abbruch: " + e.message); bad++; }
console.log(bad ? `✘ ${bad} Probleme` : "✔ Sprach-Test bestanden"); process.exit(bad ? 1 : 0);
