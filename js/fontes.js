// Sistema de fontes do Nexus Player. Só toca o que está neste registro: cada fonte diz de onde vem,
// o que oferece, em que formato e com base em que autorização. Endereço fora daqui é recusado.
import { storage, fetchTimeout, todayBR } from './core.js';
import { CONFIG } from './config.js';

const FORMATS = { mp4: 'MP4', webm: 'WebM', hls: 'HLS (.m3u8)', dash: 'DASH (.mpd)', youtube: 'Player oficial do YouTube', mp3: 'MP3', oficial: 'Player oficial da emissora', arquivo: 'Arquivo de vídeo' };
export const formatName = (f) => FORMATS[f] || 'Formato desconhecido';
export function formatOf(s) {
  if (s.youtube || s.youtubeChannel) return 'youtube';
  if (s.embed) return 'oficial';
  if (s.format) return s.format;
  const p = String(s.src || '').split(/[?#]/)[0].toLowerCase();
  return p.endsWith('.m3u8') ? 'hls' : p.endsWith('.mpd') ? 'dash' : p.endsWith('.webm') ? 'webm' : p.endsWith('.mp3') ? 'mp3' : /\.(mp4|m4v|mov)$/.test(p) ? 'mp4' : '';
}
const urlOf = (s) => { try { return new URL(s.src, document.baseURI); } catch { return null; } };
const own = (u) => u.origin === location.origin;

/* ---------- Internet Archive ---------- */
const archivePath = (s) => { const m = /^\/(?:download|\d+\/items)\/([^/]+)\/(.+)$/.exec(urlOf(s)?.pathname || ''); return m && { id: decodeURIComponent(m[1]), file: decodeURIComponent(m[2]) }; };
const archiveMeta = async (id) => { const r = await fetchTimeout('https://archive.org/metadata/' + encodeURIComponent(id), {}, 10000); if (!r.ok) throw new Error('http ' + r.status); return r.json(); };

/**
 * Cada fonte: id, nome, conteúdo, formatos, região, origem e autorização (textos mostrados ao usuário),
 * match(fonte) = é dela?; check(fonte) = o vídeo existe agora?; mirrors(fonte) = cópias oficiais em outro servidor.
 */
export const PROVIDERS = [
  {
    id: 'archive', name: 'Internet Archive', content: 'Filmes, séries, audiolivros e músicas em domínio público ou com licença livre', formats: ['mp4', 'mp3'], region: 'Todos os países',
    origin: 'archive.org', auth: 'Obras com a marca de domínio público ou licença Creative Commons na ficha do acervo',
    sample: { src: 'https://archive.org/download/superman_1941/superman_1941_512kb.mp4' },
    match: (s) => { const u = urlOf(s); return !!u && u.protocol === 'https:' && /(^|\.)archive\.org$/.test(u.hostname) && !!archivePath(s); },
    async check(s) {
      const p = archivePath(s), m = await archiveMeta(p.id);
      if (!m.files?.length || m.is_dark) return { kind: 'indisponivel', detail: 'O acervo retirou este vídeo do ar.' };
      if (!m.files.some((f) => f.name === p.file)) return { kind: 'link', detail: 'O arquivo não existe mais no acervo.' };
      return { ok: true };
    },
    async mirrors(s) {
      const p = archivePath(s), m = await archiveMeta(p.id);
      return (m.alternate_locations?.workable || []).filter((x) => /\.archive\.org$/.test(x.server))
        .map((x) => ({ ...s, src: `https://${x.server}${x.dir}/${p.file.split('/').map(encodeURIComponent).join('/')}`, mirror: true }));
    },
  },
  {
    id: 'youtube', name: 'YouTube', content: 'Trailers oficiais e canais ao vivo das emissoras', formats: ['youtube'], region: 'Definida por quem publicou o vídeo',
    origin: 'Canal oficial de cada estúdio ou emissora', auth: 'Player oficial do YouTube, com a permissão de quem publicou',
    match: (s) => !!(s.youtube || s.youtubeChannel),
    async check() { await fetchTimeout('https://www.youtube.com/iframe_api', { mode: 'no-cors' }, 10000); return { ok: true }; },
  },
  {
    id: 'radios', name: 'Rádios públicas', content: 'Rádio Câmara e Rádio Senado ao vivo', formats: ['mp3'], region: 'Todos os países',
    origin: 'Servidor oficial de cada emissora', auth: 'As próprias emissoras liberam a retransmissão com citação da fonte',
    sample: { src: 'https://radioaovivo.senado.leg.br/fm.mp3' },
    match: (s) => radios.has(s.src),
    check: (s) => answers(s.src), // o som ao vivo não termina: confere só o começo da resposta
  },
  {
    id: 'ebc', name: 'EBC (TV Brasil, Rádio Nacional e Rádio MEC)', content: 'TV e rádios públicas ao vivo', formats: ['oficial'], region: 'Todos os países',
    origin: 'aovivo.ebc.com.br', auth: 'Player oficial da EBC, com reprodução autorizada mediante indicação da fonte',
    sample: { embed: 'https://aovivo.ebc.com.br/embed-tvbrasil.html' },
    match: (s) => /^https:\/\/aovivo\.ebc\.com\.br\/embed-(tvbrasil|audio)\.html(\?|$)/.test(s.embed || ''),
    check: (s) => answers(s.embed),
  },
  {
    id: 'podcasts', name: 'Podcasts', content: 'Programas de emissoras públicas, universidades e institutos de ciência', formats: ['mp3'], region: 'Todos os países',
    origin: 'Servidor de cada programa', auth: 'Episódios que o próprio programa distribui publicamente (RSS)',
    match: (s) => episodes.has(s.src),
  },
  {
    id: 'aparelho', name: 'Meus vídeos', content: 'Vídeos que você gravou ou tem autorização para usar', formats: ['arquivo'], region: 'Só neste aparelho',
    origin: 'Arquivos escolhidos por você', auth: 'Arquivo seu, guardado só neste aparelho e nunca enviado para a internet',
    match: (s) => locals.has(s.src), // antes de "nexus": o endereço blob: tem a mesma origem do app
    check: async () => ({ ok: true }),
  },
  {
    id: 'nexus', name: 'Nexus Play', content: 'Vídeos de teste do player', formats: ['mp4', 'hls', 'dash'], region: 'Todos os países',
    origin: 'Arquivos do próprio aplicativo', auth: 'Vídeos criados pelo projeto',
    sample: { src: 'media/teste-player.mp4' },
    match: (s) => { const u = urlOf(s); return !!s.src && !!u && u.protocol !== 'blob:' && own(u); },
  },
  {
    id: 'parceiros', name: 'Parceiros e conteúdo licenciado', content: 'Títulos cadastrados com autorização do dono (data/parceiros.json)', formats: ['mp4', 'hls', 'dash'], region: 'A que consta na autorização de cada título',
    origin: 'Servidor do parceiro', auth: 'Autorização por escrito, com região e prazo',
    match: (s) => licensed.has(s.src),
  },
];
/* Só os endereços exatos cadastrados, dentro do prazo e da região da autorização, são aceitos */
const licensed = new Set();
export function registerLicensed(t) {
  const f = t.fonte || {}, ok = /^https:/.test(t.src || '') && !!formatOf(t) && !!f.nome && !!f.autorizacao && (f.regioes || []).includes(CONFIG.region) && (!f.ate || f.ate >= todayBR());
  if (ok) licensed.add(t.src);
  return ok;
}
/* Rádios e podcasts: só os endereços exatos de data/audio.json e data/audio-itens.json */
const radios = new Set(['https://radioaovivo.senado.leg.br/fm.mp3']), episodes = new Set();
export function registerAudio(r, e) { r.forEach((s) => s.src && radios.add(s.src)); e.forEach((s) => /^https:/.test(s.src) && episodes.add(s.src)); }
/* Meus vídeos: só os endereços que o próprio app criou para um arquivo guardado neste aparelho */
const locals = new Set();
export const registerLocal = (src) => locals.add(src);
async function answers(url) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 8000);
  try { const r = await fetch(url, { signal: ac.signal, cache: 'no-store' }); return r.ok ? { ok: true } : { kind: byStatus(r.status) || 'indisponivel', detail: `O servidor respondeu com o código ${r.status}.` }; } finally { clearTimeout(t); ac.abort(); }
}
export const licensedCount = () => licensed.size;
export const providerOf = (s) => (s && PROVIDERS.find((p) => p.match(s))) || null;

