// Nexus External Connect: serviços oficiais onde um título está disponível e como abrir cada um.
// Nenhum serviço de assinatura libera a reprodução dentro de outros aplicativos: o Nexus Play mostra
// a disponibilidade (JustWatch, via TMDB) e abre o site ou aplicativo oficial. Nunca pede senha de terceiros.
import { esc } from './core.js';
import { CONFIG } from './config.js';
import { partnerUrl } from './planos.js';

const q = encodeURIComponent;
/**
 * match: nome informado pela fonte de disponibilidade.
 * search: endereço de busca do próprio serviço. Sem ele, abre a página inicial (home) e o app avisa.
 * finder: a página "home" já é a de busca do serviço, mas ela não aceita o título pelo endereço.
 * Antes disso tudo vem a página do próprio título, quando o código dele é conhecido (TITLE_ID e PAGE, abaixo).
 */
export const CONNECTORS = [
  { id: 'netflix', name: 'Netflix', kind: 'Assinatura', match: /^netflix/i, home: 'https://www.netflix.com/br/', search: (t) => 'https://www.netflix.com/search?q=' + q(t) },
  { id: 'prime', name: 'Prime Video', kind: 'Assinatura, aluguel e compra', match: /^amazon (prime )?video|^prime video/i, home: 'https://www.primevideo.com/', search: (t) => 'https://www.primevideo.com/search?phrase=' + q(t) },
  { id: 'disney', name: 'Disney+', kind: 'Assinatura', match: /^disney/i, home: 'https://www.disneyplus.com/pt-br' },
  { id: 'max', name: 'HBO Max', kind: 'Assinatura', match: /^(hbo )?max\b|^hbo/i, home: 'https://www.hbomax.com/br/pt' },
  { id: 'globoplay', name: 'Globoplay', kind: 'Assinatura e parte grátis', match: /^globoplay/i, home: 'https://globoplay.globo.com/', search: (t) => 'https://globoplay.globo.com/busca/?q=' + q(t) },
  { id: 'paramount', name: 'Paramount+', kind: 'Assinatura', match: /^paramount/i, home: 'https://www.paramountplus.com/br/search/', finder: true },
  { id: 'apple', name: 'Apple TV', kind: 'Assinatura, aluguel e compra', match: /^apple tv|^itunes/i, home: 'https://tv.apple.com/br', search: (t) => 'https://tv.apple.com/br/search?term=' + q(t) },
  { id: 'youtube', name: 'YouTube', kind: 'Grátis, aluguel e compra', match: /^youtube/i, home: 'https://www.youtube.com/', search: (t) => 'https://www.youtube.com/results?search_query=' + q(t) },
  { id: 'google', name: 'Google TV', kind: 'Aluguel e compra', match: /^google play/i, home: 'https://play.google.com/store/movies', search: (t) => 'https://play.google.com/store/search?c=movies&q=' + q(t) },
  { id: 'mercado', name: 'Mercado Play', kind: 'Grátis com anúncios', match: /^mercado ?play/i, home: 'https://play.mercadolivre.com.br/' },
  { id: 'pluto', name: 'Pluto TV', kind: 'Grátis com anúncios', match: /^pluto/i, home: 'https://pluto.tv/br', search: (t) => 'https://pluto.tv/br/search?q=' + q(t) },
  { id: 'netmovies', name: 'NetMovies', kind: 'Grátis com anúncios', match: /^netmovies/i, home: 'https://www.netmovies.com.br/' },
  { id: 'plex', name: 'Plex', kind: 'Grátis com anúncios', match: /^plex/i, home: 'https://watch.plex.tv/', search: (t) => 'https://watch.plex.tv/pt-BR/search?q=' + q(t) },
  { id: 'claro', name: 'Claro tv+', kind: 'Assinatura e aluguel', match: /^claro/i, home: 'https://www.clarotvmais.com.br/', search: (t) => 'https://www.clarotvmais.com.br/busca?q=' + q(t) },
  { id: 'looke', name: 'Looke', kind: 'Assinatura e aluguel', match: /^looke/i, home: 'https://www.looke.com.br/', search: (t) => 'https://www.looke.com.br/search?q=' + q(t) },
  { id: 'crunchyroll', name: 'Crunchyroll', kind: 'Assinatura', match: /^crunchyroll/i, home: 'https://www.crunchyroll.com/pt-br', search: (t) => 'https://www.crunchyroll.com/pt-br/search?q=' + q(t) },
  { id: 'mubi', name: 'MUBI', kind: 'Assinatura', match: /^mubi/i, home: 'https://mubi.com/pt/br', search: (t) => 'https://mubi.com/pt/br/search/films?query=' + q(t) },
  { id: 'oldflix', name: 'Oldflix', kind: 'Assinatura', match: /^oldflix/i, home: 'https://oldflix.com.br/' },
  { id: 'belasartes', name: 'Belas Artes à La Carte', kind: 'Assinatura', match: /^belas artes/i, home: 'https://www.belasartesalacarte.com.br/' },
];
/** Formato do código de um título em cada serviço (vem do Wikidata, conferido em scripts/links-diretos.mjs). */
export const TITLE_ID = {
  netflix: /^\d{5,10}$/, disney: /^(entity-[0-9a-f-]{36}|(movies\/wd|series\/wp)\/[A-Za-z0-9]{8,16})$/, max: /^[\w:/-]{10,90}$/, prime: /^[A-Z0-9]{10,30}$/, apple: /^umc\.cmc\.[a-z0-9]{15,40}$/,
  globoplay: /^[A-Za-z0-9]{6,14}$/, crunchyroll: /^[A-Z0-9]{8,12}$/, mubi: /^\d{1,8}$/,
};
/** Endereço da página do próprio título. kind = movie ou tv. */
const PAGE = {
  netflix: (i) => 'https://www.netflix.com/title/' + i, disney: (i) => 'https://www.disneyplus.com/' + (i.startsWith('entity-') ? 'browse/' : '') + i,
  max: (i) => 'https://play.hbomax.com/' + i, prime: (i) => 'https://www.primevideo.com/detail/' + i, apple: (i, kind) => `https://tv.apple.com/br/${kind === 'tv' ? 'show' : 'movie'}/${i}`,
  globoplay: (i) => `https://globoplay.globo.com/-/t/${i}/`, crunchyroll: (i) => 'https://www.crunchyroll.com/pt-br/series/' + i, mubi: (i) => 'https://mubi.com/films/' + i,
};
export const titlePage = (con, id, kind) => (id && PAGE[con] && TITLE_ID[con].test(id) ? PAGE[con](id, kind) : '');
export const connectorOf = (name) => CONNECTORS.find((c) => c.match.test(name || ''));
const CHANNEL = /\s+(amazon|apple tv) channel$/i;
// "X Amazon Channel": o conteúdo é de X, mas a assinatura e a reprodução são dentro do Prime Video
const openedBy = (name) => { const via = CHANNEL.exec(name); return via ? CONNECTORS.find((c) => c.id === (/amazon/i.test(via[1]) ? 'prime' : 'apple')) : connectorOf(name); };
/** Serviços (id) que oferecem o título em um país, em qualquer modalidade. */
export const connectorsIn = (wp, kinds = KINDS.map(([k]) => k)) => [...new Set(kinds.flatMap((k) => (wp?.[k] || []).map((p) => openedBy(p.provider_name)?.id)).filter(Boolean))];
const KINDS = [['free', 'free', 'Grátis'], ['ads', 'free', 'Grátis com anúncios'], ['flatrate', 'sub', 'Assinatura'], ['rent', 'rent', 'Aluguel'], ['buy', 'rent', 'Compra']];
const same = (n) => n.replace(/\bplus\b/gi, '+').replace(/\s*\+/g, '+').replace(/\s+(standard |basic )?with ads$|\s+premium$|\s+standard$/i, '').trim();

