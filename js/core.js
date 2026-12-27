// Utilidades: cache, armazenamento, formatação e componentes visuais.
import { CONFIG } from './config.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const stripHtml = (h) => String(h ?? '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').trim();

/* ---------- Armazenamento seguro ---------- */
const ls = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* cheio ou bloqueado */ } },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};
export const storage = ls;

/* ---------- Dados de cada perfil ----------
   Biblioteca, histórico, gostos e times são de cada perfil. O perfil original (p1) usa as chaves de sempre,
   então nada do que já estava salvo muda de lugar; os outros usam a mesma chave com o id do perfil. */
export const PROFILE_KEYS = ['np:mylist', 'np:favoritos', 'np:historico', 'np:assistidos', 'np:generos', 'np:resume', 'np:times', 'np:avisos', 'np:buscas', 'np:legenda'];
const keyFor = (k, id) => (id === 'p1' ? k : `${k}@${id}`);
const profileId = () => { const id = ls.get('np:profile', 'p1'), l = ls.get('np:profiles', null); return !l?.length || l.some((p) => p.id === id) ? id : l[0].id; };
export const mine = {
  get: (k, d) => ls.get(keyFor(k, profileId()), d),
  set: (k, v) => ls.set(keyFor(k, profileId()), v),
  drop: (id) => PROFILE_KEYS.forEach((k) => ls.del(keyFor(k, id))),
};
// Antes, todos os perfis dividiam a mesma lista: na primeira vez, cada perfil que já existia leva uma cópia dela
if (!ls.get('np:porperfil', false)) {
  for (const { id } of ls.get('np:profiles', []) || []) if (id !== 'p1') for (const k of PROFILE_KEYS) { const v = ls.get(k); if (v != null && ls.get(keyFor(k, id)) == null) ls.set(keyFor(k, id), v); }
  ls.set('np:porperfil', true);
}

export function getSetting(k) {
  const s = ls.get('np:settings', {});
  // Chave vazia salva neste aparelho não pode apagar a configurada no site
  const v = (k === 'tmdbKey' ? s[k] || null : s[k]) ?? CONFIG[k];
  if (k === 'maxCertification') { const cap = ageCap(); if (cap && CERTS.indexOf(cap) < CERTS.indexOf(v)) return cap; }
  return v;
}

/* ---------- Faixa etária da Google Play (ECA Digital), só no app Android ----------
   Usada apenas para limitar a classificação indicativa de crianças e adolescentes.
   Não é enviada a nenhum servidor. O PIN continua valendo para o resto do controle parental. */
export const CERTS = ['L', '10', '12', '14', '16', '18'];
export function capForAge(lower, upper) {
  if (lower == null && upper == null) return null;
  const top = upper ?? Infinity;
  if (top <= 12) return '10';   // até 12 anos
  if (top <= 15) return '12';   // 13 a 15 anos
  if (top <= 17) return '16';   // 16 e 17 anos
  return null;                  // 18 ou mais: vale a configuração do perfil
}
export function ageCap() { const a = ls.get('np:agesignal', null); return a ? capForAge(a.lower, a.upper) : null; }
export function ageSignal() { return ls.get('np:agesignal', null); }
export function applyAgeSignal(sig) {
  if (!sig || sig.status !== 'shared') return false; // sem resposta nova: mantém a última proteção conhecida
  const prev = ls.get('np:agesignal', null);
  ls.set('np:agesignal', { lower: sig.lower ?? null, upper: sig.upper ?? null, source: sig.source || '', at: Date.now() });
  return !prev || prev.lower !== (sig.lower ?? null) || prev.upper !== (sig.upper ?? null);
}
/* ---------- Perfil infantil ----------
   Nele, só aparece e só toca o que tem classificação conhecida e dentro do limite do perfil.
   Classificação desconhecida conta como proibida. Nos outros perfis, nada muda. */
export function kids() {
  const l = ls.get('np:profiles', null), id = ls.get('np:profile', 'p1');
  return !!(l?.find((p) => p.id === id) || l?.[0])?.kids;
}
/** O título (ou vídeo salvo) pode aparecer neste perfil? */
export const kidsOk = (it) => !kids() || (!!it && certAllowed(it.cert));
export const kidsBlocked = () => empty('Este conteúdo não está disponível no perfil infantil.', '<a class="btn gold" href="#/">Voltar ao início</a>');
export function setSetting(k, v) { const s = ls.get('np:settings', {}); s[k] = v; ls.set('np:settings', s); }

