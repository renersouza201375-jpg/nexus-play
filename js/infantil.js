// Filmes de criança: tudo o que é para crianças reunido num só lugar. É a tela inicial do perfil infantil
// e uma aba da Minha biblioteca nos outros perfis (lá, só com classificação Livre).
import { $, esc, dedupe, grid, shelf, empty, loading, kids, kidsOk } from './core.js';
import { classics, kidsCatalog } from './sources.js';
import { audioLib } from './musica.js';
import { profiles } from './profile.js';
import { after, resumeShelf, playOnTap } from './pages.js';

const PAGE = 36;
/** Títulos feitos para crianças: seleção "infantil" do app e, no catálogo, Família e Animação com classificação. */
export async function kidsTitles() {
  const [films, cat, audio] = await Promise.all([classics(), kidsCatalog().catch(() => ({ movies: [], tv: [] })), audioLib().catch(() => ({ all: [] }))]);
  const ok = (x) => (kids() ? kidsOk(x) : x.cert === 'L');
  return { here: films.filter((c) => c.infantil && c.source && ok(c)), movies: dedupe(cat.movies.filter(ok)), tv: dedupe(cat.tv.filter(ok)), audio: audio.all.filter((x) => x.infantil && !x.off) };
}

export async function kidsFilms(box) {
  box.innerHTML = loading(2);
  const d = await kidsTitles();
  if (!box.isConnected) return;
  if (!d.here.length && !d.movies.length) { box.innerHTML = empty('Os filmes de criança não carregaram agora. Verifique a conexão e abra de novo.'); return; }
  const out = kids() ? 'Abrem em outros serviços, com o PIN do responsável' : 'Abrem no serviço oficial';
  const part = (id, title, list, note) => (list.length ? `<section class="sect"><h2>${title} <small class="muted">${list.length}</small></h2><p class="muted small">${note}</p><div data-kids="${id}"></div></section>` : '');
  box.innerHTML = part('here', 'Para assistir aqui, grátis', d.here, 'Toque no cartaz e o filme começa') + part('movies', 'Filmes', d.movies, out) + part('tv', 'Séries e desenhos', d.tv, out)
    + shelf('Para ouvir', d.audio, { note: 'Tocam aqui no app' });
  for (const id of ['here', 'movies', 'tv']) {
    const slot = $(`[data-kids=${id}]`, box); if (!slot) continue;
    const draw = (n, from) => {
      slot.innerHTML = grid(d[id].slice(0, n)) + (d[id].length > n ? '<div class="center"><button class="btn">Mostrar mais</button></div>' : '');
      after(slot); if (id === 'here') playOnTap(slot, d.here);
      const b = $('.center .btn', slot); if (b) b.onclick = () => draw(n + PAGE, n);
      if (from) slot.querySelectorAll('.card')[from]?.focus(); // o controle remoto continua de onde estava
    };
    draw(id === 'here' ? Infinity : PAGE);
  }
  after(box);
}

/** Início do perfil infantil. */
export async function kidsHome(el) {
  el.innerHTML = `<div class="phead"><div><h1>Filmes de criança</h1><p>Perfil de ${esc(profiles.current().name)}. Só entra o que tem classificação permitida.</p></div></div>${resumeShelf()}<div id="kids"></div>`;
  after(el);
  return kidsFilms($('#kids', el));
}
