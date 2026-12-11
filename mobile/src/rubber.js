// Elástico de rolagem estilo Apple: puxar além do topo ou do fim afasta o conteúdo com resistência
// e solta com uma mola. Funciona igual no iPhone e no Android.
const DAMP = 0.55;
const SPRING = 'transform 620ms cubic-bezier(.2, 1.55, .35, 1)';

export function setupRubberBand(target) {
  if (!target || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let edge = null, startY = 0, lastY = 0, raw = 0, active = false, tracking = false, axisLocked = null, startX = 0;

  const atTop = () => window.scrollY <= 0;
  const atBottom = () => window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
  const damp = distance => {
    const limit = window.innerHeight * 0.6;
    return (1 - 1 / (Math.abs(distance) * DAMP / limit + 1)) * limit * Math.sign(distance);
  };
  const apply = offset => { target.style.transition = 'none'; target.style.transform = `translate3d(0, ${offset.toFixed(1)}px, 0)`; };
  const release = () => {
    if (!active) return;
    active = false; raw = 0;
    target.style.transition = SPRING;
    target.style.transform = 'translate3d(0, 0, 0)';
    setTimeout(() => { if (!active) { target.style.transition = ''; target.style.transform = ''; } }, 700);
  };

  document.addEventListener('touchstart', event => {
    if (event.touches.length !== 1 || document.querySelector('dialog[open]') || !event.target.closest?.('#app')) { tracking = false; return; }
    tracking = true; axisLocked = null;
    startY = lastY = event.touches[0].clientY; startX = event.touches[0].clientX;
    if (active) { target.style.transition = 'none'; }
  }, { passive: true });

  document.addEventListener('touchmove', event => {
    if (!tracking) return;
    const touch = event.touches[0];
    if (axisLocked === null && (Math.abs(touch.clientX - startX) > 6 || Math.abs(touch.clientY - startY) > 6)) {
      axisLocked = Math.abs(touch.clientY - startY) >= Math.abs(touch.clientX - startX) ? 'y' : 'x';
    }
    if (axisLocked === 'x') { lastY = touch.clientY; return; }
    const delta = touch.clientY - lastY;
    lastY = touch.clientY;
    if (!active) {
      const scrollable = document.documentElement.scrollHeight > window.innerHeight + 2;
      if (atTop() && delta > 0) edge = 'top';
      else if (scrollable && atBottom() && delta < 0) edge = 'bottom';
      else if (!scrollable && delta !== 0) edge = delta > 0 ? 'top' : 'bottom';
      else return;
      active = true; raw = 0;
    }
    raw += delta;
    // voltou ao ponto de partida: devolve a rolagem normal ao navegador
    if ((edge === 'top' && raw <= 0) || (edge === 'bottom' && raw >= 0)) { release(); return; }
    if (event.cancelable) event.preventDefault();
    apply(damp(raw));
  }, { passive: false });

  const end = () => { tracking = false; release(); };
  document.addEventListener('touchend', end, { passive: true });
  document.addEventListener('touchcancel', end, { passive: true });
}
