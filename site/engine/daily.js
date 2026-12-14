// Tagesdeck: Jeden Tag (UTC) ein festes Deck mit festen Bots – für alle gleich. Seed = Datum, also für jeden nachrechenbar.
// Gewertet wird der erste Versuch des Tages; weitere Partien sind Übung. Keine Serie, nichts verfällt, kein Druck.
export const DAILY_DECK = { mode: "tagesdeck", stages: ["3", "4", "5"], matchTime: 180, keep: 60 };
// Tagespunkte: Sieg = 100 + Handpunkte der Gegner (klassische Wertung), sonst nach Platz
export const DAILY_POINTS = { win: 100, place: [null, 40, 20, 0] };

export const dayKey = (date = new Date()) => date.toISOString().slice(0, 10);          // UTC, wie Tagesregeln (der Tagesbonus zählt dagegen nach lokalem Kalendertag)
export const dailyFair = key => ({ serverSeed: "UNOK-Tagesdeck:" + key, playerSeed: "tagesdeck", gameNo: 0 });
// Namen fest aus dem Datum (gleich für alle), drei verschiedene
export function dailyNames(key, pool) {
  let h = 0; for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const out = [];
  for (let i = 0; out.length < 3; i++) { const nm = pool[(h + i * 7) % pool.length]; if (!out.includes(nm)) out.push(nm); }
  return out;
}
// handPts[q] je Sitz, place = Platz des Spielers (0 = Sieger), resigned = aufgegeben
export function dailyScore({ place, handPts, resigned }) {
  if (resigned) return 0;
  if (place === 0) return DAILY_POINTS.win + handPts.reduce((a, x, q) => a + (q ? x : 0), 0);
  return DAILY_POINTS.place[place] ?? 0;
}
export const newDaily = () => ({ days: {}, best: null });
// Ergebnis eintragen – nur wenn der Tag noch frei ist (erster Versuch zählt). Liefert den neuen Zustand und ob es gezählt hat.
export function recordDaily(d, key, res) {
  if (d.days[key]) return { d, counted: false };
  const days = { ...d.days, [key]: { score: res.score, place: res.place } };
  const keys = Object.keys(days).sort().slice(-DAILY_DECK.keep);
  const kept = Object.fromEntries(keys.map(k => [k, days[k]]));
  const best = !d.best || res.score > d.best.score ? { score: res.score, day: key } : d.best;
  return { d: { days: kept, best }, counted: true };
}
// Überblick für die Anzeige: letzte 7 Tage (auch leere), Durchschnitt der gespielten
export function dailySummary(d, key) {
  const t = Date.parse(key + "T12:00:00Z"), week = [];
  for (let i = 6; i >= 0; i--) { const k = dayKey(new Date(t - i * 864e5)); week.push({ key: k, r: d.days[k] || null }); }
  const played = Object.values(d.days);
  return { today: d.days[key] || null, week, best: d.best, played: played.length, wins: played.filter(x => x.place === 0).length,
    avg: played.length ? Math.round(played.reduce((a, x) => a + x.score, 0) / played.length) : null };
}
