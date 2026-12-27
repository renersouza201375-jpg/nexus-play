// Código de cada título nos serviços oficiais, para o botão abrir a página do próprio filme ou série.
// Fonte: Wikidata (dados livres, CC0). Usado por scripts/build-catalog.mjs; os endereços ficam em js/conectores.js.
// Qualquer pessoa edita o Wikidata, então só passam códigos no formato esperado, e o endereço é sempre montado pelo app.
import { TITLE_ID } from '../js/conectores.js';

/** Propriedade do Wikidata → serviço, na ordem de preferência (a primeira que tiver código vale). */
const PROPS = {
  movie: { tmdb: 'P4947', of: [['netflix', 'P1874'], ['disney', 'P13902'], ['disney', 'P7595'], ['max', 'P8298'], ['prime', 'P14440'], ['prime', 'P14462'], ['apple', 'P9586'], ['globoplay', 'P12356'], ['crunchyroll', 'P11330'], ['mubi', 'P7299'], ['plex', 'P11460'], ['paramount', 'P13147']] },
  tv: { tmdb: 'P4983', of: [['netflix', 'P1874'], ['disney', 'P13902'], ['disney', 'P7596'], ['max', 'P8298'], ['prime', 'P14440'], ['prime', 'P14462'], ['apple', 'P9751'], ['globoplay', 'P12356'], ['crunchyroll', 'P11330'], ['plex', 'P11460'], ['paramount', 'P13147']] },
};
/** Prefixo que diferencia dois formatos do mesmo serviço (o endereço muda). */
const PREFIX = { P7595: 'movies/wd/', P7596: 'series/wp/' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function sparql(query, get) {
  for (let i = 0; ; i++) {
    try {
      const r = await get('https://query.wikidata.org/sparql', { method: 'POST', signal: AbortSignal.timeout(60000), body: new URLSearchParams({ query }),
        headers: { accept: 'application/sparql-results+json', 'user-agent': 'NexusPlay-catalogo/1.0 (https://github.com/renersouza201375-jpg/nexus-play)' } });
      if (!r.ok) throw new Error('Wikidata respondeu ' + r.status);
      return (await r.json()).results.bindings;
    } catch (e) { if (i === 2) throw e; await wait(4000 * (i + 1)); }
  }
}

/** ids = números do TMDB. Devolve { [tmdb]: { netflix: '80…', disney: '…' } }. Se o Wikidata falhar, devolve o que conseguiu. */
export async function directIds(kind, ids, get = fetch) {
  const { tmdb, of } = PROPS[kind], out = {}, list = [...ids].map(Number).filter(Number.isInteger);
  let failed = 0;
  for (let i = 0; i < list.length; i += 300) {
    const values = list.slice(i, i + 300).map((n) => `"${n}"`).join(' ');
    const props = [...new Set(of.map(([, p]) => p))].map((p) => 'wdt:' + p).join(' ');
    try {
      const rows = await sparql(`SELECT ?t ?p ?v WHERE { VALUES ?t { ${values} } VALUES ?p { ${props} } ?x wdt:${tmdb} ?t ; ?p ?v . }`, get);
      const seen = {};
      for (const { t, p, v } of rows) ((seen[t.value] ||= {})[p.value.split('/').pop()] ||= []).push(v.value);
      for (const [t, byProp] of Object.entries(seen)) for (const [con, p] of of) {
        if (out[t]?.[con]) continue;
        const id = (byProp[p] || []).map((v) => (PREFIX[p] || '') + v).sort().find((v) => TITLE_ID[con]?.test(v));
        if (id) (out[t] ||= {})[con] = id;
      }
    } catch (e) { failed++; console.warn('Links diretos:', e.message); }
    await wait(500);
  }
  return { links: out, failed };
}
