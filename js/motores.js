// Motores de reprodução do Nexus Player: ligam um endereço de vídeo ao elemento <video>.
// MP4, WebM e HLS do iPhone tocam direto. HLS (hls.js) e DASH (dash.js) só são carregados quando um vídeo precisa deles.
import { formatOf } from './fontes.js';

const libs = {};
const loadLib = (file, name) => (libs[file] ||= new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = new URL('./vendor/' + file, import.meta.url).href;
  s.onload = () => (window[name] ? ok(window[name]) : no(new Error('biblioteca inválida')));
  s.onerror = () => { delete libs[file]; s.remove(); no(new Error('biblioteca não carregou')); };
  document.head.append(s);
}));
const lvl = (h, bitrate) => (h ? h + 'p' : Math.round(bitrate / 1000) + ' kbps');
const apple = /iPhone|iPad|Macintosh.*Version\/.*Safari/.test(navigator.userAgent);

function native(v, s, on) {
  v.addEventListener('error', () => on.error({ code: v.error?.code, detail: v.error?.message || '' }));
  v.src = s.src;
  on.ready();
  return { destroy() { v.pause(); v.removeAttribute('src'); v.load(); } };
}

function hls(v, s, on) {
  const hasNative = !!v.canPlayType('application/vnd.apple.mpegurl');
  if (hasNative && apple) return native(v, s, on);
  let h = null, dead = false, eng = null, mediaFix = false, netFix = 0;
  loadLib('hls.min.js', 'Hls').then((Hls) => {
    if (dead) return;
    if (!Hls.isSupported()) { if (hasNative) { eng = native(v, s, on); return; } return on.error({ kind: 'formato', detail: 'Este aparelho não toca HLS.' }); }
    h = new Hls({ maxBufferLength: 30, backBufferLength: 30 });
    h.on(Hls.Events.MANIFEST_PARSED, () => { on.ready(); on.change(); });
    h.on(Hls.Events.FRAG_BUFFERED, () => { netFix = 0; });
    for (const e of ['LEVEL_SWITCHED', 'SUBTITLE_TRACKS_UPDATED', 'AUDIO_TRACKS_UPDATED']) h.on(Hls.Events[e], () => on.change());
    h.on(Hls.Events.ERROR, (_, d) => {
      if (!d.fatal) return;
      if (d.type === Hls.ErrorTypes.MEDIA_ERROR && !mediaFix) { mediaFix = true; return h.recoverMediaError(); }
      const manifest = /^manifest/.test(d.details);
      if (d.type === Hls.ErrorTypes.NETWORK_ERROR && !manifest && !d.response?.code && netFix++ < 1) return h.startLoad();
      const kind = d.type === Hls.ErrorTypes.KEY_SYSTEM_ERROR || /key/i.test(d.details) ? 'protegido'
        : d.type === Hls.ErrorTypes.MEDIA_ERROR || /Incompatible/i.test(d.details) ? 'formato' : /Parsing/.test(d.details) ? 'link' : undefined;
      on.error({ kind, http: d.response?.code || 0, detail: d.details });
    });
    h.loadSource(new URL(s.src, document.baseURI).href);
    h.attachMedia(v);
  }).catch((e) => { if (!dead) on.error({ kind: 'conexao', detail: e.message }); });
  return {
    qualities: () => (h?.levels || []).map((l, i) => ({ id: i, h: l.height, label: lvl(l.height, l.bitrate) })),
    quality: () => (!h || h.autoLevelEnabled ? -1 : h.loadLevel), playing: () => h?.currentLevel ?? -1,
    setQuality(i) { h.nextLevel = i; },
    audios: () => (h?.audioTracks || []).map((a, i) => ({ id: i, label: a.name || a.lang || 'Áudio ' + (i + 1) })), audio: () => h?.audioTrack ?? 0, setAudio(i) { h.audioTrack = i; },
    texts: () => (h?.subtitleTracks || []).map((t, i) => ({ id: i, label: t.name || t.lang })), text: () => (h?.subtitleDisplay ? h.subtitleTrack : -1),
    setText(i) { if (!h) return; h.subtitleDisplay = i >= 0; h.subtitleTrack = i; },
    destroy() { dead = true; h?.destroy(); eng?.destroy(); v.pause(); },
  };
}

