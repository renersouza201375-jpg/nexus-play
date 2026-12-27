// Fontes de dados autorizadas: TMDB (filmes/séries + onde assistir via JustWatch),
// TVmaze (séries, temporadas, episódios, elenco, grade de TV), ESPN (placares),
// Netflix Top 10 oficial (via arquivo gerado pelo processo automático).
import { CONFIG } from './config.js';
import { CONNECTORS } from './conectores.js';
import { registerLicensed, registerFast, lightFirst } from './fontes.js';
import { setPartners } from './planos.js';
import { CERTS, cachedJson, fetchTimeout, rateLimited, getSetting, todayBR, ymdBR, yearOf, certAllowed, kids, kidsOk, stripHtml } from './core.js';

const C = CONFIG.cacheMinutes;
const IMG = 'https://image.tmdb.org/t/p/';

/* ======================= TMDB ======================= */
export const tmdb = {
  // O perfil infantil usa sempre o catálogo pronto, que traz a classificação de cada título
  key() { return kids() ? '' : (getSetting('tmdbKey') || '').trim(); },
  // Ativo com chave neste aparelho ou com o catálogo pronto publicado pelo robô (sem chave no site)
  enabled() { return !!this.key() || !!cat; },
  async get(path, params = {}, minutes = C.catalog) {
    const key = this.key();
    if (!key) { if (cat) return fromCatalog(path, params); throw new Error('TMDB_KEY_MISSING'); }
    const u = new URL('https://api.themoviedb.org/3/' + path);
    const bearer = key.startsWith('eyJ');
    const all = { language: CONFIG.language, ...params };
    if (!bearer) all.api_key = key;
    Object.entries(all).forEach(([k, v]) => v !== undefined && v !== '' && u.searchParams.set(k, v));
    const cacheKey = u.toString().replace(/api_key=[^&]+&?/, '');
    return cachedJson(u.toString(), { minutes, key: cacheKey, headers: bearer ? { Authorization: 'Bearer ' + key } : undefined });
  },
  img(p, size = 'w342') { return p ? IMG + size + p : ''; },
};

/* ----- Catálogo pronto (data/tmdb/), gerado na publicação por scripts/build-catalog.mjs -----
   A chave do TMDB fica só no servidor do GitHub: o site recebe os dados, nunca a chave.
   As respostas têm o mesmo formato da API, então as páginas não precisam saber de onde vieram. */
let cat = null, catP = null;
export const loadCatalog = (always = false) => (tmdb.key() && !always ? Promise.resolve() : catP ||= fetchTimeout('data/tmdb/index.json', {}, 8000).then((r) => { if (r.ok) cat = r.json(); }).catch(() => {}));
export const catalogInfo = () => cat && { updated: cat.updated, movies: Object.keys(cat.movies).length, tv: Object.keys(cat.tv || cat.tvByImdb || {}).length };
const norm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const catFile = (kind, id) => (/^\d+$/.test(id) ? cachedJson(`data/tmdb/${kind}/${id}.json`, { minutes: C.providers }) : Promise.resolve(null));
async function fromCatalog(path, params) {
  const [kind, id] = path.split('/');
  if ((kind === 'movie' || kind === 'tv') && /^\d+$/.test(id)) return catFile(kind, id);
  if (kind === 'find') { const tv = cat.tvByImdb?.[id]; return { tv_results: tv ? [{ id: tv }] : [] }; }
  if (path.startsWith('search/')) {
    const q = norm(params.query);
    if (!q) return { results: [] };
    const alias = cat.alias?.[q];
    const score = (m) => { const a = norm(m.title || m.name), b = norm(m.original_title || m.original_name); return m.media_type === 'movie' && m.id === alias ? 0 : a === q || b === q ? 1 : a.startsWith(q) || b.startsWith(q) ? 2 : a.includes(q) || b.includes(q) ? 3 : 9; };
    const list = [...(path === 'search/tv' ? [] : Object.values(cat.movies).map((m) => ({ ...m, media_type: 'movie' }))),
      ...(path === 'search/movie' ? [] : Object.values(cat.tv || {}).map((t) => ({ ...t, media_type: 'tv' })))];
    const results = list.filter((m) => certAllowed(m.cert) && (!params.year || yearOf(m.release_date) === String(params.year)))
      .map((m) => [score(m), m]).filter(([s]) => s < 9).sort((a, b) => a[0] - b[0] || b[1].popularity - a[1].popularity)
      .slice(0, 40).map(([, m]) => m);
    return { results };
  }
  return { results: [] };
}
// Prateleira de filmes a partir do catálogo pronto, com os mesmos filtros da página Filmes
function catalogShelf(def, page, extra) {
  const filtering = Object.keys(extra).length > 0;
  const ids = filtering && def.id === 'populares' ? Object.keys(cat.movies) : cat.shelves[def.id] || [];
  const want = { 'free|ads': 'free', flatrate: 'sub', 'rent|buy': 'rent' }[extra.with_watch_monetization_types];
  let list = ids.map((i) => cat.movies[i]).filter((m) => m && certAllowed(m.cert)
    && (!extra.with_genres || m.genre_ids.includes(+extra.with_genres))
    && (!extra.primary_release_year || yearOf(m.release_date) === String(extra.primary_release_year))
    && (!want || m.offers.includes(want)));
  const by = { 'popularity.desc': (m) => m.popularity, 'vote_average.desc': (m) => m.vote_average, 'primary_release_date.desc': (m) => Date.parse(m.release_date) || 0 }[extra.sort_by];
  if (by) list = [...list].sort((a, b) => by(b) - by(a));
  else if (filtering && def.id === 'populares') list.sort((a, b) => b.popularity - a.popularity);
  return { items: list.slice((page - 1) * 40, page * 40).map((m) => movieItem(m, m.state === 'unknown' ? def.avail : m.state)), totalPages: Math.ceil(list.length / 40) || 1 };
}

const famMovie = () => ({
  include_adult: false,
  without_genres: CONFIG.blockedMovieGenres.join(','),
  certification_country: 'BR',
  certification: CERTS.slice(0, CERTS.indexOf(getSetting('maxCertification')) + 1).join('|'),
});
// Pornografia não entra em nenhum perfil: marcas "adult" e "softcore" do TMDB e gênero "Adult" do TVmaze (CONFIG.blockedTvGenres)
export const porn = (t) => !!(t?.adult || t?.softcore);
export const pornQuery = (q) => /\bporn|hentai|x-?videos|xnxx|sexo expl[ií]cito/i.test(q);
/** Filmes e séries de Família e Animação do catálogo pronto: primeiro os que já dá para assistir, depois os mais populares. */
export async function kidsCatalog() {
  await loadCatalog(true); // mesmo com chave neste aparelho: só o catálogo pronto traz a classificação
  const has = (m, list) => (m.genre_ids || []).some((g) => list.includes(g));
  const pick = (list, item) => Object.values(list || {}).filter((m) => has(m, [10751, 16, 10762]) && !has(m, CONFIG.blockedMovieGenres))
    .sort((a, b) => !!b.offers?.length - !!a.offers?.length || b.popularity - a.popularity).map((m) => item(m));
  return { movies: pick(cat?.movies, movieItem), tv: pick(cat?.tv, tmdbTvItem) };
}
export const okMovie = (m) => m && !porn(m) && !(m.genre_ids || []).some((g) => CONFIG.blockedMovieGenres.includes(g));

