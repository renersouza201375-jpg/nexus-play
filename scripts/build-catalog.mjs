// Monta o catálogo de filmes (data/tmdb/) durante a publicação do site, usando a chave do TMDB
// guardada no segredo TMDB_KEY do GitHub. O site publica só os dados: a chave nunca chega ao navegador.
// Uso: TMDB_KEY=... node scripts/build-catalog.mjs
// Reaproveita as mesmas consultas e regras do app (js/sources.js), para os dois nunca divergirem.
import fs from 'node:fs/promises';
import path from 'node:path';

const key = (process.env.TMDB_KEY || '').trim();
if (!key) { console.log('::warning::Segredo TMDB_KEY não cadastrado: o catálogo de filmes fica desativado no site.'); process.exit(0); }
if (!/^[\w.-]+$/.test(key)) { console.error('TMDB_KEY com caracteres inesperados.'); process.exit(1); }

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.join(root, 'data', 'tmdb');
const readJson = async (f) => JSON.parse(await fs.readFile(path.join(root, 'data', f), 'utf8'));

const { CONFIG } = await import('../js/config.js');
const { COUNTRIES, connectorsIn } = await import('../js/conectores.js');
CONFIG.tmdbKey = key;
const S = await import('../js/sources.js');
const { directIds, checkLinks } = await import('./links-diretos.mjs');
const { tmdb, MOVIE_SHELVES, movieDetails, movieAvailability } = S;

// Executa em paralelo, sem passar do limite de chamadas do TMDB
async function pool(items, n, fn) {
  const q = [...items]; let failed = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (q.length) { const it = q.shift(); try { await fn(it).catch(() => new Promise((r) => setTimeout(r, 2500)).then(() => fn(it))); } catch (e) { failed++; if (failed <= 5) console.warn('Falhou:', JSON.stringify(it), String(e.message).replaceAll(key, '***')); } } }));
  return failed;
}

// A chave precisa funcionar: melhor manter o catálogo anterior do que publicar um vazio
try { await tmdb.get('configuration', {}, 0); } catch (e) {
  console.log(`::warning::O TMDB recusou a chave ou está fora do ar (${String(e.message).replaceAll(key, '***')}). O catálogo anterior foi mantido.`); process.exit(0);
}

const limits = { padrao: CONFIG.maxCertification, adulto: '18' };
const shelves = {};
for (const def of MOVIE_SHELVES) {
  const ids = new Set();
  // 3 páginas da curadoria padrão e 1 para perfis que liberam até 18 anos (o app filtra por perfil)
  for (const [cert, pages] of [[limits.padrao, 3], [limits.adulto, 1]]) {
    CONFIG.maxCertification = cert;
    for (let page = 1; page <= pages; page++) {
      try { const r = await S.movieShelf(def, { page }); r.items.forEach((m) => ids.add(m.tmdbId)); if (page >= r.totalPages) break; }
      catch (e) { console.warn('Prateleira', def.id, 'página', page, String(e.message).replaceAll(key, '***')); }
    }
  }
  CONFIG.maxCertification = limits.padrao;
  shelves[def.id] = [...ids];
}

// Amplia o catálogo com o que cada serviço oferece no Brasil: é o que a pesquisa universal consulta
const SERVICES = { Netflix: '8', 'Prime Video': '119', 'Disney+': '337', 'HBO Max': '1899', 'Paramount+': '531', Globoplay: '307', 'Apple TV+': '350', 'Claro tv+': '484' };
const extra = new Set(), tvIds = new Set();
const onService = (id) => ({ watch_region: 'BR', with_watch_providers: id, with_watch_monetization_types: 'flatrate', sort_by: 'popularity.desc' });
const pages = [];
for (const id of Object.values(SERVICES)) for (let p = 1; p <= 6; p++) pages.push({ id, p });
for (let p = 1; p <= 10; p++) pages.push({ free: true, p });
// Locadora: os mais procurados e os mais recentes que uma loja oficial aluga
for (let p = 1; p <= 15; p++) pages.push({ rent: 'populares', p });
for (let p = 1; p <= 8; p++) pages.push({ rent: 'novidades', p });
const lost = await pool(pages, 8, async ({ id, free, rent, p }) => {
  const params = rent ? S.rentParams({ sort: rent }) : free ? { watch_region: 'BR', with_watch_monetization_types: 'free|ads', sort_by: 'popularity.desc' } : onService(id);
  for (const m of (await S.movieShelf({ params: () => params }, { page: p })).items) extra.add(m.tmdbId);
  if (p <= 4 && !rent) for (const t of await S.tmdbTvDiscover({ ...params, without_genres: '10763,10764,10767', page: p })) tvIds.add(t.tmdbId);
});
if (lost) console.warn(lost, 'páginas dos serviços falharam');

