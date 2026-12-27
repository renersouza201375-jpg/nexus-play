import fs from 'node:fs';
const K = process.env.TMDB_KEY, long = K.length > 60;
const H = long ? { authorization: 'Bearer ' + K } : {}, A = long ? '' : '&api_key=' + K;
const L = JSON.parse(fs.readFileSync('scripts/candidatos.json'));
const j = async (u, h) => { for (let i = 0; i < 3; i++) { try { const r = await fetch(u, { headers: h, signal: AbortSignal.timeout(20000) }); if (r.ok) return await r.json(); } catch {} } return null; };
await Promise.all(L.map(async ([id, t, y]) => {
  const m = await j('https://archive.org/metadata/' + encodeURIComponent(id));
  if (!m?.files) { console.log('SEM', id); return; }
  const s = (await j('https://api.themoviedb.org/3/search/movie?language=pt-BR&query=' + encodeURIComponent(t) + A, H))?.results || [];
  const f = s.find((r) => Math.abs(+(r.release_date || '').slice(0, 4) - y) <= 1);
  const d = f && await j(`https://api.themoviedb.org/3/movie/${f.id}?language=pt-BR&append_to_response=release_dates` + A, H);
  const br = d?.release_dates.results.find((r) => r.iso_3166_1 === 'BR')?.release_dates.map((x) => x.certification).join('');
  console.log('FILME', JSON.stringify({ id, lic: m.metadata.licenseurl, f: m.files.filter((x) => /\.mp4$/.test(x.name)).slice(0, 4).map((x) => [x.name, x.height, Math.round(x.length / 60), Math.round(x.size / 1048576)]), asr: m.files.some((x) => /asr\.srt$/.test(x.name)), t: d && [d.title, d.original_title, d.release_date, d.runtime, d.genres.map((g) => g.name).join(','), br, d.overview.slice(0, 260)] }));
}));
