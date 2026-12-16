// Spieltisch: DOM-Aufbau und Darstellung eines Zwischenstands (Hand, Plätze, Ablage, Anzeigen).
import { team } from "../engine/game.js";
import { stageName } from "../engine/bots.js";
import { COLOR_NAMES, isWild, cardLabel, cardPoints } from "../engine/cards.js";
import { BACK_SVG, PAL, shapeSvg, LOGO_SVG } from "./cardart.js";
import * as fx from "./fx.js";
import { faceSvg } from "./avatar.js";
import { ME, HAND_K, THEMES, LAND, BOT_ICON, POS, kindOrder, discPose, PILE_N, PHRASES, EMOJI, GEAR_ICON, SMILE_ICON, T, tapCard, tapDraw, menu } from "./table.js";
import { glWanted, initGl, syncGl, keyActivate, esc, isPartner, seatRect, cardW, faceHtml } from "./tablegl.js";
import { toggleEmotes, sendEmote, say } from "./tablechat.js";
// ---------- DOM ----------
export const $ = sel => document.querySelector(sel);
export function seatPos(p) { return POS[T.n][(p - ME + T.n) % T.n]; }    // eigener Platz immer vorne, die anderen reihum
export function buildDom() {
  const scr = $("#screen"); scr.className = "full";
  document.body.classList.add("tablemode");
  const { s, opts } = T;
  const seats = s.hands.map((_, p) => p === ME ? "" : `
    <div class="seat pos-${seatPos(p)}" data-seat="${p}">
      <div class="avatar">${faceSvg(opts.faces?.[p] || opts.names[p])}<div class="ring"></div><div class="cnt">0</div><div class="think" aria-hidden="true"><i></i><i></i><i></i></div></div>
      <div class="nm">${opts.levels[p] ? BOT_ICON : ""}<span>${esc(opts.names[p])}</span></div>
      <div class="badge ${isPartner(p) ? "team" : ""}">${isPartner(p) ? "Partner · " : ""}${opts.levels[p] ? "Bot · " + esc(stageName(opts.levels[p])) : "Online"}</div>
      <div class="fan"></div>
    </div>`).join("");
  scr.innerHTML = `<div class="table th-${themeOf()}${glWanted() ? " gl" : ""}${opts.settings?.turnTime ? " timed" : ""}" style="--turn-s:${opts.settings?.turnTime || 10}s"><div class="stage3d" aria-hidden="true"></div>
    <div class="rotate-hint" role="status"><div><svg viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="7" width="19" height="10" rx="2"/><path d="M18.5 11v2"/></svg><p>Bitte dreh dein Gerät quer.<br><small>${T.online ? "Online spielen die anderen weiter – deine Zugzeit läuft." : "Das Spiel ist so lange angehalten."}</small></p></div></div>
    <div class="scene" aria-hidden="true"><i></i><i></i><i></i><i></i></div><div class="felt"></div><div class="tabletop" aria-hidden="true"><i></i></div><div class="tintglow"></div><div class="vig" aria-hidden="true"></div>
    <div class="tbar">
      ${s.cfg.matchTime ? `<div class="clock" id="clock" role="timer" aria-label="Restzeit der Partie"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/></svg><span></span></div>` : ""}
      <span class="grow"></span>
      <button class="icon-btn gear" id="tMenu" aria-label="Menü">${GEAR_ICON}</button>
    </div>
    <div class="arena">
      ${seats}
      <div class="dirring" aria-hidden="true"><svg viewBox="-8 -8 116 116"><g fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"><path d="M58 6.6A44 44 0 0 1 92 38"/><path d="M42 93.4A44 44 0 0 1 8 62"/></g><g fill="currentColor"><path d="M83 38h19L94 54z"/><path d="M-2 62h19L6 46z"/></g></svg></div>
      <div class="turnptr" aria-hidden="true" hidden><i></i></div>
      <div class="floor" aria-hidden="true">${LOGO_SVG(100)}</div>
      <div class="colorring"></div>
      <div class="pile drawpile" id="drawpile" role="button" aria-label="Nachziehstapel"><div class="c">${BACK_SVG}</div><div class="c">${BACK_SVG}</div><div class="c">${BACK_SVG}</div><div class="n"></div></div>
      <div class="mid">
        <div class="pile discard" id="discard"></div>
      </div>
      <div class="colortag" id="colortag"></div>
      <div class="stackbadge" id="stackbadge" hidden></div>
      <div class="extras" id="extras"></div>
      <div id="offer"></div>
    </div>
    <div class="hint" id="hint" aria-live="polite"></div>
    <div class="actions" id="actions"></div>
    <div class="hand" id="hand"><div class="hand-track"></div></div>
    <div class="me-info" id="meinfo"><div class="avatar ${opts.look?.frame && opts.look.frame !== "none" ? "fr fr-" + opts.look.frame : ""}">${faceSvg(opts.faces?.[ME] || opts.names[ME])}<div class="cnt" aria-label="Karten auf deiner Hand">0</div><div class="timer" id="timer" hidden><span></span></div></div><span>${esc(opts.names[ME])}</span></div>
    <div class="mytools"><button class="emo" id="tSay" aria-label="Spruch senden" aria-expanded="false">${SMILE_ICON}</button><div class="mypts" id="mypts" title="Deine Handpunkte – zählen, wenn die Zeit abläuft"></div></div>
    <button class="bigcall" id="bigcall" disabled aria-label="Letzte! rufen"><span>Letzte!</span></button>
    <div class="emotes" id="emotes" hidden role="menu" aria-label="Sprüche"><div class="em-ph">${PHRASES.map(t => `<button role="menuitem" data-say="${esc(t)}">${esc(t)}</button>`).join("")}</div><div class="em-em">${EMOJI.map(t => `<button role="menuitem" data-say="${t}" aria-label="Emoji ${t}">${t}</button>`).join("")}</div></div>
    <button class="autoplay" id="autoplay" hidden><span class="ap-dot"></span>Auto-Play spielt für dich · <b>Selbst spielen</b></button>
  </div>`;
  $("#autoplay").onclick = () => T?.link.send({ t: "self" });
  $("#tSay").onclick = () => toggleEmotes();
  $("#emotes").querySelectorAll("[data-say]").forEach(b => b.onclick = () => sendEmote(b.dataset.say));
  $("#drawpile").onclick = () => tapDraw();
  const hb = $("#hand");
  hb.addEventListener("scroll", handEdges, { passive: true });
  // Karte greifen und werfen: nach oben ziehen löst sie aus der Hand, danach folgt sie dem Finger frei (seitlich wischen
  // scrollt weiter die Hand). Loslassen weit genug oben oder mit Schwung nach oben → sie fliegt von dort auf den Stapel;
  // sonst (oder wenn sie nicht passt) gleitet sie zurück an ihren Platz.
  hb.addEventListener("pointerdown", e => { const c = e.target.closest(".c"); T.drag = c ? { el: c, id: +c.dataset.id, x: e.clientX, y: e.clientY, pid: e.pointerId, live: false, pts: [[e.clientX, e.clientY, e.timeStamp]] } : null; });
  hb.addEventListener("pointermove", e => {
    const d = T?.drag; if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.live) { if (dy > -10 || Math.abs(dy) < Math.abs(dx) * .8) return;
      d.live = true; d.el.classList.add("held"); hb.classList.add("grab"); try { hb.setPointerCapture(d.pid); } catch { } }
    d.pts.push([e.clientX, e.clientY, e.timeStamp]); if (d.pts.length > 6) d.pts.shift();
    const [ox, , ot] = d.pts[0], vx = (e.clientX - ox) / Math.max(8, e.timeStamp - ot);
    d.el.style.translate = `${dx}px ${dy}px`; d.el.style.rotate = `${Math.max(-18, Math.min(18, vx * 9)).toFixed(1)}deg`;
  });
  const settle = el => { el.classList.remove("held"); el.classList.add("back"); el.style.translate = el.style.rotate = "";
    setTimeout(() => el.classList.remove("back"), 260); };
  const dragEnd = e => {
    const d = T?.drag; if (!d) return; T.drag = null;
    if (!d.live) return;
    setTimeout(() => hb.classList.remove("grab"), 300);
    const dy = e.clientY - d.y, [, oy, ot] = d.pts[0], vy = (e.clientY - oy) / Math.max(8, e.timeStamp - ot);
    const st = uiState(), fits = st.play.has(d.id) && !T.busy && !T.paused && !isWild(T.s.cards[d.id]);
    const thrown = e.type === "pointerup" && (dy < -cardW() * 1.1 || (vy < -.45 && dy < -24));
    T.swipeAt = performance.now();
    if (thrown && fits) { d.el.classList.remove("held"); tapCard(d.id, true);
      setTimeout(() => { if (d.el.isConnected && d.el.style.visibility !== "hidden") settle(d.el); }, 1500); return; }
    settle(d.el);
    if (thrown) tapCard(d.id, true);                       // Joker: Farbrad öffnet sich; passt nicht: Karte wackelt
  };
  hb.addEventListener("pointerup", dragEnd); hb.addEventListener("pointercancel", dragEnd);
  $(".table").addEventListener("pointerdown", e => { if (T?.sel != null && !e.target.closest("#hand .c")) { T.sel = null; renderHand(T.s.hands[ME]); } });
  // Mausrad scrollt die Hand seitlich (am Rechner)
  hb.addEventListener("wheel", e => { if (!hb.classList.contains("scroll") || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; hb.scrollLeft += e.deltaY; e.preventDefault(); }, { passive: false });
  keyActivate($("#drawpile"));
  $("#tMenu").onclick = () => menu();
  T.glP = initGl();
}
export const themeOf = () => THEMES.includes(T.opts.settings?.theme) ? T.opts.settings.theme : THEMES[0];

