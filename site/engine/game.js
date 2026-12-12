// Regel-Engine: reiner Zustandsautomat ohne DOM. apply(s, aktion) verändert den Zustand und liefert Ereignisse,
// die die Oberfläche der Reihe nach animiert. Alles Zufällige kommt aus dem nachprüfbaren Seed.
import { buildDeck, cardPoints, drawValue, isWild } from "./cards.js";
import { makeRng } from "./rng.js";

export const HAND_SIZE = 7, DRAFT_START = 3, DRAFT_ROUNDS = 4, KNOCKOUT = 15;
export const COUNTDOWN_AFTER = 40, COUNTDOWN_STEPS = [12, 12, 8, 8, 8, 4];

// ---------- Aufbau ----------
export function newGame(cfg, seedHex) {
  const rng = makeRng(seedHex);
  const cards = buildDeck(cfg.deck, cfg.extras || []);
  const n = cfg.players.length;
  const s = {
    cfg, rng, seed: seedHex, cards,
    draw: rng.shuffle(cards.map(c => c.id)), discard: [], offer: [],
    hands: Array.from({ length: n }, () => []), out: Array(n).fill(false), outOrder: [],
    dealer: rng.int(n), cur: 0, dir: 1, color: 0,
    pend: null, stack: null, trick: 0, fuses: [], armed: Array(n).fill(false), lastOpen: null,
    turn: 0, countdown: null, finished: false, winner: -1, ranking: null, endReason: "",
    log: [], stats: Array.from({ length: n }, () => ({ played: 0, specials: 0, drawn: 0, caught: 0, catches: 0, challengesWon: 0, challengesLost: 0, stackMax: 0, maxHand: 0, maxDraw: 0, calls: 0 })),
    initial: null, snap: !!cfg.snap, anger: Array(n).fill(null), lastBy: -1,
    // Öffentliches Gedächtnis (je Sitz Bitmaske der Farben): wer bei Farbe X ziehen musste, hat X vermutlich nicht.
    // Das sieht jeder am Tisch – starke Bots dürfen es sich merken. Unsicher wird es durch Strafkarten und Tausch.
    miss: Array(n).fill(0),
  };
  const ev = evList(s);
  const first = (s.dealer + 1) % n;
  const per = cfg.rules?.draft ? DRAFT_START : (cfg.handSize || HAND_SIZE);
  for (let r = 0; r < per; r++) for (let i = 0; i < n; i++) s.hands[(first + i) % n].push(s.draw.pop());
  s.stats.forEach((st, p) => { st.maxHand = s.hands[p].length; });
  s.initial = { hands: s.hands.map(h => [...h]) };
  ev.push({ e: "deal", hands: s.hands.map(h => h.length), first });
  if (cfg.rules?.draft) { s.cur = first; startDraftRound(s, ev, 0); }
  else startPlay(s, ev, first);
  return { s, ev };
}

function startPlay(s, ev, first) {
  // Startkarte: so lange aufdecken, bis eine Zahl liegt; andere Karten wandern unter den Stapel
  let guard = 0;
  while (guard++ < 500) {
    const id = s.draw.pop();
    if (s.cards[id].k === "n") { s.discard.push(id); break; }
    s.draw.unshift(id);
  }
  const top = topCard(s);
  s.color = top.c; s.cur = first;
  ev.push({ e: "start", card: top.id, color: s.color, p: first });
  beginTurn(s, ev);
}

function startDraftRound(s, ev, round) {
  const n = active(s).length;
  s.offer = [];
  for (let i = 0; i < n + 1 && s.draw.length; i++) s.offer.push(s.draw.pop());
  s.pend = { type: "pick", p: s.cur, round, picked: 0 };
  ev.push({ e: "offer", ids: [...s.offer], round, p: s.cur });
}

