// Fontes de dados autorizadas: TMDB (filmes/séries + onde assistir via JustWatch),
// TVmaze (séries, temporadas, episódios, elenco, grade de TV), ESPN (placares),
// Netflix Top 10 oficial (via arquivo gerado pelo processo automático).
import { CONFIG } from './config.js';
import { CERTS, cachedJson, fetchTimeout, rateLimited, getSetting, todayBR, ymdBR, yearOf, certAllowed, stripHtml } from './core.js';

const C = CONFIG.cacheMinutes;
const IMG = 'https://image.tmdb.org/t/p/';

/* ======================= TMDB ======================= */
export const tmdb = {
  key() { return (getSetting('tmdbKey') || '').trim(); },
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
export const loadCatalog = () => (catP ||= tmdb.key() ? Promise.resolve() : fetchTimeout('data/tmdb/index.json', {}, 8000).then((r) => { if (r.ok) cat = r.json(); }).catch(() => {}));
const norm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const catFile = (kind, id) => (/^\d+$/.test(id) ? cachedJson(`data/tmdb/${kind}/${id}.json`, { minutes: C.providers }) : Promise.resolve(null));
async function fromCatalog(path, params) {
  const [kind, id] = path.split('/');
  if ((kind === 'movie' || kind === 'tv') && /^\d+$/.test(id)) return catFile(kind, id);
  if (kind === 'find') { const tv = cat.tvByImdb?.[id]; return { tv_results: tv ? [{ id: tv }] : [] }; }
  if (path === 'search/movie' || path === 'search/multi') {
    const q = norm(params.query);
    if (!q) return { results: [] };
    const alias = cat.alias?.[q];
    const score = (m) => { const a = norm(m.title), b = norm(m.original_title); return m.id === alias ? 0 : a === q || b === q ? 1 : a.startsWith(q) || b.startsWith(q) ? 2 : a.includes(q) || b.includes(q) ? 3 : 9; };
    const results = Object.values(cat.movies).filter((m) => certAllowed(m.cert) && (!params.year || yearOf(m.release_date) === String(params.year)))
      .map((m) => [score(m), m]).filter(([s]) => s < 9).sort((a, b) => a[0] - b[0] || b[1].popularity - a[1].popularity)
      .slice(0, 40).map(([, m]) => ({ ...m, media_type: 'movie' }));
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
  return { items: list.slice((page - 1) * 40, page * 40).map((m) => movieItem(m, m.state === 'unknown' ? def.avail : m.state)), totalPages: Math.ceil(list.length / 40) || 1 };
}

const famMovie = () => ({
  include_adult: false,
  without_genres: CONFIG.blockedMovieGenres.join(','),
  certification_country: 'BR',
  certification: CERTS.slice(0, CERTS.indexOf(getSetting('maxCertification')) + 1).join('|'),
});
const okMovie = (m) => m && !m.adult && !(m.genre_ids || []).some((g) => CONFIG.blockedMovieGenres.includes(g));

export function movieItem(m, avail) {
  return {
    id: 'movie-' + m.id, tmdbId: m.id, kind: 'movie', title: m.title || m.name,
    poster: tmdb.img(m.poster_path), backdrop: tmdb.img(m.backdrop_path, 'w1280'),
    year: yearOf(m.release_date), date: m.release_date, rating: m.vote_average, overview: m.overview,
    avail, href: '#/filme/' + m.id, genres: m.genre_ids || [],
  };
}
export function tmdbTvItem(t, platform) {
  return {
    id: 'tmdbtv-' + t.id, tmdbId: t.id, kind: 'tv', title: t.name, poster: tmdb.img(t.poster_path),
    backdrop: tmdb.img(t.backdrop_path, 'w1280'), year: yearOf(t.first_air_date), rating: t.vote_average,
    overview: t.overview, platform, href: '#/serie/tmdbtv-' + t.id, genres: t.genre_ids || [],
  };
}

const days = (n) => ymdBR(n);
export const MOVIE_SHELVES = [
  { id: 'cinema', title: 'Em cartaz nos cinemas', avail: 'cinema', params: () => ({ region: 'BR', with_release_type: '3|2', 'release_date.gte': days(-42), 'release_date.lte': days(0), sort_by: 'popularity.desc' }) },
  { id: 'proximos', title: 'Próximos lançamentos', avail: 'soon', fam: false, params: () => ({ region: 'BR', with_release_type: '3|2', 'release_date.gte': days(1), 'release_date.lte': days(240), sort_by: 'popularity.desc' }) },
  { id: 'recentes', title: 'Lançamentos recentes para assistir em casa', params: () => ({ region: 'BR', with_release_type: '4|5|6', 'release_date.gte': days(-90), 'release_date.lte': days(0), sort_by: 'popularity.desc' }) },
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
    imdb: s.externals?.imdb,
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
  return (d?.results || []).map((t) => tmdbTvItem(t, platform));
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
    const r = d?.results?.[0];
    if (r) return kind === 'tv' ? tmdbTvItem(r, 'Netflix') : movieItem(r, 'sub');
  }
  if (kind === 'tv') {
    const s = await tvmaze.get('singlesearch/shows?q=' + encodeURIComponent(title), 7 * 1440).catch(() => null);
    if (s) return tvmItem(s);
  }
  return null;
}

/* ======================= Busca global ======================= */
export async function searchAll(q) {
  const jobs = [];
  if (tmdb.enabled()) jobs.push(tmdb.get('search/multi', { query: q, include_adult: false, region: 'BR' }, C.search).then((d) =>
    (d?.results || []).filter((r) => r.media_type === 'movie' ? okMovie(r) : r.media_type === 'tv').map((r) => (r.media_type === 'movie' ? movieItem(r) : tmdbTvItem(r)))).catch(() => []));
  jobs.push(tvmaze.get('search/shows?q=' + encodeURIComponent(q), C.search, 3).then((d) => (d || []).map((x) => x.show).filter(tvAllowed).map(tvmItem)).catch(() => []));
  const res = await Promise.all(jobs);
  return res.flat();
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
// A ESPN aceita um dia (AAAAMMDD) ou um mês inteiro (AAAAMM), não intervalos.
export async function leagueEvents(lg, from, to, minutes) {
  const base = `https://site.api.espn.com/apis/site/v2/sports/${lg.sport}/${lg.code}/scoreboard?limit=300&lang=pt&region=br&dates=`;
  const keys = (new Date(to) - new Date(from)) / 864e5 <= 1 ? [...new Set([from, to])].map(compact) : [...new Set([from.slice(0, 7), to.slice(0, 7)])].map((m) => m.replace('-', ''));
  const pages = await Promise.all(keys.map((k) => cachedJson(base + k, { minutes }).catch(() => null)));
  if (pages.every((d) => !d)) throw new Error('Fonte de esportes indisponível'); // não confundir falha com "sem jogos"
  const dayBR = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: CONFIG.timezone }).format(new Date(d));
  const seen = new Set();
  return pages.flatMap((d) => d?.events || [])
    .filter((e) => { const k = dayBR(e.date); if (seen.has(e.id) || k < from || k > to) return false; seen.add(e.id); return true; })
    .map((e) => normalizeEvent(e, lg)).filter(Boolean);
}
function normalizeEvent(e, lg) {
  const comp = e.competitions?.[0] || {};
  const cs = comp.competitors || [];
  const home = cs.find((c) => c.homeAway === 'home') || cs[0];
  const away = cs.find((c) => c.homeAway === 'away') || cs[1];
  const t = e.status?.type || comp.status?.type || {};
  const side = (c) => c && ({ name: c.team?.shortDisplayName || c.team?.displayName || c.athlete?.displayName || '', full: c.team?.displayName || c.athlete?.displayName || '', logo: c.team?.logo || c.team?.logos?.[0]?.href || c.athlete?.flag?.href || '', score: c.score ?? '' });
  const bc = [
    ...(comp.broadcasts || []).flatMap((b) => b.names || []),
    ...(comp.geoBroadcasts || []).map((g) => g.media?.shortName).filter(Boolean),
  ];
  return {
    id: lg.code + ':' + e.id, date: e.date, name: e.name, league: lg, state: t.state || 'pre',
    detail: t.shortDetail || t.detail || '', clock: e.status?.displayClock, completed: !!t.completed,
    home: side(home), away: side(away), multi: cs.length > 2 || !away, venue: comp.venue?.fullName || '',
    broadcasts: [...new Set(bc)], link: e.links?.[0]?.href || '',
  };
}