// ---------- Darstellung eines Zwischenstands ----------
export function renderSnap(sn) {
  if (!T) return;
  const { s } = T;
  T.lastSnap = sn;
  for (let p = 0; p < T.n; p++) { if (p === ME) continue;
    const el = $(`.seat[data-seat="${p}"]`); if (!el) continue;
    const k = sn.hands[p].length;
    el.classList.toggle("out", sn.out[p]);
    el.classList.toggle("turn", sn.cur === p && !s.finished && !T.dealing);
    const cnt = el.querySelector(".cnt");
    if (cnt.textContent !== String(k)) { const grew = +cnt.textContent < k; cnt.textContent = k; if (T.ready) fx.pulse(cnt, grew ? 1.35 : 1.2); }
    cnt.classList.toggle("one", k === 1);
    // Partner (Teams): Karten liegen offen, wie für das gegnerische Team auch
    const partner = isPartner(p), ids = partner ? sortHand(sn.hands[p]) : null;
    el.classList.toggle("partner", partner);
    // 3D-Tisch: verdeckte Gegnerkarten zeigt die Szene – den unsichtbaren HTML-Fächer nicht mitbauen (je Karte ein SVG, Animationen)
    const fan = el.querySelector(".fan"), show = T.gl && !partner && !el.classList.contains("revealed") ? 0 : Math.min(k, partner ? 14 : 10), added = [];
    while (fan.childElementCount < show) { const c = document.createElement("i"); c.innerHTML = BACK_SVG; fan.appendChild(c); added.push(c); }
    while (fan.childElementCount > show) fan.lastElementChild.remove();
    const spread = show > 1 ? Math.min(partner ? 8 : 10, (partner ? 56 : 64) / (show - 1)) : 0;
    const side = !partner && LAND?.matches ? (el.classList.contains("pos-left") ? -1 : el.classList.contains("pos-right") ? 1 : 0) : 0;
    const len = Math.min(1, (show - 1) / 7) * (side ? .62 : 1);    // wenige Karten → kürzeres Band; seitlich nie bis vor zur Hand
    // quer gegenüber: gehaltener Fächer vor der Brust (Bild dahinter) – Karten um einen Punkt unterhalb gedreht
    const held = !side && LAND?.matches, hstep = show > 1 ? Math.min(partner ? 9 : 11, (partner ? (el.classList.contains("pos-top") ? 80 : 60) : 66) / (show - 1)) : 0;   // auch der Partner (offen); seitlich enger, sonst liegt der Fächer auf dem eigenen Punktestand
    [...fan.children].forEach((c, i) => {
      const t = show > 1 ? i / (show - 1) * len : 0;
      // seitlich wie im Original: jede Karte ein schräges Parallelogramm (Längskanten 15° zur Mitte geneigt,
      // Oberkante steigt zur Mitte an, Breite ×0,6); die Reihe läuft lang von hinten innen nach vorn außen,
      // vordere Karten etwas größer; links liegen die hinteren Karten oben
      c.style.transformOrigin = held ? "50% 190%" : "";
      c.style.zIndex = side < 0 ? show - i : ""; c.rotDeg = side ? 0 : (i - (show - 1) / 2) * (held ? hstep : spread);
      c.style.transform = side ? `translate(${(side * (t * 200 - 110)).toFixed(1)}%, ${(t * 160).toFixed(1)}%) matrix(0.548, ${(side * 0.244).toFixed(3)}, ${(side * 0.259).toFixed(3)}, 0.966, 0, 0) scale(${(1.25 + t * 0.4).toFixed(3)})`
        : held ? `rotate(${((i - (show - 1) / 2) * hstep).toFixed(1)}deg)`
        : `rotate(${((i - (show - 1) / 2) * spread).toFixed(1)}deg)`;
      if (partner && c.dataset.id !== String(ids[i])) { c.dataset.id = ids[i]; c.innerHTML = faceHtml(ids[i]); }
    });
    if (partner) { fan.setAttribute("role", "img"); fan.setAttribute("aria-label", `Karten von ${T.opts.names[p]}: ` + ids.map(id => cardLabel(T.s.cards[id])).join(", ")); }
    if (T.ready && !partner) added.forEach(fx.popIn);              // Partner: die neue Karte liegt sortiert irgendwo dazwischen, nicht rechts außen
  }
  $("#meinfo").classList.toggle("turn", sn.cur === ME && !s.finished && !T.dealing);   // beim Austeilen ist noch niemand dran
  const mc = $("#meinfo .cnt"), mk = sn.hands[ME].length;
  if (mc.textContent !== String(mk)) { const grew = +mc.textContent < mk; mc.textContent = mk; if (T.ready) fx.pulse(mc, grew ? 1.35 : 1.2); }
  mc.classList.toggle("one", mk === 1); mc.setAttribute("aria-label", `${mk} Karte${mk === 1 ? "" : "n"} auf deiner Hand`);
  const pts = sn.hands[ME].reduce((a, id) => a + cardPoints(s.cards[id]), 0), mp = $("#mypts");
  if (mp.dataset.v !== String(pts)) { mp.dataset.v = pts; mp.innerHTML = `<b>${pts}</b> Pkt`; mp.setAttribute("aria-label", `Deine Handpunkte: ${pts}`); }
  // Ablage: die obersten Karten leicht verdreht
  // Ablage, Farbschild und Extras nur bei echter Änderung neu bauen: jedes Neusetzen (große SVGs) kostet eine Stilberechnung
  // der ganzen Seite, die die folgenden Messungen (Hand, 3D-Anker) sonst sofort erzwingen – das waren die Hänger nach jedem Zug
  const d = $("#discard"), top6 = sn.top.slice(-PILE_N), dk = top6.join(",");          // flacher Tisch: nur die obersten 6
  // 3D-Tisch: die HTML-Ablage ist unsichtbar (die Szene zeigt sie) – nicht bei jedem Zug alle Karten-SVGs neu bauen
  // (gemessen: größte Stilberechnung beim Spielende). Fällt der Tisch auf flach zurück, passt der Schlüssel nicht mehr → neu.
  if (!T.gl && d.dataset.k !== dk) d.dataset.k = dk, d.innerHTML = top6.map((id, i) => { const last = i === top6.length - 1, { ox, oy, rot } = discPose(id);
    return `<div class="c" style="transform:translate(${(ox * 100).toFixed(1)}%,${(oy * 100).toFixed(1)}%) rotate(${rot.toFixed(1)}deg)${last ? "" : ";filter:brightness(.88)"}">${faceHtml(id)}</div>`; }).join("");
  const dp = $("#drawpile"); dp.querySelector(".n").textContent = sn.drawN;
  dp.style.setProperty("--th", Math.max(2, Math.min(16, Math.round(sn.drawN / 6))) + "px");   // Stapelhöhe im 3D-Block
  dp.style.opacity = sn.drawN ? 1 : 0.35;
  const col = PAL[sn.color] || PAL[0];
  $(".colorring").style.setProperty("--cc", col.b);
  $(".table").style.setProperty("--tint", sn.top.length ? col.b : "#ffffff");
  $(".colorring").hidden = !sn.top.length;
  const ct = $("#colortag"); ct.hidden = !sn.top.length || !isWild(s.cards[sn.top[sn.top.length - 1]]);
  if (ct.dataset.c !== String(sn.color)) ct.dataset.c = sn.color, ct.innerHTML = `${shapeSvg(sn.color, 9, `transform="translate(12 12)" fill="${col.b}"`).replace("<g", `<svg viewBox="0 0 24 24"><g`)}</svg>${COLOR_NAMES[sn.color]}`;
  $(".dirring").classList.toggle("ccw", sn.dir < 0);
  turnPointer(sn);
  // +-Stapel: die Zahl wird mit jeder draufgelegten Zieh-Karte größer (bis etwa doppelt so groß)
  const sb = $("#stackbadge"); sb.hidden = !sn.stack; sb.textContent = "+" + sn.stack; sb.style.setProperty("--grow", (1 + Math.min(16, sn.stack || 0) * .028).toFixed(3));
  const ex = [];
  if (sn.trick) ex.push(`<span>Falle ×${sn.trick}</span>`);
  if (sn.fuses.length) ex.push(`<span>Zündschnur ${sn.fuses.map(f => "💣" + f).join(" ")}</span>`);
  if (sn.countdown != null) ex.push(`<span>Countdown ${sn.countdown}</span>`);
  const exh = ex.join(""), exEl = $("#extras"); if (exEl.dataset.h !== exh) { exEl.dataset.h = exh; exEl.innerHTML = exh; }
  renderHand(sn.hands[ME]);
  syncGl(sn);
}