export function movieItem(m, avail) {
  return {
    id: 'movie-' + m.id, tmdbId: m.id, kind: 'movie', title: m.title || m.name,
    poster: tmdb.img(m.poster_path), backdrop: tmdb.img(m.backdrop_path, 'w1280'),
    year: yearOf(m.release_date), date: m.release_date, rating: m.vote_average, overview: m.overview,
    avail: avail || m.state, offers: m.offers, original: m.original_title, href: '#/filme/' + m.id, cert: m.cert ?? cat?.movies?.[m.id]?.cert, genres: m.genre_ids || [],
  };
}
export function tmdbTvItem(t, platform) {
  return {
    id: 'tmdbtv-' + t.id, tmdbId: t.id, kind: 'tv', title: t.name, poster: tmdb.img(t.poster_path),
    backdrop: tmdb.img(t.backdrop_path, 'w1280'), year: yearOf(t.first_air_date), rating: t.vote_average,
    overview: t.overview, platform, avail: t.state && t.state !== 'unknown' ? t.state : undefined, offers: t.offers, original: t.original_name, href: '#/serie/tmdbtv-' + t.id, cert: t.cert ?? cat?.tv?.[t.id]?.cert, genres: t.genre_ids || [],
  };
}

const days = (n) => ymdBR(n);
export const MOVIE_SHELVES = [
  { id: 'cinema', title: 'Em cartaz nos cinemas', avail: 'cinema', params: () => ({ region: 'BR', with_release_type: '3|2', 'release_date.gte': days(-42), 'release_date.lte': days(0), sort_by: 'popularity.desc' }) },
  { id: 'proximos', title: 'Próximos lançamentos', avail: 'soon', fam: false, params: () => ({ region: 'BR', with_release_type: '3|2', 'release_date.gte': days(1), 'release_date.lte': days(240), sort_by: 'popularity.desc' }) },
  { id: 'recentes', title: 'Lançamentos recentes para assistir em casa', params: () => ({ region: 'BR', with_release_type: '4|5|6', 'release_date.gte': days(-90), 'release_date.lte': days(0), sort_by: 'popularity.desc' }) },
  { id: 'streaming', title: 'Filmes novos nos serviços de streaming', avail: 'sub', params: () => ({ watch_region: 'BR', with_watch_monetization_types: 'flatrate', 'primary_release_date.gte': days(-540), 'primary_release_date.lte': days(0), sort_by: 'popularity.desc' }) },
  { id: 'gratis', title: 'Grátis em serviços oficiais', avail: 'free', params: () => ({ watch_region: 'BR', with_watch_monetization_types: 'free|ads', sort_by: 'popularity.desc' }) },
  { id: 'populares', title: 'Filmes populares', params: () => ({ sort_by: 'popularity.desc', 'vote_count.gte': 200 }) },
  { id: 'avaliados', title: 'Filmes mais bem avaliados', params: () => ({ sort_by: 'vote_average.desc', 'vote_count.gte': 2000 }) },
  { id: 'aventura', title: 'Aventura', genre: 12, params: () => ({ with_genres: 12, sort_by: 'popularity.desc' }) },
  { id: 'acao', title: 'Ação moderada', genre: 28, params: () => ({ with_genres: 28, sort_by: 'popularity.desc', certification: CERTS.slice(0, Math.min(3, CERTS.indexOf(getSetting('maxCertification')) + 1)).join('|') }) },
  { id: 'ficcao', title: 'Ficção científica', genre: 878, params: () => ({ with_genres: 878, sort_by: 'popularity.desc' }) },
  { id: 'comedia', title: 'Comédia', genre: 35, params: () => ({ with_genres: 35, sort_by: 'popularity.desc' }) },
  { id: 'drama', title: 'Drama', genre: 18, params: () => ({ with_genres: 18, sort_by: 'popularity.desc' }) },
  { id: 'suspense', title: 'Suspense', genre: 53, params: () => ({ with_genres: '53|9648', sort_by: 'popularity.desc' }) },
  { id: 'documentarios', title: 'Documentários', genre: 99, params: () => ({ with_genres: 99, sort_by: 'popularity.desc' }) },
  { id: 'familia', title: 'Filmes familiares', genre: 10751, params: () => ({ with_genres: 10751, sort_by: 'popularity.desc' }) },
  { id: 'animacao', title: 'Animações', genre: 16, params: () => ({ with_genres: 16, sort_by: 'popularity.desc' }) },
];
export const MOVIE_GENRES = { 12: 'Aventura', 28: 'Ação', 878: 'Ficção científica', 35: 'Comédia', 18: 'Drama', 53: 'Suspense', 9648: 'Mistério', 99: 'Documentário', 10751: 'Família', 16: 'Animação', 14: 'Fantasia', 36: 'História', 10402: 'Música', 10749: 'Romance', 80: 'Crime', 10752: 'Guerra', 37: 'Faroeste', 10770: 'Filme de TV' };

export async function movieShelf(def, { page = 1, extra = {} } = {}) {
  if (cat && !tmdb.key()) return catalogShelf(def, page, extra);
  const params = { ...(def.fam === false ? { include_adult: false, without_genres: CONFIG.blockedMovieGenres.join(',') } : famMovie()), ...def.params(), ...extra, page };
  const d = await tmdb.get('discover/movie', params);
  return { items: (d?.results || []).filter(okMovie).map((m) => movieItem(m, def.avail)), totalPages: d?.total_pages || 1 };
}

/* ----- Locadora: filmes com ALUGUEL (não só compra) numa loja oficial no Brasil ----- */
/** Lojas que alugam no Brasil, com o número de cada uma no TMDB (usado só com chave neste aparelho). */
const RENT_IDS = { apple: 2, prime: 10, claro: 167 };
export const RENT_STORES = Object.keys(RENT_IDS);
const RENT_SORT = { populares: 'popularity.desc', novidades: 'primary_release_date.desc', avaliados: 'vote_average.desc' };
/** Consulta do TMDB para filmes de aluguel. Também usada na montagem do catálogo (scripts/build-catalog.mjs). */
export const rentParams = ({ genre, store, sort } = {}) => ({ watch_region: CONFIG.region, with_watch_monetization_types: 'rent', with_watch_providers: store ? RENT_IDS[store] : Object.values(RENT_IDS).join('|'),
  with_genres: genre, sort_by: RENT_SORT[sort] || RENT_SORT.populares, 'primary_release_date.lte': todayBR(), 'vote_count.gte': sort === 'avaliados' ? 1000 : 20 });
export async function rentals({ genre = '', store = '', sort = '', page = 1 } = {}) {
  const shops = (ids) => (ids || []).map((id) => CONNECTORS.find((c) => c.id === id)?.name).filter(Boolean).join(', ');
  if (!cat || tmdb.key()) {
    const r = await movieShelf({ avail: 'alugar', params: () => rentParams({ genre, store, sort }) }, { page });
    return { ...r, items: r.items.map((m) => ({ ...m, platform: shops(store ? [store] : []) })) };
  }
  const by = { novidades: (m) => Date.parse(m.release_date) || 0, avaliados: (m) => m.vote_average }[sort] || ((m) => m.popularity);
  const list = Object.values(cat.movies).filter((m) => m.rent?.length && certAllowed(m.cert) && (!store || m.rent.includes(store)) && (!genre || m.genre_ids.includes(+genre))).sort((a, b) => by(b) - by(a));
  return { items: list.slice((page - 1) * 40, page * 40).map((m) => ({ ...movieItem(m, 'alugar'), platform: shops(m.rent) })), totalPages: Math.ceil(list.length / 40) || 1 };
}

export async function featuredMovies() {
  const out = [];
  for (const f of CONFIG.featuredMovies) {
    try {
      const d = await tmdb.get('search/movie', { query: f.query, year: f.year, language: 'pt-BR', region: 'BR' }, C.details);
      const m = d?.results?.[0];
      if (m) out.push(movieItem(m));
    } catch {}
  }
  return out;
}

