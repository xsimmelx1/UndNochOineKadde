# python tools/raum/film.py <Ordner> <ort>-<quer|hoch> <Ziel> [Belichtung] – aus den Lichtgruppen das Raumbild (.webp) und die Videoschleife (.mp4).
# Neu gerechnet wird nichts: Feuer, Neon, Kerzen und Walzen flackern, weil jede Gruppe ihren eigenen Faktor über die Zeit bekommt. Flammen und
# Funken sind gezeichnet. Das Video zeigt nur den oberen Teil und läuft unten ins ruhende Bild aus – der Tisch bleibt gestochen scharf.
import sys, os, subprocess, numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from post import groups, tone, blur
T, FPS, TAU = 6, 20, 2 * np.pi
VIEW = { "quer": ([0, 7.1, 8.5], [0, -.25, -1.05], (.88, .6)), "hoch": ([0, 15.6, 9.6], [0, -.2, 1.3], (.35, .52)) }   # wie LAY und SHOT in site/ui/pokerview.js
PART = { "quer": .60, "hoch": .44 }                                    # Anteil des Bildes, den das Video zeigt
FIRE = { "hof": ([11.2, -1.3, -8.1], 1.12, 3.1) }                      # Mitte unten, halbe Breite, Höhe der Flammen
def periodic(t, ks, seed): r = np.random.RandomState(seed); return sum(np.sin(TAU * (k * t / T) + r.rand() * TAU) / k ** .5 for k in ks) / sum(1 / k ** .5 for k in ks)
def factors(t):
    fire = 1 + .30 * periodic(t, (2, 5, 9, 14, 23), 1); neon = 1 - (.65 if 3.02 < t < 3.1 or 3.2 < t < 3.26 else 0) - .03 * (np.sin(TAU * 18 * t / T) > .6); warm = 1 + .07 * periodic(t, (3, 7, 11, 17), 4); eyes = 0. if 4.4 < t < 4.56 else 1.
    return [1, fire, neon, warm, eyes, 1]
class Noise:   # gekacheltes Werterauschen
    def __init__(s, n, seed): s.n = n; s.g = np.random.RandomState(seed).rand(n, n).astype(np.float32)
    def __call__(s, x, y):
        xi, yi = np.floor(x).astype(int), np.floor(y).astype(int); fx, fy = x - xi, y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); g = lambda a, b: s.g[(yi + b) % s.n, (xi + a) % s.n]
        return (g(0, 0) * (1 - fx) + g(1, 0) * fx) * (1 - fy) + (g(0, 1) * (1 - fx) + g(1, 1) * fx) * fy
N1, N2 = Noise(12, 3), Noise(12, 8)
def project(fmt, p, W, H):
    cam, at, (mx, my) = VIEW[fmt]; n = lambda a: np.array(a, float) / np.linalg.norm(a); f = n(np.subtract(at, cam)); r = n(np.cross(f, [0, 1, 0])); u = np.cross(r, f); d = np.subtract(p, cam); z = d @ f
    return (d @ r / (z * mx) + 1) / 2 * W, (1 - d @ u / (z * my)) / 2 * H, z
def flames(img, dep, fmt, place, t, W, H):
    if place not in FIRE: return
    c, hw, ht = FIRE[place]; x0, y0, z0 = project(fmt, c, W, H); x1, _, _ = project(fmt, [c[0] + hw, c[1], c[2]], W, H); _, y1, _ = project(fmt, [c[0], c[1] + ht, c[2]], W, H); w, h = abs(x1 - x0), y0 - y1
    X0, X1, Y0, Y1 = [int(v) for v in (max(0, x0 - w * 2.6), min(W, x0 + w * 2.6), max(0, y1 - h * .9), min(img.shape[0], y0 + h * .16))]
    if X1 <= X0 or Y1 <= Y0: return
    yy, xx = np.mgrid[Y0:Y1, X0:X1].astype(np.float32); u, v = (xx - x0) / w, (y0 - yy) / h; s = t / T
    n = N1(u * 2.1 + 5, v * 2.6 - s * 24) * .65 + N2(u * 4.6 + 2, v * 5 - s * 36) * .35; sway = (N2(np.full_like(v, 3.3), v * 1.3 - s * 12) - .5) * .9 * np.clip(v, 0, 1.4)
    wid = np.clip(1.02 - v * .86, 0, 1) ** .62; q = 1 - np.abs(u + sway) / np.maximum(wid, 1e-3); body = np.clip(q * 1.35 + (n - .62) * (1.1 + v * 1.5), 0, 1) * (v < 1.17) * np.clip((v + .12 - .16 * u * u) / .2, 0, 1) * (wid > 0)
    body = body * body * (3 - 2 * body); near = np.clip((dep[Y0:Y1, X0:X1] - (z0 - .75)) / .3, 0, 1); e = (body * near)[..., None]
    col = np.stack([1.5 + .9 * body, .16 + 1.05 * body ** 2.2, .01 + .22 * body ** 6], -1); img[Y0:Y1, X0:X1] = img[Y0:Y1, X0:X1] * (1 - .55 * e) + col * e * .8
    r = np.random.RandomState(12)
    for i in range(16):                                                # Funken steigen auf und verglühen
        life, off, dx, sp = 1 + r.randint(3), r.rand(), r.rand() * 2 - 1, r.rand(); k = (s * life * 2 + off) % 1; px, py = x0 + (dx * .6 + .5 * np.sin(k * 5 + sp * 9) * k) * w * 1.5, y0 - (.5 + k * 1.35) * h; a = (1 - k) ** 1.3 * min(1, k * 6) * 2.6; rr = max(1., w * .035)
        a0, a1, b0, b1 = int(max(0, px - 4 * rr)), int(min(W, px + 4 * rr + 1)), int(max(0, py - 4 * rr)), int(min(img.shape[0], py + 4 * rr + 1))
        if a1 > a0 and b1 > b0: gy, gx = np.mgrid[b0:b1, a0:a1]; g = np.exp(-((gx - px) ** 2 + (gy - py) ** 2) / (2 * rr * rr))[..., None] * a; img[b0:b1, a0:a1] += g * np.array([1.6, .75, .18], np.float32)