// Zeiger auf dem (flach liegenden) Ring zeigt auf den, der dran ist (kürzester Drehweg)
export function turnPointer(sn) {
  const ptr = $(".turnptr"); if (!ptr) return;
  if (T.gl) { ptr.hidden = true; return; }                       // 3D-Tisch hat einen eigenen Zeiger – hier nichts messen (erzwänge Layout)
  const ar = fx.rectOf($(".arena")); if (!ar) return;
  const rr = fx.rectOf($(".dirring")), tr = seatRect(sn.cur);
  if (!rr || !tr || !sn.top.length || T.s.finished || sn.out[sn.cur]) { ptr.hidden = true; return; }
  const cx = rr.left + rr.width / 2, cy = rr.top + rr.height / 2, rx = rr.width * 0.43, ry = rr.height * 0.43;
  const dx = tr.left + tr.width / 2 - cx, dy = tr.top + tr.height / 2 - cy;
  const th = Math.atan2(dy / ry, dx / rx);                         // Punkt auf der Ellipse in Richtung des Spielers
  let a = Math.atan2(dy, dx) * 180 / Math.PI;
  const prev = T.ptrAng ?? a; while (a - prev > 180) a -= 360; while (a - prev < -180) a += 360; T.ptrAng = a;
  ptr.style.left = (cx - ar.left + rx * Math.cos(th)).toFixed(1) + "px"; ptr.style.top = (cy - ar.top + ry * Math.sin(th)).toFixed(1) + "px";
  ptr.style.setProperty("--ang", a.toFixed(1) + "deg");
  ptr.hidden = false;
}