// ---------- Hilfen ----------
export const TOP_N = 40;
// Mit cfg.snap trägt jedes Ereignis den sichtbaren Tischzustand danach – die Oberfläche spielt Schritt für Schritt ab
export function snapshot(s) {
  // top: die obersten (bis zu 40) Karten der Ablage – der Tisch zeigt sie als wachsenden Haufen; discardN: alle gelegten
  return { hands: s.hands.map(h => [...h]), top: s.discard.slice(-TOP_N), discardN: s.discard.length, color: s.color, dir: s.dir, cur: s.cur, drawN: s.draw.length,
    stack: s.stack ? s.stack.amount : 0, out: [...s.out], trick: s.trick, fuses: s.fuses.map(f => f.left), countdown: s.countdown ? s.countdown.left : null };
}
function evList(s) {
  const ev = [];
  if (s.snap) ev.push = function (...items) { for (const it of items) if (!it.snap) it.snap = snapshot(s); return Array.prototype.push.apply(this, items); };
  return ev;
}
export const topCard = s => s.cards[s.discard[s.discard.length - 1]];
export const active = s => s.hands.map((_, i) => i).filter(i => !s.out[i]);
export const handCards = (s, p) => s.hands[p].map(id => s.cards[id]);
export const handPoints = (s, p) => s.hands[p].reduce((a, id) => a + cardPoints(s.cards[id]), 0);
export function team(s, p) { const t = s.cfg.teams; if (!t) return p; return t === "nachbar" ? (p < 2 ? 0 : 1) : p % 2; }
export function nextSeat(s, from, steps = 1) {
  const n = s.hands.length; let p = from, k = 0;
  for (let i = 0; i < n * (steps + 1) && k < steps; i++) { p = (p + s.dir + n) % n; if (!s.out[p]) k++; }
  return p;
}
const R = s => s.cfg.rules || {};
const removeFromHand = (s, p, id) => { const h = s.hands[p]; const i = h.indexOf(id); if (i >= 0) h.splice(i, 1); return i >= 0; };

function refill(s, ev) {
  if (s.draw.length || s.discard.length < 2) return;
  const top = s.discard.pop();
  s.draw = s.rng.shuffle(s.discard); s.discard = [top];
  ev.push({ e: "reshuffle", n: s.draw.length });
}
// Karten ziehen (inkl. Falle). Liefert die gezogenen IDs.
function drawCards(s, ev, p, n, why) {
  let total = n;
  // Falle: greift bei jedem Ziehen außer der Ruf-Strafe (wie im Original)
  if (s.trick > 0 && n > 0 && why !== "caught") { total += 3 * s.trick; ev.push({ e: "trick", p, extra: 3 * s.trick }); s.trick = 0; }
  const ids = [];
  for (let i = 0; i < total; i++) { refill(s, ev); if (!s.draw.length) break; const id = s.draw.pop(); s.hands[p].push(id); ids.push(id); }
  s.stats[p].drawn += ids.length;
  s.stats[p].maxDraw = Math.max(s.stats[p].maxDraw, ids.length);
  s.stats[p].maxHand = Math.max(s.stats[p].maxHand, s.hands[p].length);
  ev.push({ e: "draw", p, ids, why });
  if (why !== "turn" && ids.length) s.miss[p] = 0;               // neue Karten unbekannter Farbe
  // Wut (Wutmodus): wer auf einen Schlag 4+ Strafkarten bekommt, ist sauer auf den, der zuletzt gelegt hat
  // cfg.rage === false: Wutmodus aus (gibt es nur in Eskalation); fehlt das Feld (alte Partien), gilt er wie früher
  if (s.cfg.rage !== false && ids.length >= 4 && why !== "turn" && why !== "rage" && s.lastBy !== p) s.anger[p] = { n: ids.length, from: s.lastBy };
  if (s.lastOpen && s.lastOpen.p === p && s.hands[p].length !== 1) s.lastOpen = null;
  checkKnockout(s, ev, p);
  // Wie im Original: Reicht der Stapel auch nach dem Mischen nicht, endet die Partie sofort (Wertung nach Handpunkten).
  // Die Schluss-Strafe des Siegers beendet nichts – er hat ja schon gewonnen.
  if (ids.length < total && why !== "final" && !s.finished) finish(s, ev, -1, "deck");
  return ids;
}
function checkKnockout(s, ev, p) {
  if (!R(s).survival || s.out[p] || s.hands[p].length <= KNOCKOUT) return;
  s.out[p] = true; s.outOrder.push(p);
  ev.push({ e: "out", p, n: s.hands[p].length });
  if (active(s).length <= 1) finish(s, ev, active(s)[0], "survivor");
}

// ---------- Legalität ----------
// Zieh-Karten, die gestapelt werden dürfen (Rang nur noch zur Einordnung, jede darf auf jede)
export const STACK_RANK = { d2: 1, w4: 2, wr4: 3, w6: 4, wr6: 5 };
function stackAllowed(s, p, c) {
  const st = s.stack; if (!st) return false;
  if (c.k === "punch") return true;
  if (st.rebound) return false;                                // zurückgeprallter Stapel: nur Konter oder ziehen
  // ohne Stapelregel (stack2, seit 0.32 in jeder Partie): nur ein +2 auf einen reinen +2-Stapel
  if (!R(s).stack) return !!R(s).stack2 && c.k === "d2" && st.rank === 1 && topCard(s).k === "d2";
  if (!STACK_RANK[c.k]) return false;                         // jede Zieh-Karte auf jede, in beliebiger Höhe (auch +4 auf +6) …
  if (isWild(c)) return true;
  const t = topCard(s);                                        // … aber ein farbiges +2 nur auf ein +2 oder in der geltenden Farbe
  return t.k === c.k || c.c === s.color;
}
export function canPlay(s, p, c) {
  if (s.finished || s.out[p]) return false;
  if (s.stack) return stackAllowed(s, p, c);
  if (isWild(c)) return true;
  const t = topCard(s);
  if (c.c === s.color) return true;
  if (c.k === "dclear") return c.c2 === s.color || t.k === "dclear" || t.k === "clear";
  if (c.k === "n") return t.k === "n" && t.v === c.v;
  if (t.k === c.k && !isWild(t)) return true;
  if (c.k === "clear" && t.k === "dclear") return true;
  return false;
}
export function playable(s, p) { return s.hands[p].filter(id => canPlay(s, p, s.cards[id])); }

