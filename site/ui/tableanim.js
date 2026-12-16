// Spieltisch: Animation je Spielereignis (Legen, Ziehen, Strafen, Ende).
import { levelName } from "../engine/bots.js";
import { COLOR_NAMES, KIND_NAMES, KIND_HELP, isWild, drawValue, cardLabel } from "../engine/cards.js";
import { cardSvg, BACK_SVG, PAL } from "./cardart.js";
import * as fx from "./fx.js";
import { play as snd } from "./sound.js";
import { faceSvg } from "./avatar.js";
import { ME, ICON, SEAT_DEG, above, dropIn, DROP, fadeOut, liftOut, discPose, BOT_SAY, T, syncLink, full, challengeShow, renderOffer } from "./table.js";
import { $, seatPos, renderSnap, sortHand } from "./tableview.js";
import { syncGl, discTarget, esc, isPartner, seatEl, seatRect, cardSub, hitStep, slam, callFx, block, cardRectAt, faceHtml } from "./tablegl.js";
import { toggleEmotes, react, botSay } from "./tablechat.js";
import { numFmt as fmt, t } from "./i18n.js";
// ---------- Animation je Ereignis ----------
// Vor dem Austeilen: alle Mitspieler kurz vorstellen (Bots offen markiert); Tippen überspringt
let played = 0;                                       // Partien seit dem Öffnen der App: ab der zweiten kürzerer Vorspann (jeder kennt ihn dann)
export async function intro() {
  const { opts } = T, tbl = $(".table"); if (!tbl) return;
  const el = document.createElement("div"); el.className = "intro";
  el.innerHTML = `<div class="intro-t">${esc(opts.title)}<small>${esc(opts.sub || "")}</small></div><div class="intro-p">${opts.names.map((nm, p) => `<div class="ip" style="--i:${p}"><div class="avatar">${faceSvg(opts.faces?.[p] || nm)}</div><b>${esc(nm)}</b><small>${p === ME ? "Du" : (isPartner(p) ? "Partner · " : "") + (opts.levels[p] ? "Bot · " + esc(levelName(opts.levels[p])) : "online")}</small></div>`).join("")}</div><div class="intro-go">Los geht's!</div>`;
  tbl.appendChild(el);
  await Promise.race([new Promise(r => setTimeout(r, fx.pace(played++ ? 900 : 1500))), new Promise(r => { el.onclick = r; })]);
  el.classList.add("out");
  await new Promise(r => setTimeout(r, 260));
  el.remove();
}
// Karte ist auf der Ablage gelandet: Ring in Kartenfarbe, Ablage federt kurz
// Aufprall auf der Ablage: Funken und Druckwelle (kein Beben des ganzen Tischs – das wirkte wie Ruckeln)
export function landFx(id, i = 0, sn = null) {
  if (!T) return;                                                 // Tisch wurde während des Flugs geschlossen
  const D = $("#discard"), c = T.s.cards[id];
  const col = isWild(c) ? "#ffffff" : (PAL[c.c] || PAL[0]).b, action = c.k !== "n", plus = drawValue(c), total = plus ? (sn?.stack || 0) + plus : 0;
  // Aktionskarten: ein paar Funken; Druckwelle über den Tisch nur bei Ziehkarten (+2/+4) – weniger Effekte, flüssiger
  if (action) fx.burst(fx.rectOf(D), col, 8, 1.3 + Math.min(.6, total * .05));
  if (T.gl) { T.gl.ripple(col, { ...discPose(id), i }); if (plus) T.gl.shock(col, { size: Math.min(12, 6 + total) }); return; }
  fx.ring(col, fx.rectOf(D), { flat: true, size: action ? 2.8 : 1.9 });
  if (action) fx.wave(col, fx.rectOf(D));
  fx.pulse(D, action ? 1.14 : 1.07);
}
// Mischen mit Ton im Takt: Stapel teilt sich (Schieben), dann raschelt jede Karte genau, wenn sie einfällt
export function shuffleFx(ms) {
  const P = $("#drawpile");
  if (T.gl) return T.gl.shuffle(fx.dur(ms), { onSplit: () => snd("shuffle"), onTick: () => snd("tick") });
  snd("shuffle"); for (let i = 0; i < 12; i++) setTimeout(() => T && snd("tick"), fx.dur(ms * (.3 + i * .03)));   // flach: Hälften fallen ab ~30 % zurück
  return fx.riffle(P, ms);
}
// Richtungswechsel: Ring dreht eine schnelle Extrarunde in die neue Richtung (3D in der Szene, flach als CSS-Drehung)
function spinDir(sn) {
  if (T.gl) return T.gl.whirl(fx.dur(950));
  const dir = $(".dirring");
  if (dir && !matchMedia("(prefers-reduced-motion: reduce)").matches) dir.animate([{ opacity: 0.45, rotate: "0deg" }, { opacity: 1, offset: .3 }, { opacity: 0.45, rotate: `${sn.dir < 0 ? -360 : 360}deg` }], { duration: fx.dur(950), easing: "cubic-bezier(.2,.7,.3,1)" });
}
// Wo die Karten eines Mitspielers wirklich liegen (nicht: mitten auf seinem Gesicht): 3D-Fächer bzw. sichtbarer Fächer im Bild
function handSpot(p, k = .5) {
  if (T.gl && !isPartner(p)) { const q = T.gl.fanPoint(seatPos(p)); if (q) return cardRectAt(new DOMRect(q.x - 1, q.y - 1, 2, 2), k); }
  const f = $(`.seat[data-seat="${p}"] .fan`), r = fx.rectOf(f?.children[f.childElementCount >> 1] || f); return cardRectAt(r && r.width && (!T.gl || isPartner(p)) ? r : seatRect(p), k);
}
// Platz einer Karte im sichtbaren Fächer: Rechteck ohne die Drehung, dazu der Winkel
const slotOf = el => { const r = fx.rectOf(el), w = el.offsetWidth, h = el.offsetHeight; return r && w ? Object.assign(fx.centerRect(r, w, h), { rot: el.rotDeg || 0 }) : null; };
const fanCard = (p, id) => document.querySelector(`.seat[data-seat="${p}"] .fan [data-id="${id}"]`);
export async function animate(e) {
  const t0 = T;                                                    // anderer Tisch inzwischen (zurück und neu begonnen): nicht weitermachen
  window.__fkEv = e.e;                                             // für Ruckel-Messungen (tools/lagtest.mjs): welches Ereignis läuft
  const sn = e.snap, D = $("#discard"), P = $("#drawpile");
  const dr = () => fx.rectOf(D), pr = () => T?.gl ? T.gl.drawRect() : fx.rectOf(P.querySelector(".c"));   // 3D: Karte startet in Stapelgröße
  const handTarget = () => { const r = fx.rectOf($("#hand")); return r && cardRectAt(new DOMRect(r.left + r.width / 2 - 1, r.top + r.height / 2 - 1, 2, 2), 1.22); };
  const target = p => p === ME ? handTarget() : handSpot(p);
  // 3D-Tisch noch im Aufbau (z. B. gleich nach dem Fortsetzen): kurz warten, sonst liefe der Zug am flachen Tisch
  // und die fertige Szene zeigte danach den Stand von vorher (Austeilen wartet selbst, erst nach der Startanzeige)
  if (e.e !== "deal" && T.glP && !T.gl) { await Promise.race([T.glP, new Promise(r => setTimeout(r, 4000))]); if (T !== t0) return; }
  switch (e.e) {
    case "deal": {
      T.dealing = true;                                             // Zwischenstand nennt Sitz 0 als „dran“ – das bist du: nicht leuchten lassen
      const empty = { ...sn, hands: sn.hands.map(() => []), top: [] };
      renderSnap(empty);
      await intro(); if (T !== t0) return;
      // 3D-Tisch noch im Aufbau: kurz darauf warten, damit Mischen und Austeilen schon in der Szene laufen
      if (T.glP && !T.gl) await Promise.race([T.glP, new Promise(r => setTimeout(r, 5000))]);
      if (T !== t0) return;
      await shuffleFx(700); if (T !== t0) return; if (played < 2) { await shuffleFx(560); if (T !== t0) return; } snd("square");
      if (T !== t0) return;
      const per = sn.hands[0].length, jobs = [], S = T.gl, got = Array(T.n).fill(0);
      // 3D-Tisch: eigene Hand schon auslegen, aber unsichtbar – jede Karte fliegt genau auf ihren Platz und erscheint dort
      // Offene Partnerkarten (und am flachen Tisch jeder Fächer): schon ausgelegt, aber unsichtbar – jede Karte fliegt genau an ihren Platz
      const open = [...Array(T.n).keys()].filter(p => p !== ME && (isPartner(p) || !S));
      renderSnap({ ...empty, hands: empty.hands.map((h, i) => open.includes(i) || i === ME ? sn.hands[i] : h) });
      T.handEls.forEach(el => { el.style.visibility = "hidden"; });
      for (const p of open) document.querySelectorAll(`.seat[data-seat="${p}"] .fan i`).forEach(c => { c.style.visibility = "hidden"; });
      // Kartenzahlen zählen beim Austeilen mit
      const dealt = Array(T.n).fill(0), cntEl = p => p === ME ? $("#meinfo .cnt") : $(`.seat[data-seat="${p}"] .cnt`), count = p => { const c = T && cntEl(p); if (c) c.textContent = ++dealt[p]; };
      for (let p = 0; p < T.n; p++) { const c = cntEl(p); if (c) c.textContent = "0"; }
      T.ready = true;
      let pile = sn.drawN + per * T.n; if (S) { S.setDraw(pile); T.glDraw = pile; }
      for (let r = 0; r < per; r++) for (let i = 0; i < T.n; i++) {
        const p = (e.first + i) % T.n, k = r * T.n + i;
        setTimeout(() => T && snd("deal"), fx.dur(k * 34 + 290));   // jede Karte gleitet hörbar an, wenn sie ankommt
        // 3D-Tisch: Bot-Karten fliegen in der Szene in den Fächer, der dabei Karte für Karte wächst; der Stapel wird kleiner
        if (S && p !== ME && T.glSeat[p] !== undefined && !isPartner(p)) {
          const pos = seatPos(p);
          jobs.push(fx.wait(k * 34).then(() => { if (T?.gl !== S) return;
            pile--; if (k % 4 === 3) { S.setDraw(pile); T.glDraw = pile; }
            return S.dealTo(pos, fx.dur(420)).then(() => { if (T?.gl !== S) return; count(p); const show = Math.min(++got[p], 12); if (T.glSeat[p] !== show) { T.glSeat[p] = show; S.setSeat(pos, T.glAngle[pos] ?? 0, show); } }); }));
          continue;
        }
        if (S) jobs.push(fx.wait(k * 34).then(() => { pile--; if (k % 4 === 3 && T?.gl === S) { S.setDraw(pile); T.glDraw = pile; } }));
        // eigene Karten: fliegen in der Szene vom Stapel zur Hand und drehen sich dabei um
        if (p === ME) { const id = sn.hands[ME][r], el = T.handEls.get(id), down = () => { count(ME); dropIn(el, DROP); }, spot = () => el ? above(fx.rectOf(el), DROP) : handTarget();
          if (!S) { jobs.push(fx.wait(k * 34).then(() => T === t0 && fx.fly(BACK_SVG, pr(), spot(), { ms: 420, arc: -60, rot0: ((k * 47) % 70) - 35, flipTo: faceHtml(id) }).then(down))); continue; }
          jobs.push(fx.wait(k * 34).then(() => T?.gl === S && S.fly({ pile: true }, { rect: spot() }, T.s.cards[id], fx.dur(420), { onLand: down }))); continue; }
        // offene Partnerkarte (3D) bzw. Fächer am flachen Tisch: auf den eigenen Platz, dort erscheint sie
        const mate = isPartner(p), id = sn.hands[p][r], kids = mate ? null : $(`.seat[data-seat="${p}"] .fan`)?.children;
        const el = mate ? fanCard(p, id) : kids?.[Math.min(r, kids.length - 1)], show = () => { count(p); if (el) el.style.visibility = ""; };
        jobs.push(fx.wait(k * 34).then(() => { if (T !== t0) return; const to = (mate && el && slotOf(el)) || target(p);
          return (S && T.gl === S ? S.fly({ pile: true }, { rect: to, rot: to.rot || 0 }, T.s.cards[id], fx.dur(420), { onLand: show })
            : fx.fly(BACK_SVG, pr(), to, { ms: 420, arc: -50, rot0: ((k * 47) % 70) - 35, rot: to.rot || 0, flipTo: mate ? faceHtml(id) : null }).then(show)); }));
      }
      await Promise.all(jobs);
      if (T === t0) { T.handEls.forEach(el => { el.style.visibility = ""; }); document.querySelectorAll(".seat .fan i").forEach(c => { c.style.visibility = ""; }); }
      if (T && T.s.cfg.rules?.draft) { T.dealing = false; syncLink(); }   // Startauswahl: gleich geht's mit dem Angebot los
      break;
    }
    case "start":
      if (T.gl) await T.gl.fly({ pile: true }, { disc: { ...discPose(e.card), i: Math.max(0, sn.top.lastIndexOf(e.card)) } }, T.s.cards[e.card], fx.dur(460), { keep: true });
      else await fx.fly(BACK_SVG, pr(), discTarget(e.card), { ms: 420, rot: discPose(e.card).rot, flipTo: faceHtml(e.card), lay: fx.TILT });
      snd("card", cardSub(e.card)); if (T) { T.dealing = false; T.clockOn = !!T.cfg.matchTime; syncLink(); } break;
    case "play": case "jump": {
      // „jump“ meldet nur das Reinwerfen (ohne Karte) – Flug und Klang kommen mit dem folgenden „play“
      if (e.e === "jump") { fx.bubble("Reingeworfen!", seatRect(e.p), "gold"); break; }
      T.discFrom.set(e.id, e.p === ME ? 180 : SEAT_DEG[seatPos(e.p)] ?? 0);
      const el = e.p === ME ? T.handEls.get(e.id) : null, S = T.gl, at = Math.max(0, sn.top.lastIndexOf(e.id));
      // Partner (offene Karten): die Karte startet genau dort in seinem Fächer, offen, und verschwindet dort beim Abflug
      const pel = !el && isPartner(e.p) ? document.querySelector(`.seat[data-seat="${e.p}"] .fan [data-id="${e.id}"]`) : null;
      const from = el ? fx.rectOf(el) : pel ? slotOf(pel) : handSpot(e.p);
      const leave = () => pel && pel.animate([{ opacity: 1 }, { opacity: 0 }], { duration: fx.dur(110), fill: "forwards" }).finished.then(() => pel.remove(), () => pel.remove());
      if (el && !S) el.style.visibility = "hidden";
      // letzte Karte der Hand: holt hoch aus, fliegt langsamer und schlägt mit voller Wucht ein
      const last = !sn.hands[e.p].length, heavy = last ? 1 : drawValue(T.s.cards[e.id]) >= 4 ? .7 : 0;
      const ms = (el ? 330 : 370) * (last ? 1.6 : heavy ? 1.35 : 1);   // schwere Karten: holen aus, hängen kurz, fallen dann
      // Ton und Aufprall dann, wenn die Karte sichtbar aufsetzt – nicht erst, wenn der Flug ganz ausgeglitten ist
      let landed = false; const impact = () => { if (landed || !T) return; landed = true; if (last) slam(e.id, at, e.p); else { snd("card", cardSub(e.id, e.p)); landFx(e.id, at, sn); } };
      if (S) {
        // 3D-Tisch: die Karte fliegt in der Szene aus der Hand bzw. dem Fächer genau an ihren späteren Platz auf der Ablage
        const fan = e.p !== ME && T.glSeat[e.p] > 0, pos = seatPos(e.p);
        if (fan) { const show = Math.min(sn.hands[e.p].length, 12); T.glSeat[e.p] = show; S.setSeat(pos, T.glAngle[pos] ?? 0, show); }
        let src = from; if (el) { await liftOut(el); if (T !== t0) return; src = fx.rectOf(el); }
        await S.fly(el ? { rect: src } : fan ? { seat: pos } : pel ? { rect: from, rot: from.rot } : { rect: from, back: true }, { disc: { ...discPose(e.id), i: at } }, T.s.cards[e.id], fx.dur(ms), { keep: true, lift: last ? (el ? 1.15 : 1.6) : 1, heavy, onHit: impact, onStart: () => { fadeOut(el); leave(); } });
      }
      // eigene Karte: kommt groß zur Kamera und klappt dann flach auf den Stapel
      else { setTimeout(impact, fx.dur(ms * .72));                   // flacher Tisch: Karte setzt bei gut 70 % der Flugzeit auf
        if (el || pel) { leave(); await fx.fly(faceHtml(e.id), from, discTarget(e.id), { ms, rot: discPose(e.id).rot, arc: last ? -110 : -46, pop: last ? 1.6 : 1.35, lay: fx.TILT }); }
        else await fx.fly(BACK_SVG, from, discTarget(e.id), { ms, rot: discPose(e.id).rot, rot0: -30, arc: last ? -120 : -60, flipTo: faceHtml(e.id), pop: last ? 1.5 : 1.25, lay: fx.TILT }); }
      if (T !== t0) return;
      impact(); if (last) await fx.wait(220);
      break;
    }
    case "clear": {
      e.ids.forEach(id => T.discFrom.set(id, e.p === ME ? 180 : SEAT_DEG[seatPos(e.p)] ?? 0));
      // Karten fliegen einzeln (im 3D-Tisch in der Szene, aus Hand bzw. Fächer) auf die Ablage, jede mit Ton beim Aufsetzen
      const S = T.gl, ids = e.ids.slice(0, 10), at = Math.max(0, sn.top.length - 1), pos = seatPos(e.p);
      const src = handSpot(e.p), fan = S && e.p !== ME && T.glSeat[e.p] > 0, els = ids.map(id => e.p === ME ? T.handEls.get(id) : isPartner(e.p) ? fanCard(e.p, id) : null);
      await Promise.all(ids.map((id, i) => fx.wait(i * 90).then(() => {
        if (T !== t0) return; const el = els[i], from = el ? (e.p === ME ? fx.rectOf(el) : slotOf(el)) : src, hide = () => { if (el) el.style.visibility = "hidden"; };
        if (S && T.gl === S) return S.fly(el ? { rect: from, rot: from.rot || 0 } : fan ? { seat: pos } : { rect: from, back: true }, { disc: { ...discPose(id), i: at } }, T.s.cards[id], fx.dur(340), { onStart: hide, onHit: () => T && snd("card", cardSub(id, e.p)) });
        hide(); setTimeout(() => T && snd("card", cardSub(id, e.p)), fx.dur(340 * .72));
        return fx.fly(faceHtml(id), from, discTarget(id), { ms: 340, rot: discPose(id).rot, lay: fx.TILT });
      })));
      if (T !== t0) return;
      renderSnap(sn);
      fx.bubble(`${e.ids.length} Karte${e.ids.length > 1 ? "n" : ""} weg!`, dr(), "green");
      break;
    }
    case "draw": {
      const ids = e.ids.slice(0, 8), to = target(e.p);
      if (!ids.length) break;
      // Zieh-Stapel aufgenommen: eigene Stufenklänge (+2 … +12) auch hier – eingebaut bleibt es beim Ziehen-Klang
      if (e.why === "stack") snd("hit", { p: e.p, n: e.ids.length, sub: [hitStep(e.ids.length), e.p === ME ? "me" : null], quiet: true });
      ids.forEach((_, i) => setTimeout(() => T && snd("draw", { sub: e.p === ME ? "me" : null }), fx.dur(i * 60)));   // jede gezogene Karte einzeln
      const S = T.gl, pos = seatPos(e.p);
      if (e.p === ME) {
        // eigene Hand: die Lücke öffnet sich, während die Karte fliegt (Karten rutschen genau so lange auseinander),
        // die Karte kommt knapp über ihrem Platz an und gleitet ohne Halt hinein – im 3D- wie im flachen Tisch
        const box = $("#hand"), FLY = 290, room = fx.dur(FLY + 60 * (ids.length - 1) + 60);
        box?.style.setProperty("--room", `${room}ms`); box?.classList.add("room");
        renderSnap(sn);
        const els = ids.map(id => T.handEls.get(id));
        els.forEach(el => el && (el.style.visibility = "hidden"));
        setTimeout(() => box?.classList.remove("room"), room + 40);
        try {
          await Promise.all(ids.map((id, i) => fx.wait(i * 60).then(() => {
            if (T !== t0) return; const el = els[i], r = el ? above(fx.rectOf(el), DROP) : to;
            if (S && T.gl === S) return S.fly({ pile: true }, { rect: r }, T.s.cards[id], fx.dur(FLY), { onLand: () => dropIn(el, DROP) });
            return fx.fly(BACK_SVG, pr(), r, { ms: FLY, arc: -25, flipTo: faceHtml(id) }).then(() => dropIn(el, DROP));
          })));
        } finally { els.forEach(el => el && (el.style.visibility = "")); }
      } else if (S && T.glSeat[e.p] !== undefined && !isPartner(e.p)) {
        // 3D-Tisch: in den Fächer, der mit jeder Karte wächst
        let shown = T.glSeat[e.p] ?? 0;
        await Promise.all(ids.map((id, i) => fx.wait(i * 60).then(() => T?.gl !== S ? null : S.dealTo(pos, fx.dur(280)).then(() => { if (T?.gl !== S || shown >= 12) return; T.glSeat[e.p] = ++shown; S.setSeat(pos, T.glAngle[pos] ?? 0, shown); }))));
      }
      else if (isPartner(e.p)) {
        // offene Hand des Partners: Lücke öffnen, jede Karte fliegt an ihren sortierten Platz
        renderSnap(sn);
        const els = ids.map(id => fanCard(e.p, id)); els.forEach(el => el && (el.style.visibility = "hidden"));
        try {
          await Promise.all(ids.map((id, i) => fx.wait(i * 60).then(() => {
            if (T !== t0) return; const el = els[i], r = (el && slotOf(el)) || to, show = () => { if (el) el.style.visibility = ""; };
            if (S && T.gl === S) return S.fly({ pile: true }, { rect: r, rot: r.rot || 0 }, T.s.cards[id], fx.dur(300), { onLand: show });
            return fx.fly(BACK_SVG, pr(), r, { ms: 300, arc: -25, rot: r.rot || 0, flipTo: faceHtml(id) }).then(show);
          })));
        } finally { els.forEach(el => el && (el.style.visibility = "")); }
      }
      else await Promise.all(ids.map((id, i) => fx.fly(BACK_SVG, pr(), to, { ms: 300, delay: i * 60, arc: -25 })));
      if (e.ids.length >= 3) fx.bubble("+" + e.ids.length, seatRect(e.p), "red");
      break;
    }
    case "color": {
      // +4 mit Richtungswechsel: Farbe und Richtung in EINEM Moment (vorher nacheinander – die Richtung kam spürbar zu spät)
      const rev = T.evNext?.e === "reverse" ? T.evNext : null;
      snd("color", { sub: String(e.color) });
      fx.stamp(`<div class="wheel" style="background:conic-gradient(${PAL.slice(0, 4).map((c, i) => `${c.b} ${i * 25}% ${(i + 1) * 25}%`).join(",")})">${rev ? ICON.rev : ""}</div><b>${COLOR_NAMES[e.color]}!</b>${rev ? "<b>Richtung!</b>" : ""}`, dr(), { color: PAL[e.color].b, size: rev ? 150 : 140, spin: 540, ms: 1100 });
      // (früher zusätzlich Riesenwelle, zwei Druckwellen, Randleuchten und 22 Funken – zusammen mit +4 viel zu viel)
      await fx.wait(300); if (T !== t0) return;
      if (rev) { T.revShown = rev; snd("reverse"); renderSnap(rev.snap); spinDir(rev.snap); } else renderSnap(sn);
      fx.pulse($(".colorring"), 1.12); fx.burst(dr(), PAL[e.color].b, 10, 1.5);
      await fx.wait(220); break;
    }
    case "reverse": {
      if (T.revShown === e) { T.revShown = null; break; }           // schon zusammen mit der Farbe gezeigt
      snd("reverse"); renderSnap(sn);                               // Pfeile klappen in die neue Richtung um
      // Ring dreht eine schnelle Extrarunde in die neue Richtung, Funken wirbeln um die Ablage
      const col = (PAL[sn.color] || PAL[0]).b;
      spinDir(sn);
      fx.stamp(ICON.rev + "<b>Richtung!</b>", dr(), { color: col, size: 150, spin: 360, ms: 1050 });
      fx.burst(dr(), col, 12, 2);
      await fx.wait(480); break;
    }
    case "skip": snd("skip", { p: e.p, sub: [e.n === 2 ? "2" : null, e.p === ME ? "me" : null] });
      // trifft sofort: Platz wird grau („gesperrt“), Zeichen springt direkt dort auf; trifft es dich, glühen die Bildränder rot
      block(e.p, 1400); react(e.p, "ouch", 1300); fx.stamp(ICON.skip + `<b>${e.n === 2 ? "2× Aussetzen" : "Aussetzen"}</b>`, seatRect(e.p), { cls: "red", size: 92, ms: 1300 });
      fx.ring("#ff4d5e", seatRect(e.p), { size: 2.4, ms: 560 }); if (e.p === ME) fx.edgeFlash("#ff3040", 700, .8);
      fx.shake(seatEl(e.p)); await fx.wait(520); break;
    case "hit": { snd("hit", { p: e.p, n: e.n, sub: [hitStep(e.n), e.p === ME ? "me" : null] });
      // Feuerball „+n“ fliegt zum Platz und schlägt dort ein: Tisch bebt (je mehr Karten, desto stärker), Funken, Ring
      const big = e.n >= 4;
      const k = Math.min(e.n, 5), pen = Array.from({ length: k }, (_, i) => `<i style="--r:${((i - (k - 1) / 2) * 14).toFixed(1)}deg">${BACK_SVG}</i>`).join("");
      fx.stamp(`<div class="pen">${pen}</div><span class="num">+${e.n}</span>`, dr(), { cls: "hot", size: big ? 200 : 170, to: seatRect(e.p), ms: 1000 });
      await fx.wait(620); if (T !== t0) return;
      fx.burst(seatRect(e.p), "#ff8a1a", big ? 12 : 9, big ? 1.8 : 1.5); fx.ring("#ffb52e", seatRect(e.p), { size: big ? 3 : 2.4, ms: 560 });
      if (e.p === ME) fx.edgeFlash("#ff4a1a", big ? 900 : 700, big ? 1 : .75);
      fx.shake(seatEl(e.p)); react(e.p, "ouch", big ? 2200 : 1500); if (big) botSay(e.p, BOT_SAY.hit); break; }
    case "stack": renderSnap(sn); snd("hit", { sub: "stack" }); fx.pulse($("#stackbadge"), 1.3); await fx.wait(200); break;
    case "trick": snd("trick", { p: e.p }); fx.bubble(`Falle! +${e.extra}`, seatRect(e.p), "red"); await fx.wait(300); break;
    case "trickset": fx.bubble("Falle gestellt", dr(), "gold"); await fx.wait(250); break;
    case "fuse": fx.bubble("Zündschnur brennt", dr(), "gold"); await fx.wait(250); break;
    case "pop": snd("boom", { p: e.p, sub: "pop" }); fx.shake(seatEl(e.p)); react(e.p, "ouch", 2000); fx.burst(seatRect(e.p), "#ff6b3d", 18, 1.6); fx.bubble(`Bumm! +${2 * e.n}`, seatRect(e.p), "red", 1300); await fx.wait(450); break;
    case "countdown": renderSnap(sn); break;
    case "forced": fx.bubble("Countdown: alle ziehen", dr(), "red"); await fx.wait(400); break;
    case "out": snd("out", { p: e.p }); renderSnap(sn); fx.bubble("Raus!", seatRect(e.p), "red", 1400); react(e.p, "ouch", 2400); await fx.wait(500); break;
    case "bonus": snd("bonus", { p: e.p }); fx.bubble("Nochmal dran!", seatRect(e.p), "gold"); await fx.wait(350); break;
    case "punch": snd("hit", { sub: "punch" }); fx.bubble("Konter!", seatRect(e.p), "gold"); await fx.wait(300); break;
    case "swap": case "rotate": case "give": {
      const pairs = e.e === "swap" ? [[e.a, e.b], [e.b, e.a]] : e.e === "give" ? e.given.slice(0, 8).map(g => [e.p, g.to]) : [...Array(T.n).keys()].filter(q => !sn.out[q]).map(q => [q, (q + e.dir + T.n) % T.n]);
      snd("swap", { sub: e.e });
      fx.bubble(e.e === "swap" ? "Handtausch!" : e.e === "give" ? "Karten verteilt" : "Alle Hände weiter!", dr(), "gold");
      // ein kleiner Packen je Richtung, von Fächer zu Fächer (nicht von Gesicht zu Gesicht); beim Verteilen einzelne Karten
      const m = e.e === "give" ? 1 : 3, spot = p => p === ME ? handTarget() : handSpot(p, .62);
      await Promise.all(pairs.flatMap(([a, b], i) => Array.from({ length: m }, (_, j) => fx.fly(BACK_SVG, spot(a), spot(b), { ms: 480, delay: (e.e === "give" ? i * 60 : 0) + j * 70, rot0: (j - 1) * 8, rot: (j - 1) * 8, arc: i % 2 ? -70 : -30 }))));
      break;
    }
    case "caught": snd("caught", { p: e.p, sub: e.p === ME ? "me" : null }); fx.burst(seatRect(e.p), "#ff5a6a", 12); fx.bubble("Erwischt! +2", seatRect(e.p), "red", 1300); react(e.p, "ouch"); fx.shake(seatEl(e.p)); await fx.wait(350);
      if (e.p === ME) botSay(e.by, BOT_SAY.catcher, 0.5); else botSay(e.p, BOT_SAY.caught, 0.4); break;
    case "called": case "call": react(e.p, "joy", 1400); if (e.p !== ME) callFx(e.p); await fx.wait(e.p !== ME ? 450 : 250); break;
    case "challenge": await challengeShow(e); if (e.ok) botSay(e.off, BOT_SAY.challenged, 0.4); break;
    case "offer": renderSnap(sn); break;
    case "timeout": if (e.p === ME && !e.auto) fx.bubble("Zeit! Automatischer Zug", seatRect(ME), "gold"); break;   // ab dem zweiten in Folge: Auto-Play-Leiste
    case "pick": {
      const el = $(`#offer .c[data-id="${e.id}"]`);
      const from = fx.rectOf(el);
      if (el) el.style.visibility = "hidden";
      await fx.fly(e.p === ME ? faceHtml(e.id) : BACK_SVG, from, target(e.p), { ms: 320 });
      break;
    }
    case "reshuffle":
      // 3D: Haufen wandert zum Stapel, Stapel ist wieder voll, dann wird gemischt
      if (T.gl) { snd("shuffle"); await T.gl.gather(fx.dur(700)); if (T !== t0) return; T.gl.setDraw(e.n); T.glDraw = e.n; T.glTop = null; }
      fx.bubble("Neu gemischt", pr(), "", 900); await shuffleFx(700); snd("square"); break;
    case "end": renderSnap(sn); toggleEmotes(false); if (e.ranking[0] >= 0) react(e.ranking[0], "joy", 6000); if (e.ranking[0] !== ME) botSay(e.ranking[0], BOT_SAY.win, 0.5); await reveal(e, sn); break;
  }
  // Zieh-Druck hält vom Legen der +-Karte bis zum Treffer (Farbwahl, Stapeln und Zugwechsel dazwischen lassen ihn stehen)
  renderSnap(sn);
  if (e.e === "offer" || e.e === "pickturn" || e.e === "pick") renderOffer();
  if (e.e === "start" || e.e === "end") { const o = $("#offer"); if (o) o.innerHTML = ""; }
}

