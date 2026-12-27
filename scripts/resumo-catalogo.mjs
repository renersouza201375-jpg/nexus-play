// Resumo do catálogo gerado (data/tmdb/): quantidades, tamanho e serviços sem conector próprio.
import fs from 'node:fs';
import { connectorOf, externalOptions } from '../js/conectores.js';
const dir = 'data/tmdb/', d = JSON.parse(fs.readFileSync(dir + 'index.json', 'utf8'));
const count = (l) => Object.entries(l.reduce((o, k) => ({ ...o, [k]: (o[k] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
const movies = Object.values(d.movies), tv = Object.values(d.tv);
console.log('Filmes:', movies.length, JSON.stringify(Object.fromEntries(count(movies.map((m) => m.state)))));
console.log('Séries:', tv.length, JSON.stringify(Object.fromEntries(count(tv.map((m) => m.state)))), 'ligadas ao TVmaze:', Object.keys(d.tvByImdb).length);
console.log('Prateleiras:', JSON.stringify(Object.fromEntries(Object.entries(d.shelves).map(([k, v]) => [k, v.length]))));
console.log('Cartazes dos filmes do app:', Object.keys(d.posters).length);
console.log('Classificação dos filmes do app:', JSON.stringify(d.certs || {}));
console.log('Índice:', Math.round(fs.statSync(dir + 'index.json').size / 1024), 'KB');
const pp = Object.values(JSON.parse(fs.readFileSync(dir + 'people.json', 'utf8')));
const find = (n) => { const x = pp.find((p) => p.n === n); return `${n}: ${x ? `${(x.a || []).length} filmes no elenco, ${(x.d || []).length} dirigidos, ${(x.s || []).length} séries` : 'não está no catálogo'}`; };
console.log('Pessoas:', pp.length, Math.round(fs.statSync(dir + 'people.json').size / 1024), 'KB |', ['Tom Hanks', 'Steven Spielberg', 'Christopher Nolan', 'Fernanda Montenegro', 'Wagner Moura', 'Selton Mello'].map(find).join('; '));
let total = 0; const names = [], how = {};
for (const k of ['movie', 'tv']) for (const f of fs.readdirSync(dir + k)) {
  const t = fs.readFileSync(dir + k + '/' + f, 'utf8'); total += t.length;
  const br = JSON.parse(t)['watch/providers'].results.BR || {};
  const m = JSON.parse(t); for (const o of externalOptions(m.title || m.name, br, { links: m.links, kind: k })) ((how[o.con || 'outros'] ||= {})[o.how] ||= []).push(o.url);
  names.push(...new Set(['free', 'ads', 'flatrate', 'rent', 'buy'].flatMap((x) => (br[x] || []).map((p) => p.provider_name))));
}
console.log('Fichas:', Math.round(total / 1048576), 'MB');
console.log('Como cada serviço abre:', Object.entries(how).map(([c, x]) => `${c} ${Object.entries(x).map(([h, l]) => `${h} ${l.length}`).join(' ')}`).join('; '));
console.log('Vingadores: Guerra Infinita:', fs.existsSync(dir + 'movie/299536.json') ? JSON.stringify(JSON.parse(fs.readFileSync(dir + 'movie/299536.json')).links) : 'fora do catálogo');
console.log('Serviços com conector:', count(names.filter(connectorOf)).map((x) => x.join(' ')).join(', '));
console.log('Sem conector (abrem pela página do título):', count(names.filter((n) => !connectorOf(n))).slice(0, 40).map((x) => x.join(' ')).join(', '));
console.log('Exemplos grátis:', movies.filter((m) => m.state === 'free').sort((a, b) => b.popularity - a.popularity).slice(0, 15).map((m) => m.title).join('; '));
console.log('Exemplos novos:', d.shelves.streaming.slice(0, 15).map((i) => d.movies[i].title).join('; '));
// Sugestões de "Para você" com o catálogo de verdade, pelo mesmo código do app
globalThis.fetch = async (f) => new Response(fs.readFileSync(String(f)));
const { loadCatalog, picksByGenre, similarTo } = await import('../js/sources.js');
await loadCatalog();
for (const [nome, w] of [['Comédia', { 35: 3 }], ['Ação e ficção', { 28: 3, 878: 3 }], ['Drama', { 18: 3 }], ['Documentário', { 99: 3 }]]) console.log(`Sugestões para ${nome}:`, (await picksByGenre(w)).slice(0, 12).map((x) => `${x.title} (${x.kind === 'tv' ? 'série' : 'filme'}, ${x.avail})`).join('; '));
const pop = d.shelves.populares[0];
console.log(`Semelhantes a ${d.movies[pop].title}:`, (await similarTo(String(pop))).slice(0, 8).map((x) => x.title).join('; '));
console.log('Séries com gênero:', tv.filter((t) => t.genre_ids?.length).length, 'de', tv.length);