/**
 * Opções externas de um título: uma por serviço, na ordem grátis, assinatura, aluguel, compra.
 * wp = resposta "watch/providers" do Brasil; extra = { official, platform } para séries com site oficial
 * e { links, kind } com o código do título em cada serviço (montado em scripts/links-diretos.mjs).
 */
export function externalOptions(title, wp = {}, extra = {}) {
  const out = new Map(), justwatch = wp?.link || '';
  for (const [key, avail, label] of KINDS) {
    for (const p of wp?.[key] || []) {
      const via = CHANNEL.exec(p.provider_name), base = same(p.provider_name.replace(CHANNEL, ''));
      const con = openedBy(p.provider_name);
      const name = via ? `${base} (canal no ${con.name})` : con?.name || base;
      const old = out.get(name);
      if (old) { if (!old.offers.includes(label)) old.offers.push(label); continue; }
      out.set(name, { name, base, via: !!via, avail, offers: [label], logo: p.logo_path, region: CONFIG.region, ...target(con, title, justwatch, extra) });
    }
  }
  // Canal dentro de outro serviço só aparece quando o serviço próprio não está na lista
  const own = new Set([...out.values()].filter((o) => !o.via).map((o) => o.base));
  const list = [...out.values()].filter((o) => !o.via || !own.has(o.base));
  if (!list.length && extra.official && /^https?:/.test(extra.official)) list.push({ name: extra.platform || 'Site oficial', avail: 'other', offers: ['Site oficial'], url: extra.official, how: 'official' });
  return list;
}
function target(con, title, justwatch, { links, kind }) {
  const page = con && titlePage(con.id, links?.[con.id], kind);
  if (page) return { con: con.id, url: partnerUrl(con.id, page), how: 'title' };
  if (con?.search) return { con: con.id, url: partnerUrl(con.id, con.search(title)), how: 'search' };
  if (con) return { con: con.id, url: partnerUrl(con.id, con.home), how: con.finder ? 'finder' : 'home' };
  return { url: justwatch || 'https://www.justwatch.com/br/busca?q=' + q(title), how: 'justwatch' };
}
const HOW = {
  title: (o) => `Abre a página deste título em ${o.name}.`, finder: (o) => `Abre a busca de ${o.name}. Digite o título lá.`,
  search: (o) => `Abre ${o.name}, já procurando este título.`, home: (o) => `Abre a página inicial de ${o.name}. Procure o título lá.`,
  official: () => 'Abre o site oficial da série.', justwatch: () => 'Abre a página do título com o caminho para o serviço.',
};

