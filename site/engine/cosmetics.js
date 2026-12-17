// Sammlung: Kartenrücken, Avatar-Rahmen und Spielmatten – reines Aussehen, nichts davon ändert das Spiel.
// Ein Teil wird durchs Spielen freigeschaltet (req), der Rest steht im Shop (shop: Preis in Chips + Mindest-Level).
// Chips selbst sind nie kaufbar. Freigeschaltet bleibt freigeschaltet (Bedingungen hängen an Werten, die nie sinken;
// Gekauftes steht in p.owned).
import { levelOf } from "./progress.js";
import { CAST } from "./pokercast.js";

const lv = p => levelOf(p.exp || 0).level;
const st = (p, k) => p.stats?.[k] || 0;
const R = (text, test) => ({ text, test });
// Gaunerbuch: alle acht Figuren eines Ortes mindestens einmal am Pokertisch ausgenommen
const book = (p, at) => CAST.filter(c => c.at === at).every(c => p.poker?.foes?.[c.n]?.out > 0);
// Shop-Preise: billig früh, teuer erst spät freigegeben – ein einzelner Glückssieg (×80 bringt grob 10.000) kauft nicht alles
const $ = (price, level) => ({ price, level });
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
    { key: "kirsche", name: "Kirsche", shop: $(1500, 3) },
    { key: "ozean", name: "Ozean", shop: $(3000, 5) },
    { key: "lava", name: "Lava", shop: $(6000, 7) },
    { key: "karo", name: "Karo", shop: $(9000, 9) },
    { key: "taverne", name: "Taverne", shop: $(4000, 6) },
    { key: "lofi", name: "Lofi", shop: $(5000, 6) },
    { key: "spielhalle", name: "Spielhalle", shop: $(12000, 9) },
    { key: "weltall", name: "Weltall", shop: $(18000, 11) },
    { key: "neon", name: "Neon", shop: $(20000, 12) },
    { key: "diamant", name: "Diamant", shop: $(50000, 16) },
  ],
  frame: [
    { key: "none", name: "Ohne" },
    { key: "bronze", name: "Bronze", req: R("Erreiche die Bronze-Medaille (100 Trophäen)", p => (p.trophies?.best || 0) >= 100) },
    { key: "silber", name: "Silber", req: R("Erreiche die Silber-Medaille (500 Trophäen)", p => (p.trophies?.best || 0) >= 500) },
    { key: "gold", name: "Gold", req: R("Erreiche die Gold-Medaille (1.000 Trophäen)", p => (p.trophies?.best || 0) >= 1000) },
    { key: "stern", name: "Sterne", req: R("Hole in 3 Modi alle 3 Sterne", p => st(p, "star3") >= 3) },
    { key: "regenbogen", name: "Regenbogen", req: R("Löse alle 25 Rätsel", p => st(p, "puzzles") >= 25) },
    { key: "blech", name: "Blech", req: R("Nimm im Hinterhof alle 8 Gauner aus", p => book(p, "hof")) },
    { key: "messing", name: "Messing", req: R("Nimm im Keller alle 8 Gauner aus", p => book(p, "keller")) },
    { key: "samt", name: "Samt", req: R("Nimm im Casino alle 8 Gauner aus", p => book(p, "casino")) },
    { key: "fuenf", name: "Fünf Asse", req: R("Spiele die Story durch", p => !!p.story?.stars?.every(x => x > 0)) },
    { key: "kupfer", name: "Kupfer", shop: $(2000, 4) },
    { key: "jade", name: "Jade", shop: $(4000, 6) },
    { key: "rubin", name: "Rubin", shop: $(8000, 8) },
    { key: "saphir", name: "Saphir", shop: $(15000, 11) },
    { key: "diamant", name: "Diamant", shop: $(40000, 15) },
  ],
  mat: [
    { key: "none", name: "Ohne" },
    { key: "gruen", name: "Grün", req: R("Spiele 5 Partien", p => st(p, "games") >= 5) },
    { key: "blau", name: "Blau", req: R("Gewinne 3 Partien", p => st(p, "wins") >= 3) },
    { key: "rot", name: "Rot", req: R("Gewinne 3 Partien in Folge", p => st(p, "bestStreak") >= 3) },
    { key: "lila", name: "Lila", req: R("Spiele ein Turnier zu Ende", p => st(p, "tournaments") >= 1) },
    { key: "nachtblau", name: "Nachtblau", req: R("Gewinne ein gewertetes Tagesdeck", p => st(p, "dailyWins") >= 1) },
    { key: "orange", name: "Orange", shop: $(800, 2) },
    { key: "tuerkis", name: "Türkis", shop: $(1200, 3) },
    { key: "pink", name: "Pink", shop: $(1500, 4) },
    { key: "schiefer", name: "Schiefer", shop: $(2500, 6) },
    { key: "taverne", name: "Taverne", shop: $(1800, 4) },
    { key: "lofi", name: "Lofi", shop: $(2200, 5) },
    { key: "spielhalle", name: "Spielhalle", shop: $(3500, 7) },
    { key: "weltall", name: "Weltall", shop: $(5000, 8) },
    { key: "gold", name: "Gold", shop: $(12000, 10) },
  ],
};
// Mattenfarben (innen, außen) – hier statt in scene3d.js, damit die Sammlung sie ohne 3D-Code zeigen kann
export const MAT_COLORS = { gruen: ["#3aa66a", "#17633a"], blau: ["#4a8be8", "#1d4a9a"], rot: ["#d24656", "#7a1424"], lila: ["#9562dc", "#4a2788"], nachtblau: ["#33467a", "#0f1730"],
  orange: ["#f08a2c", "#9a4a0c"], tuerkis: ["#2cc4b8", "#0d6e68"], pink: ["#ee6aa8", "#94244f"], schiefer: ["#66707e", "#2c323b"], gold: ["#e8c45a", "#8a6414"],
  taverne: ["#9a5a2c", "#4a2410"], lofi: ["#c9a6c8", "#6a5486"], spielhalle: ["#3a3f9c", "#12123c"], weltall: ["#3d3a78", "#0b0a24"] };
