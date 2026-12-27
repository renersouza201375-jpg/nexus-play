// Páginas do Nexus Play. Cada rota do menu é uma página independente.
import { CONFIG } from './config.js';
import {
  $, $$, esc, shelf, grid, card, dedupe, empty, loading, errorBox, toast, myList, AVAIL, certAllowed, certBadge, statusRow,
  fmtDate, fmtTime, fmtRuntime, todayBR, ymdBR, yearOf, getSetting, setSetting, storage, stripHtml, ageCap,
} from './core.js';
import {
  tmdb, MOVIE_SHELVES, MOVIE_GENRES, movieShelf, featuredMovies, movieDetails, movieCore, movieAvailability, movieItem,
  seedShelf, tvmTrendingPool, tvmShowFull, tvmEpisodes, tvmItem, tmdbTvDiscover, tmdbTvFromTvm, tmdbTvDetails, tmdbSeason, tvCert, TV_GENRES,
  netflixTop10, matchTitle, searchAll, LEAGUE_GROUPS, leagueEvents, channels, brSchedule, tvmaze, classics, CAZETV, liveNow, liveOk, serials, officialTrailer, clearSnapshotUsed, hasTable,
} from './sources.js';
import { openPlayer, resume } from './player.js';
import { SPORT_PAGES, snapshotNote } from './esportes.js';
import { alerts, gameHref } from './avisos.js';

let liveTimer = null;
export function stopTimers() { clearInterval(liveTimer); liveTimer = null; }
export function setLiveTimer(fn) { stopTimers(); liveTimer = setInterval(fn, 60000); }

// Aviso técnico só aparece para o responsável (Configurações); o público não vê nada sobre chaves ou APIs
const keyBox = () => '';

const pageHead = (title, sub, extra = '') => `<div class="phead"><div><h1>${esc(title)}</h1>${sub ? `<p>${esc(sub)}</p>` : ''}</div>${extra}</div>`;

/* ----- Selo de disponibilidade carregado sob demanda (TMDB + JustWatch) ----- */
let io;
export function enrichCards(root) {
  if (!tmdb.enabled()) return;
  io ||= new IntersectionObserver((ents) => {
    for (const e of ents) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      const el = e.target;
      const id = el.dataset.id.replace('movie-', '');
      movieCore(id).then((m) => {
        const a = movieAvailability(m);
        if (a.cert && !certAllowed(a.cert)) { el.remove(); return; }
        const p = el.querySelector('.poster');
        let b = p.querySelector('.badge');
        if (!b) { b = document.createElement('span'); p.append(b); }
        b.className = 'badge ' + AVAIL[a.state].cls; b.textContent = AVAIL[a.state].label;
        if (a.cert && !p.querySelector('.cert')) p.insertAdjacentHTML('beforeend', certBadge(a.cert));
        if (m.runtime) { const s = el.querySelector('.meta small'); if (s && !s.dataset.rt) { s.dataset.rt = 1; s.textContent += (s.textContent ? ' · ' : '') + fmtRuntime(m.runtime); } }
      }).catch(() => {});
    }
  }, { rootMargin: '200px' });
  $$('.card[data-id^="movie-"]:not([data-enr])', root).forEach((c) => { c.dataset.enr = 1; io.observe(c); });
}

/* ----- Filtro rápido dentro da página ----- */
function bindQuickFilter(root) {
  const inp = $('.qf', root);
  if (!inp) return;
  inp.addEventListener('input', () => {
    const q = inp.value.trim().toLowerCase();
    $$('.card', root).forEach((c) => { c.hidden = q && !c.textContent.toLowerCase().includes(q); });
    $$('.shelf', root).forEach((s) => { s.hidden = q && !$$('.card', s).some((c) => !c.hidden); });
  });
}

/* ===================== EM ALTA NAS PLATAFORMAS ===================== */
async function trendingPlatforms() {
  const top = await netflixTop10();
  let html = '';
  if (top) {
    const [tv, films] = await Promise.all([
      Promise.all(top.tv.slice(0, 10).map((r) => matchTitle(r.show_title, 'tv').then((it) => it && { ...it, platform: 'Netflix' }))),
      Promise.all(top.films.slice(0, 10).map((r) => matchTitle(r.show_title, 'movie').then((it) => it && { ...it, platform: 'Netflix', avail: 'sub' }))),
    ]);
    // Curadoria familiar também no ranking: séries acima da classificação permitida ficam de fora
    const tvOk = await Promise.all(tv.map((it) => (it && it.tmdbId && it.kind === 'tv' ? tmdbTvDetails(it.tmdbId).then((t) => certAllowed(tvCert(t))).catch(() => true) : true)));
    tv.forEach((it, i) => { if (!tvOk[i]) tv[i] = null; });
    const note = `Ranking oficial Netflix Brasil · semana de ${fmtDate(top.week)}`;
    html += shelf('Top 10 Netflix Brasil: séries', tv.filter(Boolean), { ranked: true, note });
    html += shelf('Top 10 Netflix Brasil: filmes', films.filter(Boolean), { ranked: true, note });
  } else {
    // sem ranking oficial disponível: a seção simplesmente não aparece
  }
  if (tmdb.enabled()) {
    const [nfx, others, newOn] = await Promise.all([
      tmdbTvDiscover({ with_watch_providers: '8', with_watch_monetization_types: 'flatrate' }, 'Netflix').catch(() => []),
      tmdbTvDiscover({ with_watch_providers: '337|119|350|1899|307', with_watch_monetization_types: 'flatrate' }).catch(() => []),
      movieShelf({ params: () => ({ region: 'BR', watch_region: 'BR', with_watch_providers: '8|337|119|350|1899', with_watch_monetization_types: 'flatrate', sort_by: 'primary_release_date.desc', 'primary_release_date.lte': todayBR(), 'vote_count.gte': 20 }) }).then((r) => r.items).catch(() => []),
    ]);
    html += shelf('Séries populares na Netflix', nfx);
    html += shelf('Filmes que chegaram aos streamings', newOn.map((m) => ({ ...m, avail: 'sub' })));
    html += shelf('Em alta em outras plataformas', others);
  }
  return html;
}

/* ===================== INÍCIO ===================== */
export async function home(el) {
  el.innerHTML = `<div id="hero" class="hero skel"></div><div id="h-live"></div><div id="h-rows">${loading(3)}</div>`;
  const rowsBox = $('#h-rows', el), heroBox = $('#hero', el), liveBox = $('#h-live', el);
  const rows = [];
  const hasKey = tmdb.enabled();
  // Destaques
  (async () => {
    let feat = [];
    if (hasKey) feat = await featuredMovies().catch(() => []);
    if (!feat.length) {
      const pool = await tvmTrendingPool().catch(() => []);
      feat = pool.slice(0, 3);
    }
    if (heroBox.isConnected) renderHero(heroBox, feat);
  })();
  // Jogos ao vivo
  liveStrip(liveBox);
  try {
    if (hasKey) {
      const [cine, soon] = await Promise.all(MOVIE_SHELVES.slice(0, 2).map((d) => movieShelf(d).then((r) => r.items).catch(() => [])));
      rows.push(shelf('Em cartaz nos cinemas', cine, { more: '#/filmes/cinema' }));
      rows.push(shelf('Próximos lançamentos', soon, { more: '#/filmes/proximos' }));
    }
    const [pool, chicago, marvel, cls, chs] = await Promise.all([tvmTrendingPool().catch(() => []), seedShelf('chicago'), seedShelf('marvel'), classics(), channels().catch(() => ({ channels: [] })), liveNow()]);
    rows.unshift(shelf('Filmes em domínio público: assista aqui, grátis', cls, { note: 'Clássicos lançados até 1955', more: '#/dominio-publico' }), liveChannelsRow(chs.channels.filter((c) => liveOk(c.youtube))));
    rows.push(shelf('Séries em alta hoje', pool.slice(0, 20), { more: '#/series/alta' }));
    rows.push(shelf('Universo Chicago', chicago, { more: '#/series/chicago' }));
    rows.push(shelf('Séries Marvel', marvel, { more: '#/series/marvel' }));
    if (!hasKey) rows.push(keyBox('filmes'));
    if (!rowsBox.isConnected) return;
    const cont = resumeShelf();
    rowsBox.innerHTML = cont + rows.join('') + `<div id="h-trend"><div class="sect"><h2 class="big">Em alta nas plataformas</h2></div>${loading(1)}</div>`;
    after(rowsBox);
    trendingPlatforms().then((h) => { const t = $('#h-trend', rowsBox); if (t) { t.innerHTML = `<div class="sect"><h2 class="big">Em alta nas plataformas</h2></div>` + h; after(t); } });
  } catch (e) { rowsBox.innerHTML = errorBox('Não foi possível carregar o catálogo agora. Verifique a conexão.'); }
}

function resumeShelf() {
  const r = resume.all();
  if (!r.length) return '';
  return `<section class="shelf"><header><h2>Continuar assistindo</h2><span class="sp"></span><a class="more" href="#/perfil">Ver tudo</a></header><div class="row">${r.slice(0, 12).map((x) => `<button class="card resume" data-resume="${esc(x.id)}"><div class="poster">${x.poster ? `<img src="${esc(x.poster)}" alt="">` : ''}<span class="ph">${esc(x.title)}</span><span class="prog"><i style="width:${Math.min(100, x.t / x.d * 100)}%"></i></span></div><div class="meta"><b>${esc(x.title)}</b><small>Continuar</small></div></button>`).join('')}</div></section>`;
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-resume]'); if (b) { const r = resume.get(b.dataset.resume); if (r) resumePlay(r); } });
// Retoma o vídeo com tudo o que a ficha oferece: próximo capítulo, link oficial e ficha de origem
export async function resumePlay(r) {
  const src = r.id?.startsWith('src:') ? r.id.slice(4) : '';
  if (src) {
    for (const s of await serials()) { const i = s.episodes.findIndex((e) => e.src === src && e.source); if (i >= 0) return playSerial(s, i); }
    const c = (await classics()).find((x) => x.src === src && x.source);
    if (c) return playClassic(c);
  }
  return openPlayer(r.source, { title: r.title, poster: r.poster, itemHref: r.href });
}
function playSerial(s, i) {
  const e = s.episodes[i], ni = s.episodes.findIndex((x, k) => k > i && x.source), next = s.episodes[ni];
  if (!e?.source) return toast('Este capítulo está fora do ar na fonte');
  storage.set('np:serial:' + s.serialId, i);
  return openPlayer(e.source, { title: `${s.title}: cap. ${e.n}, ${e.title}`, poster: s.poster, itemHref: s.href, fallback: 'https://archive.org/details/' + e.id,
    next: next ? { label: `Próximo: capítulo ${next.n}`, run: () => playSerial(s, ni) } : null });
}
const playClassic = (it) => openPlayer(it.source, { title: it.title, poster: it.poster, itemHref: it.href, fallback: 'https://archive.org/details/' + it.archiveId });

