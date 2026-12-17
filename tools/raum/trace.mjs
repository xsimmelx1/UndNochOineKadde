// node tools/raum/trace.mjs <Ordner aus export.mjs> <Breite> <Strahlen je Bildpunkt> [Kerne]
// Kleiner Pfad-Tracer: verfolgt Licht durch den Raum (weiche Schatten, Streulicht, Spiegelungen). Jede Lichtgruppe (Lampe, Feuer, Neon …)
// bekommt ein eigenes Bild – post.py mischt sie und lässt einzelne davon flackern, ohne neu zu rechnen.
import { Worker, isMainThread, workerData, parentPort } from "node:worker_threads"; import { readFileSync, writeFileSync } from "node:fs"; import { join } from "node:path"; import { cpus } from "node:os";
import { SHOT } from "../../site/ui/pokerview.js";
const NG = 6, f32 = (dir, n) => { const b = readFileSync(join(dir, n)), s = new SharedArrayBuffer(b.length); new Uint8Array(s).set(b); return s; };
if (isMainThread) {
  const [dir, W0, SPP, TH] = process.argv.slice(2), W = +W0, spp = +SPP, meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf8")), [mx, my] = SHOT[meta.fmt], H = Math.round(W * my / mx / 2) * 2, t0 = Date.now();
  const pos = f32(dir, "pos"), nor = f32(dir, "nor"), uv = f32(dir, "uv"), mid = f32(dir, "mid"), texs = meta.texs.map((_, i) => f32(dir, "tex" + i)), bvh = build(new Float32Array(pos));
  const out = new SharedArrayBuffer(W * H * NG * 12), aux = new SharedArrayBuffer(W * H * 7 * 4), ctr = new SharedArrayBuffer(4), n = +(TH || Math.max(1, cpus().length - 2)); let done = 0;
  console.log(`${dir.split(/[\\/]/).pop()}: ${mid.byteLength / 2} Dreiecke, ${W}×${H}, ${spp} Strahlen, ${n} Kerne`);
  for (let i = 0; i < n; i++) new Worker(new URL(import.meta.url), { workerData: { pos, nor, uv, mid, texs, meta, bvh, out, aux, ctr, W, H, spp } }).on("message", () => { if (++done < n) return; writeFileSync(join(dir, "licht.f32"), new Uint8Array(out)); writeFileSync(join(dir, "aux.f32"), new Uint8Array(aux)); writeFileSync(join(dir, "groesse.json"), JSON.stringify({ W, H, NG })); console.log("fertig nach", Math.round((Date.now() - t0) / 1000), "s"); process.exit(0); }).on("error", e => { console.error(e); process.exit(1); });
} else render(workerData);

