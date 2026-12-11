// Wochenaufgaben: immer drei kleine Ziele. Sie verfallen nicht – was du nicht schaffst, bleibt einfach stehen.
// Neue Aufgaben gibt es jeden Montag (UTC), aber nur für Plätze, die schon erledigt sind. Belohnung sofort beim Erreichen.
export const QUEST_SLOTS = 3;
// ok(ctx): nur wählbar, wenn gerade machbar (Modus frei, noch Rätsel offen …); add(ev, slot): Fortschritt aus einem Ereignis
export const QUESTS = [
  { k: "games", short: "Partien", goal: 5, reward: 150, text: g => `Spiele ${g} Partien`, add: e => e.t === "game" ? 1 : 0 },
  { k: "wins", short: "Siege", goal: 2, reward: 200, text: g => `Gewinne ${g} Partien`, add: e => e.t === "game" && e.won ? 1 : 0 },
  { k: "top", short: "Top 2", goal: 4, reward: 200, text: g => `Werde ${g}-mal Erster oder Zweiter (im Team: gewinnt dein Team)`, add: e => e.t === "game" && (e.teams ? e.won : e.place <= 1) ? 1 : 0 },
  { k: "specials", short: "Aktionskarten", goal: 20, reward: 150, text: g => `Lege ${g} Aktionskarten`, add: e => e.t === "game" ? e.specials : 0 },
  { k: "calls", short: "„Letzte!“ rufen", goal: 3, reward: 150, text: g => `Rufe ${g}-mal „Letzte!“`, add: e => e.t === "game" ? e.calls : 0 },
  { k: "catches", short: "Erwischen", goal: 2, reward: 200, text: g => `Erwische ${g}-mal jemanden, der „Letzte!“ vergisst`, add: e => e.t === "game" ? e.catches : 0 },
  { k: "comeback", short: "Comeback", goal: 1, reward: 250, text: () => "Gewinne eine Partie, in der du mindestens 8 Karten auf der Hand hattest", add: e => e.t === "game" && e.won && e.maxHand >= 8 ? 1 : 0 },
  { k: "stake", short: "Tische mit Einsatz", goal: 2, reward: 200, text: g => `Spiele ${g} Partien an einem Tisch mit Einsatz`, add: e => e.t === "game" && e.m > 0 ? 1 : 0 },
  { k: "modes", short: "Modi", goal: 3, reward: 200, text: g => `Spiele ${g} verschiedene Modi`, ok: c => c.modes >= 3,
    add: (e, s) => { if (e.t !== "game" || (s.seen || []).includes(e.mode)) return 0; s.seen = [...(s.seen || []), e.mode]; return 1; } },
  { k: "daily", short: "Tagesdeck", goal: 2, reward: 150, text: g => `Spiele ${g}-mal das Tagesdeck (gewertet)`, ok: c => c.daily, add: e => e.t === "game" && e.daily ? 1 : 0 },
  { k: "puzzle", short: "Rätsel", goal: 2, reward: 150, text: g => `Löse ${g} neue Rätsel`, ok: c => c.puzzlesLeft >= 2, stuck: (c, s) => c.puzzlesLeft < 2 - s.p, add: e => e.t === "puzzle" ? 1 : 0 },
];
const byKey = Object.fromEntries(QUESTS.map(q => [q.k, q]));
export const questOf = k => byKey[k];
// Montag der Woche (UTC) als Schlüssel
export function weekKey(now = Date.now()) {
  const d = new Date(now), day = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day)).toISOString().slice(0, 10);
}
export const newQuests = () => ({ week: null, slots: [], picks: 0, done: 0 });
const hash = str => { let h = 2166136261; for (const ch of str) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
// eine neue Aufgabe: machbar, nicht schon in einem anderen Platz, möglichst nicht dieselbe wie zuletzt an diesem Platz
function pick(q, week, ctx, avoid) {
  const busy = new Set(q.slots.filter(s => !s.done).map(s => s.k));
  let pool = QUESTS.filter(x => !busy.has(x.k) && (!x.ok || x.ok(ctx)));
  if (pool.length > 1) pool = pool.filter(x => x.k !== avoid);
  const x = pool[hash(week + ":" + q.picks) % pool.length];
  q.picks++;
  return { k: x.k, p: 0, done: false };
}
// Woche weiterschalten: nur erledigte Plätze bekommen eine neue Aufgabe; leere oder unschaffbar gewordene werden sofort ersetzt. true = geändert
export function refreshQuests(q, ctx, now = Date.now()) {
  const week = weekKey(now); let changed = false;
  if (q.week !== week) {
    for (let i = 0; i < q.slots.length; i++) if (q.slots[i].done) q.slots[i] = pick(q, week, ctx, q.slots[i].k);
    q.week = week; changed = true;
  }
  for (let i = 0; i < q.slots.length; i++) { const s = q.slots[i], x = byKey[s.k]; if (!s.done && x.stuck?.(ctx, s)) { q.slots[i] = pick(q, week, ctx, s.k); changed = true; } }
  while (q.slots.length < QUEST_SLOTS) { q.slots.push(pick(q, week, ctx)); changed = true; }
  return changed;
}
// Ereignis verbuchen. Gibt die gerade erledigten Aufgaben zurück ({k, text, reward}); die Belohnung bucht der Aufrufer.
export function progressQuests(q, ev) {
  const out = [];
  for (const s of q.slots) {
    if (s.done) continue;
    const x = byKey[s.k]; if (!x) continue;
    const add = Math.max(0, x.add(ev, s) | 0);
    if (!add) continue;
    s.p = Math.min(x.goal, s.p + add);
    if (s.p >= x.goal) { s.done = true; q.done++; out.push({ k: s.k, text: x.text(x.goal), reward: x.reward }); }
  }
  return out;
}
