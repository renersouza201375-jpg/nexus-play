// Nexus Music: rádios oficiais, podcasts, audiolivros e música livre, tudo tocando no player do app.
// Dados: data/audio.json (escolha e autorização) e data/audio-itens.json (faixas e episódios, gerado por scripts/build-audio.mjs).
import { $, $$, esc, grid, empty, storage, saveBtns, statusRow, kids, kidsBlocked, fmtDate, fmtRuntime } from './core.js';
import { registerAudio } from './fontes.js';
import { openPlayer } from './player.js';

const json = (f) => fetch('data/' + f).then((r) => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); });
const file = (id, f) => `https://archive.org/download/${encodeURIComponent(id)}/${f.split('/').map(encodeURIComponent).join('/')}`;
const PD = 'Gravação em domínio público, conforme a ficha do acervo', CC = 'Licença livre Creative Commons (atribuição, mesma licença)';

let libP;
/** Tudo o que toca como áudio. Itens fora do ar na fonte continuam na lista, mas sem botão de ouvir. */
const audioAll = () => (libP ||= Promise.all([json('audio.json'), json('audio-itens.json').catch(() => ({ itens: {}, podcasts: {} }))]).then(([d, got]) => {
  const radios = d.radios.map((r) => ({ ...r, source: r.embed ? { embed: r.embed, auth: r.auth, live: true, audio: true } : { src: r.src, format: r.format, key: 'radio:' + r.id, auth: r.auth, live: true, audio: true } }));
  const items = d.itens.map((i) => {
    const g = got.itens?.[i.id], auth = i.licenca === 'cc' ? CC : PD, slow = navigator.connection?.saveData;
    const list = (g?.list || []).map((t) => {
      const vs = [{ src: file(i.id, t.file), label: 'qualidade normal' }, ...(t.low ? [{ src: file(i.id, t.low), label: 'menor consumo de dados' }] : [])].map((v) => ({ ...v, format: 'mp3', auth, audio: true }));
      if (slow) vs.reverse();
      return { title: t.title, s: t.s, source: { ...vs[0], key: file(i.id, t.file), alternatives: vs.slice(1) } };
    });
    return { ...i, slug: i.id, list, off: g?.ok === false ? g.why : list.length ? '' : 'As faixas ainda não foram conferidas na fonte.', poster: 'https://archive.org/services/img/' + encodeURIComponent(i.id), site: 'https://archive.org/details/' + i.id, auth };
  });
  const podcasts = d.podcasts.filter((p) => got.podcasts?.[p.id]?.list?.length).map((p) => {
    const g = got.podcasts[p.id], auth = `Episódio distribuído publicamente por ${p.artist} (RSS do programa)`;
    return { ...p, tipo: 'podcast', slug: p.id, overview: g.sum, poster: g.img, auth: g.fora ? `O áudio de ${p.artist} só toca no site oficial` : auth, off: '', fora: !!g.fora, site: g.site || '', list: g.list.map((e) => ({ title: e.title, s: e.s, date: e.date, sum: e.sum, source: g.fora ? null : { src: e.src, format: 'mp3', key: e.src, auth, audio: true } })) };
  });
  registerAudio(radios.map((r) => r.source), podcasts.flatMap((p) => p.list.map((e) => e.source).filter(Boolean)));
  const all = [...podcasts, ...items].map((x) => ({ ...x, id: 'audio-' + x.slug, kind: 'audio', cert: x.infantil ? 'L' : '', href: '#/audio/' + encodeURIComponent(x.slug), avail: x.off ? 'unknown' : x.fora ? 'free' : 'listen', platform: x.artist }));
  return { radios, all, podcasts: all.filter((x) => x.tipo === 'podcast').sort((a, b) => a.fora - b.fora), livros: all.filter((x) => x.tipo === 'livro'), musica: all.filter((x) => x.tipo === 'musica') };
}).catch((e) => { libP = null; throw e; }));
/** No perfil infantil ficam só os itens marcados como "infantil" em data/audio.json: rádio, podcast e livro não têm classificação indicativa. */
export const audioLib = () => audioAll().then((d) => {
  if (!kids()) return d;
  const f = (l) => l.filter((x) => x.infantil);
  return { radios: [], all: f(d.all), podcasts: [], livros: f(d.livros), musica: f(d.musica) };
});

