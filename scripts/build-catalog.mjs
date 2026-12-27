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
CONFIG.tmdbKey = key;
const S = await import('../js/sources.js');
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

const certs = { padrao: CONFIG.maxCertification, adulto: '18' };
const shelves = {};
for (const def of MOVIE_SHELVES) {
  const ids = new Set();
  // 3 páginas da curadoria padrão e 1 para perfis que liberam até 18 anos (o app filtra por perfil)
  for (const [cert, pages] of [[certs.padrao, 3], [certs.adulto, 1]]) {
    CONFIG.maxCertification = cert;
    for (let page = 1; page <= pages; page++) {
      try { const r = await S.movieShelf(def, { page }); r.items.forEach((m) => ids.add(m.tmdbId)); if (page >= r.totalPages) break; }
      catch (e) { console.warn('Prateleira', def.id, 'página', page, String(e.message).replaceAll(key, '***')); }
    }
  }
  CONFIG.maxCertification = certs.padrao;
  shelves[def.id] = [...ids];
}

// Destaques e filmes do Top 10 da Netflix (o ranking vem com o título em inglês)
const alias = {}, extra = new Set();
for (const m of await S.featuredMovies()) extra.add(m.tmdbId);
const top = await readJson('netflix-top10-br.json').catch(() => ({ films: [] }));
for (const f of top.films || []) {
  const it = await S.matchTitle(f.show_title, 'movie').catch(() => null);
  if (it) { extra.add(it.tmdbId); alias[f.show_title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()] = it.tmdbId; }
}

await fs.rm(out + '.novo', { recursive: true, force: true });
await fs.mkdir(path.join(out + '.novo', 'movie'), { recursive: true });
await fs.mkdir(path.join(out + '.novo', 'tv'), { recursive: true });
const write = (f, d) => fs.writeFile(path.join(out + '.novo', f), JSON.stringify(d));

const slim = (m) => ({ id: m.id, title: m.title, original_title: m.original_title, poster_path: m.poster_path, backdrop_path: m.backdrop_path, release_date: m.release_date, vote_average: m.vote_average, popularity: m.popularity });
const onlyBR = (x) => (x?.results?.BR ? { results: { BR: x.results.BR } } : { results: {} });
const videos = (v) => ({ results: (v?.results || []).filter((x) => x.site === 'YouTube' && /Trailer|Teaser/.test(x.type) && x.official !== false).slice(0, 6).map(({ site, type, key: k, iso_639_1, name }) => ({ site, type, key: k, iso_639_1, name })) });
const cast = (c) => ({ cast: (c?.cast || []).slice(0, 18).map(({ name, character, profile_path }) => ({ name, character, profile_path })) });

const all = new Set([...Object.values(shelves).flat(), ...extra]);
const movies = {}, full = new Map();
const failed = await pool(all, 6, async (id) => {
  const m = await movieDetails(id);
  if (!m || m.adult) return;
  const a = movieAvailability(m), wp = a.providers;
  full.set(id, m);
  movies[id] = {
    ...slim(m), overview: (m.overview || '').slice(0, 300), genre_ids: (m.genres || []).map((g) => g.id), cert: a.cert, state: a.state,
    offers: [...(wp.free?.length || wp.ads?.length ? ['free'] : []), ...(wp.flatrate?.length ? ['sub'] : []), ...(wp.rent?.length || wp.buy?.length ? ['rent'] : [])],
  };
});
if (Object.keys(movies).length < all.size / 2 || !all.size) { console.log('::warning::Metade ou mais dos filmes falhou; o catálogo anterior foi mantido.'); process.exit(0); }
for (const [id, m] of full) {
  await write(`movie/${id}.json`, {
    ...slim(m), overview: m.overview, runtime: m.runtime, genres: m.genres, videos: videos(m.videos), credits: cast(m.credits),
    release_dates: { results: (m.release_dates?.results || []).filter((r) => r.iso_3166_1 === 'BR') }, 'watch/providers': onlyBR(m['watch/providers']),
    // só semelhantes que também estão no catálogo, para nenhum card abrir uma ficha vazia
    similar: { results: (m.similar?.results || []).filter((x) => movies[x.id]).slice(0, 16).map((x) => ({ ...slim(x), genre_ids: x.genre_ids })) },
  });
}

// Séries da curadoria: sinopse em português, classificação, trailer e onde assistir (completa os dados do TVmaze)
const tvByImdb = {};
const cached = await readJson('series-cache.json').catch(() => ({ shows: {} }));
await pool(Object.values(cached.shows || {}).filter((s) => s?.externals?.imdb), 4, async (s) => {
  const t = await S.tmdbTvFromTvm(s);
  if (!t) return;
  tvByImdb[s.externals.imdb] = t.id;
  await write(`tv/${t.id}.json`, {
    id: t.id, name: t.name, overview: t.overview, poster_path: t.poster_path, backdrop_path: t.backdrop_path, first_air_date: t.first_air_date,
    content_ratings: { results: (t.content_ratings?.results || []).filter((r) => r.iso_3166_1 === 'BR') }, 'watch/providers': onlyBR(t['watch/providers']), videos: videos(t.videos),
    genres: t.genres, in_production: t.in_production, networks: t.networks?.slice(0, 1), homepage: t.homepage, credits: cast(t.credits),
    seasons: [], // episódios vêm do TVmaze
  });
});

for (const k of Object.keys(shelves)) shelves[k] = shelves[k].filter((id) => movies[id]);
await write('index.json', { updated: new Date().toISOString(), source: 'TMDB', shelves, movies, alias, tvByImdb });
await fs.rm(out, { recursive: true, force: true });
await fs.rename(out + '.novo', out);
console.log(`Catálogo pronto: ${Object.keys(movies).length} filmes, ${Object.keys(tvByImdb).length} séries, ${failed} falhas.`);
process.exit(0);
