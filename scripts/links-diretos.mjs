// Código de cada título nos serviços oficiais, para o botão abrir a página do próprio filme ou série.
// Fonte: Wikidata (dados livres, CC0). Usado por scripts/build-catalog.mjs; os endereços ficam em js/conectores.js.
// Qualquer pessoa edita o Wikidata, então só passam códigos no formato esperado, e o endereço é sempre montado pelo app.
import { TITLE_ID, titlePage } from '../js/conectores.js';

/** Propriedade do Wikidata → serviço, na ordem de preferência (a primeira que tiver código vale). */
const PROPS = {
  movie: { tmdb: 'P4947', of: [['netflix', 'P1874'], ['disney', 'P13902'], ['disney', 'P7595'], ['max', 'P8298'], ['prime', 'P14440'], ['prime', 'P14462'], ['apple', 'P9586'], ['globoplay', 'P12356'], ['crunchyroll', 'P11330'], ['mubi', 'P7299']] },
  tv: { tmdb: 'P4983', of: [['netflix', 'P1874'], ['disney', 'P13902'], ['disney', 'P7596'], ['max', 'P8298'], ['prime', 'P14440'], ['prime', 'P14462'], ['apple', 'P9751'], ['globoplay', 'P12356'], ['crunchyroll', 'P11330']] },
};
/** Prefixo que diferencia dois formatos do mesmo serviço (o endereço muda). */
const PREFIX = { P7595: 'movies/wd/', P7596: 'series/wp/' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function sparql(query, get) {
  for (let i = 0; ; i++) {
    try {
      const r = await get('https://query.wikidata.org/sparql', { method: 'POST', signal: AbortSignal.timeout(60000), body: new URLSearchParams({ query }),
        headers: { accept: 'application/sparql-results+json', 'user-agent': 'catalog-build/1.0' } });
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

const DAY = 86400000;
/** A página existe? true = abre, false = não existe (ou cai na página inicial), null = o serviço não respondeu. */
async function opens(url, get) {
  try {
    const r = await get(url, { signal: AbortSignal.timeout(15000), headers: { 'accept-language': 'pt-BR,pt;q=0.9' } });
    await r.body?.cancel();
    if (r.status === 404 || r.status === 410) return false;
    if (!r.ok) return null;
    return new URL(r.url || url).pathname.split('/').filter(Boolean).length > 1;
  } catch { return null; }
}
/**
 * Confere cada página e tira os códigos que não abrem mais. list = [{ id, kind, con, code }].
 * known = resultado da publicação anterior: uma página conferida só é vista de novo depois de 15 dias.
 * Sem resposta do serviço, vale o último resultado; se nunca foi conferida, a página fica fora, menos no
 * Crunchyroll, que não responde a programas (lá o endereço segue o formato oficial, sem conferência).
 */
export async function checkLinks(list, known = {}, { get = fetch, now = Date.now(), limit = 240000 } = {}) {
  const checked = {}, good = [], end = Date.now() + limit, bySite = {};
  for (const l of list) (bySite[l.con] ||= []).push({ ...l, url: titlePage(l.con, l.code, l.kind) });
  await Promise.all(Object.entries(bySite).flatMap(([con, q]) => Array.from({ length: 4 }, async () => {
    for (let l; (l = q.shift());) {
      const old = known[l.url]; let ok = old?.ok, at = old?.at || 0;
      if (con === 'crunchyroll') ok = true;
      else if (now - at > 15 * DAY + (parseInt(l.id, 10) % 10) * DAY && Date.now() < end) {
        const r = await opens(l.url, get);
        if (r !== null) { ok = r; at = now; }
      }
      if (at) checked[l.url] = { ok, at };
      if (ok) good.push(l);
    }
  })));
  return { good, checked };
}
