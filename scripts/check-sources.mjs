// Confere no Internet Archive cada filme e capítulo que toca no app e grava data/sources.json:
// se o arquivo ainda existe, se a marca de domínio público ou a licença livre continua lá, quais qualidades há e quais legendas.
// Roda no processo automático de 6 em 6 horas. Sem resposta do acervo, a informação anterior é mantida.
import fs from 'node:fs';

const read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const films = read('data/classics.json').films, serials = read('data/serials.json').serials;
const wanted = [...films, ...serials.flatMap((s) => s.episodes)];
const old = read('data/sources.json', { items: {} }).items;

async function metadata(id) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch('https://archive.org/metadata/' + encodeURIComponent(id), { signal: AbortSignal.timeout(30000) });
      if (r.ok) return await r.json();
    } catch {}
    await new Promise((r) => setTimeout(r, (process.env.ESPERA_MS ?? 500) * (i + 1)));
  }
  return null; // sem resposta: não dá para concluir nada
}
export function evaluate(m, file, cc) {
  if (!m.files?.length || m.is_dark) return { ok: false, why: 'O acervo retirou este vídeo do ar.' };
  const license = m.metadata?.licenseurl || '';
  // Licença livre: só as que permitem exibir e distribuir para qualquer fim (as "NC" proíbem uso comercial)
  if (cc ? !/creativecommons\.org\/(licenses\/by(-sa|-nd)?\/|publicdomain\/)/.test(license) : !/publicdomain/.test(license)) return { ok: false, why: `A ${cc ? 'licença livre' : 'marca de domínio público'} não está mais na ficha do acervo.` };
  const stem = file.replace(/(_512kb)?\.mp4$/, '');
  const names = [stem + '.mp4', stem + '_512kb.mp4'];
  const versions = m.files.filter((f) => names.includes(f.name) && +f.size > 0)
    .map((f) => ({ file: f.name, h: +f.height || 0, mb: Math.round(f.size / 1048576), s: Math.round(+f.length || 0) })).sort((a, b) => b.h - a.h);
  if (!versions.length) return { ok: false, why: 'O arquivo do vídeo não existe mais no acervo.' };
  const srt = m.files.find((f) => f.name === stem + '.asr.srt' && +f.size > 0);
  // Cópia nos servidores do Canadá, muito mais rápidos que os outros (ver js/fontes.js)
  const ca = (m.alternate_locations?.workable || []).find((x) => /\.ca\.archive\.org$/.test(x.server) && /^\/\d+\/items\//.test(x.dir));
  return { ok: true, license, versions, ...(ca ? { fast: `https://${ca.server}${ca.dir}` } : {}), ...(srt ? { subs: [{ file: srt.name, lang: 'en', auto: true }] } : {}) };
}
const items = {}; let noAnswer = 0;
const queue = [...wanted];
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let w; (w = queue.shift());) {
    const m = await metadata(w.id);
    if (m) items[w.id] = evaluate(m, w.file, w.licenca === 'cc');
    else { noAnswer++; if (old[w.id]) items[w.id] = old[w.id]; }
  }
}));
const off = Object.entries(items).filter(([, v]) => !v.ok);
// Muitos vídeos "sumindo" de uma vez é sinal de defeito no acervo, não de retirada
if (off.length > wanted.length / 3) { console.log(`::warning::${off.length} de ${wanted.length} vídeos sem confirmação: mantidos os dados anteriores.`); process.exit(0); }
if (noAnswer) console.log(`::warning::${noAnswer} vídeos sem resposta do acervo: mantida a informação anterior.`);
const sorted = Object.fromEntries(wanted.filter((w) => items[w.id]).map((w) => [w.id, items[w.id]]));
fs.writeFileSync('data/sources.json', JSON.stringify({ _sobre: 'Gerado por scripts/check-sources.mjs a partir da ficha de cada item no Internet Archive.', updated: new Date().toISOString(), items: sorted }) + '\n');
console.log(`Fontes conferidas: ${wanted.length - noAnswer}/${wanted.length}, fora do ar: ${off.length}${off.map(([id, v]) => `\n  ${id}: ${v.why}`).join('')}`);
