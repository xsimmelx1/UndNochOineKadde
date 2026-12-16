// Sprachen: Deutsch ist die Quelle (der Text im Code), weitere Sprachen sind Wörterbücher „deutscher Text → Übersetzung“.
// Statt jede Textstelle umzubauen, übersetzt ein MutationObserver jeden Text, sobald er auf der Seite erscheint
// (Textknoten und die Attribute aria-label/title/placeholder/alt). Das läuft vor dem Zeichnen – es blitzt nichts Deutsches auf.
// Schlüssel dürfen Platzhalter {0}, {1} … enthalten: sie stehen für beliebigen Text (Zahlen, Namen); eingesetzte Teile werden
// selbst wieder übersetzt (z. B. ein Spielart-Name im Satz). Elemente mit translate="no" (Spielernamen, Codes) bleiben, wie sie sind.
// Fehlt eine Übersetzung und ist localStorage „fk:i18nlog“ gesetzt, landet der Text in window.__i18nMissing (für die Tests).
// Wörterbücher werden nur geladen, wenn die Sprache gebraucht wird (auf Deutsch spart das beim ersten Öffnen 90 KB).
const DICTS = { de: null, en: null };
const LOAD = { en: () => import("./lang/en.js") };
const need = async l => { if (LOAD[l] && !DICTS[l]) DICTS[l] = (await LOAD[l]()).default; };
export const LANGS = [["auto", "Automatisch"], ["de", "Deutsch"], ["en", "English"]];
export let lang = "de";
export const locale = () => (lang === "de" ? "de-DE" : "en-GB");
// Zahlen mit Tausenderpunkt: Formatierer je Sprache einmal bauen – toLocaleString baut bei jedem Aufruf einen neuen
// (beim Hochzählen der Punkte am Spielende jedes Bild, gemessen ~80 ms am Handy)
const NF = new Map();
export const numFmt = n => { const l = locale(); let f = NF.get(l); if (!f) NF.set(l, f = new Intl.NumberFormat(l)); return f.format(n); };

// Systemsprache (erste passende aus navigator.languages), sonst Englisch
export function pickLang(setting) {
  if (setting && setting !== "auto" && setting in DICTS) return setting;
  for (const l of navigator.languages?.length ? navigator.languages : [navigator.language || ""]) { const k = String(l).slice(0, 2).toLowerCase(); if (k in DICTS) return k; }
  return "en";
}

// Sprache dieses Starts schon hier laden – vor dem ersten Bild, damit nichts Deutsches aufblitzt
try { await need(pickLang(JSON.parse(globalThis.localStorage?.getItem("fk:profil") || "null")?.settings?.lang)); } catch { /* ohne Wörterbuch bleibt es Deutsch */ }

