// node tools/raum/export.mjs <Ausgabeordner> <hof|keller|casino> <quer|hoch> – holt Geometrie und Bilder eines Raums aus dem Browser
import { createServer } from "node:http"; import { readFileSync, writeFileSync, mkdirSync } from "node:fs"; import { extname, join } from "node:path"; import { open, goto, sleep } from "../cdp.mjs";
const PH = process.env.SCANS;   // Ordner aus holen.py
const [out, ...jobs] = process.argv.slice(2), root = new URL("../../", import.meta.url).pathname.replace(/^\/(\w:)/, "$1"); let dir = "";
const type = { ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".css": "text/css", ".woff2": "font/woff2", ".jpg": "image/jpeg", ".png": "image/png", ".gltf": "application/json" };
const srv = createServer((q, r) => { const u = decodeURIComponent(q.url.split("?")[0]); if (q.method === "POST" && u.startsWith("/__put/")) { const b = []; q.on("data", x => b.push(x)).on("end", () => { writeFileSync(join(dir, u.slice(7).replace(/[^\w.]/g, "")), Buffer.concat(b)); r.end("ok"); }); return; }
  try { if (u.includes("..")) throw 0; const d = readFileSync(u.startsWith("/__ph/") ? join(PH, u.slice(6)) : join(root, u)); r.setHeader("content-type", type[extname(u)] || "application/octet-stream"); r.end(d); } catch { r.statusCode = 404; r.end(); } }).listen(8791, "127.0.0.1");
const b = await open({ gpu: true, port: 9511 }); await b.cmd("Network.disable");   // sonst laufen die Bilddaten zusätzlich über die Steuerverbindung
for (const j of jobs) { const [place, fmt] = j.split(":"); dir = join(out, `${place}-${fmt}`); mkdirSync(dir, { recursive: true }); await goto(b, "http://127.0.0.1:8791/tools/raum/export.html", 600); for (let i = 0; i < 40 && !await b.q("window.ready"); i++) await sleep(200);
  console.log(place, fmt, await b.q(`go(${JSON.stringify(place)},${JSON.stringify(fmt)}).then(x=>JSON.stringify(x),e=>"FEHLER "+e.stack)`)); }
await b.close(); srv.close(); process.exit(0);