def glow(x, k=.48):
    H, W, _ = x.shape; h, w = H // 8 * 8, W // 8 * 8; s = np.minimum(np.maximum(x[:h, :w] - .9, 0), 4).reshape(h // 8, 8, w // 8, 8, 3).mean((1, 3)); q = W / 900; o = sum(blur(s, max(1, int(r * q / 1.3))) * c for r, c in ((2, .5), (6, .3), (16, .2)))
    return x + np.stack([np.asarray(Image.fromarray(o[..., c].astype(np.float32)).resize((W, H), Image.BICUBIC)) for c in range(3)], -1) * k
def mix(G, dep, fmt, place, t, W, H, ex):
    f = factors(t); x = np.zeros_like(G[0])
    for i in range(len(G)):
        if i == 5 and G[5].any(): x += G[5] * (1 + .35 * np.sin(TAU * (4 * t / T) - np.linspace(0, 14, G[5].shape[1])))[None, :, None].astype(np.float32)
        else: x += G[i] * np.float32(f[i] if i < len(f) else 1)
    flames(x, dep, fmt, place, t, W, H); return (np.clip(tone(glow(x), ex), 0, 1) * 255)
def small(a, w, h): return np.stack([np.asarray(Image.fromarray(a[..., c].astype(np.float32)).resize((w, h), Image.LANCZOS if w < a.shape[1] else Image.BICUBIC)) for c in range(a.shape[2])], -1)
def main(d, name, out, ex):
    place, fmt = name.split("-"); npz = d + "/gruppen.npz"
    if os.path.exists(npz): z = np.load(npz); G, dep = z["G"].astype(np.float32), z["dep"]
    else: G, A = groups(d); dep = A[..., 6]; np.savez(npz, G=G.astype(np.float16), dep=dep); G = G.astype(np.float32)
    H, W = dep.shape; still = mix(G, dep, fmt, place, 0, W, H, ex); Image.fromarray((still + .5).astype(np.uint8)).save(f"{out}/{name}.webp", quality=84, method=6)
    if os.environ.get("NUR_BILD"): return
    w = 1440 if fmt == "quer" else 800; h = int(round(w * H / W / 2)) * 2; ph = int(h * PART[fmt] / 2) * 2; Hp = int(np.ceil(H * ph / h)); g = [small(x[:Hp], w, ph) for x in G]; dp = np.asarray(Image.fromarray(dep[:Hp]).resize((w, ph), Image.NEAREST))
    base = small(still[:Hp], w, ph); own = mix(g, dp, fmt, place, 0, w, h, ex); y = np.linspace(0, 1, ph); m = np.clip((.97 - y) / .2, 0, 1); m = (m * m * (3 - 2 * m))[:, None, None].astype(np.float32)   # unten ins ruhende Bild auslaufen
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{ph}", "-r", str(FPS), "-i", "-", "-an", "-c:v", "libx264", "-preset", "veryslow", "-crf", "25", "-tune", "animation", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-movflags", "+faststart", f"{out}/{name}.mp4"], stdin=subprocess.PIPE)
    for i in range(T * FPS): x = mix(g, dp, fmt, place, i / FPS, w, h, ex); p.stdin.write((np.clip(base + (x - own) * m, 0, 255) + .5).astype(np.uint8).tobytes())
    p.stdin.close(); p.wait(); print(name, os.path.getsize(f"{out}/{name}.webp") // 1024, "KB Bild,", os.path.getsize(f"{out}/{name}.mp4") // 1024, "KB Video")
if __name__ == "__main__": main(sys.argv[1], sys.argv[2], sys.argv[3], float(sys.argv[4]) if len(sys.argv) > 4 else 1.8)