let exact = new Map(), pats = [], cache = new Map();
const PH = /\{(\d+)\}/g;
function build(dict) {
  exact = new Map(); pats = []; cache = new Map();
  for (const [k, v] of Object.entries(dict || {})) {
    const key = norm(k);
    if (!/\{\d+\}/.test(key)) { exact.set(key, v); continue; }
    const order = [], lit = key.split(/\{\d+\}/);
    key.replace(PH, (_, i) => order.push(+i));
    const re = new RegExp("^" + lit.map(s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("(.+?)") + "$", "s");
    pats.push({ re, order, v, lit: Math.max(...lit.map(s => s.length)), pure: !/[A-Za-zÄÖÜäöüß]/.test(lit.join("")) });
  }
  pats.sort((a, b) => b.lit - a.lit);              // genauere Muster (mehr fester Text) zuerst
}
const norm = s => String(s).replace(/\s+/g, " ").trim();
const LETTER = /[A-Za-zÄÖÜäöüß]{2}|^[A-Za-zÄÖÜäöüß]$/, HEX = /^[0-9a-f…: ]{16,}$/i;
const missing = new Set();
const logOn = () => { try { return !!localStorage.getItem("fk:i18nlog"); } catch { return false; } };
let LOG = false;

const balanced = s => { let d = 0; for (const ch of s) { if (ch === "(") d++; else if (ch === ")" && --d < 0) return false; } return d === 0; };
// einen (getrimmten) Text übersetzen; null = keine Übersetzung
function look(t, depth = 0) {
  if (!LETTER.test(t) || HEX.test(t)) return t;
  const e = exact.get(t); if (e != null) return e;
  if (cache.has(t)) return cache.get(t);
  let out = null;
  for (const p of pats) {
    const m = p.re.exec(t); if (!m) continue;
    if (m.slice(1).some(c => !balanced(c))) continue;      // Muster nicht über Klammer-Grenzen (Listen „A (x), B (y)“)
    const got = m.slice(1).map(c => (depth < 7 ? look(c.trim(), depth + 1) : null));
    if (p.pure && got.some(x => x == null)) continue;      // nur Satzzeichen als Muster: alle Teile müssen bekannt sein
    const caps = got.map((x, i) => x ?? m[i + 1]);
    out = p.v.replace(PH, (_, i) => { const j = p.order.indexOf(+i); return j < 0 ? "" : caps[j]; });
    break;
  }
  // Aufzählungen („ · “, „ – “, „: “, „, “): Teile einzeln
  if (out == null && depth < 7) for (const sep of [" · ", " – ", ": ", ", "]) {
    if (!t.includes(sep)) continue;
    const parts = t.split(sep), tr = parts.map(x => (x.trim() ? look(x.trim(), depth + 1) : x));
    if (tr.every(x => x != null)) { out = tr.join(sep); break; }
  }
  // Zahl vorn oder hinten („Rot 8“, „6 Stark“, „Joker +4 4“)
  if (out == null && depth < 7) {
    let m = /^(.*\S)\s([-+−]?\d[\d.,]*)$/.exec(t); if (m) { const h = look(m[1], depth + 1); if (h != null) out = h + " " + m[2]; }
    if (out == null && (m = /^([-+−×]?\d[\d.,]*\.?)\s(.+)$/.exec(t))) { const r = look(m[2], depth + 1); if (r != null) out = m[1] + " " + r; }
  }
  // kurze Bezeichnung aus zwei, drei bekannten Wörtern („Aussetzen Rot“)
  if (out == null && depth < 7 && /^\S+( \S+){1,2}$/.test(t)) {
    const w = t.split(" "), tr = w.map(x => look(x, depth + 1));
    if (tr.every(x => x != null)) out = tr.join(" ");
  }
  if (cache.size > 3000) cache.clear();
  cache.set(t, out);
  if (out == null && LOG && depth === 0 && !missing.has(t)) { missing.add(t); window.__i18nMissing = [...missing]; console.debug("i18n-miss", t); }
  return out;
}
// öffentlich: Text übersetzen (für Teilen-Texte, Dateinamen, Leinwand-Text …); unbekannt → unverändert
export function t(s) {
  if (lang === "de" || s == null) return s;
  const src = String(s), core = norm(src); if (!core) return src;
  const r = look(core); if (r == null) return src;
  const lead = /^\s/.test(src) ? " " : "", tail = /\s$/.test(src) ? " " : "";
  return lead + r + tail;
}

// ---------- Seite übersetzen ----------
const done = new WeakMap();                         // Knoten → { src, out } (für Sprachwechsel zurück)
const ATTRS = ["aria-label", "title", "placeholder", "alt"];
const skip = el => !el || el.closest?.('[translate="no"],script,style,textarea');
function fixText(n) {
  const d = done.get(n);
  if (d && n.data === d.out) return;               // schon übersetzt (eigene Änderung)
  const src = n.data;
  if (!LETTER.test(src) || skip(n.parentElement)) return;
  const out = t(src);
  done.set(n, { src, out });
  if (out !== src) n.data = out;
}
const attrDone = new WeakMap();
function fixAttr(el, a) {
  const v = el.getAttribute(a); if (!v || !LETTER.test(v) || skip(el)) return;
  let m = attrDone.get(el); if (!m) attrDone.set(el, m = {});
  if (m[a] && m[a].out === v) return;
  const out = t(v); m[a] = { src: v, out };
  if (out !== v) el.setAttribute(a, out);
}
const SVG_NS = "http://www.w3.org/2000/svg";
const inSvg = { acceptNode: n => (n.parentNode?.namespaceURI === SVG_NS ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) };
function walk(root) {
  if (root.nodeType === 3) return fixText(root);
  if (root.nodeType !== 1 || skip(root) || root.parentNode?.namespaceURI === SVG_NS) return;
  for (const a of ATTRS) if (root.hasAttribute(a)) fixAttr(root, a);
  // Innenleben von SVGs (Kartenbilder, Symbole: Hunderte Knoten je Hand) überspringen – dort steht kein Text zum Übersetzen;
  // das <svg> selbst wird geprüft (aria-label)
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, inSvg);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    if (n.nodeType === 3) fixText(n);
    else for (const a of ATTRS) if (n.hasAttribute(a)) fixAttr(n, a);
  }
}
let spent = 0;                                     // Messung: Gesamtzeit der Übersetzung (window.__i18nMs, für Lag-Prüfungen)
// erst beim Start angelegt (setLang): so lässt sich die Datei auch ohne Browser laden (Node-Tests über store.js)
let obs = null;
const onMut = ms => {
  if (lang === "de") return;
  const t0 = performance.now();
  for (const m of ms) {
    if (m.type === "characterData") fixText(m.target);
    else if (m.type === "attributes") fixAttr(m.target, m.attributeName);
    else for (const n of m.addedNodes) walk(n);
  }
  spent += performance.now() - t0; window.__i18nMs = spent;
};
// zurück zum Original (für den Wechsel auf Deutsch oder eine andere Sprache)
function restore(root) {
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    if (n.nodeType === 3) { const d = done.get(n); if (d && n.data === d.out) n.data = d.src; done.delete(n); }
    else { const m = attrDone.get(n); if (m) { for (const a in m) if (n.getAttribute(a) === m[a].out) n.setAttribute(a, m[a].src); attrDone.delete(n); } }
  }
}

let started = false;
// aktuelle Sprache – auch schon vor setLang (beim allerersten Start: Systemsprache, z. B. für den Zufallsnamen)
export const curLang = () => (started ? lang : pickLang("auto"));
export function setLang(setting) {
  const next = pickLang(setting);
  LOG = logOn();
  if (started && next === lang) return lang;
  if (LOAD[next] && !DICTS[next]) { need(next).then(() => setLang(setting), () => { }); if (started) return lang; }
  if (started) { obs.takeRecords(); restore(document.body); }
  lang = next; build(DICTS[lang]);
  document.documentElement.lang = lang;
  // auf Deutsch gibt es nichts zu übersetzen: dann gar nicht beobachten (sonst Protokoll jeder Änderung am Tisch)
  obs ??= new MutationObserver(onMut); started = true;
  if (lang === "de") obs.disconnect();
  else { obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS }); walk(document.body); }
  return lang;
}