export function sortHand(ids) {
  const c = id => T.s.cards[id];
  return [...ids].sort((a, b) => { const x = c(a), y = c(b);
    return (isWild(x) - isWild(y)) || (x.c - y.c) || (kindOrder.indexOf(x.k) - kindOrder.indexOf(y.k)) || (x.v - y.v) || (a - b); });
}
export function renderHand(ids) {
  const box = $("#hand"); if (!box) return;
  const sorted = sortHand(ids);
  const keep = new Set(sorted);
  for (const [id, el] of T.handEls) if (!keep.has(id)) { el.remove(); T.handEls.delete(id); }
  if (!T.handRO) {                                                // Breite der Hand: gemessen, wenn der Browser ohnehin neu gelegt hat
    T.handRO = new ResizeObserver(() => { const w = box.clientWidth; if (T && w !== T.handW) { T.handW = w; if (!T.busy) renderHand(T.s.hands[ME]); } });
    T.handRO.observe(box);
  }
  const W = T.handW ??= box.clientWidth, cw = cardW() * HAND_K, n = sorted.length, pad = 8 + cw * 0.28;   // äußere Karten sind gedreht und ragen über
  // Karten rücken enger zusammen, statt aus dem Bild zu laufen; erst unter 0,2 Kartenbreite (Ecke mit dem Wert gerade noch frei) scrollt die Hand
  const fit = n > 1 ? (W - 2 * pad - cw) / (n - 1) : 0, minGap = Math.max(12, cw * 0.2);
  // gescrollt wird erst, wenn die Karten selbst mit kleinstem Abstand und 12px Rand nicht mehr passen – sonst rücken sie
  // mittig auf diesen Abstand (vorher: „scroll“ ohne etwas zu scrollen, Karten links angeklebt)
  const scroll = n > 1 && 24 + cw + minGap * (n - 1) > W;
  const gap = n > 1 ? (fit < minGap ? minGap : Math.min(cw * 0.5, fit)) : 0;
  T.crowded = n > 1 && gap < cw * 0.3;                             // so schmal, dass man sich leicht vertippt: dann erst anheben
  const x0 = scroll ? 12 : (W - (cw + gap * (n - 1))) / 2;
  const was = box.classList.contains("scroll");
  box.classList.toggle("scroll", scroll);
  box.querySelector(".hand-track").style.width = scroll ? `${Math.ceil(x0 * 2 + cw + gap * (n - 1))}px` : "";
  if (was && !scroll) box.scrollLeft = 0;                          // nur beim Wechsel (scrollLeft setzen erzwingt sonst bei jedem Zug ein Layout)
  handEdges(); placeCall(box, scroll ? W : x0 + cw + gap * Math.max(0, n - 1));
  const st = uiState();
  if (T.sel != null && !st.play.has(T.sel)) T.sel = null;
  const ch = cw * 1.5;
  sorted.forEach((id, i) => {
    let el = T.handEls.get(id);
    if (!el) { el = document.createElement("div"); el.className = "c"; el.innerHTML = faceHtml(id); el.dataset.id = id; el.onclick = () => tapCard(id); el.setAttribute("role", "button"); el.setAttribute("aria-label", cardLabel(T.s.cards[id])); keyActivate(el); box.appendChild(el); T.handEls.set(id, el); }
    const a = 0;                                                 // Hand liegt gerade wie im Original, ohne Fächer
    el.dataset.x = Math.round(x0 + i * gap);
    const sel = T.sel === id, lift = sel ? -ch * 0.3 : st.play.has(id) ? -14 : 0;
    el.style.zIndex = sel ? n + 5 : i + 1;
    el.style.transform = `translate(${x0 + i * gap}px, ${lift + a}px) scale(${sel ? 1.08 : 1})`;
    el.classList.toggle("sel", sel);
    el.classList.toggle("dim", st.myTurn && !st.play.has(id) && !st.jump.has(id));
    el.classList.toggle("jump", st.jump.has(id));
    el.classList.toggle("ok", st.play.has(id));
    // nur bei Änderung setzen: jedes Setzen geht durch den Übersetzungs-Beobachter (i18n) – bei jedem Zug für jede Karte
    const lab = cardLabel(T.s.cards[id]) + (sel ? ", angehoben – nochmal tippen zum Spielen" : st.play.has(id) ? ", spielbar" : st.jump.has(id) ? ", reinwerfen möglich" : "");
    if (el._lab !== lab) { el._lab = lab; el.setAttribute("aria-label", lab); }
  });
}