// Welche Aktionen sind gerade für p erlaubt? (Für Bots, UI und Tests)
export function legal(s, p) {
  const out = [];
  if (s.finished || s.out[p]) return out;
  const pd = s.pend;
  if (pd && pd.p === p) {
    if (pd.type === "pick") s.offer.forEach(id => out.push({ t: "pick", id }));
    if (pd.type === "color") [0, 1, 2, 3].forEach(c => out.push({ t: "color", color: c }));
    if (pd.type === "target") active(s).filter(q => q !== p).forEach(q => out.push({ t: "target", q }));
    if (pd.type === "give") out.push({ t: "give", ids: null });
    if (pd.type === "drawn") { out.push({ t: "play", id: pd.id }, { t: "keep" }); }
    if (pd.type === "stack") {
      playable(s, p).forEach(id => out.push({ t: "play", id }));
      out.push({ t: "draw" });
      if (pd.canChallenge) out.push({ t: "challenge" });
    }
  } else if (!pd && s.cur === p) {
    playable(s, p).forEach(id => out.push({ t: "play", id }));
    out.push({ t: "draw" });
  }
  if (canCall(s, p)) out.push({ t: "call" });
  if (s.lastOpen && s.lastOpen.p !== p && !s.out[p]) out.push({ t: "catch" });
  if (R(s).jumpIn && !pd && !s.stack && s.cur !== p && s.discard.length) {
    const t = topCard(s);
    if (!isWild(t)) s.hands[p].forEach(id => { const c = s.cards[id]; if (c.k === t.k && c.c === t.c && c.v === t.v && c.c2 === t.c2) out.push({ t: "jump", id }); });
  }
  return out;
}
function canCall(s, p) {
  if (s.out[p] || s.finished) return false;
  if (s.lastOpen && s.lastOpen.p === p) return true;
  // Wie im Original: rufen nur mit 2 Karten, von denen eine passt
  return s.cur === p && !s.armed[p] && s.hands[p].length === 2 && (!s.pend || s.pend.p === p) && playable(s, p).length > 0;
}

// ---------- Ablauf ----------
function beginTurn(s, ev, noTick = false) {
  if (s.finished) return;
  const p = s.cur;
  // Zündschnüre ticken
  if (s.fuses.length && !noTick) {
    s.fuses.forEach(f => f.left--);
    const due = s.fuses.filter(f => f.left <= 0);
    if (due.length) {
      let popped = due.length;
      const rest = s.fuses.filter(f => f.left > 0);
      const extra = Math.min(rest.length, s.rng.int(3), 3 - popped);           // zufällige Kettenreaktion, max. 3 gesamt
      for (let i = 0; i < extra; i++) { rest.splice(s.rng.int(rest.length), 1); popped++; }
      s.fuses = rest;
      ev.push({ e: "pop", p, n: popped });
      drawCards(s, ev, p, 2 * popped, "fuse");
      if (s.finished) return;
      if (s.out[p]) { s.cur = nextSeat(s, p); return beginTurn(s, ev, true); }
    }
  }
  // Countdown im Überleben-Modus
  if (R(s).survival && s.turn >= COUNTDOWN_AFTER && !s.stack && !noTick) {
    if (!s.countdown) s.countdown = { stage: 0, left: COUNTDOWN_STEPS[0] };
    s.countdown.left--;
    ev.push({ e: "countdown", left: s.countdown.left });
    if (s.countdown.left <= 0) {
      ev.push({ e: "forced" });
      for (const q of active(s)) { drawCards(s, ev, q, 1, "countdown"); if (s.finished) return; }
      const st = Math.min(s.countdown.stage + 1, COUNTDOWN_STEPS.length - 1);
      s.countdown = { stage: st, left: COUNTDOWN_STEPS[st] };
      if (s.out[p]) { s.cur = nextSeat(s, p); return beginTurn(s, ev, true); }
    }
  }
  if (s.stack) {
    const t = topCard(s);
    const canChallenge = s.stack.amount === 4 && t.k === "w4" && s.stack.fresh;
    s.pend = { type: "stack", p, amount: s.stack.amount, canChallenge, ...(canChallenge ? { from: s.stack.from, prevColor: s.stack.prev ?? null } : {}) };
  } else s.pend = null;
  ev.push({ e: "turn", p, dir: s.dir });
}

