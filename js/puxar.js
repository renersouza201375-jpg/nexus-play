// Puxar a tela para baixo (celular e tablet): atualiza a página, como nos aplicativos.
import { $ } from './core.js';

const FULL = 64, MAX = 96; // distância que já atualiza e até onde o aviso desce
const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 10-2.3 6.3M20 5v6h-6"/></svg>';

/** Não puxa com janela, menu ou player aberto, nem dentro de algo que tem rolagem própria. */
function canPull(target) {
  if (window.scrollY > 0 || document.body.classList.contains('noscroll')) return false;
  if ($('.modal, .player:not(.mini), .sheet:not([hidden])')) return false;
  if (target.closest?.('.player, .bottomnav, #tvbar, input[type=range]')) return false;
  for (let el = target; el && el !== document.body; el = el.parentElement) if (el.scrollTop > 0) return false;
  return true;
}

/** refresh: atualiza a tela; o aviso some quando ela termina. */
export function startPull(refresh) {
  const tip = document.createElement('div');
  tip.id = 'puxar'; tip.setAttribute('role', 'status');
  tip.innerHTML = ICON + '<span></span>';
  document.body.append(tip);
  let start = null, dist = 0, pulling = false, busy = false;
  const show = (d, text) => {
    dist = d;
    tip.style.setProperty('--y', d + 'px'); tip.style.setProperty('--r', d * 4 + 'deg');
    tip.classList.toggle('on', d > 0);
    if (tip.lastChild.textContent !== text) tip.lastChild.textContent = text;
  };
  const reset = () => { start = null; pulling = false; tip.classList.remove('drag'); if (!busy) show(0, ''); };

  document.addEventListener('touchstart', (e) => {
    if (busy) return;
    reset();
    if (e.touches.length === 1 && canPull(e.target)) start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (!start) return;
    if (e.touches.length > 1) return reset();
    const dx = e.touches[0].clientX - start.x, dy = e.touches[0].clientY - start.y;
    if (!pulling) {
      if (!dx && !dy) return;
      // O primeiro movimento decide: para cima ou para os lados é rolagem normal
      if (dy <= Math.abs(dx) || !e.cancelable) { start = null; return; }
      pulling = true; tip.classList.add('drag');
    }
    if (e.cancelable) e.preventDefault();
    const d = Math.max(0, Math.min(MAX, dy * 0.5));
    show(d, d >= FULL ? 'Solte para atualizar' : 'Puxe para atualizar');
  }, { passive: false });
  document.addEventListener('touchend', async () => {
    if (!pulling || dist < FULL) return reset();
    busy = true; reset();
    tip.classList.add('busy'); show(FULL, 'Atualizando…');
    try { await refresh(); } finally { busy = false; tip.classList.remove('busy'); show(0, ''); }
  });
  document.addEventListener('touchcancel', reset);
}
