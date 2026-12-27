// Enviar para a TV, com uma TV simulada no lugar do Google Cast: Chrome, app Android e casos em que não dá para enviar.
// Uso: node tests/tv-test.mjs   (CHROME=caminho para escolher o navegador; FOTOS=pasta para guardar imagens das telas)
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.mp4': 'video/mp4' };
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (f.endsWith('/')) f += 'index.html';
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  const size = fs.statSync(f).size, type = types[path.extname(f)] || 'application/octet-stream', m = /bytes=(\d*)-(\d*)/.exec(q.headers.range || '');
  if (m) { const s = +m[1] || 0, e = m[2] ? +m[2] : size - 1; r.writeHead(206, { 'content-type': type, 'content-range': `bytes ${s}-${e}/${size}`, 'accept-ranges': 'bytes' }); return fs.createReadStream(f, { start: s, end: e }).pipe(r); }
  r.writeHead(200, { 'content-type': type }); fs.createReadStream(f).pipe(r);
}).listen(0);
const base = `http://localhost:${server.address().port}/`;
const results = [], ok = (n, c, i = '') => results.push([!!c, n, String(i)]);
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });

// TV simulada: guarda o que recebeu em window.TV e responde como o SDK do Google Cast
const SDK = `(() => {
  const TV = window.TV = { loads: [], cmds: [], pick: 'ok', failLoads: 0 };
  let ses = null, rp = null; const ls = []; const fire = () => ls.forEach((f) => f({}));
  const Enum = new Proxy({}, { get: (_, k) => k });
  class MediaInfo { constructor(id, t) { this.contentId = id; this.contentType = t; } }
  class LoadRequest { constructor(m) { this.media = m; } }
  window.chrome = window.chrome || {};
  window.chrome.cast = { AutoJoinPolicy: Enum, Image: class { constructor(u) { this.url = u; } }, media: { DEFAULT_MEDIA_RECEIVER_APP_ID: 'CC1AD845', StreamType: Enum, MediaInfo, LoadRequest, GenericMediaMetadata: class {}, HlsSegmentFormat: { FMP4: 'fmp4' }, HlsVideoSegmentFormat: { FMP4: 'fmp4' } } };
  const media = { mediaSessionId: 0, playerState: 'IDLE', idleReason: null };
  const mk = () => ({ getCastDevice: () => ({ friendlyName: 'TV da Sala' }), getMediaSession: () => media,
    async loadMedia(r) { TV.loads.push({ src: r.media.contentId, type: r.media.contentType, at: r.currentTime, title: r.media.metadata.title, fmp4: r.media.hlsSegmentFormat }); if (TV.failLoads-- > 0) throw 'load_failed';
      Object.assign(media, { mediaSessionId: media.mediaSessionId + 1, playerState: 'PLAYING', idleReason: null }); Object.assign(rp, { playerState: 'PLAYING', isPaused: false, currentTime: r.currentTime, duration: 600, mediaInfo: r.media }); fire(); } });
  const drop = () => { ses = null; Object.assign(rp, { isConnected: false, playerState: null, currentTime: 0, mediaInfo: null }); fire(); };
  const ctx = { setOptions(o) { TV.options = o; }, getCurrentSession: () => ses, endCurrentSession() { TV.cmds.push('stop'); drop(); },
    async requestSession() { TV.asked = (TV.asked || 0) + 1; if (TV.pick !== 'ok') throw TV.pick; ses = mk(); rp.isConnected = true; fire(); } };
  window.cast = { framework: { CastContext: { getInstance: () => ctx }, RemotePlayerEventType: Enum,
    RemotePlayer: class { constructor() { Object.assign(this, { isConnected: false, isPaused: false, currentTime: 0, duration: 0, volumeLevel: 1, isMuted: false, playerState: null }); rp = this; } },
    RemotePlayerController: class { addEventListener(_, f) { ls.push(f); } playOrPause() { rp.isPaused = !rp.isPaused; TV.cmds.push(rp.isPaused ? 'pause' : 'play'); fire(); } seek() { TV.cmds.push('seek ' + Math.round(rp.currentTime)); fire(); } setVolumeLevel() { TV.cmds.push('vol ' + rp.volumeLevel.toFixed(1)); } muteOrUnmute() { TV.cmds.push('mute'); } } } };
  TV.at = (t) => { rp.currentTime = t; fire(); };
  TV.idle = (why) => { Object.assign(media, { playerState: 'IDLE', idleReason: why }); rp.playerState = 'IDLE'; fire(); };
  TV.unplug = drop;
  window.__onGCastApiAvailable(true);
})();`;
// App Android simulado: a mesma ponte de CastBridge.kt
const APP = () => {
  const T = window.TV = { msgs: [], connected: false }; const say = (o) => setTimeout(() => window.NexusCast.onmessage({ data: JSON.stringify(o) }));
  const state = () => say({ ev: 'state', connected: T.connected, device: 'TV do Quarto', active: !!T.src, paused: !!T.paused, time: T.time || 0, duration: 600, src: T.src || '', volume: 1, muted: false }); T.state = state;
  window.NexusAndroid = { isApp: () => true };
  window.NexusCast = { postMessage(j) { const m = JSON.parse(j); T.msgs.push(m);
    if (m.cmd === 'hello') say({ ev: 'hello', available: true });
    if (m.cmd === 'pick') { T.connected = true; state(); say({ ev: 'picked', ok: true }); }
    if (m.cmd === 'load') { Object.assign(T, { src: m.src, time: m.at, paused: false }); say({ ev: 'loaded', ok: true }); state(); }
    if (m.cmd === 'pause') { T.paused = true; state(); }
    if (m.cmd === 'stop') { T.connected = false; T.src = ''; state(); } } };
};
const TESTE = 'media/teste-player.mp4';
async function scene(name, { url = '', init, noSdk, size = { width: 390, height: 844 }, ua } = {}, fn) {
  const c = await browser.newContext({ viewport: size, serviceWorkers: 'block', ...(ua ? { userAgent: ua } : {}) }); const st = { sdk: 0 };
  await c.route((u) => !u.href.startsWith(base), (r) => { const u = r.request().url(); if (u.includes('cast_sender.js')) { st.sdk++; return noSdk ? r.abort() : r.fulfill({ contentType: 'text/javascript', body: SDK }); } return r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '' }); });
  const page = await c.newPage(); page.setDefaultTimeout(10000); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  if (init) await page.addInitScript(init);
  try { await page.goto(base + url); await page.waitForFunction(() => window.NexusPlayer); await fn(page, st); } catch (e) { ok(`${name}: fluxo sem travar`, false, e.message.split('\n')[0]); }
  ok(`${name}: sem erros de JavaScript`, !errors.length, errors.join(' | ')); await c.close();
}
const open = (p, src = TESTE, extra = {}, meta = {}) => p.evaluate(([s, m]) => { window.NexusPlayer(s, m); }, [{ src, ...extra }, { title: 'Filme de teste', itemHref: '#/x', ...meta }]);
const playing = (p) => p.waitForFunction(() => { const v = document.querySelector('.player video'); return v && !v.paused && v.currentTime > 0.5; });
const msg = (p, t) => p.waitForFunction((x) => { const m = document.querySelector('.pl-msg'); return m && !m.hidden && m.textContent.includes(x); }, t);
const toast = (p, t) => p.waitForFunction((x) => document.querySelector('#toast')?.textContent.includes(x), t);
const TV = (p, f) => p.evaluate(f);
const shot = async (p, n) => { if (process.env.FOTOS) await p.screenshot({ path: path.join(process.env.FOTOS, n + '.png') }); };
const cast = '[data-a=tv]';