function liveChannelsRow(list) {
  if (!list.length) return '';
  return `<section class="shelf"><header><h2><span class="dot-live"></span> TV ao vivo grátis no app</h2><span class="sp"></span><a class="more" href="#/tv">Ver canais</a></header>
    <div class="row">${list.map((ch) => `<button class="channel live-tile" data-live="${esc(ch.youtube)}" data-title="${esc(ch.name)}" data-url="${esc(ch.url)}" style="--c:${esc(ch.color)}"><span class="clogo">${esc(ch.name)}</span><span class="cinfo"><b>${esc(ch.name)}</b><small>Assistir ao vivo</small></span></button>`).join('')}</div></section>`;
}
// Qualquer botão com data-live abre o sinal ao vivo oficial (YouTube da emissora) dentro do app
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-live]');
  if (b) { e.preventDefault(); openPlayer({ youtubeChannel: b.dataset.live }, { title: b.dataset.title || 'Ao vivo', fallback: b.dataset.url }); }
});

export async function publicDomain(el, sub) {
  const [all, sr] = await Promise.all([classics(), serials()]);
  const groups = [['', 'Todos'], ['comedia', 'Comédia'], ['aventura', 'Aventura'], ['animacao', 'Animação'], ['drama', 'Drama e romance'], ['musical', 'Musical'], ['curtas', 'Curtas'], ['mudos', 'Cinema mudo']];
  const norm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const match = (c, g) => !g || (g === 'curtas' ? c.minutes && c.minutes < 40 : g === 'mudos' ? /mud[ao]/.test(norm(c.genre)) || +c.year < 1928 : g === 'drama' ? /drama|romance/.test(norm(c.genre)) : norm(c.genre).includes(g));
  el.innerHTML = pageHead('Domínio público', `${all.length} filmes lançados até 1955 que tocam aqui mesmo no Nexus Play, de graça`) + `
    <div class="filters"><div class="chips">${groups.map(([id, t]) => `<button class="chip" data-g="${id}">${esc(t)}</button>`).join('')}</div></div><div id="pd"></div>
    ${sr.length ? `<section class="sect"><h2>Seriados completos (com capítulos)</h2>${grid(sr)}</section>` : ''}
    <p class="muted small">Filmes em domínio público, exibidos a partir do acervo do Internet Archive. Sinopses do Nexus Play.</p>`;
  const draw = (g) => {
    $$('.chip', el).forEach((c) => c.classList.toggle('on', c.dataset.g === g));
    const list = all.filter((c) => match(c, g));
    const box = $('#pd', el);
    box.innerHTML = list.length ? grid(list) : empty('Nenhum filme nesse filtro.');
    after(box);
  };
  $$('.chip', el).forEach((c) => c.onclick = () => { history.replaceState(null, '', '#/dominio-publico' + (c.dataset.g ? '/' + c.dataset.g : '')); draw(c.dataset.g); });
  draw(groups.some(([id]) => id === sub) ? sub : '');
}

export async function serial(el, id) {
  const s = (await serials()).find((x) => x.serialId === decodeURIComponent(id));
  if (!s) { el.innerHTML = empty('Seriado não encontrado.'); return; }
  const nOk = s.episodes.filter((e) => e.source).length, saved = Math.min(+storage.get('np:serial:' + s.serialId, 0) || 0, s.episodes.length - 1);
  const done = s.episodes[saved].source ? saved : Math.max(0, s.episodes.findIndex((e) => e.source));
  el.innerHTML = `<div class="detail" style="--bg:url('${esc(s.poster)}')"><div class="shade"></div><div class="dwrap">
    <div class="dposter"><img src="${esc(s.poster)}" alt=""></div>
    <div class="dinfo">${!nOk ? statusRow(['none'], s.episodes[0].off) : statusRow(['watch', 'free'], nOk === s.episodes.length ? `Série completa: ${nOk} capítulos em domínio público, todos tocam aqui no Nexus Play.` : `${nOk} de ${s.episodes.length} capítulos disponíveis agora. Os outros estão fora do ar na fonte.`)}<h1>${esc(s.title)}</h1>
      <p class="orig">${esc(s.original)}</p>
      <p class="facts">${esc([s.year, s.episodes.length + ' capítulos', s.genre].join(' · '))}</p>
      <p class="syn">${esc(s.overview)}</p>
      <div class="acts">${nOk ? `<button class="btn gold" data-ep="${done}">▶ ${saved ? 'Continuar: capítulo ' : 'Assistir capítulo '}${done + 1}</button>` : ''}
      <button class="btn ghost" data-list='${esc(JSON.stringify({ id: s.id, title: s.title, poster: s.poster, kind: 'serial', year: s.year, href: s.href }))}'>${myList.has(s.id) ? '✓ Na minha lista' : '+ Minha lista'}</button></div>
      <p class="muted small">Exibido a partir do acervo do Internet Archive.</p>
    </div></div></div>
    <section class="sect"><div class="eph"><h2>Capítulos</h2></div><div class="eps">${s.episodes.map((e, i) => `<button class="ep playable" ${e.source ? `data-ep="${i}"` : 'disabled'}>
      <div class="still"><span>${e.n}</span></div><div><h3>${e.n}. ${esc(e.title)}</h3><p class="facts">${e.minutes} min · ${e.source ? '▶ Assistir aqui' : 'Fora do ar na fonte'}</p></div></button>`).join('')}</div></section>`;
  after(el);
  el.querySelectorAll('[data-ep]').forEach((b) => b.onclick = () => playSerial(s, +b.dataset.ep));
}

export async function classic(el, id) {
  const it = (await classics()).find((c) => c.archiveId === decodeURIComponent(id));
  if (!it) { el.innerHTML = empty('Filme não encontrado.'); return; }
  el.innerHTML = `<div class="detail" style="--bg:url('${esc(it.poster)}')"><div class="shade"></div><div class="dwrap">
    <div class="dposter"><img src="${esc(it.poster)}" alt=""></div>
    <div class="dinfo">${it.source ? statusRow(['watch', 'free'], 'Filme completo, em domínio público, toca aqui no Nexus Play.') : statusRow(['none'], it.off)}<h1>${esc(it.title)}</h1>
      <p class="orig">${esc(it.original)}</p>
      <p class="facts">${esc([it.year, fmtRuntime(it.minutes), it.genre].filter(Boolean).join(' · '))}</p>
      <p class="syn">${esc(it.overview)}</p>
      <div class="acts">${it.source ? '<button class="btn gold" id="play">▶ Assistir agora</button>' : ''}
      <button class="btn ghost" data-list='${esc(JSON.stringify({ id: it.id, title: it.title, poster: it.poster, kind: 'classic', year: it.year, href: it.href }))}'>${myList.has(it.id) ? '✓ Na minha lista' : '+ Minha lista'}</button></div>
      <p class="muted small">Filme em domínio público, exibido a partir do acervo do Internet Archive.</p>
    </div></div></div>
    ${shelf('Mais filmes em domínio público', (await classics()).filter((c) => c.id !== it.id), { more: '#/dominio-publico' })}`;
  after(el);
  if (it.source) $('#play', el).onclick = () => playClassic(it);
}

function renderHero(box, items) {
  if (!box) return;
  items = items.filter(Boolean);
  if (!items.length) { box.remove(); return; }
  box.classList.remove('skel');
  box.innerHTML = `<div class="slides">${items.map((it, i) => `
    <article class="slide${i ? '' : ' on'}" style="--bg:url('${esc(it.backdrop || it.poster)}')">
      <div class="shade"></div>
      <div class="htext">
        <span class="kicker">${it.kind === 'movie' ? 'Destaque nos cinemas' : 'Em alta'}</span>
        <h2>${esc(it.title)}</h2>
        <p>${esc((it.overview || '').slice(0, 220))}${(it.overview || '').length > 220 ? '…' : ''}</p>
        <div class="acts"><a class="btn gold" href="${esc(it.href)}">Ver detalhes</a>
        <button class="btn ghost" data-list='${esc(JSON.stringify({ id: it.id, title: it.title, poster: it.poster, kind: it.kind, year: it.year, href: it.href }))}'>${myList.has(it.id) ? '✓ Na minha lista' : '+ Minha lista'}</button></div>
      </div></article>`).join('')}</div>
    ${items.length > 1 ? `<div class="dots">${items.map((_, i) => `<button aria-label="Destaque ${i + 1}" class="${i ? '' : 'on'}" data-i="${i}"></button>`).join('')}</div>` : ''}`;
  let i = 0;
  const go = (n) => { i = (n + items.length) % items.length; $$('.slide', box).forEach((s, k) => s.classList.toggle('on', k === i)); $$('.dots button', box).forEach((s, k) => s.classList.toggle('on', k === i)); };
  $$('.dots button', box).forEach((b) => b.onclick = () => go(+b.dataset.i));
  if (items.length > 1) { clearInterval(box._t); box._t = setInterval(() => document.contains(box) ? go(i + 1) : clearInterval(box._t), 8000); }
  // Ano/estado reais do destaque
  items.forEach((it, k) => {
    if (it.kind !== 'movie') return;
    movieCore(it.tmdbId).then((m) => {
      const a = movieAvailability(m);
      const kick = $$('.slide', box)[k]?.querySelector('.kicker');
      if (kick) kick.textContent = a.state === 'cinema' ? 'Em cartaz nos cinemas' : a.state === 'soon' ? `Estreia ${a.releaseBR ? fmtDate(a.releaseBR) : 'em breve'}` : AVAIL[a.state].long;
    }).catch(() => {});
  });
}

