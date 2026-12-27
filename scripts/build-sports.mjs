// Guarda uma cópia da agenda, das classificações e das notícias (data/sports/) durante a publicação do site.
// O app só usa esta cópia quando a ESPN não responde no aparelho da pessoa. Não precisa de chave.
import fs from 'node:fs';
const S = await import('../js/sources.js');
const { ymdBR } = await import('../js/core.js');

const leagues = S.LEAGUE_GROUPS.flatMap((g) => g.leagues);
const events = {}, tables = {}, news = {}; let failed = 0;
const queue = leagues.flatMap((lg) => [
  async () => { events[lg.code] = (await S.leagueEvents(lg, ymdBR(-4), ymdBR(10), 0)).map(({ league, ...e }) => e); },
  async () => { if (S.hasTable(lg)) tables[lg.code] = await S.leagueTable(lg); },
]);
queue.push(...S.NEWS_CODES.map((c) => async () => { news[c] = await S.newsOf(S.leagueOf(c)); }));
await Promise.all(Array.from({ length: 5 }, async () => { for (let f; (f = queue.shift());) await f().catch((e) => { failed++; if (failed < 4) console.warn(e.message); }); }));
if (Object.keys(events).length < leagues.length / 2) { console.log('::warning::A ESPN não respondeu para a maioria dos campeonatos: o site fica sem a cópia de segurança dos esportes.'); process.exit(0); }
fs.mkdirSync('data/sports', { recursive: true });
fs.writeFileSync('data/sports/index.json', JSON.stringify({ updated: new Date().toISOString(), source: 'ESPN', events, tables, news }));
console.log(`Esportes: ${Object.values(events).flat().length} jogos, ${Object.keys(tables).length} classificações, ${Object.values(news).flat().length} notícias, ${failed} falhas.`);
process.exit(0);