// „Letzte!“-Knopf wie im Original nah an der Hand: direkt rechts neben der letzten Karte (mit wenigen Karten also nahe der Mitte),
// nie über den Karten und nie aus dem Bild. Nur, wenn die Hand unten frei liegt (Querformat).
export function placeCall(box, right) {
  const bc = $("#bigcall"); if (!bc) return;
  // Maße nur neu nehmen, wenn sich die Fläche geändert hat: hier sind gerade Karten verschoben worden, jedes Messen
  // erzwang darum bei jedem Zug eine sofortige Neuberechnung der ganzen Seite (größter Einzelposten am Tisch)
  const key = `${fx.viewKey()}|${T.handW}|${T.ready ? 1 : 0}`; let M = T.callM;
  if (M?.key !== key) {
    const par = bc.offsetParent; if (!par) return;          // auch offsetParent misst
    const abs = getComputedStyle(box).position === "absolute", pr = par.getBoundingClientRect(), br = box.getBoundingClientRect();
    M = T.callM = { key, abs, pw: pr.width, left: br.left - pr.left, w: bc.offsetWidth, safe: safeRight(), x: null };
  }
  if (!M.abs) { bc.classList.remove("near"); return; }
  const { pw, left, w } = M, x = Math.round(Math.min(pw - 12 - M.safe - w - Math.max(0, w * .17 - 10), Math.max(left + right + 14 + w * .17, pw * .5)));
  if (x === M.x) return; M.x = x;
  bc.style.setProperty("--callx", `${x}px`); bc.classList.add("near");
}
// rechter Sicherheitsabstand (Notch/abgerundete Ecke) in Pixeln
export let safeEl = null;
export function safeRight() {
  if (!safeEl) { safeEl = document.createElement("i"); safeEl.setAttribute("aria-hidden", "true"); safeEl.style.cssText = "position:fixed;left:0;top:0;height:0;visibility:hidden;pointer-events:none;width:env(safe-area-inset-right,0px)"; document.body.appendChild(safeEl); }
  return safeEl.offsetWidth;
}
// Wischbare Hand: Ränder blenden aus, wo noch Karten folgen
export function handEdges() {
  const box = $("#hand"); if (!box) return;
  const on = box.classList.contains("scroll");
  box.classList.toggle("more-l", on && box.scrollLeft > 4);
  box.classList.toggle("more-r", on && box.scrollLeft + box.clientWidth < box.scrollWidth - 4);
}
// Erste spielbare Karte ins Bild holen, falls sie außerhalb liegt
export function showPlayable() {
  const box = $("#hand"); if (!box?.classList.contains("scroll")) return;
  const xs = [...box.querySelectorAll(".c.ok")].map(el => +el.dataset.x);
  if (!xs.length) return;
  const cw = cardW() * HAND_K, l = box.scrollLeft, r = l + box.clientWidth;
  if (xs.some(x => x >= l && x + cw * .42 <= r)) return;
  box.scrollTo({ left: Math.max(0, xs[0] - box.clientWidth / 3), behavior: fx.dur(300) > 1 ? "smooth" : "auto" });
}
// Was darf der Mensch gerade? (nur im Ruhezustand)
export function uiState() {
  const out = { play: new Set(), jump: new Set(), myTurn: false, acts: [] };
  if (!T || T.busy || T.s.finished) return out;
  const L = T.cl.legal;
  out.acts = L;
  const pd = T.s.pend;
  out.myTurn = (pd ? pd.p === ME : T.s.cur === ME) && !T.s.lastOpen;
  for (const a of L) { if (a.t === "play" && out.myTurn) out.play.add(a.id); if (a.t === "jump") out.jump.add(a.id); }
  return out;
}