function dash(v, s, on) {
  if (!(window.MediaSource || window.ManagedMediaSource)) { queueMicrotask(() => on.error({ kind: 'formato', detail: 'Este aparelho não toca DASH.' })); return { destroy() {} }; }
  let p = null, dead = false, manual = -1, textOn = -1;
  loadLib('dash.mediaplayer.min.js', 'dashjs').then((dashjs) => {
    if (dead) return;
    const E = dashjs.MediaPlayer.events;
    p = dashjs.MediaPlayer().create();
    p.updateSettings({ debug: { logLevel: 0 }, streaming: { text: { defaultEnabled: false }, buffer: { bufferTimeDefault: 20, bufferToKeep: 30 } } });
    p.on(E.STREAM_INITIALIZED, () => { on.ready(); on.change(); });
    p.on(E.QUALITY_CHANGE_RENDERED, () => on.change());
    p.on(E.ERROR, (e) => {
      const c = e.error?.code;
      if ([12, 16, 21, 29, 33].includes(c)) return; // legenda ou relógio: o vídeo segue
      const http = e.error?.data?.response?.status || 0;
      const kind = [10, 31, 32].includes(c) ? 'link' : [20, 23, 34, 35].includes(c) ? 'formato' : c === 24 || c >= 100 ? 'protegido' : undefined;
      on.error({ kind, http, detail: e.error?.message || '' });
    });
    p.initialize(v, new URL(s.src, document.baseURI).href, false);
  }).catch((e) => { if (!dead) on.error({ kind: 'conexao', detail: e.message }); });
  const safe = (f, d) => { try { return p ? f() ?? d : d; } catch { return d; } };
  const reps = () => safe(() => p.getRepresentationsByType('video'), []);
  return {
    qualities: () => reps().map((r, i) => ({ id: i, h: r.height, label: lvl(r.height, r.bandwidth) })),
    quality: () => manual, playing: () => { const c = safe(() => p.getCurrentRepresentationForType('video'), null); return c ? reps().findIndex((r) => r.id === c.id) : -1; },
    setQuality(i) { manual = i; p.updateSettings({ streaming: { abr: { autoSwitchBitrate: { video: i < 0 } } } }); if (i >= 0) p.setRepresentationForTypeById('video', reps()[i].id, true); },
    audios: () => safe(() => p.getTracksFor('audio'), []).map((a, i) => ({ id: i, label: a.labels?.[0]?.text || a.lang || 'Áudio ' + (i + 1) })),
    audio: () => { const c = safe(() => p.getCurrentTrackFor('audio'), null); return safe(() => p.getTracksFor('audio'), []).findIndex((a) => a.index === c?.index); }, setAudio(i) { p.setCurrentTrack(p.getTracksFor('audio')[i]); },
    texts: () => safe(() => p.getTracksFor('text'), []).map((t, i) => ({ id: i, label: t.labels?.[0]?.text || t.lang || 'Legenda ' + (i + 1) })),
    text: () => textOn, setText(i) { textOn = i; safe(() => p.setTextTrack(i)); },
    destroy() { dead = true; try { p?.destroy(); } catch {} v.pause(); },
  };
}

/** Liga a fonte ao vídeo. on = { ready(), error(raw), change() }. O motor "native" chama ready() na mesma hora, dentro do clique. */
export function attach(v, s, on) {
  const f = formatOf(s);
  return f === 'hls' ? hls(v, s, on) : f === 'dash' ? dash(v, s, on) : native(v, s, on);
}

/* ---------- Legendas em arquivo separado (.vtt ou .srt) ---------- */
export function toVtt(t) {
  t = t.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (/^WEBVTT/.test(t)) return t;
  return 'WEBVTT\n\n' + t.replace(/(\d{1,2}:\d{2}:\d{2})[,.](\d{1,3})/g, (_, a, b) => a.padStart(8, '0') + '.' + b.padEnd(3, '0'));
}