/* ---------- Fetch com cache (memória + localStorage) ---------- */
const mem = new Map();
/** A pessoa pediu dados novos: o que foi guardado até agora só volta a valer se a fonte não responder.
    O TVmaze fica de fora, porque limita as consultas e a tela levaria muito tempo para montar. */
export const expireCache = () => ls.set('np:atualizado', Date.now());
const inflight = new Map();
function pruneCache() {
  try {
    const keys = Object.keys(localStorage).filter((k) => k.startsWith('np:c:'));
    const items = keys.map((k) => [k, ls.get(k)?.t || 0]).sort((a, b) => a[1] - b[1]);
    items.slice(0, Math.ceil(items.length / 2)).forEach(([k]) => ls.del(k));
  } catch {}
}
// fetch com tempo limite: sem isso, uma fonte lenta deixa a tela carregando para sempre
export async function fetchTimeout(url, opts = {}, ms = 15000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { ...opts, signal: ac.signal });
    const body = await r.text(); // o limite vale também para o corpo da resposta
    return { ok: r.ok, status: r.status, json: () => JSON.parse(body) };
  } finally { clearTimeout(t); }
}
export async function cachedJson(url, { minutes = 60, headers, key, pick } = {}) {
  const ck = 'np:c:' + (key || url);
  const now = Date.now(), asked = url.includes('api.tvmaze.com') ? 0 : ls.get('np:atualizado', 0);
  const fresh = (r) => r && now - r.t < minutes * 60e3 && !(r.t < asked);
  const m = mem.get(ck);
  if (fresh(m)) return m.d;
  const stored = ls.get(ck);
  if (fresh(stored)) { mem.set(ck, stored); return stored.d; }
  if (inflight.has(ck)) return inflight.get(ck);
  const p = (async () => {
    try {
      const r = await fetchTimeout(url, { headers });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = pick ? pick(r.json()) : r.json(); // pick: guarda só o que a tela usa (as respostas brutas enchem a memória do aparelho)
      const rec = { t: Date.now(), d };
      mem.set(ck, rec);
      try { localStorage.setItem(ck, JSON.stringify(rec)); } catch { pruneCache(); }
      return d;
    } catch (e) {
      if (stored) return stored.d; // dado antigo é melhor que nada (offline)
      throw e;
    } finally { inflight.delete(ck); }
  })();
  inflight.set(ck, p);
  return p;
}

// Fila com limite de taxa (TVmaze: 20 chamadas / 10 s), com prioridade para o que a tela pede agora
export function rateLimited(perWindow, windowMs) {
  const stamps = [], waiting = [];
  let timer = null;
  const pump = () => {
    timer = null;
    const now = Date.now();
    while (stamps.length && now - stamps[0] > windowMs) stamps.shift();
    while (waiting.length && stamps.length < perWindow) { stamps.push(Date.now()); const j = waiting.shift(); j.fn().then(j.res, j.rej); }
    if (waiting.length && !timer) timer = setTimeout(pump, windowMs - (Date.now() - stamps[0]) + 20);
  };
  return function run(fn, prio = 0) {
    return new Promise((res, rej) => {
      const job = { fn, res, rej, prio };
      const i = waiting.findIndex((w) => w.prio < prio);
      i < 0 ? waiting.push(job) : waiting.splice(i, 0, job);
      pump();
    });
  };
}