await scene('Chrome', {}, async (p) => {
  await open(p); await playing(p); await shot(p, '1-player');
  await p.evaluate(() => { document.querySelector('.player video').currentTime = 12; }); await p.waitForTimeout(300);
  await p.click(cast); await msg(p, 'Tocando na TV: TV da Sala'); await shot(p, '2-na-tv');
  let t = await TV(p, () => window.TV);
  ok('Envia o vídeo certo, do ponto em que estava', t.loads.length === 1 && t.loads[0].src === base + TESTE && t.loads[0].type === 'video/mp4' && t.loads[0].at >= 12 && t.loads[0].at < 15 && t.loads[0].title === 'Filme de teste', JSON.stringify(t.loads));
  ok('Usa o receptor padrão do Google, sem cadastro', t.options.receiverApplicationId === 'CC1AD845');
  ok('O vídeo para no celular', (await p.locator('.player video').count()) === 0);
  await TV(p, () => window.TV.at(100)); await p.waitForTimeout(700);
  ok('Mostra o tempo da TV', /1:40 \/ 10:00/.test(await p.locator('.pl-time').textContent()), await p.locator('.pl-time').textContent());
  for (const a of ['fwd', 'play', 'voldown', 'mute']) await p.click(`[data-a=${a}]`);
  await msg(p, 'Pausado na TV'); await p.click('[data-a=play]');
  t = await TV(p, () => window.TV.cmds);
  ok('Avançar, pausar, volume e mudo comandam a TV', t.join() === 'seek 110,pause,vol 0.9,mute,play', t.join());
  await p.click('[data-a=back]'); await p.waitForSelector('#tvbar'); await shot(p, '3-barra');
  ok('Fechar o player deixa a TV tocando, com a barra de controle', /TV da Sala.*Filme de teste/s.test(await p.locator('#tvbar').textContent()) && !(await TV(p, () => window.TV.cmds)).includes('stop'));
  await p.click('#tvbar [data-t=play]'); ok('A barra pausa a TV', (await TV(p, () => window.TV.cmds)).at(-1) === 'pause');
  await p.click('#tvbar [data-t=open]'); await msg(p, 'Pausado na TV');
  ok('Reabrir pela barra retoma o controle sem recomeçar o vídeo', (await TV(p, () => window.TV.loads.length)) === 1);
  await p.click(cast); await p.waitForSelector('.pl-menu'); await shot(p, '4-menu'); await p.click('.pl-menu [data-pick="0"]'); await p.waitForSelector('.player video');
  await p.waitForFunction(() => document.querySelector('.player video').readyState > 0);
  ok('"Continuar neste aparelho" desliga a TV e volta ao celular', (await TV(p, () => window.TV.cmds)).at(-1) === 'stop' && !(await p.locator('.player.on-tv').count()));
});
await scene('Próximo vídeo', {}, async (p) => {
  await open(p); await playing(p); await p.click(cast); await msg(p, 'Tocando na TV'); await p.click('[data-a=back]');
  await open(p, 'media/teste-stream/teste.m3u8'); await msg(p, 'Tocando na TV');
  const l = await TV(p, () => window.TV.loads);
  ok('Com a TV ligada, o próximo vídeo vai direto para ela', l.length === 2 && l[1].type === 'application/x-mpegurl', JSON.stringify(l));
  ok('HLS com segmentos fMP4 é informado à TV', l[1].fmp4 === 'fmp4');
  await TV(p, () => window.TV.at(200)); await TV(p, () => window.TV.unplug()); await toast(p, 'desconectada');
  ok('TV desconectada: volta para o celular', (await p.locator('.player.on-tv').count()) === 0);
  ok('Continuar assistindo guarda o ponto da TV', (await p.evaluate(() => JSON.parse(localStorage.getItem('np:resume'))))?.some((r) => r.t === 200), await p.evaluate(() => localStorage.getItem('np:resume')));
});
await scene('Fim e falha', {}, async (p) => {
  await open(p); await playing(p); await p.click(cast); await msg(p, 'Tocando na TV');
  await TV(p, () => window.TV.idle('FINISHED')); await msg(p, 'Fim do vídeo'); ok('Fim do vídeo na TV é avisado', true);
  await p.click('[data-a=back]'); ok('Depois do fim, a barra some', (await p.locator('#tvbar').count()) === 0);
  await TV(p, () => { window.TV.failLoads = 1; });
  await open(p, TESTE, { quality: 480, alternatives: [{ src: 'media/teste-player.mp4?b', quality: 240 }] }); await msg(p, 'Tocando na TV');
  ok('A TV recusou uma fonte: tenta a outra autorizada', (await TV(p, () => window.TV.loads)).at(-1).src.endsWith('?b'));
  await TV(p, () => window.TV.idle('ERROR')); await toast(p, 'não conseguiu tocar'); await playing(p);
  ok('Nenhuma fonte tocou na TV: volta ao celular e solta a TV', (await TV(p, () => window.TV.cmds)).at(-1) === 'stop');
});
await scene('TV travando', {}, async (p) => {
  await open(p, TESTE, { quality: 480, alternatives: [{ src: 'media/teste-player.mp4?b', quality: 240 }] }); await playing(p); await p.click(cast); await msg(p, 'Tocando na TV');
  for (const s of [100, 101, 102]) { await TV(p, `window.TV.at(${s})`); await p.waitForTimeout(700); }
  await p.waitForTimeout(5000); ok('TV parou uma vez: ainda não troca', (await TV(p, () => window.TV.loads)).length === 1);
  await TV(p, () => window.TV.at(103)); await p.waitForFunction(() => window.TV.loads.length === 2);
  const l = (await TV(p, () => window.TV.loads)).at(-1); ok('TV travou de novo: manda a versão mais leve no mesmo ponto', l.src.endsWith('?b') && l.at === 103, JSON.stringify(l));
});
await scene('Sem TV', {}, async (p) => {
  await open(p); await playing(p); await TV(p, () => { window.TV.pick = 'cancel'; }); await p.click(cast); await p.waitForTimeout(300);
  ok('Cancelar a escolha não atrapalha o vídeo', (await p.evaluate(() => !document.querySelector('.player video').paused)) && !(await p.locator('#toast.on').count()));
  await TV(p, () => { window.TV.pick = 'receiver_unavailable'; }); await p.click(cast); await toast(p, 'mesma rede Wi-Fi'); ok('Sem TV na rede: explica o que fazer', true);
});
await scene('YouTube', {}, async (p) => {
  await p.evaluate(() => { window.NexusPlayer({ youtube: '2Y9Wc_waDNs' }, { title: 'Trailer' }); }); await p.click(cast); await p.waitForSelector('.pl-menu a'); await shot(p, '5-youtube');
  ok('Trailer: orienta a enviar pelo YouTube e não manda nada à TV', /youtube\.com\/watch/.test(await p.locator('.pl-menu a').getAttribute('href')) && !(await p.evaluate(() => window.TV?.loads.length)));
});
await scene('Fonte não autorizada', {}, async (p) => {
  const r = await p.evaluate(async () => { const m = await import('./js/transmitir.js'); return m.sendToTV({ src: 'https://exemplo-pirata.com/a.mp4' }, {}, 0).then(() => 'foi', (e) => e.message); });
  ok('Endereço fora do registro nunca vai para a TV', r === 'recusada', r);
});
await scene('Áudio com a TV ligada', {}, async (p) => {
  await open(p); await playing(p); await p.click(cast); await msg(p, 'Tocando na TV'); await p.click('[data-a=back]'); await p.waitForSelector('#tvbar');
  const n = (await TV(p, () => window.TV.loads)).length;
  await p.evaluate((u) => { window.NexusPlayer({ src: u, format: 'mp3', audio: true }, { title: 'Faixa de teste' }); }, TESTE);
  await p.waitForFunction(() => document.querySelector('.player audio')?.currentTime > 0.3);
  ok('Áudio toca neste aparelho e não interrompe a TV', (await TV(p, () => window.TV.loads)).length === n && !(await p.locator(cast).count()));
  await p.click('[data-a=min]'); await p.waitForSelector('#tvbar'); await shot(p, '6-audio-e-tv');
  const y = await p.evaluate(() => ['#tvbar', '.player.mini', '.bottomnav'].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.top, r.bottom]; }));
  ok('Áudio minimizado e barra "Na TV" não ficam um sobre o outro', y[0][1] <= y[1][0] && y[1][1] <= y[2][0] + 1, JSON.stringify(y));
});
await scene('Na própria TV', { url: '?tv=1', size: { width: 1920, height: 1080 } }, async (p, st) => {
  await open(p); await playing(p); ok('Na TV o botão não aparece e o Google Cast não é carregado', !(await p.locator(cast).count()) && !st.sdk);
});
await scene('Google Cast bloqueado', { noSdk: true }, async (p) => {
  await open(p); await playing(p); await p.click(cast); await toast(p, 'Google Chrome'); ok('Sem o Google Cast, o vídeo segue e há explicação', await p.evaluate(() => !document.querySelector('.player video').paused));
});
await scene('Firefox', { ua: 'Mozilla/5.0 (Android 14; Mobile; rv:130.0) Gecko/130.0 Firefox/130.0' }, async (p, st) => {
  await open(p); await playing(p); await p.click(cast); await toast(p, 'Google Chrome'); ok('Outro navegador: orienta a usar o Chrome', !st.sdk);
});
for (const [nome, ponte, texto, botao] of [['App antigo', () => { window.NexusAndroid = { isApp: () => true }; }, 'versão antiga', /nexus-play-tv\.apk$/], ['App novo sem WebView', () => { window.NexusAndroid = { isApp: () => true, canPickFiles: () => true }; }, 'WebView', /play\.google\.com/]]) await scene(nome, { init: ponte }, async (p) => {
  await open(p, TESTE, {}, { itemHref: '#/classico/Sintel' }); await playing(p); await p.click(cast); await p.waitForSelector('.pl-menu'); await shot(p, '6-' + nome);
  const t = await p.locator('.pl-menu').textContent(), l = await p.locator('.pl-menu a').evaluateAll((a) => a.map((x) => x.href));
  ok(`${nome}: diz o motivo certo e oferece a solução`, t.includes(texto) && botao.test(l[1]), t);
  // MainActivity.isInternal() prende no app tudo o que começa com o endereço do site: este link precisa escapar
  ok(`${nome}: o vídeo pode ser aberto no navegador`, l[0].endsWith('/nexus-play?navegador=1#/classico/Sintel') && !l[0].startsWith('https://renersouza201375-jpg.github.io/nexus-play/'), l[0]);
});
await scene('App antigo, perfil infantil', { init: () => { window.NexusAndroid = {}; localStorage.setItem('np:profiles', JSON.stringify([{ id: 'p1', name: 'Bia', kids: true }])); } }, async (p) => {
  await open(p, TESTE, {}, { cert: 'L' }); await playing(p); await p.click(cast); await p.waitForSelector('.pl-menu');
  ok('Perfil infantil: não ganha atalho para sair do app', !(await p.locator('.pl-menu a').count()) && /adulto/.test(await p.locator('.pl-menu').textContent()));
});
await scene('App Android', { init: APP }, async (p, st) => {
  await open(p); await playing(p); await p.click(cast); await msg(p, 'Tocando na TV: TV do Quarto');
  const l = await TV(p, () => window.TV.msgs.find((m) => m.cmd === 'load'));
  ok('App Android: usa a ponte do app, com título e endereço', l.src === base + TESTE && l.title === 'Filme de teste' && !st.sdk, JSON.stringify(l));
  await p.click('[data-a=play]'); await msg(p, 'Pausado na TV'); ok('App Android: pausar comanda a TV', true);
  await p.reload(); await p.waitForFunction(() => window.NexusPlayer);
  await p.evaluate(() => { Object.assign(window.TV, { connected: true, src: new URL('media/teste-player.mp4', location.href).href, time: 50 }); window.TV.state(); }); await p.waitForSelector('#tvbar');
  ok('App reaberto: a barra volta a controlar a TV', /TV do Quarto/.test(await p.locator('#tvbar').textContent()));
});
await browser.close(); server.close();
for (const [c, n, i] of results) console.log((c ? 'PASSOU' : 'FALHOU').padEnd(7), n, i && !c ? '— ' + i : '');
const fail = results.filter((r) => !r[0]).length;
console.log(`\n${results.length - fail}/${results.length} verificações passaram.`);
process.exit(fail ? 1 : 0);
