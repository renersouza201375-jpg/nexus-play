// Temporário: lista candidatos do Internet Archive com direitos declarados na ficha, para escolha manual.
import fs from 'node:fs';
const have = new Set(JSON.parse(fs.readFileSync('data/classics.json', 'utf8')).films.map((f) => f.id));
const PD = 'licenseurl:*publicdomain*', CC = '(licenseurl:*licenses/by/* OR licenseurl:*licenses/by-sa/* OR licenseurl:*licenses/by-nd/* OR licenseurl:*publicdomain/zero*)';
const get = async (u) => { for (let i = 0; i < 3; i++) { try { const r = await fetch(u, { signal: AbortSignal.timeout(40000) }); if (r.ok) return await r.json(); } catch {} await new Promise((r) => setTimeout(r, 1500 * (i + 1))); } return null; };
const find = async (q, rows) => { const u = new URL('https://archive.org/advancedsearch.php'); u.search = new URLSearchParams({ q: 'mediatype:movies AND ' + q, rows, output: 'json', page: 1 }); for (const f of ['identifier', 'title', 'year', 'downloads']) u.searchParams.append('fl[]', f); u.searchParams.append('sort[]', 'downloads desc'); return (await get(u))?.response?.docs || []; };
const old = 'year:[1895 TO 1955]', film = 'collection:(feature_films OR silent_films OR Comedy_Films OR Film_Noir OR SciFi_Horror OR moviesandfilms)';
const free = '(licenseurl:*creativecommons* AND NOT licenseurl:*nc*)';
const groups = {
  PORTUGUES: [`${free} AND language:(por OR portuguese OR Portuguese OR pt) AND (${old} OR subject:(filme OR cinema OR curta OR curta-metragem OR animação OR longa))`, 150],
  BRASIL: [`${free} AND (subject:(brasil OR brazil OR brasileiro OR "cinema brasileiro") OR title:(brasil OR brasileiro)) AND (subject:(filme OR cinema OR curta OR film) OR ${old})`, 100],
  LIVRES: [`${free} AND subject:(blender OR "open movie" OR "blender foundation" OR "creative commons film" OR "open source film" OR "short film" OR "animated short")`, 200],
  TITULOS: [`${free} AND title:("Sita Sings" OR "Sprite Fright" OR "Agent 327" OR "Glass Half" OR "Daily Dweebs" OR Valkaama OR "Pepper Carrot" OR Morevna OR "Santa Claus" OR Hoppity OR "Mr. Bug" OR "Christmas Carol" OR Scrooge OR "Snow Queen" OR Heidi OR Pinocchio OR "Peter Pan" OR "Tom Sawyer" OR "Robin Hood" OR "Alice in Wonderland" OR "Little Women" OR "Three Musketeers" OR "Monte Cristo" OR "Sherlock Holmes" OR "My Man Godfrey" OR Charade OR "Safety Last" OR "The Kid" OR "Gold Rush" OR "Metropolis" OR "The Navigator" OR "Our Hospitality" OR "Seven Chances" OR "Limite" OR "Ganga Bruta")`, 200],
  DESENHOS2: [`${free} AND ${old} AND (title:(popeye OR superman OR "betty boop" OR casper OR gumby OR "felix the cat" OR "little lulu" OR "looney tunes" OR "merrie melodies" OR "color classic" OR cartoon) )`, 160],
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

// Endereços diretos dos serviços na Wikidata (dados livres, CC0), pelo número do filme no TMDB
const sparql = 'SELECT ?p (COUNT(DISTINCT ?i) AS ?n) (SAMPLE(?v) AS ?ex) (SAMPLE(?f) AS ?url) WHERE { VALUES ?p { wdt:P1874 wdt:P7595 wdt:P7596 wdt:P8055 wdt:P8298 wdt:P9586 wdt:P9751 wdt:P11460 wdt:P7970 } ?i wdt:P4947 ?t; ?p ?v . ?prop wikibase:directClaim ?p . OPTIONAL { ?prop wdt:P1630 ?f } } GROUP BY ?p';
for (const q of [sparql, 'SELECT ?p ?l ?f WHERE { ?p a wikibase:Property; wikibase:propertyType wikibase:ExternalId; rdfs:label ?l; wdt:P1630 ?f . FILTER(LANG(?l)="en" && REGEX(?l,"disney|netflix|prime video|hbo|\\bmax\\b|globoplay|paramount|apple tv|crunchyroll|mubi|pluto|plex|google play movies","i")) }', 'SELECT ?p ?v WHERE { ?i wdt:P4947 "299536"; ?p ?v . FILTER(REGEX(STR(?p),"P(1874|7595|8055|8298|9586|11460)$")) }']) {
  const r = await fetch('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q), { headers: { 'User-Agent': 'nexus-play-catalog/1.0', Accept: 'application/sparql-results+json' } }).catch((e) => ({ ok: false, status: e.message }));
  console.log('## WIKIDATA', r.status); if (r.ok) for (const b of (await r.json()).results.bindings) console.log('@' + Object.values(b).map((x) => x.value).join(' | '));
}
