// Syntaxprüfung: alle JS-Module unter site/ und Inline-Skripte der HTML-Seiten mit node --check
import { readFileSync, writeFileSync, unlinkSync, readdirSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os"; import { join } from "node:path";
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
console.log(n + " Dateien/Skripte geprüft, " + bad + " Fehler"); process.exit(bad ? 1 : 0);
