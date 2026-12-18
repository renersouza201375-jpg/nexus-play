// Respostas simuladas SOMENTE para testes automatizados (o app real consulta as APIs).
const img = (w, h, c) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${c}"/></svg>`);
const movie = (id, title, extra = {}) => ({ id, title, original_title: title, poster_path: `/p${id}.jpg`, backdrop_path: `/b${id}.jpg`, release_date: '2026-12-18', vote_average: 7.5, overview: `Sinopse de teste de ${title}.`, genre_ids: [12, 878], adult: false, ...extra });
const show = (id, name, extra = {}) => ({ id, name, premiered: '2012-10-10', status: 'Running', type: 'Scripted', genres: ['Drama', 'Crime'], rating: { average: 8 }, weight: 90, image: { medium: `https://static.tvmaze.com/m${id}.jpg`, original: `https://static.tvmaze.com/o${id}.jpg` }, network: { name: 'NBC' }, webChannel: null, summary: `<p>Resumo de ${name}.</p>`, officialSite: 'https://example.org/' + id, externals: { imdb: 'tt' + id }, averageRuntime: 43, ...extra });

export function handler(url) {
  const u = new URL(url);
  const p = u.pathname;
  if (/image\.tmdb\.org|static\.tvmaze\.com|espncdn|youtube|ytimg/.test(u.host) && !p.includes('iframe_api')) return { body: img(300, 450, '#3a2f12'), type: 'image/svg+xml' };
  if (u.host === 'api.themoviedb.org') {
    if (p.includes('/configuration')) return { json: { images: {} } };
    if (p.includes('/discover/movie')) { const pg = +u.searchParams.get('page') || 1; return { json: { total_pages: 3, results: Array.from({ length: 12 }, (_, i) => movie(1000 + pg * 100 + i + (u.searchParams.get('with_genres') || 0) * 7 % 50, `Filme ${u.searchParams.get('with_genres') || ''} ${pg}-${i}`)) } }; }
    if (p.includes('/search/movie')) { const q = u.searchParams.get('query'); return { json: { results: [movie(q.length * 11, q.includes('Avengers') ? 'Vingadores: Doutor Destino' : q.includes('Dune') ? 'Duna: Parte Três' : q)] } }; }
    if (p.includes('/search/multi')) return { json: { results: [{ ...movie(77, 'Resultado ' + u.searchParams.get('query')), media_type: 'movie' }] } };
    if (/\/movie\/\d+$/.test(p)) { const id = +p.split('/').pop(); return { json: { ...movie(id, 'Filme ' + id), runtime: 128, genres: [{ id: 12, name: 'Aventura' }], 'watch/providers': { results: { BR: id % 3 === 0 ? { link: 'https://www.themoviedb.org/movie/' + id + '/watch', flatrate: [{ provider_name: 'Disney Plus', logo_path: '/d.jpg' }] } : {} } }, release_dates: { results: [{ iso_3166_1: 'BR', release_dates: [{ type: 3, release_date: '2026-12-17T00:00:00.000Z', certification: '12' }] }] }, videos: { results: [{ site: 'YouTube', type: 'Trailer', key: 'abc123', iso_639_1: 'pt' }] }, credits: { cast: [{ name: 'Ator Teste', character: 'Herói', profile_path: '/a.jpg' }] }, similar: { results: [movie(id + 1, 'Semelhante')] } } }; }
    if (p.includes('/discover/tv') || p.includes('/trending/tv') || p.includes('/tv/on_the_air')) return { json: { results: Array.from({ length: 8 }, (_, i) => ({ id: 500 + i, name: 'Série TMDB ' + i, poster_path: '/s.jpg', first_air_date: '2024-01-01', genre_ids: [18] })) } };
    if (p.includes('/find/')) return { json: { tv_results: [] } };
    return { json: { results: [] } };
  }
  if (u.host === 'api.tvmaze.com') {
    if (p.includes('singlesearch')) { const q = u.searchParams.get('q'); let h = 0; for (const c of q) h = (h * 31 + c.charCodeAt(0)) % 90000; return { json: show(h + 10, q, { genres: /Med|Anatomy|Doctor|Amsterdam|Resident|Midwife/.test(q) ? ['Drama', 'Medical'] : /Chosen|Crown|Downton|Prairie/.test(q) ? ['Drama', 'History'] : ['Drama', 'Crime'], webChannel: /Anne|Lost in Space|Stranger|Lupin/.test(q) ? { name: 'Netflix' } : /Loki|Hawkeye|Mandalorian/.test(q) ? { name: 'Disney+' } : null }) }; }
    if (p.startsWith('/schedule')) return { json: Array.from({ length: 6 }, (_, i) => ({ season: 2, number: i === 0 ? 1 : 3, name: 'Ep', airstamp: new Date(Date.now() - 3600e3 + i * 1800e3).toISOString(), show: show(900 + i, 'Série do Dia ' + i, { network: { name: u.searchParams.get('country') === 'BR' ? 'TV Globo' : 'CBS' } }) })) };
    if (p.startsWith('/search/shows')) return { json: [{ show: show(42, 'Busca ' + u.searchParams.get('q')) }] };
    if (/\/shows\/\d+$/.test(p)) { const id = +p.split('/').pop(); return { json: { ...show(id, 'Série ' + id), _embedded: { seasons: [{ id: 1, number: 1, episodeOrder: 3, premiereDate: '2012-10-10' }, { id: 2, number: 2, episodeOrder: 2, premiereDate: '2013-10-10' }], cast: [{ person: { name: 'Pessoa Elenco', image: null }, character: { name: 'Papel' } }] } } }; }
    if (/\/seasons\/\d+\/episodes/.test(p)) return { json: [1, 2, 3].map((n) => ({ number: n, name: 'Episódio ' + n, airdate: '2013-10-1' + n, runtime: 43, summary: '<p>Resumo.</p>', image: null })) };
  }
  if (u.host === 'site.api.espn.com') {
    const code = p.split('/')[6];
    const now = Date.now();
    const ev = (i, state, off) => ({ id: code + i, date: new Date(now + off).toISOString(), name: `Time A${i} x Time B${i}`, status: { type: { state, shortDetail: state === 'in' ? "67'" : state === 'post' ? 'FT' : '', completed: state === 'post' } }, competitions: [{ competitors: [{ homeAway: 'home', score: '2', team: { shortDisplayName: 'Time A' + i, displayName: 'Time A' + i, logo: 'https://a.espncdn.com/l.png' } }, { homeAway: 'away', score: '1', team: { shortDisplayName: 'Time B' + i, displayName: 'Time B' + i, logo: 'https://a.espncdn.com/l.png' } }], broadcasts: [{ names: ['Canal X'] }], venue: { fullName: 'Estádio' } }] });
    const evs = ['bra.1', 'uefa.champions'].includes(code) ? [ev(1, 'in', -3600e3), ev(2, 'pre', 3 * 3600e3), ev(3, 'pre', 26 * 3600e3), ev(4, 'post', -30 * 3600e3)] : [];
    return { json: { events: evs } };
  }
  return null;
}
