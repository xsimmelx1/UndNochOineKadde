# python tools/raum/stil.py <Render-Ordner> <ort>-<quer|hoch> <optik> <Stilbild> <Ziel> – Spielbild (.webp) und Videoschleife (.mp4) einer Optik.
# Das Stilbild ist die umgezeichnete Fassung desselben Renders (gleicher Ausschnitt). Bewegt wird es mit dem Licht des Renders: Wie stark eine
# Stelle flackert, sagt das Verhältnis „Licht jetzt / Licht in Ruhe“ der Lichtgruppen. Flammen wabern durch Verschieben der Bildpunkte, im Comic,
# Zeichentrick und Strich in wenigen Stufen je Sekunde wie von Hand gezeichnet.
import sys, os, subprocess, numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from post import blur
from film import T, TAU, PART, FIRE, N1, N2, factors, project, small
from feuer import Feuer
# Bildrate, Stärke des Lichtflackerns, Stärke der Flammenbewegung, Funken
LOOK = { "foto": (20, 1, .34, True), "spiel": (20, .9, .34, True), "comic": (8, .7, .55, False), "trick": (8, .6, .55, False), "strich": (6, 0, .6, False) }
BOX = { "keller-quer": [(.168, .425, .030, .058)] }                      # weitere Flammen als Anteile des Bildes: Mitte, Unterkante, halbe Breite, Höhe
def light(G, t, sh):
    f = factors(t); x = np.zeros_like(G[0])
    for i in range(len(G)):
        if i == 5 and G[5].any(): x += G[5] * (1 + .35 * np.sin(TAU * (4 * t / T) - np.linspace(0, 14, G[5].shape[1])))[None, :, None].astype(np.float32)
        else: x += G[i] * np.float32(f[i] if i < len(f) else 1)
    return x
def sample(a, x, y):
    h, w = a.shape[:2]; x = np.clip(x, 0, w - 1.001); y = np.clip(y, 0, h - 1.001); xi, yi = x.astype(int), y.astype(int); fx, fy = (x - xi)[..., None], (y - yi)[..., None]
    return (a[yi, xi] * (1 - fx) + a[yi, xi + 1] * fx) * (1 - fy) + (a[yi + 1, xi] * (1 - fx) + a[yi + 1, xi + 1] * fx) * fy
# Wo im Kasten wirklich Flamme ist: helle gelb-orange Stellen (im Strich: orange Linien), weich ausgedehnt. Nur dort bewegt sich etwas, nicht die Wand dahinter
def flame(a, x0, y0, w, h, look):
    H, W = a.shape[:2]; yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); u, v = (xx - x0) / w, (y0 - yy) / h; r, g, b = a[..., 0], a[..., 1], a[..., 2]
    s = (r > .45) & (r - b > .2) if look == "strich" else (r > .8) & (g > (.6 if look == "comic" else .42)) & (g - b > .04) if look != "trick" else (r > .75) & (r - b > .4)
    s = (s & (np.abs(u) < 1.15) & (v > .02) & (v < 1.5)).astype(np.float32); k = max(1, int(w * (.2 if look == "strich" else .13)))
    s = np.asarray(Image.fromarray((np.clip(blur(s[..., None], k)[..., 0] * 5, 0, 1) * 255).astype(np.uint8))).astype(np.float32)[..., None] / 255; return np.clip(blur(s, k)[..., 0] * 1.1, 0, 1)
def sway(img, x0, y0, w, h, t, amp, mask):
    X0, X1, Y0, Y1 = int(max(0, x0 - w * 2.2)), int(min(img.shape[1], x0 + w * 2.2)), int(max(0, y0 - h * 1.5)), int(min(img.shape[0], y0))
    if X1 - X0 < 8 or Y1 - Y0 < 8: return
    yy, xx = np.mgrid[Y0:Y1, X0:X1].astype(np.float32); u, v = (xx - x0) / w, (y0 - yy) / h; s = t / T
    edge = np.clip(v / .22, 0, 1) * np.clip((1.5 - v) / .3, 0, 1) * mask[Y0:Y1, X0:X1]; rise = .35 + np.clip(v, 0, 1.2)
    dx = (N1(u * 1.1 + 5, v * 1.5 - s * 24) - .5) * 1.3 + (N2(u * 2.6 + 2, v * 3.2 - s * 36) - .5) * .55; dy = (N2(u * 1.3 + 8, v * 1.4 - s * 24) - .5) * 1.2
    img[Y0:Y1, X0:X1] = sample(img, xx + dx * amp * w * edge * rise, yy + dy * amp * w * edge * rise * 1.3)
