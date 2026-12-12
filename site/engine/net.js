// Netz-Sicht: was ein Sitz von einer laufenden Partie erfahren darf – als reines JSON (ohne Funktionen), für Server → Client.
// Grundregel: Karten-IDs stehen fest (buildDeck, unabhängig vom Mischen), eine ID verrät also die Kartenfläche. Ein Sitz bekommt
// eine ID nur, wenn er die Karte sehen darf: eigene Hand, Partnerhand (Teams: liegt offen), Ablage, offene Angebote (Startauswahl),
// Karten, die er selbst abgibt oder bekommt – und nach dem Ende alle Hände. Verdeckte IDs werden zu null (Anzahl bleibt erkennbar).
// Ob eine +4 ehrlich war (stack.legal, pend.w4legal), erfährt nur, wer sie gelegt hat.
import { legal, team, TOP_N } from "./game.js";

// darf Sitz p die Hand von Sitz q sehen?
export const sees = (s, p, q) => q === p || s.finished || (!!s.cfg.teams && team(s, q) === team(s, p));
const hide = ids => ids.map(() => null);

function snapFor(sn, s, p) {
  if (!sn) return sn;
  return { ...sn, hands: sn.hands.map((h, q) => (sees(s, p, q) ? [...h] : hide(h))) };
}
// öffentlich bekannte Teile einer offenen Entscheidung; die eigene ganz (ohne fremde Geheimnisse gibt es da keine)
function pendFor(pd, p) {
  if (!pd) return null;
  if (pd.p === p) return { ...pd };
  const pub = { type: pd.type, p: pd.p };
  if (pd.type === "stack") Object.assign(pub, { amount: pd.amount, canChallenge: !!pd.canChallenge });
  if (pd.type === "pick") Object.assign(pub, { round: pd.round });
  if (pd.type === "give") pub.n = pd.n;
  if (pd.type === "target") pub.why = pd.why;
  return pub;
}
// ein Ereignis aus Sicht von p (Kopie; das Original bleibt unverändert)
export function eventFor(e, s, p) {
  const out = { ...e };
  if (e.snap) out.snap = snapFor(e.snap, s, p);
  switch (e.e) {
    case "draw": if (!sees(s, p, e.p)) out.ids = hide(e.ids || []); break;
    case "canplay": if (!sees(s, p, e.p)) delete out.id; break;
    case "give": out.given = e.given.map(g => ({ to: g.to, id: sees(s, p, e.p) || sees(s, p, g.to) ? g.id : null })); break;
    default: break;                                   // play, start, clear, rage, offer, pick, end … sind offen sichtbar
  }
  return out;
}
export const eventsFor = (ev, s, p) => ev.map(e => eventFor(e, s, p));

// vollständige Tischsicht für Sitz p (z. B. beim (Wieder-)Verbinden); legal = was p jetzt tun darf
export function seatView(s, p) {
  const n = s.hands.length, pub = s.cfg;
  return {
    me: p, n, turn: s.turn, logN: s.log.length,
    cfg: { mode: pub.mode, deck: pub.deck, extras: pub.extras || [], rules: pub.rules || {}, teams: pub.teams || null, matchTime: pub.matchTime || 0,
      handSize: pub.handSize || null, players: pub.players.map(x => ({ name: x.name, bot: !!x.bot })) },
    hands: s.hands.map((h, q) => (sees(s, p, q) ? [...h] : hide(h))),
    top: s.discard.slice(-TOP_N), discardN: s.discard.length, drawN: s.draw.length,
    color: s.color, dir: s.dir, cur: s.cur,
    stack: s.stack ? { amount: s.stack.amount, last: s.stack.last, from: s.stack.from, prev: s.stack.prev ?? null, ...(s.stack.from === p ? { legal: s.stack.legal } : {}) } : null,
    pend: pendFor(s.pend, p), offer: s.pend?.type === "pick" ? [...s.offer] : [],
    lastOpen: s.lastOpen ? { p: s.lastOpen.p } : null, armed: !!s.armed[p], out: [...s.out], outOrder: [...(s.outOrder || [])],
    trick: s.trick, fuses: s.fuses.map(f => f.left), countdown: s.countdown ? s.countdown.left : null,
    miss: [...s.miss], anger: s.anger?.[p] || null,
    finished: s.finished, winner: s.winner, ranking: s.ranking ? [...s.ranking] : null, endReason: s.endReason, winTeam: s.winTeam ?? null,
    stats: s.finished ? s.stats.map(x => ({ ...x })) : [{ ...s.stats[p] }],
    legal: s.finished ? [] : legal(s, p),
  };
}