export async function movieDetails(id) {
  return tmdb.get('movie/' + id, { append_to_response: 'videos,credits,release_dates,watch/providers,similar', include_video_language: 'pt,en,null' }, C.details);
}
export async function movieCore(id) {
  return tmdb.get('movie/' + id, { append_to_response: 'release_dates,watch/providers' }, C.providers);
}

// Estado de disponibilidade a partir dos dados oficiais (TMDB + JustWatch)
export function movieAvailability(m) {
  const wp = m?.['watch/providers']?.results?.[CONFIG.region] || {};
  const rd = (m?.release_dates?.results || []).find((r) => r.iso_3166_1 === CONFIG.region)?.release_dates || [];
  const cert = rd.map((r) => r.certification).find(Boolean) || '';
  const today = todayBR();
  const theatrical = rd.filter((r) => r.type === 3 || r.type === 2).map((r) => r.release_date.slice(0, 10)).sort();
  const digital = rd.filter((r) => r.type >= 4).map((r) => r.release_date.slice(0, 10)).sort();
  const firstTheatrical = theatrical[0] || '';
  const releaseBR = firstTheatrical || digital[0] || m?.release_date || '';
  let state = 'unknown';
  if (wp.free?.length || wp.ads?.length) state = 'free';
  else if (wp.flatrate?.length) state = 'sub';
  else if (wp.rent?.length || wp.buy?.length) state = 'rent';
  else if (firstTheatrical && firstTheatrical <= today && !(digital[0] && digital[0] <= today) && daysBetween(firstTheatrical, today) <= 120) state = 'cinema';
  else if (releaseBR && releaseBR > today) state = 'soon';
  return { state, cert, releaseBR, providers: wp, theatrical: firstTheatrical };
}
const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);

/* ======================= TVmaze ======================= */
const tvmQueue = rateLimited(18, 10000);
export const tvmaze = {
  get(path, minutes = C.details, prio = 1) {
    const url = 'https://api.tvmaze.com/' + path;
    return tvmQueue(() => cachedJson(url, { minutes }), prio);
  },
};
export function tvmItem(s) {
  if (!s) return null;
  return {
    id: 'tvm-' + s.id, tvmId: s.id, kind: 'tv', title: s.name, poster: s.image?.medium || '',
    backdrop: s.image?.original || '', year: yearOf(s.premiered), rating: s.rating?.average,
    platform: s.webChannel?.name || s.network?.name || '', genres: s.genres || [], type: s.type,
    status: s.status, overview: stripHtml(s.summary), weight: s.weight || 0, href: '#/serie/tvm-' + s.id,
    imdb: s.externals?.imdb, cert: cat?.tv?.[cat.tvByImdb?.[s.externals?.imdb]]?.cert,
  };
}
const AUTO_POOL_BLOCK = ['Crime', 'Thriller', 'Horror', 'Adult', 'War'];
export const tvAllowed = (s) => s && !(s.genres || []).some((g) => CONFIG.blockedTvGenres.includes(g));