function endTurn(s, ev, steps = 1) {
  if (s.finished) return;
  endTurnTo(s, ev, nextSeat(s, s.cur, steps));
}
// Zug an einen bestimmten Platz geben (z. B. hinter einem Opfer, das gerade gezogen hat und evtl. ausgeschieden ist)
function endTurnTo(s, ev, seat) {
  if (s.finished) return;
  s.armed[s.cur] = false;
  s.cur = s.out[seat] ? nextSeat(s, seat) : seat;
  s.turn++;
  beginTurn(s, ev);
}
// Opfer zieht n Karten und setzt aus
function hitAndSkip(s, ev, p, n, why) {
  const nx = nextSeat(s, p);
  ev.push({ e: "hit", p: nx, n });
  drawCards(s, ev, nx, n, why);
  if (s.finished) return;
  endTurnTo(s, ev, nextSeat(s, nx));
}

function finish(s, ev, winner, reason) {
  if (s.finished) return;
  s.finished = true; s.winner = winner ?? -1; s.endReason = reason; s.pend = null;
  const n = s.hands.length;
  const pts = s.hands.map((_, p) => handPoints(s, p));
  const alive = [...Array(n).keys()].filter(p => !s.out[p] && p !== s.winner);
  alive.sort((a, b) => pts[a] - pts[b] || s.hands[a].length - s.hands[b].length || a - b);
  const ranking = [...(s.winner >= 0 ? [s.winner] : []), ...alive, ...[...s.outOrder].reverse()];
  s.ranking = ranking;
  let winTeam = null;
  if (s.cfg.teams) {
    if (s.winner >= 0) winTeam = team(s, s.winner);
    else winTeam = team(s, ranking[0]);                     // Zeitablauf: das bessere Teammitglied zählt
  }
  s.winTeam = winTeam;
  ev.push({ e: "end", ranking, points: pts, winner: s.winner, winTeam, reason });
}

