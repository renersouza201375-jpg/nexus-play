// Nexus Smart Sources: painel com todas as fontes de vídeo e serviços, a autorização e a situação de cada um.
import { $, esc, fmtDate, fmtTime } from './core.js';
import { PROVIDERS, PROBLEMS, formatName, health, checkSource, licensedCount } from './fontes.js';
import { CONNECTORS } from './conectores.js';
import { audioLib } from './musica.js';
import { classics, serials, catalogInfo, archiveChecked } from './sources.js';

const when = (d) => (d ? `${fmtDate(new Date(d).toISOString())} às ${fmtTime(d)}` : 'ainda não verificada');
const line = (k, v) => `<p><b>${esc(k)}:</b> ${esc(v)}</p>`;

export async function sourcesPage(el) {
  el.innerHTML = '<div class="phead"><div><h1>Fontes e serviços</h1><p>De onde vem cada vídeo, com que autorização, e o que só abre no serviço oficial.</p></div></div><div id="sp"></div>';
  const [films, series, checked, live, aud] = await Promise.all([classics(), serials(), archiveChecked(), fetch('data/live.json', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})), audioLib().catch(() => ({ podcasts: [], all: [], radios: [] }))]);
  const box = $('#sp', el); if (!box) return;
  const nLive = Object.values(live.channels || {}).filter((c) => c?.video && c.embed !== false).length;
  const cat = catalogInfo(), eps = series.flatMap((s) => s.episodes), all = [...films, ...eps].filter((x) => !x.credit || x.licenca), on = all.filter((x) => x.source).length;
  // Situação medida pelos robôs; a verificação feita neste aparelho aparece quando existe
  const robot = {
    archive: [on === all.length, `${on} de ${all.length} vídeos no ar e ${aud.all.filter((x) => x.tipo !== 'podcast' && !x.off).length} audiolivros e álbuns`, checked],
    youtube: [nLive || null, nLive ? `${nLive} canais ao vivo agora` : 'Trailers disponíveis, nenhum canal ao vivo agora', live.updated],
    podcasts: [aud.podcasts.length || null, aud.podcasts.length ? `${aud.podcasts.filter((p) => !p.fora).length} programas tocam aqui e ${aud.podcasts.filter((p) => p.fora).length} abrem no site oficial, ${aud.podcasts.reduce((n, p) => n + p.list.length, 0)} episódios` : 'Aguardando a próxima atualização'],
    parceiros: [null, licensedCount() ? `${licensedCount()} títulos com autorização em dia` : 'Nenhum parceiro cadastrado ainda', null],
  };
  box.innerHTML = `<section class="sect"><h2>Tocam dentro do Nexus Play</h2><div class="fontes">${PROVIDERS.map((p) => {
    const h = health.ofProvider(p), r = robot[p.id];
    const st = h && !h.ok ? ['fail', 'Falhou neste aparelho: ' + PROBLEMS[h.kind][0].toLowerCase()] : r ? [r[0] ? 'ok' : '', r[1]] : ['', 'Disponível'];
    return `<div class="fonte" data-src="${p.id}"><h3>${esc(p.name)} <span class="st ${st[0]}">${esc(st[1])}</span></h3>${line('Conteúdo', p.content)}${line('Formatos', p.formats.map(formatName).join(', '))}${line('Região', p.region)}${line('Autorização', p.auth)}<p><b>Última verificação:</b> <span class="lv">${esc(when(Math.max(h?.at || 0, r?.[2] ? Date.parse(r[2]) : 0)))}</span></p></div>`;
  }).join('')}</div><div class="acts"><button class="btn" id="sp-check">Verificar agora</button><a class="btn ghost" href="#/teste-player">Teste do player</a></div></section>
  <section class="sect"><h2>Abrem no serviço oficial</h2><p class="muted">Estes serviços não liberam a reprodução em outros aplicativos. O Nexus Play mostra se o título está lá e abre o site ou aplicativo oficial. Ele nunca pede sua senha.</p>
    <p class="muted">Disponibilidade no Brasil: JustWatch, via TMDB. ${cat ? `${cat.movies} filmes e ${cat.tv} séries conferidos em ${when(cat.updated)}.` : 'Catálogo indisponível agora.'}</p>
    <div class="fontes">${CONNECTORS.map((c) => `<div class="fonte"><h3>${esc(c.name)}</h3>${line('Tipo', c.kind)}${line('Como abre', c.search ? 'Já procurando o título' : 'Na página inicial do serviço')}<p><a href="${esc(c.home)}" target="_blank" rel="noopener">Site oficial ↗</a></p></div>`).join('')}</div></section>`;
  $('#sp-check', el).onclick = () => PROVIDERS.filter((p) => p.sample || p.check).forEach(async (p) => {
    const c = $(`[data-src=${p.id}]`, el), st = $('.st', c); st.className = 'st'; st.textContent = 'Verificando…';
    const r = await checkSource(p); if (!c.isConnected) return;
    st.className = 'st ' + (r.ok ? 'ok' : 'fail'); st.textContent = r.ok ? 'Respondeu agora' : PROBLEMS[r.kind][0] + '. ' + (r.detail || PROBLEMS[r.kind][1]);
    $('.lv', c).textContent = when(Date.now());
  });
}
