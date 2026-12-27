// Perfis locais e controle parental por PIN.
// Observação: sem servidor, os perfis ficam neste aparelho. A sincronização entre
// celular e TV exige um backend de contas (ver README, seção "Contas").
import { $, $$, esc, storage, toast, setSetting, getSetting, empty, mine, ageCap, ageSignal, kids, CERTS as CERT_LIST } from './core.js';
import { resume } from './player.js';
import { resumePlay } from './pages.js';
import { dropVideos } from './meus-videos.js';

const CERTS = ['L', '10', '12', '14', '16', '18'];
async function hash(pin) {
  try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('nexus:' + pin)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''); }
  catch { let h = 0; for (const c of 'nexus:' + pin) h = (h * 31 + c.charCodeAt(0)) | 0; return 'w' + h; }
}
let unlocked = false;

function ageBanner() {
  const a = ageSignal();
  if (!a) return '';
  const cap = ageCap();
  const range = a.upper != null ? `${a.lower ?? 0} a ${a.upper} anos` : `${a.lower} anos ou mais`;
  return `<section class="sect"><div class="notice age">
    <b>Faixa etária informada pela Google Play: ${esc(range)}.</b>
    ${cap ? ` O catálogo fica limitado à classificação ${cap === 'L' ? 'Livre' : 'até ' + esc(cap) + ' anos'} em todos os perfis deste aparelho. Para mudar, o responsável ajusta a idade na conta Google (Family Link).` : ' Vale a classificação escolhida em cada perfil.'}
    <br><small>Usamos essa informação só para proteger crianças e adolescentes, conforme o ECA Digital. Ela não sai deste aparelho.</small></div></section>`;
}

// No perfil infantil, sair do app (serviços, sites, buscas) pede o PIN: lá fora não dá para controlar a classificação
let leaving = null;
for (const type of ['click', 'auxclick']) document.addEventListener(type, (e) => {
  const a = e.target.closest?.('a[target="_blank"]');
  if (!a || !kids() || leaving === a) return;
  e.preventDefault(); e.stopPropagation();
  if (!profiles.hasPin()) return toast('Peça ao responsável para abrir fora do app');
  profiles.gate(() => { leaving = a; a.click(); leaving = null; }, true);
}, true);