let seedsP;
export function loadSeeds() { return (seedsP ||= fetch('data/seeds.json').then((r) => r.json())); }
let prebuiltP;
function prebuilt() { return (prebuiltP ||= fetch('data/series-cache.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}))); }

// Resolve um título curado para o registro oficial no TVmaze (com cache local de 7 dias)
export async function resolveShow(title) {
  const pre = await prebuilt();
  if (pre.shows?.[title]) return pre.shows[title];
  try { return await tvmaze.get('singlesearch/shows?q=' + encodeURIComponent(title) + '&embed=nextepisode', 7 * 1440, 0); } catch { return null; }
}
export async function seedShelf(key) {
  const seeds = await loadSeeds();
  const titles = seeds.series[key] || [];
  const shows = await Promise.all(titles.map(resolveShow));
  return shows.filter(tvAllowed).map(tvmItem).filter(Boolean);
}

// Séries no ar hoje (grade de TV dos EUA + streaming mundial) para "em alta" e "novidades"
export async function tvmTrendingPool() {
  const d = todayBR();
  const [web, us] = await Promise.all([
    tvmaze.get('schedule/web?date=' + d, C.schedule, 2).catch(() => []),
    tvmaze.get('schedule?country=US&date=' + d, C.schedule, 2).catch(() => []),
  ]);
  const shows = new Map();
  for (const ep of [...(web || []), ...(us || [])]) {
    const s = ep.show || ep._embedded?.show;
    if (!s || !tvAllowed(s) || !s.image) continue;
    // Lista automática (sem curadoria humana): fora crime, suspense e terror, que costumam ter classificação alta.
    // Séries policiais curadas (Chicago P.D. etc.) entram pela lista editorial em data/seeds.json.
    if ((s.genres || []).some((g) => AUTO_POOL_BLOCK.includes(g))) continue;
    if (['News', 'Talk Show', 'Game Show', 'Sports'].includes(s.type)) continue;
    if (!shows.has(s.id)) shows.set(s.id, { ...tvmItem(s), newEpisode: ep.number === 1 ? `Estreia da ${ep.season}ª temporada` : '' });
  }
  return [...shows.values()].sort((a, b) => b.weight - a.weight);
}

export async function tvmShowFull(id) {
  return tvmaze.get(`shows/${id}?embed[]=seasons&embed[]=cast&embed[]=nextepisode&embed[]=previousepisode`, C.details, 3);
}
export const tvmEpisodes = (seasonId) => tvmaze.get(`seasons/${seasonId}/episodes`, C.details, 3);

/* TMDB para séries (quando houver chave) */
export const TV_GENRES = { crime: 80, misterio: 9648, acao: 10759, ficcao: 10765, familia: 10751, documentario: 99, drama: 18, animacao: 16, kids: 10762 };
export async function tmdbTvDiscover(params, platform) {
  const d = await tmdb.get('discover/tv', { include_adult: false, watch_region: 'BR', without_genres: '10764,10767', sort_by: 'popularity.desc', ...params });
  return (d?.results || []).filter((t) => !porn(t)).map((t) => tmdbTvItem(t, platform));
}
export async function tmdbTvFromTvm(show) {
  if (!tmdb.enabled() || !show?.externals?.imdb) return null;
  const f = await tmdb.get('find/' + show.externals.imdb, { external_source: 'imdb_id' }, C.details).catch(() => null);
  const t = f?.tv_results?.[0];
  return t ? tmdbTvDetails(t.id) : null;
}
export const tmdbTvDetails = (id) => tmdb.get('tv/' + id, { append_to_response: 'credits,content_ratings,watch/providers,external_ids,videos', include_video_language: 'pt,en,null' }, C.details);
export const tmdbSeason = (id, n) => tmdb.get(`tv/${id}/season/${n}`, {}, C.details);
export function tvCert(t) { return (t?.content_ratings?.results || []).find((r) => r.iso_3166_1 === 'BR')?.rating || ''; }

/* ======================= Netflix Top 10 (oficial) ======================= */
export async function netflixTop10() {
  try {
    const r = await fetch('data/netflix-top10-br.json', { cache: 'no-cache' });
    if (!r.ok) return null;
    const d = await r.json();
    return d?.week ? d : null;
  } catch { return null; }
}
// Associa um título do ranking a um cartaz real (TMDB, ou TVmaze para séries)
export async function matchTitle(title, kind) {
  if (tmdb.enabled()) {
    const d = await tmdb.get(kind === 'tv' ? 'search/tv' : 'search/movie', { query: title }, C.details).catch(() => null);
    const r = (d?.results || []).find((x) => !porn(x));
    if (r) return kind === 'tv' ? tmdbTvItem(r, 'Netflix') : movieItem(r, 'sub');
  }
  if (kind === 'tv') {
    const s = await tvmaze.get('singlesearch/shows?q=' + encodeURIComponent(title), 7 * 1440).catch(() => null);
    if (s && tvAllowed(s)) return tvmItem(s);
  }
  return null;
}

/* ======================= Busca global ======================= */
export async function searchAll(q) {
  const jobs = [];
  if (tmdb.enabled()) jobs.push(tmdb.get('search/multi', { query: q, include_adult: false, region: 'BR' }, C.search).then((d) =>
    (d?.results || []).filter((r) => r.media_type === 'movie' ? okMovie(r) : r.media_type === 'tv' && !porn(r)).map((r) => (r.media_type === 'movie' ? movieItem(r) : tmdbTvItem(r)))).catch(() => []));
  jobs.push(tvmaze.get('search/shows?q=' + encodeURIComponent(q), C.search, 3).then((d) => (d || []).map((x) => x.show).filter(tvAllowed).map(tvmItem)).catch(() => []));
  const [a, b = []] = await Promise.all(jobs);
  // A mesma série vem do TMDB e do TVmaze: fica a do TVmaze (tem episódios), com a disponibilidade da outra
  const tv = new Map(Object.entries(cat?.tvByImdb || {}));
  const twins = new Set(b.map((s) => 'tmdbtv-' + tv.get(s.imdb)));
  for (const s of b) { const t = cat?.tv?.[tv.get(s.imdb)]; if (t) Object.assign(s, { avail: t.state === 'unknown' ? undefined : t.state, offers: t.offers }); }
  return [...a.filter((x) => !twins.has(x.id)), ...b];
}

/* ======================= Pessoas: atores e diretores ======================= */
let ppP = null;
// Com o catálogo pronto, data/tmdb/people.json; com chave neste aparelho, a própria API do TMDB
const peopleFile = () => (ppP ||= fetch('data/tmdb/people.json').then((r) => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); }).catch((e) => { ppP = null; throw e; }));
const allowedMovies = (ids) => (ids || []).map((i) => cat?.movies?.[i]).filter((m) => m && certAllowed(m.cert));
const allowedTv = (ids) => (ids || []).map((i) => cat?.tv?.[i]).filter((t) => t && certAllowed(t.cert));
function fromFile(id, x) {
  const item = (m) => movieItem(m), t = (y) => tmdbTvItem(y), acts = allowedMovies(x.a).map(item), dir = allowedMovies(x.d).map(item), tv = allowedTv([...new Set([...(x.s || []), ...(x.c || [])])]).map(t);
  return { id, name: x.n, img: tmdb.img(x.p, 'w185'), acts, dir, tv, total: new Set([...acts, ...dir, ...tv].map((y) => y.id)).size, role: dir.length > acts.length + tv.length ? 'Direção' : dir.length ? 'Elenco e direção' : 'Elenco' };
}
/** Pessoas cujo nome combina com a busca, só com títulos liberados para o perfil. */
export async function searchPeople(q) {
  const n = norm(q); if (n.length < 3) return [];
  if (tmdb.key()) {
    const d = await tmdb.get('search/person', { query: q, include_adult: false }, C.search);
    return (d?.results || []).filter((p) => !p.adult && p.known_for?.length).slice(0, 12).map((p) => ({ id: p.id, name: p.name, img: tmdb.img(p.profile_path, 'w185'), role: p.known_for_department === 'Directing' ? 'Direção' : 'Elenco', total: 0 }));
  }
  const words = n.split(/\s+/);
  return Object.entries(await peopleFile()).filter(([, x]) => { const w = norm(x.n).split(/[\s-]+/); return words.every((a) => w.some((b) => b.startsWith(a))); })
    .map(([id, x]) => fromFile(id, x)).filter((p) => p.total).sort((a, b) => (norm(b.name) === n) - (norm(a.name) === n) || b.total - a.total).slice(0, 12);
}
/** Filmes e séries de uma pessoa. null = não está no catálogo. */
export async function personTitles(id) {
  if (!/^\d+$/.test(id)) return null;
  if (!tmdb.key()) { const x = (await peopleFile())[id]; return x ? fromFile(id, x) : null; }
  const p = await tmdb.get('person/' + id, { append_to_response: 'movie_credits,tv_credits' }, C.details);
  if (!p || p.adult) return null;
  const pop = (l) => [...new Map((l || []).filter((m) => m.poster_path).map((m) => [m.id, m])).values()].sort((a, b) => b.popularity - a.popularity).slice(0, 40);
  const acts = pop(p.movie_credits?.cast).filter(okMovie).map((m) => movieItem(m)), dir = pop((p.movie_credits?.crew || []).filter((c) => c.job === 'Director')).filter(okMovie).map((m) => movieItem(m));
  const tv = pop(p.tv_credits?.cast).filter((t) => !(t.genre_ids || []).some((g) => [10763, 10764, 10767].includes(g)) && !porn(t)).map((t) => tmdbTvItem(t));
  return { id, name: p.name, img: tmdb.img(p.profile_path, 'w185'), acts, dir, tv, total: acts.length + dir.length + tv.length, role: p.known_for_department === 'Directing' ? 'Direção' : 'Elenco' };
}
/** Nome -> id de quem está no catálogo, para ligar o elenco de uma ficha à página da pessoa. */
export async function peopleByName(names) {
  if (tmdb.key()) return {};
  const want = new Map(names.map((n) => [norm(n), n])), out = {};
  for (const [id, x] of Object.entries(await peopleFile())) { const n = want.get(norm(x.n)); if (n && !out[n]) out[n] = id; }
  return out;
}

/* ======================= Recomendações ======================= */
// Gêneros de filme que o TMDB junta em séries (Ação e Aventura, Ficção e Fantasia, Guerra e Política)
const TV_GENRE = { 28: 10759, 12: 10759, 878: 10765, 14: 10765, 10752: 10768, 53: 9648 };
const GENRES_OF_TV = { 10759: [28, 12], 10765: [878, 14], 10768: [10752], 10762: [10751] };
/** Gêneros (números de filme) de um título salvo, mesmo salvo antes de o gênero ser guardado junto. */
export function genresOf(x) {
  const [kind, id] = String(x.id).split('-');
  const ids = x.g || (kind === 'movie' ? cat?.movies?.[id] : kind === 'tmdbtv' ? cat?.tv?.[id] : null)?.genre_ids || [];
  return [...new Set(ids.flatMap((g) => GENRES_OF_TV[g] || [g]))];
}
// Alterna filme e série, para um tipo não esconder o outro
const mix = (a, b) => Array.from({ length: Math.max(a.length, b.length) }, (_, i) => [a[i], b[i]]).flat().filter(Boolean).slice(0, 24);
/** Títulos dos gêneros preferidos (weights: gênero -> peso), só os que têm onde assistir no Brasil. */
export async function picksByGenre(weights, skip = () => false) {
  const genres = Object.keys(weights).sort((a, b) => weights[b] - weights[a]);
  if (!genres.length || !tmdb.enabled()) return [];
  if (tmdb.key()) {
    const top = genres.slice(0, 3), tv = [...new Set(top.map((g) => TV_GENRE[g] || g))].join('|');
    const [m, t] = await Promise.all([movieShelf(MOVIE_SHELVES.find((d) => d.id === 'populares'), { extra: { with_genres: top.join('|'), watch_region: CONFIG.region, with_watch_monetization_types: 'flatrate|free|ads|rent|buy' } }).then((r) => r.items), tmdbTvDiscover({ with_genres: tv, without_genres: '10763,10764,10767', with_watch_monetization_types: 'flatrate|free|ads' }).catch(() => [])]);
    return mix(m.filter((x) => !skip(x)), t.filter((x) => !skip(x)));
  }
  const score = (m) => { const g = genresOf({ g: m.genre_ids || [] }); return g.reduce((n, x) => n + (weights[x] || 0), 0) / Math.sqrt(g.length || 1) * 2 + (m.vote_average || 0) / 5 + Math.log10(1 + (m.popularity || 0)); };
  const fits = (m) => certAllowed(m.cert) && m.offers?.length && genresOf({ g: m.genre_ids || [] }).some((g) => weights[g]);
  const best = (list, item) => list.filter(fits).map((m) => [score(m), m]).sort((a, b) => b[0] - a[0]).map(([, m]) => item(m)).filter((x) => !skip(x)).slice(0, 24);
  const m = best(Object.values(cat.movies), (x) => movieItem(x)), t = best(Object.values(cat.tv || {}), (x) => tmdbTvItem(x));
  return mix(m, t);
}
/** Filmes semelhantes, segundo o TMDB, liberados para o perfil. */
export async function similarTo(id) {
  const list = (await movieDetails(id))?.similar?.results || [];
  return list.filter((m) => okMovie(m) && certAllowed(cat?.movies?.[m.id]?.cert)).map((m) => movieItem(cat?.movies?.[m.id] || m));
}
/** Episódios das séries salvas: o que saiu nos últimos 14 dias e o próximo marcado. */
export async function savedEpisodes(shows) {
  const from = ymdBR(-14), today = todayBR();
  const one = async (x) => {
    const [kind, raw] = x.id.split('-'); let id = kind === 'tvm' ? raw : '';
    if (kind === 'tmdbtv') { const t = await tmdbTvDetails(raw), imdb = t?.imdb || t?.external_ids?.imdb_id; id = imdb && (await tvmaze.get('lookup/shows?imdb=' + imdb, 7 * 1440, 3))?.id; }
    if (!id) return null;
    const e = (await tvmShowFull(id))?._embedded || {}, last = e.previousepisode, next = e.nextepisode;
    const out = last?.airdate >= from && last.airdate <= today ? last : null;
    return out || next?.airdate ? { show: x, out, next: next?.airdate ? next : null } : null;
  };
  const list = await Promise.all(shows.map((x) => one(x).catch(() => undefined)));
  if (list.length && list.every((x) => x === undefined)) throw new Error('Fonte de séries indisponível');
  // Primeiro o que já saiu (mais novo antes), depois o que ainda vai sair (mais perto antes)
  return list.filter(Boolean).sort((a, b) => !!b.out - !!a.out || (a.out ? b.out.airdate.localeCompare(a.out.airdate) : a.next.airdate.localeCompare(b.next.airdate)));
}

/* ======================= ESPN (placares) ======================= */
export const LEAGUE_GROUPS = [
  { id: 'brasil', name: 'Futebol brasileiro', leagues: [
    { sport: 'soccer', code: 'bra.1', name: 'Brasileirão Série A', official: 'https://www.cbf.com.br/futebol-brasileiro/competicoes/campeonato-brasileiro-serie-a' },
    { sport: 'soccer', code: 'bra.2', name: 'Brasileirão Série B', official: 'https://www.cbf.com.br/futebol-brasileiro/competicoes/campeonato-brasileiro-serie-b' },
    { sport: 'soccer', code: 'bra.copa_do_brazil', name: 'Copa do Brasil', official: 'https://www.cbf.com.br/futebol-brasileiro/competicoes/copa-brasil-masculino' },
  ] },
  { id: 'libertadores', name: 'Libertadores', leagues: [
    { sport: 'soccer', code: 'conmebol.libertadores', name: 'CONMEBOL Libertadores', official: 'https://www.conmebol.com/' },
    { sport: 'soccer', code: 'conmebol.sudamericana', name: 'CONMEBOL Sul-Americana', official: 'https://www.conmebol.com/' },
  ] },
  { id: 'champions', name: 'Champions League', leagues: [
    { sport: 'soccer', code: 'uefa.champions', name: 'UEFA Champions League', official: 'https://www.uefa.com/uefachampionsleague/' },
    { sport: 'soccer', code: 'uefa.europa', name: 'UEFA Europa League', official: 'https://www.uefa.com/uefaeuropaleague/' },
  ] },
  { id: 'internacional', name: 'Futebol internacional', leagues: [
    { sport: 'soccer', code: 'eng.1', name: 'Premier League', official: 'https://www.premierleague.com/' },
    { sport: 'soccer', code: 'esp.1', name: 'LaLiga', official: 'https://www.laliga.com/' },
    { sport: 'soccer', code: 'ita.1', name: 'Serie A (Itália)', official: 'https://www.legaseriea.it/' },
    { sport: 'soccer', code: 'ger.1', name: 'Bundesliga', official: 'https://www.bundesliga.com/' },
    { sport: 'soccer', code: 'fra.1', name: 'Ligue 1', official: 'https://www.ligue1.com/' },
    { sport: 'soccer', code: 'por.1', name: 'Liga Portugal', official: 'https://www.ligaportugal.pt/' },
    { sport: 'soccer', code: 'fifa.cwc', name: 'Mundial de Clubes FIFA', official: 'https://www.fifa.com/' },
  ] },
  { id: 'selecoes', name: 'Seleções', leagues: [
    { sport: 'soccer', code: 'fifa.world', name: 'Copa do Mundo FIFA', official: 'https://www.fifa.com/' },
    { sport: 'soccer', code: 'fifa.worldq.conmebol', name: 'Eliminatórias CONMEBOL', official: 'https://www.conmebol.com/' },
    { sport: 'soccer', code: 'fifa.friendly', name: 'Amistosos internacionais', official: 'https://www.fifa.com/' },
    { sport: 'soccer', code: 'conmebol.america', name: 'Copa América', official: 'https://www.conmebol.com/' },
  ] },
  { id: 'outros', name: 'Outros esportes', leagues: [
    { sport: 'basketball', code: 'nba', name: 'NBA', official: 'https://www.nba.com/' },
    { sport: 'football', code: 'nfl', name: 'NFL', official: 'https://www.nfl.com/' },
    { sport: 'racing', code: 'f1', name: 'Fórmula 1', official: 'https://www.formula1.com/' },
    { sport: 'mma', code: 'ufc', name: 'UFC', official: 'https://www.ufc.com/' },
  ] },
];

const compact = (ymd) => ymd.replaceAll('-', '');
const ESPN = 'https://site.api.espn.com/apis/', LOC = 'lang=pt&region=br';
export const leagueOf = (code) => LEAGUE_GROUPS.flatMap((g) => g.leagues).find((l) => l.code === code);
const dayBR = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: CONFIG.timezone }).format(new Date(d));

