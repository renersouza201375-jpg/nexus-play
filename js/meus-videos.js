// Meus vídeos: arquivos que a pessoa gravou ou tem autorização para usar, tocados no player do app.
// O vídeo é copiado para o armazenamento do app neste aparelho (IndexedDB). Nada é enviado para a internet.
import { $, $$, esc, empty, toast, history, fmtDate } from './core.js';
import { registerLocal } from './fontes.js';
import { openPlayer, resume } from './player.js';
import { profiles } from './profile.js';

export const VIDEOS_HREF = '#/minha-lista/meus-videos';
/** Vídeo pessoal não tem classificação indicativa: o perfil infantil não vê nem toca. */
export const videosAllowed = () => !profiles.current().kids;
const keyOf = (id) => 'src:meu:' + id; // identidade no histórico e em "Continuar assistindo"

/* ---------- Armazenamento: "info" (lista e capa) separado de "files" (o vídeo), para a lista abrir rápido ---------- */
let dbP;
const db = () => (dbP ||= new Promise((ok, no) => {
  const r = indexedDB.open('nexus-videos', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('info', { keyPath: 'id' }); r.result.createObjectStore('files'); };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
}).catch((e) => { dbP = null; throw e; }));
/** Roda fn numa transação e devolve o resultado do pedido que ela retornar, depois de gravado. */
async function run(stores, mode, fn) {
  const t = (await db()).transaction(stores, mode);
  return new Promise((ok, no) => {
    const req = fn(t);
    t.oncomplete = () => ok(req?.result);
    t.onabort = t.onerror = () => no(t.error || new Error('gravação interrompida'));
  });
}
const everything = () => run(['info'], 'readonly', (t) => t.objectStore('info').getAll());
const list = async () => { const me = profiles.current().id; return (await everything()).filter((v) => v.profile === me).sort((a, b) => b.added - a.added); };
const erase = (ids) => run(['info', 'files'], 'readwrite', (t) => { for (const id of ids) { t.objectStore('info').delete(id); t.objectStore('files').delete(id); } });
async function remove(id) { await erase([id]); resume.remove(keyOf(id)); history.remove(keyOf(id)); }
/** Perfil excluído: os vídeos dele saem junto e liberam o espaço. */
export async function dropVideos(profile) { const ids = (await everything()).filter((v) => v.profile === profile).map((v) => v.id); if (ids.length) await erase(ids); }

/* ---------- Conferir o arquivo antes de guardar ---------- */
const until = (v, ev, ms) => new Promise((ok, no) => {
  const t = setTimeout(() => no(new Error('tempo')), ms);
  v.addEventListener(ev, () => { clearTimeout(t); ok(); }, { once: true });
  v.addEventListener('error', () => { clearTimeout(t); no(new Error('formato')); }, { once: true });
});
/** Abre o vídeo escondido: devolve duração e capa, ou falha se este aparelho não toca o arquivo. */
async function probe(file) {
  const v = document.createElement('video'), url = URL.createObjectURL(file);
  try {
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    await until(v, 'loadeddata', 20000);
    if (!v.videoWidth) throw new Error('formato'); // só o som abriu
    let thumb = '';
    try {
      const at = until(v, 'seeked', 8000); v.currentTime = Math.min(3, (isFinite(v.duration) ? v.duration : 0) / 3); await at;
      const c = document.createElement('canvas'); c.width = 320; c.height = 180;
      const s = Math.max(320 / v.videoWidth, 180 / v.videoHeight), w = v.videoWidth * s, h = v.videoHeight * s;
      c.getContext('2d').drawImage(v, (320 - w) / 2, (180 - h) / 2, w, h); thumb = c.toDataURL('image/jpeg', 0.75);
    } catch { /* sem capa: o vídeo toca do mesmo jeito */ }
    return { d: isFinite(v.duration) ? v.duration : 0, thumb };
  } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
}