async function liveStrip(box) {
  const groups = LEAGUE_GROUPS.slice(0, 4);
  const evs = (await Promise.all(groups.flatMap((g) => g.leagues).map((lg) => leagueEvents(lg, todayBR(), todayBR(), CONFIG.cacheMinutes.sports).catch(() => [])))).flat();
  const live = evs.filter((e) => e.state === 'in');
  const show = (live.length ? live : evs.filter((e) => e.state === 'pre')).slice(0, 12);
  if (!show.length || !document.contains(box)) return;
  box.innerHTML = `<section class="shelf"><header><h2>${live.length ? '<span class="dot-live"></span> Jogos ao vivo' : 'Jogos de hoje'}</h2><span class="sp"></span><a class="more" href="#/esportes/${live.length ? 'aovivo' : 'hoje'}">Ver todos</a></header>
    <div class="row games">${show.map(gameCard).join('')}</div></section>`;
}

/* ===================== FILMES ===================== */
export async function movies(el, sub) {
  if (!tmdb.enabled()) { el.innerHTML = pageHead('Filmes', 'Clássicos em domínio público para assistir aqui mesmo') + grid(await classics()); after(el); return; }
  const st = { cat: sub || '', genre: '', avail: '', year: '', sort: '' };
  const years = Array.from({ length: 30 }, (_, i) => new Date().getFullYear() + 1 - i);
  el.innerHTML = pageHead('Filmes', 'Lançamentos, cinema e catálogo por gênero, atualizados pela API do TMDB') + `
    <div class="filters">
      <div class="chips" role="tablist">${[['', 'Tudo'], ...MOVIE_SHELVES.map((s) => [s.id, s.title.replace(' para assistir em casa', '')])].map(([id, t]) => `<button class="chip" data-cat="${id}">${esc(t)}</button>`).join('')}</div>
      <button type="button" class="ftoggle" aria-expanded="false">Filtros e busca</button><div class="selects">
        <label>Gênero<select id="f-genre"><option value="">Todos</option>${Object.entries(MOVIE_GENRES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        <label>Disponibilidade<select id="f-avail"><option value="">Todas</option><option value="free">Grátis</option><option value="sub">Assinatura</option><option value="rent">Aluguel ou compra</option><option value="cinema">Nos cinemas</option><option value="soon">Ainda não disponível</option></select></label>
        <label>Ano<select id="f-year"><option value="">Todos</option>${years.map((y) => `<option>${y}</option>`).join('')}</select></label>
        <label>Ordenar<select id="f-sort"><option value="">Relevância</option><option value="popularity.desc">Mais populares</option><option value="vote_average.desc">Mais bem avaliados</option><option value="primary_release_date.desc">Mais recentes</option></select></label>
        <label class="grow">Buscar filme<input id="f-q" type="search" placeholder="Título do filme" autocomplete="off"></label>
      </div>
    </div><div id="m-body"></div>`;
  const body = $('#m-body', el);
  const filtering = () => st.cat || st.genre || st.avail || st.year || st.sort;
  const draw = async () => {
    $$('.chip', el).forEach((c) => c.classList.toggle('on', c.dataset.cat === st.cat));
    if (!filtering()) return drawShelves();
    let def = MOVIE_SHELVES.find((s) => s.id === st.cat) || MOVIE_SHELVES.find((s) => s.id === 'populares');
    if (st.avail === 'cinema') def = MOVIE_SHELVES[0];
    if (st.avail === 'soon') def = MOVIE_SHELVES[1];
    const extra = {};
    if (st.genre) extra.with_genres = st.genre;
    if (st.year) extra.primary_release_year = st.year;
    if (st.sort) extra.sort_by = st.sort;
    if (['free', 'sub', 'rent'].includes(st.avail)) Object.assign(extra, { watch_region: 'BR', with_watch_monetization_types: { free: 'free|ads', sub: 'flatrate', rent: 'rent|buy' }[st.avail] });
    const avail = ['free', 'sub', 'rent'].includes(st.avail) ? st.avail : def.avail;
    const title = st.cat ? def.title : 'Resultado dos filtros';
    body.innerHTML = loading(1);
    let page = 1, total = 1, items = [];
    const more = async () => {
      const r = await movieShelf(def, { page, extra });
      total = r.totalPages; items = dedupe(items.concat(r.items.map((m) => ({ ...m, avail: avail || m.avail }))));
      body.innerHTML = `<h2 class="gtitle">${esc(title)} <small>${items.length} títulos</small></h2>` + grid(items) + (page < Math.min(total, 50) ? '<div class="center"><button class="btn" id="m-more">Carregar mais</button></div>' : '');
      after(body);
      const b = $('#m-more', body); if (b) b.onclick = () => { page++; b.disabled = true; b.textContent = 'Carregando…'; more(); };
    };
    more().catch(() => { body.innerHTML = errorBox('Falha ao consultar o catálogo de filmes.'); });
  };
  const drawShelves = async () => {
    body.innerHTML = `<div id="m-feat"></div>` + loading(3);
    const feat = await featuredMovies().catch(() => []);
    const parts = await Promise.all(MOVIE_SHELVES.map((d) => movieShelf(d).then((r) => shelf(d.title, r.items, { id: 's-' + d.id, more: '#/filmes/' + d.id })).catch(() => '')));
    body.innerHTML = shelf('Destaques: grandes lançamentos', feat, { note: 'Vingadores: Doutor Destino, Duna: Parte Três e mais' }) + shelf('Domínio público: assista aqui, grátis', await classics(), { note: 'Clássicos lançados até 1955', more: '#/dominio-publico' }) + (parts.some(Boolean) ? parts.join('') : empty('Não foi possível consultar o catálogo de filmes agora. Tente de novo em alguns minutos.'));
    after(body);
  };
  $$('.chip', el).forEach((c) => c.onclick = () => { st.cat = c.dataset.cat; history.replaceState(null, '', '#/filmes' + (st.cat ? '/' + st.cat : '')); draw(); });
  for (const [id, k] of [['f-genre', 'genre'], ['f-avail', 'avail'], ['f-year', 'year'], ['f-sort', 'sort']]) $('#' + id, el).onchange = (e) => { st[k] = e.target.value; draw(); };
  let qt; $('#f-q', el).oninput = (e) => {
    clearTimeout(qt); const q = e.target.value.trim();
    qt = setTimeout(async () => {
      if (!q) return draw();
      body.innerHTML = loading(1);
      const d = await tmdb.get('search/movie', { query: q, include_adult: false, region: 'BR' }, 60).catch(() => null);
      const items = (d?.results || []).filter((m) => !(m.genre_ids || []).some((g) => CONFIG.blockedMovieGenres.includes(g))).map((m) => movieItem(m));
      body.innerHTML = `<h2 class="gtitle">Busca: “${esc(q)}”</h2>` + grid(items); after(body);
    }, 350);
  };
  draw();
}