const playRadio = (r) => openPlayer(r.source, { title: r.title, sub: r.genre, itemHref: '#/musica/radios', fallback: r.site, color: r.color });
function playTrack(it, i) {
  const t = it.list[i], next = it.list[i + 1];
  storage.set('np:audio:' + it.slug, i);
  return openPlayer(t.source, { title: t.title, sub: `${it.title} · ${it.artist}`, poster: it.poster, itemHref: it.href, cert: it.cert, fallback: it.site || undefined, next: next ? { label: next.title, run: () => playTrack(it, i + 1) } : null });
}
/** "Continuar" e histórico: reabre a faixa com a sequência dela. Devolve false quando não é um áudio desta lista. */
export async function resumeAudio(r) {
  if (!r.source?.audio) return false;
  const lib = await audioLib().catch(() => null); if (!lib) return false;
  const rad = lib.radios.find((x) => (x.source.key && x.source.key === r.source.key) || (x.embed && x.embed === r.source.embed));
  if (rad) { playRadio(rad); return true; }
  for (const it of lib.all) { const i = it.list.findIndex((t) => t.source?.key === r.source.key); if (i >= 0) { playTrack(it, i); return true; } }
  return false;
}
export const radioTile = (r) => `<button class="channel live-tile" data-radio="${esc(r.id)}" style="--c:${esc(r.color)}"><span class="clogo">${esc(r.title)}</span><span class="cinfo"><b>${esc(r.title)}</b><small>${esc(r.genre)}</small></span><span class="tag live">Ao vivo</span></button>`;
document.addEventListener('click', (e) => { const b = e.target.closest('[data-radio]'); if (b) audioLib().then((l) => { const r = l.radios.find((x) => x.id === b.dataset.radio); if (r) playRadio(r); }); });

const norm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Rádios, podcasts, audiolivros e músicas que combinam com a busca. */
export async function searchAudio(q) {
  const l = await audioLib(), n = norm(q), hit = (x) => norm([x.title, x.artist, x.genre, x.overview].join(' ')).includes(n);
  return { radios: l.radios.filter(hit), items: l.all.filter((x) => !x.off && (hit(x) || x.list.some((t) => norm(t.title).includes(n)))) };
}

const TABS = [['radios', 'Rádios'], ['podcasts', 'Podcasts'], ['livros', 'Audiolivros'], ['musica', 'Música livre'], ['servicos', 'Spotify e outros']];
const enc = encodeURIComponent;
// Serviços de música não liberam as faixas completas para outros aplicativos: o app abre a busca oficial de cada um
export const MUSIC_SERVICES = [
  { name: 'Spotify', home: 'https://open.spotify.com/', search: (t) => 'https://open.spotify.com/search/' + enc(t) },
  { name: 'YouTube Music', home: 'https://music.youtube.com/', search: (t) => 'https://music.youtube.com/search?q=' + enc(t) },
  { name: 'Deezer', home: 'https://www.deezer.com/br/', search: (t) => 'https://www.deezer.com/search/' + enc(t) },
  { name: 'Apple Music', home: 'https://music.apple.com/br/', search: (t) => 'https://music.apple.com/br/search?term=' + enc(t) },
  { name: 'Amazon Music', home: 'https://music.amazon.com.br/', search: (t) => 'https://music.amazon.com.br/search/' + enc(t) },
];
const SUB = {
  radios: 'Emissoras públicas ao vivo, no sinal oficial de cada uma.',
  podcasts: 'Programas de emissoras públicas, universidades e institutos de ciência, com episódios novos várias vezes ao dia.',
  livros: 'Clássicos da língua portuguesa lidos por voluntários do projeto LibriVox.',
  musica: 'Gravações completas em domínio público ou de licença livre.',
  servicos: 'As músicas destes serviços só tocam no aplicativo oficial. O Nexus Play abre a busca já pronta e nunca pede sua senha.',
};
export async function music(el, sub) {
  const tabs = kids() ? TABS.filter(([t]) => t === 'livros' || t === 'musica') : TABS;
  const tab = tabs.some(([t]) => t === sub) ? sub : kids() ? 'musica' : 'radios';
  el.innerHTML = `<div class="phead"><div><h1>Música e áudio</h1><p>${esc(SUB[tab])}</p></div></div>
    <nav class="tabs">${tabs.map(([t, n]) => `<a class="tab${t === tab ? ' on' : ''}" href="#/musica/${t}" data-nav>${n}</a>`).join('')}</nav><div id="mu"></div>`;
  $('.tab.on', el).scrollIntoView({ block: 'nearest', inline: 'center' });
  const box = $('#mu', el);
  if (tab === 'servicos') {
    box.innerHTML = `<form class="filters open" id="mu-f"><div class="selects"><label class="grow">Música, artista ou álbum<input id="mu-q" type="search" placeholder="Ex.: Tom Jobim" autocomplete="off" enterkeyhint="search"></label></div></form><div class="acts" id="mu-l"></div><p class="muted small">Abre fora do app, no aplicativo ou site oficial de cada serviço.</p>`;
    const draw = () => { const q = $('#mu-q', el).value.trim(); $('#mu-l', el).innerHTML = MUSIC_SERVICES.map((s) => `<a class="btn" href="${esc(q ? s.search(q) : s.home)}" target="_blank" rel="noopener">${q ? 'Procurar no' : 'Abrir'} ${esc(s.name)} ↗</a>`).join(''); };
    $('#mu-q', el).oninput = draw; $('#mu-f', el).onsubmit = (e) => { e.preventDefault(); $('#mu-l a', el).focus(); };
    return draw();
  }
  let lib; try { lib = await audioLib(); } catch { box.innerHTML = empty('A lista de áudio não carregou. Verifique a conexão e tente de novo.', '<button class="btn" onclick="location.reload()">Tentar novamente</button>'); return; }
  if (!box.isConnected) return;
  if (tab === 'radios') { box.innerHTML = `<section class="sect"><div class="chgrid">${lib.radios.map(radioTile).join('')}</div></section>`; return; }
  const list = lib[tab], genres = [...new Set(list.map((x) => x.genre))];
  let g = '';
  const draw = () => {
    box.innerHTML = list.length ? `<div class="filters"><div class="chips">${['', ...genres].map((x) => `<button class="chip${x === g ? ' on' : ''}" data-g="${esc(x)}">${esc(x || 'Tudo')}</button>`).join('')}</div></div>${grid(list.filter((x) => !g || x.genre === g))}` : empty('Os programas estão sendo atualizados agora. Volte em alguns minutos.');
    $$('.chip', box).forEach((c) => c.onclick = () => { g = c.dataset.g; draw(); $('.chip.on', box).focus(); });
  };
  draw();
}