/* ---------- Datas (horário de Brasília) ---------- */
const TZ = CONFIG.timezone;
export const fmtTime = (d) => new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(d));
export const fmtDate = (d, opts = { day: '2-digit', month: 'short', year: 'numeric' }) => {
  if (!d) return '';
  const dt = /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(d + 'T12:00:00') : new Date(d);
  return new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, ...opts }).format(dt);
};
export function ymdBR(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 864e5);
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  return p; // AAAA-MM-DD
}
export const todayBR = () => ymdBR(0);
export const yearOf = (d) => (d ? String(d).slice(0, 4) : '');
/** Curta ou média: menos de 1 hora. Fica separado dos longas em todas as listas de filmes que tocam no app. */
export const isShort = (x) => !!x.minutes && x.minutes < 60;
export const fmtRuntime = (m) => (m ? (m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}min` : `${m} min`) : '');

/* ---------- Biblioteca do perfil: assistir depois, favoritos, assistidos e histórico ---------- */
const saved = (key) => ({
  raw: () => mine.get(key, []),
  // O perfil infantil só vê o que tem classificação permitida; o resto continua guardado, sem aparecer
  all() { return this.raw().filter(kidsOk); },
  has(id) { return this.all().some((x) => x.id === id); },
  /** Põe ou tira da lista. Devolve true quando ficou na lista. */
  toggle({ id, title, poster, kind, year, href, g, cert }) {
    const list = this.raw(), i = list.findIndex((x) => x.id === id);
    if (i >= 0) list.splice(i, 1); else list.unshift({ id, title, poster, kind, year, href, g, cert, added: Date.now() });
    mine.set(key, list);
    return i < 0;
  },
});
export const myList = saved('np:mylist');
export const favs = saved('np:favoritos');
export const seen = saved('np:assistidos');
export const history = {
  raw: () => mine.get('np:historico', []),
  all() { return this.raw().filter(kidsOk); },
  add(r) {
    mine.set('np:historico', [{ ...r, at: Date.now() }, ...this.raw().filter((x) => x.id !== r.id)].slice(0, 100));
    // Filme do acervo visto até o fim aqui no app entra sozinho em "Assistidos"
    if (r.done && r.href?.startsWith('#/classico/')) { const id = 'classic-' + decodeURIComponent(r.href.slice(11)); if (!seen.has(id)) seen.toggle({ id, title: r.title, poster: r.poster, kind: 'classic', href: r.href, cert: r.cert }); }
  },
  remove(id) { mine.set('np:historico', id ? this.raw().filter((x) => x.id !== id) : []); },
};
// Botões das fichas: [lista, texto ligado, texto desligado, aviso ao pôr, aviso ao tirar]
export const SAVE = {
  list: [myList, '✓ Salvo para depois', '+ Salvar para depois', 'Salvo na sua biblioteca', 'Removido dos salvos'],
  fav: [favs, '♥ Favorito', '♡ Favoritar', 'Adicionado aos favoritos', 'Removido dos favoritos'],
  seen: [seen, '✓ Já assisti', 'Marcar como assistido', 'Marcado como assistido', 'Tirado dos assistidos'],
};
// O TVmaze informa o gênero em inglês; os gostos usam os números do TMDB
const GENRE_ID = { Action: 28, Adventure: 12, Comedy: 35, Crime: 80, Drama: 18, Family: 10751, Children: 10751, Fantasy: 14, History: 36, Mystery: 9648, Romance: 10749, 'Science-Fiction': 878, Thriller: 53, War: 10752, Western: 37, Music: 10402 };
export function saveBtns(it, kinds = ['list', 'fav', 'seen']) {
  const g = (it.genres || []).map((x) => (typeof x === 'number' ? x : GENRE_ID[x])).filter(Boolean);
  const d = esc(JSON.stringify({ id: it.id, title: it.title, poster: it.poster, kind: it.kind, year: it.year, href: it.href, cert: it.cert, ...(g.length ? { g } : {}) }));
  return kinds.map((k) => { const [l, on, off] = SAVE[k], has = l.has(it.id); return `<button class="btn ghost" data-save="${k}" data-item="${d}" aria-pressed="${has}">${has ? on : off}</button>`; }).join('');
}

/* ---------- Disponibilidade ---------- */
export const AVAIL = {
  here: { label: '▶ Assistir aqui', cls: 'here', long: 'Disponível para assistir aqui, grátis' },
  listen: { label: '▶ Ouvir aqui', cls: 'here', long: 'Disponível para ouvir aqui, grátis' },
  free: { label: 'Grátis fora do app', cls: 'free', long: 'Grátis em outra plataforma' },
  sub: { label: 'Assinatura', cls: 'sub', long: 'Em outra plataforma, por assinatura' },
  alugar: { label: 'Alugar', cls: 'rent rental', long: 'Para alugar numa loja oficial' },
  rent: { label: 'Aluguel/compra', cls: 'rent', long: 'Em outra plataforma, para alugar ou comprar' },
  cinema: { label: 'Nos cinemas', cls: 'cinema', long: 'Em cartaz no cinema' },
  soon: { label: 'Em breve', cls: 'soon', long: 'Ainda não disponível para assistir' },
  unknown: { label: 'Sem fonte', cls: 'unknown', long: 'Sem fonte de reprodução informada' },
};
const certAge = (c) => (/^A?L$/.test(c || '') ? 0 : parseInt(String(c || '').replace(/^A/, ''), 10)); // 'L' = 0, '12' = 12, desconhecida = NaN
/** Desconhecida: liberada nos perfis comuns, proibida no infantil. */
export const certAllowed = (c) => { const age = certAge(c); return Number.isNaN(age) ? !kids() : age <= certAge(getSetting('maxCertification')); };
export const certBadge = (c) => (c ? `<span class="cert c${esc(c)}" title="Classificação indicativa">${esc(c)}</span>` : '');

/* ---------- Cards ---------- */
// item: {id, kind:'movie'|'tv', title, poster, backdrop, year, rating, avail, platform, href}
export function card(item, { rank } = {}) {
  const a = item.avail ? AVAIL[item.avail] : null;
  const img = item.poster
    ? `<img loading="lazy" src="${esc(item.poster)}" alt="" onerror="this.remove()">`
    : '';
  return `<a class="card" href="${esc(item.href)}" data-id="${esc(item.id)}" data-nav>
    <div class="poster">${img}<span class="ph">${esc(item.title)}</span>
      ${rank ? `<span class="rank">${rank}</span>` : ''}
      ${a ? `<span class="badge ${a.cls}">${a.label}</span>` : ''}
      ${item.kind === 'classic' && item.minutes ? `<span class="dur">${isShort(item) ? 'Curta · ' : ''}${fmtRuntime(item.minutes)}</span>` : ''}
    </div>
    <div class="meta"><b>${esc(item.title)}</b><small>${esc([item.year, item.platform].filter(Boolean).join(' · '))}</small></div>
  </a>`;
}

export function shelf(title, items, { id, more, ranked, note } = {}) {
  const uniq = dedupe(items);
  if (!uniq.length) return '';
  return `<section class="shelf" ${id ? `id="${esc(id)}"` : ''}>
    <header><h2>${esc(title)}</h2>${note ? `<span class="note">${esc(note)}</span>` : ''}
      <span class="sp"></span>
      ${more ? `<a class="more" href="${esc(more)}">Ver tudo</a>` : ''}
      <button class="arrow" data-dir="-1" aria-label="Anterior">‹</button><button class="arrow" data-dir="1" aria-label="Próximo">›</button>
    </header>
    <div class="row">${uniq.map((it, i) => card(it, { rank: ranked ? i + 1 : 0 })).join('')}</div>
  </section>`;
}

export function grid(items) {
  const uniq = dedupe(items);
  return uniq.length ? `<div class="grid">${uniq.map((it) => card(it)).join('')}</div>` : empty('Nenhum título encontrado com esses filtros.');
}

export function dedupe(items) {
  const seen = new Set();
  return (items || []).filter((it) => {
    if (!it || !kidsOk(it)) return false; // toda fileira e grade passa por aqui
    const k = it.id;
    const t = (it.title || '').toLowerCase() + '|' + (it.kind || '');
    if (seen.has(k) || seen.has(t)) return false;
    seen.add(k); seen.add(t);
    return true;
  });
}

export const empty = (msg, extra = '') => `<div class="empty"><p>${esc(msg)}</p>${extra}</div>`;
export const loading = (n = 1) => Array.from({ length: n }, () => `<section class="shelf skel"><header><h2>&nbsp;</h2></header><div class="row">${'<div class="card"><div class="poster"></div></div>'.repeat(8)}</div></section>`).join('');
export const errorBox = (msg) => `<div class="empty err"><p>${esc(msg)}</p><button class="btn" onclick="location.reload()">Tentar novamente</button></div>`;

export function toast(msg) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = msg; t.classList.add('on');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 2200);
}

// Status verdadeiro de cada título (o botão ASSISTIR só existe quando há fonte real e autorizada no app)
export const STATUS = {
  watch: 'DISPONÍVEL PARA ASSISTIR', listen: 'DISPONÍVEL PARA OUVIR', free: 'GRATUITO', trailer: 'TRAILER DISPONÍVEL',
  other: 'DISPONÍVEL EM OUTRA PLATAFORMA', none: 'SEM FONTE DE REPRODUÇÃO',
};
export function statusRow(keys, note = '') {
  return `<div class="status" aria-label="Status do título">${keys.map((k) => `<span class="st st-${k}">${STATUS[k]}</span>`).join('')}</div>${note ? `<p class="stnote">${esc(note)}</p>` : ''}`;
}
