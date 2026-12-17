# python tools/raum/post.py <Ordner> <Ausgabe.png> [Belichtung]  – entrauschen, Lichtgruppen mischen, Tonwerte
import sys, json, numpy as np
from PIL import Image
def load(d):
    g = json.load(open(d + "/groesse.json")); W, H, N = g["W"], g["H"], g["NG"]
    return np.fromfile(d + "/licht.f32", np.float32).reshape(H, W, N, 3), np.fromfile(d + "/aux.f32", np.float32).reshape(H, W, 7)
def atrous(c, alb, nor, dep, it=5, sc=.9):
    # Kanten erhalten: Nachbarn zählen nur, wenn Farbe, Richtung und Tiefe passen
    k = [1 / 16, 1 / 4, 3 / 8, 1 / 4, 1 / 16]; H, W = dep.shape; a = alb + .03; x = c / a
    for i in range(it):
        s = 2 ** i; out = np.zeros_like(x); ws = np.zeros((H, W, 1), np.float32); l = np.log1p(x.mean(-1) * 4); sig = sc * (.6 ** i) + .03
        for dy in range(-2, 3):
            for dx in range(-2, 3):
                def sh(q): return np.roll(q, (dy * s, dx * s), (0, 1))
                w = k[dy + 2] * k[dx + 2] * np.clip((sh(nor) * nor).sum(-1), 0, 1) ** 48 * np.exp(-np.abs(sh(dep) - dep) / (.02 * dep * s + .02)) * np.exp(-np.abs(sh(l) - l) / sig) * np.exp(-np.abs(sh(alb) - alb).sum(-1) * 6)
                w = w[..., None].astype(np.float32); out += sh(x) * w; ws += w
        x = out / np.maximum(ws, 1e-6)
    return x * a
def despeck(c):   # einzelne grelle Punkte auf ihre Nachbarn deckeln
    n = np.stack([np.roll(c, (y, x), (0, 1)) for y in (-1, 0, 1) for x in (-1, 0, 1) if x or y]); m = np.sort(n.mean(-1), 0)[-2]; l = c.mean(-1); k = np.where(l > m * 1.6 + .01, (m * 1.6 + .01) / np.maximum(l, 1e-6), 1); return c * k[..., None]
def groups(d, denoise=True):
    L, A = load(d); nor = A[..., 3:6] / np.maximum(np.linalg.norm(A[..., 3:6], axis=-1, keepdims=True), 1e-6)
    return np.stack([atrous(despeck(L[:, :, g]), A[..., :3], nor, A[..., 6]) if denoise and L[:, :, g].max() > 0 else L[:, :, g] for g in range(L.shape[2])]), A
def blur(x, r):
    k = np.exp(-np.linspace(-2.5, 2.5, 2 * r + 1) ** 2 / 2); k /= k.sum(); y = np.apply_along_axis(lambda v: np.convolve(np.pad(v, r, "edge"), k, "valid"), 0, x); return np.apply_along_axis(lambda v: np.convolve(np.pad(v, r, "edge"), k, "valid"), 1, y)
def bloom(x, k=.06):
    H, W, _ = x.shape; b = np.maximum(x - .9, 0); b = np.minimum(b, 4); s = b[: H // 8 * 8, : W // 8 * 8].reshape(H // 8, 8, W // 8, 8, 3).mean((1, 3)); o = sum(blur(s, r) * w for r, w in ((2, .5), (6, .3), (16, .2)))
    up = np.stack([np.asarray(Image.fromarray(o[..., c].astype(np.float32)).resize((W, H), Image.BICUBIC)) for c in range(3)], -1); return x + up * k * 8
def tone(x, ex=1.):
    x = np.maximum(x * ex, 0); a, b, c, d, e = 2.2, .04, 2.1, .62, .12; y = x * (a * x + b) / (x * (c * x + d) + e)   # weiche Filmkurve
    y = np.clip(y, 0, 1); l = y.mean(-1, keepdims=True); y = np.clip(l + (y - l) * 1.02, 0, 1); return np.where(y <= .0031308, y * 12.92, 1.055 * np.maximum(y, 1e-6) ** (1 / 2.4) - .055)
if __name__ == "__main__":
    G, A = groups(sys.argv[1]); Image.fromarray((tone(bloom(G.sum(0)), float(sys.argv[3]) if len(sys.argv) > 3 else 1) * 255 + .5).astype(np.uint8)).save(sys.argv[2])
