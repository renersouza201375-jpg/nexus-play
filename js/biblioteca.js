// Minha biblioteca: o que o perfil salvou, viu e gosta, e as recomendações feitas a partir disso.
// Tudo fica neste aparelho; as recomendações são calculadas aqui, sem serviço pago nem envio de dados pessoais.
import { $, $$, esc, grid, shelf, empty, loading, errorBox, toast, mine, myList, favs, seen, history as watched, fmtDate, fmtTime, todayBR, kids } from './core.js';
import { MOVIE_SHELVES, MOVIE_GENRES, movieShelf, genresOf, picksByGenre, similarTo, savedEpisodes } from './sources.js';
import { resume } from './player.js';
import { myTeams } from './avisos.js';
import { myGames } from './esportes.js';
import { profiles } from './profile.js';
import { kidsFilms } from './infantil.js';
import { myVideos, videosAllowed } from './meus-videos.js';
import { pageHead, bindQuickFilter, after, resumePlay, gameCard } from './pages.js';

/* ---------- Gostos ---------- */
export const tastes = {
  all: () => mine.get('np:generos', []),
  toggle(g) { const l = this.all(), on = !l.includes(g); mine.set('np:generos', on ? [...l, g] : l.filter((x) => x !== g)); return on; },
};
const GENRES = Object.entries(MOVIE_GENRES).filter(([id]) => id !== '10770').sort((a, b) => a[1].localeCompare(b[1])); // sem "Filme de TV"
/** Peso de cada gênero: escolhido vale 3; cada favorito soma 1 e cada assistido soma 0,5, até o limite de 3. */
function weights() {
  const w = {};
  for (const [list, n] of [[favs.all(), 1], [seen.all(), 0.5]]) for (const x of list) for (const g of genresOf(x)) w[g] = Math.min(3, (w[g] || 0) + n);
  for (const g of tastes.all()) w[g] = (w[g] || 0) + 3;
  return w;
}
const plain = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
// A mesma série pode vir do TMDB e do TVmaze: compara também pelo título
function known() {
  const l = [...favs.all(), ...seen.all(), ...myList.all()], ids = new Set(l.map((x) => x.id)), names = new Set(l.map((x) => plain(x.title)));
  return (x) => ids.has(x.id) || names.has(plain(x.title));
}
/** Recomendações pelos gostos do perfil. Vazio enquanto ele não escolheu nem favoritou nada. */
export const forYou = () => picksByGenre(weights(), known());

/* ---------- Páginas ---------- */
const TABS = [['', 'Assistir depois'], ['infantil', 'Filmes de criança'], ['para-voce', 'Para você'], ['favoritos', 'Favoritos'], ['assistidos', 'Assistidos'], ['continuar', 'Continuar assistindo'], ['historico', 'Histórico'], ['meus-videos', 'Meus vídeos'], ['gostos', 'Meus gostos']];
const KINDS = [['', 'Tudo'], ['movie', 'Filmes'], ['tv', 'Séries'], ['audio', 'Áudio']];
const EMPTY = {
  '': 'Nada salvo ainda. Use “+ Salvar para depois” na página de um filme ou série.',
  favoritos: 'Nenhum favorito ainda. Use “♡ Favoritar” na página de um filme ou série.',
  assistidos: 'Nenhum título assistido ainda. Use “Marcar como assistido” na página de um filme ou série. Os filmes grátis vistos até o fim aqui no app entram sozinhos.',
};
const explore = '<a class="btn gold" href="#/filmes">Explorar filmes</a> <a class="btn" href="#/series">Explorar séries</a>';
const free = '<a class="btn gold" href="#/gratis">Ver filmes grátis</a>';

export function library(el, sub) {
  const tab = TABS.some(([t]) => t === sub) ? sub || '' : '';
  el.innerHTML = pageHead('Minha biblioteca', 'O que este perfil salvou, viu e gosta, neste aparelho') + profiles.strip() + `
    <div class="tabs">${(kids() ? [TABS[1], TABS[0], ...TABS.slice(2)] : TABS).filter(([t]) => t !== 'meus-videos' || videosAllowed()).map(([t, n]) => `<a class="tab${t === tab ? ' on' : ''}" href="#/minha-lista${t ? '/' + t : ''}" data-nav>${n}</a>`).join('')}</div><div id="lib"></div>`;
  $('.tab.on', el)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  // Perfil trocado aqui: o de criança abre direto nos filmes dela
  profiles.bindStrip(el, () => { if (kids()) location.hash = '#/'; else library(el, sub); });
  const box = $('#lib', el);
  return ({ infantil: kidsFilms, 'para-voce': recommendations, continuar: ongoing, historico: past, 'meus-videos': (b) => myVideos(b), gostos: likes }[tab] || ((b) => titles(b, tab)))(box);
}