/**
 * Botão principal de um título. Só existem quatro situações:
 * here = ASSISTIR AGORA (toca aqui) · free = ASSISTIR GRATUITAMENTE (serviço grátis) · open = ABRIR SERVIÇO · none = INDISPONÍVEL
 * Em "open", quando uma loja oficial aluga o título, aparece também ALUGAR EM (loja), para quem não assina o serviço.
 */
export function primary(here, options) {
  if (here) return { state: 'here', html: '<button class="btn gold" data-watch="here">▶ Assistir agora</button>', note: 'Filme completo e grátis, toca aqui no Nexus Play.' };
  const free = options.find((o) => o.avail === 'free'), o = free || options[0];
  if (free) return { state: 'free', html: link(o, `Assistir gratuitamente: ${o.name}`, 'gold'), note: `Grátis em ${o.name}. ${HOW[o.how](o)}` };
  const shop = rentalOf(options, o);
  if (shop && o.avail === 'rent') return { state: 'open', html: rentLink(shop), note: `Para alugar, sem assinatura. O pagamento e o filme ficam na loja. ${HOW[shop.how](shop)}` };
  if (o) return { state: 'open', html: link(o, 'Abrir ' + o.name, '') + (shop ? rentLink(shop) : ''), note: `${{ sub: 'Precisa de assinatura', rent: 'Precisa alugar ou comprar', other: 'Fica no serviço oficial' }[o.avail]}. ${HOW[o.how](o)}${shop ? ' Não assina? Dá para alugar só este título.' : ''}` };
  return { state: 'none', html: '<span class="btn disabled" data-watch="none">Indisponível</span>', note: 'Nenhum serviço confirmado no Brasil agora.' };
}
/** Loja que aluga o título: de preferência uma diferente do serviço principal e que abra direto na página dele. */
function rentalOf(options, main) {
  const rank = (o) => (o === main && main.avail !== 'rent' ? 2 : 0) + (o.how === 'title' ? 0 : 1);
  return options.filter((o) => o.offers.includes('Aluguel')).sort((a, b) => rank(a) - rank(b))[0];
}
const rentLink = (o) => `<a class="btn gold" data-watch="rent" href="${esc(o.url)}" target="_blank" rel="noopener">Alugar em ${esc(o.name)} ↗</a>`;
const link = (o, text, cls) => `<a class="btn ${cls}" data-watch="${o.avail === 'free' ? 'free' : 'open'}" href="${esc(o.url)}" target="_blank" rel="noopener">${esc(text)} ↗</a>`;