// Destaques e filmes do Top 10 da Netflix (o ranking vem com o título em inglês)
const alias = {}, hero = new Set();
for (const m of await S.featuredMovies()) { extra.add(m.tmdbId); hero.add(m.tmdbId); }
const top = await readJson('netflix-top10-br.json').catch(() => ({ films: [] }));
for (const f of top.films || []) {
  const it = await S.matchTitle(f.show_title, 'movie').catch(() => null);
  if (it) { extra.add(it.tmdbId); alias[f.show_title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()] = it.tmdbId; }
}

// Cartazes dos filmes que tocam no app: a miniatura do acervo costuma ser só a tela de abertura.
// E a classificação brasileira deles, quando o TMDB tem: só com título original igual, para não herdar a de outro filme.
const posters = {}, certs = {}, same = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
await pool((await readJson('classics.json')).films, 8, async (f) => {
  const d = await tmdb.get('search/movie', { query: f.original, include_adult: false });
  const near = (d?.results || []).filter((r) => Math.abs(+(r.release_date || '').slice(0, 4) - f.year) <= 1), m = near.find((r) => r.poster_path);
  if (m) posters[f.id] = [m.poster_path, m.backdrop_path || ''];
  const exact = near.find((r) => [r.original_title, r.title].some((t) => same(t) === same(f.original)));
  const cert = exact && movieAvailability(await S.movieCore(exact.id)).cert;
  if (cert) certs[f.id] = cert;
});

await fs.rm(out + '.novo', { recursive: true, force: true });
await fs.mkdir(path.join(out + '.novo', 'movie'), { recursive: true });
await fs.mkdir(path.join(out + '.novo', 'tv'), { recursive: true });
const write = (f, d) => fs.writeFile(path.join(out + '.novo', f), JSON.stringify(d));

const slim = (m) => ({ id: m.id, title: m.title, original_title: m.original_title, poster_path: m.poster_path, backdrop_path: m.backdrop_path, release_date: m.release_date, vote_average: m.vote_average, popularity: m.popularity });
// Brasil completo; nos outros países, só o nome dos serviços
const regions = (x) => {
  const r = x?.results || {}, out = r.BR ? { BR: r.BR } : {};
  for (const c of COUNTRIES) for (const k of ['free', 'ads', 'flatrate']) if (r[c]?.[k]) (out[c] ||= {})[k] = r[c][k].map(({ provider_name }) => ({ provider_name }));
  return { results: out };
};
const offersOf = (wp) => [...(wp.free?.length || wp.ads?.length ? ['free'] : []), ...(wp.flatrate?.length ? ['sub'] : []), ...(wp.rent?.length || wp.buy?.length ? ['rent'] : [])];
const videos = (v) => ({ results: (v?.results || []).filter((x) => x.site === 'YouTube' && /Trailer|Teaser/.test(x.type) && x.official !== false).slice(0, 6).map(({ site, type, key: k, iso_639_1, name }) => ({ site, type, key: k, iso_639_1, name })) });
const cast = (c) => ({ cast: (c?.cast || []).slice(0, 18).map(({ name, character, profile_path }) => ({ name, character, profile_path })) });

// Pessoas: elenco principal e direção, para a pesquisa por ator e diretor (data/tmdb/people.json)
const people = new Map(); // id -> { n: nome, p: foto, a: filmes no elenco, d: filmes dirigidos, s: séries no elenco, c: séries criadas }
const credit = (p, k, id, main = true) => {
  if (!p?.id || !p.name) return;
  const x = people.get(p.id) || { n: p.name, p: p.profile_path || '', main: false, a: [], d: [], s: [], c: [] };
  if (!x[k].includes(id)) x[k].push(id); x.main ||= main; x.p ||= p.profile_path || ''; people.set(p.id, x);
};
const directors = (m) => (m.credits?.crew || []).filter((c) => c.job === 'Director').map(({ id, name, profile_path }) => ({ id, name, profile_path }));

const all = new Set([...Object.values(shelves).flat(), ...extra]);
const movies = {}, full = new Map();
const failed = await pool(all, 12, async (id) => {
  const m = await movieDetails(id);
  if (!m || S.porn(m)) return;
  const a = movieAvailability(m), wp = a.providers;
  full.set(id, m);
  movies[id] = {
    ...slim(m), ...(hero.has(id) ? { overview: (m.overview || '').slice(0, 300) } : {}), genre_ids: (m.genres || []).map((g) => g.id), cert: a.cert, state: a.state,
    offers: offersOf(wp), rent: connectorsIn(wp, ['rent']).filter((id) => S.RENT_STORES.includes(id)),
  };
});
if (Object.keys(movies).length < all.size / 2 || !all.size) { console.log('::warning::Metade ou mais dos filmes falhou; o catálogo anterior foi mantido.'); process.exit(0); }
for (const [id, m] of full) {
  (m.credits?.cast || []).slice(0, 18).forEach((c, i) => credit(c, 'a', id, i < 6)); directors(m).forEach((c) => credit(c, 'd', id));
  await write(`movie/${id}.json`, {
    ...slim(m), overview: m.overview, runtime: m.runtime, genres: m.genres, videos: videos(m.videos), credits: { ...cast(m.credits), crew: directors(m).map((c) => ({ ...c, job: 'Director' })) },
    release_dates: { results: (m.release_dates?.results || []).filter((r) => r.iso_3166_1 === 'BR') }, 'watch/providers': regions(m['watch/providers']),
    // só semelhantes que também estão no catálogo, para nenhum card abrir uma ficha vazia
    similar: { results: (m.similar?.results || []).filter((x) => movies[x.id]).slice(0, 16).map((x) => ({ ...slim(x), genre_ids: x.genre_ids })) },
  });
}

