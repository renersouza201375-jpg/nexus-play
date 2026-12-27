// Resumo do catálogo gerado (data/tmdb/): quantidades, tamanho e serviços sem conector próprio.
import fs from 'node:fs';
import { connectorOf } from '../js/conectores.js';
const dir = 'data/tmdb/', d = JSON.parse(fs.readFileSync(dir + 'index.json', 'utf8'));
const count = (l) => Object.entries(l.reduce((o, k) => ({ ...o, [k]: (o[k] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
const movies = Object.values(d.movies), tv = Object.values(d.tv);
console.log('Filmes:', movies.length, JSON.stringify(Object.fromEntries(count(movies.map((m) => m.state)))));
console.log('Séries:', tv.length, JSON.stringify(Object.fromEntries(count(tv.map((m) => m.state)))), 'ligadas ao TVmaze:', Object.keys(d.tvByImdb).length);
console.log('Prateleiras:', JSON.stringify(Object.fromEntries(Object.entries(d.shelves).map(([k, v]) => [k, v.length]))));
console.log('Cartazes dos filmes do app:', Object.keys(d.posters).length);
console.log('Índice:', Math.round(fs.statSync(dir + 'index.json').size / 1024), 'KB');
let total = 0; const names = [];
for (const k of ['movie', 'tv']) for (const f of fs.readdirSync(dir + k)) {
  const t = fs.readFileSync(dir + k + '/' + f, 'utf8'); total += t.length;
  const br = JSON.parse(t)['watch/providers'].results.BR || {};
  names.push(...new Set(['free', 'ads', 'flatrate', 'rent', 'buy'].flatMap((x) => (br[x] || []).map((p) => p.provider_name))));
}
console.log('Fichas:', Math.round(total / 1048576), 'MB');
console.log('Serviços com conector:', count(names.filter(connectorOf)).map((x) => x.join(' ')).join(', '));
console.log('Sem conector (abrem pela página do título):', count(names.filter((n) => !connectorOf(n))).slice(0, 40).map((x) => x.join(' ')).join(', '));
console.log('Exemplos grátis:', movies.filter((m) => m.state === 'free').sort((a, b) => b.popularity - a.popularity).slice(0, 15).map((m) => m.title).join('; '));
console.log('Exemplos novos:', d.shelves.streaming.slice(0, 15).map((i) => d.movies[i].title).join('; '));
