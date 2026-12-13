// Shop im Browser: Kachel in der Lobby, Kaufen mit Bestätigung, Chips abgezogen, sofort gewählt, bleibt nach Neuladen;
// Gesperrtes und zu Teures öffnet keinen Kauf. Aufruf: node tools/shoptest.mjs <ausgabeordner>  (braucht serve.mjs auf 8765)
import { open, goto, sleep } from "./cdp.mjs";
const out = process.argv[2] || ".";
let bad = 0; const check = (ok, m) => { console.log((ok ? "  ✔ " : "  ✘ ") + m); if (!ok) bad++; };
const b = await open({ w: 844, h: 390, gpu: false });
const prof = () => b.q(`JSON.parse(localStorage.getItem("fk:profil"))`);
try {
  await goto(b, "http://127.0.0.1:8765/index.html#lobby", 800);
  // Level 6 (EXP 110), 5.000 Chips
  await b.q(`localStorage.clear(); localStorage.setItem("fk:profil", JSON.stringify({ v: 2, name: "Käufer", wallet: { chips: 5000, supplies: [], dailyLast: null, dailyCount: 0 }, exp: 110, settings: { sound: false } })); true`);
  await b.cmd("Page.reload", { ignoreCache: true }); await sleep(1500);
  check(await b.q(`!!document.querySelector('.tile[data-go="shop"]')`), "Lobby hat die Kachel „Shop“");
  await b.tap('.tile[data-go="shop"]', { wait: 700 });
  check(await b.q(`location.hash === "#shop" && document.querySelectorAll(".shopit").length >= 15`), "Shop-Seite mit allen Artikeln");
  await b.shot(out + "/shop.png");
  const st = await b.q(`JSON.stringify(Object.fromEntries([...document.querySelectorAll(".shopit")].map(x => [x.dataset.k + ":" + x.dataset.v, x.className.split(" ").find(c => ["buy", "poor", "locked", "own"].includes(c))])))`);
  const S = JSON.parse(st);
  check(S["back:ozean"] === "buy" && S["back:lava"] === "locked" && S["back:diamant"] === "locked" && S["mat:orange"] === "buy", "Zustände stimmen (Ozean kaufbar, Lava/Diamant gesperrt): " + st.slice(0, 120));
  // gesperrt: kein Kaufdialog
  await b.q(`document.querySelector('.shopit[data-v="diamant"][data-k="back"]').click(); true`); await sleep(300);
  check(await b.q(`document.querySelector("#modal").hidden`), "gesperrter Artikel öffnet keinen Kauf");
  // kaufen
  await b.q(`document.querySelector('.shopit[data-k="back"][data-v="ozean"]').click(); true`); await sleep(400);
  check(await b.q(`!document.querySelector("#modal").hidden && /kaufen/.test(document.querySelector("#modal h2").textContent)`), "Kaufdialog fragt nach");
  await b.shot(out + "/shop-kaufen.png");
  await b.q(`document.querySelector("#modal [data-n]").click(); true`); await sleep(300);
  check((await prof()).wallet.chips === 5000, "Abbrechen kauft nichts");
  await b.q(`document.querySelector('.shopit[data-k="back"][data-v="ozean"]').click(); true`); await sleep(400);
  await b.q(`document.querySelector("#modal [data-y]").click(); true`); await sleep(700);
  let p = await prof();
  check(p.wallet.chips === 2000 && p.owned.includes("back:ozean") && p.look.back === "ozean", `gekauft und gewählt (Chips ${p.wallet.chips})`);
  check(await b.q(`document.querySelector("#chips").textContent.replace(/\\D/g, "") === "2000"`), "Chips oben aktualisiert");
  check(await b.q(`document.querySelector('.shopit[data-k="back"][data-v="ozean"]').classList.contains("own")`), "Artikel steht als gekauft");
  // jetzt zu teuer: Kupfer-Rahmen 2.000 geht noch, Jade 4.000 nicht
  check(await b.q(`document.querySelector('.shopit[data-k="frame"][data-v="jade"]').classList.contains("poor")`), "Jade jetzt zu teuer");
  await b.q(`document.querySelector('.shopit[data-k="frame"][data-v="jade"]').click(); true`); await sleep(300);
  check(await b.q(`document.querySelector("#modal").hidden`), "zu Teures öffnet keinen Kauf");
  // Neuladen: bleibt
  await b.cmd("Page.reload", { ignoreCache: true }); await sleep(1500);
  p = await prof();
  check(p.owned.includes("back:ozean") && p.look.back === "ozean" && p.wallet.chips === 2000, "nach Neuladen: gekauft, gewählt, Chips gleich");
  // Sammlung zeigt es; anderen Rücken wählen und per Shop zurück
  await b.q(`location.hash = "#sammlung"; true`); await sleep(700);
  check(await b.q(`document.querySelector('.cos[data-k="back"][data-v="ozean"]:not(.locked)') !== null`), "Sammlung: Ozean freigeschaltet");
  check(await b.q(`/Shop · /.test(document.querySelector('.cos[data-k="back"][data-v="lava"] small').textContent)`), "Sammlung: Shop-Artikel zeigt Preis");
  await b.q(`document.querySelector('.cos[data-k="back"][data-v="klassik"]').click(); true`); await sleep(400);
  check((await prof()).look.back === "klassik", "Sammlung: anderer Rücken wählbar");
  await b.q(`document.querySelector('.cos[data-k="back"][data-v="lava"]').click(); true`); await sleep(700);
  check(await b.q(`location.hash === "#shop"`), "Sammlung: Antippen eines Shop-Artikels öffnet den Shop");
  await b.q(`document.querySelector('.shopit[data-k="back"][data-v="ozean"]').click(); true`); await sleep(400);
  check((await prof()).look.back === "ozean" && await b.q(`document.querySelector("#modal").hidden`), "Shop: Gekauftes antippen wählt es (ohne Kaufdialog)");
  console.log("Fehler:", b.realErrors().join(" | ") || "keine");
  if (b.realErrors().length) bad++;
} finally { await b.close(); }
console.log(bad ? `✘ ${bad} Probleme` : "✔ Shop-Test bestanden");
process.exit(bad ? 1 : 0);
