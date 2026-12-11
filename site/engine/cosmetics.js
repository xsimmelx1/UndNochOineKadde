// Sammlung: Kartenrücken, Avatar-Rahmen und Spielmatten. Nur durch Spielen freischaltbar – nichts davon ist kaufbar,
// und es ändert am Spiel nichts. Freigeschaltet bleibt freigeschaltet (alle Bedingungen hängen an Werten, die nie sinken).
import { levelOf } from "./progress.js";

const lv = p => levelOf(p.exp || 0).level;
const st = (p, k) => p.stats?.[k] || 0;
const R = (text, test) => ({ text, test });
export const COSMETICS = {
  back: [
    { key: "klassik", name: "Klassik" },
    { key: "rubin", name: "Rubin", req: R("Gewinne 10 Partien", p => st(p, "wins") >= 10) },
    { key: "smaragd", name: "Smaragd", req: R("Spiele 5 gewertete Tagesdecks", p => st(p, "dailyPlayed") >= 5) },
    { key: "holz", name: "Holz", req: R("Erreiche Level 8", p => lv(p) >= 8) },
    { key: "nacht", name: "Mitternacht", req: R("Löse 10 Rätsel", p => st(p, "puzzles") >= 10) },
    { key: "sterne", name: "Sternbild", req: R("Sammle 5 Modus-Sterne", p => st(p, "stars") >= 5) },
    { key: "regenbogen", name: "Regenbogen", req: R("Schaffe 10 Wochenaufgaben", p => st(p, "questsDone") >= 10) },
    { key: "gold", name: "Gold", req: R("Hole in einem Modus alle 3 Sterne", p => st(p, "star3") >= 1) },
  ],
  frame: [
    { key: "none", name: "Ohne" },
    { key: "bronze", name: "Bronze", req: R("Erreiche die Bronze-Medaille (100 Trophäen)", p => (p.trophies?.best || 0) >= 100) },
    { key: "silber", name: "Silber", req: R("Erreiche die Silber-Medaille (500 Trophäen)", p => (p.trophies?.best || 0) >= 500) },
    { key: "gold", name: "Gold", req: R("Erreiche die Gold-Medaille (1.000 Trophäen)", p => (p.trophies?.best || 0) >= 1000) },
    { key: "stern", name: "Sterne", req: R("Hole in 3 Modi alle 3 Sterne", p => st(p, "star3") >= 3) },
    { key: "regenbogen", name: "Regenbogen", req: R("Löse alle 25 Rätsel", p => st(p, "puzzles") >= 25) },
  ],
  mat: [
    { key: "none", name: "Ohne" },
    { key: "gruen", name: "Grün", req: R("Spiele 5 Partien", p => st(p, "games") >= 5) },
    { key: "blau", name: "Blau", req: R("Gewinne 3 Partien", p => st(p, "wins") >= 3) },
    { key: "rot", name: "Rot", req: R("Gewinne 3 Partien in Folge", p => st(p, "bestStreak") >= 3) },
    { key: "lila", name: "Lila", req: R("Spiele ein Turnier zu Ende", p => st(p, "tournaments") >= 1) },
    { key: "nachtblau", name: "Nachtblau", req: R("Gewinne ein gewertetes Tagesdeck", p => st(p, "dailyWins") >= 1) },
  ],
};
// Mattenfarben (innen, außen) – hier statt in scene3d.js, damit die Sammlung sie ohne 3D-Code zeigen kann
export const MAT_COLORS = { gruen: ["#3aa66a", "#17633a"], blau: ["#4a8be8", "#1d4a9a"], rot: ["#d24656", "#7a1424"], lila: ["#9562dc", "#4a2788"], nachtblau: ["#33467a", "#0f1730"] };
export const FACES = 12;                                           // Gesicht 0 = aus deinem Namen, 1–11 feste Varianten
export const faceSeed = (name, i) => (i ? "Gesicht-" + i : name);
export const LOOK_DEFAULT = { back: "klassik", frame: "none", mat: "none", face: 0 };
export const isUnlocked = (p, kind, key) => { const it = COSMETICS[kind]?.find(x => x.key === key); return !!it && (!it.req || it.req.test(p)); };
// alle freigeschalteten als "kind:key"
export const unlockedSet = p => new Set(Object.entries(COSMETICS).flatMap(([kind, list]) => list.filter(x => !x.req || x.req.test(p)).map(x => kind + ":" + x.key)));
// Was ist durch eine Änderung neu dazugekommen? (vorher/nachher als Set)
export const newlyUnlocked = (before, after) => [...after].filter(k => !before.has(k)).map(k => { const [kind, key] = k.split(":"); return { kind, key, name: COSMETICS[kind].find(x => x.key === key).name }; });
// gültige Auswahl: nur Freigeschaltetes, sonst Standard
export function lookOf(p) {
  const l = p.look || {}, out = { ...LOOK_DEFAULT };
  for (const kind of ["back", "frame", "mat"]) if (isUnlocked(p, kind, l[kind])) out[kind] = l[kind];
  out.face = Number.isInteger(l.face) && l.face >= 0 && l.face < FACES ? l.face : 0;
  return out;
}
export const KIND_NAMES = { back: "Kartenrücken", frame: "Avatar-Rahmen", mat: "Spielmatte" };