const COUNTRY = { US: 'Estados Unidos', PT: 'Portugal', AR: 'Argentina', MX: 'México', ES: 'Espanha', GB: 'Reino Unido' };
export const COUNTRIES = Object.keys(COUNTRY);
/** Tabela "Onde assistir": serviço, preço, se toca aqui ou abre fora, e outros países. */
export function whereBox(here, options, all = {}, img = () => '') {
  const row = (name, price, how, btn, logo) => `<div class="wrow"><div class="wsv">${logo ? `<img src="${esc(img(logo))}" alt="" onerror="this.remove()">` : ''}<b>${esc(name)}</b></div><span>${esc(price)}</span><span>${esc(how)}</span>${btn}</div>`;
  const rows = [
    ...(here ? [row('Nexus Play', 'Grátis', 'Toca aqui no app', '<button class="btn sm gold" data-watch="here">▶ Assistir</button>')] : []),
    ...options.map((o) => row(o.name, o.offers.join(', '), o.how === 'title' ? 'Abre direto no título' : 'Abre fora do app', `<a class="btn sm" href="${esc(o.url)}" target="_blank" rel="noopener">Abrir ↗</a>`, o.logo)),
  ];
  const others = COUNTRIES.map((c) => {
    const w = all[c]; if (!w) return '';
    const names = [...new Set([...(w.free || []), ...(w.ads || []), ...(w.flatrate || [])].filter((p) => !CHANNEL.test(p.provider_name)).map((p) => connectorOf(p.provider_name)?.name || same(p.provider_name)))].slice(0, 6);
    return names.length ? `<li><b>${COUNTRY[c]}:</b> ${esc(names.join(', '))}</li>` : '';
  }).join('');
  if (!rows.length && !others) return '';
  return `<section class="sect" id="onde"><h2>Onde assistir no Brasil</h2>${rows.length ? `<div class="wtab">${rows.join('')}</div>` : '<p class="muted">Nenhum serviço confirmado no Brasil agora.</p>'}
    ${others ? `<details class="wmore"><summary>Em outros países</summary><ul>${others}</ul><p class="muted small">Só para consulta: cada serviço respeita o país de quem assiste.</p></details>` : ''}
    <p class="muted small">${options.some((o) => o.how !== 'official') || others ? 'Disponibilidade: JustWatch, via TMDB. ' : ''}Aparecer na lista não quer dizer que o título toca dentro do Nexus Play.</p></section>`;
}
/** Atalhos para procurar um texto direto nos serviços que aceitam busca por endereço. */
export const searchLinks = (text) => CONNECTORS.filter((c) => c.search).map((c) => `<a class="btn sm" href="${esc(partnerUrl(c.id, c.search(text)))}" target="_blank" rel="noopener">${esc(c.name)} ↗</a>`).join('');