/* ===================== FICHA DO FILME ===================== */
export async function movie(el, id) {
  if (!tmdb.enabled()) { el.innerHTML = empty('O catálogo de filmes está temporariamente indisponível. Os clássicos em domínio público continuam funcionando.', '<a class="btn gold" href="#/dominio-publico">Ver filmes para assistir aqui</a>'); return; }
  el.innerHTML = `<div class="detail skel"></div>`;
  let m;
  try { m = await movieDetails(id); } catch { el.innerHTML = errorBox('Não foi possível carregar este filme.'); return; }
  if (!m) { el.innerHTML = empty('Filme não encontrado.'); return; }
  const a = movieAvailability(m);
  const blocked = (a.cert && !certAllowed(a.cert)) || (m.genres || []).some((g) => CONFIG.blockedMovieGenres.includes(g.id));
  const item = movieItem({ ...m, genre_ids: (m.genres || []).map((g) => g.id) });
  const vids = (m.videos?.results || []).filter((v) => v.site === 'YouTube' && /Trailer|Teaser/.test(v.type) && v.official !== false);
  // Título acima da classificação permitida: nem o trailer é oferecido
  const trailer = blocked ? null : vids.find((v) => v.iso_639_1 === 'pt') || vids[0] || (await officialTrailer(m.title, m.original_title));
  const wp = a.providers;
  const prov = (list, label) => list?.length ? `<div class="prov"><span>${label}</span>${list.map((p) => `<span class="pv" title="${esc(p.provider_name)}">${p.logo_path ? `<img src="${tmdb.img(p.logo_path, 'w92')}" alt="">` : ''}${esc(p.provider_name)}</span>`).join('')}</div>` : '';
  let actions = '';
  if (blocked) actions = `<p class="notice">Este título está fora da curadoria familiar do Nexus Play (classificação ${esc(a.cert || 'restrita')}).</p>`;
  else if (['free', 'sub', 'rent'].includes(a.state)) actions = `<a class="btn" href="${esc(wp.link || 'https://www.justwatch.com/br')}" target="_blank" rel="noopener">↗ Ver onde assistir (abre fora do app)</a>`;
  else if (a.state === 'cinema') actions = `<a class="btn gold" target="_blank" rel="noopener" href="https://www.google.com/search?q=${encodeURIComponent('sessões ' + m.title + ' cinema')}">Consultar sessões</a>`;
  else if (a.state === 'soon') actions = `<span class="btn disabled">Estreia ${a.releaseBR ? fmtDate(a.releaseBR) : 'em breve'}</span>`;
  else actions = `<a class="btn ghost" href="${esc(wp.link || 'https://www.justwatch.com/br')}" target="_blank" rel="noopener">↗ Procurar onde assistir (fora do app)</a>`;
  el.innerHTML = `
  <div class="detail" style="--bg:url('${esc(tmdb.img(m.backdrop_path, 'w1280'))}')">
    <div class="shade"></div>
    <div class="dwrap">
      <div class="dposter">${m.poster_path ? `<img src="${tmdb.img(m.poster_path, 'w500')}" alt="">` : ''}</div>
      <div class="dinfo">
        ${statusRow([...(trailer ? ['trailer'] : []), ...(['free', 'sub', 'rent'].includes(a.state) ? ['other'] : []), ...(!trailer && !['free', 'sub', 'rent'].includes(a.state) ? ['none'] : [])],
          ['free', 'sub', 'rent'].includes(a.state) ? AVAIL[a.state].long + '. O filme completo não toca no Nexus Play: os direitos são da plataforma.' : a.state === 'cinema' ? 'Em cartaz nos cinemas. Ainda não existe fonte para assistir em casa.' : a.state === 'soon' ? 'Ainda não lançado. Não existe fonte de reprodução.' : 'Nenhuma plataforma oficial informada para o Brasil.')}
        <h1>${esc(m.title)}</h1>
        ${m.original_title && m.original_title !== m.title ? `<p class="orig">${esc(m.original_title)}</p>` : ''}
        <p class="facts">${[yearOf(m.release_date), fmtRuntime(m.runtime), (m.genres || []).map((g) => g.name).join(', ')].filter(Boolean).map(esc).join(' · ')} ${certBadge(a.cert)}</p>
        ${a.releaseBR ? `<p class="facts">Estreia no Brasil: <b>${fmtDate(a.releaseBR)}</b>${a.theatrical && a.state === 'cinema' ? ' (cinemas)' : ''}</p>` : ''}
        <p class="syn">${esc(m.overview || 'Sinopse ainda não disponível em português.')}</p>
        <div class="acts">${actions}
          ${trailer ? `<button class="btn gold" id="trailer" data-key="${esc(trailer.key)}">▶ Ver trailer aqui</button>` : ''}
          <button class="btn ghost" data-list='${esc(JSON.stringify({ id: item.id, title: item.title, poster: item.poster, kind: 'movie', year: item.year, href: item.href }))}'>${myList.has(item.id) ? '✓ Na minha lista' : '+ Minha lista'}</button>
        </div>
        ${!blocked ? prov(wp.free, 'Grátis') + prov(wp.ads, 'Grátis com anúncios') + prov(wp.flatrate, 'Assinatura') + prov(wp.rent, 'Aluguel') + prov(wp.buy, 'Compra') : ''}
        ${wp.link ? `<p class="src">Disponibilidade no Brasil: JustWatch via TMDB</p>` : ''}
      </div>
    </div>
  </div>
  ${(m.credits?.cast || []).length ? `<section class="sect"><h2>Elenco</h2><div class="row cast">${m.credits.cast.slice(0, 16).map((c) => `<div class="person">${c.profile_path ? `<img loading="lazy" src="${tmdb.img(c.profile_path, 'w185')}" alt="">` : '<span class="ph"></span>'}<b>${esc(c.name)}</b><small>${esc(c.character)}</small></div>`).join('')}</div></section>` : ''}
  ${shelf('Títulos semelhantes', (m.similar?.results || []).filter((x) => !(x.genre_ids || []).some((g) => CONFIG.blockedMovieGenres.includes(g))).map((x) => movieItem(x)))}`;
  after(el);
  const tb = $('#trailer', el); if (tb) tb.onclick = () => openTrailer(tb.dataset.key, m.title, tmdb.img(m.backdrop_path, 'w780'), vids.map((x) => x.key));
}

// others: outros trailers oficiais do mesmo título, tentados se o primeiro não abrir
export function openTrailer(key, title, poster, others = []) {
  const alternatives = [...new Set(others)].filter((k) => k && k !== key).slice(0, 3).map((k) => ({ youtube: k }));
  openPlayer({ youtube: key, alternatives }, { title: 'Trailer: ' + title, poster });
}

const tvTrailer = (t) => { const l = (t?.videos?.results || []).filter((v) => v.site === 'YouTube' && v.official !== false); return { trailer: l[0], trailers: l.filter((v) => /Trailer|Teaser/.test(v.type)).map((v) => v.key) }; };

/* ===================== SÉRIES ===================== */
const SERIES_SHELVES = [
  { id: 'alta', title: 'Séries em alta' },
  { id: 'netflix', title: 'Séries mais populares da Netflix' },
  { id: 'chicago', title: 'Universo Chicago' },
  { id: 'marvel', title: 'Universo Marvel' },
  { id: 'policiais', title: 'Séries policiais', tmdb: { with_genres: TV_GENRES.crime }, tvm: ['Crime'] },
  { id: 'medicas', title: 'Séries médicas', tvm: ['Medical'] },
  { id: 'investigacao', title: 'Séries de investigação', tmdb: { with_genres: TV_GENRES.misterio }, tvm: ['Mystery'] },
  { id: 'acao', title: 'Séries de ação e aventura', tmdb: { with_genres: TV_GENRES.acao }, tvm: ['Action', 'Adventure'] },
  { id: 'historicas', title: 'Séries históricas', tvm: ['History'] },
  { id: 'ficcao', title: 'Séries de ficção científica', tmdb: { with_genres: TV_GENRES.ficcao }, tvm: ['Science-Fiction'] },
  { id: 'familiares', title: 'Séries familiares', tmdb: { with_genres: TV_GENRES.familia }, tvm: ['Family', 'Children'] },
  { id: 'documentais', title: 'Séries documentais', tmdb: { with_genres: TV_GENRES.documentario }, tvmType: 'Documentary' },
  { id: 'outras', title: 'Sucessos de outras plataformas', tmdb: { with_watch_providers: '337|119|350|1899|307', with_watch_monetization_types: 'flatrate' } },
  { id: 'qualidade', title: 'Seleção de qualidade' },
];

async function seriesShelfItems(def, pool) {
  let items = [];
  if (def.id === 'alta') {
    items = pool.slice(0, 30);
    if (tmdb.enabled()) items = items.concat(await tmdb.get('trending/tv/week', {}).then((d) => (d?.results || []).map((t) => ({ id: 'tmdbtv-' + t.id, kind: 'tv', title: t.name, poster: tmdb.img(t.poster_path), year: yearOf(t.first_air_date), href: '#/serie/tmdbtv-' + t.id, genres: t.genre_ids }))).catch(() => []));
  } else if (def.id === 'netflix') {
    const top = await netflixTop10();
    if (top) items = (await Promise.all(top.tv.slice(0, 10).map((r) => matchTitle(r.show_title, 'tv')))).filter(Boolean).map((x) => ({ ...x, platform: 'Netflix' }));
    if (tmdb.enabled()) items = items.concat(await tmdbTvDiscover({ with_watch_providers: '8', with_watch_monetization_types: 'flatrate' }, 'Netflix').catch(() => []));
    items = items.concat(await seedShelf('netflix'), pool.filter((s) => s.platform === 'Netflix'));
  } else {
    items = await seedShelf(def.id).catch(() => []);
    if (def.tvm) items = items.concat(pool.filter((s) => s.genres.some((g) => def.tvm.includes(g))));
    if (def.tvmType) items = items.concat(pool.filter((s) => s.type === def.tvmType));
    if (def.id === 'outras') items = items.concat(pool.filter((s) => s.platform && s.platform !== 'Netflix' && /Disney|Prime|Apple|Max|Paramount|Peacock|Hulu|Globoplay/.test(s.platform)));
    if (def.tmdb && tmdb.enabled()) items = items.concat(await tmdbTvDiscover(def.tmdb).catch(() => []));
  }
  return dedupe(items);
}

export async function series(el, sub) {
  el.innerHTML = pageHead('Séries', 'Catálogo de séries com temporadas e episódios atualizados automaticamente') + `
    <div class="filters">
      <div class="chips">${[['', 'Tudo'], ...SERIES_SHELVES.map((s) => [s.id, s.title.replace('Séries ', '').replace(/^./, (c) => c.toUpperCase())])].map(([id, t]) => `<button class="chip" data-cat="${id}">${esc(t)}</button>`).join('')}</div>
      <button type="button" class="ftoggle" aria-expanded="false">Filtros e busca</button><div class="selects">
        <label>Plataforma<select id="s-plat"><option value="">Todas</option></select></label>
        <label>Situação<select id="s-status"><option value="">Todas</option><option value="Running">Em exibição</option><option value="Ended">Encerrada</option></select></label>
        <label class="grow">Buscar série<input id="s-q" type="search" placeholder="Nome da série" autocomplete="off"></label>
      </div>
    </div><div id="s-body">${loading(3)}</div>`;
  const body = $('#s-body', el);
  const st = { cat: sub || '', plat: '', status: '' };
  const pool = await tvmTrendingPool().catch(() => []);
  if (!body.isConnected) return;
  const cache = {};
  const itemsFor = async (def) => (cache[def.id] ||= await seriesShelfItems(def, pool));
  const applyF = (items) => items.filter((it) => (!st.plat || it.platform === st.plat) && (!st.status || it.status === st.status));
  const fillPlatforms = (items) => {
    const sel = $('#s-plat', el); const have = new Set($$('option', sel).map((o) => o.value));
    [...new Set(items.map((i) => i.platform).filter(Boolean))].sort().forEach((p) => { if (!have.has(p)) sel.insertAdjacentHTML('beforeend', `<option>${esc(p)}</option>`); });
  };
  const draw = async () => {
    $$('.chip', el).forEach((c) => c.classList.toggle('on', c.dataset.cat === st.cat));
    body.innerHTML = loading(st.cat ? 1 : 3);
    if (st.cat) {
      const def = SERIES_SHELVES.find((s) => s.id === st.cat) || SERIES_SHELVES[0];
      const items = await itemsFor(def);
      if (!body.isConnected) return;
      fillPlatforms(items);
      const f = applyF(items);
      body.innerHTML = `<h2 class="gtitle">${esc(def.title)} <small>${f.length} séries</small></h2>` + grid(f);
    } else {
      const html = [];
      for (const def of SERIES_SHELVES) {
        const items = await itemsFor(def);
        if (!body.isConnected) return;
        fillPlatforms(items);
        html.push(shelf(def.title, applyF(items), { more: '#/series/' + def.id }));
        body.innerHTML = html.join('') + loading(1);
        after(body);
      }
      const sr = await serials();
      if (!body.isConnected) return;
      body.innerHTML = (html.length && sr.length ? shelf('Séries completas para assistir aqui, grátis', sr, { note: 'Seriados em domínio público', more: '#/dominio-publico' }) : '') + (html.join('') || empty('Nenhuma série encontrada com esses filtros.'));
    }
    after(body);
  };
  $$('.chip', el).forEach((c) => c.onclick = () => { st.cat = c.dataset.cat; history.replaceState(null, '', '#/series' + (st.cat ? '/' + st.cat : '')); draw(); });
  $('#s-plat', el).onchange = (e) => { st.plat = e.target.value; draw(); };
  $('#s-status', el).onchange = (e) => { st.status = e.target.value; draw(); };
  let qt; $('#s-q', el).oninput = (e) => {
    clearTimeout(qt); const q = e.target.value.trim();
    qt = setTimeout(async () => {
      if (!q) return draw();
      body.innerHTML = loading(1);
      const res = await searchAll(q);
      body.innerHTML = `<h2 class="gtitle">Busca: “${esc(q)}”</h2>` + grid(res.filter((r) => r.kind === 'tv')); after(body);
    }, 350);
  };
  draw();
}

