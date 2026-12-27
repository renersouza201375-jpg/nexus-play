// Enviar para a TV: manda o vídeo do celular ou do computador para a TV Android (Google Cast, o mesmo do botão "Transmitir").
// A TV baixa o vídeo direto da fonte; o aparelho vira controle remoto. Três caminhos:
//   Chrome (Android e computador): SDK web do Google Cast.
//   App Android do Nexus Play: ponte nativa "NexusCast" (android-tv/.../CastBridge.kt).
//   iPhone e iPad: AirPlay, pelo próprio sistema (só TVs com AirPlay).
// Só saem daqui fontes aprovadas em fontes.js, e nunca vídeos do YouTube.
import { $, storage, toast } from './core.js';
import { formatOf, providerOf } from './fontes.js';
import { CONFIG } from './config.js';

const SDK = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';
const NOW = 'np:tv-agora'; // o que está na TV, para retomar o controle se o app for fechado
const MIME = { mp4: 'video/mp4', webm: 'video/webm', hls: 'application/x-mpegurl', dash: 'application/dash+xml' };
const ua = navigator.userAgent;
const native = window.NexusCast; // só existe no app Android novo, no celular
const isTV = () => document.documentElement.classList.contains('tv');

/* ---------- Estado único, igual para os três caminhos ---------- */
export const tv = {
  connected: false, device: '', playing: false, paused: false, time: 0, duration: 0, volume: 1, muted: false,
  now: null, // { id, src, title, poster, href, source, cert }
  subs: new Set(),
  on(fn) { this.subs.add(fn); return () => this.subs.delete(fn); },
};
const emit = (ev = 'state') => { for (const f of [...tv.subs]) f(ev); bar(); };
const setNow = (n) => { tv.now = n; try { if (n) storage.set(NOW, n); else localStorage.removeItem(NOW); } catch {} };

let loading = false; // entre mandar o vídeo e a TV começar, o estado antigo da TV não vale
function update(s) {
  const was = tv.connected;
  Object.assign(tv, s);
  if (tv.connected && !was) { if (tv.now === null && s.src) { const n = storage.get(NOW, null); if (n && n.src === s.src) tv.now = n; } emit('connected'); }
  else if (!tv.connected && was) { loading = false; Object.assign(tv, { playing: false, paused: false }); emit('disconnected'); setNow(null); bar(); }
  else emit();
}
const finish = (reason) => { // a TV terminou ou recusou o vídeo
  if (!tv.now) return;
  loading = false; tv.playing = tv.paused = false;
  emit(reason === 'error' ? 'error' : 'ended');
  if (!loading) { setNow(null); bar(); } // quem ouviu pode já ter mandado outro vídeo
};

/* ---------- Caminho 1: Chrome ---------- */
let sdk = null, remote = null, control = null;
const ctx = () => window.cast.framework.CastContext.getInstance();
const session = () => ctx().getCurrentSession();
function loadSdk() {
  return (sdk ||= new Promise((ok) => {
    const t = setTimeout(() => ok(false), 12000);
    window.__onGCastApiAvailable = (yes) => {
      clearTimeout(t);
      if (!yes) return ok(false);
      try {
        ctx().setOptions({ receiverApplicationId: window.chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID, autoJoinPolicy: window.chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED });
        remote = new window.cast.framework.RemotePlayer(); control = new window.cast.framework.RemotePlayerController(remote);
        control.addEventListener(window.cast.framework.RemotePlayerEventType.ANY_CHANGE, read);
        ok(true); read();
      } catch { ok(false); }
    };
    const s = document.createElement('script'); s.src = SDK;
    s.onerror = () => { clearTimeout(t); sdk = null; s.remove(); ok(false); };
    document.head.append(s);
  }));
}
let ended = null; // sessão de mídia cujo fim já foi avisado
function read() {
  const st = remote.playerState, m = session()?.getMediaSession?.();
  if (!loading && tv.now && remote.isConnected && m?.playerState === 'IDLE' && ['FINISHED', 'ERROR'].includes(m.idleReason) && ended !== m.mediaSessionId) { ended = m.mediaSessionId; return finish(m.idleReason === 'ERROR' ? 'error' : 'ended'); }
  const s = { connected: remote.isConnected, device: session()?.getCastDevice?.()?.friendlyName || tv.device, volume: remote.volumeLevel, muted: remote.isMuted, src: remote.mediaInfo?.contentId };
  if (!loading && remote.isConnected && st && st !== 'IDLE') Object.assign(s, { playing: true, paused: remote.isPaused, time: remote.currentTime, duration: remote.duration || tv.duration });
  update(s);
}
const chromeWay = {
  ready: loadSdk,
  async pick() { try { await ctx().requestSession(); } catch (e) { throw new Error(String(e?.code || e)); } },
  async load(m) {
    const M = window.chrome.cast.media, info = new M.MediaInfo(m.src, m.type);
    info.streamType = m.live ? M.StreamType.LIVE : M.StreamType.BUFFERED;
    info.metadata = new M.GenericMediaMetadata(); info.metadata.title = m.title;
    if (m.poster) info.metadata.images = [new window.chrome.cast.Image(m.poster)];
    if (m.fmp4) { info.hlsSegmentFormat = M.HlsSegmentFormat?.FMP4 || 'fmp4'; info.hlsVideoSegmentFormat = M.HlsVideoSegmentFormat?.FMP4 || 'fmp4'; }
    const r = new M.LoadRequest(info); r.currentTime = m.at; r.autoplay = true;
    await session().loadMedia(r);
  },
  play() { if (remote.isPaused) control.playOrPause(); }, pause() { if (!remote.isPaused) control.playOrPause(); },
  seek(t) { remote.currentTime = t; control.seek(); },
  vol(v) { remote.volumeLevel = v; control.setVolumeLevel(); }, mute() { control.muteOrUnmute(); },
  stop() { ctx().endCurrentSession(true); },
};

