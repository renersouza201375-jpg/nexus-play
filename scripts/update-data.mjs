// Processo automático de atualização de dados do Nexus Play.
// Roda no GitHub Actions (ver .github/workflows/update-data.yml) ou manualmente: node scripts/update-data.mjs
// 1) Netflix Top 10 Brasil (arquivo oficial publicado pela Netflix no Tudum)
// 2) Pré-cache das séries da curadoria (TVmaze), para o app abrir mais rápido e gastar menos chamadas
import fs from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = (f) => path.join(root, 'data', f);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function netflix() {
  const urls = ['https://www.netflix.com/tudum/top10/data/all-weeks-countries.tsv', 'https://top10.netflix.com/data/all-weeks-countries.tsv'];
  let text = '';
  for (const u of urls) {
    try { const r = await fetch(u, { headers: { 'user-agent': 'NexusPlay-data-updater' } }); if (r.ok) { text = await r.text(); break; } } catch {}
  }
  if (!text) { console.warn('Netflix Top 10: arquivo oficial indisponível; mantendo o arquivo atual.'); return; }
  const [head, ...lines] = text.trim().split('\n');
  const cols = head.split('\t');
  const idx = (n) => cols.indexOf(n);
  const rows = lines.map((l) => l.split('\t')).filter((c) => c[idx('country_iso2')] === 'BR');
  if (!rows.length) { console.warn('Netflix Top 10: sem linhas do Brasil.'); return; }
  const week = rows.map((c) => c[idx('week')]).sort().pop();
  const pick = (cat) => rows.filter((c) => c[idx('week')] === week && c[idx('category')] === cat)
    .map((c) => ({ rank: +c[idx('weekly_rank')], show_title: c[idx('show_title')], season_title: c[idx('season_title')] || '', weeks: +c[idx('cumulative_weeks_in_top_10')] || 0 }))
    .sort((a, b) => a.rank - b.rank);
  const data = { source: 'https://www.netflix.com/tudum/top10/brazil', week, updated: new Date().toISOString(), films: pick('Films'), tv: pick('TV') };
  await fs.writeFile(out('netflix-top10-br.json'), JSON.stringify(data, null, 2) + '\n');
  console.log(`Netflix Top 10 Brasil: semana ${week}, ${data.tv.length} séries e ${data.films.length} filmes.`);
}

async function seriesCache() {
  const seeds = JSON.parse(await fs.readFile(out('seeds.json'), 'utf8'));
  const titles = [...new Set(Object.values(seeds.series).flat())];
  let old = {};
  try { old = JSON.parse(await fs.readFile(out('series-cache.json'), 'utf8')).shows || {}; } catch {}
  const shows = {};
  let ok = 0;
  for (const t of titles) {
    try {
      const r = await fetch('https://api.tvmaze.com/singlesearch/shows?q=' + encodeURIComponent(t) + '&embed=nextepisode');
      if (r.ok) { shows[t] = await r.json(); ok++; }
      else console.warn('TVmaze sem resultado para', t, r.status);
    } catch (e) { console.warn('TVmaze falhou para', t, e.message); }
    if (!shows[t] && old[t]) shows[t] = old[t]; // a fonte falhou: mantém o último dado bom
    await sleep(600); // respeita o limite de 20 chamadas a cada 10 s
  }
  if (!ok) { console.warn('TVmaze não respondeu; mantendo o arquivo atual.'); return; }
  await fs.writeFile(out('series-cache.json'), JSON.stringify({ updated: new Date().toISOString(), source: 'TVmaze', shows }) + '\n');
  console.log(`Séries da curadoria: ${ok}/${titles.length} atualizadas.`);
}

await netflix();
await seriesCache();