export const FACES = 12;                                           // Gesicht 0 = aus deinem Namen, 1–11 feste Varianten
export const faceSeed = (name, i) => (i ? "Gesicht-" + i : name);
export const LOOK_DEFAULT = { back: "klassik", frame: "none", mat: "none", face: 0 };
const owns = (p, kind, key) => Array.isArray(p.owned) && p.owned.includes(kind + ":" + key);
const has = (p, kind, it) => it.shop ? owns(p, kind, it.key) : !it.req || it.req.test(p);
export const isUnlocked = (p, kind, key) => { const it = COSMETICS[kind]?.find(x => x.key === key); return !!it && has(p, kind, it); };
// alle freigeschalteten als "kind:key"
export const unlockedSet = p => new Set(Object.entries(COSMETICS).flatMap(([kind, list]) => list.filter(x => has(p, kind, x)).map(x => kind + ":" + x.key)));
// Shop: alle Artikel ("kind:key" → Eintrag)
export const SHOP_IDS = Object.entries(COSMETICS).flatMap(([kind, list]) => list.filter(x => x.shop).map(x => kind + ":" + x.key));
export const shopItem = (kind, key) => COSMETICS[kind]?.find(x => x.key === key && x.shop) || null;
// Kaufen: Level erreicht, genug Chips, noch nicht im Besitz. Zieht die Chips ab und trägt den Artikel ein.
// Liefert { ok, why: "owned" | "level" | "debt" | "chips" | "unknown", missing }.
export function buyItem(p, kind, key) {
  const it = shopItem(kind, key);
  if (!it) return { ok: false, why: "unknown" };
  if (owns(p, kind, key)) return { ok: false, why: "owned" };
  if (lv(p) < it.shop.level) return { ok: false, why: "level" };
  if (p.wallet?.debt > 0) return { ok: false, why: "debt" };       // erst den Kredithai bezahlen
  const chips = p.wallet?.chips || 0;
  if (chips < it.shop.price) return { ok: false, why: "chips", missing: it.shop.price - chips };
  p.wallet.chips = chips - it.shop.price;
  p.owned = [...(Array.isArray(p.owned) ? p.owned : []), kind + ":" + key];
  return { ok: true };
}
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
