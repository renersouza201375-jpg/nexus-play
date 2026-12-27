// Nexus Play: roteador, menus, busca global, modo TV (controle remoto) e perfis.
import { $, $$, esc, SAVE, toast, storage, getSetting, setSetting, applyAgeSignal, ageCap, kids, kidsBlocked, expireCache } from './core.js';
import * as P from './pages.js';
import { openPlayer } from './player.js';
import { profiles } from './profile.js';
import { loadCatalog } from './sources.js';
import { playerTest } from './diag.js';
import * as E from './esportes.js';
import { sourcesPage } from './painel.js';
import { alerts } from './avisos.js';
import { music, audioItem } from './musica.js';
import { library } from './biblioteca.js';
import { kidsHome } from './infantil.js';
import { locadora } from './locadora.js';
import { startTV } from './transmitir.js';
import { startPull } from './puxar.js';
import { savingVideo } from './meus-videos.js';
import { appBar, bindAppBar, downloadPage } from './baixar.js';

const NAV = [
  ['inicio', 'Início', '#/', 'M3 11l9-8 9 8v10h-6v-6H9v6H3z'],
  ['filmes', 'Filmes', '#/filmes', 'M4 4h16v16H4zM8 4v16M16 4v16M4 9h4M4 15h4M16 9h4M16 15h4'],
  ['locadora', 'Locadora', '#/locadora', 'M3 9a3 3 0 000 6v4h18v-4a3 3 0 010-6V5H3zM14 5v14'],
  ['series', 'Séries', '#/series', 'M3 6h18v12H3zM8 21h8M12 18v3'],
  ['tv', 'TV ao vivo', '#/tv', 'M2 7h20v13H2zM7 2l5 5 5-5'],
  ['esportes', 'Esportes', '#/esportes', 'M12 2a10 10 0 100 20 10 10 0 000-20zM12 7l4 3-1.5 5h-5L8 10z'],
  ['musica', 'Música', '#/musica', 'M9 18a3 3 0 11-3-3c1 0 2 .3 3 1V4l11-2v13a3 3 0 11-3-3c1 0 2 .3 3 1'],
  ['lancamentos', 'Lançamentos', '#/lancamentos', 'M12 2l3 7h7l-5.5 4.5 2 7L12 16l-6.5 4.5 2-7L2 9h7z'],
  ['minha-lista', 'Minha biblioteca', '#/minha-lista', 'M12 5v14M5 12h14'],
];
const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

/* ---------- Detecção de TV ---------- */
const params = new URLSearchParams(location.search);
const isTV = params.get('tv') === '1' || /Android TV|GoogleTV|AFT[A-Z]|SMART-TV|SmartTV|Tizen|Web0S|webOS|BRAVIA|NexusPlayTV/i.test(navigator.userAgent) || storage.get('np:tvmode', false);
document.documentElement.classList.toggle('tv', isTV);

