// Sitz-Seite einer Partie: kennt nur, was der Raum diesem Sitz schickt (Sicht + gekürzte Ereignisse).
// Liefert dem Tisch dieselben Bausteine wie früher der volle Spielstand: Kartenliste (öffentlich, aus dem Deck),
// Zwischenstand zum Zeichnen (wie snapshot()), erlaubte Züge, offene Fragen.
import { buildDeck } from "./cards.js";

export function createClient({ cfg }) {
  const cards = buildDeck(cfg.deck, cfg.extras || []);             // Karten-Nr. → Karte: für alle gleich, kein Geheimnis
  const c = {
    cards, view: null,
    // Nachricht des Raums übernehmen; liefert die Ereignisse zum Abspielen
    take(msg) { if (msg?.t !== "ev") return []; c.view = msg.view; return msg.ev; },
    get me() { return c.view?.me ?? 0; },
    get legal() { return c.view?.legal || []; },
    get pend() { return c.view?.pend || null; },
    get finished() { return !!c.view?.finished; },
    // Zwischenstand im Format von snapshot(): fremde Hände als Platzhalter (null) mit richtiger Anzahl
    snap() {
      const v = c.view; if (!v) return null;
      return { hands: v.hands.map(h => [...h]), top: [...v.top], discardN: v.discardN, color: v.color, dir: v.dir, cur: v.cur, drawN: v.drawN,
        stack: v.stack ? v.stack.amount : 0, out: [...v.out], trick: v.trick, fuses: [...v.fuses], countdown: v.countdown };
    },
    hand: () => (c.view?.hands[c.me] || []).map(id => cards[id]),
  };
  return c;
}
