// Mikrofon-Aufnahme für eigene Klänge mit Ton-Auslöser: Die Aufnahme beginnt genau beim ersten lauten Ton (plus kurzer
// Vorlauf, damit der Anschlag nicht abgeschnitten wird) und endet nach kurzer Stille. Gearbeitet wird mit den Rohdaten
// (Sample-genau), nicht mit Zeitstempeln – deshalb ist nichts zeitversetzt. Ergebnis: WAV (16 bit, mono), Pegel normalisiert.
const CALIB_S = .4, PRE_S = .012, TAIL_S = .08, SILENT_S = .8, WAIT_S = 30;

export const canRecord = () => !!(navigator.mediaDevices?.getUserMedia && (window.AudioContext || window.webkitAudioContext));

// onState(state, info): "open" | "calib" | "armed" | "rec" | "done" | "error"; onLevel(peak 0..1, trigger 0..1)
// Rückgabe: { stop(), cancel(), done: Promise<{ wav: ArrayBuffer, dur } | null> }
export function record({ onState = () => {}, onLevel = () => {}, maxS = 10 } = {}) {
  let stream = null, ac = null, proc = null, src = null, mute = null, state = "open", finished = false;
  let resolve; const done = new Promise(r => { resolve = r; });
  const pre = [], chunks = [];                 // pre: letzte Blöcke vor dem Auslösen, chunks: Aufnahme
  let calibPeaks = [], trig = .03, endThr = .01, sr = 48000, got = 0, armedAt = 0, silent = 0, trigIdx = 0, recLen = 0;

  const cleanup = () => {
    try { proc && (proc.onaudioprocess = null); src?.disconnect(); proc?.disconnect(); mute?.disconnect(); } catch { /* egal */ }
    stream?.getTracks().forEach(t => t.stop()); ac?.close?.().catch(() => {});
  };
  const fail = (msg) => { if (finished) return; finished = true; cleanup(); onState("error", { msg }); resolve(null); };
  const finish = () => {
    if (finished) return; finished = true; cleanup();
    if (state !== "rec" || !recLen) { onState("error", { msg: "Kein Ton erkannt." }); resolve(null); return; }
    const all = new Float32Array(recLen); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
    // Ende: letzte Stelle über der Stille-Schwelle + kurzer Nachklang
    let end = all.length - 1; while (end > trigIdx && Math.abs(all[end]) < endThr * 1.5) end--;
    end = Math.min(all.length, end + Math.round(TAIL_S * sr));
    const start = Math.max(0, trigIdx - Math.round(PRE_S * sr));
    const out = all.slice(start, Math.max(start + 1, end));
    // Pegel auf ~-1 dB bringen (höchstens ×8, sonst wird Rauschen laut), kurz ein- und ausblenden gegen Knacken
    let peak = 0; for (const v of out) peak = Math.max(peak, Math.abs(v));
    const gain = peak > 0 ? Math.min(8, .89 / peak) : 1, fi = Math.min(out.length, Math.round(.002 * sr)), fo = Math.min(out.length, Math.round(.04 * sr));
    for (let i = 0; i < out.length; i++) { let g = gain; if (i < fi) g *= i / fi; const r = out.length - 1 - i; if (r < fo) g *= r / fo; out[i] *= g; }
    const dur = out.length / sr; onState("done", { dur }); resolve({ wav: toWav(out, sr), dur });
  };

  const onBlock = (e) => {
    if (finished) return;
    const d = new Float32Array(e.inputBuffer.getChannelData(0)); let peak = 0, sq = 0;
    for (const v of d) { const a = Math.abs(v); if (a > peak) peak = a; sq += v * v; }
    const rms = Math.sqrt(sq / d.length); got += d.length;
    if (state === "calib") {
      calibPeaks.push(peak); onLevel(peak, 1);
      if (got >= CALIB_S * sr) {
        // Grundrauschen: Median der Spitzen – ein einzelnes Geräusch beim Antippen verfälscht ihn nicht
        const s = calibPeaks.sort((a, b) => a - b), floor = s[Math.floor(s.length / 2)] || 0;
        trig = Math.min(.35, Math.max(.03, floor * 4)); endThr = Math.max(.006, floor * 1.6);
        state = "armed"; armedAt = got; onState("armed", { trig });
      }
      return;
    }
    if (state === "armed") {
      onLevel(peak, trig);
      if (peak >= trig) {
        // genaue Stelle im Block suchen; Vorlauf aus den gemerkten Blöcken davor
        let i = 0; while (i < d.length && Math.abs(d[i]) < trig) i++;
        const preLen = pre.reduce((n, c) => n + c.length, 0);
        for (const c of pre) chunks.push(c); chunks.push(d); recLen = preLen + d.length; trigIdx = preLen + i;
        state = "rec"; silent = 0; onState("rec", {}); return;
      }
      pre.push(d); while (pre.length > 4) pre.shift();
      if (got - armedAt > WAIT_S * sr) finish();
      return;
    }
    if (state === "rec") {
      chunks.push(d); recLen += d.length; onLevel(peak, trig);
      silent = rms < endThr ? silent + d.length : 0;
      if (silent >= SILENT_S * sr || recLen - trigIdx >= maxS * sr) finish();
    }
  };

  // AudioContext noch während des Tipps anlegen (iOS/Safari lassen ihn sonst ohne Nutzergeste stumm)
  try { if (canRecord()) { const C = window.AudioContext || window.webkitAudioContext; ac = new C(); ac.resume?.().catch(() => {}); } } catch { ac = null; }
  (async () => {
    if (!canRecord() || !ac) return fail("Aufnehmen geht in diesem Browser nicht (nur über https).");
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
    } catch (e) {
      return fail(e?.name === "NotAllowedError" || e?.name === "SecurityError" ? "Mikrofon nicht erlaubt – in den Browser-Einstellungen für diese Seite freigeben." : e?.name === "NotFoundError" ? "Kein Mikrofon gefunden." : "Mikrofon lässt sich nicht öffnen.");
    }
    if (finished) { stream.getTracks().forEach(t => t.stop()); return; }   // abgebrochen: cleanup hat ac schon geschlossen
    try {
      if (ac.state === "suspended") await ac.resume();
      sr = ac.sampleRate; src = ac.createMediaStreamSource(stream);
      // ScriptProcessor: überall verfügbar; die Blockgröße spielt keine Rolle, weil sample-genau geschnitten wird
      proc = ac.createScriptProcessor(1024, 1, 1); mute = ac.createGain(); mute.gain.value = 0;
      proc.onaudioprocess = onBlock; src.connect(proc); proc.connect(mute).connect(ac.destination);
      state = "calib"; onState("calib", {});
    } catch { fail("Aufnahme konnte nicht starten."); }
  })();

  return {
    done,
    stop: () => { if (state === "rec") finish(); else fail("Kein Ton erkannt."); },
    cancel: () => { if (finished) return; finished = true; cleanup(); resolve(null); },
  };
}

function toWav(f, sr) {
  const b = new ArrayBuffer(44 + f.length * 2), v = new DataView(b), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + f.length * 2, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, f.length * 2, true);
  for (let i = 0; i < f.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, f[i])) * 32767, true);
  return b;
}