// Cópia dos dados de esportes feita na publicação do site (scripts/build-sports.mjs). Só entra quando a ESPN não responde neste aparelho.
let snapP;
export const sportsSnapshot = () => (snapP ||= fetch('data/sports/index.json').then((r) => (r.ok ? r.json() : null)).catch(() => null));
export let snapshotUsed = ''; // quando foi feita a cópia que está na tela ('' = dados ao vivo)
export const clearSnapshotUsed = () => { snapshotUsed = ''; };
async function fromSnapshot(pick) {
  const s = await sportsSnapshot(), d = s && pick(s);
  if (!d) throw new Error('Fonte de esportes indisponível'); // não confundir falha com "sem jogos"
  snapshotUsed = s.updated;
  return d;
}

// A ESPN aceita um dia (AAAAMMDD) ou um mês inteiro (AAAAMM), não intervalos.
export async function leagueEvents(lg, from, to, minutes) {
  const base = `${ESPN}site/v2/sports/${lg.sport}/${lg.code}/scoreboard?limit=300&${LOC}&dates=`;
  const keys = (new Date(to) - new Date(from)) / 864e5 <= 1 ? [...new Set([from, to])].map(compact) : [...new Set([from.slice(0, 7), to.slice(0, 7)])].map((m) => m.replace('-', ''));
  const pages = await Promise.all(keys.map((k) => cachedJson(base + k, { minutes, key: `ev:${lg.code}:${k}`, pick: (d) => (d.events || []).map((e) => normalizeEvent(e, lg)) }).catch(() => null)));
  let evs = pages.flatMap((d) => d || []);
  if (pages.every((d) => !d)) {
    evs = await fromSnapshot((s) => s.events[lg.code]);
    // Placar de uma cópia antiga não vale: o jogo que já deveria ter começado fica sem placar
    evs = evs.map((e) => (e.state === 'post' || new Date(e.date) > Date.now() ? e : { ...e, state: 'unk' }));
  }
  const seen = new Set();
  return evs.filter((e) => { const k = dayBR(e.date); if (seen.has(e.id) || k < from || k > to) return false; seen.add(e.id); return true; }).map((e) => ({ ...e, league: lg }));
}
export function normalizeEvent(e, lg) {
  const comp = e.competitions?.[0] || {};
  const cs = comp.competitors || [];
  const home = cs.find((c) => c.homeAway === 'home') || cs[0];
  const away = cs.find((c) => c.homeAway === 'away') || cs[1];
  const t = e.status?.type || comp.status?.type || {};
  const side = (c) => c && ({ id: c.team?.id, name: c.team?.shortDisplayName || c.team?.displayName || c.athlete?.displayName || '', full: c.team?.displayName || c.athlete?.displayName || '', logo: c.team?.logo || c.team?.logos?.[0]?.href || c.athlete?.flag?.href || '', score: (typeof c.score === 'object' ? c.score?.displayValue : c.score) ?? '' });
  // Só canais que valem para o Brasil: em NBA, NFL e outros a ESPN informa os canais dos Estados Unidos
  const bc = lg.sport !== 'soccer' ? [] : [
    ...(comp.broadcasts || []).flatMap((b) => b.names || []),
    ...(comp.geoBroadcasts || []).filter((g) => g.region !== 'us').map((g) => g.media?.shortName).filter(Boolean),
  ];
  return {
    id: lg.code + ':' + e.id, date: e.date, name: e.name, state: t.state || 'pre',
    detail: t.shortDetail || t.detail || '', tbd: comp.timeValid === false, completed: !!t.completed,
    home: side(home), away: side(away), multi: cs.length > 2 || !away, venue: comp.venue?.fullName || '',
    broadcasts: [...new Set(bc)], link: e.links?.[0]?.href || '',
  };
}

