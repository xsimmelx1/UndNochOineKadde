// Ein Spielzug wie ein Mensch: in der Seite entscheiden, was man antippen würde – dann echt tippen (b.tap prüft Sichtbarkeit).
// Rückgabe: "done" (Ergebnis da), "wait" (Bot ist dran), "idle", "fehl:<was>" (Tippen ging nicht) oder die Art des Zugs.
export async function humanStep(b, { nocall = false, jumpRate = 0.5 } = {}) {
  const d = await b.q(`(() => {
    document.querySelectorAll("[data-tapme]").forEach(x => x.removeAttribute("data-tapme"));
    // große Hand: wie ein Mensch erst zur Karte wischen, wenn sie außerhalb des sichtbaren Teils liegt
    const swipe = el => { const h = el.closest("#hand.scroll"); if (!h) return; const b = h.getBoundingClientRect(), r = el.getBoundingClientRect(); if (r.left < b.left || r.left + r.width * .5 > b.right) h.scrollTo({ left: Math.max(0, +el.dataset.x - h.clientWidth / 3), behavior: "instant" }); };
    const mark = (el, kind) => { swipe(el); el.setAttribute("data-tapme", ""); return kind; };
    if (document.querySelector(".result")) return "done";
    const m = document.querySelector("#modal:not([hidden]) .sheet");
    if (m) {
      const ch = [...m.querySelectorAll("[data-ch]")]; if (ch.length) { const x = ch[Math.floor(Math.random() * ch.length)]; return mark(x, "modal:ch-" + x.dataset.ch); }
      const x = m.querySelector("[data-c],[data-q],[data-auto]"); return x ? mark(x, "modal:" + (x.dataset.c ?? x.dataset.q ?? "auto")) : "modal?";
    }
    const acts = [...document.querySelectorAll("#actions [data-a], #bigcall[data-a]:not([disabled])")];
    const pick = a => acts.find(x => x.dataset.a === a);
    const c = pick("call") || pick("catch"); if (c && !(${nocall} && Math.random() < .7)) return mark(c, c.dataset.a);
    const hint = document.querySelector("#hint"); if (!hint) return "wait";
    const offer = document.querySelector("#offer .offer .c"); if (offer && hint.textContent.startsWith("Wähle")) return mark(offer, "pick");
    if (!hint.classList.contains("me")) return "wait";
    const pd = pick("playdrawn"); if (pd) return mark(pd, "playdrawn");
    const ok = [...document.querySelectorAll("#hand .c.ok")]; if (ok.length) return mark(ok[Math.floor(Math.random() * ok.length)], "play");
    const jmp = document.querySelector("#hand .c.jump"); if (jmp && Math.random() < ${jumpRate}) return mark(jmp, "jump");
    const dr = pick("draw") || document.querySelector("#drawpile"); if (dr) return mark(dr, "draw");
    return "idle";
  })()`);
  if (["done", "wait", "idle", "modal?"].includes(d)) return d;
  let ok = await b.tap("[data-tapme]", { wait: 0, tries: 8 });
  if (ok && d === "play") {                                   // Karte ist jetzt angehoben – nochmal tippen spielt sie
    await new Promise(r => setTimeout(r, 260));
    if (await b.q(`!!document.querySelector("[data-tapme].sel")`)) ok = await b.tap("[data-tapme]", { wait: 0, tries: 8 });
  }
  return ok ? d : "fehl:" + d;
}

// So lange spielen, bis ein Bot dran ist (z. B. um Pausen zu prüfen)
export async function playUntilBot(b, sleep, max = 60) {
  for (let i = 0; i < max; i++) {
    const bot = await b.q(`(() => { const h = document.querySelector("#hint"); return !!h && !h.classList.contains("me") && /ist dran/.test(h.textContent) && !document.querySelector("#modal:not([hidden])"); })()`);
    if (bot) return true;
    const r = await humanStep(b);
    if (r === "done") return false;
    await sleep(350);
  }
  return false;
}