/* ===================== FICHA DA SÉRIE ===================== */
export async function serie(el, id) {
  el.innerHTML = `<div class="detail skel"></div>`;
  const [src, raw] = id.split('-');
  let d;
  try {
    if (src === 'tvm') {
      const s = await tvmShowFull(raw);
      if (!s) { el.innerHTML = empty('Série não encontrada.'); return; }
      const t = await tmdbTvFromTvm(s).catch(() => null);
      d = {
        id: 'tvm-' + s.id, title: s.name, poster: s.image?.original || s.image?.medium, backdrop: t?.backdrop_path ? tmdb.img(t.backdrop_path, 'w1280') : s.image?.original,
        overview: (t?.overview) || stripHtml(s.summary), year: yearOf(s.premiered), runtime: s.averageRuntime || s.runtime,
        genres: s.genres, status: s.status === 'Running' ? 'Em exibição' : s.status === 'Ended' ? 'Encerrada' : s.status,
        platform: s.webChannel?.name || s.network?.name, official: s.officialSite, cert: tvCert(t),
        providers: t?.['watch/providers']?.results?.BR, blockedGenre: (s.genres || []).some((g) => CONFIG.blockedTvGenres.includes(g)),
        cast: (s._embedded?.cast || []).map((c) => ({ name: c.person?.name, role: c.character?.name, img: c.person?.image?.medium })),
        seasons: (s._embedded?.seasons || []).filter((x) => x.episodeOrder || x.premiereDate).map((x) => ({ key: x.id, n: x.number, name: `Temporada ${x.number}`, eps: x.episodeOrder, date: x.premiereDate })),
        next: s._embedded?.nextepisode, tvmaze: true, ...tvTrailer(t),
      };
    } else {
      const t = await tmdbTvDetails(raw);
      if (!t) { el.innerHTML = empty('Série não encontrada.'); return; }
      d = {
        id: 'tmdbtv-' + t.id, title: t.name, poster: tmdb.img(t.poster_path, 'w500'), backdrop: tmdb.img(t.backdrop_path, 'w1280'),
        overview: t.overview, year: yearOf(t.first_air_date), runtime: t.episode_run_time?.[0], genres: (t.genres || []).map((g) => g.name),
        status: t.in_production ? 'Em exibição' : 'Encerrada', platform: t.networks?.[0]?.name, official: t.homepage, cert: tvCert(t),
        providers: t['watch/providers']?.results?.BR,
        cast: (t.credits?.cast || []).map((c) => ({ name: c.name, role: c.character, img: c.profile_path ? tmdb.img(c.profile_path, 'w185') : '' })),
        seasons: (t.seasons || []).filter((x) => x.season_number > 0).map((x) => ({ key: x.season_number, n: x.season_number, name: x.name, eps: x.episode_count, date: x.air_date })),
        next: t.next_episode_to_air ? { season: t.next_episode_to_air.season_number, number: t.next_episode_to_air.episode_number, airdate: t.next_episode_to_air.air_date, name: t.next_episode_to_air.name } : null,
        tmdbId: t.id, ...tvTrailer(t),
      };
    }
  } catch { el.innerHTML = errorBox('Não foi possível carregar esta série.'); return; }
  if (!d.trailer) d.trailer = await officialTrailer(d.title).catch(() => null);
  const blocked = d.blockedGenre || (d.cert && !certAllowed(d.cert));
  if (blocked) d.trailer = null; // título acima da classificação permitida: nem o trailer é oferecido
  const wp = d.providers || {};
  const firstProv = wp.free?.[0] || wp.ads?.[0] || wp.flatrate?.[0] || wp.rent?.[0] || wp.buy?.[0];
  const state = wp.free?.length || wp.ads?.length ? 'free' : wp.flatrate?.length ? 'sub' : wp.rent?.length || wp.buy?.length ? 'rent' : 'unknown';
  const watchUrl = wp.link || d.official || '';
  const item = { id: d.id, title: d.title, poster: d.poster, kind: 'tv', year: d.year, href: '#/serie/' + d.id };
  el.innerHTML = `
  <div class="detail" style="--bg:url('${esc(d.backdrop || '')}')">
    <div class="shade"></div>
    <div class="dwrap">
      <div class="dposter">${d.poster ? `<img src="${esc(d.poster)}" alt="">` : ''}</div>
      <div class="dinfo">
        ${statusRow([...(d.trailer ? ['trailer'] : []), ...(firstProv || watchUrl ? ['other'] : []), ...(!d.trailer && !firstProv && !watchUrl ? ['none'] : [])],
          firstProv ? `${AVAIL[state].long}: ${firstProv.provider_name}. Os episódios não tocam no Nexus Play: os direitos são da plataforma.` : watchUrl ? 'Os episódios ficam no site oficial e não tocam no Nexus Play.' : 'Nenhuma plataforma oficial informada.')}
        <h1>${esc(d.title)}</h1>
        <p class="facts">${[d.year, d.runtime ? `${d.runtime} min por episódio` : '', d.status, (d.genres || []).join(', ')].filter(Boolean).map(esc).join(' · ')} ${certBadge(d.cert)}</p>
        <p class="facts">Plataforma oficial: <b>${esc(d.platform || 'não informada')}</b>${d.seasons.length ? ` · ${d.seasons.length} temporada${d.seasons.length > 1 ? 's' : ''}` : ''}</p>
        ${d.next ? `<p class="facts gold">Próximo episódio: T${d.next.season}E${d.next.number}${d.next.name ? ' “' + esc(d.next.name) + '”' : ''} em ${fmtDate(d.next.airdate)}</p>` : ''}
        <p class="syn">${esc(d.overview || 'Sinopse não disponível.')}</p>
        <div class="acts">
          ${blocked ? `<p class="notice">Fora da curadoria familiar do Nexus Play.</p>` : watchUrl ? `<a class="btn" href="${esc(watchUrl)}" target="_blank" rel="noopener">↗ Ver${firstProv ? ' em ' + esc(firstProv.provider_name) : ' no site oficial'} (abre fora do app)</a>` : `<span class="btn disabled">Sem link oficial informado</span>`}
          ${d.trailer ? `<button class="btn gold" id="trailer">▶ Ver trailer aqui</button>` : ''}
          <button class="btn ghost" data-list='${esc(JSON.stringify(item))}'>${myList.has(item.id) ? '✓ Na minha lista' : '+ Minha lista'}</button>
        </div>
        ${!blocked && (wp.flatrate || wp.free || wp.ads) ? `<div class="prov"><span>Onde assistir no Brasil</span>${[...(wp.free || []), ...(wp.ads || []), ...(wp.flatrate || [])].map((p) => `<span class="pv">${p.logo_path ? `<img src="${tmdb.img(p.logo_path, 'w92')}" alt="">` : ''}${esc(p.provider_name)}</span>`).join('')}</div>` : ''}

      </div>
    </div>
  </div>
  ${d.seasons.length ? `<section class="sect"><div class="eph"><h2>Temporadas e episódios</h2>
    <select id="season" aria-label="Temporada">${d.seasons.map((s) => `<option value="${esc(s.key)}">${esc(s.name)}${s.eps ? ` (${s.eps} ep.)` : ''}</option>`).join('')}</select></div>
    <div id="eps" class="eps">${loading(0)}</div></section>` : ''}
  ${d.cast.length ? `<section class="sect"><h2>Elenco</h2><div class="row cast">${d.cast.slice(0, 18).map((c) => `<div class="person">${c.img ? `<img loading="lazy" src="${esc(c.img)}" alt="">` : '<span class="ph"></span>'}<b>${esc(c.name)}</b><small>${esc(c.role || '')}</small></div>`).join('')}</div></section>` : ''}`;
  after(el);
  const tb = $('#trailer', el); if (tb) tb.onclick = () => openTrailer(d.trailer.key, d.title, d.backdrop, d.trailers);
  const sel = $('#season', el);
  if (sel) {
    const loadEps = async () => {
      const box = $('#eps', el); box.innerHTML = '<p class="muted">Carregando episódios…</p>';
      try {
        let eps;
        if (d.tvmaze) eps = (await tvmEpisodes(sel.value)).map((e) => ({ n: e.number, name: e.name, date: e.airdate, rt: e.runtime, sum: stripHtml(e.summary), img: e.image?.medium }));
        else eps = ((await tmdbSeason(d.tmdbId, sel.value))?.episodes || []).map((e) => ({ n: e.episode_number, name: e.name, date: e.air_date, rt: e.runtime, sum: e.overview, img: e.still_path ? tmdb.img(e.still_path, 'w300') : '' }));
        const today = todayBR();
        box.innerHTML = eps.length ? eps.map((e) => `<article class="ep${e.date && e.date > today ? ' future' : ''}">
          <div class="still">${e.img ? `<img loading="lazy" src="${esc(e.img)}" alt="">` : `<span>${e.n ?? ''}</span>`}</div>
          <div><h3>${e.n != null ? e.n + '. ' : ''}${esc(e.name || 'Episódio')}</h3>
          <p class="facts">${[e.date ? (e.date > today ? 'Estreia ' : '') + fmtDate(e.date) : '', e.rt ? e.rt + ' min' : ''].filter(Boolean).join(' · ')}</p>
          ${e.sum ? `<p>${esc(e.sum)}</p>` : ''}</div></article>`).join('') : '<p class="muted">Episódios ainda não divulgados.</p>';
      } catch { box.innerHTML = '<p class="muted">Não foi possível carregar os episódios.</p>'; }
    };
    sel.value = d.seasons[d.seasons.length - 1].key;
    sel.onchange = loadEps; loadEps();
  }
}