// ---------- Aktionen ----------
export function apply(s, a) {
  const ev = evList(s);
  if (s.finished) return ev;
  const p = a.p;
  s.log.push(JSON.parse(JSON.stringify(a)));
  // Ruf-Fenster schließt, sobald jemand anderes einen (erlaubten) Spielzug macht – abgelehnte Eingaben ändern nichts
  if (s.lastOpen && ["play", "draw", "keep", "challenge", "jump", "pick"].includes(a.t) && p !== s.lastOpen.p
    && legal(s, p).some(x => x.t === a.t && (x.id === undefined || x.id === a.id))) s.lastOpen = null;
  const calm = ["play", "draw", "keep"].includes(a.t) && s.cur === p && !s.pend && s.anger?.[p];
  if (calm) s.anger[p] = null;                                      // eigener Zug ohne Wurf: Wut verraucht
  switch (a.t) {
    case "call": {
      if (!canCall(s, p)) break;
      s.stats[p].calls++;
      if (s.lastOpen && s.lastOpen.p === p) { s.lastOpen = null; ev.push({ e: "call", p }); }
      else { s.armed[p] = true; ev.push({ e: "call", p, armed: true }); }
      break;
    }
    case "lapse": {
      // Ruf-Fenster ist abgelaufen (Oberfläche nach 3 s) – wird mitprotokolliert, damit das Nachspielen exakt gleich bleibt
      if (s.lastOpen && s.lastOpen.p === p) s.lastOpen = null;
      break;
    }
    case "catch": {
      if (!s.lastOpen || s.lastOpen.p === p || s.out[p]) break;
      const target = s.lastOpen.p; s.lastOpen = null;
      s.stats[target].caught++; s.stats[p].catches++;
      ev.push({ e: "caught", p: target, by: p });
      drawCards(s, ev, target, 2, "caught");
      break;
    }
    case "pick": {
      const pd = s.pend; if (!pd || pd.type !== "pick" || pd.p !== p || !s.offer.includes(a.id)) break;
      s.offer.splice(s.offer.indexOf(a.id), 1); s.hands[p].push(a.id); s.miss[p] = 0;
      ev.push({ e: "pick", p, id: a.id });
      pd.picked++;
      const n = active(s).length;
      if (pd.picked < n) { s.cur = nextSeat(s, s.cur); s.pend = { ...pd, p: s.cur }; ev.push({ e: "pickturn", p: s.cur }); }
      else {
        s.draw.unshift(...s.offer); s.offer = [];
        const first = (s.dealer + 1) % s.hands.length;
        s.cur = first;
        if (pd.round + 1 < DRAFT_ROUNDS) startDraftRound(s, ev, pd.round + 1);
        else { s.pend = null; s.initial.hands = s.hands.map(h => [...h]); startPlay(s, ev, first); }
      }
      break;
    }
    case "play": playCard(s, ev, p, a); break;
    case "rage": {
      // Wutmodus: Karte einem Mitspieler ins Gesicht geworfen – sie prallt ab und kommt zurück, dafür 2 Strafkarten.
      // Nur am eigenen Zug ohne offene Entscheidung; der Zug geht danach normal weiter
      const q = a.q;
      if (s.cfg.rage === false || s.cur !== p || s.pend || s.out[p] || !s.hands[p].length) break;
      if (!Number.isInteger(q) || q === p || q < 0 || q >= s.hands.length || s.out[q]) break;
      const id = s.hands[p].includes(a.id) ? a.id : s.hands[p][0];
      s.anger[p] = null; s.stats[p].rages = (s.stats[p].rages || 0) + 1;
      ev.push({ e: "rage", p, q, id });
      drawCards(s, ev, p, 2, "rage");
      break;
    }
    case "timeup": {
      // Partie-Uhr abgelaufen (Oberfläche): alle Hände aufdecken, nach Handpunkten werten – wird mitprotokolliert wie jeder Zug
      if (!s.cfg.matchTime) break;
      finish(s, ev, -1, "time");
      break;
    }
    case "resign": {
      // Aufgeben zählt als letzter Platz (im Team verliert das eigene Team)
      // Schon ausgeschieden (Überleben): Partie beenden, die Übrigen werden nach Handpunkten gewertet – der eigene Platz ändert sich nicht
      if (s.out[p]) { finish(s, ev, -1, "resign"); break; }
      s.finished = true; s.pend = null; s.endReason = "resign";
      const n = s.hands.length, pts = s.hands.map((_, q) => handPoints(s, q));
      const others = [...Array(n).keys()].filter(q => q !== p && !s.out[q]);
      if (s.cfg.teams) others.sort((x, y) => (team(s, x) === team(s, p)) - (team(s, y) === team(s, p)) || pts[x] - pts[y] || s.hands[x].length - s.hands[y].length || x - y);
      else others.sort((x, y) => pts[x] - pts[y] || s.hands[x].length - s.hands[y].length || x - y);
      s.ranking = [...others, ...[...s.outOrder].reverse(), p];
      s.winner = -1;
      s.winTeam = s.cfg.teams ? team(s, s.ranking[0]) : null;
      ev.push({ e: "end", ranking: s.ranking, points: pts, winner: -1, winTeam: s.winTeam, reason: "resign" });
      break;
    }
    case "jump": {
      const ok = legal(s, p).some(x => x.t === "jump" && x.id === a.id);
      if (!ok) break;
      ev.push({ e: "jump", p });
      if (s.cur !== p) s.armed[s.cur] = false;
      s.cur = p; s.pend = null;
      playCard(s, ev, p, { ...a, t: "play" });
      break;
    }
    case "color": {
      const pd = s.pend; if (!pd || pd.type !== "color" || pd.p !== p || !(a.color >= 0 && a.color < 4)) break;
      s.pend = null; s.color = a.color;
      ev.push({ e: "color", p, color: a.color });
      afterWild(s, ev, p, s.cards[pd.id], a, pd.w4legal, pd.prev);
      break;
    }
    case "target": {
      const pd = s.pend; if (!pd || pd.type !== "target" || pd.p !== p || a.q === p || !active(s).includes(a.q)) break;
      s.pend = null;
      [s.hands[p], s.hands[a.q]] = [s.hands[a.q], s.hands[p]];
      ev.push({ e: "swap", a: p, b: a.q });
      postSwapChecks(s, ev, [p, a.q]);
      endTurn(s, ev, 1);
      break;
    }
    case "give": {
      const pd = s.pend; if (!pd || pd.type !== "give" || pd.p !== p) break;
      giveCards(s, ev, p, a.ids, pd.n);
      break;
    }
    case "keep": {
      const pd = s.pend; if (!pd || pd.type !== "drawn" || pd.p !== p) break;
      s.pend = null; s.miss[p] &= ~(1 << s.color); endTurn(s, ev, 1); break;   // behält eine passende Karte – vielleicht diese Farbe
    }
    case "draw": {
      if (s.cur !== p) break;
      const pd = s.pend;
      if (pd && pd.type === "stack") {
        const amount = s.stack.amount; s.stack = null; s.pend = null;
        drawCards(s, ev, p, amount, "stack");
        if (!s.finished) endTurn(s, ev, 1);
        break;
      }
      if (pd) break;
      if (s.color >= 0 && s.color < 4) s.miss[p] |= 1 << s.color;
      const ids = drawCards(s, ev, p, 1, "turn");
      if (s.finished) break;
      if (s.out[p]) { endTurn(s, ev, 1); break; }
      const id = ids[0];
      if (id !== undefined && canPlay(s, p, s.cards[id])) {
        if (R(s).force) { ev.push({ e: "forceplay", p }); playCard(s, ev, p, { t: "play", p, id, color: a.color, auto: true }); }
        else { s.pend = { type: "drawn", p, id }; ev.push({ e: "canplay", p, id }); }
      } else endTurn(s, ev, 1);
      break;
    }
    case "challenge": {
      const pd = s.pend; if (!pd || pd.type !== "stack" || !pd.canChallenge || pd.p !== p) break;
      const off = s.stack.from, legalPlay = s.stack.legal, color = s.stack.prev ?? null;   // wie im Original: nur Ergebnis und Farbe, keine Hand
      s.stack = null; s.pend = null;
      if (!legalPlay) {
        s.stats[p].challengesWon++;
        ev.push({ e: "challenge", p, off, ok: true, color });
        drawCards(s, ev, off, 4, "challenge");
        if (!s.finished) beginTurn(s, ev, true);               // Prüfer ist normal am Zug
      } else {
        s.stats[p].challengesLost++;
        ev.push({ e: "challenge", p, off, ok: false, color });
        drawCards(s, ev, p, 6, "challenge");
        if (!s.finished) endTurn(s, ev, 1);
      }
      break;
    }
  }
  return ev;
}