const size = (b) => (b >= 1e9 ? (b / 1e9).toFixed(1).replace('.', ',') + ' GB' : b >= 1e6 ? Math.round(b / 1e6) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB');
const clock = (s) => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const FULL = 'Não há espaço livre suficiente neste aparelho.';

/** Guarda um arquivo no perfil. Devolve '' quando deu certo ou o motivo, em linguagem de usuário. */
async function add(file, profile, have) {
  if (have.some((v) => v.file === file.name && v.size === file.size)) return 'Já está na lista.';
  const { quota, usage } = await navigator.storage?.estimate?.().catch(() => null) || {};
  if (quota && file.size > quota - usage) return FULL;
  let meta;
  try { meta = await probe(file); } catch { return 'Este aparelho não toca este tipo de arquivo. Converta para MP4 (H.264) e tente de novo.'; }
  const info = { id: 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), profile, file: file.name, title: file.name.replace(/\.[^.]+$/, '') || 'Vídeo', size: file.size, added: Date.now(), ...meta };
  try { await run(['info', 'files'], 'readwrite', (t) => { t.objectStore('info').put(info); t.objectStore('files').put(file, info.id); }); } catch (e) { return e?.name === 'QuotaExceededError' ? FULL : 'Não foi possível guardar este vídeo neste aparelho.'; }
  have.push(info);
  return '';
}

/* ---------- Tocar ---------- */
let lastUrl = '';
export async function playVideo(id) {
  if (!videosAllowed()) return toast('Este conteúdo não está disponível no perfil infantil');
  const v = (await list().catch(() => [])).find((x) => x.id === id);
  const file = v && await run(['files'], 'readonly', (t) => t.objectStore('files').get(id)).catch(() => null);
  if (!file) return toast('Este vídeo não está mais guardado neste aparelho');
  if (lastUrl) URL.revokeObjectURL(lastUrl); // só um vídeo aberto por vez
  lastUrl = URL.createObjectURL(file); registerLocal(lastUrl);
  return openPlayer({ src: lastUrl, format: 'arquivo', key: keyOf(id).slice(4), local: true }, { title: v.title, itemHref: VIDEOS_HREF });
}
/** "Continuar" e histórico: o endereço do arquivo muda a cada abertura, então reabre pela identidade. */
export function resumeVideo(r) {
  if (!r.id?.startsWith(keyOf(''))) return false;
  playVideo(r.id.slice(keyOf('').length));
  return true;
}

/* ---------- Página ---------- */
// O app Android antigo não abre a escolha de arquivos: em vez de um botão que não faz nada, avisa para atualizar
const oldApp = () => !!window.NexusAndroid && !window.NexusAndroid.canPickFiles;
let adding = false;
export const savingVideo = () => adding;

