// Verbindung eines Sitzes zum Spielraum (engine/room.js).
// localLink: der Raum läuft im selben Programm (Einzelspiel, Tests). Die Schnittstelle ist dieselbe wie später
// bei der Online-Verbindung: send(Aktion) hin, Nachrichten zurück – der Sitz bekommt nur, was er sehen darf
// (gekürzte Ereignisse und seine Sicht), nie den vollen Spielstand.
// Nachrichten an on(f): { t: "ev", ev: [Ereignisse], view: Sicht des Sitzes samt Uhren } | { t: "reject", a }
// Zeit: eigene Raumzeit in ms. Im Einzelspiel steht sie still, solange pausiert ist (App im Hintergrund) –
// ein Server läuft dagegen einfach weiter.
import { createRoom } from "./room.js";

export const realClock = () => ({
  now: () => (typeof performance !== "undefined" ? performance.now() : Date.now()),
  set: (f, ms) => setTimeout(f, ms),
  clear: id => clearTimeout(id),
});

export function localLink({ cfg, seed, botSeed = seed, seat = 0, turnTime = 0, times = {}, restore = null, autoDraw = false, clock = realClock() }) {
  let virt = restore?.at ?? 0, base = clock.now(), paused = false, closed = false, timer = null, busyAt = null;
  const now = () => (paused ? virt : virt + (clock.now() - base));
  const room = createRoom({ cfg, seed, botSeed, now: now(), turnTime, times, restore, autoDraw: autoDraw ? cfg.players.map((_, q) => q === seat) : false });
  const subs = new Set();
  const send = msg => { for (const f of [...subs]) f(msg); };
  const emit = ev => send({ t: "ev", ev: room.outFor(ev, seat), view: room.viewFor(seat, now()) });

  // nächsten Zeitauftrag des Raums abwarten (Bots, „Letzte!“-Fenster, Zugzeit, Partie-Uhr)
  function schedule() {
    if (timer != null) { clock.clear(timer); timer = null; }
    if (paused || closed || busyAt != null || room.state.finished) return;
    const at = room.nextAt(); if (at === Infinity) return;
    timer = clock.set(() => {
      timer = null; if (paused || closed || busyAt != null) return;
      // auch ohne Ereignis melden, wenn sich etwas getan hat (z. B. „Letzte!“-Fenster still abgelaufen: lapse)
      const n0 = room.state.log.length, ev = room.tick(now()); if (ev.length || room.state.log.length !== n0) emit(ev);
      schedule();
    }, Math.max(0, at - now()));
  }

  return {
    seat,
    on(f) { subs.add(f); return () => subs.delete(f); },
    // Beginn: neue Partie → Austeil-Ereignisse; wiederhergestellt → nur die Sicht (der Tisch zeichnet den Stand)
    start() { emit(restore ? [] : room.initial); schedule(); },
    send(a) {
      if (closed || room.state.finished) return false;
      // mitten in einer Animation (Reinwerfen, Rufen): bisherige Aufträge gleich nachrücken und ab hier neu zählen – sonst
      // bekäme der nächste Bot die schon vergangene Animationszeit obendrauf und stand danach sichtbar still
      if (busyAt != null) { const t = now(); room.shift(t - busyAt); busyAt = t; }
      const r = room.act(seat, a, now());
      if (!r.ok) { send({ t: "reject", a }); return false; }
      emit(r.ev);                                                    // auch ohne Ereignis: die Sicht hat sich geändert (z. B. Auto-Play aus)
      schedule(); return true;
    },
    // Nur im selben Programm: der Tisch spielt gerade Ereignisse ab. Solange ruht alles außer der Partie-Uhr;
    // danach rücken die wartenden Aufträge um genau diese Zeit nach hinten (Bots denken erst nach dem Flug nach).
    busy(on) {
      if (closed) return;
      if (on) { if (busyAt == null) { busyAt = now(); if (timer != null) { clock.clear(timer); timer = null; } } return; }
      if (busyAt == null) return;
      room.shift(now() - busyAt); busyAt = null; schedule();
    },
    pause() { if (paused || closed) return; virt = now(); paused = true; if (timer != null) { clock.clear(timer); timer = null; } },
    resume() { if (!paused || closed) return; base = clock.now(); paused = false; schedule(); },
    get paused() { return paused; },
    // Optionen mitten in der Partie (nur gegen Bots): Automatisch ziehen, Tempo
    autoDraw(on) { const ev = room.setAutoDraw(seat, on, now()); if (ev.length) emit(ev); schedule(); },
    times(t) { room.setTimes(t); },
    view: () => room.viewFor(seat, now()),
    // zum Speichern: Raumzustand + Raumzeit; mit restore wieder aufnehmen
    save: () => ({ ...room.save(), at: now() }),
    // Nur lokal: voller Stand nach Partieende (Abrechnung, Rückblick). Online schickt ihn der Server am Ende.
    final: () => (room.state.finished ? room.state : null),
    peek: () => room.state,                                          // nur lokal/Tests: voller Stand (nie an einen Tisch geben)
    close() { closed = true; if (timer != null) { clock.clear(timer); timer = null; } subs.clear(); },
  };
}

// Testuhr: Zeit läuft nur per advance(ms), fällige Aufträge in Zeitreihenfolge
export function fakeClock() {
  let t = 0, id = 0; const jobs = new Map();
  return {
    now: () => t,
    set: (f, ms) => { jobs.set(++id, { f, at: t + Math.max(0, ms) }); return id; },
    clear: k => jobs.delete(k),
    advance(ms) {
      const end = t + ms;
      for (let guard = 0; guard < 100000; guard++) {
        let nk = null, nj = null;
        for (const [k, j] of jobs) if (j.at <= end && (!nj || j.at < nj.at)) { nk = k; nj = j; }
        if (!nj) break;
        jobs.delete(nk); t = nj.at; nj.f();
      }
      t = end;
    },
    // bis zum nächsten Auftrag springen (false: keiner da)
    step() { let nj = null; for (const j of jobs.values()) if (!nj || j.at < nj.at) nj = j; if (!nj) return false; this.advance(nj.at - t); return true; },
  };
}