/* ===================== TV AO VIVO ===================== */
export async function tv(el, sub) {
  const [data] = await Promise.all([channels(), liveNow()]);
  const st = { cat: sub || '' };
  el.innerHTML = pageHead('TV ao vivo', 'Canais organizados por categoria. Cada canal abre a transmissão oficial da emissora.') + `
    <div class="filters"><div class="chips">${[{ id: '', name: 'Todos' }, ...data.categories].map((c) => `<button class="chip" data-cat="${c.id}">${esc(c.name)}</button>`).join('')}</div>
    <button type="button" class="ftoggle" aria-expanded="false">Filtros e busca</button><div class="selects"><label>Acesso<select id="t-free"><option value="">Todos</option><option value="1">Gratuitos</option><option value="0">Por assinatura</option></select></label>
    <label class="grow">Buscar canal<input class="qf" id="t-q" type="search" placeholder="Nome do canal" autocomplete="off"></label></div></div>
    <div id="t-body"></div>`;
  const body = $('#t-body', el), qInput = $('#t-q', el), freeSel = $('#t-free', el);
  let sched = [];
  const nowISO = new Date().toISOString();
  const progFor = (ch) => (sched || []).filter((ep) => ch.tvmaze.some((n) => (ep.show?.network?.name || '').toLowerCase() === n.toLowerCase())).sort((a, b) => a.airstamp.localeCompare(b.airstamp));
  const draw = () => {
    const free = freeSel.value;
    $$('.chip', el).forEach((c) => c.classList.toggle('on', c.dataset.cat === st.cat));
    const cats = data.categories.filter((c) => !st.cat || c.id === st.cat);
    body.innerHTML = cats.map((cat) => {
      const list = data.channels.filter((ch) => ch.cat === cat.id && (free === '' || String(+ch.free) === free));
      if (!list.length) return '';
      return `<section class="sect"><h2>${esc(cat.name)}</h2><div class="chgrid">${list.map((ch) => {
        const prog = progFor(ch);
        const now = prog.filter((p) => p.airstamp <= nowISO).pop();
        return `<a class="channel" href="#/canal/${esc(ch.id)}" data-nav style="--c:${esc(ch.color)}">
          <span class="clogo">${esc(ch.name)}</span>
          <span class="cinfo"><b>${esc(ch.name)}</b><small>${now ? 'Agora: ' + esc(now.show.name) : esc(ch.via)}</small></span>
          <span class="tag ${liveOk(ch.youtube) ? 'live' : ch.free ? 'free' : 'sub'}">${liveOk(ch.youtube) ? 'No app' : ch.free ? 'Grátis' : 'Assinatura'}</span></a>`;
      }).join('')}</div></section>`;
    }).join('') || empty('Nenhum canal com esses filtros.');
    if (qInput.value) qInput.dispatchEvent(new Event('input'));
  };
  // filtro rápido também nos canais
  qInput.addEventListener('input', () => { const q = qInput.value.toLowerCase(); $$('.channel', el).forEach((c) => c.hidden = q && !c.textContent.toLowerCase().includes(q)); });
  $$('.chip', el).forEach((c) => c.onclick = () => { st.cat = c.dataset.cat; history.replaceState(null, '', '#/tv' + (st.cat ? '/' + st.cat : '')); draw(); });
  freeSel.onchange = draw;
  draw();
  brSchedule().then((d) => { sched = d || []; if (body.isConnected && sched.length) draw(); });
}

export async function channel(el, id) {
  const [data] = await Promise.all([channels(), liveNow()]);
  const ch = data.channels.find((c) => c.id === id);
  if (!ch) { el.innerHTML = empty('Canal não encontrado.'); return; }
  el.innerHTML = `<div class="chhead" style="--c:${esc(ch.color)}"><span class="clogo big">${esc(ch.name)}</span>
    <div><h1>${esc(ch.name)}</h1><p class="facts">${esc(data.categories.find((c) => c.id === ch.cat)?.name || '')} · ${ch.free ? 'Sinal gratuito' : 'Requer assinatura'}</p>
    <p>Transmissão oficial: ${esc(ch.via)}</p>
    <div class="acts">${liveOk(ch.youtube) ? `<button class="btn gold" data-live="${esc(ch.youtube)}" data-title="${esc(ch.name)}" data-url="${esc(ch.url)}">▶ Assistir ao vivo aqui</button><a class="btn ghost" href="${esc(ch.url)}" target="_blank" rel="noopener">Site oficial</a>` : `<a class="btn gold" href="${esc(ch.url)}" target="_blank" rel="noopener">↗ Ver no site oficial (abre fora do app)</a>`}<a class="btn ghost" href="#/tv">Voltar à grade</a></div></div></div>
    <section class="sect"><h2>Programação de hoje</h2><div id="prog"><p class="muted">Carregando programação…</p></div></section>`;
  const [today, tomorrow] = await Promise.all([brSchedule(todayBR()), brSchedule(ymdBR(1))]).catch(() => [[], []]);
  const list = [...(today || []), ...(tomorrow || [])].filter((ep) => ch.tvmaze.some((n) => (ep.show?.network?.name || '').toLowerCase() === n.toLowerCase())).sort((a, b) => a.airstamp.localeCompare(b.airstamp));
  const now = new Date().toISOString();
  const progBox = $('#prog', el);
  if (!progBox) return;
  progBox.innerHTML = list.length ? `<ol class="sched">${list.map((p, i) => {
    const live = p.airstamp <= now && (!list[i + 1] || list[i + 1].airstamp > now);
    return `<li class="${live ? 'live' : p.airstamp < now ? 'past' : ''}"><time>${fmtDate(p.airstamp, { weekday: 'short' })} ${fmtTime(p.airstamp)}</time><b>${esc(p.show.name)}</b>${p.name && p.name !== p.show.name ? `<small>${esc(p.name)}</small>` : ''}${live ? '<span class="tag live">Agora</span>' : ''}</li>`;
  }).join('')}</ol><p class="src">Programação: TVmaze</p>`
    : `<div class="notice">A fonte aberta de programação (TVmaze) não publica a grade deste canal. Consulte a grade completa no <a href="${esc(ch.url)}" target="_blank" rel="noopener">site oficial de ${esc(ch.name)}</a>.</div>`;
}

