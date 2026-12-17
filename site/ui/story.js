// Story „Fünf Asse“: Weltkarte, Gespräche vor und nach dem Tisch, Übergang von einer Welt in die nächste. Gespielt wird am normalen
// Pokertisch (ui/poker.js); Regeln und Texte stehen in engine/story.js.
import { WORLDS, STAGES, openTo, doneAll, worldDone, rewardOf, storyState, blindsOfStory } from "../engine/story.js";
import { PLACES, sitStory } from "../engine/pokerseat.js";
import { VARIANTS } from "../engine/poker.js";
import { castOf } from "../engine/pokercast.js";
import { P, esc, fmt, topbar, screen, save, bindGo } from "./shell.js";
import { gaunerSvg } from "./gauner.js";
import { pcard } from "./pokerart.js";
import { LOOKS, applyLook } from "./looks.js";
import { preloadRoom } from "./pokerroom.js";
import { play as snd } from "./sound.js";
import * as fx from "./fx.js";
import * as modal from "./modal.js";
import { go } from "./app.js";

const STAR = on => `<svg class="st-star ${on ? "on" : ""}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.600l2.900 6 6.600.9-4.800 4.600 1.200 6.500L12 17.500l-5.900 3.100 1.200-6.500L2.500 9.500l6.600-.9z"/></svg>`;
const stars = n => `<span class="st-stars" role="img" aria-label="${n} von 3 Sternen">${[1, 2, 3].map(i => STAR(i <= n)).join("")}</span>`;
export const goalHtml = x => { const { k, n } = x.goal; return k === "hands" ? `Überstehe ${n} Hände` : k === "chips" ? `Komm auf ${n} Chips` : k === "show" ? `Gewinne ${n} Hände beim Aufdecken` : k === "bluff" ? `Gewinne ${n} Hände ohne Aufdecken` : `${x.lead} muss pleitegehen`; };
// Kopfzeile am Tisch: Ziel und Stand
export function goalLine(s) { const x = STAGES[s.story.no], z = storyState(s), k = x.goal.k; return `<b>${goalHtml(x)}</b><small>${k === "beat" ? "" : `${Math.min(z.got, z.of)} / ${z.of} · `}Blinds ${fmt(blindsOfStory(s)[0])} / ${fmt(blindsOfStory(s)[1])}</small>`; }
const pic = (look, place) => `assets/poker/${look}/${place}.webp`, big = (look, place) => `assets/poker/${look}/${place}-${innerWidth >= innerHeight ? "quer" : "hoch"}.webp`;
const back = (look, place, cls = "") => `<img class="${cls}" src="${big(look, place)}" alt="" draggable="false" onerror="this.onerror=null;this.src='${pic(look, place)}'">`;