// Raumteilung: Kästen um Dreiecke (binned SAH). Knoten: 8 Zahlen [min, links/erstes, max, Anzahl]
function build(P) {
  const n = P.length / 9, c = new Float32Array(n * 3), lo = new Float32Array(n * 3), hi = new Float32Array(n * 3), idx = new Uint32Array(new SharedArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) { idx[i] = i; for (let a = 0; a < 3; a++) { const x = P[i * 9 + a], y = P[i * 9 + 3 + a], z = P[i * 9 + 6 + a]; lo[i * 3 + a] = Math.min(x, y, z); hi[i * 3 + a] = Math.max(x, y, z); c[i * 3 + a] = (lo[i * 3 + a] + hi[i * 3 + a]) / 2; } }
  const N = new Float32Array(new SharedArrayBuffer(n * 2 * 32)), NI = new Int32Array(N.buffer); let used = 1; const B = 16, st = [[0, 0, n]];
  while (st.length) { const [k, a, b] = st.pop(); const mn = [1e9, 1e9, 1e9], mxx = [-1e9, -1e9, -1e9], cl = [1e9, 1e9, 1e9], ch = [-1e9, -1e9, -1e9];
    for (let i = a; i < b; i++) { const t = idx[i] * 3; for (let q = 0; q < 3; q++) { if (lo[t + q] < mn[q]) mn[q] = lo[t + q]; if (hi[t + q] > mxx[q]) mxx[q] = hi[t + q]; if (c[t + q] < cl[q]) cl[q] = c[t + q]; if (c[t + q] > ch[q]) ch[q] = c[t + q]; } }
    const o = k * 8; for (let q = 0; q < 3; q++) { N[o + q] = mn[q] - 1e-5; N[o + 4 + q] = mxx[q] + 1e-5; } const cnt = b - a; let best = 1e30, ba = -1, bs = 0;
    const area = (l, h) => { const x = h[0] - l[0], y = h[1] - l[1], z = h[2] - l[2]; return x * y + y * z + z * x; };
    if (cnt > 3) for (let q = 0; q < 3; q++) { const w = ch[q] - cl[q]; if (w < 1e-7) continue; const bn = Array.from({ length: B }, () => ({ n: 0, l: [1e9, 1e9, 1e9], h: [-1e9, -1e9, -1e9] }));
      for (let i = a; i < b; i++) { const t = idx[i] * 3, z = bn[Math.min(B - 1, (c[t + q] - cl[q]) / w * B | 0)]; z.n++; for (let e = 0; e < 3; e++) { if (lo[t + e] < z.l[e]) z.l[e] = lo[t + e]; if (hi[t + e] > z.h[e]) z.h[e] = hi[t + e]; } }
      const L = [], acc = { n: 0, l: [1e9, 1e9, 1e9], h: [-1e9, -1e9, -1e9] }, add = z => { acc.n += z.n; for (let e = 0; e < 3; e++) { acc.l[e] = Math.min(acc.l[e], z.l[e]); acc.h[e] = Math.max(acc.h[e], z.h[e]); } return acc.n ? acc.n * area(acc.l, acc.h) : 0; };
      for (let i = 0; i < B - 1; i++) L.push(add(bn[i])); acc.n = 0; acc.l = [1e9, 1e9, 1e9]; acc.h = [-1e9, -1e9, -1e9]; for (let i = B - 1; i > 0; i--) { const s = add(bn[i]) + L[i - 1]; if (s < best) { best = s; ba = q; bs = cl[q] + w * i / B; } } }
    if (ba < 0 || best >= cnt * area(mn, mxx) && cnt < 12) { NI[o + 3] = a; NI[o + 7] = cnt; continue; }
    let i = a, j = b - 1; while (i <= j) { if (c[idx[i] * 3 + ba] < bs) i++; else { const t = idx[i]; idx[i] = idx[j]; idx[j--] = t; } } if (i === a || i === b) i = (a + b) >> 1;
    const l = used; used += 2; NI[o + 3] = l; NI[o + 7] = 0; st.push([l, a, i], [l + 1, i, b]); }
  return { nodes: N.buffer, idx: idx.buffer };
}

