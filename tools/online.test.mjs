// Ende-zu-Ende ohne Browser: echter lokaler Testserver (tools/devserver.mjs) + zwei Clients (site/engine/remote.js) über WebSocket
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRoomOnServer, connectRoom, findMatch } from "../site/engine/remote.js";
import { createClient } from "../site/engine/client.js";

const PORT = 8799, BASE = `http://127.0.0.1:${PORT}`;
let srv;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms = 20000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error("Zeit um"); await sleep(20); } };
before(async () => {
  srv = spawn(process.execPath, [new URL("./devserver.mjs", import.meta.url).pathname.replace(/^\/(\w:)/, "$1"), String(PORT)], { stdio: "pipe" });
  await new Promise((res, rej) => { srv.stdout.on("data", d => String(d).includes("http://") && res()); srv.on("exit", c => rej(new Error("Server weg " + c))); });
});
after(() => srv?.kill());

// Spieler am „Tisch“: handelt nur nach seiner Sicht
function seat(R) {
  const cl = createClient({ cfg: R.start.cfg }); let busy = false;
  R.link.on(m => {
    if (m.t !== "ev") return; cl.take(m); const v = cl.view;
    if (busy || !v || v.finished || v.lastOpen || v.out[v.me] || (v.pend ? v.pend.p : v.cur) !== v.me) return;
    const L = cl.legal.filter(a => !["catch", "call", "jump"].includes(a.t)); if (!L.length) return;
    const a = L.find(x => x.t === "play") || L.find(x => x.t === "draw") || L[0];
    busy = true; setTimeout(() => { busy = false; R.link.send(a.t === "give" ? { t: "give", ids: null } : a.t === "play" && cl.cards[a.id].c < 0 ? { ...a, color: 1 } : a); }, 30);
  });
  R.link.start(); return cl;
}

test("Raum anlegen, zwei Spieler über WebSocket, Partie bis zum Ende, beide rechnen nach (fair)", { timeout: 240000 }, async () => {
  const { code, commit } = await createRoomOnServer(BASE, { mode: "grund", n: 3, bot: "leicht" });
  const A = connectRoom({ base: BASE, code, name: "Anna", seed: "aaaaaaaaaaaaaaaa" });
  await until(() => A.lobby);
  const B = connectRoom({ base: BASE, code, name: "Ben", seed: "bbbbbbbbbbbbbbbb" });
  await until(() => B.lobby && A.lobby.seats.filter(Boolean).length === 2);
  assert.equal(A.lobby.commit, commit); assert.equal(B.you, 1);
  A.startGame();
  await until(() => A.link && B.link);
  assert.deepEqual(A.start.levels.map(Boolean), [false, false, true]);
  seat(A); seat(B);
  await until(() => A.state === "done" && B.state === "done" && A.verified !== null && B.verified !== null, 200000);
  assert.equal(A.verified, true); assert.equal(B.verified, true);
  assert.ok(A.final.finished); assert.deepEqual(A.final.ranking, B.final.ranking);
  A.close(); B.close();
});

test("Verbindung bricht ab: Client verbindet sich selbst neu und spielt auf seinem Platz weiter", { timeout: 240000 }, async () => {
  const { code } = await createRoomOnServer(BASE, { mode: "grund", n: 2 });
  const A = connectRoom({ base: BASE, code, name: "Anna" });
  await until(() => A.lobby);
  const B = connectRoom({ base: BASE, code, name: "Ben" });
  await until(() => A.lobby.seats.filter(Boolean).length === 2);
  A.startGame(); await until(() => A.link && B.link);
  seat(A); seat(B);
  await sleep(1500);
  const tok = B.token; B.drop();
  await until(() => B.state === "reconnecting");
  await until(() => B.state === "play" || B.state === "done");
  assert.equal(B.token, tok); assert.equal(B.you, 1);
  await until(() => A.state === "done" && B.state === "done" && B.verified !== null, 200000);
  assert.equal(B.verified, true);
  A.close(); B.close();
});

test("Beitritt zu unbekanntem Raum und zu laufender Partie wird abgewiesen; Anlegen mit falschem Modus scheitert", { timeout: 60000 }, async () => {
  await assert.rejects(createRoomOnServer(BASE, { mode: "nix" }));
  const X = connectRoom({ base: BASE, code: "ZZZZZ", name: "X" });
  await until(() => X.state === "closed", 15000);
  assert.equal(X.error, "nicht erreichbar");
  const { code } = await createRoomOnServer(BASE, { mode: "grund", n: 2 });
  const A = connectRoom({ base: BASE, code, name: "Anna" }); await until(() => A.lobby);
  A.startGame(); await until(() => A.link);
  const C = connectRoom({ base: BASE, code, name: "Cleo" });
  await until(() => C.state === "closed");
  assert.equal(C.error, "läuft schon");
  A.close();
});

test("Schnelles Spiel: zwei Suchende finden sich, Raum startet von selbst mit Einsatz, nur mit Eintrittskarte, Partie bis zum Ende", { timeout: 240000 }, async () => {
  const F1 = findMatch({ base: BASE, mode: "grund", m: 4 }); await sleep(300);
  const F2 = findMatch({ base: BASE, mode: "grund", m: 4 });
  const other = findMatch({ base: BASE, mode: "paar", m: 4 });       // andere Schlange
  await until(() => F1.wait?.n === 2 && F2.wait?.n === 2, 5000);
  assert.equal(other.wait?.n, 1);
  await until(() => F1.state === "matched" && F2.state === "matched", 20000);
  assert.equal(F1.code, F2.code);
  other.cancel();
  assert.ok(F1.ticket && F2.ticket && F1.ticket !== F2.ticket, "je eine Eintrittskarte");
  // nur mit dem Code (ohne Karte) kommt niemand hinein
  const X = connectRoom({ base: BASE, code: F1.code, name: "Fremd" });
  await until(() => X.state === "closed", 5000); assert.equal(X.error, "kein Zutritt");
  // wie die App: eigener Seed (geht mit hello, weil der Fingerabdruck vom Matchmaker kommt) – Nachrechnen prüft, dass er im Deck ist
  const A = connectRoom({ base: BASE, code: F1.code, name: "Anna", ticket: F1.ticket, commit: F1.commit, seed: "a1a1a1a1a1a1a1a1" });
  const B = connectRoom({ base: BASE, code: F2.code, name: "Ben", ticket: F2.ticket, commit: F2.commit, seed: "b2b2b2b2b2b2b2b2" });
  await until(() => A.link && B.link, 8000);                          // ohne Startknopf
  assert.equal(A.start.stake, 4); assert.equal(A.start.chips, undefined, "kein Guthaben im Protokoll");
  assert.equal(A.start.levels.filter(Boolean).length, 2, "zwei Bots füllen auf");
  seat(A); seat(B);
  await until(() => A.state === "done" && B.state === "done" && A.verified !== null && B.verified !== null, 200000);
  assert.equal(A.verified, true); assert.equal(B.verified, true);
  A.close(); B.close();
});