// Séries da curadoria e dos serviços: sinopse em português, classificação, trailer e onde assistir (completa os dados do TVmaze)
const tvByImdb = {}, tv = {};
async function saveTv(t, imdb) {
  if (t && imdb && tv[t.id]) tvByImdb[imdb] = t.id;
  if (!t || tv[t.id] || S.porn(t) || (t.genres || []).some((g) => CONFIG.blockedTvGenres.includes(g.name))) return;
  const offers = offersOf(t['watch/providers']?.results?.BR || {});
  tv[t.id] = { id: t.id, name: t.name, original_name: t.original_name, poster_path: t.poster_path, first_air_date: t.first_air_date, popularity: t.popularity, vote_average: t.vote_average, genre_ids: (t.genres || []).map((g) => g.id), cert: S.tvCert(t), offers, state: offers[0] || 'unknown' };
  if (imdb) tvByImdb[imdb] = t.id;
  (t.credits?.cast || []).slice(0, 18).forEach((c, i) => credit(c, 's', t.id, i < 6)); (t.created_by || []).forEach((c) => credit(c, 'c', t.id));
  await write(`tv/${t.id}.json`, {
    id: t.id, imdb, name: t.name, overview: t.overview, poster_path: t.poster_path, backdrop_path: t.backdrop_path, first_air_date: t.first_air_date,
    content_ratings: { results: (t.content_ratings?.results || []).filter((r) => r.iso_3166_1 === 'BR') }, 'watch/providers': regions(t['watch/providers']), videos: videos(t.videos),
    genres: t.genres, in_production: t.in_production, networks: t.networks?.slice(0, 1), homepage: t.homepage, credits: cast(t.credits),
    seasons: [], // episódios vêm do TVmaze
  });
}
const cached = await readJson('series-cache.json').catch(() => ({ shows: {} }));
await pool(Object.values(cached.shows || {}).filter((s) => s?.externals?.imdb), 4, async (s) => {
  await saveTv(await S.tmdbTvFromTvm(s), s.externals.imdb);
});
const failedTv = await pool(tvIds, 12, async (id) => { if (!tv[id]) { const t = await S.tmdbTvDetails(id); await saveTv(t, t?.external_ids?.imdb_id); } });

// Página do próprio título em cada serviço que o oferece no Brasil. Se o Wikidata não responder, o botão volta a abrir a busca.
const knownLinks = await readJson('tmdb/links.json').catch(() => ({})), codes = [];
for (const [kind, ids] of [['movie', Object.keys(movies)], ['tv', Object.keys(tv)]]) {
  const { links } = await directIds(kind, ids);
  for (const [id, byCon] of Object.entries(links)) {
    const file = JSON.parse(await fs.readFile(path.join(out + '.novo', kind, id + '.json'), 'utf8').catch(() => '{}'));
    for (const con of connectorsIn(file['watch/providers']?.results?.BR)) if (byCon[con]) codes.push({ id, kind, con, code: byCon[con] });
  }
}
const { good, checked } = await checkLinks(codes, knownLinks), withLinks = {};
for (const l of good) (withLinks[`${l.kind}/${l.id}`] ||= {})[l.con] = l.code;
for (const [f, links] of Object.entries(withLinks)) {
  const file = path.join(out + '.novo', f + '.json');
  await fs.writeFile(file, JSON.stringify({ ...JSON.parse(await fs.readFile(file, 'utf8')), links }));
}
await write('links.json', checked);
console.log(`Páginas diretas nos serviços: ${good.length} de ${codes.length} abrem.`);

for (const k of Object.keys(shelves)) shelves[k] = shelves[k].filter((id) => movies[id]);
await write('index.json', { updated: new Date().toISOString(), source: 'TMDB', shelves, movies, tv, posters, certs, alias, tvByImdb });
// Fica quem tem papel principal ou aparece em mais de um título: figurantes só aumentariam o arquivo
const kept = [...people].filter(([, x]) => x.main || x.a.length + x.d.length + x.s.length + x.c.length > 1)
  .map(([id, { main, ...x }]) => [id, Object.fromEntries(Object.entries(x).filter(([, v]) => v.length))]);
await write('people.json', Object.fromEntries(kept));
await fs.rm(out, { recursive: true, force: true });
await fs.rename(out + '.novo', out);
console.log(`Catálogo pronto: ${Object.keys(movies).length} filmes, ${Object.keys(tv).length} séries, ${kept.length} pessoas, ${failed + failedTv} falhas.`);
process.exit(0);