// Partie-Ende: alle Hände aufdecken und Handpunkte zeigen (bei Zeitablauf entscheiden sie über die Plätze)
// Bildschirm-Rechtecke der aufgedeckten Karten eines Mitspielers. Jede Hand bekommt eine freie Zone neben ihrem Besitzer:
// oben rechts neben dem Bild (dort stand der Fächer), links/rechts unter dem Ziehstapel zwischen Platz und Ablage –
// so bleiben Ablage, Ziehstapel, Namen und die eigene Hand frei. Viele Karten: mehrere überlappende Reihen statt unlesbar eng.
export function spreadRects(p, n) {
  const vw = innerWidth, vh = innerHeight, R = e => e?.getBoundingClientRect();
  const cards = [...document.querySelectorAll("#hand .c")].map(c => R(c).top).filter(Number.isFinite);
  const low = Math.min(vh - 8, cards.length ? Math.min(...cards) : vh, R($("#bigcall"))?.top || vh) - 10;   // darunter: eigene Hand, Ruf-Knopf
  const seat = $(`.seat[data-seat="${p}"]`), pos = seatPos(p), r = R(seat), av = R(seat.querySelector(".avatar") || seat);
  const disc = R($("#discard")), under = Math.max(R($("#drawpile"))?.bottom || 0, R($("#drawpile .n"))?.bottom || 0) + 8, pad = disc.width * .35;
  let x0, x1, y0, y1;
  if (pos === "left") { x0 = r.right + 8; x1 = disc.left - pad; y0 = under; y1 = low; }
  else if (pos === "right") { x0 = disc.right + pad; x1 = r.left - 8; y0 = under; y1 = low; }
  else { const rs = R($(".seat.pos-right .avatar")); x0 = Math.max(av.right, R(seat.querySelector(".cnt"))?.right || 0) + 10; x1 = Math.min(rs ? rs.left - 10 : vw - 80, x0 + vw * .34); y0 = Math.max(8, av.top); y1 = Math.max(y0 + 40, Math.min(under - 12, av.bottom + 20)); }
  const W = Math.max(40, x1 - x0), H = Math.max(34, y1 - y0);
  let ch, cw, step, per;
  for (let rows = 1; rows <= 4; rows++) {
    per = Math.ceil(n / rows); ch = Math.min(vh * .18, vw * .1, 80, H / (1 + .5 * (rows - 1))); cw = ch * 144 / 224;
    step = per > 1 ? Math.min(cw * .56, (W - cw) / (per - 1)) : 0;
    if (per < 2 || step >= cw * .3) break;
  }
  const w = cw + step * (Math.min(per, n) - 1), x = pos === "right" ? x1 - w : x0;
  return Array.from({ length: n }, (_, i) => new DOMRect(x + (i % per) * step, y0 + Math.floor(i / per) * ch * .5, cw, ch));
}
export async function reveal(e, sn) {
  const t0 = T;                                                    // anderer Tisch inzwischen (zurück und neu begonnen): nicht weitermachen
  const tbl = $(".table"); if (!tbl || e.reason === "resign") return;
  // Tippen überspringt den Rest jederzeit. Kurz gesperrt, damit der Tipp auf die letzte Karte (Doppeltipp) nicht gleich alles abbricht
  let skipped = false, skip; const tapped = new Promise(r => { skip = () => { skipped = true; r(); }; });
  const arm = setTimeout(() => tbl.addEventListener("click", skip, { once: true }), 350);
  const wait = ms => Promise.race([fx.wait(ms), tapped]), off = () => skipped || T !== t0;
  try {
    $("#autoplay").hidden = true; $("#timer").hidden = true; $("#mypts").hidden = true;
    if (e.reason === "deck") { snd("boom", { sub: "deck" }); fx.stamp(`<b>Stapel leer!</b>`, fx.rectOf($("#discard")), { cls: "red", size: 150, ms: 1300 }); await wait(550); if (off()) return; }
    if (e.reason === "time") { snd("boom", { sub: "time" }); fx.stamp(`<span class="num">0:00</span><b>Zeit!</b>`, fx.rectOf($("#discard")), { cls: "red", size: 150, ms: 1300 }); await wait(550); if (off()) return; }
    // 3D-Tisch noch im Aufbau (Partie endet gleich nach dem Fortsetzen): kurz warten, damit die Hände in der Szene aufgedeckt werden
    if (T.glP && !T.gl) { await Promise.race([T.glP, tapped, new Promise(r => setTimeout(r, 1500))]); if (off()) return; syncGl(sn); }
    // Letzte Karte liegt: der Sieger leuchtet auf (im 3D-Tisch blitzt die ganze Szene kurz hell)
    const S = T.gl, w = e.winner;
    if (w >= 0) {
      const r = seatRect(w);
      if (w === ME) snd("win"); if (!T.slammed) S?.flash();
      fx.stamp(`<b>${w === ME ? "Gewonnen!" : "Fertig!"}</b>`, r, { cls: "gold", size: 120, ms: 1100 }); fx.burst(r, "#ffc23d", 18, 1.3); fx.pulse(seatEl(w), 1.15);
      await wait(350); if (off()) return;
    }
    // Danach decken alle fast gleichzeitig auf (3D: Karten fliegen aus dem Fächer vor den Spieler), Platz und Punkte zählen hoch
    // und die Chips fliegen. Früher lief das Platz für Platz nacheinander – bis zum Ergebnis vergingen rund 7 Sekunden.
    const order = [...Array(T.n).keys()].map(i => (Math.max(0, w) + i) % T.n), spreads = [];
    for (const p of order) {
      const seat = p === ME ? $("#meinfo") : $(`.seat[data-seat="${p}"]`); if (!seat) continue;
      let laid = false;
      // Platz und Punkte: bei Bots anstelle des Bot-Schilds (bleibt so immer im Bild), bei dir über dem eigenen Bild.
      // Schon jetzt einsetzen (noch unsichtbar), damit die aufgedeckte Reihe unter Punkte und Chip-Betrag passt
      const rank = e.ranking.indexOf(p);
      const b = p === ME ? document.createElement("div") : seat.querySelector(".badge");
      b.className = (p === ME ? "pts" : "badge pts") + (rank === 0 ? " best" : ""); b.innerHTML = `<b>${rank + 1}.</b> <span>0</span> Pkt`;
      b.style.visibility = "hidden"; if (p === ME) seat.appendChild(b);
      if (p !== ME && !sn.out[p] && sn.hands[p].length) {
        const ids = sortHand(sn.hands[p]), fan = seat.querySelector(".fan"), pos = seatPos(p);
        seat.classList.add("revealed");
        if (S && T.glSeat[p] > 0 && !isPartner(p)) {
          seat.classList.add("laid"); laid = true;
          // höchstens 0,4 s für den ganzen Fächer, auch bei sehr vielen Karten
          spreads.push(S.spread(pos, ids.map(id => T.s.cards[id]), spreadRects(p, ids.length), { ms: fx.dur(380), gap: fx.dur(Math.min(45, 400 / ids.length)), onStart: () => { T.glSeat[p] = 0; S.setSeat(pos, T.glAngle[pos] ?? 0, 0); } }));
          snd("deal");
        } else [...fan.children].forEach((c, i) => { if (ids[i] != null && c.dataset.id !== String(ids[i])) { c.dataset.id = ids[i]; c.innerHTML = faceHtml(ids[i]); fx.popIn(c); } });
        fan.setAttribute("role", "img"); fan.setAttribute("aria-label", `Karten von ${T.opts.names[p]}: ` + ids.map(id => cardLabel(T.s.cards[id])).join(", "));
      }
      b.style.visibility = ""; fx.popIn(b); fx.countUp(b.querySelector("span"), 0, e.points[p], 600);
      await wait(laid ? 110 : 60); if (off()) return;
    }
    chipRain(e);
    await Promise.race([Promise.all(spreads), tapped]); if (off()) return;
    syncGl(sn);
    // Zeit zum Anschauen: ohne Sieger entscheiden die Punkte, dann etwas länger
    await Promise.race([new Promise(r => setTimeout(r, fx.pace(w >= 0 ? 1100 : 1700))), tapped]);
  } finally { clearTimeout(arm); tbl.removeEventListener("click", skip); }
}
// Chips fliegen von jedem anderen Platz zum Sieger (Menge nach Handpunkten) und stapeln sich dort
// Chips fliegen genau so, wie abgerechnet wird: von jedem, der zahlt, anteilig zu jedem, der bekommt
// (am Vierertisch auch zu Platz 2); an jedem Platz steht danach der Betrag. Ohne Einsatz fliegen keine Chips.
export async function chipRain(e) {
  const t0 = T;                                                    // anderer Tisch inzwischen (zurück und neu begonnen): nicht weitermachen
  let st = null; try { st = T.opts.payout?.(full()); } catch { st = null; }
  const g = st?.gain, shown = st?.delta;                          // Beträge wie auf der Ergebnisseite (nach Tischgebühr)
  if (!g || !shown?.some(x => x)) return;
  await fx.wait(150); if (T !== t0) return;
  if (!g.some(x => x)) { shown.forEach((v, p) => v && chipDelta(p, v)); return; }
  const payers = g.map((v, p) => v < 0 ? p : -1).filter(p => p >= 0), takers = g.map((v, p) => v > 0 ? p : -1).filter(p => p >= 0);
  const big = Math.max(...g.map(Math.abs)), got = takers.map(() => 0), want = takers.map(p => g[p]);
  shown.forEach((v, p) => { if (v && g[p] <= 0) chipDelta(p, v); });
  const jobs = []; let k = 0, last = 0;
  for (const p of payers) {
    const from = seatRect(p); if (!from) continue;
    const m = Math.max(2, Math.min(5, Math.round(5 * -g[p] / big)));     // höchstens 5 Chips je Zahler (vorher 8) – schlanker
    for (let i = 0; i < m; i++, k++) {
      // nächster Chip an den, dessen Anteil am wenigsten erfüllt ist
      let j = 0; takers.forEach((_, x) => { if (got[x] / want[x] < got[j] / want[j]) j = x; }); got[j] += -g[p] / m;
      const to = seatRect(takers[j]); if (!to) continue;
      jobs.push(fx.chip(from, to, { delay: k * 40 + p * 20 }).then(() => { const t = performance.now(); if (t - last > 90) { last = t; snd("chip", { sub: "end" }); } }));
    }
  }
  await Promise.all(jobs); if (T !== t0) return;
  for (const p of takers) { fx.pulse(seatEl(p), 1.12); fx.burst(seatRect(p), "#ffc23d", 14, 1.1); chipDelta(p, shown[p]); }
}
// Betrag am Platz: steigt kurz auf und bleibt dann stehen
export function chipDelta(p, v) {
  const seat = p === ME ? $("#meinfo") : $(`.seat[data-seat="${p}"]`); if (!seat) return;
  const d = document.createElement("div"); d.className = "chipdelta " + (v >= 0 ? "pos" : "neg");
  d.innerHTML = `<i></i>${v >= 0 ? "+" : "−"}${fmt(Math.abs(v))}`;
  seat.appendChild(d); fx.popIn(d);
}

