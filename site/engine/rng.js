// Nachprüfbarer Zufall.
// Ablauf: Spiel erzeugt geheimen Server-Seed und zeigt vorher SHA-256(Server-Seed) an.
// Der Spieler-Seed (eingegeben oder gewürfelt) kommt danach dazu. Das Partie-Seed ist SHA-256(Server-Seed:Spieler-Seed:Partie-Nr).
// Nach der Partie wird der Server-Seed offengelegt – damit lässt sich jede Kartenreihenfolge nachrechnen.

const subtle = () => globalThis.crypto.subtle;
export const toHex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
export const fromHex = h => new Uint8Array(h.match(/../g).map(x => parseInt(x, 16)));

export async function sha256Hex(text) {
  return toHex(await subtle().digest("SHA-256", new TextEncoder().encode(text)));
}
export function randomHex(bytes = 32) {
  const a = new Uint8Array(bytes); globalThis.crypto.getRandomValues(a); return toHex(a);
}
export async function commitment(serverSeed) { return sha256Hex(serverSeed); }
export async function gameSeed(serverSeed, playerSeed, gameNo) { return sha256Hex(`${serverSeed}:${playerSeed}:${gameNo}`); }

// xoshiro128** – schnell, gut verteilt, aus 128 Bit Zustand
export function makeRng(seedHex) {
  const b = fromHex(seedHex.slice(0, 32).padEnd(32, "0"));
  let s0 = (b[0] | b[1] << 8 | b[2] << 16 | b[3] << 24) >>> 0, s1 = (b[4] | b[5] << 8 | b[6] << 16 | b[7] << 24) >>> 0,
      s2 = (b[8] | b[9] << 8 | b[10] << 16 | b[11] << 24) >>> 0, s3 = (b[12] | b[13] << 8 | b[14] << 16 | b[15] << 24) >>> 0;
  if (!(s0 | s1 | s2 | s3)) s0 = 1;
  const rotl = (x, k) => (x << k) | (x >>> (32 - k));
  const next = () => {
    const r = Math.imul(rotl(Math.imul(s1, 5), 7), 9) >>> 0;
    const t = s1 << 9;
    s2 ^= s0; s3 ^= s1; s1 ^= s2; s0 ^= s3; s2 ^= t; s3 = rotl(s3, 11);
    return r;
  };
  // gleichverteilte Ganzzahl in [0, n) ohne Modulo-Verzerrung
  const int = n => { const lim = Math.floor(4294967296 / n) * n; let x; do x = next(); while (x >= lim); return x % n; };
  return {
    next, int,
    float: () => next() / 4294967296,
    range: (a, b) => a + int(b - a + 1),
    shuffle(arr) { for (let i = arr.length - 1; i > 0; i--) { const j = int(i + 1); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; },
    pick: arr => arr[int(arr.length)],
  };
}