/* ---------- Estrutura ---------- */
function shell() {
  const prof = profiles.current();
  document.body.innerHTML = `
  <a class="skip" href="#main">Pular para o conteúdo</a>
  <header class="top">
    <a class="logo" href="#/" aria-label="Nexus Play, início"><span>NEXUS</span><b>PLAY</b></a>
    <nav class="mainnav" aria-label="Menu principal">${NAV.map(([id, t, h, d]) => `<a href="${h}" data-route="${id}" data-nav>${icon(d)}<span>${t}</span></a>`).join('')}</nav>
    <form class="gsearch" role="search" id="gsearch"><input id="gq" type="search" placeholder="Buscar filmes, atores, séries, canais" aria-label="Busca global" autocomplete="off" enterkeyhint="search"><button aria-label="Buscar">${icon('M10 3a7 7 0 105 12l5 5 1.5-1.5-5-5A7 7 0 0010 3z')}</button></form>
    <a class="who" href="#/perfil" data-nav title="Perfil">${esc(prof?.name?.[0] || '?')}</a>
  </header>
  ${isTV ? '' : appBar()}
  <main id="main" tabindex="-1"></main>
  <footer class="foot"><span>NEXUS PLAY</span><a href="#/gratis">Filmes grátis</a><a href="#/em-alta">Em alta nas plataformas</a><a href="#/fontes">Fontes e serviços</a><a href="#/perfil">Perfil</a><a href="#/baixar">Baixar o app</a><small>Dados de filmes e séries: TMDB e TVmaze. Este produto usa a API do TMDB, mas não é endossado nem certificado pelo TMDB.</small></footer>
  <nav class="bottomnav" aria-label="Menu inferior">
    ${NAV.filter(([id]) => ['inicio', 'filmes', 'series', 'esportes'].includes(id)).map(([id, t, h, d]) => `<a href="${h}" data-route="${id}">${icon(d)}<span>${t}</span></a>`).join('')}
    <button id="more">${icon('M4 6h16M4 12h16M4 18h16')}<span>Mais</span></button>
  </nav>
  <div class="sheet" id="sheet" hidden><div class="sbox">
    ${NAV.filter(([id]) => ['locadora', 'tv', 'musica', 'lancamentos', 'minha-lista'].includes(id)).map(([id, t, h, d]) => `<a href="${h}" data-route="${id}">${icon(d)}<span>${t}</span></a>`).join('')}
    <a href="#/busca">${icon('M10 3a7 7 0 105 12l5 5 1.5-1.5-5-5A7 7 0 0010 3z')}<span>Buscar</span></a>
    <a href="#/gratis">${icon('M8 5v14l11-7z')}<span>Filmes grátis</span></a>
    <a href="#/em-alta">${icon('M3 17l6-6 4 4 8-8')}<span>Em alta</span></a>
    <a href="#/perfil">${icon('M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0')}<span>Perfil</span></a>
  </div></div>`;
  $('#gsearch').onsubmit = (e) => { e.preventDefault(); const q = $('#gq').value.trim(); if (q) location.hash = '#/busca/' + encodeURIComponent(q); $('#gq').blur(); };
  if (!isTV) bindAppBar();
  $('#more').onclick = () => { $('#sheet').hidden = !$('#sheet').hidden; };
  $('#sheet').onclick = (e) => { if (e.target.id === 'sheet' || e.target.closest('a')) $('#sheet').hidden = true; };
}

/* ---------- Roteador ---------- */
const ROUTES = {
  '': ['inicio', (el) => (kids() ? kidsHome(el) : P.home(el))], filmes: ['filmes', P.movies], filme: ['filmes', P.movie], locadora: ['locadora', locadora], series: ['series', P.series], serie: ['series', P.serie],
  tv: ['tv', P.tv], canal: ['tv', P.channel], esportes: ['esportes', P.sports], jogo: ['esportes', E.game], time: ['esportes', E.team], lancamentos: ['lancamentos', P.releases], musica: ['musica', music], audio: ['musica', audioItem],
  'minha-lista': ['minha-lista', library], biblioteca: ['minha-lista', library], busca: ['', P.search], pessoa: ['', P.person], config: ['', P.settings], 'em-alta': ['', P.trending],
  perfil: ['', (el) => profiles.page(el)],
  classico: ['filmes', P.classic], 'dominio-publico': ['filmes', P.publicDomain], gratis: ['filmes', P.publicDomain], fontes: ['', sourcesPage], baixar: ['', downloadPage], seriado: ['series', P.serial], 'teste-player': ['', playerTest],
};
// Sem classificação por programa (TV) ou ferramentas do responsável: ficam fora do perfil infantil
const NOT_KIDS = ['tv', 'canal', 'fontes', 'teste-player', 'baixar'];
let token = 0;
async function route() {
  const h = location.hash;
  if (h && !h.startsWith('#/')) return; // âncora interna da página
  const [, name = '', arg = ''] = (h.slice(1) || '/').split('/');
  const [navId, fn] = ROUTES[name] || ROUTES[''];
  P.stopTimers();
  profiles.mark();
  if (profiles.locked(name)) return profiles.gate(() => route());
  $$('[data-route]').forEach((a) => a.classList.toggle('on', a.dataset.route === navId));
  const main = $('#main');
  const my = ++token;
  main.classList.remove('in'); void main.offsetWidth; main.classList.add('in');
  // Cada navegação ganha uma caixa própria: se uma página antiga terminar de carregar depois,
  // ela escreve numa caixa que já saiu da tela e não apaga a página atual.
  const box = document.createElement('div');
  box.className = 'page';
  main.replaceChildren(box);
  window.scrollTo(0, 0);
  document.title = (NAV.find((n) => n[0] === navId)?.[1] || 'Nexus Play') + ' · Nexus Play';
  try {
    if (kids()) await loadCatalog(); // a classificação dos títulos vem do catálogo
    if (kids() && NOT_KIDS.includes(name)) box.innerHTML = kidsBlocked(); else await fn(box, arg);
  } catch (e) { console.error(e); if (my === token) box.innerHTML = '<div class="empty err"><p>Algo deu errado ao abrir esta página.</p><a class="btn" href="#/">Voltar ao início</a></div>'; }
  if (my === token && isTV) tvFocusFirst();
}
window.addEventListener('hashchange', route);