/* ---------- Caminho 2: app Android ---------- */
let hello = null, waitPick = null, waitLoad = null;
const send = (o) => native.postMessage(JSON.stringify(o));
if (native) native.onmessage = (e) => {
  let m; try { m = JSON.parse(e.data); } catch { return; }
  if (m.ev === 'hello') return hello?.(m.available);
  if (m.ev === 'picked') { m.ok ? waitPick?.ok() : waitPick?.no(new Error(m.error || 'cancel')); waitPick = null; return; }
  if (m.ev === 'loaded') { m.ok ? waitLoad?.ok() : waitLoad?.no(new Error('load')); waitLoad = null; return; }
  if (m.ev === 'ended' || m.ev === 'error') { if (!loading) finish(m.ev); return; }
  if (m.ev !== 'state') return;
  const s = { connected: m.connected, device: m.device || tv.device, volume: m.volume, muted: m.muted, src: m.src };
  if (!loading && m.connected && m.active) Object.assign(s, { playing: true, paused: m.paused, time: m.time, duration: m.duration || tv.duration });
  update(s);
};
let nativeReady = null;
const appWay = {
  ready: () => (nativeReady ||= new Promise((ok) => { hello = ok; send({ cmd: 'hello' }); setTimeout(() => { nativeReady = null; ok(false); }, 8000); })),
  pick: () => new Promise((ok, no) => { waitPick = { ok, no }; send({ cmd: 'pick' }); }),
  load: (m) => new Promise((ok, no) => { waitLoad = { ok, no }; send({ cmd: 'load', ...m }); }),
  play() { send({ cmd: 'play' }); }, pause() { send({ cmd: 'pause' }); }, seek(t) { send({ cmd: 'seek', at: t }); },
  vol(v) { send({ cmd: 'volume', value: v }); }, mute() { send({ cmd: 'mute' }); }, stop() { send({ cmd: 'stop' }); },
};

/* ---------- Qual caminho este aparelho usa ---------- */
const way = native ? appWay : !window.NexusAndroid && /Chrome\/|Chromium\//.test(ua) && !/; wv\)/.test(ua) ? chromeWay : null;
/** O botão aparece em celular, tablet e computador; na própria TV não faz sentido. */
export const showButton = () => !isTV();
export const airplay = (v) => !way && typeof v?.webkitShowPlaybackTargetPicker === 'function';
/** Deixa tudo pronto ao abrir o player, para a lista de TVs abrir na hora do toque. */
export const prepare = () => { if (showButton()) way?.ready(); };

const PICK_ERRORS = {
  receiver_unavailable: 'Nenhuma TV encontrada. Ligue a TV e use a mesma rede Wi-Fi neste aparelho e nela.',
  timeout: 'A TV não respondeu. Confira se ela está ligada e na mesma rede Wi-Fi.',
  other: 'Não foi possível conectar à TV. Tente de novo.',
};
/**
 * Dentro do app Android sem a ponte de envio: diz por quê. null = não é o caso.
 * 'antigo': o app instalado é anterior ao envio para a TV (canPickFiles existe da 1.0.5 em diante).
 * 'webview': o app é novo, mas o WebView deste celular não oferece a ponte.
 */
