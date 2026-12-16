// Syntaxprüfung: alle JS-Module unter site/ und Inline-Skripte der HTML-Seiten mit node --check
import { readFileSync, writeFileSync, unlinkSync, readdirSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os"; import { join, dirname } from "node:path";
const root = new URL("../site/", import.meta.url).pathname.replace(/^\/(\w:)/, "$1");
const walk = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
let n = 0, bad = 0;
const check = (f, label) => { n++; try { execFileSync(process.execPath, ["--check", f], { stdio: "pipe" }); } catch (e) { bad++; console.log(label + ":\n" + String(e.stderr).split("\n").slice(0, 6).join("\n")); } };
for (const f of walk(root)) {
  if (f.endsWith(".js") && !f.includes("vendor")) check(f, f);
  if (f.endsWith(".html")) { let i = 0; for (const m of readFileSync(f, "utf8").matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)) { i++; if (/json/.test(m[1])) continue;
    const t = join(tmpdir(), `fkcheck${i}.mjs`); writeFileSync(t, m[2]); check(t, f + " Skript " + i); unlinkSync(t); } }
}
// doppelte Funktionsnamen je Datei (fremde Bibliotheken wie three.js ausgenommen)
for (const f of walk(root).filter(f => f.endsWith(".js") && !f.includes("vendor"))) { const names = [...readFileSync(f, "utf8").matchAll(/^(?:export )?(?:async )?function (\w+)/gm)].map(m => m[1]);
  const dup = names.filter((x, i) => names.indexOf(x) !== i); if (dup.length) { bad++; console.log("Doppelte Funktion in " + f + ": " + dup.join(", ")); } }
// Offline-Liste im Service Worker: jede App-Datei drin (sonst fehlt sie offline), jeder Eintrag existiert
{
  const sw = readFileSync(join(root, "sw.js"), "utf8");
  const listed = new Set([...sw.matchAll(/"((?:ui|engine|vendor|assets)\/[^"]+|index\.html|manifest\.webmanifest)"/g)].map(m => m[1]));
  for (const m of sw.matchAll(/\[([^\]]*)\]\.map\(n => `assets\/sfx\/\$\{n\}\.mp3`\)/g)) for (const x of m[1].matchAll(/"(\w+)"/g)) listed.add(`assets/sfx/${x[1]}.mp3`);
  const rel = f => f.slice(root.length).replace(/\\/g, "/").replace(/^\//, "");
  const app = walk(root).map(rel).filter(f => /^(ui|engine)\/.*\.js$/.test(f) && f !== "engine/runner.js");   // runner.js: nur Tests
  for (const f of app) if (!listed.has(f)) { bad++; console.log("sw.js: fehlt in der Offline-Liste: " + f); }
  for (const f of listed) { try { statSync(join(root, f)); } catch { bad++; console.log("sw.js: Datei gibt es nicht: " + f); } }
}
// Fassung in sw.js, index.html (fk-version) und in den Einstellungen gleich – sonst fragt jeder Start alle Dateien einzeln ab
{
  const V = readFileSync(join(root, "sw.js"), "utf8").match(/const V = "(fk-([\d.]+))"/);
  if (!readFileSync(join(root, "index.html"), "utf8").includes(`name="fk-version" content="${V[1]}"`)) { bad++; console.log("index.html: fk-version passt nicht zu sw.js " + V[1]); }
  if (!readFileSync(join(root, "ui/settings.js"), "utf8").includes(`Version ${V[2]}`)) { bad++; console.log("settings.js: Versionstext passt nicht zu sw.js " + V[2]); }
}
// index.html lädt alle fest importierten Module vorab (modulepreload): Liste = Importgraph ab ui/app.js
{
  const seen = new Set(), rel = f => f.slice(root.length).replace(/\\/g, "/").replace(/^\//, "");
  const walkImp = f => { if (seen.has(f)) return; seen.add(f);
    for (const m of readFileSync(f, "utf8").matchAll(/^\s*import\s+(?:[^"']*?\s+from\s+)?["']([^"']+)["']/gm)) walkImp(join(dirname(f), m[1])); };
  walkImp(join(root, "ui/app.js"));
  const html = readFileSync(join(root, "index.html"), "utf8"), pre = new Set([...html.matchAll(/rel="modulepreload" href="([^"]+)"/g)].map(m => m[1]));
  const need = new Set([...seen].map(rel));
  for (const f of need) if (!pre.has(f)) { bad++; console.log("index.html: modulepreload fehlt für " + f); }
  for (const f of pre) if (!need.has(f)) { bad++; console.log("index.html: modulepreload überflüssig: " + f); }
}
// three.min.js enthält nur die genutzten Teile: jeder THREE.-Name aus scene3d.js/3d.html muss exportiert sein
{
  const min = readFileSync(join(root, "vendor/three/three.min.js"), "utf8"), tail = min.slice(min.lastIndexOf("export{"));
  const exp = new Set([...tail.matchAll(/ as (\w+)/g)].map(m => m[1]));
  const used = new Set(["ui/scene3d.js", "ui/pokerscene.js", "ui/pokerrooms.js", "dev/3d.html"].flatMap(f => [...readFileSync(join(root, f), "utf8").matchAll(/THREE\.(\w+)/g)].map(m => m[1])));
  for (const u of used) if (!exp.has(u)) { bad++; console.log("three.min.js: fehlt " + u + " (vendor/three/BAU.txt)"); }
  if (exp.size < 20) { bad++; console.log("three.min.js: Exportliste nicht gefunden"); }
}
console.log(n + " Dateien/Skripte geprüft, " + bad + " Fehler"); process.exit(bad ? 1 : 0);
