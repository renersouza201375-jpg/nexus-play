// Locadora: filmes que uma loja oficial aluga no Brasil. O Nexus Play mostra onde alugar e abre a página da loja.
// O pagamento e a reprodução são da loja: aqui não se cobra, não se pede cartão e não se inventa preço.
import { $, $$, esc, shelf, grid, dedupe, empty, loading, errorBox, kids } from './core.js';
import { tmdb, rentals, RENT_STORES, MOVIE_GENRES } from './sources.js';
import { CONNECTORS } from './conectores.js';
import { after, pageHead } from './pages.js';

const nameOf = (id) => CONNECTORS.find((c) => c.id === id).name;
const SORTS = { populares: 'Mais procurados', novidades: 'Mais recentes', avaliados: 'Mais bem avaliados' };
const SHELVES = [['Novidades para alugar', { sort: 'novidades' }], ['Mais procurados', { sort: 'populares' }], ['Para a família', { genre: '10751' }], ['Ação', { genre: '28' }], ['Comédia', { genre: '35' }],
  ['Ficção científica', { genre: '878' }], ['Drama', { genre: '18' }], ['Suspense', { genre: '53' }], ['Mais bem avaliados', { sort: 'avaliados' }]];

const how = () => `<section class="loc-how" aria-label="Como funciona"><ol>
    <li><b>Escolha o filme</b><span>Todos daqui têm aluguel numa loja oficial.</span></li>
    <li><b>Toque em “Alugar”</b><span>A loja abre, com o preço dela.${kids() ? ' O app pede o PIN do responsável.' : ''}</span></li>
    <li><b>Pague e assista na loja</b><span>O filme toca no aplicativo ou site da loja.</span></li></ol>
    <p class="muted small">Prazo: na Apple TV e no Prime Video são 30 dias para começar e 48 horas para terminar depois do play. Na Claro tv+ são 48 horas. O Nexus Play não recebe pagamento nem pede cartão.</p></section>`;

/** #/locadora, #/locadora/novidades (ordem) ou #/locadora/35 (gênero) */
export async function locadora(el, sub) {
  const head = pageHead('Locadora', 'Filmes para alugar nas lojas oficiais, sem assinatura');
  if (!tmdb.enabled()) { el.innerHTML = head + empty('A locadora não carregou agora. Verifique a conexão e abra de novo.'); return; }
  const st = { store: '', genre: MOVIE_GENRES[sub] ? sub : '', sort: SORTS[sub] ? sub : '' };
  const options = (o, on) => Object.entries(o).map(([k, v]) => `<option value="${k}"${k === on ? ' selected' : ''}>${esc(v)}</option>`).join('');
  el.innerHTML = head + how() + `<div class="filters">
      <div class="chips">${[['', 'Todas as lojas'], ...RENT_STORES.map((id) => [id, nameOf(id)])].map(([id, t]) => `<button class="chip" data-store="${id}">${esc(t)}</button>`).join('')}</div>
      <button type="button" class="ftoggle" aria-expanded="false">Filtros</button><div class="selects">
        <label>Gênero<select id="l-genre"><option value="">Todos</option>${options(MOVIE_GENRES, st.genre)}</select></label>
        <label>Ordenar<select id="l-sort"><option value="">Relevância</option>${options(SORTS, st.sort)}</select></label>
      </div></div><div id="l-body"></div>
    <p class="muted small loc-src">Disponibilidade: JustWatch, via TMDB. A loja pode mudar os filmes e os preços a qualquer momento.</p>`;
  const body = $('#l-body', el);
  let turn = 0; // só o último filtro escolhido escreve na tela
  const draw = async () => {
    const my = ++turn, late = () => my !== turn || !body.isConnected;
    $$('.chip', el).forEach((c) => { const on = c.dataset.store === st.store; c.classList.toggle('on', on); c.setAttribute('aria-pressed', on); });
    body.innerHTML = loading(2);
    try {
      if (!st.genre && !st.sort) {
        const parts = await Promise.all(SHELVES.map(async ([title, f]) => shelf(title, (await rentals({ ...f, store: st.store })).items.slice(0, 24), { more: '#/locadora/' + (f.sort || f.genre) })));
        if (late()) return;
        body.innerHTML = parts.join('') || empty(st.store ? 'Nenhum filme desta loja está liberado para este perfil.' : 'Nenhum filme para alugar está liberado para este perfil.');
        return after(body);
      }
      let page = 0, items = [];
      const more = async () => {
        const r = await rentals({ ...st, page: ++page });
        if (late()) return;
        const from = items.length;
        items = dedupe(items.concat(r.items));
        const title = [st.genre && MOVIE_GENRES[st.genre], SORTS[st.sort]].filter(Boolean).join(': ').replace(/: (.)/, (x, c) => ', ' + c.toLowerCase());
        body.innerHTML = items.length ? `<h2 class="gtitle">${esc(title)}</h2>${grid(items)}${page < r.totalPages ? '<div class="center"><button class="btn" id="l-more">Mostrar mais</button></div>' : ''}` : empty('Nenhum filme para alugar com esses filtros.');
        after(body);
        const b = $('#l-more', body); if (b) b.onclick = () => { b.disabled = true; more().catch(fail); };
        if (from) $$('.card', body)[from]?.focus(); // o controle remoto continua de onde estava
      };
      await more();
    } catch { fail(); }
    function fail() { if (!late()) body.innerHTML = errorBox('Não foi possível carregar a locadora agora.'); }
  };
  $$('.chip', el).forEach((c) => c.onclick = () => { st.store = c.dataset.store; draw(); });
  for (const k of ['genre', 'sort']) $('#l-' + k, el).onchange = (e) => { st[k] = e.target.value; draw(); };
  return draw();
}