// Regeln dieser Partie als Text (für Info-Dialog)
export function rulesHtml(s) {
  const r = s.cfg.rules || {}, kinds = [...new Set(s.cards.map(c => c.k))].filter(k => k !== "n");
  const on = [r.stack ? "Stapeln (jede Zieh-Karte auf jede, +2 nur in passender Farbe)" : r.stack2 && "+2 auf +2 weitergeben", r.sevenZero && "0-7-Tausch", r.force && "Zwangsspiel", r.jumpIn && "Reinwerfen", r.draft && "Startauswahl", r.survival && "Überleben (ab 16 Karten raus, Countdown ab Zug 40)"].filter(Boolean);
  const mt = s.cfg.matchTime, clock = mt ? `<p>Partie-Uhr ${Math.floor(mt / 60)}:${String(mt % 60).padStart(2, "0")}: Ist die Zeit um, werden alle Hände aufgedeckt. Es gewinnt, wer die wenigsten Punkte hat (Zahl = Augenwert, farbige Aktion 20, schwarze Karte 50). In der letzten Minute ist die Zugzeit höchstens 6 s.</p>` : "";
  return `<h3>Regeln</h3><p>${on.length ? on.join(" · ") : "Klassische Regeln ohne Hausregeln."}</p>${clock}${s.cfg.teams ? "<p>Team: Die Karten deines Partners liegen offen. Das gilt für beide Teams – auch die Bots sehen die Karten ihres Partners.</p>" : ""}<p>${s.cards.length} Karten. „Letzte!“ rufen, sobald du nur noch eine Karte hast – sonst kann man dich 3 Sekunden lang erwischen (+2).</p>
  <h3>Sonderkarten</h3>${kinds.map(k => { const c = s.cards.find(x => x.k === k); return `<div class="cardrow"><div class="c">${cardSvg(c)}</div><div><b>${KIND_NAMES[k]}</b>${KIND_HELP[k] || ""}</div></div>`; }).join("")}`;
}
