// Monta data/audio-itens.json: faixas dos audiolivros e músicas (Internet Archive) e episódios dos podcasts (RSS do próprio programa).
// Confere a licença de cada item. Roda no processo de 6 em 6 horas e a cada publicação. Sem resposta da fonte, a informação anterior é mantida.
import fs from 'node:fs';

const read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const { itens, podcasts } = read('data/audio.json');
const old = read('data/audio-itens.json', { itens: {}, podcasts: {} });
const MAX = 40; // episódios guardados de cada podcast

async function get(url, type) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { 'user-agent': 'NexusPlay-data-updater' } });
      if (r.ok) return await r[type]();
      if (r.status === 404 || r.status === 410) return null;
    } catch {}
    await new Promise((r) => setTimeout(r, (process.env.ESPERA_MS ?? 500) * (i + 1)));
  }
  return null;
}
const seconds = (t) => Math.round(String(t || 0).split(':').reduce((s, p) => s * 60 + (+p || 0), 0));
// Títulos gravados com a codificação errada na ficha ("JosÃ©")
const fix = (t) => { if (!/Ã[\u0080-\u00bf]/.test(t)) return t; try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(t, (c) => c.charCodeAt(0))); } catch { return t; } };

export function tracks(m, item) {
  if (!m.files?.length || m.is_dark) return { ok: false, why: 'O acervo retirou este áudio do ar.' };
  const license = m.metadata?.licenseurl || '';
  if (item.licenca === 'cc' ? !/creativecommons\.org\/(licenses\/by(-sa|-nd)?\/|publicdomain\/)/.test(license) : !/publicdomain/.test(license)) return { ok: false, why: 'A autorização de uso não está mais na ficha do acervo.' };
  const all = m.files.filter((f) => /\.mp3$/i.test(f.name) && +f.size > 0);
  const stem = (n) => n.replace(/(_(64kb|128kb|vbr))?\.mp3$/i, '');
  const by = new Map();
  for (const f of all) { const k = stem(f.name), g = by.get(k) || {}; if (/_64kb\.mp3$/i.test(f.name)) g.low = f; else if (/_128kb\.mp3$/i.test(f.name)) g.mid = f; else g.main = f; by.set(k, g); }
  const list = [...by.values()].map((g) => { const f = g.mid || g.main || g.low; return { file: f.name, ...(g.low && g.low !== f ? { low: g.low.name } : {}), title: fix((g.main || f).title || g.low?.title || stem(f.name).split('/').pop()).replace(/^\d{1,3}\s*-\s*/, '').replace(/_/g, ' ').trim(), s: seconds(f.length || g.main?.length) }; })
    .sort((a, b) => a.file.localeCompare(b.file, 'en', { numeric: true }));
  return list.length ? { ok: true, license, list } : { ok: false, why: 'Os arquivos de áudio não existem mais no acervo.' };
}

const text = (t) => String(t || '').replace(/<!\[CDATA\[([^]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/<[^>]*>/g, ' ').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
export function episodes(xml) {
  const tag = (s, n) => text((new RegExp(`<${n}(?:\\s[^>]*)?>([^]*?)</${n}>`).exec(s) || [])[1]);
  const attr = (s, n, a) => text((new RegExp(`<${n}\\s[^>]*?${a}=["']([^"']+)`).exec(s) || [])[1]);
  const [head, ...items] = xml.split(/<item[\s>]/);
  const list = items.map((i) => ({ title: tag(i, 'title'), src: attr(i, 'enclosure', 'url').replace(/^http:/, 'https:'), type: attr(i, 'enclosure', 'type'), date: new Date(tag(i, 'pubDate') || 0).toISOString().slice(0, 10), s: seconds(tag(i, 'itunes:duration')), sum: tag(i, 'description').slice(0, 220) }))
    .filter((e) => e.title && /^https:/.test(e.src) && !/video/.test(e.type)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, MAX).map(({ type, ...e }) => e);
  return { site: tag(head, 'link').replace(/^http:/, 'https:'), img: attr(head, 'itunes:image', 'href').replace(/^http:/, 'https:'), sum: tag(head, 'description').slice(0, 400), list };
}

// O servidor do programa deixa outro site tocar o arquivo? Se não deixa, o app respeita e abre a página oficial
const SITE = 'https://renersouza201375-jpg.github.io/';
async function allowed(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { range: 'bytes=0-1', referer: SITE } }); await r.body?.cancel();
    const corp = r.headers.get('cross-origin-resource-policy') || '';
    return r.ok && !/same-(origin|site)/.test(corp) ? { ok: true } : { ok: false, why: `${r.status} ${corp}`.trim() };
  } catch { return { ok: null }; } // sem resposta agora: não dá para concluir
}
const out = { _sobre: 'Gerado por scripts/build-audio.mjs.', updated: new Date().toISOString(), itens: {}, podcasts: {} };
let miss = 0;
const jobs = [
  ...itens.map((i) => async () => { const m = await get('https://archive.org/metadata/' + encodeURIComponent(i.id), 'json'); if (m) out.itens[i.id] = tracks(m, i); else { miss++; if (old.itens[i.id]) out.itens[i.id] = old.itens[i.id]; } }),
  ...podcasts.map((p) => async () => { const x = await get(p.feed, 'text'), e = x && episodes(x); if (e?.list.length) { const a = p.fora ? { ok: false, why: 'definido em audio.json' } : await allowed(e.list[0].src); if (a.ok === false || (a.ok === null && old.podcasts[p.id]?.fora)) { e.fora = true; console.log(`Só no site oficial: ${p.id} (${a.why || 'como antes'})`); } out.podcasts[p.id] = e; } else { miss++; if (old.podcasts[p.id]) out.podcasts[p.id] = old.podcasts[p.id]; console.log(`::warning::Podcast sem resposta: ${p.id} (${x == null ? 'servidor não respondeu' : 'nenhum episódio em áudio, ' + x.length + ' letras: ' + x.slice(0, 120).replace(/\s+/g, ' ')})`); } }),
];
await Promise.all(Array.from({ length: 5 }, async () => { for (let j; (j = jobs.shift());) await j().catch((e) => { miss++; console.log('::warning::' + e.message); }); }));
const off = Object.entries(out.itens).filter(([, v]) => !v.ok);
if (off.length > itens.length / 3) { console.log(`::warning::${off.length} itens sem confirmação: mantidos os dados anteriores.`); process.exit(0); }
fs.writeFileSync('data/audio-itens.json', JSON.stringify(out) + '\n');
console.log(`Áudio: ${itens.length + podcasts.length - miss}/${itens.length + podcasts.length} conferidos, ${Object.values(out.itens).reduce((n, i) => n + (i.list?.length || 0), 0)} faixas, ${Object.values(out.podcasts).reduce((n, p) => n + p.list.length, 0)} episódios.${off.map(([id, v]) => `\n  ${id}: ${v.why}`).join('')}`);
