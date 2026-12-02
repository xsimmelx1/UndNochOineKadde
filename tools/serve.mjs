// Statischer Mini-Server für site/ (nur lokal, für Tests)
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
const root = new URL("../site/", import.meta.url).pathname.replace(/^\/(\w:)/, "$1");
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".json": "application/json", ".webmanifest": "application/manifest+json", ".txt": "text/plain; charset=utf-8" };
const port = +(process.argv[2] || 8765);
createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname); if (p.endsWith("/")) p += "index.html";
  const f = normalize(join(root, p)); if (!f.startsWith(normalize(root))) { res.writeHead(403).end(); return; }
  try { const b = await readFile(f); res.writeHead(200, { "content-type": types[extname(f)] || "application/octet-stream", "cache-control": "no-store" }).end(b); }
  catch { res.writeHead(404).end("404"); }
}).listen(port, "127.0.0.1", () => console.log("http://127.0.0.1:" + port));