function titles(box, tab, kind = '') {
  const list = { '': myList, favoritos: favs, assistidos: seen }[tab].all();
  const ok = (x) => !kind || x.kind === kind || (kind === 'movie' && x.kind === 'classic') || (kind === 'tv' && x.kind === 'serial');
  const items = list.filter(ok).map((x) => ({ ...x, href: x.href || (x.kind === 'movie' ? '#/filme/' + x.id.replace('movie-', '') : '#/serie/' + x.id) }));
  box.innerHTML = `<div class="filters"><div class="chips">${KINDS.filter(([k]) => tab !== 'assistidos' || k !== 'audio').map(([k, t]) => `<button class="chip${kind === k ? ' on' : ''}" data-k="${k}">${t}</button>`).join('')}</div>
    <button type="button" class="ftoggle" aria-expanded="false">Filtros e busca</button><div class="selects"><label class="grow">Buscar na lista<input class="qf" type="search" placeholder="Título" autocomplete="off"></label></div></div>
    ${items.length ? grid(items) : empty(list.length ? 'Nada deste tipo nesta lista.' : EMPTY[tab], explore)}`;
  $$('.chip', box).forEach((c) => c.onclick = () => { titles(box, tab, c.dataset.k); $(`.chip[data-k="${c.dataset.k}"]`, box).focus(); });
  bindQuickFilter(box); after(box);
}