/* ===================== ESPORTES ===================== */
const SPORT_TABS = [['aovivo', 'Ao vivo'], ['hoje', 'Hoje'], ['amanha', 'Amanhã'], ['proximos', 'Próximos jogos'], ['resultados', 'Resultados'], ['campeonatos', 'Campeonatos'], ['tabelas', 'Classificação'], ['noticias', 'Notícias'], ['times', 'Meus times']];
export function gameCard(e) {
  const live = e.state === 'in', post = e.state === 'post';
  const status = live ? `<span class="tag live">Ao vivo${e.detail ? ' · ' + esc(e.detail) : ''}</span>` : e.state === 'unk' ? '<span class="tag done">Sem placar agora</span>' : post ? `<span class="tag done">${e.completed === false ? esc(e.detail || 'Não realizado') : 'Encerrado'}</span>` : e.tbd ? `<span class="tag">${fmtDate(e.date, { weekday: 'short', day: '2-digit', month: '2-digit' })}</span>` : `<span class="tag">${fmtDate(e.date, { weekday: 'short', day: '2-digit', month: '2-digit' })} · ${fmtTime(e.date)}</span>`;
  const team = (t) => t ? `<div class="team">${t.logo ? `<img loading="lazy" src="${esc(t.logo)}" alt="">` : '<span class="nologo"></span>'}<b>${esc(t.name)}</b>${(live || post) && !e.multi ? `<span class="score">${esc(t.score)}</span>` : ''}</div>` : '';
  const where = e.broadcasts.length ? `Transmissão: ${e.broadcasts.slice(0, 3).map(esc).join(', ')}` : e.multi ? 'Transmissão não informada pela fonte' : 'Canais oficiais em Detalhes';
  const href = !e.multi && e.home?.id && ['soccer', 'basketball', 'football'].includes(e.league.sport) ? gameHref(e) : '';
  // Sinal gratuito identificado pela fonte (ESPN): CazéTV no YouTube ou TV aberta. Não toca no app: as emissoras não liberam o sinal para outros apps.
  const free = e.broadcasts.find((b) => /caz[eé]|^(tv )?globo$|record|sbt|band(?!sports)|tv cultura|redetv|youtube/i.test(b));
  const freeTag = free && !post ? `<span class="tag free" title="Transmissão gratuita fora do app">Grátis: ${esc(free)} (fora do app)</span>` : '';
  return `<article class="game${live ? ' is-live' : ''}"${href ? ` data-href="${esc(href)}" role="link"` : ''} data-nav tabindex="0">
    <header><span class="lg">${esc(e.league.name)}</span>${status}</header>${freeTag ? `<div class="gfree">${freeTag}</div>` : ''}
    ${e.multi ? `<div class="team"><b>${esc(e.name)}</b></div>` : team(e.home) + team(e.away)}
    <footer><span>${e.tbd ? 'Horário a definir' : fmtTime(e.date) + ' (Brasília)'}${e.venue ? ' · ' + esc(e.venue) : ''}</span>
    <span class="where">${where ? where + ' · ' : ''}${href ? `<a href="${esc(href)}" tabindex="-1">Detalhes</a>` : `<a href="${esc(e.league.official)}" target="_blank" rel="noopener">Site oficial da liga ↗</a>`}</span>
    </footer>
  </article>`;
}
// Card do jogo inteiro abre a página dele, no toque e no OK do controle
const openGame = (e) => { const g = e.target.closest?.('.game[data-href]'); if (g && !e.target.closest('a, button')) location.hash = g.dataset.href; };
document.addEventListener('click', openGame);
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches?.('.game[data-href]')) openGame(e); });
let pendingLeague = ''; // campeonato escolhido na aba Campeonatos
export async function sports(el, sub) {
  const tab = SPORT_TABS.some(([k]) => k === sub) ? sub : 'aovivo';
  const st = { group: '', league: pendingLeague };
  pendingLeague = '';
  const tabs = `<nav class="tabs">${SPORT_TABS.map(([k, t]) => `<a class="tab${k === tab ? ' on' : ''}" href="#/esportes/${k}">${k === 'aovivo' ? '<span class="dot-live"></span>' : ''}${t}</a>`).join('')}</nav>`;
  if (SPORT_PAGES[tab]) {
    el.innerHTML = pageHead('Esportes', 'Informações esportivas da ESPN, em horário de Brasília') + tabs + '<div id="sp-body"></div>';
    $('.tab.on', el)?.scrollIntoView({ block: 'nearest', inline: 'center' });
    return SPORT_PAGES[tab]($('#sp-body', el), st.league);
  }
  el.innerHTML = pageHead('Esportes', 'Placares e agenda em horário de Brasília, atualizados automaticamente', `<span class="upd" id="sp-upd"></span>`) + `
    ${tabs}
    <div class="filters"><div class="chips">${[{ id: '', name: 'Todos' }, ...LEAGUE_GROUPS].map((g) => `<button class="chip" data-g="${g.id}">${esc(g.name)}</button>`).join('')}</div>
    <button type="button" class="ftoggle" aria-expanded="false">Filtros e busca</button><div class="selects"><label>Campeonato<select id="sp-lg"><option value="">Todos</option>${LEAGUE_GROUPS.map((g) => `<optgroup label="${esc(g.name)}">${g.leagues.map((l) => `<option value="${l.code}">${esc(l.name)}</option>`).join('')}</optgroup>`).join('')}</select></label>
    <label class="grow">Buscar time<input id="sp-q" type="search" placeholder="Nome do time" autocomplete="off"></label></div></div>
    <p class="stnote">Placares e horários reais (ESPN). Nenhum jogo toca dentro do Nexus Play. Toque em um jogo para ver lances, estatísticas e os canais oficiais que transmitem o campeonato.</p>
    <div id="sp-body">${loading(1)}</div>`;
  const body = $('#sp-body', el);
  let events = [];
  // De madrugada, um jogo que começou ontem às 23h ainda pode estar em andamento
  const range = { aovivo: [+fmtDate(new Date(), { hour: 'numeric', hourCycle: 'h23' }).replace(/\D/g, '') < 6 ? -1 : 0, 0], hoje: [0, 0], amanha: [1, 1], proximos: [1, 10], resultados: [-4, 0], campeonatos: [-4, 10] }[tab];
  const fetchAll = async () => {
    const mins = tab === 'aovivo' || tab === 'hoje' ? CONFIG.cacheMinutes.sports : CONFIG.cacheMinutes.sportsLong;
    const all = LEAGUE_GROUPS.flatMap((g) => g.leagues.map((l) => ({ ...l, group: g.id })));
    clearSnapshotUsed();
    const res = (await Promise.all(all.map((lg) => leagueEvents(lg, ymdBR(range[0]), ymdBR(range[1]), mins).then((evs) => evs.map((e) => ({ ...e, group: lg.group }))).catch(() => null)))).filter(Boolean);
    if (!res.length) throw new Error('Fonte de esportes indisponível');
    const seen = new Set();
    events = res.flat().filter((e) => !seen.has(e.id) && seen.add(e.id)).sort((a, b) => a.date.localeCompare(b.date));
    $('#sp-upd', el) && ($('#sp-upd', el).textContent = 'Atualizado às ' + fmtTime(new Date()));
    alerts.sync(events);
  };
  const dayOf = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: CONFIG.timezone }).format(new Date(d));
  const draw = () => {
    if (!body.isConnected) return;
    $$('.chip', el).forEach((c) => c.classList.toggle('on', c.dataset.g === st.group));
    const q = $('#sp-q', el).value.trim().toLowerCase();
    let list = events.filter((e) => (!st.group || e.group === st.group) && (!st.league || e.league.code === st.league) && (!q || (e.name + e.home?.full + e.away?.full).toLowerCase().includes(q)));
    if (tab === 'aovivo') list = list.filter((e) => e.state === 'in');
    if (tab === 'hoje') list = list.filter((e) => dayOf(e.date) === todayBR()).sort((a, b) => (b.state === 'in') - (a.state === 'in'));
    if (tab === 'amanha') list = list.filter((e) => dayOf(e.date) === ymdBR(1));
    if (tab === 'proximos') list = list.filter((e) => e.state === 'pre' && dayOf(e.date) > todayBR());
    if (tab === 'resultados') list = list.filter((e) => e.state === 'post').reverse();
    if (tab === 'campeonatos') {
      body.innerHTML = LEAGUE_GROUPS.filter((g) => !st.group || g.id === st.group).map((g) => `<section class="sect"><h2>${esc(g.name)}</h2><div class="lgrid">${g.leagues.map((l) => {
        const evs = events.filter((e) => e.league.code === l.code);
        const live = evs.filter((e) => e.state === 'in').length;
        return `<div class="league"><b>${esc(l.name)}</b><small>${evs.length ? `${evs.length} jogos entre ${fmtDate(ymdBR(-4), { day: '2-digit', month: 'short' })} e ${fmtDate(ymdBR(10), { day: '2-digit', month: 'short' })}` : 'Sem jogos nos próximos dias'}${live ? ` · <span class="gold">${live} ao vivo</span>` : ''}</small>
        <div class="acts"><button class="btn sm" data-lg="${l.code}">Ver jogos</button>${hasTable(l) ? `<button class="btn sm" data-tb="${l.code}">Classificação</button>` : ''}<a class="btn sm ghost" href="${esc(l.official)}" target="_blank" rel="noopener">Site oficial</a></div></div>`;
      }).join('')}</div></section>`).join('');
      $$('[data-lg]', body).forEach((b) => b.onclick = () => { pendingLeague = b.dataset.lg; location.hash = '#/esportes/proximos'; });
      $$('[data-tb]', body).forEach((b) => b.onclick = () => { pendingLeague = b.dataset.tb; location.hash = '#/esportes/tabelas'; });
      return;
    }
    if (!list.length) {
      body.innerHTML = empty(tab === 'aovivo' ? 'Nenhum jogo em andamento agora nos campeonatos acompanhados.' : 'Nenhum jogo encontrado para este período e filtro.', tab === 'aovivo' ? '<a class="btn" href="#/esportes/hoje">Ver jogos de hoje</a>' : '');
      return;
    }
    // agrupar por campeonato
    const byLg = new Map();
    list.forEach((e) => { if (!byLg.has(e.league.code)) byLg.set(e.league.code, []); byLg.get(e.league.code).push(e); });
    body.innerHTML = snapshotNote() + [...byLg.values()].map((evs) => `<section class="sect"><h2>${esc(evs[0].league.name)}</h2><div class="ggrid">${evs.map(gameCard).join('')}</div></section>`).join('')
      + `<p class="src">Placares e agenda: ESPN. Transmissões listadas pela fonte podem variar por país; confirme no canal oficial do campeonato.</p>`;
  };
  $$('.chip', el).forEach((c) => c.onclick = () => { st.group = c.dataset.g; draw(); });
  $('#sp-lg', el).value = st.league;
  $('#sp-lg', el).onchange = (e) => { st.league = e.target.value; draw(); };
  $('#sp-q', el).oninput = draw;
  try { await fetchAll(); draw(); } catch { body.innerHTML = errorBox('A fonte de placares não respondeu agora. Isso não quer dizer que não há jogos: tente de novo em alguns minutos.'); }
  if (!body.isConnected) return; // já saiu da página: não deixar o relógio ligado
  if (['aovivo', 'hoje'].includes(tab)) liveTimer = setInterval(async () => { await fetchAll().catch(() => {}); draw(); }, 60000);
}

/* ===================== LANÇAMENTOS ===================== */
export async function releases(el) {
  el.innerHTML = pageHead('Lançamentos', 'Estreias nos cinemas, próximos filmes, novas temporadas e novidades nos streamings') + `
    <div class="filters"><div class="chips"><a class="chip" href="#lr-cinema">Cinema</a><a class="chip" href="#lr-proximos">Próximos filmes</a><a class="chip" href="#lr-temporadas">Novas temporadas</a><a class="chip" href="#lr-plataformas">Em alta nas plataformas</a></div>
    <button type="button" class="ftoggle" aria-expanded="false">Filtros e busca</button><div class="selects"><label class="grow">Filtrar nesta página<input class="qf" type="search" placeholder="Título" autocomplete="off"></label></div></div>
    <div id="r-body">${loading(3)}</div>`;
  const body = $('#r-body', el);
  const parts = [];
  if (tmdb.enabled()) {
    const [cine, soon, digital] = await Promise.all([0, 1, 2].map((i) => movieShelf(MOVIE_SHELVES[i]).then((r) => r.items).catch(() => [])));
    const week = cine.filter((m) => m.date >= ymdBR(-7));
    parts.push(`<div id="lr-cinema">${shelf('Estreias da semana nos cinemas', week.length ? week : cine)}${week.length ? shelf('Ainda em cartaz', cine.filter((m) => !week.includes(m))) : ''}</div>`);
    parts.push(`<div id="lr-proximos">${shelf('Próximas estreias de filmes', soon.sort((a, b) => (a.date || '').localeCompare(b.date || '')))}</div>`);
    parts.push(shelf('Chegaram para assistir em casa', digital));
  } else parts.push(keyBox('filmes'));
  const pool = await tvmTrendingPool().catch(() => []);
  let seasons = pool.filter((s) => s.newEpisode);
  if (tmdb.enabled()) seasons = seasons.concat(await tmdb.get('tv/on_the_air', {}).then((d) => (d?.results || []).map((t) => ({ id: 'tmdbtv-' + t.id, kind: 'tv', title: t.name, poster: tmdb.img(t.poster_path), year: yearOf(t.first_air_date), href: '#/serie/tmdbtv-' + t.id }))).catch(() => []));
  parts.push(`<div id="lr-temporadas">${shelf('Novas temporadas e episódios desta semana', seasons) || shelf('Séries com episódios novos hoje', pool.slice(0, 20))}</div>`);
  body.innerHTML = parts.join('') + `<div id="lr-plataformas"><div class="sect"><h2 class="big">Em alta nas plataformas</h2></div>${loading(1)}</div>`;
  after(body);
  const tp = await trendingPlatforms();
  const box = $('#lr-plataformas', el); if (box) { box.innerHTML = `<div class="sect"><h2 class="big">Em alta nas plataformas</h2></div>` + tp; after(box); }
  bindQuickFilter(el);
}