export const appProblem = () => (!window.NexusAndroid || native ? null : typeof window.NexusAndroid.canPickFiles === 'function' ? 'webview' : 'antigo');
/** Endereço que o app Android (de qualquer versão) abre no navegador: sem a barra final, ele não o reconhece como página interna. */
export const browserUrl = (href) => CONFIG.siteUrl.replace(/\/$/, '') + '?navegador=1' + (/^#\//.test(href || '') ? href : '');

/** Abre a lista de TVs. Devolve true se conectou; se não, explica o motivo (menos quando a pessoa só cancelou). */
export async function pickTV() {
  if (!way) { toast('Para enviar para a TV, abra o Nexus Play no Google Chrome'); return false; }
  if (!(await way.ready())) { toast(native ? 'Este celular não tem os serviços do Google usados para enviar para a TV' : 'Este navegador não conseguiu ligar o envio para a TV. Use o Google Chrome'); return false; }
  if (tv.connected) return true;
  try { await way.pick(); } catch (e) { if (e.message !== 'cancel') toast(PICK_ERRORS[e.message] || PICK_ERRORS.other); return false; }
  return true;
}

/* Endereço que a TV consegue abrir. Dentro do APK, os arquivos do app ficam num endereço que só existe no celular: usa o do site. */
export function publicUrl(src) {
  const u = new URL(src, document.baseURI);
  return u.hostname === 'appassets.androidplatform.net' ? new URL(u.pathname.replace(/^\/assets\/www\//, ''), CONFIG.siteUrl).href : u.href;
}
// O receptor precisa saber se o HLS usa segmentos fMP4 (o padrão é TS)
async function isFmp4(url, deep = 0) {
  try {
    const t = await (await fetch(url, { signal: AbortSignal.timeout(6000) })).text();
    if (/#EXT-X-MAP/.test(t)) return true;
    const next = /#EXT-X-STREAM-INF.*\n(?:#.*\n|\s*\n)*([^#\s].*)/.exec(t.replace(/\r/g, ''))?.[1];
    return next && !deep ? isFmp4(new URL(next.trim(), url).href, 1) : false;
  } catch { return false; }
}

let order = 0;
/** Toca uma fonte autorizada na TV, a partir do segundo `at`. info = { id, title, poster, href, source, live } */
export async function sendToTV(s, info, at = 0) {
  const p = providerOf(s), f = formatOf(s), my = ++order;
  if (!p || !MIME[f]) throw new Error('recusada');
  const src = publicUrl(s.src);
  loading = true;
  Object.assign(tv, { playing: false, paused: false, time: at, duration: 0 });
  setNow({ id: info.id, src, title: info.title || 'Nexus Play', poster: info.poster, href: info.href, source: info.source, cert: info.cert });
  emit();
  try {
    const fmp4 = f === 'hls' && await isFmp4(src);
    if (my !== order) return;
    await way.load({ src, type: MIME[f], title: tv.now?.title || 'Nexus Play', poster: /^https:/.test(info.poster || '') ? info.poster : '', at, live: !!info.live, fmp4 });
    if (my !== order) return;
    loading = false; tv.playing = true; emit();
  } catch (e) { if (my === order) { loading = false; setNow(null); emit(); throw e; } }
}
export const tvControl = {
  play: () => way.play(), pause: () => way.pause(), seek(t) { tv.time = t; way.seek(t); },
  vol(v) { v = Math.max(0, Math.min(1, v)); tv.volume = v; way.vol(v); }, mute() { tv.muted = !tv.muted; way.mute(); },
  stop() { order++; way.stop(); },
};

/* ---------- Barra "Na TV": controla sem o player aberto ---------- */
let openControls = () => {};
function bar() {
  let b = $('#tvbar');
  const show = tv.connected && tv.now && !$('.player:not(.mini)');
  if (!show) { b?.remove(); return; }
  if (!b) {
    b = document.createElement('div'); b.id = 'tvbar'; b.setAttribute('role', 'region'); b.setAttribute('aria-label', 'Tocando na TV');
    b.innerHTML = '<button class="tvt" data-t="open"><small></small><b></b></button><button class="pbtn" data-t="play"></button><button class="pbtn" data-t="stop">Parar</button>';
    b.onclick = (e) => { const a = e.target.closest('[data-t]')?.dataset.t; if (a === 'open') openControls(tv.now); if (a === 'play') tv.paused ? tvControl.play() : tvControl.pause(); if (a === 'stop') tvControl.stop(); };
    document.body.append(b);
  }
  $('small', b).textContent = 'Na TV: ' + (tv.device || 'conectada'); $('b', b).textContent = tv.now.title;
  const p = $('[data-t=play]', b); p.textContent = tv.paused ? '▶' : '❚❚'; p.setAttribute('aria-label', tv.paused ? 'Continuar na TV' : 'Pausar na TV'); p.disabled = !tv.playing;
}
/** Liga a barra e retoma o controle da TV, se havia algo tocando quando o app foi fechado. */
export function startTV(open) {
  openControls = open;
  if (showButton() && storage.get(NOW, null)) way?.ready();
}
export const refreshBar = bar;
export const castIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8V5h18v14h-7M3 11a8 8 0 018 8M3 15a4 4 0 014 4M3 19h.01"/></svg>';
export const tvName = () => tv.device || 'TV';