const row = (x, i, small) => `<div class="hrow"><button class="hplay" data-h="${i}">${x.poster ? `<img src="${esc(x.poster)}" alt="" onerror="this.remove()">` : ''}<span><b>${esc(x.title)}</b><small>${esc(small)}</small></span></button><button class="btn ghost sm" data-hx="${esc(x.id)}" aria-label="Tirar ${esc(x.title)} desta lista">Tirar</button></div>`;
function rows(box, list, remove, redraw) {
  $$('[data-h]', box).forEach((b) => b.onclick = () => resumePlay(list[b.dataset.h]));
  $$('[data-hx]', box).forEach((b, i) => b.onclick = () => { remove(b.dataset.hx); redraw(box); ($$('[data-hx]', box)[i] || $('button, a', box))?.focus(); });
}
function ongoing(box) {
  const l = resume.all();
  const left = (r) => { const m = Math.max(1, Math.round((r.d - r.t) / 60)); return `Faltam ${m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}min` : m + ' min'}`; };
  box.innerHTML = l.length ? `<section class="sect"><div class="hist">${l.map((r, i) => row(r, i, left(r))).join('')}</div></section>` : empty('Nada em andamento agora.', free);
  rows(box, l, (id) => resume.remove(id), ongoing);
}
function past(box) {
  const l = watched.all();
  box.innerHTML = l.length ? `<section class="sect"><div class="acts"><button class="btn ghost sm" id="h-clear">Apagar todo o histórico</button></div><div class="hist">${l.map((x, i) => row(x, i, `${fmtDate(new Date(x.at).toISOString())} às ${fmtTime(x.at)}${x.live ? ' · ao vivo' : x.done ? ' · assistido até o fim' : ''}`)).join('')}</div></section>` : empty('Nada assistido ainda. O que tocar aqui no Nexus Play aparece nesta lista.', free);
  rows(box, l, (id) => watched.remove(id), past);
  const c = $('#h-clear', box); if (c) c.onclick = () => { watched.remove(); past(box); toast('Histórico apagado'); };
}

/* ---------- Meus gostos ---------- */
function likes(box) {
  const mineG = tastes.all(), teams = myTeams.all(), f = (kinds) => favs.all().filter((x) => kinds.includes(x.kind)).length;
  const count = (n, one, many, none) => (n === 0 ? none : `${n} ${n === 1 ? one : many}`);
  box.innerHTML = `<section class="sect"><h2>Gêneros de que você gosta</h2><p class="muted small">Toque para escolher. As sugestões de “Para você” mudam na hora.</p>
      <div class="tpick" id="g-pick">${GENRES.map(([id, n]) => `<button class="tchip${mineG.includes(+id) ? ' on' : ''}" aria-pressed="${mineG.includes(+id)}" data-g="${id}">${esc(n)}</button>`).join('')}</div></section>
    <section class="sect"><h2>Filmes e séries favoritos</h2><p>${count(f(['movie', 'classic']), 'filme favorito', 'filmes favoritos', 'Nenhum filme favorito')} · ${count(f(['tv', 'serial']), 'série favorita', 'séries favoritas', 'nenhuma série favorita')}</p>
      <p class="muted small">Para adicionar, abra um título e toque em “♡ Favoritar”.</p><div class="acts"><a class="btn" href="#/minha-lista/favoritos">Ver favoritos</a><a class="btn ghost" href="#/busca">Buscar um título</a></div></section>
    <section class="sect"><h2>Clubes do coração</h2>${teams.length ? `<div class="tpick">${teams.map((t) => `<a class="tchip on" href="#/time/${encodeURIComponent(t.league + ':' + t.id)}">${t.logo ? `<img src="${esc(t.logo)}" alt="">` : ''}<span>${esc(t.name)}</span></a>`).join('')}</div>` : '<p>Nenhum clube escolhido.</p>'}
      <div class="acts"><a class="btn" href="#/esportes/times">Escolher clubes</a></div></section>
    <section class="sect"><a class="btn gold" href="#/minha-lista/para-voce">Ver as sugestões para mim</a></section>`;
  $$('[data-g]', box).forEach((b) => b.onclick = () => { const on = tastes.toggle(+b.dataset.g); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
}

/* ---------- Para você ---------- */
const dm = (d) => fmtDate(d, { day: '2-digit', month: '2-digit' });
const epName = (e) => `T${e.season}${e.number ? `E${e.number}` : ' especial'}`;
const epText = ({ out, next }) => (out ? `${epName(out)} saiu ${out.airdate === todayBR() ? 'hoje' : 'em ' + dm(out.airdate)}` : `${epName(next)} ${next.airdate === todayBR() ? 'sai hoje' : 'sai em ' + dm(next.airdate)}`);
async function recommendations(box) {
  const w = weights(), names = tastes.all().map((g) => MOVIE_GENRES[g]).filter(Boolean), skip = known();
  const shows = [...new Map([...favs.all(), ...myList.all(), ...seen.all()].filter((x) => x.kind === 'tv').map((x) => [x.id, x])).values()].slice(0, 15);
  const likedMovies = [...favs.all(), ...seen.all()].filter((x) => /^movie-\d+$/.test(x.id)).slice(0, 2), teams = myTeams.all().length;
  const start = Object.keys(w).length || shows.length || teams;
  // Cada parte chega no seu tempo e falha sozinha: uma fonte fora do ar não derruba as outras
  const parts = [
    [shows.length, async () => { const l = await savedEpisodes(shows); return l.length ? shelf('Novos episódios das suas séries', l.map((x) => ({ ...x.show, year: '', platform: epText(x) })), { note: 'Datas do TVmaze' }) : ''; }, 'Não foi possível consultar os novos episódios agora.'],
    [teams, async () => { const l = await myGames(); if (!l) throw new Error('esportes'); return l.length ? `<section class="shelf"><header><h2>Próximos jogos dos seus times</h2><span class="sp"></span><a class="more" href="#/esportes/times">Ver tudo</a></header><div class="ggrid own">${l.slice(0, 6).map(gameCard).join('')}</div></section>` : ''; }, 'Não foi possível consultar os jogos dos seus times agora.'],
    [Object.keys(w).length, async () => shelf('Sugestões para você', await forYou(), { note: names.length ? 'Porque você gosta de ' + names.slice(0, 3).join(', ') : 'Pelos gêneros dos seus favoritos' })],
    ...likedMovies.map((m) => [true, async () => shelf('Semelhantes a ' + m.title, (await similarTo(m.id.slice(6))).filter((x) => !skip(x)))]),
    [true, async () => shelf('Chegaram há pouco para ver em casa', (await movieShelf(MOVIE_SHELVES.find((d) => d.id === 'recentes'))).items.filter((x) => !skip(x)).slice(0, 24), { note: 'Lançados nos últimos 90 dias', more: '#/filmes/recentes' })],
    [true, async () => shelf('Populares agora', (await movieShelf(MOVIE_SHELVES.find((d) => d.id === 'populares'))).items.filter((x) => !skip(x)).slice(0, 24), { more: '#/filmes/populares' })],
  ].filter(([on]) => on);
  box.innerHTML = `${start ? '' : `<section class="sect"><div class="notice">Escolha gêneros, favoritos e clubes para receber sugestões suas. Por enquanto, veja o que está em alta.<div class="acts"><a class="btn gold" href="#/minha-lista/gostos">Escolher meus gostos</a></div></div></section>`}
    ${parts.map((_, i) => `<div data-part="${i}">${i ? '' : loading(1)}</div>`).join('')}
    ${start ? '<section class="sect"><p class="muted small">As sugestões são calculadas neste aparelho, só com títulos que têm onde assistir no Brasil. <a href="#/minha-lista/gostos">Mudar meus gostos</a></p></section>' : ''}`;
  const shown = await Promise.all(parts.map(async ([, run, fail], i) => {
    const html = await run().catch(() => (fail ? `<section class="sect"><p class="muted">${fail}</p></section>` : ''));
    const p = $(`[data-part="${i}"]`, box); if (!p) return true;
    p.innerHTML = html; after(p); return !!html;
  }));
  if (!shown.some(Boolean) && box.isConnected) box.innerHTML = errorBox('Não foi possível montar as sugestões agora. Verifique a conexão.');
}
