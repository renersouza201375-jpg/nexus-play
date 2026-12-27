// Temporário: lista candidatos do Internet Archive com direitos declarados na ficha, para escolha manual.
import fs from 'node:fs';
const have = new Set(JSON.parse(fs.readFileSync('data/classics.json', 'utf8')).films.map((f) => f.id));
const PD = 'licenseurl:*publicdomain*', CC = '(licenseurl:*licenses/by/* OR licenseurl:*licenses/by-sa/* OR licenseurl:*licenses/by-nd/* OR licenseurl:*publicdomain/zero*)';
const get = async (u) => { for (let i = 0; i < 3; i++) { try { const r = await fetch(u, { signal: AbortSignal.timeout(40000) }); if (r.ok) return await r.json(); } catch {} await new Promise((r) => setTimeout(r, 1500 * (i + 1))); } return null; };
const find = async (q, rows) => { const u = new URL('https://archive.org/advancedsearch.php'); u.search = new URLSearchParams({ q: 'mediatype:movies AND ' + q, rows, output: 'json', page: 1 }); for (const f of ['identifier', 'title', 'year', 'downloads']) u.searchParams.append('fl[]', f); u.searchParams.append('sort[]', 'downloads desc'); return (await get(u))?.response?.docs || []; };
const old = 'year:[1895 TO 1955]', film = 'collection:(feature_films OR silent_films OR Comedy_Films OR Film_Noir OR SciFi_Horror OR moviesandfilms)';
const groups = {
  LONGAS: [`${PD} AND ${old} AND ${film}`, 420],
  DESENHOS: [`${PD} AND ${old} AND (collection:(classic_cartoons OR animationandcartoons OR vintage_cartoons) OR subject:(cartoon OR animation))`, 160],
  PORTUGUES: [`(${PD} OR ${CC}) AND language:(por OR portuguese OR Português OR pt)  AND (${old} OR ${film} OR subject:(filme OR cinema OR curta OR animação))`, 120],
  LIVRES: [`${CC} AND subject:(blender OR "open movie" OR "short film" OR animation OR "feature film" OR "creative commons film") AND year:[2003 TO 2026]`, 160],
  TITULOS: [`(${PD} OR ${CC}) AND title:("Sita Sings the Blues" OR "Sprite Fright" OR "Agent 327" OR "Glass Half" OR "Daily Dweebs" OR Valkaama OR "Pepper and Carrot" OR Morevna OR "Santa Claus" OR "Hoppity" OR "Mr. Bug" OR "Christmas Carol" OR Scrooge OR "Snow Queen" OR "Rainha da Neve" OR Heidi OR Pinocchio OR "Peter Pan" OR "Tom Sawyer" OR Tarzan OR "Robin Hood" OR "Little Lord" OR "Alice in Wonderland")`, 120],
};
for (const [name, [q, rows]] of Object.entries(groups)) {
  const docs = (await find(q, rows)).filter((d) => !have.has(d.identifier) && have.add(d.identifier));
  const out = [], list = docs.map((d, i) => [i, d]);
  await Promise.all(Array.from({ length: 8 }, async () => { for (let w; (w = list.shift());) {
    const [i, d] = w, m = await get('https://archive.org/metadata/' + encodeURIComponent(d.identifier)); if (!m?.files) continue;
    const v = m.files.filter((f) => /\.mp4$/i.test(f.name) && +f.size > 0).map((f) => ({ h: +f.height || 0, s: Math.round(+f.length || 0), n: f.name })).sort((a, b) => b.s - a.s || b.h - a.h); if (!v.length || v[0].s < 240) continue;
    const srt = m.files.filter((f) => /\.(srt|vtt)$/i.test(f.name)).length, lic = m.metadata?.licenseurl || '';
    out[i] = [d.identifier, String(d.title).slice(0, 60), d.year, Math.round(v[0].s / 60) + 'm', v[0].h, v.length > 3 ? v.length + 'arq' : '', srt ? 'srt' + srt : '', /publicdomain/.test(lic) ? '' : lic.replace(/.*licenses\//, ''), [].concat(m.metadata?.language || []).join('/').slice(0, 12)].join('|');
  } }));
  console.log(`## ${name} ${docs.length}`); for (const l of out.filter(Boolean)) console.log('@' + l);
}