/* ---------- Ações globais ---------- */
document.addEventListener('click', (e) => {
  const ft = e.target.closest('.ftoggle');
  if (ft) { const f = ft.closest('.filters'); f.classList.toggle('open'); ft.setAttribute('aria-expanded', f.classList.contains('open')); return; }
  const b = e.target.closest('[data-save]');
  if (b) {
    const [list, on, off, added, removed] = SAVE[b.dataset.save], has = list.toggle(JSON.parse(b.dataset.item));
    b.textContent = has ? on : off; b.setAttribute('aria-pressed', has);
    toast(has ? added : removed);
  }
});

/* ---------- Navegação por controle remoto (setas, OK, voltar) ---------- */
const FOCUSABLE = 'a[href], button:not([disabled]), select, input, [data-nav], [tabindex="0"]';
const visible = (el) => { if (el.closest('[hidden]')) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
const SKIP = '.bottomnav, .skip, #sheet[hidden]';
const focusRoot = () => $('.pl-menu') || $('.modal, .player:not(.mini)') || document;
/** near: deixa de fora as fileiras a mais de uma tela e meia. Medir centenas de cartazes a cada tecla trava a TV. */
function candidates(near) {
  const far = new Set(near ? $$('.shelf').filter((s) => { const r = s.getBoundingClientRect(); return r.bottom < -1.5 * innerHeight || r.top > 2.5 * innerHeight; }) : []);
  return $$(FOCUSABLE, focusRoot()).filter((el) => !el.closest(SKIP) && !(far.size && far.has(el.closest('.shelf'))));
}
function nearest(dir, cur, list) {
  const r = cur.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let best = null, bestScore = Infinity;
  for (const el of list) {
    if (el === cur) continue;
    const o = el.getBoundingClientRect();
    const ox = o.left + o.width / 2, oy = o.top + o.height / 2;
    const dx = ox - cx, dy = oy - cy;
    let primary, secondary;
    if (dir === 'right') { if (o.left < r.right - 4) continue; primary = o.left - r.right; secondary = Math.abs(dy); }
    else if (dir === 'left') { if (o.right > r.left + 4) continue; primary = r.left - o.right; secondary = Math.abs(dy); }
    else if (dir === 'down') { if (o.top < r.bottom - 4) continue; primary = o.top - r.bottom; secondary = Math.abs(dx); }
    else { if (o.bottom > r.top + 4) continue; primary = r.top - o.bottom; secondary = Math.abs(dx); }
    const score = primary + secondary * (dir === 'left' || dir === 'right' ? 3 : 0.6);
    if (score < bestScore && visible(el)) { bestScore = score; best = el; }
  }
  return best;
}
function move(dir) {
  const cur = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
  if (!cur || !focusRoot().contains(cur) || !cur.matches(FOCUSABLE) || cur.closest(SKIP) || !visible(cur)) { if (isTV && focusRoot() === document) tvFocusFirst(); else candidates().find(visible)?.focus(); return true; }
  // Na TV o menu fica na lateral: para cima e para baixo não trocam de lado, só esquerda e direita
  const side = !!cur.closest('.top'), same = (l) => (isTV && (dir === 'up' || dir === 'down') ? l.filter((el) => !!el.closest('.top') === side) : l);
  const best = nearest(dir, cur, same(candidates(true))) || nearest(dir, cur, same(candidates()));
  if (best) {
    best.focus({ preventScroll: true });
    best.scrollIntoView({ block: dir === 'up' || dir === 'down' ? 'center' : 'nearest', inline: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    return true;
  }
  return false;
}
function tvFocusFirst() {
  // Só o que recebe foco de verdade: as setas das fileiras ficam escondidas na TV e os cartazes de carregamento não são links
  const t = [...$$('#main .dinfo .acts .btn, #h-free .card'),...$$('#main .acts .btn, #main .chip, #main .card, #main .channel, #main .game, #main a, #main button')].find((el) => el.matches(FOCUSABLE) && visible(el)) || $('.mainnav a.on') || $('.mainnav a');
  t?.focus({ preventScroll: true });
}
export function goBack() {
  const menu = $('.pl-menu');
  if (menu) { menu.dispatchEvent(new CustomEvent('np:menuclose')); return true; }
  const open = $('.player:not(.mini), .modal');
  if (open) { open.dispatchEvent(new CustomEvent('np:close')); open.remove(); return true; }
  if (!$('#sheet').hidden) { $('#sheet').hidden = true; return true; }
  if (location.hash && location.hash !== '#/' && location.hash !== '') { history.length > 1 ? history.back() : (location.hash = '#/'); return true; }
  return false; // na tela inicial: o app Android decide (sair)
}
window.NexusBack = goBack; // chamado pelo app Android TV no botão Voltar

const KEYMAP = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', 38: 'up', 40: 'down', 37: 'left', 39: 'right' };
document.addEventListener('keydown', (e) => {
  const dir = KEYMAP[e.key] || KEYMAP[e.keyCode];
  const tag = document.activeElement?.tagName;
  const typing = tag === 'INPUT' || tag === 'TEXTAREA';
  if (e.key === 'GoBack' || e.key === 'BrowserBack' || e.keyCode === 10009 || e.keyCode === 461 || (e.key === 'Backspace' && !typing) || (e.key === 'Escape' && !$('.modal .x'))) {
    if (goBack()) e.preventDefault();
    return;
  }
  if (!dir) return;
  if (!isTV && !document.activeElement?.closest('.row, .chips, .mainnav, .player, .modal')) return; // no computador as setas rolam normalmente
  if (typing && (dir === 'left' || dir === 'right')) return;
  if (tag === 'SELECT' && !isTV) return;
  if (move(dir)) e.preventDefault();
});

/* ---------- Faixa etária da Google Play (app Android) ---------- */
function onAgeSignal(sig) {
  try { if (typeof sig === 'string') sig = JSON.parse(sig); } catch { return; }
  if (applyAgeSignal(sig)) {
    const cap = ageCap();
    toast(cap ? `Proteção por idade ativa: até ${cap === 'L' ? 'Livre' : cap + ' anos'}` : 'Faixa etária confirmada pela Google Play');
    route();
  }
}
window.NexusAgeSignal = onAgeSignal;
try { const s = window.NexusAndroid?.getAgeSignal?.(); if (s) onAgeSignal(s); } catch {} // só APK 1.0.2 ou anterior; o novo entrega direto

/* ---------- Puxar a tela para atualizar ---------- */
async function refresh() {
  if (!navigator.onLine) return toast('Sem internet para atualizar agora');
  if (savingVideo()) return toast('Espere terminar de guardar o vídeo');
  expireCache();
  // Recarregar cortaria a música ou o envio para a TV: nesses casos só a página é refeita
  if ($('.player, #tvbar')) { await route(); return toast('Página atualizada'); }
  location.reload(); // traz também a versão nova do app
  return new Promise((r) => setTimeout(r, 15000)); // o aviso fica até a página trocar
}

/* ---------- Início ---------- */
window.NexusPlayer = openPlayer;
shell();
loadCatalog().finally(route);
if (!isTV) startPull(refresh);
alerts.start();
startTV((now) => openPlayer(now.source, { title: now.title, poster: now.poster, itemHref: now.href, cert: now.cert }));
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