// ---------- Gespräch ----------
// steps: { who (Figur) | null (Erzähler), text, look, place, card (Ass 0–4) }. Tippen blättert weiter; wechselt die Optik, läuft die neue Welt
// wie Farbe ins Bild (nur ein wachsender Kreis über dem stehenden Bild).
export function scene(steps) {
  return new Promise(res => {
    const el = document.createElement("div"); let i = -1, look = null, place = null, lock = false; el.className = "pk st-scene"; el.tabIndex = 0; el.setAttribute("role", "dialog"); el.setAttribute("aria-live", "polite");
    el.innerHTML = `<div class="st-bg"></div><div class="st-card" hidden></div><div class="st-talk"><span class="avatar" hidden></span><div class="st-box"><b translate="no"></b><p></p></div><button class="btn gold" data-n>Weiter</button></div><button class="btn ghost small st-skip" data-skip>Überspringen</button>`;
    document.body.append(el); const q = s => el.querySelector(s), bg = q(".st-bg"), end = () => { removeEventListener("keydown", key); removeEventListener("hashchange", quit); el.remove(); }, quit = () => { end(); res(false); };
    const next = async () => {
      if (lock) return; const s = steps[++i]; if (!s) { end(); return res(true); }
      if (s.look !== look || s.place !== place) { const first = look == null, wipe = !first && s.look !== look && !fx.reduced(); applyLook(s.look); bg.insertAdjacentHTML("beforeend", back(s.look, s.place)); const im = bg.lastElementChild, old = [...bg.children].slice(0, -1);
        lock = true; await im.decode().catch(() => { }); if (!el.isConnected) return; el.className = `pk st-scene look-${s.look}`;
        if (wipe) { q(".st-talk").classList.add("off"); snd("pkwin"); await im.animate([{ clipPath: "circle(0% at 50% 62%)" }, { clipPath: "circle(120% at 50% 62%)" }], { duration: 1700, easing: "cubic-bezier(.5,0,.3,1)" }).finished.catch(() => { }); q(".st-talk").classList.remove("off"); }
        old.forEach(o => o.remove()); lock = false; look = s.look; place = s.place; }
      const av = q(".avatar"), nm = q(".st-box b"); av.hidden = nm.hidden = !s.who; if (s.who) { av.innerHTML = gaunerSvg(s.who); nm.textContent = s.who; } q(".st-box").classList.toggle("tell", !s.who); q(".st-box p").textContent = s.text;
      const c = q(".st-card"); c.hidden = s.card == null; if (s.card != null) { c.innerHTML = aceHtml(s.card); snd("pkflip"); if (!fx.reduced()) c.firstElementChild.animate([{ transform: "translateY(40%) rotateY(180deg) scale(.5)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 620, easing: "cubic-bezier(.2,.8,.3,1.1)" }); }
      else snd("click");
      if (!fx.reduced()) q(".st-talk").animate([{ transform: "translateY(10px)", opacity: .2 }, { transform: "none", opacity: 1 }], { duration: 200, easing: "ease-out" });
    };
    const key = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); next(); } else if (e.key === "Escape") skip(); }, skip = () => { if (lock) return; end(); res(true); };
    addEventListener("keydown", key); addEventListener("hashchange", quit); el.onclick = e => { if (e.target.closest("[data-skip]")) return skip(); next(); }; next();
  });
}
// Ass zum Sammeln: die vier Farben, und das fünfte mit Stern
const aceHtml = n => n < 4 ? `<span>${pcard(48 + n)}</span>` : `<span class="st-five"><svg viewBox="0 0 64 90"><rect x="1" y="1" width="62" height="88" rx="7" fill="#fff6dc" stroke="#d4a028" stroke-width="2"/><text x="6" y="22" font-family="Fredoka, system-ui, sans-serif" font-size="20" font-weight="700" fill="#8a1230">A</text><path transform="translate(8 26) scale(2)" d="M12 2.600l2.900 6 6.600.9-4.800 4.600 1.200 6.500L12 17.500l-5.900 3.100 1.200-6.500L2.500 9.500l6.600-.9z" fill="#d4a028" stroke="#8a5a10" stroke-width=".8"/></svg></span>`;

// ---------- Ablauf ----------
async function start(no) {
  const x = STAGES[no], w = WORLDS[x.w], o = P.poker.seat; if (o?.m || o && !o.story) { fx.toast("Erst am offenen Pokertisch aufstehen."); return; }
  preloadRoom(x.place, w.look); const at = { look: w.look, place: x.place }, tell = (a, extra = at) => a.map(text => ({ ...extra, text }));
  const fresh = P.story.seen <= x.w && x.i === 0;
  if (!await scene([...(fresh ? tell(w.intro) : []), { ...at, who: x.lead, text: x.say }])) return;
  if (fresh) P.story.seen = x.w + 1;
  if (sitStory(P, no)) { save(); go("pokertisch"); } else story();
}
let over = null;                                                        // gerade beendeter Tisch: wird beim Öffnen der Karte erzählt
export const tellEnd = r => { over = r; };
async function ending(r) {
  const x = STAGES[r.no], w = WORLDS[x.w], at = { look: w.look, place: x.place };
  if (!r.won) return result(r);
  const steps = [{ ...at, who: x.lead, text: x.win }];
  if (x.i === 2) { steps.push({ ...at, text: w.end[0], card: w.ace }); const n = WORLDS[x.w + 1]; if (r.first && n) steps.push({ look: n.look, place: x.place, text: n.intro[0] }); else for (const text of w.end.slice(1)) steps.push({ ...at, text }); if (r.first && n) P.story.seen = x.w + 2; save(); }
  if (await scene(steps)) result(r);
}
function result(r) {
  const x = STAGES[r.no], last = r.no === STAGES.length - 1, all = r.won && last && r.first, next = r.won && !last, c = castOf(x.lead);
  const sh = modal.open(`<h2>${r.won ? all ? "Fünf Asse!" : "Geschafft" : "Pleite"}</h2>${r.won ? `<div class="st-big">${stars(r.stars)}</div><p>${fmt(r.hands)} Hände${r.gain ? ` · <b class="pos">+${fmt(r.gain)} Chips</b>` : ""}</p>${all ? "<p>Neuer Rahmen: <b>Fünf Asse</b></p>" : ""}` : `<div class="st-lost"><span class="avatar">${gaunerSvg(x.lead)}</span><p>${esc(c.say.win)}</p></div>`}
    <div class="row two"><button class="btn ghost" data-k>Zur Karte</button>${next ? `<button class="btn gold" data-n>Weiter</button>` : `<button class="btn gold" data-a>Noch einmal</button>`}</div>`, { center: true });
  sh.querySelector("[data-k]").onclick = () => modal.close(); sh.querySelector("[data-n]")?.addEventListener("click", () => { modal.close(); start(r.no + 1); }); sh.querySelector("[data-a]")?.addEventListener("click", () => { modal.close(); start(r.no); });
  if (r.won) { snd("pkwin"); if (r.stars === 3 || all) fx.confetti({ n: all ? 120 : 60, chips: true }); }
}

// ---------- Weltkarte ----------
let pick = null;
export function story() {
  topbar(); const st = P.story, open = openTo(st), seat = P.poker.seat?.story ? P.poker.seat : null, done = over; over = null;
  if (done) pick = Math.floor((done.won && done.no < 14 ? done.no + 1 : done.no) / 3); if (pick == null || pick * 3 > open) pick = Math.floor((seat ? seat.story.no : open) / 3);
  const s = screen(`<div class="lobby lb2 pkmenu stmap"><div class="places worlds" role="radiogroup" aria-label="Welt">${WORLDS.map((w, i) => { const lock = i * 3 > open, n = st.stars.slice(i * 3, i * 3 + 3).reduce((a, b) => a + b, 0);
    return `<button class="place ${lock ? "lock" : ""}" data-w="${i}" role="radio"><img src="${pic(lock ? "strich" : w.look, "casino")}" alt="" width="480" height="300" draggable="false"><span><b>${lock ? "?" : w.name}</b><small>${lock ? "Noch verschlossen" : `${n} / 9 ★`}</small></span>${worldDone(st, i) ? `<i class="st-ace" aria-hidden="true">${aceHtml(w.ace)}</i>` : ""}</button>`; }).join("")}</div>
    <section class="playbox" aria-live="polite"></section></div>`, "lobbyscr"), box = s.querySelector(".playbox");
  const draw = () => { const w = WORLDS[pick]; s.querySelectorAll("[data-w]").forEach(b => { const on = +b.dataset.w === pick; b.classList.toggle("pick", on); b.setAttribute("aria-checked", String(on)); });
    const cur = seat && Math.floor(seat.story.no / 3) === pick ? seat.story.no : Math.min(open, pick * 3 + 2), go1 = STAGES[sel ?? cur];
    box.innerHTML = `<div class="pb-head"><b>${w.name}</b><small>Optik: ${LOOKS[w.look].name}</small></div><div class="st-list" role="radiogroup" aria-label="Tisch">${w.stages.map((x, i) => { const no = pick * 3 + i, lock = no > open; return `<button class="st-row ${no === go1.no ? "pick" : ""} ${lock ? "lock" : ""}" data-s="${no}" role="radio" aria-checked="${no === go1.no}" ${lock ? "disabled" : ""}><span class="avatar${lock ? " no" : ""}">${lock ? "?" : gaunerSvg(x.lead)}</span><span><b>${lock ? PLACES[x.place].name : x.t}</b><small>${lock ? "Noch verschlossen" : goalHtml(x)}</small></span>${lock ? "" : stars(st.stars[no])}</button>`; }).join("")}</div>
      <p class="pk-fact">${PLACES[go1.place].name} · ${VARIANTS[go1.variant].name} · ${fmt(rewardOf(go1.no))} Chips je Stern</p>
      <button class="btn green big play" data-play>${seat?.story.no === go1.no ? "Weiterspielen" : st.stars[go1.no] ? "Noch einmal" : "Spielen"}</button>`;
    box.querySelectorAll("[data-s]").forEach(b => b.onclick = () => { sel = +b.dataset.s; snd("click"); draw(); });
    box.querySelector("[data-play]").onclick = () => { if (seat?.story.no === go1.no) return go("pokertisch"); start(go1.no); }; bindGo(box); };
  let sel = null; s.querySelectorAll("[data-w]").forEach(b => b.onclick = () => { const i = +b.dataset.w; if (i * 3 > open) { fx.shake(b); return; } pick = i; sel = null; snd("click"); draw(); });
  draw(); if (done) ending(done);
}