function openLast(s, ev, p) {
  if (s.armed[p]) { s.armed[p] = false; ev.push({ e: "called", p }); s.lastOpen = null; }
  else { s.lastOpen = { p }; ev.push({ e: "lastopen", p }); }
}
function postSwapChecks(s, ev, ps) {
  for (const q of ps) s.miss[q] = 0;                             // fremde Hand: Gedächtnis gilt nicht mehr
  // Nach Tausch/Weitergeben mit 1 Karte gilt der Ruf automatisch (wie im Original)
  for (const q of ps) { if (s.hands[q].length === 1) { s.armed[q] = true; openLast(s, ev, q); } else if (s.lastOpen?.p === q) s.lastOpen = null; }
  for (const q of ps) { s.stats[q].maxHand = Math.max(s.stats[q].maxHand, s.hands[q].length); checkKnockout(s, ev, q); }
}
function giveCards(s, ev, p, want, n) {
  let ids = Array.isArray(want) ? [...new Set(want.filter(id => s.hands[p].includes(id)))] : [];
  if (ids.length !== n) ids = autoGive(s, p, n);
  s.pend = null;
  const others = []; let q = p;
  for (let i = 0; i < active(s).length - 1; i++) { q = nextSeat(s, q); others.push(q); }
  const order = s.rng.shuffle([...ids]);
  const given = order.map((id, i) => { removeFromHand(s, p, id); const to = others[i % others.length]; s.hands[to].push(id); return { id, to }; });
  ev.push({ e: "give", p, given });
  for (const q2 of others) s.miss[q2] = 0;
  for (const q2 of others) { s.stats[q2].maxHand = Math.max(s.stats[q2].maxHand, s.hands[q2].length); checkKnockout(s, ev, q2); }
  if (s.finished) return;
  if (s.hands[p].length === 1) openLast(s, ev, p);
  endTurn(s, ev, 1);
}
export function autoGive(s, p, n) {
  // höchste Punktwerte zuerst abgeben
  return [...s.hands[p]].sort((a, b) => cardPoints(s.cards[b]) - cardPoints(s.cards[a]) || a - b).slice(0, n);
}

