import { appendFileSync } from "node:fs";
// Mini-Testgerüst: Headless-Chrome per DevTools-Protokoll, Handy-Größe, echte Daten aus cache.json (nur lokal)
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
export const sleep = ms => new Promise(r => setTimeout(r, ms));
const I18NLOG = process.env.FK_I18NLOG;
export async function open({w = 844, h = 390, port = 9333, gpu = false, dpr = 1, args = []} = {}){   // args: zusätzliche Chrome-Schalter (z. B. falsches Mikrofon)
  const chrome = "C:/Program Files/Google/Chrome/Application/chrome.exe";
  // alte Testprofile wegräumen: ein Lauf lässt sonst ~100 MB in %TEMP% liegen (hatte C: mit ~90 GB gefüllt)
  for (const d of readdirSync(tmpdir())) if (d.startsWith("fkchrome-")) { const p = join(tmpdir(), d);
    try { if (Date.now() - statSync(p).mtimeMs > 2 * 3600e3) rmSync(p, { recursive: true, force: true }); } catch {} }
  const prof = mkdtempSync(join(tmpdir(), "fkchrome-"));
  // Frisches Profil prüft sonst per Fehl-Anmeldung, ob das Windows-Passwort leer ist -> 10 Starts in 10 Min sperren das Konto
  try { const ls = JSON.parse(readFileSync(join(process.env.LOCALAPPDATA, "Google/Chrome/User Data/Local State"), "utf8"));
    writeFileSync(join(prof, "Local State"), JSON.stringify({password_manager: ls.password_manager})); } catch {}
  const proc = spawn(chrome, ["--headless=new", "--mute-audio", `--lang=${process.env.FK_LANG || "de-DE"}`, `--accept-lang=${process.env.FK_LANG || "de-DE"}`, `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, "--no-first-run", ...(gpu ? ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu"] : ["--disable-gpu"]), "--autoplay-policy=no-user-gesture-required", ...args, "about:blank"], {stdio: "ignore"});   // gpu: echte Grafikkarte (3D-Tisch messen)
  let ok; for (let i = 0; i < 40 && !ok; i++) { await sleep(250); try { ok = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch {} }
  const t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type === "page");
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let id = 0; const pend = new Map(), errors = [];
  const hooks = [], on = f => hooks.push(f);                         // weitere CDP-Ereignisse (z. B. Page.screencastFrame)
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map(a => a.value || a.description).join(" "));
    // Sprach-Lücken sammeln (FK_I18NLOG=Datei): die App meldet unübersetzte Texte per console.debug("i18n-miss", text)
    if (I18NLOG && m.method === "Runtime.consoleAPICalled" && m.params.type === "debug" && m.params.args[0]?.value === "i18n-miss") appendFileSync(I18NLOG, JSON.stringify(m.params.args[1]?.value) + "\n");
    if (m.method) for (const f of hooks) f(m); };
  const cmd = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({id: i, method, params})); });
  const q = async e => (await cmd("Runtime.evaluate", {expression: e, awaitPromise: true, returnByValue: true})).result?.result?.value;
  await cmd("Runtime.enable"); await cmd("Page.enable");
  if (I18NLOG) await cmd("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.setItem("fk:i18nlog", "1"); } catch {}` });
  // Web-Fonts sperren: hängt Google Fonts, blockiert das CSS sonst das erste Zeichnen (Tests liefen in leere Ansichten)
  await cmd("Network.enable"); await cmd("Network.setBlockedURLs", {urls: ["*fonts.googleapis.com*", "*fonts.gstatic.com*"]});
  // stumm testen: Chrome-Ton ist per --mute-audio aus; die Sprachausgabe läuft unter Windows über die System-Stimme, deshalb abklemmen
  await cmd("Page.addScriptToEvaluateOnNewDocument", {source: "try { speechSynthesis.speak = () => {}; } catch (e) {}"});
  // Testseiten vom statischen Testserver (8765) spielen ohne Server gegen Bots – sonst würde „Spielen“ beim Live-Server suchen.
  // Wer online testen will, setzt fk:server (Live-Tests) oder nutzt den devserver (8766).
  await cmd("Page.addScriptToEvaluateOnNewDocument", { source: `if (location.port === "8765") window.__fkNoServer = true;` });
  await cmd("Emulation.setDeviceMetricsOverride", {width: w, height: h, deviceScaleFactor: dpr, mobile: true});
  // ---- Echte Eingaben wie ein Mensch ----
  // tap(sel): Ziel ggf. in den sichtbaren Bereich scrollen (wie ein Mensch es täte), dann einen Punkt suchen, an dem wirklich
  // das Ziel liegt (elementFromPoint – nicht verdeckt, im Bild, nicht durchsichtig) und dort ein echtes Maus-/Touch-Ereignis auslösen.
  // Schlägt laut fehl, wenn das Ziel fehlt, verdeckt, unsichtbar oder außerhalb des Bildes ist.
  const tapFails = [];
  const locate = sel => q(`(() => {
    const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return { err: "fehlt" };
    let r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return { err: "keine Größe" };
    if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) { el.scrollIntoView({ block: "center", inline: "nearest" }); r = el.getBoundingClientRect(); }
    let op = 1; for (let x = el; x && x.nodeType === 1; x = x.parentElement) { const cs = getComputedStyle(x); op *= +cs.opacity; if (cs.visibility === "hidden" || cs.display === "none") return { err: "unsichtbar" }; }
    if (op < 0.3) return { err: "fast durchsichtig (" + op.toFixed(2) + ")" };
    if (el.disabled) return { err: "deaktiviert" };
    const find = () => { const pts = []; for (const fy of [.5, .3, .7, .15, .85]) for (const fx of [.5, .3, .7, .15, .85, .08]) pts.push([r.left + r.width * fx, r.top + r.height * fy]);
      for (const [x, y] of pts) { if (x < 1 || y < 1 || x > innerWidth - 1 || y > innerHeight - 1) continue; const h = document.elementFromPoint(x, y); if (h && (h === el || el.contains(h))) return { x, y }; } return null; };
    let hitPt = find();
    // nur halb sichtbar (z. B. unter der Kopfleiste oder am unteren Rand)? Wie ein Mensch erst ein Stück scrollen
    if (!hitPt && !el.closest("#hand")) { el.scrollIntoView({ block: "center", inline: "nearest" }); r = el.getBoundingClientRect(); hitPt = find(); }
    if (hitPt) return hitPt;
    const c = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const inView = r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
    return { err: (inView ? "verdeckt von " : "außerhalb des Bildes / verdeckt von ") + (c ? (c.id ? "#" + c.id : c.tagName.toLowerCase() + "." + [...c.classList].join(".")) : "nichts") + " " + JSON.stringify([r.left, r.top, r.right, r.bottom].map(Math.round)) };
  })()`);
  const tapAt = async (x, y) => {
    await cmd("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await cmd("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
    await cmd("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
  };
  const tap = async (sel, { tries = 6, optional = false, wait = 400 } = {}) => {
    let loc;
    for (let i = 0; i < tries; i++) { loc = await locate(sel); if (!loc.err) break; if (loc.err === "fehlt" && optional) return false; await sleep(150); }
    if (loc.err) { const msg = `Tippen auf ${sel}: ${loc.err}`; tapFails.push(msg); if (!optional) console.log("  ✘ " + msg); return false; }
    await tapAt(loc.x, loc.y); await sleep(wait); return true;
  };
  // Ein in der Seite ausgewähltes Element antippen: jsPick liefert ein Element (oder null)
  const tapPick = async (jsPick, opts) => {
    const ok = await q(`(() => { document.querySelectorAll("[data-tapme]").forEach(x => x.removeAttribute("data-tapme")); const el = (${jsPick}); if (!el) return false; el.setAttribute("data-tapme", ""); return true; })()`);
    return ok ? tap("[data-tapme]", opts) : false;
  };
  // Handkarte spielen: erstes Antippen hebt sie an, zweites spielt sie
  const playPick = async (jsPick, opts) => {
    if (!await tapPick(jsPick, { wait: 80 })) return false;            // die meisten Karten liegen schon nach einem Tipp, nur +2 hebt sich erst an
    if (!await q(`!!document.querySelector("[data-tapme].sel")`)) return true;   // nicht spielbar (wackelt nur) oder schon weg
    return tap("[data-tapme]", opts);
  };
  const key = async (k, code = k, vk = 0, shift = false) => { const m = shift ? 8 : 0; await cmd("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: vk, modifiers: m }); await cmd("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk, modifiers: m }); };
  const type = async text => { await cmd("Input.insertText", { text }); };
  const click = tap;                                    // alle Tests tippen echt
  const jsClick = async sel => { const r = await q(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return false; b.click(); return true; })()`); await sleep(400); return r; };
  // Layout-Prüfung des aktuellen Bildes: Bedienelemente abgeschnitten, verdeckt, zu klein, überlappend; Text abgeschnitten; Seite breiter als das Bild
  const audit = () => q(`(() => {
    const out = [], vw = innerWidth, vh = innerHeight;
    const rh = document.querySelector(".rotate-hint"); if (rh && getComputedStyle(rh).display !== "none") return [];   // „hochkant drehen“ deckt absichtlich alles ab
    const name = e => (e.id ? "#" + e.id : e.tagName.toLowerCase()) + (e.classList.length ? "." + [...e.classList].slice(0, 2).join(".") : "") + (e.textContent.trim() ? " „" + e.textContent.trim().replace(/\\s+/g, " ").slice(0, 24) + "“" : "");
    const vis = e => { for (let x = e; x && x.nodeType === 1; x = x.parentElement) { const cs = getComputedStyle(x); if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity < .05) return false; } const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
    if (document.documentElement.scrollWidth > vw + 1) out.push("Seite breiter als das Bild: " + document.documentElement.scrollWidth + " > " + vw);
    const modalOpen = !document.querySelector("#modal").hidden;
    const scope = modalOpen ? document.querySelector("#modal") : document;
    // nicht gerendert: Inhalt eines zugeklappten <details>; ausgegraute Knöpfe sind absichtlich nicht bedienbar
    const shown = e => { const d = e.closest("details"); return !d || d.open || (e.tagName === "SUMMARY" && e.parentElement === d); };
    const ctrls = [...scope.querySelectorAll("button, [role=button], input, textarea, select, summary, a[href]")].filter(vis).filter(shown).filter(e => !e.closest(".rotate-hint") && !e.disabled && getComputedStyle(e).pointerEvents !== "none");
    const fixedBar = e => { for (let x = e; x && x !== document.body; x = x.parentElement) { const p = getComputedStyle(x).position; if (p === "fixed" || p === "sticky") return x; } return null; };
    const clipped = e => { for (let x = e.parentElement; x && x !== document.body; x = x.parentElement) { const cs = getComputedStyle(x); if (/(auto|scroll)/.test(cs.overflowY + cs.overflowX)) return x; } return null; };
    for (const e of ctrls) {
      const r = e.getBoundingClientRect(), sc = clipped(e);
      if (!sc && (r.left < -1 || r.right > vw + 1 || r.top < -1 || r.bottom > vh + 1) && !e.closest("#hand")) out.push("außerhalb des Bildes: " + name(e) + " " + JSON.stringify([r.left, r.top, r.right, r.bottom].map(Math.round)));
      if (!e.closest("#hand") && !e.closest(".fan") && (r.width < 30 || r.height < 30) && !/^(input|textarea|summary|a)$/i.test(e.tagName)) out.push("Tippfläche klein (" + Math.round(r.width) + "×" + Math.round(r.height) + "): " + name(e));
      // verdeckt? nur prüfen, wenn das Element im sichtbaren Bereich seines Scroll-Containers liegt
      const sr = sc ? sc.getBoundingClientRect() : { top: 0, bottom: vh, left: 0, right: vw };
      if (r.top >= sr.top - 1 && r.bottom <= sr.bottom + 1 && r.left >= sr.left - 1 && r.right <= sr.right + 1 && r.top >= 0 && r.bottom <= vh && r.left >= 0 && r.right <= vw) {
        let hit = false; for (const fy of [.5, .3, .7]) for (const fx of [.5, .2, .8, .08]) { const h = document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy); if (h && (h === e || e.contains(h))) hit = true; }
        // unter einer festen Kopfleiste weggescrollt ist normal, nicht „verdeckt“
        if (!hit) { const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (!(h && fixedBar(h) && !fixedBar(e))) out.push("verdeckt: " + name(e) + " von " + (h ? name(h) : "nichts")); }
      }
    }
    // Text, der abgeschnitten wird: jede Textzeile mit dem nächsten abschneidenden Vorfahren vergleichen (gewollte „…“ ausgenommen)
    const walker = document.createTreeWalker(scope === document ? document.body : scope, NodeFilter.SHOW_TEXT);
    for (let t; (t = walker.nextNode());) {
      if (!t.textContent.trim()) continue;
      const el = t.parentElement; if (!el || !vis(el) || !shown(el) || el.closest("#hand, .c, svg, .rotate-hint, .fly, .bubble, .toast, textarea")) continue;
      const rg = document.createRange(); rg.selectNodeContents(t);
      for (const tr of rg.getClientRects()) {
        if (tr.width < 1) continue;
        for (let x = el; x && x !== document.body; x = x.parentElement) {
          const cs = getComputedStyle(x);
          if (/auto|scroll/.test(cs.overflowX + cs.overflowY)) break;   // weggescrollt, nicht abgeschnitten
          const cx = /hidden|clip/.test(cs.overflowX), cy = /hidden|clip/.test(cs.overflowY);
          if (!cx && !cy) continue;
          if (cs.textOverflow === "ellipsis" || getComputedStyle(el).textOverflow === "ellipsis") break;
          const r = x.getBoundingClientRect();
          if ((cx && (tr.left < r.left - 1 || tr.right > r.right + 1)) || (cy && (tr.top < r.top - 1 || tr.bottom > r.bottom + 1))) out.push("Text abgeschnitten: „" + t.textContent.trim().slice(0, 30) + "“ in " + name(x));
          break;
        }
      }
    }
    // Überlappende Bedienelemente (außer Handkarten, die sich absichtlich überlappen)
    // nur, was im sichtbaren Bereich seines Scroll-Containers liegt (weggescrollter Inhalt ist nicht zu sehen)
    const visibleIn = e => { const sc = clipped(e); if (!sc) return true; const r = e.getBoundingClientRect(), s = sc.getBoundingClientRect(); return r.bottom > s.top + 2 && r.top < s.bottom - 2; };
    // sichtbarer Ausschnitt = Element-Rechteck geschnitten mit seinem Scroll-Container
    const visRect = e => { const r = e.getBoundingClientRect(), sc = clipped(e); if (!sc) return r; const s = sc.getBoundingClientRect(); return { left: Math.max(r.left, s.left), right: Math.min(r.right, s.right), top: Math.max(r.top, s.top), bottom: Math.min(r.bottom, s.bottom) }; };
    const solo = ctrls.filter(e => !e.closest("#hand") && visibleIn(e));
    for (let i = 0; i < solo.length; i++) for (let j = i + 1; j < solo.length; j++) {
      const a = solo[i], b = solo[j]; if (a.contains(b) || b.contains(a)) continue;
      if (a.matches(".wheel-x") || b.matches(".wheel-x")) continue;   // liegt in der freien Mitte der runden Viertel (nur die Rechtecke überlappen)
      const r = visRect(a), s = visRect(b);
      const ox = Math.min(r.right, s.right) - Math.max(r.left, s.left), oy = Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top);
      if (ox > 4 && oy > 4 && !!fixedBar(a) === !!fixedBar(b)) out.push("überlappen: " + name(a) + " / " + name(b));
    }
    return [...new Set(out)];
  })()`);
  const shot = async file => { await sleep(250); const r = await cmd("Page.captureScreenshot", {format: "png"}); writeFileSync(file, Buffer.from(r.result.data, "base64")); };
  const realErrors = () => [...new Set(errors)].filter(e => !/github|401|Failed to fetch|ERR_|sessionStorage/.test(e));
  const close = () => { ws.close(); proc.once("exit", () => { try { rmSync(prof, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch {} }); proc.kill(); };
  return {cmd, on, q, click, tap, tapAt, tapPick, playPick, tapFails, key, type, jsClick, audit, shot, errors, realErrors, close};
}
export async function goto(b, url, wait = 1500) { await b.cmd("Page.navigate", { url }); await sleep(wait); }
