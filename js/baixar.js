// Compartilhar o Nexus Play e baixar o app. Os dois botões ficam no topo de todas as páginas.
// Ficam fora da TV (não há para onde compartilhar) e do perfil infantil (saem do app).
import { $, $$, esc, toast } from './core.js';
import { CONFIG } from './config.js';

const TEXT = 'Nexus Play: filmes, séries, TV ao vivo e esportes, mostrando onde assistir.';
const ua = navigator.userAgent;
const APPLE = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1); // o iPad se apresenta como Mac
const DEVICE = APPLE ? 'iphone' : /Android/.test(ua) ? 'android' : 'pc';
/** Já está no aplicativo Android ou no app instalado pela tela de início. */
const installed = () => !!window.NexusAndroid || navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const I_SHARE = svg('M12 15V3M8 7l4-4 4 4M6 11H5v10h14V11h-1'), I_DOWN = svg('M12 3v12M7 10l5 5 5-5M4 20h16');

/** Faixa abaixo do cabeçalho. */
export const appBar = () => `<div class="appbar"><button class="btn sm" id="ab-share">${I_SHARE}Compartilhar</button>${installed() ? '' : `<a class="btn sm gold" href="#/baixar">${I_DOWN}Baixar o app</a>`}</div>`;
export const bindAppBar = () => { $('#ab-share').onclick = share; };

/** No celular abre o menu de compartilhar do aparelho; onde ele não existe (computador, app Android), a nossa janela. */
async function share() {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { return await navigator.share({ title: 'Nexus Play', text: TEXT, url: CONFIG.siteUrl }); }
    catch (e) { if (e.name === 'AbortError') return; } // a pessoa desistiu
  }
  shareBox();
}
function shareBox() {
  const from = document.activeElement, d = document.createElement('div');
  d.className = 'modal';
  d.innerHTML = `<div class="mbox" role="dialog" aria-modal="true" aria-labelledby="sh-t"><h3 id="sh-t">Compartilhar o Nexus Play</h3>
    <p class="muted">Quem receber o link abre o Nexus Play na hora e pode baixar o app se quiser.</p>
    <input id="sh-link" readonly aria-label="Link do Nexus Play" value="${esc(CONFIG.siteUrl)}">
    <div class="acts"><button class="btn gold" id="sh-copy">Copiar link</button><a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(TEXT + ' ' + CONFIG.siteUrl)}">WhatsApp</a><button class="btn ghost x">Fechar</button></div></div>`;
  document.body.append(d);
  const close = () => { d.remove(); from?.focus?.(); };
  $('.x', d).onclick = close;
  d.onclick = (e) => { if (e.target === d) close(); };
  d.onkeydown = (e) => { if (e.key === 'Escape') close(); };
  $('#sh-copy', d).onclick = async () => {
    const field = $('#sh-link', d);
    let done = true;
    try { await navigator.clipboard.writeText(field.value); }
    catch { field.select(); done = document.execCommand('copy'); }
    toast(done ? 'Link copiado' : 'Segure o dedo no link para copiar');
  };
  $('#sh-copy', d).focus();
}

/* ---------- Página "Baixar o app" ---------- */
let prompt = null; // instalação oferecida pelo próprio navegador (Chrome e Edge)
const installBtn = () => $$('.dl-now').forEach((b) => { b.hidden = !prompt; });
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; installBtn(); });
window.addEventListener('appinstalled', () => { prompt = null; installBtn(); toast('Nexus Play instalado'); });

const steps = (l) => `<ol>${l.map((s) => `<li>${s}</li>`).join('')}</ol>`;
const WAYS = {
  android: ['Celular ou tablet Android', () => `<a class="btn gold" href="${esc(CONFIG.apkUrl)}">${I_DOWN}Baixar para Android</a>${steps([
    'Toque em <b>Baixar para Android</b>. Se o navegador perguntar, confirme o download.',
    'Quando terminar, toque em <b>Abrir</b> no aviso do download, ou procure <b>nexus-play-tv.apk</b> nos Downloads.',
    'Se o celular pedir, toque em <b>Configurações</b>, ligue <b>Permitir desta fonte</b> e volte.',
    'Toque em <b>Instalar</b> e depois em <b>Abrir</b>.',
  ])}<p class="muted small">O app ainda não está na Google Play, por isso o Android pode mostrar um aviso de segurança. Precisa de Android 7 ou mais novo.</p>`],
  iphone: ['iPhone e iPad', () => `<p>No iPhone não há arquivo para baixar: o Nexus Play é instalado pelo Safari e ganha um ícone igual ao dos outros apps.</p>${steps([
    'Abra esta página no <b>Safari</b>.',
    'Toque no botão de compartilhar, o quadrado com uma seta para cima. Se ele não aparecer, toque antes nos <b>três pontinhos</b>.',
    'Role a lista e toque em <b>Adicionar à Tela de Início</b>.',
    'Se aparecer <b>Abrir como app web</b>, deixe ligado e toque em <b>Adicionar</b>.',
  ])}`],
  pc: ['Computador', () => `<button class="btn gold dl-now" hidden>${I_DOWN}Instalar no computador</button>${steps([
    'Abra esta página no <b>Google Chrome</b> ou no <b>Microsoft Edge</b>.',
    'Clique no ícone de instalar, no lado direito da barra de endereço.',
    'Clique em <b>Instalar</b>. O Nexus Play abre numa janela própria.',
  ])}`],
  tv: ['TV com Android TV, Google TV ou Fire TV', () => `${steps([
    'Na loja de aplicativos da TV, instale o app <b>Downloader</b>.',
    'Nas configurações da TV, permita que o Downloader instale apps de <b>fontes desconhecidas</b>.',
    `Abra o Downloader e digite este endereço:<br><span class="dl-url">${esc(CONFIG.apkUrl)}</span>`,
    'Escolha <b>Instalar</b> e depois <b>Abrir</b>.',
  ])}<p class="muted small">Ainda não funciona em TVs Samsung e LG.</p>`],
};

export function downloadPage(el) {
  const order = [DEVICE, ...Object.keys(WAYS).filter((k) => k !== DEVICE)];
  const head = installed() ? ['Você já está usando o app', 'Veja como instalar em outros aparelhos'] : ['Baixar o app', 'É grátis. Se preferir, continue usando pelo navegador.'];
  el.innerHTML = `<div class="phead"><div><h1>${head[0]}</h1><p>${head[1]}</p></div></div><section class="sect dl">${order.map((k, i) => `<details${i ? '' : ' open'} data-way="${k}"><summary>${WAYS[k][0]}</summary><div>${WAYS[k][1]()}</div></details>`).join('')}</section>`;
  $$('.dl-now', el).forEach((b) => b.onclick = async () => { const p = prompt; prompt = null; await p?.prompt(); installBtn(); });
  installBtn();
}