/* ======================= Canais de TV ======================= */
let chP;
export const channels = () => (chP ||= fetch('data/channels.json').then((r) => r.json()));
export async function brSchedule(date = todayBR()) {
  return tvmaze.get('schedule?country=BR&date=' + date, C.schedule, 2).catch(() => []);
}

/* ======================= Clássicos em domínio público (Internet Archive) ======================= */
const download = (id, file) => `https://archive.org/download/${encodeURIComponent(id)}/${encodeURIComponent(file)}`;
// Situação de cada vídeo no acervo (existe? quais qualidades e legendas?), conferida pelo robô scripts/check-sources.mjs
let scP;
const archiveInfo = () => (scP ||= fetch('data/sources.json').then((r) => r.json()).then((d) => d.items || {}).catch(() => ({})));
/** Fonte para o player: a melhor qualidade primeiro e as outras como alternativa. Em conexão lenta ou com economia de dados, a menor primeiro. */
export function archiveSource(id, file, info) {
  const tracks = (info?.subs || []).map((t) => ({ src: `https://archive.org/cors/${encodeURIComponent(id)}/${encodeURIComponent(t.file)}`, lang: t.lang, label: 'Inglês (automática)' }));
  const list = (info?.versions || [{ file }]).map((v) => ({ src: download(id, v.file), quality: v.h || undefined, tracks }));
  const net = navigator.connection;
  if (net?.saveData || (net?.downlink && net.downlink < 2)) list.reverse();
  return { key: download(id, file), ...list[0], alternatives: list.slice(1) };
}
// Sem vídeo no acervo: a ficha continua, mas sem PLAY
const state = (off) => (off ? { avail: 'unknown', platform: 'Fora do ar' } : { avail: 'here', platform: 'Grátis no app' });
let clP;
export const classics = () => (clP ||= Promise.all([fetch('data/classics.json').then((r) => r.json()), archiveInfo()]).then(([d, info]) => d.films.map((f) => classicItem(f, info[f.id]))).catch(() => []));
export function classicItem(f, info) {
  const off = info?.ok === false ? info.why : '';
  return {
    ...f, id: 'classic-' + f.id, archiveId: f.id, kind: 'classic', title: f.title, year: String(f.year),
    poster: 'https://archive.org/services/img/' + encodeURIComponent(f.id), ...state(off), off,
    href: '#/classico/' + encodeURIComponent(f.id), src: download(f.id, f.file), source: off ? null : archiveSource(f.id, f.file, info),
  };
}
/* Seriados em domínio público: cada capítulo é um vídeo completo que toca no app */
let srP;
export const serials = () => (srP ||= Promise.all([fetch('data/serials.json').then((r) => r.json()), archiveInfo()]).then(([d, info]) => d.serials.map((s) => serialItem(s, info))).catch(() => []));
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
