// Player em tela cheia com controles próprios (funciona com controle remoto).
// Fontes: trailers oficiais no YouTube (API IFrame) ou vídeos diretos autorizados (MP4/HLS nativo).
import { $, $$, esc, storage, toast } from './core.js';

let ytReady;
function loadYT() {
  return (ytReady ||= new Promise((res, rej) => {
    if (window.YT?.Player) return res(window.YT);
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { ytReady = null; rej(new Error('offline')); };
    window.onYouTubeIframeAPIReady = () => res(window.YT);
    document.head.append(s);
    setTimeout(() => rej(new Error('timeout')), 15000);
  }));
}

const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };

// Continuar assistindo (só para o que toca dentro do Nexus Play)
export const resume = {
  all() { return storage.get('np:resume', []); },
  get(id) { return this.all().find((r) => r.id === id); },
  save(r) { const l = this.all().filter((x) => x.id !== r.id); if (r.t > 5 && r.t < r.d - 10) l.unshift(r); storage.set('np:resume', l.slice(0, 30)); },
};

/**
 * openPlayer({ youtube: 'id' } | { src: 'https://…mp4', tracks:[{src,lang,label}] }, { title, poster, itemHref })
 */
export async function openPlayer(source, meta = {}) {
  const live = !!source.youtubeChannel;
  const id = live ? 'live:' + source.youtubeChannel : source.youtube ? 'yt:' + source.youtube : 'src:' + source.src;
  const start = live ? 0 : resume.get(id)?.t || 0;
  const box = document.createElement('div');
  box.className = 'player' + (live ? ' is-live' : '');
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Player: ' + (meta.title || ''));
  box.innerHTML = `
    <div class="stage" id="pl-stage"></div>
    <div class="pl-ui">
      <div class="pl-top"><button class="pbtn" data-a="back" aria-label="Voltar">‹ Voltar</button><h3>${esc(meta.title || '')}</h3>${live ? '<span class="tag live">AO VIVO</span>' : ''}</div>
      <div class="pl-msg" hidden></div>
      <div class="pl-bottom">
        <div class="pl-bar" tabindex="0" role="slider" aria-label="Progresso" aria-valuemin="0" aria-valuemax="100"><i></i><b></b></div>
        <div class="pl-row">
          <button class="pbtn" data-a="rew" aria-label="Voltar 10 segundos">−10s</button>
          <button class="pbtn main" data-a="play" aria-label="Reproduzir ou pausar">❚❚</button>
          <button class="pbtn" data-a="fwd" aria-label="Avançar 10 segundos">+10s</button>
          <span class="pl-time">0:00 / 0:00</span><span class="sp"></span>
          <button class="pbtn" data-a="voldown" aria-label="Diminuir volume">Vol −</button>
          <button class="pbtn" data-a="mute" aria-label="Silenciar">Mudo</button>
          <button class="pbtn" data-a="volup" aria-label="Aumentar volume">Vol +</button>
          <button class="pbtn" data-a="cc" aria-label="Legendas">Legendas</button>
          <button class="pbtn" data-a="audio" aria-label="Faixa de áudio" hidden>Áudio</button>
          <button class="pbtn" data-a="full" aria-label="Tela cheia">Tela cheia</button>
        </div>
      </div>
    </div>`;
  document.body.append(box);
  document.body.classList.add('noscroll');
  const prevFocus = document.activeElement;
  const ui = $('.pl-ui', box), msg = $('.pl-msg', box), bar = $('.pl-bar', box), timeEl = $('.pl-time', box), playBtn = $('[data-a=play]', box);
  const showMsg = (t, retry) => { msg.hidden = false; msg.innerHTML = `<p>${esc(t)}</p>${retry ? '<button class="pbtn" data-a="retry">Tentar novamente</button>' : ''}${meta.fallback ? `<a class="pbtn" href="${esc(meta.fallback)}" target="_blank" rel="noopener">Abrir no site oficial</a>` : ''}`; };
  let hideT; const wake = () => { box.classList.remove('idle'); clearTimeout(hideT); hideT = setTimeout(() => box.classList.add('idle'), 4000); };
  box.addEventListener('mousemove', wake); box.addEventListener('keydown', wake, true); wake();

  // Adaptador comum
  let api = null;
  let timer;
  const close = () => {
    clearInterval(timer);
    try { if (api && !live) resume.save({ id, t: api.time(), d: api.duration(), title: meta.title, poster: meta.poster, href: meta.itemHref, source, at: Date.now() }); } catch {}
    try { api?.destroy(); } catch {}
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    document.body.classList.remove('noscroll');
    box.remove(); prevFocus?.focus?.();
  };
  box.addEventListener('np:close', () => { box.remove = HTMLElement.prototype.remove; close(); });

  const tick = () => {
    if (!api) return;
    const t = api.time(), d = api.duration() || 0;
    timeEl.textContent = `${fmt(t)} / ${fmt(d)}`;
    $('i', bar).style.width = d ? (t / d * 100) + '%' : '0';
    $('b', bar).style.width = (api.buffered() * 100) + '%';
    bar.setAttribute('aria-valuenow', d ? Math.round(t / d * 100) : 0);
    playBtn.textContent = api.paused() ? '▶' : '❚❚';
  };

  try {
    if (source.youtube || live) {
      if (!navigator.onLine) throw new Error('offline');
      let liveVideo = null;
      if (live) {
        try {
          const lj = await fetch(new URL('../data/live.json', import.meta.url), { cache: 'no-store' }).then((r) => r.json());
          const info = lj.channels?.[source.youtubeChannel];
          if (info && info.embed === false) throw new Error('noembed');
          if (info?.video) liveVideo = info.video;
        } catch (e) { if (e.message === 'noembed') throw e; }
      }
      const YT = await loadYT();
      const el = document.createElement('div'); $('#pl-stage', box).append(el);
      let ccOn = false;
      await new Promise((res) => {
        const p = new YT.Player(el, {
          videoId: liveVideo || (live ? 'live_stream' : source.youtube), host: live ? 'https://www.youtube.com' : 'https://www.youtube-nocookie.com',
          playerVars: { ...(live && !liveVideo ? { channel: source.youtubeChannel } : {}), autoplay: 1, controls: 0, rel: 0, modestbranding: 1, playsinline: 1, start: Math.floor(start), cc_lang_pref: 'pt', hl: 'pt-BR', fs: 0, iv_load_policy: 3 },
          events: {
            onReady: () => { api = {
              play: () => p.playVideo(), pause: () => p.pauseVideo(), paused: () => p.getPlayerState() !== 1,
              time: () => p.getCurrentTime() || 0, duration: () => p.getDuration() || 0, seek: (s) => p.seekTo(s, true),
              buffered: () => p.getVideoLoadedFraction() || 0, vol: (v) => { if (v == null) return p.getVolume(); p.setVolume(Math.max(0, Math.min(100, v))); },
              mute: () => (p.isMuted() ? p.unMute() : p.mute()), muted: () => p.isMuted(),
              cc: () => { ccOn = !ccOn; try { if (ccOn) { p.loadModule('captions'); p.setOption('captions', 'track', { languageCode: 'pt' }); } else p.unloadModule('captions'); } catch {} return ccOn; },
              destroy: () => p.destroy(),
            }; res(); },
            onError: (e) => showMsg(live ? 'Este canal não está transmitindo ao vivo agora. Tente mais tarde ou abra o canal oficial.' : { 2: 'Vídeo inválido.', 5: 'Este vídeo não pode ser reproduzido aqui.', 100: 'Vídeo removido ou privado.', 101: 'O dono do vídeo não permite reprodução incorporada.', 150: 'O dono do vídeo não permite reprodução incorporada.' }[e.data] || 'Erro ao reproduzir o vídeo.', false),
            onStateChange: (e) => { if (e.data === 0) showMsg('Fim do vídeo.'); if (e.data === 1) msg.hidden = true; },
          },
        });
      });
    } else {
      const v = document.createElement('video');
      v.src = source.src; v.autoplay = true; v.playsInline = true; if (source.tracks?.length) v.crossOrigin = 'anonymous'; if (meta.poster) v.poster = meta.poster;
      (source.tracks || []).forEach((t, i) => { const tr = document.createElement('track'); Object.assign(tr, { kind: 'subtitles', src: t.src, srclang: t.lang, label: t.label, default: i === 0 }); v.append(tr); });
      $('#pl-stage', box).append(v);
      v.currentTime = start;
      v.onerror = () => showMsg('Não foi possível carregar o vídeo. Verifique sua conexão.', true);
      v.onwaiting = () => { msg.hidden = false; msg.innerHTML = '<p>Carregando…</p>'; };
      v.onplaying = () => { msg.hidden = true; };
      v.onended = () => { if (meta.next) { msg.hidden = false; msg.innerHTML = `<p>Fim do capítulo.</p><button class="pbtn main" data-a="next">▶ ${esc(meta.next.label)}</button>`; $('[data-a=next]', msg).focus(); } else { msg.hidden = false; msg.innerHTML = '<p>Fim do filme.</p>'; } };
      let ccIdx = 0;
      if (v.audioTracks && v.audioTracks.length > 1) $('[data-a=audio]', box).hidden = false;
      api = {
        play: () => v.play(), pause: () => v.pause(), paused: () => v.paused, time: () => v.currentTime, duration: () => v.duration || 0,
        seek: (s) => { v.currentTime = s; }, buffered: () => (v.buffered.length && v.duration ? v.buffered.end(v.buffered.length - 1) / v.duration : 0),
        vol: (x) => { if (x == null) return v.volume * 100; v.volume = Math.max(0, Math.min(1, x / 100)); }, mute: () => { v.muted = !v.muted; }, muted: () => v.muted,
        cc: () => { const tt = [...v.textTracks]; if (!tt.length) { toast('Sem legendas para este vídeo'); return false; } ccIdx = (ccIdx + 1) % (tt.length + 1); tt.forEach((t, i) => t.mode = i === ccIdx - 1 ? 'showing' : 'disabled'); return ccIdx > 0; },
        audio: () => { const at = [...v.audioTracks]; const cur = at.findIndex((a) => a.enabled); at.forEach((a, i) => a.enabled = i === (cur + 1) % at.length); toast('Áudio: ' + (at[(cur + 1) % at.length].label || at[(cur + 1) % at.length].language)); },
        destroy: () => { v.pause(); v.removeAttribute('src'); v.load(); },
      };
    }
  } catch (e) {
    showMsg(e.message === 'noembed' ? 'Este canal só permite assistir no YouTube ou no site oficial.' : e.message === 'offline' || !navigator.onLine ? 'Sem conexão com a internet. Verifique a rede e tente de novo.' : 'Não foi possível iniciar o player.', true);
  }
  timer = setInterval(tick, 500);
  const act = (a) => {
    if (a === 'back') return close();
    if (a === 'retry') { close(); return openPlayer(source, meta); }
    if (a === 'next' && meta.next) { close(); return meta.next.run(); }
    if (!api) return;
    if (a === 'play') api.paused() ? api.play() : api.pause();
    if (a === 'rew') api.seek(Math.max(0, api.time() - 10));
    if (a === 'fwd') api.seek(Math.min(api.duration(), api.time() + 10));
    if (a === 'volup') { api.vol(api.vol() + 10); toast('Volume ' + Math.round(api.vol()) + '%'); }
    if (a === 'voldown') { api.vol(api.vol() - 10); toast('Volume ' + Math.round(api.vol()) + '%'); }
    if (a === 'mute') { api.mute(); toast(api.muted() ? 'Som desligado' : 'Som ligado'); }
    if (a === 'cc') { const on = api.cc(); toast(on ? 'Legendas ativadas' : 'Legendas desativadas'); }
    if (a === 'audio') api.audio?.();
    if (a === 'full') (document.fullscreenElement ? document.exitFullscreen() : box.requestFullscreen?.())?.catch?.(() => {});
    tick();
  };
  box.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) act(b.dataset.a); else if (e.target.closest('.stage')) act('play'); });
  bar.addEventListener('click', (e) => { if (!api) return; const r = bar.getBoundingClientRect(); api.seek((e.clientX - r.left) / r.width * api.duration()); });
  box.addEventListener('keydown', (e) => {
    if (document.activeElement === bar && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); e.stopPropagation(); act(e.key === 'ArrowLeft' ? 'rew' : 'fwd'); }
    if (e.key === 'MediaPlayPause' || e.key === ' ' && document.activeElement === box) { e.preventDefault(); act('play'); }
    if (e.key === 'MediaRewind') act('rew'); if (e.key === 'MediaFastForward') act('fwd');
  }, true);
  playBtn.focus();
  try { if (document.documentElement.classList.contains('tv')) box.requestFullscreen?.().catch(() => {}); } catch {}
  return close;
}