const uniqId = (l) => [...new Map(l.map((x) => [x.id, x])).values()];
export const anyLeague = (code) => leagueOf(code) || { sport: 'soccer', code, name: '', official: '' }; // estaduais e amistosos dos clubes

/* ---------- Classificação ---------- */
const COLS = {
  soccer: [['points', 'PTS', 'Pontos'], ['gamesPlayed', 'J', 'Jogos'], ['wins', 'V', 'Vitórias'], ['ties', 'E', 'Empates'], ['losses', 'D', 'Derrotas'], ['pointsFor', 'GP', 'Gols pró'], ['pointsAgainst', 'GC', 'Gols contra'], ['pointDifferential', 'SG', 'Saldo de gols']],
  basketball: [['wins', 'V', 'Vitórias'], ['losses', 'D', 'Derrotas'], ['winPercent', '%', 'Aproveitamento'], ['gamesBehind', 'JA', 'Jogos atrás do líder']],
  football: [['wins', 'V', 'Vitórias'], ['losses', 'D', 'Derrotas'], ['ties', 'E', 'Empates'], ['winPercent', '%', 'Aproveitamento'], ['pointDifferential', 'SP', 'Saldo de pontos']],
  racing: [['championshipPts', 'PTS', 'Pontos'], ['points', 'PTS', 'Pontos']],
};
const NOTES = { 'Knockout phase playoffs - seeded': 'Playoffs das oitavas (decide em casa)', 'Knockout phase playoffs - unseeded': 'Playoffs das oitavas', 'Qualifies for Sudamericana KO Playoffs': 'Playoffs da Sul-Americana', 'Advance to Round of 32': 'Classificados', 'Best 8 advance': 'Os 8 melhores avançam' };
export const hasTable = (lg) => !!COLS[lg.sport] && !['fifa.friendly', 'bra.copa_do_brazil'].includes(lg.code);
export function normalizeTable(d, lg) {
  const groups = (d.children?.length ? d.children : [d]).filter((c) => c.standings?.entries?.length).map((c) => {
    const rows = c.standings.entries.map((x) => {
      const v = Object.fromEntries((x.stats || []).map((s) => [s.name, s.displayValue])), who = x.team || x.athlete || {};
      return { id: x.team?.id, name: who.shortDisplayName || who.displayName || '', logo: x.team?.logos?.[0]?.href || x.athlete?.flag?.href || '', rank: +(v.rank || v.playoffSeed) || 0, note: NOTES[x.note?.description] || x.note?.description || '', v };
    }).sort((a, b) => a.rank - b.rank);
    const cols = COLS[lg.sport].filter(([k]) => rows.some((r) => String(r.v[k] ?? '').trim()));
    return { name: c.name || '', cols, rows: rows.map((r, i) => ({ ...r, rank: r.rank || i + 1, v: Object.fromEntries(cols.map(([k]) => [k, r.v[k] ?? ''])) })) };
  });
  const s = (d.children?.[0] || d).standings || {};
  return { season: s.seasonDisplayName || s.season || '', groups };
}
export async function leagueTable(lg) {
  try { return await cachedJson(`${ESPN}v2/sports/${lg.sport}/${lg.code}/standings?${LOC}`, { minutes: 15, key: 'tab:' + lg.code, pick: (d) => normalizeTable(d, lg) }) || { groups: [] }; } catch { return fromSnapshot((s) => s.tables[lg.code]); }
}

/* ---------- Notícias ---------- */
const NEWS = { bra: ['bra.1', 'bra.2'], libertadores: ['conmebol.libertadores', 'conmebol.sudamericana'], europa: ['uefa.champions', 'eng.1', 'esp.1'], selecoes: ['fifa.world'], outros: ['nba', 'nfl', 'f1', 'ufc'] };
export const NEWS_GROUPS = [['', 'Todas'], ['bra', 'Brasil'], ['libertadores', 'Libertadores e Sul-Americana'], ['europa', 'Europa'], ['selecoes', 'Seleções'], ['outros', 'Outros esportes']];
const newsItem = (a) => ({ id: String(a.id), title: a.headline || '', text: a.description || '', at: a.published || '', img: a.images?.[0]?.url || '', url: a.links?.web?.href || '' });
export const NEWS_CODES = [...new Set(Object.values(NEWS).flat())];
export const newsOf = (lg, q = '') => cachedJson(`${ESPN}site/v2/sports/${lg.sport}/${lg.code}/news?${LOC}&limit=10${q}`, { minutes: 15, key: 'news:' + lg.code + q, pick: (d) => (d.articles || []).filter((a) => !a.premium).map(newsItem).filter((a) => /^https:/.test(a.url)) }).then((l) => l || []);
export async function sportsNews(group = '') {
  const codes = group ? NEWS[group] : Object.values(NEWS).map((l) => l[0]).concat('eng.1', 'f1');
  const res = (await Promise.all(codes.map((c) => newsOf(leagueOf(c)).catch(() => null)))).filter(Boolean);
  const list = res.length ? res.flat() : await fromSnapshot((s) => codes.flatMap((c) => s.news[c] || []));
  return uniqId(list).sort((a, b) => b.at.localeCompare(a.at));
}