function render({ pos, nor, uv, mid, texs, meta, bvh, out, aux, ctr, W, H, spp }) {
  const P = new Float32Array(pos), NN = new Float32Array(nor), UV = new Float32Array(uv), MI = new Uint16Array(mid), T = texs.map(t => new Uint8Array(t)), TS = meta.texs, mats = meta.mats, N = new Float32Array(bvh.nodes), NI = new Int32Array(bvh.nodes), IX = new Uint32Array(bvh.idx), OUT = new Float32Array(out), AUX = new Float32Array(aux), C = new Int32Array(ctr);
  const lin = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 255; lin[i] = x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }
  // Dreiecke vorberechnet (Ecke, zwei Kanten) in der Reihenfolge der Blätter
  const nt = IX.length, TR = new Float32Array(nt * 9); for (let i = 0; i < nt; i++) { const t = IX[i] * 9; for (let a = 0; a < 3; a++) { TR[i * 9 + a] = P[t + a]; TR[i * 9 + 3 + a] = P[t + 3 + a] - P[t + a]; TR[i * 9 + 6 + a] = P[t + 6 + a] - P[t + a]; } }
  let s0 = 1, s1 = 2; const seed = k => { s0 = Math.imul(k ^ 0x9e3779b9, 0x85ebca6b) | 1; s1 = Math.imul(k + 0x3c6ef372, 0xc2b2ae35) | 1; for (let i = 0; i < 4; i++) rnd(); };
  const rnd = () => { let a = s0, b = s1; s0 = b; a ^= a << 23; a ^= a >>> 17; a ^= b ^ (b >>> 26); s1 = a; return ((a + b) >>> 0) / 4294967296; };
  const stack = new Int32Array(64); let hT = 0, hI = -1, hU = 0, hV = 0;
  const trace = (ox, oy, oz, dx, dy, dz, tm, any) => { const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz; let sp = 0, k = 0; hT = tm; hI = -1;
    for (;;) { const o = k * 8, n = NI[o + 7], l = NI[o + 3];
      if (n) { for (let i = l * 9, e = (l + n) * 9; i < e; i += 9) { const ax = TR[i + 3], ay = TR[i + 4], az = TR[i + 5], bx = TR[i + 6], by = TR[i + 7], bz = TR[i + 8], px = dy * bz - dz * by, py = dz * bx - dx * bz, pz = dx * by - dy * bx, det = ax * px + ay * py + az * pz; if (det > -1e-12 && det < 1e-12) continue;
          const iv = 1 / det, tx = ox - TR[i], ty = oy - TR[i + 1], tz = oz - TR[i + 2], u = (tx * px + ty * py + tz * pz) * iv; if (u < 0 || u > 1) continue; const qx = ty * az - tz * ay, qy = tz * ax - tx * az, qz = tx * ay - ty * ax, v = (dx * qx + dy * qy + dz * qz) * iv; if (v < 0 || u + v > 1) continue;
          const t = (bx * qx + by * qy + bz * qz) * iv; if (t > 1e-4 && t < hT) { hT = t; hI = i / 9; hU = u; hV = v; if (any && solid[MI[IX[hI]]]) return true; } }
        if (!sp) break; k = stack[--sp]; continue; }
      const box = c => { const q = c * 8; let a = (N[q] - ox) * ix, b = (N[q + 4] - ox) * ix; let lo = a < b ? a : b, hi = a < b ? b : a; a = (N[q + 1] - oy) * iy; b = (N[q + 5] - oy) * iy; if (a > b) { const z = a; a = b; b = z; } if (a > lo) lo = a; if (b < hi) hi = b; a = (N[q + 2] - oz) * iz; b = (N[q + 6] - oz) * iz; if (a > b) { const z = a; a = b; b = z; } if (a > lo) lo = a; if (b < hi) hi = b; return hi >= lo && hi > 0 && lo < hT ? lo : 1e30; };
      const a = box(l), b = box(l + 1); if (a < 1e30 && b < 1e30) { if (a < b) { stack[sp++] = l + 1; k = l; } else { stack[sp++] = l; k = l + 1; } } else if (a < 1e30) k = l; else if (b < 1e30) k = l + 1; else { if (!sp) break; k = stack[--sp]; } }
    return hI >= 0; };
  const solid = mats.map(m => !(m.op < 1 || m.glass || m.alpha || m.noShadow || m.basic));
  const tx4 = new Float32Array(4), sample = (i, u, v, lnr) => { const [w, h] = TS[i], d = T[i]; u = (u - Math.floor(u)) * w - .5; v = (1 - (v - Math.floor(v))) * h - .5; const x = Math.floor(u), y = Math.floor(v), fx = u - x, fy = v - y, x0 = (x + w) % w, x1 = (x + 1) % w, y0 = (y + h) % h, y1 = (y + 1) % h, a = (y0 * w + x0) * 4, b = (y0 * w + x1) * 4, c = (y1 * w + x0) * 4, e = (y1 * w + x1) * 4, k0 = (1 - fx) * (1 - fy), k1 = fx * (1 - fy), k2 = (1 - fx) * fy, k3 = fx * fy;
    for (let q = 0; q < 3; q++) tx4[q] = lnr ? (d[a + q] * k0 + d[b + q] * k1 + d[c + q] * k2 + d[e + q] * k3) / 255 : lin[d[a + q]] * k0 + lin[d[b + q]] * k1 + lin[d[c + q]] * k2 + lin[d[e + q]] * k3; tx4[3] = (d[a + 3] * k0 + d[b + 3] * k1 + d[c + 3] * k2 + d[e + 3] * k3) / 255; };
  const alphaAt = (m, tri) => { const t = IX[tri] * 6, w = 1 - hU - hV, u = UV[t] * w + UV[t + 2] * hU + UV[t + 4] * hV, v = UV[t + 1] * w + UV[t + 3] * hU + UV[t + 5] * hV; sample(m.map, u * m.rep[0] + m.rep[2], v * m.rep[1] + m.rep[3], false); return tx4[3] * m.op; };
  // Sicht zwischen zwei Punkten: 1 frei, 0 verdeckt, dazwischen durch Glas
  const clear = (ox, oy, oz, dx, dy, dz, d) => { let k = 1; for (let i = 0; i < 16; i++) { if (!trace(ox, oy, oz, dx, dy, dz, d, true)) return k; const m = mats[MI[IX[hI]]]; if (!(m.noShadow || m.basic)) { if (m.glass) k *= .9; else if (m.alpha) k *= 1 - alphaAt(m, hI); else if (m.op < 1) k *= 1 - m.op * .5; else return 0; } if (k < .02) return 0; const t = hT + 1e-3; ox += dx * t; oy += dy * t; oz += dz * t; d -= t; if (d < 0) return k; } return 0; };
  const L = meta.lights.map(l => ({ r: .2, g: 0, ...l })), nl = L.length, lw = new Float32Array(nl), sky = meta.sky || { top: [.01, .012, .02], hor: [.02, .02, .03] };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], nrm = a => { const l = Math.hypot(...a); return a.map(x => x / l); }, crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const cam = meta.cam, F = nrm(sub(meta.at, cam)), Rr = nrm(crs(F, [0, 1, 0])), Uu = crs(Rr, F), [mx, my] = SHOT[meta.fmt], lens = meta.lens || 0, focus = Math.hypot(...sub(meta.at, cam));
  const acc = new Float64Array(NG * 3);
  for (let y; (y = Atomics.add(C, 0, 1)) < H;) for (let x = 0; x < W; x++) {
    const px = y * W + x; seed(px * 7 + 13); acc.fill(0); let an = 0; const A = [0, 0, 0, 0, 0, 0, 0];
    for (let s = 0; s < spp; s++) {
      const jx = rnd() + rnd() - .5, jy = rnd() + rnd() - .5, cx = ((x + jx) / W * 2 - 1) * mx, cy = (1 - (y + jy) / H * 2) * my;
      let dx = F[0] + Rr[0] * cx + Uu[0] * cy, dy = F[1] + Rr[1] * cx + Uu[1] * cy, dz = F[2] + Rr[2] * cx + Uu[2] * cy, ox = cam[0], oy = cam[1], oz = cam[2], l = 1 / Math.hypot(dx, dy, dz); dx *= l; dy *= l; dz *= l;
      let tr = 1, tg = 1, tb = 1, spec = true, dep = 0, thru = 0, first = true;
      const put = (g, r, gg, b) => { const m = Math.max(r, gg, b), lim = dep ? 6 : 40, k = m > lim ? lim / m : 1; acc[g * 3] += r * k; acc[g * 3 + 1] += gg * k; acc[g * 3 + 2] += b * k; };
      for (;;) {
        trace(ox, oy, oz, dx, dy, dz, 1e6, false); const ti = hI, t = hT;
        if (spec && dep) for (let i = 0; i < nl; i++) { const q = L[i]; if (q.u || q.hid && spec !== 2) continue; const vx = q.p[0] - ox, vy = q.p[1] - oy, vz = q.p[2] - oz, b = vx * dx + vy * dy + vz * dz; if (b < 0 || b > t) continue; const d2 = vx * vx + vy * vy + vz * vz - b * b, r2 = q.r * q.r; if (d2 < r2) { const k = Math.min(30, 1 / (3.14 * r2)) * 1; put(q.g, tr * q.c[0] * k, tg * q.c[1] * k, tb * q.c[2] * k); } }
        if (ti < 0) { const k = Math.max(0, dy); put(0, tr * (sky.hor[0] + (sky.top[0] - sky.hor[0]) * k), tg * (sky.hor[1] + (sky.top[1] - sky.hor[1]) * k), tb * (sky.hor[2] + (sky.top[2] - sky.hor[2]) * k)); break; }
        const tri = IX[ti], m = mats[MI[tri]], a = tri * 9, w = 1 - hU - hV, hu = hU, hv = hV; let nx = NN[a] * w + NN[a + 3] * hu + NN[a + 6] * hv, ny = NN[a + 1] * w + NN[a + 4] * hu + NN[a + 7] * hv, nz = NN[a + 2] * w + NN[a + 5] * hu + NN[a + 8] * hv; l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        const q9 = ti * 9, ax = TR[q9 + 3], ay = TR[q9 + 4], az = TR[q9 + 5], bx = TR[q9 + 6], by = TR[q9 + 7], bz = TR[q9 + 8]; let gx = ay * bz - az * by, gy = az * bx - ax * bz, gz = ax * by - ay * bx; l = 1 / (Math.hypot(gx, gy, gz) || 1); gx *= l; gy *= l; gz *= l;
        const ub = tri * 6, u = UV[ub] * w + UV[ub + 2] * hu + UV[ub + 4] * hv, v = UV[ub + 1] * w + UV[ub + 3] * hu + UV[ub + 5] * hv, U = u * m.rep[0] + m.rep[2], Vv = v * m.rep[1] + m.rep[3];
        const front = gx * dx + gy * dy + gz * dz < 0, hide = (m.side === 0 && !front || m.side === 1 && front) && !first && false; 
        let cr = m.c[0], cg = m.c[1], cb = m.c[2], al = m.op; if (m.map >= 0) { sample(m.map, U, Vv, false); cr *= tx4[0]; cg *= tx4[1]; cb *= tx4[2]; if (m.alpha) al *= tx4[3]; }
        if ((m.side === 0 && !front || m.side === 1 && front || m.noCam && !dep || al < 1 && rnd() > al) && thru++ < 24) { const e = t + 1e-3; ox += dx * e; oy += dy * e; oz += dz * e; continue; }
        if (m.glass && dep < 6 && thru++ < 40) { let c = nx * dx + ny * dy + nz * dz; const s2 = c > 0 ? -1 : 1; c = Math.abs(c); if (rnd() < .04 + .96 * (1 - c) ** 5) { dx += 2 * c * nx * s2; dy += 2 * c * ny * s2; dz += 2 * c * nz * s2; const e = t - 1e-3, zx = dx - 2 * c * nx * s2, zy = dy - 2 * c * ny * s2, zz = dz - 2 * c * nz * s2; ox += zx * e; oy += zy * e; oz += zz * e; spec = 2; dep++; } else { const e = t + 1e-3; ox += dx * e; oy += dy * e; oz += dz * e; tr *= cr; tg *= cg; tb *= cb; } continue; }
        if (!front) { gx = -gx; gy = -gy; gz = -gz; } if (nx * gx + ny * gy + nz * gz < 0) { nx = -nx; ny = -ny; nz = -nz; } if (nx * dx + ny * dy + nz * dz > -.02) { nx = gx; ny = gy; nz = gz; }
        if (m.basic) { if (spec || m.lit) { const k = m.ek ?? 1; put(m.eg || 0, tr * cr * k, tg * cg * k, tb * cb * k); } if (first) { an++; A[0] += cr; A[1] += cg; A[2] += cb; A[3] += nx; A[4] += ny; A[5] += nz; A[6] += t; } break; }
        if (m.e[0] + m.e[1] + m.e[2] > 0 && spec) put(m.eg || 0, tr * m.e[0], tg * m.e[1], tb * m.e[2]);
        let ro = m.r, met = m.m, nk = m.nk ?? 1; if (m.rmap >= 0) { sample(m.rmap, U, Vv, true); ro *= tx4[1]; }
        if (m.arm >= 0) { sample(m.arm, U, Vv, true); const ao = .45 + .55 * tx4[0]; cr *= ao; cg *= ao; cb *= ao; ro *= tx4[1] * (m.rk ?? 1); met = m.arm >= 0 && m.met !== undefined ? m.met : met ? met * tx4[2] : 0; }
        // Schmutz und Feuchte: große Karte über die ganze Fläche, bricht die Wiederholung der Oberfläche
        if (m.grime >= 0) { sample(m.grime, u, v, true); const k = m.gk ?? 1; cr *= 1 - k * (1 - tx4[0]); cg *= 1 - k * (1 - tx4[1]); cb *= 1 - k * (1 - tx4[2]); }
        if (m.wet >= 0) { sample(m.wet, u, v, true); const k = tx4[0], d = 1 - .5 * Math.min(1, k * 1.6); cr *= d; cg *= d; cb *= d; ro = ro * (1 - k) + .03 * k; nk *= 1 - Math.min(1, k * 1.1); }
        if (m.nmap >= 0 && nk > .01) { const du1 = UV[ub + 2] - UV[ub], dv1 = UV[ub + 3] - UV[ub + 1], du2 = UV[ub + 4] - UV[ub], dv2 = UV[ub + 5] - UV[ub + 1], det = du1 * dv2 - du2 * dv1; if (Math.abs(det) > 1e-14) { const iv = 1 / det; let Tx = (ax * dv2 - bx * dv1) * iv, Ty = (ay * dv2 - by * dv1) * iv, Tz = (az * dv2 - bz * dv1) * iv, Bx = (bx * du1 - ax * du2) * iv, By = (by * du1 - ay * du2) * iv, Bz = (bz * du1 - az * du2) * iv; let q = Tx * nx + Ty * ny + Tz * nz; Tx -= q * nx; Ty -= q * ny; Tz -= q * nz; q = 1 / (Math.hypot(Tx, Ty, Tz) || 1); Tx *= q; Ty *= q; Tz *= q; q = Bx * nx + By * ny + Bz * nz; Bx -= q * nx; By -= q * ny; Bz -= q * nz; q = 1 / (Math.hypot(Bx, By, Bz) || 1); Bx *= q; By *= q; Bz *= q;
            const ns = m.ns || 1; sample(m.nmap, U * ns, Vv * ns, true); const a1 = (tx4[0] * 2 - 1) * nk, b1 = (tx4[1] * 2 - 1) * nk, c1 = Math.max(.1, tx4[2] * 2 - 1), x1 = Tx * a1 + Bx * b1 + nx * c1, y1 = Ty * a1 + By * b1 + ny * c1, z1 = Tz * a1 + Bz * b1 + nz * c1; l = 1 / Math.hypot(x1, y1, z1); if ((x1 * dx + y1 * dy + z1 * dz) * l < -.02) { nx = x1 * l; ny = y1 * l; nz = z1 * l; } } }
        // Relief: Helligkeit des Bilds als Höhe
        const bi = m.bump >= 0 ? m.bump : m.relief ? m.map : -1; if (bi >= 0) { const du1 = UV[ub + 2] - UV[ub], dv1 = UV[ub + 3] - UV[ub + 1], du2 = UV[ub + 4] - UV[ub], dv2 = UV[ub + 5] - UV[ub + 1], det = du1 * dv2 - du2 * dv1; if (Math.abs(det) > 1e-12) { const iv = 1 / det; let Tx = (ax * dv2 - bx * dv1) * iv, Ty = (ay * dv2 - by * dv1) * iv, Tz = (az * dv2 - bz * dv1) * iv, Bx = (bx * du1 - ax * du2) * iv, By = (by * du1 - ay * du2) * iv, Bz = (bz * du1 - az * du2) * iv; const lt = Math.hypot(Tx, Ty, Tz), lb = Math.hypot(Bx, By, Bz), e = 1.5 / TS[bi][0];
            sample(bi, U + e, Vv, true); const h1 = tx4[0] + tx4[1] + tx4[2]; sample(bi, U - e, Vv, true); const h2 = tx4[0] + tx4[1] + tx4[2]; sample(bi, U, Vv + e, true); const h3 = tx4[0] + tx4[1] + tx4[2]; sample(bi, U, Vv - e, true); const h4 = tx4[0] + tx4[1] + tx4[2];
            const k = (m.relief || m.bs * .02) / 3, sx = (h1 - h2) * k / (2 * e * lt / m.rep[0]), sy = (h3 - h4) * k / (2 * e * lb / m.rep[1]); const mx2 = nx - sx * Tx / lt - sy * Bx / lb, my2 = ny - sx * Ty / lt - sy * By / lb, mz2 = nz - sx * Tz / lt - sy * Bz / lb; l = 1 / Math.hypot(mx2, my2, mz2); if (mx2 * dx + my2 * dy + mz2 * dz < 0) { nx = mx2 * l; ny = my2 * l; nz = mz2 * l; } } }
        const cosV = Math.max(.02, -(nx * dx + ny * dy + nz * dz)), f5 = (1 - cosV) ** 5;
        let dr = cr * (1 - met), dg = cg * (1 - met), db = cb * (1 - met); const sh = (1 - cosV) ** 3; dr += m.sh[0] * sh * .5; dg += m.sh[1] * sh * .5; db += m.sh[2] * sh * .5;
        const f0r = .04 * (1 - met) + cr * met, f0g = .04 * (1 - met) + cg * met, f0b = .04 * (1 - met) + cb * met, gl = 1 - ro * .8, Fr = f0r + (1 - f0r) * f5 * gl, Fg = f0g + (1 - f0g) * f5 * gl, Fb = f0b + (1 - f0b) * f5 * gl;
        if (first) { an++; A[0] += dr + Fr; A[1] += dg + Fg; A[2] += db + Fb; A[3] += nx; A[4] += ny; A[5] += nz; A[6] += t; first = false; }
        // Schicht wählen: Klarlack, Glanz oder matt
        const Fc = m.cc * (.04 + .96 * f5); let lobe = 0, R0 = ro, pr = 1, pg = 1, pb = 1; if (Fc > 0 && rnd() < Fc) { lobe = 2; R0 = m.cr; } else { const lf = Fr + Fg + Fb, ld = dr + dg + db, ps = Math.min(.95, Math.max(.05, lf / (lf + ld + 1e-6))); if (rnd() < ps) { lobe = 1; pr = Fr / ps; pg = Fg / ps; pb = Fb / ps; } else { pr = dr / (1 - ps); pg = dg / (1 - ps); pb = db / (1 - ps); } }
        tr *= pr; tg *= pg; tb *= pb; const hx = ox + dx * t + gx * 2e-3, hy = oy + dy * t + gy * 2e-3, hz = oz + dz * t + gz * 2e-3, al2 = Math.max(.002, R0 * R0), a2 = al2 * al2, smooth = lobe && R0 < .16;
        // direktes Licht: eine Lampe, nach Wirkung gelost
        if (!smooth && nl) { let sum = 0; for (let i = 0; i < nl; i++) { const q = L[i], vx = q.p[0] - hx, vy = q.p[1] - hy, vz = q.p[2] - hz, d2 = vx * vx + vy * vy + vz * vz, c = (vx * nx + vy * ny + vz * nz) / Math.sqrt(d2); sum += lw[i] = (q.c[0] + q.c[1] + q.c[2]) / (d2 + .3) * (Math.max(0, c) + (q.u ? .3 : .06)); }
          let z = rnd() * sum, i = 0; while (i < nl - 1 && (z -= lw[i]) > 0) i++; const q = L[i], ip = sum / lw[i]; let lx, ly, lz, e = 1;
          if (q.u) { const a1 = rnd() * 2 - 1, b1 = rnd() * 2 - 1; lx = q.p[0] + q.u[0] * a1 + q.v[0] * b1; ly = q.p[1] + q.u[1] * a1 + q.v[1] * b1; lz = q.p[2] + q.u[2] * a1 + q.v[2] * b1; } else { const a1 = rnd() * 6.2832, b1 = rnd() * 2 - 1, c1 = Math.sqrt(1 - b1 * b1); lx = q.p[0] + q.r * c1 * Math.cos(a1); ly = q.p[1] + q.r * b1; lz = q.p[2] + q.r * c1 * Math.sin(a1); }
          let vx = lx - hx, vy = ly - hy, vz = lz - hz; const d2 = vx * vx + vy * vy + vz * vz, d = Math.sqrt(d2); vx /= d; vy /= d; vz /= d; const c = vx * nx + vy * ny + vz * nz;
          if (q.n) e = Math.max(0, -(vx * q.n[0] + vy * q.n[1] + vz * q.n[2])); if (q.cone) { const k = -(vx * q.dir[0] + vy * q.dir[1] + vz * q.dir[2]), h = Math.max(0, Math.min(1, (k - q.cone[1]) / (q.cone[0] - q.cone[1]))); e *= h * h * (3 - 2 * h); }
          if (c > 0 && e > 0 && vx * gx + vy * gy + vz * gz > 0) { let f = c / Math.PI; if (lobe) { let hxx = vx - dx, hyy = vy - dy, hzz = vz - dz; l = 1 / Math.hypot(hxx, hyy, hzz); const nh = (hxx * nx + hyy * ny + hzz * nz) * l, D = a2 / (Math.PI * (nh * nh * (a2 - 1) + 1) ** 2), k = al2 / 2, G = 1 / ((cosV * (1 - k) + k) * (c * (1 - k) + k)); f = D * G / 4 * c; }
            const vis = clear(hx, hy, hz, vx, vy, vz, d - .01); if (vis > 0) { const k = f * e * vis * ip / Math.max(d2, .04); dep++; put(q.g, tr * q.c[0] * k, tg * q.c[1] * k, tb * q.c[2] * k); dep--; } } }
        if (++dep > 5) break; if (dep > 2) { const k = Math.min(.95, Math.max(tr, tg, tb)); if (rnd() > k) break; tr /= k; tg /= k; tb /= k; }
        // weiter
        if (Math.abs(ny) < .99) { bxx = -nz; byy = 0; bzz = nx; } else { bxx = 0; byy = nz; bzz = -ny; } l = 1 / Math.hypot(bxx, byy, bzz); bxx *= l; byy *= l; bzz *= l; const cxx = ny * bzz - nz * byy, cyy = nz * bxx - nx * bzz, czz = nx * byy - ny * bxx, r1 = rnd(), r2 = rnd() * 6.2832;
        if (!lobe) { const sr = Math.sqrt(r1), c = Math.sqrt(1 - r1), k1 = sr * Math.cos(r2), k2 = sr * Math.sin(r2); dx = bxx * k1 + cxx * k2 + nx * c; dy = byy * k1 + cyy * k2 + ny * c; dz = bzz * k1 + czz * k2 + nz * c; spec = false; }
        else { const ct = Math.sqrt((1 - r1) / (1 + (a2 - 1) * r1)), st = Math.sqrt(1 - ct * ct), k1 = st * Math.cos(r2), k2 = st * Math.sin(r2), mxx = bxx * k1 + cxx * k2 + nx * ct, myy = byy * k1 + cyy * k2 + ny * ct, mzz = bzz * k1 + czz * k2 + nz * ct, vh = -(dx * mxx + dy * myy + dz * mzz); if (vh <= 0) break; dx += 2 * vh * mxx; dy += 2 * vh * myy; dz += 2 * vh * mzz; const c = dx * nx + dy * ny + dz * nz; if (c <= 0) break; const k = al2 / 2, G = 1 / ((cosV * (1 - k) + k) * (c * (1 - k) + k)), wt = Math.min(4, G * vh * c / ct); tr *= wt; tg *= wt; tb *= wt; spec = smooth; }
        l = 1 / Math.hypot(dx, dy, dz); dx *= l; dy *= l; dz *= l; if (dx * gx + dy * gy + dz * gz <= 0) break; ox = hx; oy = hy; oz = hz; thru = 0;
      }
    }
    for (let i = 0; i < NG * 3; i++) OUT[px * NG * 3 + i] = acc[i] / spp; for (let i = 0; i < 7; i++) AUX[px * 7 + i] = an ? A[i] / an : 0;
  }
  parentPort.postMessage("ok");
}
var bxx = 0, byy = 0, bzz = 0;