def sparks(img, x0, y0, w, h, t):
    H, W = img.shape[:2]; r = np.random.RandomState(12); s = t / T
    for i in range(14):
        life, off, dx, sp = 1 + r.randint(3), r.rand(), r.rand() * 2 - 1, r.rand(); k = (s * life * 2 + off) % 1; px, py = x0 + (dx * .6 + .5 * np.sin(k * 5 + sp * 9) * k) * w * 1.5, y0 - (.6 + k * 1.3) * h; a = (1 - k) ** 1.3 * min(1, k * 6); rr = max(.9, w * .03)
        a0, a1, b0, b1 = int(max(0, px - 4 * rr)), int(min(W, px + 4 * rr + 1)), int(max(0, py - 4 * rr)), int(min(H, py + 4 * rr + 1))
        if a1 > a0 and b1 > b0: gy, gx = np.mgrid[b0:b1, a0:a1]; img[b0:b1, a0:a1] += (np.exp(-((gx - px) ** 2 + (gy - py) ** 2) / (2 * rr * rr))[..., None] * a * np.array([1., .55, .16], np.float32))
def main(d, name, look, src, out):
    place, fmt = name.split("-"); fps, flick, amp, spk = LOOK[look]; os.makedirs(f"{out}/{look}", exist_ok=True); dst = f"{out}/{look}/{name}"
    im = Image.open(src).convert("RGB"); W, H = (1520, 1036) if fmt == "quer" else (900, 1338)      # etwas größer gerechnet: glattere Kanten auf scharfen Bildschirmen
    still = im.resize((W, H), Image.LANCZOS); still.save(dst + ".webp", quality=80 if look in ("foto", "spiel") else 84, method=6)
    if os.environ.get("NUR_BILD"): return
    w, h = (1216, 828) if fmt == "quer" else (720, 1070); ph = int(h * PART[fmt] / 4) * 4; a = np.asarray(im.resize((w, h), Image.LANCZOS)).astype(np.float32)[:ph] / 255
    z = np.load(d + "/gruppen.npz"); G = z["G"].astype(np.float32); Hp = int(G.shape[1] * ph / h); gw, gh = w // 6, ph // 6; g = [np.maximum(small(x[:Hp], gw, gh), 0) for x in G]; L0 = light(g, 0, None) + .02
    fl = [(cx * w, y0 * h, hw * w, ht * h) for cx, y0, hw, ht in BOX.get(name, [])]
    if place in FIRE: c, hw, ht = FIRE[place]; x0, y0, _ = project(fmt, c, w, h); x1, _, _ = project(fmt, [c[0] + hw, c[1], c[2]], w, h); _, y1, _ = project(fmt, [c[0], c[1] + ht, c[2]], w, h); fl.append((x0, y0, abs(x1 - x0), y0 - y1))
    fl = [f for f in fl if -f[2] < f[0] < w + f[2] and f[1] > 8 and f[3] > 8]
    # FEUER=<Clip>: echtes Feuer aus einem animierten Clip desselben Bilds statt verschobener Bildpunkte und gemalter Funken
    fe = None
    if os.environ.get("FEUER") and fl:
        full = np.asarray(im.resize((w, h), Image.LANCZOS)).astype(np.float32) / 255; fe = Feuer(os.environ["FEUER"], full, fl[-1], T); print("Feuer-Clip ausgerichtet, Abweichung", round(fe.err, 4), flush=True)
    fm = [flame(a, *f, look) for f in fl]; y = np.linspace(0, 1, ph); m = np.clip((.97 - y) / .2, 0, 1); m = (m * m * (3 - 2 * m))[:, None, None].astype(np.float32)
    col = np.clip((a[..., 0] - a[..., 2] - .35) * 4, 0, 1)[..., None]                                # Strich: nur die orangen Linien glimmen
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{ph}", "-r", str(fps), "-i", "-", "-an", "-c:v", "libx264", "-profile:v", "main", "-preset", "veryslow", "-crf", "26", "-tune", "animation", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-bsf:v", "h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1:video_full_range_flag=0", "-movflags", "+faststart", dst + ".mp4"], stdin=subprocess.PIPE)
    for i in range(T * fps):
        t = i / fps; x = a.copy()
        for j, (f, k) in enumerate(zip(fl, fm)):
            # Im Foto glimmt hinter Ofengittern (BOX) nur Glut: kein Verschieben, sonst wabern die Gitterstäbe – nur das Licht flackert
            if not (fe and j == len(fl) - 1) and not (look == "foto" and j < len(BOX.get(name, []))): sway(x, *f, t, amp, k)
        if flick: r = (light(g, t, None) + .02) / L0; r = np.clip(1 + (r - 1) * flick, .25, 1.8) ** (1 / 2.2); x = x * np.stack([np.asarray(Image.fromarray(r[..., k].astype(np.float32)).resize((w, ph), Image.BICUBIC)) for k in range(3)], -1)
        else: x = x * (1 - col * (.16 + .16 * np.sin(TAU * (9 * t / T)) * np.sin(TAU * (4 * t / T) + 1)))
        if fe: fe.apply(x, t)
        elif spk and place in FIRE and fl: sparks(x, *fl[-1], t)
        p.stdin.write((np.clip(a + (x - a) * m, 0, 1) * 255 + .5).astype(np.uint8).tobytes())
    p.stdin.close(); p.wait(); print(name, look, os.path.getsize(dst + ".webp") // 1024, "KB Bild,", os.path.getsize(dst + ".mp4") // 1024, "KB Video", flush=True)
if __name__ == "__main__": main(*sys.argv[1:6])