/* ---------- Funcionamento de cada fonte neste aparelho ---------- */
const HKEY = 'np:fontes', RECENT = 6 * 3600e3;
const keyOf = (s) => (s.youtube ? 'yt:' + s.youtube : s.youtubeChannel ? 'live:' + s.youtubeChannel : s.embed ? 'emb:' + s.embed : s.src);
export const health = {
  get: (s) => storage.get(HKEY, {})[keyOf(s)],
  set(s, ok, kind) {
    if (locals.has(s.src)) return; // o endereço do arquivo muda a cada abertura
    const all = storage.get(HKEY, {}); all[keyOf(s)] = { ok, kind, at: Date.now() };
    storage.set(HKEY, Object.fromEntries(Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, 80)));
  },
  failedRecently(s) { const h = this.get(s); return !!h && !h.ok && Date.now() - h.at < RECENT; },
  // Situação de um fornecedor: a última notícia de qualquer vídeo dele
  ofProvider(p) { return Object.entries(storage.get(HKEY, {})).filter(([k]) => p.match(k.startsWith('yt:') ? { youtube: 1 } : k.startsWith('live:') ? { youtubeChannel: 1 } : k.startsWith('emb:') ? { embed: k.slice(4) } : { src: k })).map(([, h]) => h).sort((a, b) => b.at - a.at)[0]; },
};