/** Página de um programa, livro ou álbum, com todas as faixas. */
export async function audioItem(el, slug) {
  const it = (await audioLib()).all.find((x) => x.slug === decodeURIComponent(slug));
  if (!it && kids()) { el.innerHTML = kidsBlocked(); return; }
  if (!it) { el.innerHTML = empty('Áudio não encontrado.', '<a class="btn" href="#/musica">Ver Música e áudio</a>'); return; }
  const pod = it.tipo === 'podcast', total = it.list.reduce((n, t) => n + t.s, 0), saved = pod ? 0 : Math.min(+storage.get('np:audio:' + it.slug, 0) || 0, Math.max(0, it.list.length - 1));
  const word = pod ? 'episódios' : 'faixas';
  el.innerHTML = `<div class="detail" style="--bg:url('${esc(it.poster)}')"><div class="shade"></div><div class="dwrap">
    <div class="dposter square"><img src="${esc(it.poster)}" alt="" onerror="this.remove()"></div>
    <div class="dinfo">${it.off ? statusRow(['none'], it.off) : it.fora ? statusRow(['other', 'free'], 'Grátis, no site oficial do programa.') : statusRow(['listen', 'free'], pod ? 'Toca aqui no Nexus Play.' : 'Completo, toca aqui no Nexus Play.')}<h1>${esc(it.title)}</h1>
      <p class="orig">${esc(it.artist)}</p>
      <p class="facts">${esc([it.year, it.genre, `${it.list.length} ${pod ? 'episódios recentes' : word}`, pod ? '' : fmtRuntime(Math.round(total / 60))].filter(Boolean).join(' · '))}</p>
      <p class="syn">${esc(it.overview)}</p>
      <div class="acts">${it.off ? '' : it.fora ? (it.site ? `<a class="btn gold" href="${esc(it.site)}" target="_blank" rel="noopener">↗ Ouvir no site oficial (abre fora do app)</a>` : '') : `<button class="btn gold" data-t="${saved}">▶ ${pod ? 'Ouvir o mais recente' : saved ? `Continuar: faixa ${saved + 1}` : 'Ouvir'}</button>`}${saveBtns(it, ['list', 'fav'])}</div>
      <p class="muted small">${esc(it.auth)}. ${it.site && !pod ? `Exibido a partir do <a href="${esc(it.site)}" target="_blank" rel="noopener">acervo do Internet Archive</a>.` : ''}</p>
    </div></div></div>
    <section class="sect"><div class="eph"><h2>${pod ? 'Episódios' : 'Faixas'}</h2></div><div class="tracks">${it.list.map((t, i) => `<${it.fora ? 'div class="track off"' : `button class="track" data-t="${i}"`}><span class="tn">${it.fora ? '•' : pod ? '▶' : i + 1}</span><span class="tt"><b>${esc(t.title)}</b>${t.sum ? `<small>${esc(t.sum)}</small>` : ''}</span><span class="td">${[t.date ? fmtDate(t.date) : '', t.s ? fmtRuntime(Math.max(1, Math.round(t.s / 60))) : ''].filter(Boolean).join(' · ')}</span></${it.fora ? 'div' : 'button'}>`).join('')}</div></section>`;
  $$('[data-t]', el).forEach((b) => b.onclick = () => playTrack(it, +b.dataset.t));
}
