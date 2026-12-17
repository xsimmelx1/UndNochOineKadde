# Echtes Feuer aus einem kurzen animierten Clip desselben Raumbilds (z. B. Gemini „Animieren“, GIF/MP4): Der Clip wird auf das Bild
# ausgerichtet, zu einer nahtlosen Schleife überblendet, und nur dort übernommen, wo sich wirklich Flammen bewegen – Wand, Kabel und
# Lichter bleiben das ruhige Standbild. Aufruf aus stil.py: FEUER=<clip> python tools/raum/stil.py …
import subprocess, numpy as np
from PIL import Image

def frames(path):
    # Alle Bilder des Clips als float-RGB (0..1) und seine Bildrate – über ffmpeg, damit GIF und MP4 gleich behandelt werden
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate", "-of", "csv=p=0", path], capture_output=True, text=True, check=True).stdout.strip().split(",")
    w, h = int(out[0]), int(out[1]); a, b = out[2].split("/"); fps = float(a) / float(b)
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(-1, h, w, 3).astype(np.float32) / 255, fps

def gray(x): return x[..., 0] * .3 + x[..., 1] * .59 + x[..., 2] * .11

def align(clip0, still, box):
    # Wo und wie groß liegt das Clipbild im Standbild? Suche über Maßstab und Versatz auf verkleinerten Graubildern, ohne die Flammengegend
    H, W = still.shape[:2]; ch, cw = clip0.shape[:2]; k = 4; best = None
    sg = gray(np.asarray(Image.fromarray((still * 255).astype(np.uint8)).resize((W // k, H // k), Image.BILINEAR)).astype(np.float32) / 255)
    x0, y0, bw, bh = box; ex = (int((x0 - bw * 3) / k), int((y0 - bh * 2.5) / k), int((x0 + bw * 3) / k), int((y0 + bh * .6) / k))
    for s in np.linspace(.96, 1.04, 17) * W / cw:
        sw, sh = int(round(cw * s / k)), int(round(ch * s / k)); c = gray(np.asarray(Image.fromarray((clip0 * 255).astype(np.uint8)).resize((sw, sh), Image.BILINEAR)).astype(np.float32) / 255)
        for oy in range(-(sh - H // k) - 3 if sh > H // k else -3, 4 if sh > H // k else (H // k - sh) + 4):
            for ox in range(-(sw - W // k) - 3 if sw > W // k else -3, 4 if sw > W // k else (W // k - sw) + 4):
                ys, xs = max(0, oy), max(0, ox); ye, xe = min(H // k, oy + sh), min(W // k, ox + sw)
                if ye - ys < sh * .6 or xe - xs < sw * .6: continue
                a, b = sg[ys:ye, xs:xe], c[ys - oy:ye - oy, xs - ox:xe - ox]; msk = np.ones_like(a, bool)
                msk[max(0, ex[1] - ys):max(0, ex[3] - ys), max(0, ex[0] - xs):max(0, ex[2] - xs)] = False
                e = float(np.mean(np.abs(a - b)[msk]))
                if best is None or e < best[0]: best = (e, s, ox * k, oy * k)
    # Feinsuche ±k Pixel in voller Größe
    e0, s, ox0, oy0 = best; sw, sh = int(round(cw * s)), int(round(ch * s)); c = gray(np.asarray(Image.fromarray((clip0 * 255).astype(np.uint8)).resize((sw, sh), Image.BILINEAR)).astype(np.float32) / 255); sgf = gray(still)
    for oy in range(oy0 - k, oy0 + k + 1):
        for ox in range(ox0 - k, ox0 + k + 1):
            ys, xs = max(0, oy), max(0, ox); ye, xe = min(H, oy + sh), min(W, ox + sw)
            e = float(np.mean(np.abs(sgf[ys:ye:2, xs:xe:2] - c[ys - oy:ye - oy:2, xs - ox:xe - ox:2])))
            if e < best[0] or (ox, oy) == (ox0, oy0): best = (e, s, ox, oy) if e < best[0] else best
    return best

class Feuer:
    def __init__(self, path, still, box, T, fade=1.0):
        clip, self.fps = frames(path); n = len(clip); F = max(2, int(round(fade * self.fps))); L = n - F
        # Schleifenlänge so wählen, dass sie in die Gesamtschleife T passt (sonst springt das Feuer an deren Ende)
        while L > 4 and abs((T * self.fps / L) - round(T * self.fps / L)) > 1e-6: L -= 1; F = n - L
        e, s, ox, oy = align(clip[0], still, box); self.err = e
        H, W = still.shape[:2]; ch, cw = clip.shape[1:3]; sw, sh = int(round(cw * s)), int(round(ch * s))
        x0, y0, bw, bh = box; X0, X1, Y0, Y1 = int(max(0, x0 - bw * 2.6)), int(min(W, x0 + bw * 2.6)), int(max(0, y0 - bh * 2.6)), int(min(H, y0 + bh * .5))
        self.win = (X0, X1, Y0, Y1)
        def place(f):
            big = np.asarray(Image.fromarray((f * 255 + .5).astype(np.uint8)).resize((sw, sh), Image.LANCZOS)).astype(np.float32) / 255
            out = still[Y0:Y1, X0:X1].copy(); ys, xs = max(Y0, oy), max(X0, ox); ye, xe = min(Y1, oy + sh), min(X1, ox + sw)
            out[ys - Y0:ye - Y0, xs - X0:xe - X0] = big[ys - oy:ye - oy, xs - ox:xe - ox]; return out
        P = np.stack([place(f) for f in clip])
        # Farbe an das Standbild angleichen: Verstärkung je Kanal aus den ruhigen Stellen des Fensters
        med = np.median(P, 0); calm = np.abs(med - still[Y0:Y1, X0:X1]).sum(-1) < .12
        if calm.sum() > 50: g = (still[Y0:Y1, X0:X1][calm].mean(0) + 1e-3) / (med[calm].mean(0) + 1e-3); P = P * np.clip(g, .8, 1.25)
        # Nahtlose Schleife: die letzten F Bilder in die ersten überblenden
        loop = P[:L].copy()
        for k in range(F): al = (k + 1) / (F + 1); loop[k] = P[k] * al + P[k + L] * (1 - al)
        self.loop = loop
        # Ruhiger Grund ohne Flamme: dunkelste Stellen über die Zeit (Flammen machen nur heller). Darauf je Bild nur, was heller ist als
        # dieser Grund – so scheinen keine leicht verschobenen Ziegel des Clips durch, und die gemalte Flamme des Standbilds verschwindet
        self.base = np.percentile(P, 12, axis=0).astype(np.float32); self.bl = gray(self.base)
        var = P.std(0).max(-1); hot = np.clip((gray(P).max(0) - self.bl - .06) * 5, 0, 1)
        m = np.clip(np.clip((var - .035) * 14, 0, 1) + hot, 0, 1)
        yy, xx = np.mgrid[Y0:Y1, X0:X1]; near = np.clip(1.6 - np.hypot((xx - x0) / (bw * 2.2), (yy - (y0 - bh * .9)) / (bh * 1.9)), 0, 1); m = m * near
        from PIL import ImageFilter
        r = max(2, int(bw * .14)); mi = Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(2 * (r // 2) + 1)).filter(ImageFilter.GaussianBlur(r))
        self.mask = (np.asarray(mi).astype(np.float32) / 255)[..., None]; self.soft = max(1, int(bw * .03))

    def apply(self, img, t):
        # Bild zur Zeit t: zwischen den Clipbildern weich überblenden (Clip hat weniger Bilder je Sekunde als das Raumvideo)
        p = (t * self.fps) % len(self.loop); i = int(p); f = p - i; c = self.loop[i] * (1 - f) + self.loop[(i + 1) % len(self.loop)] * f
        X0, X1, Y0, Y1 = self.win; Y1 = min(Y1, img.shape[0])
        if Y1 <= Y0: return
        from PIL import ImageFilter
        a = np.clip((gray(c) - self.bl - .05) * 7, 0, 1); a = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(self.soft))).astype(np.float32)[..., None] / 255
        n = Y1 - Y0; M = self.mask[:n]; fl = (self.base * (1 - a) + c * a)[:n]
        img[Y0:Y1, X0:X1] = img[Y0:Y1, X0:X1] * (1 - M) + fl * M
