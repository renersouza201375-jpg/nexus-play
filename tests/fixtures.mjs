// Respostas simuladas SOMENTE para testes automatizados (o app real consulta as APIs).
const img = (w, h, c) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${c}"/></svg>`);
const movie = (id, title, extra = {}) => ({ id, title, original_title: title, poster_path: `/p${id}.jpg`, backdrop_path: `/b${id}.jpg`, release_date: '2026-12-18', vote_average: 7.5, overview: `Sinopse de teste de ${title}.`, genre_ids: [12, 878], adult: false, ...extra });
const show = (id, name, extra = {}) => ({ id, name, premiered: '2012-10-10', status: 'Running', type: 'Scripted', genres: ['Drama', 'Crime'], rating: { average: 8 }, weight: 90, image: { medium: `https://static.tvmaze.com/m${id}.jpg`, original: `https://static.tvmaze.com/o${id}.jpg` }, network: { name: 'NBC' }, webChannel: null, summary: `<p>Resumo de ${name}.</p>`, officialSite: 'https://example.org/' + id, externals: { imdb: 'tt' + id }, averageRuntime: 43, ...extra });

const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

export function handler(url) {
  const u = new URL(url);
  const p = u.pathname;
  if (/image\.tmdb\.org|static\.tvmaze\.com|espncdn|youtube|ytimg/.test(u.host) && !p.includes('iframe_api')) return { body: img(300, 450, '#3a2f12'), type: 'image/svg+xml' };
  if (u.host === 'api.themoviedb.org') {
    if (p.includes('/configuration')) return { json: { images: {} } };
    if (p.includes('/discover/movie')) { const pg = +u.searchParams.get('page') || 1; return { json: { total_pages: 3, results: Array.from({ length: 12 }, (_, i) => movie(1000 + pg * 100 + i + (u.searchParams.get('with_genres') || 0) * 7 % 50, `Filme ${u.searchParams.get('with_genres') || ''} ${pg}-${i}`)) } }; }
    if (p.includes('/search/movie')) { const q = u.searchParams.get('query'); return { json: { results: [movie(q.length * 11, q.includes('Avengers') ? 'Vingadores: Doutor Destino' : q.includes('Dune') ? 'Duna: Parte Três' : q)] } }; }
    if (p.includes('/search/multi')) return { json: { results: [{ ...movie(77, 'Resultado ' + u.searchParams.get('query')), media_type: 'movie' }] } };
    // Três situações do botão principal: toca aqui (Sintel), grátis num serviço oficial, só assinatura por canal
    const special = { 45745: ['Sintel', '2010-09-27', {}], 9001: ['Grátis Oficial', '2020-01-01', { ads: [{ provider_name: 'Mercado Play' }], flatrate: [{ provider_name: 'Netflix' }, { provider_name: 'Netflix Standard with Ads' }] }], 9002: ['Só Canal', '2021-01-01', { flatrate: [{ provider_name: 'HBO Max Amazon Channel' }] }],
      299536: ['Vingadores: Guerra Infinita', '2018-04-25', { flatrate: [{ provider_name: 'Disney Plus' }, { provider_name: 'Paramount Plus' }, { provider_name: 'Claro tv+' }] }, { disney: 'entity-9a136e06-852a-41bf-b71d-fa061cb43225' }],
      9003: ['Código Estranho', '2020-01-01', { flatrate: [{ provider_name: 'Disney Plus' }] }, { disney: '//site-falso.com/x' }] }[p.split('/').pop()];
    if (special && p.includes('/movie/')) return { json: { ...movie(+p.split('/').pop(), special[0], { release_date: special[1] }), genres: [], links: special[3], 'watch/providers': { results: { BR: { link: 'https://www.themoviedb.org/x', ...special[2] }, US: { flatrate: [{ provider_name: 'Hulu' }] } } }, videos: { results: [{ site: 'YouTube', type: 'Trailer', key: 'abc123', iso_639_1: 'pt' }] } } };
    if (/\/movie\/\d+$/.test(p)) { const id = +p.split('/').pop(); return { json: { ...movie(id, 'Filme ' + id), runtime: 128, genres: [{ id: 12, name: 'Aventura' }], 'watch/providers': { results: { BR: { ...(id % 3 === 0 ? { link: 'https://www.themoviedb.org/movie/' + id + '/watch', flatrate: [{ provider_name: 'Disney Plus', logo_path: '/d.jpg' }] } : {}), ...(id % 5 === 2 ? { rent: [{ provider_name: 'Apple TV Store' }, ...(id % 2 ? [{ provider_name: 'Amazon Video' }] : [])] } : {}), ...(id % 5 === 3 ? { buy: [{ provider_name: 'Apple TV Store' }] } : {}) } } }, release_dates: { results: [{ iso_3166_1: 'BR', release_dates: [{ type: 3, release_date: '2026-12-17T00:00:00.000Z', certification: '12' }] }] }, videos: { results: [{ site: 'YouTube', type: 'Trailer', key: 'abc123', iso_639_1: 'pt' }] }, credits: { cast: [{ id: 71, name: 'Ator Teste', character: 'Herói', profile_path: '/a.jpg' }, ...(id % 2 ? [{ id: 73, name: 'José Ávila', character: 'Vilão' }] : [])], crew: [{ id: 72, name: 'Diretora Teste', job: 'Director' }, { id: 74, name: 'Pessoa do Som', job: 'Sound' }] }, similar: { results: [movie(id + 1, 'Semelhante')] } } }; }
    if (p.includes('/discover/tv') || p.includes('/trending/tv') || p.includes('/tv/on_the_air')) return { json: { results: Array.from({ length: 8 }, (_, i) => ({ id: 500 + i, name: 'Série TMDB ' + i, poster_path: '/s.jpg', first_air_date: '2024-01-01', genre_ids: [18] })) } };
    if (p.includes('/find/')) return { json: { tv_results: [] } };
    return { json: { results: [] } };
  }
  if (u.host === 'api.tvmaze.com') {
    if (p.includes('singlesearch')) { const q = u.searchParams.get('q'); let h = 0; for (const c of q) h = (h * 31 + c.charCodeAt(0)) % 90000; return { json: show(h + 10, q, { genres: /Med|Anatomy|Doctor|Amsterdam|Resident|Midwife/.test(q) ? ['Drama', 'Medical'] : /Chosen|Crown|Downton|Prairie/.test(q) ? ['Drama', 'History'] : ['Drama', 'Crime'], webChannel: /Anne|Lost in Space|Stranger|Lupin/.test(q) ? { name: 'Netflix' } : /Loki|Hawkeye|Mandalorian/.test(q) ? { name: 'Disney+' } : null }) }; }
    if (p.startsWith('/schedule')) return { json: Array.from({ length: 6 }, (_, i) => ({ season: 2, number: i === 0 ? 1 : 3, name: 'Ep', airstamp: new Date(Date.now() - 3600e3 + i * 1800e3).toISOString(), show: show(900 + i, 'Série do Dia ' + i, { network: { name: u.searchParams.get('country') === 'BR' ? 'TV Globo' : 'CBS' } }) })) };
    if (p.startsWith('/search/shows')) return { json: [{ show: show(42, 'Busca ' + u.searchParams.get('q')) }] };
    if (/\/shows\/\d+$/.test(p)) { const id = +p.split('/').pop(); return { json: { ...show(id, 'Série ' + id), _embedded: { previousepisode: { season: 2, number: 1, name: 'Saiu', airdate: day(-2) }, nextepisode: { season: 2, number: 2, name: 'Vem', airdate: day(5) }, seasons: [{ id: 1, number: 1, episodeOrder: 3, premiereDate: '2012-10-10' }, { id: 2, number: 2, episodeOrder: 2, premiereDate: '2013-10-10' }], cast: [{ person: { name: 'Pessoa Elenco', image: null }, character: { name: 'Papel' } }] } } }; }
    if (/\/seasons\/\d+\/episodes/.test(p)) return { json: [1, 2, 3].map((n) => ({ number: n, name: 'Episódio ' + n, airdate: '2013-10-1' + n, runtime: 43, summary: '<p>Resumo.</p>', image: null })) };
  }
  if (u.host === 'site.api.espn.com') {
    const code = p.includes('/v2/sports/') && !p.includes('/site/') ? p.split('/')[5] : p.split('/')[6];
    const now = Date.now();
    const ev = (i, state, off) => ({ id: code + i, date: new Date(now + off).toISOString(), name: `Time A${i} x Time B${i}`, status: { type: { state, shortDetail: state === 'in' ? "67'" : state === 'post' ? 'FT' : '', completed: state === 'post' } }, competitions: [{ competitors: [{ homeAway: 'home', score: '2', team: { id: '1' + i, shortDisplayName: 'Time A' + i, displayName: 'Time A' + i, logo: 'https://a.espncdn.com/l.png' } }, { homeAway: 'away', score: '1', team: { id: '2' + i, shortDisplayName: 'Time B' + i, displayName: 'Time B' + i, logo: 'https://a.espncdn.com/l.png' } }], broadcasts: [{ names: ['Canal X'] }], venue: { fullName: 'Estádio' } }] });
    const evs = ['bra.1', 'uefa.champions'].includes(code) ? [ev(1, 'in', -3600e3), ev(2, 'pre', 3 * 3600e3), ev(3, 'pre', 26 * 3600e3), ev(4, 'post', -30 * 3600e3)] : [];
    const stat = (o) => Object.entries(o).map(([name, displayValue]) => ({ name, displayValue }));
    if (p.endsWith('/standings')) return { json: { children: [{ name: '2026', standings: { seasonDisplayName: '2026 Campeonato', entries: [2, 1].map((i) => ({ team: { id: '1' + i, displayName: 'Time A' + i, shortDisplayName: 'Time A' + i, logos: [] }, ...(i === 1 ? { note: { description: 'Best 8 advance' } } : {}), stats: stat({ rank: String(i), points: String(90 - i), gamesPlayed: '38', wins: '20', ties: '5', losses: '3', pointsFor: '50', pointsAgainst: '20', pointDifferential: '+30' }) })) } }] } };
    if (p.endsWith('/news')) return { json: { articles: [{ id: 'n-' + code, headline: 'Notícia ' + code, description: 'Resumo', published: new Date(now).toISOString(), images: [], links: { web: { href: 'https://www.espn.com.br/n' } } }, { id: 'p-' + code, headline: 'Só assinantes', premium: true, links: { web: { href: 'https://www.espn.com.br/p' } } }] } };
    if (p.endsWith('/summary')) {
      const id = u.searchParams.get('event'), i = +id.slice(-1), e = [ev(1, 'in', -3600e3), ev(2, 'pre', 3 * 3600e3), ev(3, 'pre', 26 * 3600e3), ev(4, 'post', -30 * 3600e3)][i - 1];
      const t = (n, o) => ({ team: { id: n + i }, statistics: stat(o) });
      return { json: { header: { league: { name: 'Liga' }, competitions: [{ ...e.competitions[0], date: e.date, status: e.status }] }, boxscore: { teams: [t('1', { possessionPct: '60', totalShots: '9' }), t('2', { possessionPct: '40', totalShots: '3' })] }, keyEvents: i === 2 ? [] : [{ type: { type: 'goal' }, clock: { displayValue: "10'" }, scoringPlay: true, text: 'Gol! Time A' }], rosters: [], lastFiveGames: [], broadcasts: [], gameInfo: { venue: { fullName: 'Estádio' } } } };
    }
    if (p.endsWith('/roster')) return { json: { athletes: [{ jersey: '10', displayName: 'Craque', position: { displayName: 'Atacante' }, age: 25 }] } };
    if (p.endsWith('/schedule')) return { json: { requestedSeason: { year: 2026 }, team: { displayName: 'Time A2', recordSummary: '20-5-3', standingSummary: '2° no Campeonato', color: 'C60000', clubhouse: 'https://www.espn.com.br/t' }, events: (u.searchParams.get('fixture') ? [ev(2, 'pre', 3 * 3600e3)] : [ev(4, 'post', -30 * 3600e3)]).map((e) => ({ ...e, id: 'bra.1' + e.id.slice(-1), league: { slug: 'bra.1', name: 'Brasileirão' }, competitions: [{ ...e.competitions[0], status: e.status }] })) } };
    return { json: { events: evs } };
  }
  return null;
}