function playCard(s, ev, p, a) {
  const pd = s.pend;
  const c = s.cards[a.id];
  if (!c || !s.hands[p].includes(a.id)) return;
  if (pd) {
    if (pd.p !== p) return;
    if (pd.type === "drawn" && pd.id !== a.id) return;
    if (!["drawn", "stack"].includes(pd.type)) return;
  } else if (s.cur !== p) return;
  if (!canPlay(s, p, c)) return;
  // Legalität von +4 merken (bevor die Karte die Hand verlässt)
  const colorBefore = s.color;
  const w4legal = c.k === "w4" ? !s.hands[p].some(id => id !== a.id && !isWild(s.cards[id]) && s.cards[id].c === colorBefore) : true;
  removeFromHand(s, p, a.id);
  s.discard.push(a.id);
  s.pend = null;
  s.stats[p].played++; if (c.k !== "n") s.stats[p].specials++; s.lastBy = p;
  if (!isWild(c)) s.miss[p] &= ~(1 << c.c);                      // hatte diese Farbe also doch
  ev.push({ e: "play", p, id: a.id, auto: !!a.auto });

  // Farbräumer & Co.: weitere Karten mitablegen
  if (c.k === "clear" || c.k === "dclear") {
    let cols = [c.c];
    if (c.k === "dclear" && colorBefore === c.c) cols = [c.c, c.c2];
    discardColors(s, ev, p, cols);
  }
  if (!isWild(c)) s.color = c.c;
  if (s.hands[p].length === 0) {                                  // gewonnen – Zieh-Strafen werden noch verteilt
    const v = drawValue(c);
    if (v) {
      if (c.k === "wr4" || c.k === "wr6") s.dir *= -1;
      drawCards(s, ev, nextSeat(s, p), v + (s.stack?.amount || 0), "final");
    } else if (c.k === "punch" && s.stack && s.stack.from !== p) drawCards(s, ev, s.stack.from, s.stack.amount, "final");
    s.stack = null;
    return finish(s, ev, p, "empty");
  }
  if (s.hands[p].length === 1) { if (pd?.type === "drawn") s.armed[p] = true; openLast(s, ev, p); }   // gezogene Karte gelegt: Ruf automatisch (Original)

  if (isWild(c)) {
    if (a.color >= 0 && a.color < 4) { s.color = a.color; ev.push({ e: "color", p, color: a.color }); return afterWild(s, ev, p, c, a, w4legal, colorBefore); }
    s.pend = { type: "color", p, id: c.id, w4legal, prev: colorBefore };
    ev.push({ e: "choosecolor", p });
    return;
  }
  colored(s, ev, p, c);
}

function discardColors(s, ev, p, cols) {
  const ids = s.hands[p].filter(id => { const x = s.cards[id]; return !isWild(x) && cols.includes(x.c); });
  if (!ids.length) return;
  for (const id of ids) removeFromHand(s, p, id);
  const top = s.discard.pop(); s.discard.push(...ids, top);        // Räumkarte bleibt oben
  ev.push({ e: "clear", p, ids });
}

function addStack(s, ev, p, c, legalFlag, prevColor = null) {
  const v = drawValue(c);
  const prev = s.stack?.amount || 0;
  s.stack = { amount: prev + v, from: p, last: v, rank: STACK_RANK[c.k], fresh: prev === 0, legal: legalFlag, prev: prevColor };
  s.stats[p].stackMax = Math.max(s.stats[p].stackMax, s.stack.amount);
  ev.push({ e: "stack", p, amount: s.stack.amount });
}

function colored(s, ev, p, c) {
  const r = R(s);
  switch (c.k) {
    case "n": {
      if (r.sevenZero && c.v === 0 && !r.sevenOnly) {
        const act = active(s), hands = act.map(q => s.hands[q]);
        act.forEach((q, i) => { const from = act[(i - s.dir + act.length) % act.length]; s.hands[q] = hands[act.indexOf(from)]; });
        ev.push({ e: "rotate", dir: s.dir });
        postSwapChecks(s, ev, act);
        return endTurn(s, ev, 1);
      }
      if ((r.sevenZero || r.sevenOnly) && c.v === 7 && active(s).length > 1) { s.pend = { type: "target", p, why: "seven" }; ev.push({ e: "choosetarget", p, why: "seven" }); return; }
      return endTurn(s, ev, 1);
    }
    case "d2":
      if (r.stack || r.stack2) { addStack(s, ev, p, c, true); return endTurn(s, ev, 1); }
      return hitAndSkip(s, ev, p, 2, "d2");
    case "skip": ev.push({ e: "skip", p: nextSeat(s, p) }); return endTurn(s, ev, 2);
    case "dskip": ev.push({ e: "skip", p: nextSeat(s, p), n: 2 }); return endTurn(s, ev, Math.min(3, active(s).length)); // zu zweit: wieder selbst dran
    case "rev":
      s.dir *= -1; ev.push({ e: "reverse", dir: s.dir });
      if (active(s).length === 2) return endTurn(s, ev, 2);
      return endTurn(s, ev, 1);
    case "fuse": {
      const left = s.rng.range(5, 7);
      s.fuses.push({ left, id: c.id });
      ev.push({ e: "fuse", p, n: s.fuses.length });
      return endTurn(s, ev, 1);
    }
    default: return endTurn(s, ev, 1);                             // clear, dclear
  }
}

