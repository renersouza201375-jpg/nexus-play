// Cache do Nexus Play: app abre rápido e funciona com dados recentes mesmo sem rede.
const SHELL = 'np-shell-v21', DATA = 'np-data-v5', IMG = 'np-img-v1', IMG_MAX = 500;
const FILES = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/core.js', 'js/config.js', 'js/sources.js', 'js/pages.js', 'js/player.js', 'js/fontes.js', 'js/motores.js', 'js/transmitir.js', 'js/puxar.js', 'js/esportes.js', 'js/conectores.js', 'js/planos.js', 'js/painel.js', 'js/musica.js', 'data/audio.json', 'data/audio-itens.json', 'data/parceiros.json', 'js/avisos.js', 'js/biblioteca.js', 'js/meus-videos.js', 'js/infantil.js', 'js/locadora.js', 'js/baixar.js', 'js/profile.js', 'js/diag.js', 'data/seeds.json', 'data/channels.json', 'data/classics.json', 'data/serials.json', 'data/sources.json', 'data/legendas.json', 'data/transmissoes.json', 'data/trailers.json', 'manifest.webmanifest', 'icons/icon.svg'];
// Limite de imagens guardadas: sem ele, o cache cresce até encher a memória da TV
let trimming = false;
async function trim(c) {
  if (trimming) return; trimming = true;
  try { const ks = await c.keys(); await Promise.all(ks.slice(0, Math.max(0, ks.length - IMG_MAX)).map((k) => c.delete(k))); } finally { trimming = false; }
}
self.addEventListener('install', (e) => { e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => ![SHELL, DATA, IMG].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Vídeos (pedidos com Range) vão direto para a rede: cache de resposta parcial quebra a reprodução
  if (e.request.headers.has('range') || /\.(mp4|mp3|m3u8|mpd|m4s|ts|webm)$/i.test(u.pathname) || ['video', 'audio'].includes(e.request.destination)) return;
  // Imagens de cartazes/escudos: cache primeiro
  if (/image\.tmdb\.org|static\.tvmaze\.com|espncdn\.com/.test(u.host)) {
    e.respondWith(caches.open(IMG).then(async (c) => (await c.match(e.request)) || fetch(e.request).then((r) => { if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()).then(() => trim(c)).catch(() => {}); return r; })));
    return;
  }
  // Arquivos do app e dados gerados: rede primeiro, cache se offline
  if (u.origin === location.origin) {
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => {
      if (r.ok) { const cp = r.clone(); caches.open(u.pathname.includes('/data/') ? DATA : SHELL).then((c) => c.put(e.request, cp)).catch(() => {}); } // página de erro não vai para o cache
      return r;
    }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || Response.error()));
  }
});