/* ---------- Página do jogo ---------- */
const STATS = { possessionPct: 'Posse de bola (%)', totalShots: 'Finalizações', shotsOnTarget: 'Finalizações no gol', wonCorners: 'Escanteios', foulsCommitted: 'Faltas', offsides: 'Impedimentos', yellowCards: 'Cartões amarelos', redCards: 'Cartões vermelhos', saves: 'Defesas do goleiro', totalPasses: 'Passes', totalTackles: 'Desarmes tentados',
  fieldGoalPct: 'Arremessos certos (%)', threePointFieldGoalPct: 'Cestas de 3 (%)', freeThrowPct: 'Lances livres (%)', totalRebounds: 'Rebotes', assists: 'Assistências', steals: 'Roubos de bola', blocks: 'Tocos', turnovers: 'Bolas perdidas',
  firstDowns: 'Primeiras descidas', totalYards: 'Jardas totais', netPassingYards: 'Jardas de passe', rushingYards: 'Jardas de corrida', possessionTime: 'Tempo de posse' };
const EVENT = { goal: '⚽', 'yellow-card': '🟨', 'red-card': '🟥', substitution: '🔁' };
export function normalizeGame(d, lg, id) {
  const comp = d.header?.competitions?.[0]; if (!comp) return null;
  const ev = normalizeEvent({ id, date: comp.date, name: '', competitions: [{ ...comp, venue: d.gameInfo?.venue, broadcasts: [], geoBroadcasts: [] }], status: comp.status, links: d.header.links }, lg);
  const by = (l, side) => (l || []).find((x) => x.team?.id === ev[side]?.id);
  const st = (side) => Object.fromEntries((by(d.boxscore?.teams, side)?.statistics || []).map((s) => [s.name, s.displayValue]));
  const h = st('home'), a = st('away');
  const squad = (side) => { const r = by(d.rosters, side); return r?.roster?.length ? { formation: r.formation || '', players: r.roster.map((p) => ({ n: p.jersey || '', name: p.athlete?.displayName || '', pos: p.position?.abbreviation || '', starter: !!p.starter })) } : null; };
  return {
    ...ev, leagueName: d.header.league?.name || '', broadcasts: [...new Set((lg.sport === 'soccer' ? d.broadcasts || [] : []).filter((b) => b.region !== 'us').map((b) => b.media?.shortName).filter(Boolean))],
    stats: ev.state === 'pre' ? [] : Object.entries(STATS).filter(([k]) => h[k] != null && a[k] != null).map(([k, label]) => ({ label, h: h[k], a: a[k] })),
    events: (d.keyEvents || []).filter((k) => k.text && !/^(kickoff|halftime|start-|end-)/.test(k.type?.type || '')).map((k) => ({ t: k.clock?.displayValue || '', icon: k.scoringPlay ? '⚽' : EVENT[k.type?.type] || '•', text: k.text, goal: !!k.scoringPlay })),
    squads: [squad('home'), squad('away')],
    form: ['home', 'away'].map((s) => (by(d.lastFiveGames, s)?.events || []).slice(-5).map((g) => ({ r: g.gameResult, score: g.score, vs: g.opponent?.displayName || '', at: g.gameDate }))),
  };
}
export async function gameDetails(lg, id, minutes = 1) {
  const g = await cachedJson(`${ESPN}site/v2/sports/${lg.sport}/${lg.code}/summary?event=${encodeURIComponent(id)}&${LOC}`, { minutes, key: `jogo:${lg.code}:${id}`, pick: (d) => normalizeGame(d, lg, id) });
  return g && { ...g, league: { ...lg, name: lg.name || g.leagueName } };
}

/* ---------- Página do clube ---------- */
const teamEvent = (e, lg) => { const l = leagueOf(e.league?.slug) || (e.league ? { ...lg, code: e.league.slug, name: e.league.name, official: '', other: true } : lg); return { ...normalizeEvent({ ...e, status: e.competitions?.[0]?.status }, l), league: l }; };
export async function teamInfo(lg, id) {
  const root = `${ESPN}site/v2/sports/${lg.sport}/${lg.sport === 'soccer' ? 'all' : lg.code}/teams/${encodeURIComponent(id)}/schedule?${LOC}`;
  const pick = (d) => ({ year: +d.requestedSeason?.year || 0, team: d.team && { name: d.team.displayName, logo: d.team.logo, color: d.team.color, summary: d.team.standingSummary || '', record: d.team.recordSummary || '', season: d.team.seasonSummary || '', url: d.team.clubhouse || '' }, events: (d.events || []).map((e) => teamEvent(e, lg)) });
  const get = (q) => cachedJson(root + q, { minutes: 30, key: `time:${lg.code}:${id}:${q}`, pick });
  const [next, past] = await Promise.all([lg.sport === 'soccer' ? get('&fixture=true').catch(() => null) : null, get('').catch(() => null)]);
  if (!next && !past) throw new Error('Fonte de esportes indisponível');
  let done = (past?.events || []).filter((e) => e.state === 'post');
  // Começo de ano: a temporada nova ainda não tem resultados, então mostra os da anterior
  const year = past?.year || next?.year;
  if (done.length < 3 && year) done = done.concat((await get('&season=' + (year - 1)).catch(() => null))?.events.filter((e) => e.state === 'post') || []);
  const all = [...(next?.events || []), ...(past?.events || [])].filter((e) => e.state !== 'post');
  return { team: next?.team || past?.team, next: uniqId(all).sort((a, b) => a.date.localeCompare(b.date)), done: uniqId(done).sort((a, b) => b.date.localeCompare(a.date)) };
}
export const teamNews = (lg, id) => newsOf(lg, '&team=' + encodeURIComponent(id));
export const teamSquad = (lg, id) => cachedJson(`${ESPN}site/v2/sports/${lg.sport}/${lg.code}/teams/${encodeURIComponent(id)}/roster?${LOC}`, { minutes: 1440, key: `elenco:${lg.code}:${id}`, pick: (d) => (d.athletes || []).flatMap((a) => a.items || [a]).map((a) => ({ n: a.jersey || '', name: a.displayName || '', pos: a.position?.displayName || '', age: a.age || '' })) }).then((l) => l || []);

/* ---------- Quem tem os direitos de transmissão no Brasil ---------- */
let rtP;
export const tvRights = () => (rtP ||= fetch('data/transmissoes.json').then((r) => r.json()).catch(() => ({ ligas: {} })));

/* ======================= Canais de TV ======================= */
let chP;
export const channels = () => (chP ||= fetch('data/channels.json').then((r) => r.json())).then((d) => (kids() ? { ...d, channels: [] } : d)); // TV ao vivo não tem classificação por programa
export async function brSchedule(date = todayBR()) {
  return tvmaze.get('schedule?country=BR&date=' + date, C.schedule, 2).catch(() => []);
}