/* ===================== EM ALTA (página própria) ===================== */
export async function trending(el) {
  el.innerHTML = pageHead('Em alta nas plataformas', 'Rankings e novidades com fonte oficial, sempre indicando onde cada título está') + `<div id="tr-body">${loading(2)}</div>`;
  const trBody = $('#tr-body', el);
  const h = await trendingPlatforms();
  if (!trBody.isConnected) return;
  trBody.innerHTML = h || empty('Sem dados de ranking no momento.');
  after(el);
}

/* ===================== MINHA LISTA ===================== */
export function mylist(el) {
  const st = { kind: '' };
  const draw = () => {
    const list = myList.all().filter((x) => !st.kind || x.kind === st.kind || (st.kind === 'movie' && x.kind === 'classic')).map((x) => ({ ...x, href: x.href || (x.kind === 'movie' ? '#/filme/' + x.id.replace('movie-', '') : '#/serie/' + x.id) }));
    el.innerHTML = pageHead('Minha lista', 'Títulos que você salvou neste aparelho') + `
      <div class="filters"><div class="chips">${[['', 'Tudo'], ['movie', 'Filmes'], ['tv', 'Séries']].map(([k, t]) => `<button class="chip${st.kind === k ? ' on' : ''}" data-k="${k}">${t}</button>`).join('')}</div>
      <button type="button" class="ftoggle" aria-expanded="false">Filtros e busca</button><div class="selects"><label class="grow">Buscar na lista<input class="qf" type="search" placeholder="Título" autocomplete="off"></label></div></div>` +
      (list.length ? grid(list) : empty('Sua lista está vazia. Use “+ Minha lista” na página de um filme ou série.', '<a class="btn gold" href="#/filmes">Explorar filmes</a> <a class="btn" href="#/series">Explorar séries</a>'));
    $$('.chip', el).forEach((c) => c.onclick = () => { st.kind = c.dataset.k; draw(); });
    bindQuickFilter(el); after(el);
  };
  draw();
}

/* ===================== BUSCA GLOBAL ===================== */
export async function search(el, q) {
  q = decodeURIComponent(q || '').trim();
  el.innerHTML = pageHead(q ? `Resultados para “${q}”` : 'Buscar', 'Filmes, séries, canais e jogos') + `<div id="q-body">${q ? loading(2) : empty('Digite na busca acima para pesquisar em todo o Nexus Play.')}</div>`;
  if (!q) return;
  const qBody = $('#q-body', el);
  const lq = q.toLowerCase();
  // Primeiro o que toca aqui no app (local, instantâneo); depois as buscas nas fontes externas
  const nq = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const hit = (x) => nq(x.title + ' ' + x.original + ' ' + x.genre).includes(nq(q));
  const here = [...(await classics()).filter(hit), ...(await serials()).filter(hit)];
  const hereHtml = here.length ? `<h2 class="gtitle">Para assistir aqui, grátis</h2>` + grid(here) : '';
  if (!qBody.isConnected) return;
  if (hereHtml) { qBody.innerHTML = hereHtml + loading(1); after(qBody); }
  const [titles, chs, evs] = await Promise.all([
    searchAll(q).catch(() => []),
    channels().then((d) => d.channels.filter((c) => c.name.toLowerCase().includes(lq))).catch(() => []),
    Promise.all(LEAGUE_GROUPS.flatMap((g) => g.leagues).map((lg) => leagueEvents(lg, ymdBR(-2), ymdBR(7), CONFIG.cacheMinutes.sportsLong).catch(() => []))).then((r) => r.flat().filter((e) => (e.name + e.home?.full + e.away?.full + e.league.name).toLowerCase().includes(lq))),
  ]);
  const mv = titles.filter((t) => t.kind === 'movie'), sr = titles.filter((t) => t.kind === 'tv');
  const html = [
    hereHtml,
    mv.length ? `<h2 class="gtitle">Filmes</h2>` + grid(mv) : '',
    sr.length ? `<h2 class="gtitle">Séries</h2>` + grid(sr) : '',
    chs.length ? `<h2 class="gtitle">Canais</h2><div class="chgrid">${chs.map((ch) => `<a class="channel" href="#/canal/${esc(ch.id)}" data-nav style="--c:${esc(ch.color)}"><span class="clogo">${esc(ch.name)}</span><span class="cinfo"><b>${esc(ch.name)}</b><small>${esc(ch.via)}</small></span></a>`).join('')}</div>` : '',
    evs.length ? `<h2 class="gtitle">Jogos</h2><div class="ggrid">${evs.slice(0, 24).map(gameCard).join('')}</div>` : '',
  ].join('');
  if (!qBody.isConnected) return;
  qBody.innerHTML = html || empty('Nada encontrado para essa busca.' + (tmdb.enabled() ? '' : ' O catálogo de filmes está temporariamente indisponível.'));
  after(el);
}

/* ===================== CONFIGURAÇÕES ===================== */
export function settings(el) {
  const k = storage.get('np:settings', {}).tmdbKey || '';
  el.innerHTML = pageHead('Configurações', 'Fontes de dados e curadoria familiar', '<a class="btn" href="#/teste-player">Teste do player</a>') + `
  <form class="form" id="cfg">
    <label>Chave da API do TMDB (v3 ou token de leitura v4)
      <input type="password" id="cfg-key" value="${esc(k)}" placeholder="Cole sua chave aqui" autocomplete="off"></label>
    <p class="muted">${tmdb.enabled() && !k ? 'O catálogo de filmes já está ativo para todos os visitantes, sem expor a chave. Preencha aqui só para usar outra chave neste aparelho.' : 'Gratuita em <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noopener">themoviedb.org/settings/api</a>. Fica salva só neste navegador. Para valer para todos os visitantes, cadastre a chave no GitHub (veja o README).'}</p>
    <label>Classificação indicativa máxima (curadoria familiar)
      <select id="cfg-cert">${['L', '10', '12', '14', '16', '18'].map((c) => `<option${c === getSetting('maxCertification') ? ' selected' : ''}${ageCap() && ['L', '10', '12', '14', '16', '18'].indexOf(c) > ['L', '10', '12', '14', '16', '18'].indexOf(ageCap()) ? ' disabled' : ''}>${c}</option>`).join('')}</select></label>
    ${ageCap() ? `<p class="muted">Limitado pela faixa etária informada pela Google Play (até ${ageCap()}). Detalhes em Perfil.</p>` : ''}
    <div class="acts"><button class="btn gold" type="submit">Salvar</button><button class="btn ghost" type="button" id="cfg-clear">Limpar cache de dados</button></div>
    <div id="cfg-status"></div>
  </form>
  <section class="sect"><h2>Fontes utilizadas</h2><ul class="sources">
    <li><b>TMDB</b>: filmes, séries, classificação indicativa, trailers e datas de estreia no Brasil.</li>
    <li><b>JustWatch (via TMDB)</b>: onde assistir no Brasil (grátis, assinatura, aluguel ou compra).</li>
    <li><b>TVmaze</b>: séries, temporadas, episódios, elenco e grade de TV.</li>
    <li><b>ESPN</b>: placares, agenda, classificação, estatísticas e notícias esportivas.</li>
    <li><b>Netflix Tudum Top 10</b>: ranking semanal oficial do Brasil.</li>
    <li><b>Google Play (Play Age Signals)</b>: no app Android, faixa etária do usuário, usada só para limitar a classificação indicativa de menores (ECA Digital).</li>
  </ul><p class="muted">Este produto usa a API do TMDB, mas não é endossado nem certificado pelo TMDB. O Nexus Play não hospeda nem retransmite conteúdo pago: cada título abre no serviço oficial.</p></section>`;
  $('#cfg', el).onsubmit = async (e) => {
    e.preventDefault();
    setSetting('tmdbKey', $('#cfg-key', el).value.trim());
    setSetting('maxCertification', $('#cfg-cert', el).value);
    const s = $('#cfg-status', el);
    if (!tmdb.key()) { s.innerHTML = `<p class="muted">Salvo. ${tmdb.enabled() ? 'O catálogo de filmes do site continua ativo.' : 'Sem chave do TMDB, filmes ficam desativados.'}</p>`; return; }
    s.innerHTML = '<p class="muted">Testando a chave…</p>';
    try { await tmdb.get('configuration', {}, 0); s.innerHTML = '<p class="ok">Chave válida. Catálogo de filmes ativado.</p>'; toast('Configurações salvas'); }
    catch { s.innerHTML = '<p class="err">A chave não foi aceita pelo TMDB. Confira e tente de novo.</p>'; }
  };
  $('#cfg-clear', el).onclick = () => { Object.keys(localStorage).filter((x) => x.startsWith('np:c:')).forEach((x) => localStorage.removeItem(x)); toast('Cache limpo'); };
}

/* ----- Após renderizar ----- */
export function after(root) {
  enrichCards(root);
  $$('.shelf', root).forEach((s) => {
    if (s.dataset.b) return; s.dataset.b = 1;
    const row = $('.row', s);
    $$('.arrow', s).forEach((b) => b.onclick = () => row.scrollBy({ left: +b.dataset.dir * row.clientWidth * 0.9, behavior: 'smooth' }));
  });
}
