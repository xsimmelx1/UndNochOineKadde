// Einfache Dialoge (keine Browser-Popups). open(html, {center, close}) → Element; close() schließt.
const root = () => document.getElementById("modal");
let onClose = null;
export function open(html, { center = false, dismiss = true, onclose = null, cls = "" } = {}) {
  const m = root();
  m.className = center ? "center" : "";
  m.innerHTML = `<div class="sheet${cls ? " " + cls : ""}" role="dialog" aria-modal="true">${html}</div>`;
  const h = m.querySelector(".sheet h2"); if (h) { h.id = "mtitle"; m.firstElementChild.setAttribute("aria-labelledby", "mtitle"); }
  m.hidden = false;
  onClose = onclose;
  m.onclick = e => { if (dismiss && e.target === m) close(); };
  m.onkeydown = e => {
    if (dismiss && e.key === "Escape") close();
    // Fokus bleibt im Dialog (sonst erreicht man mit Tab das Spiel dahinter)
    if (e.key === "Tab") {
      const f = [...m.querySelectorAll("button, [tabindex], input, textarea, summary, a[href]")].filter(x => !x.disabled && x.offsetParent !== null);
      if (!f.length) return;
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
    }
  };
  const sh = m.firstElementChild;
  sh.querySelector("button, [tabindex], input")?.focus({ preventScroll: true });
  return sh;
}
// Nachträglich festlegen, was beim Schließen passieren soll (für Dialoge, die jemand anderes geöffnet hat)
export function whenClosed(f) { onClose = f; }
export function close() {
  const m = root(); if (m.hidden) return;
  m.hidden = true; m.innerHTML = "";
  const f = onClose; onClose = null; if (f) f();
}
export const isOpen = () => !root().hidden;
