// Live-Server prüfen: zwei Clients spielen eine ganze Partie über den echten Cloudflare-Server und rechnen nach.
// Aufruf: node tools/livetest.mjs [https://…workers.dev]   (schickt Origin der App mit, wie ein Browser)
import { createRoomOnServer, connectRoom } from "../site/engine/remote.js";
import { createClient } from "../site/engine/client.js";
const BASE = process.argv[2] || "https://unok-server.unokspiel.workers.dev", ORIGIN = "https://xsimmelx1.github.io";
const f0 = globalThis.fetch; globalThis.fetch = (u, o = {}) => f0(u, { ...o, headers: { ...(o.headers || {}), Origin: ORIGIN } });
class WS extends WebSocket { constructor(u) { super(u, { headers: { Origin: ORIGIN } }); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms = 30000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error("Zeit um"); await sleep(30); } };
function seat(R) {
  const cl = createClient({ cfg: R.start.cfg }); let busy = false;
  R.link.on(m => {
    if (m.t !== "ev") return; cl.take(m); const v = cl.view;
    if (busy || !v || v.finished || v.lastOpen || v.out[v.me] || (v.pend ? v.pend.p : v.cur) !== v.me) return;
    const L = cl.legal.filter(a => !["catch", "call", "jump"].includes(a.t)); if (!L.length) return;
    const a = L.find(x => x.t === "play") || L.find(x => x.t === "draw") || L[0];
    busy = true; setTimeout(() => { busy = false; R.link.send(a.t === "give" ? { t: "give", ids: null } : a.t === "play" && cl.cards[a.id].c < 0 ? { ...a, color: 1 } : a); }, 200);
  });
  R.link.start(); return cl;
}
const t0 = Date.now();
const { code } = await createRoomOnServer(BASE, { mode: "grund", n: 3, bot: "leicht" });
console.log("Raum", code);
const A = connectRoom({ base: BASE, code, name: "Test A", seed: "aaaaaaaaaaaaaaaa", WS });
await until(() => A.lobby);
const B = connectRoom({ base: BASE, code, name: "Test B", seed: "bbbbbbbbbbbbbbbb", WS });
await until(() => B.lobby && A.lobby.seats.filter(Boolean).length === 2);
console.log("Lobby ok, B auf Platz", B.you);
A.startGame(); await until(() => A.link && B.link);
seat(A); const cb = seat(B);
await sleep(3000); const tok = B.token; B.drop();                     // Verbindungsabbruch mitten in der Partie
await until(() => B.state === "play" || B.state === "done"); console.log("Wiederverbunden:", B.token === tok && B.you === 1);
await until(() => A.state === "done" && B.state === "done" && A.verified !== null && B.verified !== null, 400000);
console.log("Ende nach", Math.round((Date.now() - t0) / 1000), "s · Züge", A.end.log.length, "· nachgerechnet A", A.verified, "B", B.verified, "· gleiche Wertung", JSON.stringify(A.final.ranking) === JSON.stringify(B.final.ranking));
A.close(); B.close(); process.exit(A.verified && B.verified ? 0 : 1);