export const profiles = {
  list() { const l = storage.get('np:profiles', null); if (l?.length) return l; const d = [{ id: 'p1', name: 'Família', cert: getSetting('maxCertification'), kids: false }]; storage.set('np:profiles', d); return d; },
  current() { const id = storage.get('np:profile', 'p1'); return this.list().find((p) => p.id === id) || this.list()[0]; },
  use(id) { storage.set('np:profile', id); const p = this.current(); setSetting('maxCertification', p.cert); unlocked = false; const who = $('.who'); if (who) who.textContent = p.name[0]; $('.player')?.dispatchEvent(new CustomEvent('np:close')); },
  save(list) { storage.set('np:profiles', list); },
  hasPin() { return !!storage.get('np:pin', null); },
  // Rotas que exigem PIN quando o controle parental está ativo
  locked(route) {
    if (route !== 'config' && route !== 'perfil') unlocked = false; // saiu da área do responsável: tranca de novo
    return this.hasPin() && !unlocked && (route === 'config' || (route === 'perfil' && this.current().kids));
  },
  // once: libera só esta ação, sem destrancar a área do responsável
  gate(onOk, once = false) {
    const d = document.createElement('div');
    d.className = 'modal';
    d.innerHTML = `<form class="mbox pin"><h3>Controle parental</h3><p>Digite o PIN de 4 dígitos para continuar.</p>
      <input id="pin-in" inputmode="numeric" pattern="[0-9]*" maxlength="4" type="password" autocomplete="off" aria-label="PIN">
      <p class="err" id="pin-err" hidden>PIN incorreto.</p>
      <div class="acts"><button class="btn gold">Confirmar</button><button type="button" class="btn ghost x">Cancelar</button></div></form>`;
    document.body.append(d);
    const inp = $('#pin-in', d); inp.focus();
    $('.x', d).onclick = () => { d.remove(); if (location.hash.startsWith('#/config') || location.hash.startsWith('#/perfil')) location.hash = '#/'; };
    $('form', d).onsubmit = async (e) => {
      e.preventDefault();
      if ((await hash(inp.value)) === storage.get('np:pin')) { if (!once) unlocked = true; d.remove(); onOk(); }
      else { $('#pin-err', d).hidden = false; inp.value = ''; inp.focus(); }
    };
  },
  /** Marca a tela como infantil: o menu esconde o que não tem classificação. */
  mark() { document.documentElement.classList.toggle('infantil', kids()); },
  buttons() {
    const cur = this.current();
    return this.list().map((p) => `<button class="prof${p.id === cur.id ? ' on' : ''}${p.kids ? ' kid' : ''}" data-p="${esc(p.id)}" aria-pressed="${p.id === cur.id}"><span>${esc(p.name[0])}</span><b>${esc(p.name)}</b><small>${p.kids ? 'Infantil · ' : ''}${p.cert === 'L' ? 'Livre' : 'até ' + esc(p.cert)}</small></button>`).join('');
  },
  /** Liga os botões de perfil. Sair do infantil pede o PIN. */
  bind(el, done) {
    $$('[data-p]', el).forEach((b) => b.onclick = () => {
      if (b.dataset.p === this.current().id) return;
      const go = () => { this.use(b.dataset.p); this.mark(); toast('Perfil: ' + this.current().name); done(); };
      kids() && this.hasPin() && !unlocked ? this.gate(go) : go();
    });
  },
  /** Perfis dentro da Minha biblioteca, com o de criança a um toque. */
  strip() {
    const none = !this.list().some((p) => p.kids);
    return `<section class="sect pstrip" aria-label="Perfis"><div class="profiles">${this.buttons()}${none ? '<button class="prof add kid" id="k-add"><span>+</span><b>Perfil de criança</b></button>' : ''}</div></section>`;
  },
  bindStrip(el, done) {
    this.bind(el, done);
    const add = $('#k-add', el); if (add) add.onclick = () => this.newKid(done);
  },
  newKid(done) {
    const d = document.createElement('div'), from = document.activeElement, pinless = !this.hasPin();
    d.className = 'modal';
    d.innerHTML = `<form class="mbox form"><h3>Perfil de criança</h3><p>Mostra só filmes e desenhos com classificação Livre.</p>
      <label>Nome da criança<input id="k-name" maxlength="20" autocomplete="off"></label>
      ${pinless ? '<label>Crie um PIN de 4 números<input id="k-pin" type="password" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="••••"></label><p class="muted small">O PIN é pedido para sair do perfil de criança. Anote e não conte para ela.</p>' : '<p class="muted small">Para sair dele, será pedido o PIN que você já criou.</p>'}
      <div class="acts"><button class="btn gold">Criar perfil</button><button type="button" class="btn ghost x">Cancelar</button></div></form>`;
    document.body.append(d); $('#k-name', d).focus();
    $('.x', d).onclick = () => { d.remove(); from?.focus?.(); };
    $('form', d).onsubmit = async (e) => {
      e.preventDefault();
      const name = $('#k-name', d).value.trim() || 'Criança', pin = pinless ? $('#k-pin', d).value : '';
      if (pinless && !/^\d{4}$/.test(pin)) { toast('O PIN precisa ter 4 números'); $('#k-pin', d).focus(); return; }
      if (pin) storage.set('np:pin', await hash(pin));
      const id = 'p' + Date.now();
      this.save([...this.list(), { id, name, cert: 'L', kids: true }]); this.use(id); this.mark();
      d.remove(); toast('Perfil de criança criado'); done();
    };
  },
  page(el) {
    this.mark();
    const cur = this.current();
    const list = this.list();
    const cont = resume.all();
    const cap = ageCap();
    el.innerHTML = `<div class="phead"><div><h1>Perfil</h1><p>Quem está assistindo, controle parental e continuar assistindo</p></div></div>
      <section class="sect"><h2>Quem está assistindo?</h2><div class="profiles">${this.buttons()}
        <button class="prof add" id="p-add"><span>+</span><b>Novo perfil</b></button></div></section>
      ${ageBanner()}
      <section class="sect"><h2>Controle parental</h2>
        <form class="form" id="p-form">
          <label>Nome do perfil<input id="p-name" value="${esc(cur.name)}" maxlength="20"></label>
          <label>Classificação máxima deste perfil<select id="p-cert">${CERTS.map((c) => `<option${c === cur.cert ? ' selected' : ''}${cap && CERTS.indexOf(c) > CERTS.indexOf(cap) ? ' disabled' : ''}>${c}</option>`).join('')}</select></label>
          <label class="check"><input type="checkbox" id="p-kids"${cur.kids ? ' checked' : ''}> Perfil infantil (exige PIN para sair ou mudar configurações)</label>
          <label>${this.hasPin() ? 'Trocar PIN (4 dígitos)' : 'Criar PIN de 4 dígitos'}<input id="p-pin" type="password" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" autocomplete="off" placeholder="••••"></label>
          <div class="acts"><button class="btn gold">Salvar perfil</button>${this.hasPin() ? '<button type="button" class="btn ghost" id="p-nopin">Remover PIN</button>' : ''}${list.length > 1 ? '<button type="button" class="btn ghost" id="p-del">Excluir perfil</button>' : ''}</div>
        </form>
        <p class="muted">Cada perfil tem a própria biblioteca: assistir depois, favoritos, assistidos, histórico, gostos e times. Tudo fica salvo neste aparelho. A sincronização da conta entre celular e TV depende de um servidor de contas, ainda não configurado.</p>
      </section>
      <section class="sect"><h2>Continuar assistindo</h2>${cont.length ? `<div class="row">${cont.map((r) => `<button class="card resume" data-r="${esc(r.id)}"><div class="poster">${r.poster ? `<img src="${esc(r.poster)}" alt="">` : ''}<span class="ph">${esc(r.title)}</span><span class="prog"><i style="width:${Math.min(100, r.t / r.d * 100)}%"></i></span></div><div class="meta"><b>${esc(r.title)}</b><small>Continuar</small></div></button>`).join('')}</div>` : empty('Nada em andamento. O que você assistir aqui no Nexus Play aparece nesta lista.')}</section>
      <section class="sect"><a class="linklike small" href="#/config">Área do responsável</a> · <a class="linklike small" href="#/teste-player">Teste do player</a></section>`;
    this.bind(el, () => this.page(el));
    $('#p-add', el).onclick = () => { const l = this.list(); const id = 'p' + Date.now(); l.push({ id, name: 'Perfil ' + (l.length + 1), cert: '12', kids: false }); this.save(l); this.use(id); this.page(el); };
    $('#p-form', el).onsubmit = async (e) => {
      e.preventDefault();
      const pin = $('#p-pin', el).value;
      if (pin && !/^\d{4}$/.test(pin)) { toast('O PIN precisa ter 4 números'); return; }
      const kids = $('#p-kids', el).checked;
      if (kids && !this.hasPin() && !pin) { toast('Crie um PIN para o perfil infantil'); return; }
      const l = this.list().map((p) => p.id === cur.id ? { ...p, name: $('#p-name', el).value.trim() || p.name, cert: $('#p-cert', el).value, kids } : p);
      this.save(l); setSetting('maxCertification', $('#p-cert', el).value);
      if (pin) storage.set('np:pin', await hash(pin));
      toast('Perfil salvo'); this.page(el);
      const who = $('.who'); if (who) who.textContent = this.current().name[0];
    };
    $('#p-nopin', el)?.addEventListener('click', () => this.gate(() => { storage.del('np:pin'); toast('PIN removido'); this.page(el); }));
    $('#p-del', el)?.addEventListener('click', (e) => {
      // Excluir apaga a biblioteca do perfil: o primeiro toque só avisa
      if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = `Apagar ${cur.name} e a biblioteca dele? Toque de novo`; return; }
      this.save(this.list().filter((p) => p.id !== cur.id)); mine.drop(cur.id); dropVideos(cur.id).catch(() => {}); this.use(this.list()[0].id); this.page(el);
    });
    $$('[data-r]', el).forEach((b) => b.onclick = () => { const r = resume.get(b.dataset.r); if (r) resumePlay(r); });
  },
};
