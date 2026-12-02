// Screenshot einer Seite: node tools/shot.mjs <pfad> <datei.png> [breite] [höhe]
import { open, goto, sleep } from "./cdp.mjs";
const [path, file, w = 390, h = 844] = process.argv.slice(2);
const b = await open({ w: +w, h: +h });
try { await goto(b, "http://127.0.0.1:8765/" + path, 1500); await b.shot(file); console.log(b.realErrors().join("\n") || "keine Fehler"); }
finally { b.close(); }