/* ======================= Filmes que tocam no app: domínio público, licença livre e parceiros ======================= */
const download = (id, file) => `https://archive.org/download/${encodeURIComponent(id)}/${file.split('/').map(encodeURIComponent).join('/')}`;
// Texto da autorização de cada vídeo, conforme a licença que está na ficha do acervo
const CC_NAMES = { 'by': 'Atribuição', 'by-sa': 'Atribuição, mesma licença', 'by-nd': 'Atribuição, sem alterações' };
const authText = (info) => { const m = /licenses\/(by(?:-sa|-nd)?)\//.exec(info?.license || ''); return m ? `Licença livre Creative Commons (${CC_NAMES[m[1]]})` : 'Domínio público, conforme a ficha do acervo'; };
// Situação de cada vídeo no acervo (existe? quais qualidades e legendas?), conferida pelo robô scripts/check-sources.mjs
let scP;
const archiveFile = () => (scP ||= fetch('data/sources.json').then((r) => r.json()).then((d) => { registerFast(d.items || {}); return d; }).catch(() => ({})));
// Legendas do próprio projeto (data/legendas.json): somadas às do acervo, com as nossas primeiro
let lgP;
const ownSubs = () => (lgP ||= fetch('data/legendas.json').then((r) => r.json()).then((d) => d.items || {}).catch(() => ({})));
const archiveInfo = () => Promise.all([archiveFile(), ownSubs()]).then(([d, own]) => { const items = { ...d.items }; for (const id in own) if (items[id]) items[id] = { ...items[id], own: own[id] }; return items; });
const LANGS = { pt: 'Português', en: 'Inglês' };
export const archiveChecked = () => archiveFile().then((d) => d.updated || '');
/** Fonte para o player: a melhor qualidade primeiro e as outras como alternativa. Com economia de dados ligada, a menor primeiro. */
export function archiveSource(id, file, info) {
  const own = (info?.own || []).map((t) => ({ src: 'data/legendas/' + encodeURIComponent(t.file), lang: t.lang, label: LANGS[t.lang] + (t.auto ? (t.lang === 'pt' ? ' (tradução automática)' : ' (automática)') : '') }));
  // A automática do acervo só entra no idioma que ainda não tem legenda nossa
  const tracks = [...own, ...(info?.subs || []).filter((t) => !own.some((o) => o.lang === t.lang)).map((t) => ({ src: `https://archive.org/cors/${encodeURIComponent(id)}/${encodeURIComponent(t.file)}`, lang: t.lang, label: 'Inglês (automática)' }))];
  let list = (info?.versions || [{ file }]).map((v) => ({ src: download(id, v.file), quality: v.h || undefined, rate: v.s ? +(v.mb * 8.39 / v.s).toFixed(2) : undefined, tracks, auth: authText(info) }));
  // A estimativa de velocidade do navegador (downlink) erra com internet boa; se faltar velocidade, o player baixa a qualidade sozinho
  if (navigator.connection?.saveData) list = lightFirst(list);
  return { key: download(id, file), ...list[0], alternatives: list.slice(1) };
}
// Sem vídeo no acervo: a ficha continua, mas sem PLAY
const state = (off) => (off ? { avail: 'unknown', platform: 'Fora do ar' } : { avail: 'here', platform: 'Grátis no app' });
let clP;
export const classics = () => (clP ||= loadCatalog().then(() => Promise.all([fetch('data/classics.json').then((r) => r.json()), archiveInfo(), partnerFilms()]).then(([d, info, own]) => [...own, ...d.films.map((f) => classicItem(f, info[f.id]))])).catch(() => [])).then((l) => l.filter(kidsOk));
// Conteúdo próprio, licenciado ou de parceiros (data/parceiros.json). Fora do prazo ou da região da autorização, não aparece.
const partnerFilms = () => fetch('data/parceiros.json').then((r) => r.json()).then((d) => { setPartners(d.afiliados); return (d.titulos || []).filter(registerLicensed).map((t) => ({
  ...t, id: 'parceiro-' + t.id, archiveId: 'parceiro-' + t.id, kind: 'classic', year: String(t.year), poster: t.poster || '', avail: 'here', platform: 'Grátis no app', off: '',
  href: '#/classico/parceiro-' + encodeURIComponent(t.id), source: { src: t.src, format: t.format, tracks: t.tracks, auth: `${t.fonte.autorizacao} (${t.fonte.nome})` }, credit: t.fonte.nome })); }).catch(() => []);
/** O filme do catálogo é um dos que tocam no app? Compara título original e ano, para não confundir refilmagens. */
export async function playableHere(title, original, year) {
  const key = (t) => norm(t).replace(/[^a-z0-9]/g, '').replace(/^(the|a|an|o|os|as)(?=.{4})/, '');
  const names = new Set([title, original].map(key).filter(Boolean));
  return (await classics()).find((c) => c.source && Math.abs(+c.year - +year) <= 1 && (names.has(key(c.original)) || names.has(key(c.title)))) || null;
}
export function classicItem(f, info) {
  const off = info?.ok === false ? info.why : '', art = cat?.posters?.[f.id];
  return {
    ...f, id: 'classic-' + f.id, archiveId: f.id, kind: 'classic', title: f.title, year: String(f.year),
    poster: art ? tmdb.img(art[0]) : 'https://archive.org/services/img/' + encodeURIComponent(f.id), backdrop: art?.[1] ? tmdb.img(art[1], 'w1280') : '', ...state(off), off,
    // Classificação oficial (TMDB) quando existe; se não, a seleção infantil feita à mão em data/classics.json
    certBR: cat?.certs?.[f.id] || '', cert: cat?.certs?.[f.id] || (f.infantil ? 'L' : ''),
    credit: f.credito || '', fallback: 'https://archive.org/details/' + f.id,
    href: '#/classico/' + encodeURIComponent(f.id), src: download(f.id, f.file), source: off ? null : archiveSource(f.id, f.file, info),
  };
}
/* Seriados em domínio público: cada capítulo é um vídeo completo que toca no app */
let srP;
export const serials = () => (srP ||= Promise.all([fetch('data/serials.json').then((r) => r.json()), archiveInfo()]).then(([d, info]) => d.serials.map((s) => serialItem(s, info))).catch(() => [])).then((l) => l.filter(kidsOk));
export function serialItem(s, info = {}) {
  const episodes = s.episodes.map((e, i) => { const off = info[e.id]?.ok === false ? info[e.id].why : ''; return { ...e, n: i + 1, src: download(e.id, e.file), off, source: off ? null : archiveSource(e.id, e.file, info[e.id]) }; });
  return {
    ...s, id: 'serial-' + s.id, serialId: s.id, kind: 'serial', title: s.title, year: String(s.year), ...state(episodes.every((e) => e.off)),
    poster: 'https://archive.org/services/img/' + encodeURIComponent(s.poster), href: '#/seriado/' + encodeURIComponent(s.id),
    episodes,
  };
}
/* Trailers oficiais conferidos (canal oficial no YouTube), usados quando o TMDB não traz trailer */
let trP;
export const officialTrailer = async (...titles) => {
  const d = await (trP ||= fetch('data/trailers.json').then((r) => r.json()).catch(() => ({ titles: {} })));
  for (const t of titles) { const k = String(t || '').toLowerCase().trim(); if (d.titles[k]) return d.titles[k]; }
  return null;
};
export const CAZETV = 'UCZiYbVptd3PVPf4f6eR6UaQ';
// Canais que estão AO VIVO agora e podem tocar dentro do app (data/live.json, atualizado por um robô a cada 30 min)
let liveMap = {}, liveP = null, liveAt = 0;
export function liveNow() {
  if (!liveP || Date.now() - liveAt > 10 * 60e3) { liveAt = Date.now(); liveP = fetch('data/live.json', { cache: 'no-store' }).then((r) => r.json()).then((d) => (liveMap = Object.fromEntries(Object.entries(d.channels || {}).filter(([, v]) => v && v.video && v.embed !== false)))).catch(() => liveMap); }
  return liveP;
}
export const liveOk = (yt) => !!(yt && liveMap[yt]);
liveNow();