export async function myVideos(box, problems = []) {
  if (!videosAllowed()) { box.innerHTML = empty('Este conteúdo não está disponível no perfil infantil.', '<a class="btn gold" href="#/">Voltar ao início</a>'); return; }
  let items;
  try { items = await list(); } catch { box.innerHTML = empty('Este navegador não deixa guardar vídeos. Se estiver numa janela anônima, abra o Nexus Play numa janela normal.'); return; }
  if (!box.isConnected) return;
  const pick = oldApp() ? '<div class="notice">Para adicionar vídeos por aqui, instale a versão mais nova do aplicativo Nexus Play neste aparelho.</div>'
    : '<div class="acts"><button class="btn gold" id="v-add">+ Adicionar vídeos</button></div><input id="v-in" type="file" accept="video/*,.mkv,.mov,.m4v" multiple hidden>';
  box.innerHTML = `<section class="sect"><p>Assista aqui aos vídeos que você gravou ou tem autorização para usar.</p>${pick}
      <p class="muted" id="v-st" role="status"></p>${problems.length ? `<div class="notice" id="v-bad"><b>Não entraram na lista:</b><ul>${problems.map(([n, why]) => `<li>${esc(n)}: ${esc(why)}</li>`).join('')}</ul></div>` : ''}
      ${items.length ? `<div class="hist">${items.map((v) => `<div class="hrow vrow"><button class="hplay" data-v="${v.id}">${v.thumb ? `<img src="${esc(v.thumb)}" alt="">` : ''}<span><b>${esc(v.title)}</b><small>${esc([v.d ? clock(v.d) : '', size(v.size), fmtDate(new Date(v.added).toISOString())].filter(Boolean).join(' · '))}</small></span></button>
        <button class="btn ghost sm" data-ren="${v.id}" aria-label="Mudar o nome de ${esc(v.title)}">Renomear</button><button class="btn ghost sm" data-del="${v.id}" aria-label="Tirar ${esc(v.title)} da lista">Tirar</button></div>`).join('')}</div>` : empty('Nenhum vídeo adicionado ainda.')}
      <p class="muted small">Os vídeos ficam só neste aparelho e neste perfil, e não são enviados para a internet. O Nexus Play guarda uma cópia, que ocupa espaço. Se você limpar os dados do navegador ou do aplicativo, a cópia some, então guarde sempre o arquivo original.</p></section>`;
  const redraw = (p) => { if (box.isConnected) return myVideos(box, p); };
  const input = $('#v-in', box);
  if (input) {
    $('#v-add', box).onclick = () => (adding ? toast('Espere terminar de guardar os vídeos') : input.click());
    input.onchange = async () => {
      const files = [...input.files], profile = profiles.current().id, bad = [];
      if (!files.length || adding) return;
      adding = true;
      try {
        navigator.storage?.persist?.().catch(() => {}); // pede ao navegador para não apagar sozinho
        for (const [i, f] of files.entries()) {
          $('#v-st', box).textContent = `Guardando ${files.length > 1 ? `${i + 1} de ${files.length}` : 'o vídeo'}: ${f.name} (${size(f.size)}). Não feche o Nexus Play.`;
          const why = await add(f, profile, items); if (why) bad.push([f.name, why]);
        }
      } finally { adding = false; }
      const n = files.length - bad.length;
      if (n) toast(n === 1 ? 'Vídeo adicionado' : `${n} vídeos adicionados`);
      await redraw(bad); $('#v-add', box)?.focus();
    };
  }
  $$('[data-v]', box).forEach((b) => b.onclick = () => playVideo(b.dataset.v));
  $$('[data-ren]', box).forEach((b) => b.onclick = () => rename(items.find((v) => v.id === b.dataset.ren), redraw));
  $$('[data-del]', box).forEach((b) => b.onclick = async () => {
    // A cópia é apagada de verdade: o primeiro toque só avisa
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Toque de novo para tirar'; return; }
    try { await remove(b.dataset.del); toast('Vídeo tirado do Nexus Play. O arquivo original continua no aparelho'); } catch { toast('Não foi possível tirar o vídeo agora'); }
    await redraw(); $('[data-v], #v-add', box)?.focus();
  });
}

function rename(v, redraw) {
  const d = document.createElement('div'), from = document.activeElement;
  d.className = 'modal';
  d.innerHTML = `<form class="mbox form"><h3>Mudar o nome</h3><label>Nome do vídeo<input id="v-name" maxlength="80" value="${esc(v.title)}" autocomplete="off"></label>
    <div class="acts"><button class="btn gold">Salvar</button><button type="button" class="btn ghost x">Cancelar</button></div></form>`;
  document.body.append(d);
  const close = () => { d.remove(); from?.focus?.(); };
  $('input', d).select(); $('.x', d).onclick = close;
  d.onkeydown = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  $('form', d).onsubmit = async (e) => {
    e.preventDefault();
    const title = $('input', d).value.trim(); if (!title) return;
    try { await run(['info'], 'readwrite', (t) => t.objectStore('info').put({ ...v, title })); } catch { toast('Não foi possível mudar o nome agora'); }
    close(); await redraw(); $(`[data-ren="${v.id}"]`)?.focus();
  };
}