function afterWild(s, ev, p, c, a, w4legalArg, prevColor = null) {
  const w4legal = w4legalArg ?? true;
  const r = R(s);
  switch (c.k) {
    case "w": return endTurn(s, ev, 1);
    case "w4": case "w6": case "wr4": case "wr6": {
      if (c.k === "wr4" || c.k === "wr6") { s.dir *= -1; ev.push({ e: "reverse", dir: s.dir }); }
      if (r.stack || c.k === "w4") {                               // ohne Stapelregel bleibt +4 prüfbar (Opfer entscheidet)
        addStack(s, ev, p, c, w4legal, prevColor);
        return endTurn(s, ev, 1);
      }
      return hitAndSkip(s, ev, p, drawValue(c), c.k);
    }
    case "trick": s.trick++; ev.push({ e: "trickset", p, n: s.trick }); return endTurn(s, ev, 1);
    case "punch": {
      // Wie im Original: Die Richtung dreht sich, der Stapel prallt zum Leger zurück. Hat der selbst einen Konter,
      // darf er zurückkontern (sonst zieht er sofort alles); danach geht es hinter ihm in der neuen Richtung weiter.
      if (s.stack && s.stack.from !== p) {
        const back = s.stack.from, amt = s.stack.amount;
        s.dir *= -1; ev.push({ e: "reverse", dir: s.dir });
        ev.push({ e: "punch", p, back, amount: amt });
        if (!s.out[back] && s.hands[back].some(id => s.cards[id].k === "punch")) {
          s.stack = { ...s.stack, from: p, fresh: false, rebound: true };
          return endTurnTo(s, ev, back);
        }
        s.stack = null;
        drawCards(s, ev, back, amt, "punch");
        if (s.finished) return;
        return endTurnTo(s, ev, nextSeat(s, back));
      }
      return endTurn(s, ev, 1);
    }
    case "press": {
      const nx = nextSeat(s, p);
      if (!playable(s, nx).length) { ev.push({ e: "bonus", p, nx }); s.armed[p] = false; s.turn++; return beginTurn(s, ev); }
      return endTurn(s, ev, 1);
    }
    case "wclear": {
      const had = s.hands[p].length;
      discardColors(s, ev, p, [s.color]);
      if (s.hands[p].length === 0) return finish(s, ev, p, "empty");
      if (s.hands[p].length === 1 && had > 1) openLast(s, ev, p);
      return endTurn(s, ev, 1);
    }
    case "swap": {
      const opp = active(s).filter(q => q !== p);
      if (!opp.length) return endTurn(s, ev, 1);
      if (a?.q != null && opp.includes(a.q)) { [s.hands[p], s.hands[a.q]] = [s.hands[a.q], s.hands[p]]; ev.push({ e: "swap", a: p, b: a.q }); postSwapChecks(s, ev, [p, a.q]); return endTurn(s, ev, 1); }
      s.pend = { type: "target", p, why: "swap" }; ev.push({ e: "choosetarget", p, why: "swap" }); return;
    }
    case "half": {
      const n = Math.floor(s.hands[p].length / 2);
      if (!n || active(s).length < 2) return endTurn(s, ev, 1);
      s.pend = { type: "give", p, n }; ev.push({ e: "choosegive", p, n });
      if (Array.isArray(a?.ids)) return giveCards(s, ev, p, a.ids, n);
      return;
    }
  }
  return endTurn(s, ev, 1);
}

// Öffentliche Sicht für Bots: nur eigene Hand, offene Karten, Kartenzahlen – keine fremden Hände, kein Stapel-Inhalt
export function view(s, p) {
  return {
    me: p, hand: handCards(s, p), top: topCard(s), color: s.color, dir: s.dir, cur: s.cur,
    counts: s.hands.map(h => h.length), out: [...s.out], stack: s.stack ? { amount: s.stack.amount, last: s.stack.last, from: s.stack.from, prev: s.stack.prev ?? null } : null,
    pend: s.pend && s.pend.p === p ? s.pend : null, rules: R(s), teams: s.cfg.teams || null,
    team: q => team(s, q), next: (k = 1) => nextSeat(s, p, k), lastOpen: s.lastOpen ? { p: s.lastOpen.p } : null,
    offer: s.pend?.type === "pick" ? s.offer.map(id => s.cards[id]) : [], legal: legal(s, p),
    canPlay: c => canPlay(s, p, c), drawLeft: s.draw.length, trick: s.trick, anger: s.anger?.[p] || null, miss: [...s.miss],
    // Teams: die Karten des Partners liegen offen – für beide Teams gleich
    partner: s.cfg.teams ? s.hands.map((_, q) => q).filter(q => q !== p && team(s, q) === team(s, p)).map(q => ({ p: q, hand: handCards(s, q) }))[0] || null : null,
  };
}
