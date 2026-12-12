// Live-Server: Schnelles Spiel – zwei Suchende über den echten Matchmaker, Raum startet von selbst, Partie bis zum Ende.
// Aufruf: node tools/livequicktest.mjs [https://…workers.dev]
import { findMatch, connectRoom } from "../site/engine/remote.js";
import { createClient } from "../site/engine/client.js";
const BASE = process.argv[2] || "https://api.unokspiel.workers.dev", ORIGIN = "https://xsimmelx1.github.io";
class WS extends WebSocket { constructor(u) { super(u, { headers: { Origin: ORIGIN } }); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms = 30000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error("Zeit um"); await sleep(50); } };
function seat(R) {
  const cl = createClient({ cfg: R.start.cfg }); let busy = false;
  R.link.on(m => { if (m.t !== "ev") return; cl.take(m); const v = cl.view;
    if (busy || !v || v.finished || v.lastOpen || v.out[v.me] || (v.pend ? v.pend.p : v.cur) !== v.me) return;
    const L = cl.legal.filter(a => !["catch", "call", "jump"].includes(a.t)); if (!L.length) return;
    const a = L.find(x => x.t === "play") || L.find(x => x.t === "draw") || L[0];
    busy = true; setTimeout(() => { busy = false; R.link.send(a.t === "give" ? { t: "give", ids: null } : a.t === "play" && cl.cards[a.id].c < 0 ? { ...a, color: 1 } : a); }, 200); });
  R.link.start();
}
const t0 = Date.now(), mode = process.argv[3] || "paar";
const F1 = findMatch({ base: BASE, mode, m: 1, WS }); await sleep(500);
const F2 = findMatch({ base: BASE, mode, m: 1, WS });
await until(() => F1.wait?.n === 2 && F2.wait?.n === 2, 8000); console.log("beide in der Schlange, 2 von", F1.wait.size);
await until(() => F1.state === "matched" && F2.state === "matched", 25000);
console.log("gefunden nach", Math.round((Date.now() - t0) / 1000), "s · Raum", F1.code, "gleich:", F1.code === F2.code);
const A = connectRoom({ base: BASE, code: F1.code, name: "Test A", ticket: F1.ticket, commit: F1.commit, seed: "a1a1a1a1a1a1a1a1", WS }), B = connectRoom({ base: BASE, code: F2.code, name: "Test B", ticket: F2.ticket, commit: F2.commit, seed: "b2b2b2b2b2b2b2b2", WS });
await until(() => A.link && B.link, 15000);
console.log("Start von selbst · Einsatz", A.start.stake, "· Bots", A.start.levels.filter(Boolean).length);
seat(A); seat(B);
await until(() => A.state === "done" && B.state === "done" && A.verified !== null && B.verified !== null, 400000);
console.log("Ende nach", Math.round((Date.now() - t0) / 1000), "s · nachgerechnet", A.verified, B.verified, "· gleiche Wertung", JSON.stringify(A.final.ranking) === JSON.stringify(B.final.ranking));
A.close(); B.close(); process.exit(A.verified && B.verified ? 0 : 1);