/* ---------- Internet lenta ---------- */
// Peso de uma versão do vídeo: Mbps quando se sabe, senão a altura da imagem. Só serve para comparar versões do mesmo vídeo.
export const weight = (s) => s.rate || s.quality || 0;
const LKEY = 'np:leve', LIGHT_FOR = 6 * 3600e3;
/** Depois de um filme travar aqui, os próximos começam pela versão mais leve por 6 horas, ou até a pessoa escolher uma maior. */
export const light = { on: () => Date.now() - storage.get(LKEY, 0) < LIGHT_FOR, set: (on) => storage.set(LKEY, on ? Date.now() : 0) };
export const lightFirst = (list) => [...list].sort((a, b) => weight(a) - weight(b));

/* O acervo sorteia o servidor de cada pedido, e a diferença é enorme: medido em 12/2026 com o catálogo inteiro (tests/fontes-reais.mjs),
   os servidores "us" deram de 1 a 5 Mbps e os "ca", 44 Mbps em média. O endereço da cópia rápida vem de data/sources.json (campo fast);
   o endereço comum continua logo depois, para quando ela mudar de lugar. */
const fastBase = new Map();
export const registerFast = (items) => { for (const [id, i] of Object.entries(items)) if (/^https:\/\/[^/]+\.archive\.org\/\d+\/items\//.test(i.fast || '')) fastBase.set(id, i.fast); };
function withFast(s) {
  if (s.fast || !/^https:\/\/archive\.org\/download\//.test(s.src || '')) return [s];
  const p = archivePath(s), at = p && fastBase.get(p.id);
  return at ? [{ ...s, src: at + '/' + p.file.split('/').map(encodeURIComponent).join('/'), fast: true }, { ...s, mirror: true }] : [s];
}

/** Fontes utilizáveis de um vídeo, na ordem de tentativa. As não autorizadas saem; as que falharam há pouco vão para o fim. */
export function usableSources(source) {
  const { alternatives = [], ...first } = source || {};
  let list = [first, ...alternatives].filter(providerOf).flatMap(withFast);
  if (light.on()) list = lightFirst(list);
  return [...list.filter((s) => !health.failedRecently(s)), ...list.filter((s) => health.failedRecently(s))];
}
export const playable = (source) => usableSources(source).length > 0;

/* ---------- Diagnóstico ---------- */
export const PROBLEMS = {
  link: ['Link inválido', 'O endereço do vídeo não existe mais.'],
  indisponivel: ['Vídeo indisponível', 'A fonte tirou o vídeo do ar ou está com defeito.'],
  conexao: ['Erro de conexão', 'Não foi possível falar com o servidor do vídeo.'],
  offline: ['Sem internet', 'Verifique a rede deste aparelho.'],
  lento: ['Fonte lenta', 'O vídeo não começou em 30 segundos.'],
  formato: ['Formato incompatível', 'Este aparelho não consegue decodificar o vídeo.'],
  autenticacao: ['Acesso negado', 'A fonte exige login ou não libera este vídeo.'],
  protegido: ['Conteúdo protegido', 'O vídeo tem proteção (DRM) e só toca no aplicativo oficial.'],
  interrompida: ['Transmissão interrompida', 'O vídeo parou de chegar.'],
  recusada: ['Fonte não autorizada', 'O Nexus Play só toca vídeos de fontes autorizadas.'],
  externo: ['Vídeo indisponível aqui', 'O dono do vídeo só permite assistir no site oficial.'],
};
const byStatus = (n) => (n === 401 || n === 403 || n === 407 || n === 451 ? 'autenticacao' : n === 404 || n === 410 ? 'link' : n >= 400 ? 'indisponivel' : '');

/** Classifica na hora, só com o que o player informou. raw = { code?, http?, kind?, detail?, started? } */
export function classify(raw) {
  if (!navigator.onLine) return 'offline';
  if (raw.kind) return raw.kind;
  if (raw.http) { const k = byStatus(raw.http); if (k) return k; }
  if (raw.code === 3) return 'formato';
  if (raw.code === 2) return raw.started ? 'interrompida' : 'conexao';
  if (raw.code === 4) return 'indisponivel'; // o navegador não separa "não existe" de "formato": investigate() confere
  return raw.started ? 'interrompida' : 'conexao';
}
/** Pergunta à própria fonte o que houve. Devolve { kind, detail? }, com detail em linguagem de usuário. */
export async function investigate(s, raw) {
  if (locals.has(s.src)) return { kind: 'formato', detail: 'O arquivo pode estar com defeito ou num formato que este aparelho não toca. Converta para MP4 (H.264) e adicione de novo.' };
  const kind = classify(raw);
  if (raw.kind || raw.http || !['indisponivel', 'conexao'].includes(kind)) return { kind };
  try {
    const p = providerOf(s);
    if (p.id === 'archive') {
      const c = await p.check(s);
      return c.ok ? { kind: 'indisponivel', detail: 'O vídeo existe no acervo, mas o servidor não entregou o arquivo.' } : c;
    }
    if (p.id === 'radios') { const c = await p.check(s); return c.ok ? { kind: 'indisponivel', detail: 'O servidor da rádio respondeu, mas o som não chegou.' } : c; }
    const r = await fetchTimeout(urlOf(s), { headers: { Range: 'bytes=0-1' } }, 8000);
    if (!r.ok) return { kind: byStatus(r.status) || kind, detail: `O servidor respondeu com o código ${r.status}.` };
    return { kind: raw.code === 4 ? 'formato' : kind };
  } catch { return { kind: navigator.onLine ? 'conexao' : 'offline' }; }
}
/** Confere uma fonte agora (página Teste do player). */
export async function checkSource(p) {
  try {
    if (p.check) return await p.check(p.sample || {});
    const r = await fetchTimeout(urlOf(p.sample), { method: 'HEAD', cache: 'no-store' }, 8000);
    return r.ok ? { ok: true } : { kind: byStatus(r.status) || 'indisponivel' };
  } catch { return { kind: navigator.onLine ? 'conexao' : 'offline' }; }
}
