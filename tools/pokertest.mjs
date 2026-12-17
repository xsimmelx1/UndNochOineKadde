// Poker im Browser mit echten Fingertipps: Startseite → Menü → Tisch, mehrere Hände, Erhöhen, Neuladen mitten in der Hand,
// Aufstehen; Chips stimmen immer. Server tools/serve.mjs muss laufen. Aufruf: node tools/pokertest.mjs [bilderordner] [nur diese breite]
import { open, goto, sleep } from "./cdp.mjs";
const URL = "http://127.0.0.1:8765/index.html", OUT = process.argv[2];
let bad = 0; const check = (ok, m) => { console.log((ok ? "  ✔ " : "  ✘ ") + m); if (!ok) bad++; };
const PROFILE = { v: 3, name: "Test", wallet: { chips: 5000, supplies: [] }, exp: 2000, settings: { lang: "de", sound: false, fullscreen: false, speed: "schnell" } };
for (const [w, h] of [[844, 390], [640, 360], [1280, 720], [390, 844]].filter(x => !process.argv[3] || x[0] === +process.argv[3])) {
  const b = await open({ w, h, port: 9470, dpr: 1.5 }), tag = `${w}x${h}`;
  const shot = async n => { if (OUT) await b.shot(`${OUT}/pk-${w}-${n}.png`); };
  const money = () => b.q(`(() => { const p = JSON.parse(localStorage.getItem("fk:profil")); return [p.wallet.chips, p.poker.seat ? p.poker.seat.stacks[0] : 0, p.poker.stats.net, !!p.poker.seat?.hand]; })()`);
  const until = async (e, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await b.q(e)) return true; await sleep(80); } return false; };
  const menu = async (k, wait) => { await b.tap("[data-menu]", { wait: 350 }); await b.tap(`#modal [data-${k}]`, { wait }); };   // Zahnrad → Eintrag
  const fits = sel => b.q(`[...document.querySelectorAll(${JSON.stringify(sel)})].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1); }).map(e => e.className + "|" + e.textContent.trim().slice(0, 20))`);
  try {
    await goto(b, URL, 500); await b.q(`localStorage.clear(); localStorage.setItem("fk:profil", ${JSON.stringify(JSON.stringify(PROFILE))}); true`); await goto(b, URL + "?x=1", 900);
    check(await b.q(`document.querySelectorAll(".home .game").length === 3`), `${tag}: Startseite mit UNOK, Poker und Story`); await shot("home");
    await b.tap(`[data-go="lobby"].game`, { wait: 500 }); check(await b.q(`location.hash === "#lobby" && !!document.querySelector(".lb2 .modes")`), "UNOK öffnet sein Menü"); await shot("unok");
    await b.tap(`#topbar .logo`, { wait: 500 }); check(await b.q(`!!document.querySelector(".home")`), "Logo führt zur Startseite");
    await b.tap(`[data-go="poker"].game`, { wait: 500 }); check(await b.q(`!!document.querySelector(".pkmenu .play")`), "Poker öffnet sein Menü"); await shot("menu");
    for (const variant of w === 844 || w === 390 ? ["holdem", "draw"] : ["draw"]) {
      const [c0] = await money();
      await b.tap(`.pkmenu [data-v="${variant}"]`, { wait: 250 }); await b.tap(`.pkmenu [data-m="4"]`, { wait: 250 }); await b.tap(`[data-sit]`, { wait: 400 });
      check((await money())[0] === c0 - 400, `${variant}: Einkauf 400 vom Guthaben`);
      let raised = 0, shows = 0, hands = 0, reloaded = false, over = [];
      const t0 = Date.now();
      while (hands < 6 && Date.now() - t0 < 110000) {
        const st = await b.q(`(() => { const q = s => document.querySelector(s); return q("#modal:not([hidden]) [data-re]") ? "re" : q("[data-next]") ? "next" : q(".pk-bar [data-a]") ? "turn" : ""; })()`);
        if (st === "re") { await b.tap(`[data-re]`, { wait: 300 }); continue; }
        if (st === "next") { hands++; const sh = await b.q(`!!document.querySelector(".pk-seat.open")`); over.push(...await fits(".pk-act span, .pk-seat .avatar, .pk-plate, .pk-won, .pk-cards > span")); if (sh && shows++ === 0) { await sleep(900); await shot(variant + "-ende"); } await b.tap(`[data-next]`, { wait: 300, optional: true }); continue; }
        if (st === "turn") {
          over.push(...await fits(".pk-bar .btn, .pk-hand .pc, .pk-plate, .pk-seat .avatar, .pk-val span, .pk-act span"));
          if (!reloaded && hands === 1) { reloaded = true; await shot(variant + "-zug"); const a = await b.q(`document.querySelector(".pk-hand").innerHTML`), m = await money(); await b.cmd("Page.reload"); await until(`!!document.querySelector(".pk-bar [data-a]")`);
            check(await b.q(`document.querySelector(".pk-hand").innerHTML`) === a && JSON.stringify(await money()) === JSON.stringify(m), `${variant}: Neuladen setzt dieselbe Hand fort`); continue; }
          if (await b.q(`!!document.querySelector('.pk-bar [data-a="draw"]')`)) { await b.tap(`.pk-hand .pc:nth-child(2)`, { wait: 200 }); await b.tap(`.pk-hand .pc:nth-child(4)`, { wait: 200 }); check(await b.q(`document.querySelector('.pk-bar').textContent.includes("2 Karten tauschen")`), "zwei Karten zum Tauschen gewählt"); await shot(variant + "-tausch"); await b.tap(`.pk-bar [data-a="draw"]`, { wait: 300 }); continue; }
          if (raised < 1 && hands !== 1 && await b.q(`!!document.querySelector('.pk-bar [data-a="raise"] small') === false && !!document.querySelector('.pk-bar [data-a="raise"]')`)) { raised++; await b.tap(`.pk-bar [data-a="raise"]`, { wait: 250 }); await b.tap(`.pk-pre button:nth-child(2)`, { wait: 200 }); over.push(...await fits(".pk-raise, .pk-raise *")); await shot(variant + "-hoehe"); await b.tap(`.pk-raise [data-ok]`, { wait: 250 }); continue; }
          await b.tap(`.pk-bar .btn.green`, { wait: 200 }); continue;
        }
        await sleep(90);
      }
      check(hands >= 6, `${variant}: 6 Hände gespielt (${hands}), ${shows}× aufgedeckt`); check(!over.length, `${variant}: alles im Bild ${JSON.stringify([...new Set(over)].slice(0, 6))}`);
      await until(`!!document.querySelector(".pk-bar [data-a], #modal:not([hidden]) [data-up]")`);
      if (await b.q(`!!document.querySelector("#modal:not([hidden]) [data-up]")`)) await b.tap(`#modal [data-up]`, { wait: 500 });
      else { await menu("leave", 400); if (await b.q(`!document.querySelector("#modal").hidden`)) await b.tap(`#modal [data-y]`, { wait: 500 }); }
      const [c1, t1, net] = await money(); check(await b.q(`location.hash === "#poker"`) && !t1, `${variant}: aufgestanden, zurück im Menü`);
      const prev = variant === "draw" && (w === 844 || w === 390) ? globalThis.net0 : 0; check(c1 - c0 === net - prev, `${variant}: Guthaben ${c0} → ${c1} passt zur Statistik (${net - prev})`); globalThis.net0 = net;
    }
    // Ruhe: am Zug laufen keine Animationen und keine Zeitgeber-Schleifen
    await b.tap(`[data-sit]`, { wait: 400 }); await until(`!!document.querySelector(".pk-bar [data-a]")`); await sleep(1500);
    check(await b.q(`document.getAnimations().filter(a => a.playState === "running").length === 0`), "du bist dran: keine laufende Animation");
    await b.q(`location.hash = "#pokerregeln"; true`); await sleep(500); await shot("regeln"); await b.tap(`.back`, { wait: 400 }); check(await b.q(`location.hash === "#poker" && !!document.querySelector(".resume")`), "offener Tisch lässt sich fortsetzen");
    if (w === 844) {
      // Offenes Fenster hält den Tisch an; Aufstehen rechnet mit der laufenden Hand ab
      const hand = () => b.q(`(() => { const s = JSON.parse(localStorage.getItem("fk:profil")).poker.seat; return s?.hand ? s.hand.no + "/" + s.hand.log?.length : "-"; })()`);
      await b.tap(`.resume`, { wait: 400 }); await until(`!!document.querySelector(".pk-bar [data-a]")`);
      const mid = async () => { for (let i = 0; i < 60; i++) { if (await b.q(`!!document.querySelector("#modal:not([hidden]) [data-re]")`)) await b.tap("[data-re]", { wait: 200 }); else if (await b.q(`!!document.querySelector("[data-next]")`)) await b.tap("[data-next]", { wait: 200 });
        else if (await b.q(`!!document.querySelector(".pk-bar .btn.green")`)) { await b.tap(".pk-bar .btn.green", { wait: 60 }); if (await b.q(`!document.querySelector(".pk-bar .btn")`)) return true; } else await sleep(120); } return false; };
      let seen = false;
      for (let i = 0; i < 8 && !seen; i++) { await mid(); await menu("leave", 500); seen = await b.q(`!!document.querySelector("#modal:not([hidden]) [data-y]")`); if (!seen) { await b.tap(`[data-sit], .resume`, { wait: 400 }); } }
      check(seen, "Aufstehen mitten in der Hand fragt nach"); await sleep(900); const h1 = await hand(); await sleep(7000); check(await hand() === h1, `offene Frage hält den Tisch an (${h1})`);
      await b.tap("#modal [data-n]", { wait: 200 }); check(await until(`!!document.querySelector(".pk-bar .btn, #modal:not([hidden]) [data-up]")`), "Weiterspielen: Tisch läuft weiter");
      for (let i = 0; i < 30 && !await b.q(`JSON.parse(localStorage.getItem("fk:profil")).poker.seat?.past.length > 0`); i++) await mid();
      await mid(); await menu("fair", 700); const h2 = await hand(); await sleep(6000); check(await hand() === h2, `Fairness-Fenster hält den Tisch an (${h2})`);
      await b.q(`document.querySelectorAll("#modal [data-i]").forEach(x => x.click()); true`); await sleep(1200);
      check(await b.q(`(() => { const o = [...document.querySelectorAll("#modal .pk-past p")]; return o.length > 0 && o.every(x => !x.hidden && !x.textContent.includes("✘")); })()`), "alle letzten Hände nachgerechnet");
      await b.tap("#modal [data-ok]", { wait: 200 }); check(await until(`!!document.querySelector(".pk-bar .btn, #modal:not([hidden]) [data-up]")`), "nach dem Schließen geht es weiter");
      // Nach dem Passen: „Nächste Hand“ (auch doppelt getippt) rechnet die Hand zu Ende und teilt genau eine neue aus
      { const no = () => b.q(`JSON.parse(localStorage.getItem("fk:profil")).poker.seat?.no`); let skips = 0;
        for (let i = 0; i < 14 && skips < 3; i++) { if (!await until(`!!document.querySelector('.pk-bar [data-a="fold"], .pk-bar [data-a="check"], .pk-bar [data-a="draw"], [data-next], #modal:not([hidden]) [data-re]')`)) break;
          if (await b.q(`!!document.querySelector('.pk-bar [data-a="fold"]')`)) { const n0 = await no(); await b.tap('.pk-bar [data-a="fold"]', { wait: 60 }); if (await until(`!!document.querySelector("[data-skip], [data-next]")`, 3000) && await b.q(`!!document.querySelector("[data-skip]")`)) { const t = Date.now(); await b.q(`(() => { const x = document.querySelector("[data-skip]"); x?.click(); x?.click(); return true; })()`); const ok = await until(`(JSON.parse(localStorage.getItem("fk:profil")).poker.seat?.no) > ${n0}`, 4000); skips++; check(ok && await no() === n0 + 1, `nach dem Passen: neue Hand nach ${Date.now() - t} ms (${n0} → ${await no()})`); await sleep(300); } }
          else await b.tap('.pk-bar [data-a="check"], .pk-bar [data-a="draw"], [data-next], #modal [data-re]', { wait: 250 }); }
        check(skips > 0, `„Nächste Hand“ ${skips}× benutzt`); }
      // Pause: Optionen wirken sofort und bleiben gespeichert; „Später weiter“ lässt Tisch und Hand stehen
      await mid(); await b.tap("[data-menu]", { wait: 400 }); check((await fits("#modal .sheet, #modal .btn, #modal .og-sw")).length === 0 && await b.q(`(() => { const s = document.querySelector("#modal .sheet"); return s.scrollHeight <= s.clientHeight + 1; })()`), "Pause passt ohne Scrollen");
      await b.tap('#modal [data-ogspeed="ruhig"]', { wait: 120 }); await b.tap('#modal [data-og="fourColor"]', { wait: 120 }); await b.tap('#modal [data-og="chat"]', { wait: 120 }); await shot("pause");
      check(await b.q(`(() => { const s = JSON.parse(localStorage.getItem("fk:profil")).settings; return s.speed === "ruhig" && s.fourColor && !s.chat; })()`), "Optionen am Tisch gespeichert");
      await b.tap('#modal [data-ogspeed="schnell"]', { wait: 120 }); const h3 = await hand(); await b.tap("#modal [data-later]", { wait: 600 }); check(await b.q(`location.hash === "#poker" && !!document.querySelector(".resume")`), "Später weiter: zurück im Menü, Tisch wartet"); await sleep(2500); check(await hand() === h3, `Hand unverändert (${h3})`); await b.tap(".resume", { wait: 600 });
      await b.tap('[data-foe="1"]', { wait: 400 }); check(await b.q(`!!document.querySelector("#modal .foe")`), "Tipp auf ein Gesicht öffnet die Figur"); await b.tap("#modal [data-ok]", { wait: 300 });
      // Aufstehen: Guthaben + Stapel bleibt gleich (nur das schon Gesetzte fehlt)
      seen = false; for (let i = 0; i < 8 && !seen; i++) { await mid(); await menu("leave", 500); seen = await b.q(`!!document.querySelector("#modal:not([hidden]) [data-y]")`); if (!seen) await b.tap(`[data-sit], .resume`, { wait: 400 }); }
      await sleep(1200); const [c, , net] = await money(); const left = await b.q(`(() => { const s = JSON.parse(localStorage.getItem("fk:profil")).poker.seat; return s.hand ? +(/Die ([\\d.]+) Chips/.exec(document.querySelector("#modal").textContent)?.[1] || "0").replace(".", "") : 0; })()`), st0 = (await money())[1];
      await b.tap("#modal [data-y]", { wait: 600 }); const m2 = await money(); check(!m2[3] && m2[0] - c === st0 - left, `aufgestanden: Stapel ${st0} − gesetzt ${left} zurück im Guthaben (${c} → ${m2[0]}, netto ${net} → ${m2[2]})`);
      // UNOK-Partie mit Einsatz offen: weder hinsetzen noch nachkaufen
      const pend = v => b.q(`import("/ui/shell.js").then(m => { m.P.onlinePending = ${v}; return true; })`), toast = () => b.q(`[...document.querySelectorAll(".toast")].some(t => t.textContent.includes("UNOK-Partie"))`);
      await pend(`{ code: "TEST", stake: 1 }`); await b.tap(`.pkmenu [data-m="4"]`, { wait: 200 }); await b.tap("[data-sit]", { wait: 300 }); check(await toast() && await b.q(`location.hash === "#poker"`), "offener UNOK-Einsatz: kein Hinsetzen"); await pend("null");
      await b.tap("[data-sit]", { wait: 300 }); await b.q(`import("/ui/shell.js").then(m => { const s = m.P.poker.seat; s.hand = null; s.stacks[0] = 0; m.save(); return true; })`); await b.cmd("Page.reload"); await until(`!!document.querySelector("#modal:not([hidden]) [data-re]")`); const m3 = await money();
      await pend(`{ code: "TEST", stake: 1 }`); await b.tap("[data-re]", { wait: 300 }); check(await toast() && (await money())[0] === m3[0] && await b.q(`!document.querySelector("#modal").hidden`), "offener UNOK-Einsatz: kein Nachkaufen"); await pend("null");
      await b.tap("[data-re]", { wait: 500 }); check((await money())[0] === m3[0] - 400, "danach klappt das Nachkaufen");
    }
    const err = b.realErrors(); check(!err.length, "keine Fehler " + JSON.stringify(err.slice(0, 3)));
  } finally { b.close(); }
}
console.log(bad ? `${bad} Prüfungen fehlgeschlagen` : "Alle Poker-Prüfungen bestanden."); process.exit(bad ? 1 : 0);
