// Player em tela cheia com controles próprios (funciona com controle remoto).
// Fontes: YouTube oficial (API IFrame) ou vídeos diretos autorizados (MP4, HLS, DASH). Registro e diagnóstico em fontes.js, motores em motores.js.
import { $, $$, esc, storage, mine, toast, history, kids, kidsOk, certAllowed } from './core.js';
import { usableSources, providerOf, formatOf, formatName, health, classify, investigate, weight, light, PROBLEMS } from './fontes.js';
import { attach, toVtt } from './motores.js';
import { CONFIG } from './config.js';
import { canWatch } from './planos.js';
import { tv, tvControl, tvName, showButton, prepare, pickTV, sendToTV, airplay, appProblem, browserUrl, publicUrl, refreshBar, castIcon } from './transmitir.js';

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

// Registro de diagnóstico (lido pela página TESTE DO PLAYER)
export const playerLog = (window.NexusPlayerLog ||= []);
const log = (m) => { playerLog.push(new Date().toLocaleTimeString('pt-BR') + ' ' + m); if (playerLog.length > 80) playerLog.shift(); };
// Mensagem real do erro do elemento <video>
export function mediaError(err, src = '') {
  const c = err?.code;
  const why = {
    1: 'a reprodução foi interrompida',
    2: 'falha de rede ao baixar o vídeo (internet ou servidor da fonte)',
    3: 'o aparelho não conseguiu decodificar o vídeo',
    4: 'o arquivo não existe, foi bloqueado pela fonte ou o formato não é suportado por este aparelho',
  }[c] || 'erro desconhecido';
  return `Não foi possível reproduzir: ${why} (código ${c ?? '?'}${err?.message ? ', ' + err.message : ''}).`;
}

const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };

const AUDIO = { en: 'Inglês (som original)', pt: 'Português (som original)' };

// Continuar assistindo (só para o que toca dentro do Nexus Play)
export const resume = {
  raw: () => mine.get('np:resume', []),
  all() { return this.raw().filter(kidsOk); }, // o infantil só vê o que tem classificação permitida
  get(id) { return this.raw().find((r) => r.id === id); },
  save(r) { const l = this.raw().filter((x) => x.id !== r.id); if (r.t > 5 && r.t < r.d - 10) l.unshift(r); mine.set('np:resume', l.slice(0, 30)); },
  remove(id) { mine.set('np:resume', this.raw().filter((x) => x.id !== id)); },
};

// O que toca na TV também entra em "Continuar assistindo", com o player aberto ou não
let tvSaved = 0;
tv.on((ev) => {
  const n = tv.now;
  if (!n || (ev === 'state' && (!tv.playing || Date.now() - tvSaved < 10000)) || !(tv.duration > 0) || !(tv.time > 5)) return;
  tvSaved = Date.now();
  resume.save({ id: n.id, t: tv.time, d: tv.duration, title: n.title, poster: n.poster, href: n.href, source: n.source, cert: n.cert, at: Date.now() });
});

/**
 * openPlayer(fonte, { title, poster, itemHref, cert, fallback, next })
 * fonte.audio: rádio, podcast ou música (tela com capa, pode minimizar e tocar com a tela apagada); fonte.live: sinal ao vivo
 * fonte: { embed: 'player oficial da emissora' } | { youtube: 'id' } | { youtubeChannel: 'id' } | { src, quality: 480, tracks: [{ src, lang, label, default }], live }
 * fonte.alternatives: outras fontes autorizadas do mesmo vídeo, tentadas em ordem quando uma falha.
 * fonte.key: identidade do vídeo para "Continuar assistindo" (não muda quando a fonte muda).
 */
export async function openPlayer(source, meta = {}) {
  // Última barreira do perfil infantil: vale para qualquer caminho que chegue ao player
  if (kids() && !certAllowed(meta.cert)) { toast('Este conteúdo não está disponível no perfil infantil'); return; }
  const live = !!source.youtubeChannel, audio = !!source.audio, onAir = live || !!source.live;
  const canTV = showButton() && !audio && !source.embed && !source.local; // áudio, player de emissora e vídeo guardado aqui tocam só neste aparelho
  const spoken = AUDIO[meta.fala] ? meta.fala : ''; let subTold = false; // idioma falado no filme, quando se sabe
  const say = (t) => (audio ? t.replace(/vídeo/g, 'áudio').replace(/Vídeo/g, 'Áudio') : t);
  $('.player.mini')?.dispatchEvent(new CustomEvent('np:close')); // um som de cada vez
  const id = live ? 'live:' + source.youtubeChannel : source.youtube ? 'yt:' + (source.key || source.youtube) : source.embed ? 'emb:' + source.embed : 'src:' + (source.key || source.src);
  const fallback = source.youtube ? 'https://www.youtube.com/watch?v=' + encodeURIComponent(source.youtube) : meta.fallback;
  const start = onAir ? 0 : resume.get(id)?.t || 0;
  const box = document.createElement('div');
  box.className = 'player' + (onAir ? ' is-live' : '') + (audio ? ' is-audio' : '') + (source.embed ? ' is-embed' : '');
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Player: ' + (meta.title || ''));
  box.innerHTML = `
    <div class="stage" id="pl-stage"></div>${audio && !source.embed ? `<div class="pl-art" style="--c:${esc(meta.color || '#3a2f12')}">${meta.poster ? `<img src="${esc(meta.poster)}" alt="" onerror="this.remove()">` : `<span class="clogo big">${esc(meta.title || '')}</span>`}<b>${esc(meta.title || '')}</b><small>${esc(meta.sub || '')}</small></div>` : ''}
    <div class="pl-ui">
      <div class="pl-top"><button class="pbtn" data-a="back" aria-label="Voltar">‹ Voltar</button><h3>${esc(meta.title || '')}</h3>${onAir ? '<span class="tag live">AO VIVO</span>' : ''}${audio && !source.embed ? '<button class="pbtn" data-a="min" aria-label="Minimizar e continuar ouvindo">Minimizar</button>' : ''}${canTV ? `<button class="pbtn cast" data-a="tv">${castIcon}<span>Enviar para a TV</span></button>` : ''}</div>
      <div class="pl-msg" hidden></div>
      <div class="pl-bottom">
        <div class="pl-bar" tabindex="0" role="slider" aria-label="Progresso" aria-valuemin="0" aria-valuemax="100"><i></i><b></b></div>
        <div class="pl-row">
          <button class="pbtn" data-a="rew" aria-label="Voltar 10 segundos">−10s</button>
          <button class="pbtn main" data-a="play" aria-label="Reproduzir ou pausar">❚❚</button>
          <button class="pbtn" data-a="fwd" aria-label="Avançar 10 segundos">+10s</button>
          ${audio && meta.next ? '<button class="pbtn" data-a="next" aria-label="Próxima faixa">Próxima</button>' : ''}<span class="pl-time">0:00 / 0:00</span><span class="sp"></span>
          <button class="pbtn" data-a="voldown" aria-label="Diminuir volume">Vol −</button>
          <button class="pbtn" data-a="mute" aria-label="Silenciar">Mudo</button>
          <button class="pbtn" data-a="volup" aria-label="Aumentar volume">Vol +</button>
          <button class="pbtn" data-a="cc" aria-label="Legendas"${audio ? ' hidden' : ''}>Legendas</button>
          <button class="pbtn" data-a="audio" aria-label="Idioma do áudio" hidden>Idioma</button>
          <button class="pbtn" data-a="quality" aria-label="Qualidade do vídeo" hidden>Qualidade</button>
          <button class="pbtn" data-a="source" aria-label="Fonte do vídeo">Fonte</button>
          <button class="pbtn" data-a="full" aria-label="Tela cheia"${audio ? ' hidden' : ''}>Tela cheia</button>
        </div>
      </div>
    </div>`;
  document.body.append(box);
  document.body.classList.add('noscroll');
  const prevFocus = document.activeElement;
  const ui = $('.pl-ui', box), msg = $('.pl-msg', box), bar = $('.pl-bar', box), timeEl = $('.pl-time', box), playBtn = $('[data-a=play]', box);
  const showMsg = (t, retry) => { t = say(t); msg.hidden = false; msg.innerHTML = `<p>${esc(t)}</p>${retry ? '<button class="pbtn" data-a="retry">Tentar novamente</button>' : ''}${fallback ? `<a class="pbtn" href="${esc(fallback)}" target="_blank" rel="noopener">Abrir no site oficial</a>` : ''}`; };
  const ccUp = () => box.style.setProperty('--ccup', $('.pl-bottom', box).offsetHeight + 'px'); // com os botões na tela, a legenda sobe a altura deles
  let hideT; const wake = () => { box.classList.remove('idle'); ccUp(); clearTimeout(hideT); hideT = setTimeout(() => (msg.hidden && !audio && !source.embed && !$('.pl-menu', box) ? box.classList.add('idle') : wake()), 4000); };
  box.addEventListener('mousemove', wake); box.addEventListener('keydown', wake, true); wake();

  // Adaptador comum
  let api = null;
  let timer, noStart, closed = false, ticks = 0, watch = () => {}, offTV = () => {}, castHere = null;
  // Guarda o ponto do vídeo. Se o vídeo nem chegou a tocar (erro, fechou antes), o ponto salvo antes continua valendo.
  const persist = () => {
    try {
      if (!api || onAir) return;
      const t = api.time(), d = api.duration();
      if (!(d > 0) || !(t > 5)) return;
      resume.save({ id, t, d, title: meta.title, poster: meta.poster, href: meta.itemHref, source, cert: meta.cert, at: Date.now() });
    } catch {}
  };
  const onHide = () => { if (document.visibilityState === 'hidden') persist(); };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', persist);
  const close = () => {
    if (closed) return;
    closed = true;
    clearInterval(timer); clearTimeout(noStart); clearTimeout(hideT); offTV();
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('pagehide', persist);
    persist(); mediaKeys(null);
    try { api?.destroy(); } catch {}
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    document.body.classList.remove('noscroll', 'has-mini');
    box.remove(); prevFocus?.focus?.(); refreshBar();
  };
  box.addEventListener('np:close', close);

  const tick = () => {
    watch();
    if (!api) return;
    const t = api.time(), d = api.duration() || 0;
    timeEl.textContent = `${fmt(t)} / ${fmt(d)}`;
    $('i', bar).style.width = d ? (t / d * 100) + '%' : '0';
    $('b', bar).style.width = (api.buffered() * 100) + '%';
    bar.setAttribute('aria-valuenow', d ? Math.round(t / d * 100) : 0);
    playBtn.textContent = api.paused() ? '▶' : '❚❚';
    if (++ticks % 20 === 0 && !api.paused()) persist(); // a cada 10 s: não perde o ponto se a TV desligar
  };

  // Menu de escolha (qualidade, legendas, áudio, fonte): o controle remoto fica preso nele até escolher ou apertar Voltar
  const closeMenu = () => { const m = $('.pl-menu', box); if (!m) return false; const from = m.from; m.remove(); from?.focus?.(); return true; };
  const pickMenu = (title, items, info = '') => {
    if (closeMenu() || !items) return;
    const m = document.createElement('div'); m.className = 'pl-menu'; m.setAttribute('role', 'menu'); m.setAttribute('aria-label', title); m.from = document.activeElement;
    m.innerHTML = `<h4>${esc(title)}</h4>${info}${items.map((it, i) => `<button class="pbtn${it.on ? ' on' : ''}" role="menuitemradio" aria-checked="${!!it.on}" data-pick="${i}">${it.on ? '✓ ' : ''}${esc(it.label)}</button>`).join('')}<button class="pbtn" data-pick="x">Fechar</button>`;
    m.addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('[data-pick]'); if (!b) return; closeMenu(); items[b.dataset.pick]?.run?.(); });
    m.addEventListener('np:menuclose', closeMenu);
    ui.append(m); ($('.on', m) || $('button', m)).focus(); wake();
  };
  // De onde vem o vídeo, com que autorização, e as outras fontes disponíveis
  const sourceMenu = () => {
    const s = api?.source?.() || source, p = providerOf(s);
    const st = api ? 'funcionando agora' : health.get(s)?.ok === false ? 'falhou neste aparelho: ' + (PROBLEMS[health.get(s).kind] || [''])[0].toLowerCase() : 'ainda não começou';
    pickMenu(say('Fonte do vídeo'), api?.sourceItems?.() || [], p ? `<dl><dt>Fornecedor</dt><dd>${esc(p.name)}</dd><dt>Formato</dt><dd>${esc(formatName(formatOf(s)))}</dd><dt>Situação</dt><dd>${esc(st)}</dd><dt>Autorização</dt><dd>${esc(s.auth || p.auth)}</dd></dl>` : '<p>Fonte não autorizada.</p>');
  };

  // Enviar para a TV: só vídeos diretos. O YouTube não permite, então a pessoa envia pelo próprio YouTube
  const tvMenu = async () => {
    if (source.youtube || live) return pickMenu('Enviar para a TV', [], `<p>Este vídeo é do YouTube, que só pode ser enviado pelo aplicativo dele. Abra o vídeo lá e toque no ícone ${castIcon} de transmitir.</p>${fallback ? `<a class="pbtn" href="${esc(fallback)}" target="_blank" rel="noopener">${/youtube\.com|youtu\.be/.test(fallback) ? 'Abrir no YouTube' : 'Abrir no site oficial'}</a>` : ''}`);
    if (!castHere) return;
    // No perfil infantil não há atalho para o navegador, onde os limites do perfil não valem.
    // App Android sem envio: explica o motivo certo e oferece o caminho que funciona já, pelo navegador
    const bad = appProblem(), link = (href, t) => `<a class="pbtn" href="${esc(href)}" target="_blank" rel="noopener">${t}</a>`;
    if (bad) return pickMenu('Enviar para a TV', [], `<p>${bad === 'antigo'
      ? 'O Nexus Play instalado <b>neste celular</b> ainda é uma versão antiga, sem o envio. Atualizar o app da TV não atualiza o do celular.'
      : 'O app está atualizado, mas um componente do Android neste celular, o <b>WebView</b>, não liberou o envio.'}</p>${kids() ? '<p>Peça a um adulto para resolver isso no perfil dele.</p>' : `<p>Para enviar agora, abra este vídeo no Google Chrome e toque lá em <b>Enviar para a TV</b>.</p>${link(browserUrl(meta.itemHref), 'Abrir no navegador')}${bad === 'antigo' ? link(CONFIG.apkUrl, 'Baixar o app novo') : link('https://play.google.com/store/apps/details?id=com.google.android.webview', 'Atualizar o WebView')}`}`);
    if (box.classList.contains('on-tv')) return pickMenu('Na TV: ' + tvName(), [{ label: 'Continuar neste aparelho', run: () => castHere.back() }, { label: 'Parar na TV', run: () => { castHere.leave(); tvControl.stop(); close(); } }]);
    const vv = $('video', box);
    if (airplay(vv)) return vv.webkitShowPlaybackTargetPicker();
    if (await pickTV() && !closed && !box.classList.contains('on-tv')) castHere.go();
  };

  // Botões e teclas ligados antes de carregar a fonte: Voltar funciona mesmo se o YouTube demorar
  const act = (a) => {
    if (a === 'back') return close();
    if (a === 'retry') { close(); return openPlayer(source, meta); }
    if (a === 'source') return sourceMenu();
    if (a === 'min') {
      const mini = box.classList.toggle('mini'); document.body.classList.toggle('noscroll', !mini); document.body.classList.toggle('has-mini', mini);
      const b = $('[data-a=min]', box); b.textContent = mini ? 'Abrir' : 'Minimizar'; b.setAttribute('aria-label', mini ? 'Abrir o player' : 'Minimizar e continuar ouvindo'); $('[data-a=back]', box).textContent = mini ? 'Fechar' : '‹ Voltar';
      refreshBar(); return;
    }
    if (a === 'tv') return tvMenu();
    if (a === 'next' && meta.next) { close(); return meta.next.run(); }
    if (a === 'tapplay') { box.dispatchEvent(new Event('np:tapplay')); return; }
    if (a === 'full') {
      const req = box.requestFullscreen || box.webkitRequestFullscreen;
      const r = document.fullscreenElement ? document.exitFullscreen() : req ? req.call(box) : null;
      if (!r && !document.fullscreenElement) { const vv = $('video', box); vv?.webkitEnterFullscreen?.(); }
      r?.catch?.((err) => { log('Tela cheia recusada: ' + err.message); toast('Este aparelho não liberou a tela cheia'); });
      return;
    }
    if (!api) return;
    if (a === 'play') api.paused() ? api.play() : api.pause();
    if (a === 'rew') api.seek(Math.max(0, api.time() - 10));
    if (a === 'fwd') api.seek(Math.min(api.duration(), api.time() + 10));
    if (a === 'volup') { api.vol(api.vol() + 10); toast('Volume ' + Math.round(api.vol()) + '%'); }
    if (a === 'voldown') { api.vol(api.vol() - 10); toast('Volume ' + Math.round(api.vol()) + '%'); }
    if (a === 'mute') { api.mute(); toast(api.muted() ? 'Som desligado' : 'Som ligado'); }
    if (a === 'quality') return pickMenu('Qualidade', api.qualityItems?.());
    if (a === 'cc' && api.textItems) { const l = api.textItems(); return l.length > 1 ? pickMenu('Legendas', l) : toast(box.classList.contains('on-tv') ? 'As legendas ainda não vão para a TV' : 'Sem legendas para este vídeo'); }
    if (a === 'audio') {
      const l = api.audioItems?.() || [];
      if (l.length > 1 || !spoken) return pickMenu('Idioma do áudio', l);
      // Filme com um som só: diz qual é e oferece a legenda em português no mesmo lugar
      const pt = spoken !== 'pt' && api.textItems?.().find((t) => t.lang === 'pt');
      return pickMenu('Idioma do áudio', [{ label: AUDIO[spoken], on: true }, ...(pt ? [{ label: 'Legenda em português', on: pt.on, run: pt.on ? api.textItems()[0].run : pt.run }] : [])], spoken === 'pt' ? '' : `<p>Este filme só tem o som original.${pt ? ' Para entender em português, ligue a legenda.' : ' Ainda não temos legenda em português para ele.'}</p>`);
    }
    if (a === 'cc') { const on = api.cc(); toast(on ? 'Legendas ativadas' : 'Legendas desativadas'); }
    tick();
  };
  box.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) act(b.dataset.a); else if (e.target.closest('.stage')) act('play'); });
  bar.addEventListener('click', (e) => { if (!api) return; const r = bar.getBoundingClientRect(); api.seek((e.clientX - r.left) / r.width * api.duration()); });
  box.addEventListener('keydown', (e) => {
    if ($('.pl-menu', box)) return;
    if (document.activeElement === bar && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); e.stopPropagation(); act(e.key === 'ArrowLeft' ? 'rew' : 'fwd'); }
    if (e.key === 'MediaPlayPause' || e.key === ' ' && document.activeElement === box) { e.preventDefault(); act('play'); }
    if (e.key === 'MediaPlay') api?.play(); if (e.key === 'MediaPause' || e.key === 'MediaStop') api?.pause();
    if (e.key === 'MediaRewind') act('rew'); if (e.key === 'MediaFastForward') act('fwd');
  }, true);
  playBtn.focus(); refreshBar();
  try { if (document.documentElement.classList.contains('tv') && !window.NexusAndroid) box.requestFullscreen?.().catch(() => {}); } catch {}

  // Botões do aparelho (fone de ouvido, tela de bloqueio) para o áudio
  function mediaKeys(on) {
    const ms = navigator.mediaSession; if (!audio || !ms) return;
    const map = on ? { play: () => api?.play(), pause: () => api?.pause(), stop: close, ...(onAir ? {} : { seekbackward: () => act('rew'), seekforward: () => act('fwd') }), ...(meta.next ? { nexttrack: () => act('next') } : {}) } : {};
    try { ms.metadata = on ? new MediaMetadata({ title: meta.title || '', artist: meta.sub || 'Nexus Play', artwork: meta.poster ? [{ src: meta.poster }] : [] }) : null; } catch {}
    for (const k of ['play', 'pause', 'stop', 'seekbackward', 'seekforward', 'nexttrack']) try { ms.setActionHandler(k, map[k] || null); } catch {}
  }
  // Histórico: entra só o que tocou de verdade no app (trailers ficam de fora)
  const watched = (done) => { if (meta.itemHref || live) history.add({ id, title: meta.title, poster: meta.poster, href: meta.itemHref, live: onAir, source, cert: meta.cert, done }); };
  try {
    if (!canWatch(meta.plan)) throw new Error('plano');
    if (!usableSources(source).length) throw new Error('recusada');
    if (source.embed) {
      // Player da própria emissora: os botões de tocar e volume são os dela
      if (!navigator.onLine) throw new Error('offline');
      const f = document.createElement('iframe');
      Object.assign(f, { src: source.embed, title: meta.title || 'Player oficial', allow: 'autoplay; fullscreen; encrypted-media', referrerPolicy: 'strict-origin-when-cross-origin', tabIndex: 0 });
      f.onload = () => { if (closed) return; msg.hidden = true; log('Player oficial aberto: ' + source.embed); watched(); };
      showMsg('Abrindo o player oficial da emissora…'); $('#pl-stage', box).append(f);
      const src = document.createElement('p'); src.className = 'pl-credit'; src.textContent = 'Use o botão de tocar da emissora. Fonte: EBC, Empresa Brasil de Comunicação.'; ui.append(src);
    } else if (source.youtube || live) {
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
      if (closed) return close;
      const el = document.createElement('div'); $('#pl-stage', box).append(el);
      let ccOn = false, played = false;
      await new Promise((res, rej) => {
        const readyT = setTimeout(() => rej(new Error('timeout')), 25000);
        const p = new YT.Player(el, {
          videoId: liveVideo || (live ? 'live_stream' : source.youtube), host: live ? 'https://www.youtube.com' : 'https://www.youtube-nocookie.com',
          playerVars: { ...(live && !liveVideo ? { channel: source.youtubeChannel } : {}), autoplay: 1, controls: 0, rel: 0, modestbranding: 1, playsinline: 1, start: Math.floor(start), cc_lang_pref: 'pt', hl: 'pt-BR', fs: 0, iv_load_policy: 3 },
          events: {
            onReady: () => { clearTimeout(readyT); if (closed) { try { p.destroy(); } catch {} return res(); } log('YouTube pronto'); api = {
              play: () => p.playVideo(), pause: () => p.pauseVideo(), paused: () => p.getPlayerState() !== 1,
              time: () => p.getCurrentTime() || 0, duration: () => p.getDuration() || 0, seek: (s) => p.seekTo(s, true),
              buffered: () => p.getVideoLoadedFraction() || 0, vol: (v) => { if (v == null) return p.getVolume(); p.setVolume(Math.max(0, Math.min(100, v))); },
              mute: () => (p.isMuted() ? p.unMute() : p.mute()), muted: () => p.isMuted(),
              cc: () => { ccOn = !ccOn; try { if (ccOn) { p.loadModule('captions'); p.setOption('captions', 'track', { languageCode: 'pt' }); } else p.unloadModule('captions'); } catch {} return ccOn; },
              destroy: () => p.destroy(),
            }; res(); },
            onError: (e) => {
              const kind = e.data === 100 || e.data === 2 ? 'link' : e.data === 5 ? 'formato' : 'externo';
              log(`YouTube: erro ${e.data} (${PROBLEMS[kind][0]})`); health.set(source, false, kind);
              const [other, ...rest] = live ? [] : source.alternatives || [];
              if (other) { toast('Este trailer não abriu. Tentando outro trailer oficial…'); close(); return openPlayer({ ...other, key: source.key || source.youtube, alternatives: rest }, meta); }
              showMsg(live ? 'Este canal não está transmitindo ao vivo agora. Tente mais tarde ou abra o canal oficial.' : { 2: 'Vídeo inválido.', 5: 'Este vídeo não pode ser reproduzido aqui.', 100: 'Vídeo removido ou privado.', 101: 'O dono do vídeo não permite reprodução incorporada.', 150: 'O dono do vídeo não permite reprodução incorporada.' }[e.data] || 'Erro ao reproduzir o vídeo.', false);
            },
            onStateChange: (e) => { if (e.data === 0) showMsg('Fim do vídeo.'); if (e.data === 1) { msg.hidden = true; if (!played) { played = true; health.set(source, true); watched(); } } },
          },
        });
      });
    } else {
      const list = usableSources(source), tried = new Set();
      let v, eng, cur, gen = 0, pos = start, started = false, askedMirrors = false, retried = false, vol = 1, muted = false, stall = 0, last = -1, good = 0, sub = -1, first = null, tapPlay = () => {};
      const mark = (a, on) => { $(`[data-a=${a}]`, box).hidden = !on; };
      const refresh = () => { if (!api) return; mark('quality', api.qualityItems().length > 1); mark('audio', api.audioItems().length > 1 || !!spoken); ccUp(); };
      const name = (s) => [providerOf(s).name + (s.mirror ? ' (outro servidor)' : ''), s.label || '', s.quality ? s.quality + 'p' : ''].filter(Boolean).join(', ');
      const here = () => { return v?.currentTime > 1 ? v.currentTime : pos; };
      const files = [...new Map(list.filter((x) => x.quality && !x.mirror).map((x) => [x.quality, x])).values()].sort((a, b) => b.quality - a.quality);

      /* ---- Contra travamentos (vídeo em arquivo único; HLS e DASH já ajustam a qualidade sozinhos) ----
         Parou por falta de dados: espera juntar um bom trecho antes de continuar, em vez de tocar 1 s e parar de novo.
         Se não está no servidor rápido do acervo, procura a cópia em outro. Se continua parando, passa para a versão mais leve no mesmo ponto. */
      let hold = null, stalls = [], sought = 0, manual = false, frames = null, heavy = 0;
      // A escolha da pessoa no menu Qualidade vale mais do que a troca automática, neste filme e nos próximos
      const picked = (o) => { manual = true; light.set(weight(o) < weight(cur)); };
      const direct = () => !audio && !onAir && !source.local && ['mp4', 'webm'].includes(formatOf(cur));
      const ahead = () => { const b = v.buffered, t = v.currentTime; for (let i = 0; i < b.length; i++) if (b.start(i) <= t + 0.3 && b.end(i) >= t) return b.end(i) - t; return 0; };
      const toEnd = () => v.duration > 0 && v.currentTime + ahead() >= v.duration - 1;
      const lighter = (used) => (manual ? null : list.filter((x) => !x.mirror && !used.has(x.src) && weight(x) && weight(x) < weight(cur) * 0.8).sort((a, b) => weight(b) - weight(a))[0]);
      const goLighter = (o, why) => { log(`${why}: mudando para ${name(o)}`); persist(); pos = here(); open(o, `${why}. Mudando para ${o.quality ? o.quality + 'p' : 'uma versão mais leve'}, no mesmo ponto…`); };
      const slowNet = (o) => { light.set(true); goLighter(o, 'O servidor do filme está lento'); };
      const otherServer = async () => {
        askedMirrors = true;
        const my = gen;
        try { list.push(...((await providerOf(cur).mirrors?.(cur)) || [])); } catch {}
        const o = list.find((x) => x.mirror && !tried.has(x.src) && weight(x) === weight(cur));
        if (o && my === gen && !closed) { log('Servidor lento: tentando ' + o.src); persist(); pos = here(); open(o, 'Servidor lento. Tentando outro servidor…'); }
      };
      const stalled = () => {
        stalls = [...stalls.filter((t) => Date.now() - t < 5 * 60e3), Date.now()];
        log(`Travou em ${v.currentTime.toFixed(1)} s (${stalls.length}ª vez), ${name(cur)}`);
        const o = lighter(tried);
        if (o && stalls.length >= 2) return slowNet(o);
        hold = { want: [10, 20, 30][Math.min(stalls.length, 3) - 1], at: Date.now(), max: 0, still: 0 };
        v.pause(); holding();
        if (!askedMirrors && (!cur.fast || (!o && stalls.length >= 3))) otherServer();
      };
      const release = () => { hold = null; tapPlay(); };
      const holding = () => {
        const a = ahead(), o = lighter(tried);
        if (a > hold.max + 0.1) { hold.max = a; hold.still = 0; } else hold.still++;
        // Alguns aparelhos param de baixar com o vídeo pausado: segue com o que já tem
        if (a >= hold.want || toEnd() || (a > 2 && (v.networkState === 1 || hold.still >= 12))) return release();
        if (o && Date.now() - hold.at > 12000) return slowNet(o);
        if (hold.still >= 40) return fail({ kind: 'interrompida' });
        msg.hidden = false; msg.innerHTML = `<p>O servidor do filme está lento. Carregando um trecho para não travar… ${Math.floor(a / hold.want * 100)}%</p>`;
      };
      // Imagem maior do que o aparelho consegue mostrar: quadros perdidos em duas medições seguidas de 10 s
      const checkFrames = () => {
        if (!direct() || !(cur.quality > 480) || document.hidden || ticks % 20) return;
        const q = v.getVideoPlaybackQuality?.(); if (!q) return;
        const total = q.totalVideoFrames - (frames?.total ?? q.totalVideoFrames), lost = q.droppedVideoFrames - (frames?.lost ?? 0);
        frames = { total: q.totalVideoFrames, lost: q.droppedVideoFrames };
        heavy = total >= 100 && lost / total > 0.3 ? heavy + 1 : 0;
        const o = heavy >= 2 && lighter(tried); if (o) goLighter(o, 'Imagem pesada para este aparelho');
      };

      // Troca de fonte: guarda o ponto, desliga a anterior e recomeça de onde estava
      const open = (s, note) => {
        const my = ++gen, live2 = () => my === gen && !closed;
        clearTimeout(noStart); eng?.destroy(); v?.remove(); api = null;
        cur = s; tried.add(s.src); started = false; stall = 0; last = -1; sub = -1; hold = null; stalls = []; frames = null; heavy = 0;
        v = document.createElement(audio ? 'audio' : 'video');
        v.preload = 'auto'; v.playsInline = true; v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', '');
        if (meta.poster && !audio) v.poster = meta.poster;
        v.volume = vol; v.muted = muted;
        const vid = v;
        $('#pl-stage', box).append(v);
        msg.hidden = false; msg.innerHTML = `<p>${esc(note || 'Carregando…')}</p>`;
        log(`Abrindo ${name(s)}, ${formatName(formatOf(s))}: ${s.src}`);
        v.addEventListener('loadedmetadata', () => {
          if (!live2()) return;
          log(`Metadados ok: ${Math.round(vid.duration)} s, ${vid.videoWidth}x${vid.videoHeight}`);
          if (vid.duration === Infinity) box.classList.add('is-live');
          else if (pos > 0 && pos < vid.duration - 5) vid.currentTime = pos;
          refresh();
        }, { once: true });
        v.onseeking = () => { sought = Date.now(); };
        v.onwaiting = () => {
          if (!live2() || hold) return;
          msg.hidden = false; msg.innerHTML = '<p>Carregando…</p>';
          // Esperar logo depois de pular para outro ponto é normal, não é travamento
          if (direct() && started && !vid.paused && !vid.seeking && Date.now() - sought > 1500 && ahead() < 3 && !toEnd()) stalled();
        };
        v.onplaying = () => {
          if (!live2()) return;
          clearTimeout(noStart); msg.hidden = true; log('Reproduzindo em ' + vid.currentTime.toFixed(1) + ' s');
          if (!started) { started = true; health.set(s, true); watched(); mediaKeys(true); }
        };
        // Som sem imagem: o aparelho só decodificou o áudio. Vale como formato incompatível, para tentar outra versão
        if (!audio) v.addEventListener('timeupdate', function check() {
          if (!live2() || vid.currentTime < pos + 1) return;
          vid.removeEventListener('timeupdate', check);
          if (!vid.videoWidth) fail({ kind: 'formato', detail: 'sem imagem' });
        });
        v.onended = () => {
          if (!live2()) return;
          if (onAir) return fail({ kind: 'interrompida' }); // rádio não acaba: a conexão caiu
          msg.hidden = false; watched(true);
          if (audio && meta.next) return act('next');
          if (meta.next) { msg.innerHTML = `<p>Fim do capítulo.</p><button class="pbtn main" data-a="next">▶ ${esc(meta.next.label)}</button>`; $('[data-a=next]', msg).focus(); } else msg.innerHTML = `<p>${audio ? 'Fim do áudio.' : source.local ? 'Fim do vídeo.' : 'Fim do filme.'}</p>`;
        };
        const waitStart = () => { clearTimeout(noStart); noStart = setTimeout(() => { if (live2() && !started) fail({ kind: 'lento' }); }, 30000); };
        // play() chamado já no clique do usuário: navegadores de celular (Android e iPhone) bloqueiam autoplay com som fora do clique
        const tryPlay = () => { waitStart(); vid.play().catch((err) => {
          if (!live2()) return;
          log('play() recusado: ' + err.name);
          if (err.name === 'NotAllowedError') { clearTimeout(noStart); msg.hidden = false; msg.innerHTML = '<p>O aparelho pediu um toque para começar.</p><button class="pbtn main" data-a="tapplay">▶ ' + (audio ? 'Toque para ouvir' : 'Toque para assistir') + '</button>'; $('[data-a=tapplay]', msg).focus(); }
        }); };
        tapPlay = tryPlay;
        waitStart();
        eng = attach(v, s, { ready: () => { if (live2()) tryPlay(); }, error: (raw) => { if (live2()) fail(raw); }, change: () => { if (live2()) refresh(); } });
        const useSource = (o) => () => { if (o.src === cur.src) return; persist(); pos = here(); tried.clear(); first = null; open(o, 'Trocando de fonte…'); };
        const side = s.tracks || [];
        api = {
          source: () => cur,
          play: () => { hold = null; vid.play()?.catch(() => {}); }, pause: () => { if (hold) { hold = null; msg.hidden = true; } vid.pause(); }, paused: () => vid.paused && !hold, time: () => vid.currentTime, duration: () => (isFinite(vid.duration) ? vid.duration : 0),
          seek: (t) => { vid.currentTime = t; if (hold) release(); }, buffered: () => (vid.buffered.length && vid.duration ? vid.buffered.end(vid.buffered.length - 1) / vid.duration : 0),
          vol: (x) => { if (x == null) return vid.volume * 100; vol = vid.volume = Math.max(0, Math.min(1, x / 100)); }, mute: () => { muted = vid.muted = !vid.muted; }, muted: () => vid.muted,
          qualityItems: () => {
            const q = eng?.qualities?.() || [];
            if (q.length < 2) return files.length > 1 ? files.map((o) => ({ label: o.quality + 'p', on: o.quality === cur.quality, run: () => { picked(o); useSource(o)(); } })) : [];
            const now = eng.quality(), playing = q.find((x) => x.id === eng.playing());
            return [{ label: 'Automática' + (now < 0 && playing ? ` (${playing.label})` : ''), on: now < 0, run: () => eng.setQuality(-1) }, ...q.sort((a, b) => b.h - a.h).map((x) => ({ label: x.label, on: now === x.id, run: () => { eng.setQuality(x.id); toast('Qualidade ' + x.label); } }))];
          },
          audioItems: () => {
            if (eng?.audios) return eng.audios().map((a) => ({ label: a.label, on: a.id === eng.audio(), run: () => eng.setAudio(a.id) }));
            const at = [...(vid.audioTracks || [])];
            return at.map((a, i) => ({ label: a.label || a.language || 'Áudio ' + (i + 1), on: a.enabled, run: () => at.forEach((x, k) => { x.enabled = k === i; }) }));
          },
          textItems: () => {
            const inner = eng?.texts ? eng.texts().map((t) => ({ label: t.label, on: eng.text() === t.id, run: () => { offSide(); eng.setText(t.id); } }))
              : [...vid.textTracks].filter((t) => t.kind !== 'metadata' && !t.nexus).map((t) => ({ label: t.label || t.language || 'Legenda', on: t.mode === 'showing', run: () => { off(); t.mode = 'showing'; } }));
            const l = [...inner, ...side.map((t, i) => ({ label: t.label || t.lang, lang: t.lang, on: sub === i, run: () => { off(); useSub(i); mine.set('np:legenda', t.lang); } }))];
            return l.length ? [{ label: 'Desativadas', on: !l.some((x) => x.on), run: () => { off(); if (side.length) mine.set('np:legenda', 'off'); } }, ...l] : [];
          },
          sourceItems: () => (list.length < 2 ? [] : list).map((o) => ({ label: 'Usar ' + name(o), on: o.src === cur.src, run: useSource(o) })),
          destroy: () => { gen++; eng?.destroy(); },
        };
        // Legenda em arquivo separado: baixada só quando a pessoa escolhe
        const sideTracks = [];
        const offSide = () => { sub = -1; sideTracks.forEach((t) => { if (t) t.mode = 'disabled'; }); };
        const off = () => { offSide(); if (eng?.setText) eng.setText(-1); else [...vid.textTracks].forEach((t) => { t.mode = 'disabled'; }); };
        const useSub = async (i) => {
          sub = i;
          try {
            if (!sideTracks[i]) {
              const r = await fetch(side[i].src); if (!r.ok) throw new Error('http ' + r.status);
              const el = document.createElement('track'), url = URL.createObjectURL(new Blob([toVtt(await r.text())], { type: 'text/vtt' }));
              if (!live2()) return URL.revokeObjectURL(url);
              el.onload = () => URL.revokeObjectURL(url);
              Object.assign(el, { kind: 'subtitles', src: url, srclang: side[i].lang, label: side[i].label }); vid.append(el);
              sideTracks[i] = el.track; el.track.nexus = true;
            }
            sideTracks[i].mode = sub === i ? 'showing' : 'disabled';
          } catch (e) { if (live2()) { sub = -1; log('Legenda não carregou: ' + e.message); toast('A legenda não carregou'); } }
        };
        // Vale a última escolha do perfil. Sem escolha, filme em outro idioma começa com a legenda em português
        const want = mine.get('np:legenda', null) || (spoken && spoken !== 'pt' ? 'pt' : ''), byLang = side.findIndex((t) => t.lang === want);
        const def = want === 'off' ? -1 : byLang >= 0 ? byLang : side.findIndex((t) => t.default);
        if (def >= 0) { useSub(def); if (!subTold && !mine.get('np:legenda', null)) { subTold = true; toast('Legenda em português ligada'); } }
        refresh();
      };

      // Uma fonte falhou: identifica o motivo e passa para a próxima autorizada; sem outra, explica o que houve
      const fail = async (raw) => {
        raw = { ...raw, started };
        const s = cur, my = ++gen, kind = classify(raw), code = v?.error?.code;
        clearTimeout(noStart); persist(); pos = here(); api = null; hold = null; v?.pause();
        const why = PROBLEMS[kind];
        log(`Falha em ${name(s)}: ${why[0]}${code ? ' (código ' + code + ')' : ''}${raw.detail ? ' · ' + raw.detail : ''}`);
        const ownFile = ['nexus', 'aparelho'].includes(providerOf(s).id);
        if (kind === 'offline' && !ownFile) {
          showMsg('Sem conexão com a internet. O vídeo volta sozinho quando a rede voltar.', true);
          window.addEventListener('online', () => { if (my === gen && !closed) open(s, 'A internet voltou. Continuando…'); }, { once: true });
          return;
        }
        if (raw.started && !retried && ['interrompida', 'conexao'].includes(kind)) { retried = true; return open(s, 'A transmissão foi interrompida. Reconectando…'); }
        health.set(s, false, kind);
        first ||= { s, raw, code };
        // Formato que o aparelho não toca: o mesmo arquivo em outro servidor falharia igual
        const file = (x) => x.src.split('/').pop();
        if (kind === 'formato') list.forEach((x) => { if (file(x) === file(s)) tried.add(x.src); });
        let next = list.find((x) => !tried.has(x.src));
        if (!next && !askedMirrors) {
          askedMirrors = true;
          msg.hidden = false; msg.innerHTML = `<p>${esc(say(why[0]))}. Procurando outra fonte autorizada…</p>`;
          try { list.push(...((await providerOf(s).mirrors?.(list[0])) || [])); } catch {}
          if (my !== gen || closed) return;
          next = list.find((x) => !tried.has(x.src));
        }
        if (next) { retried = false; return open(next, `${say(why[0])}. Tentando outra fonte autorizada: ${name(next)}…`); }
        const d = await investigate(first.s, first.raw);
        if (my !== gen || closed) return;
        log(`Diagnóstico: ${PROBLEMS[d.kind][0]}. ${d.detail || ''}`);
        showMsg(`${PROBLEMS[d.kind][0]}. ${d.detail || PROBLEMS[d.kind][1]}${tried.size > 1 ? ` Foram tentadas ${tried.size} fontes autorizadas.` : ''}${first.code ? ` (código ${first.code})` : ''}`, true);
        $('[data-a=retry]', msg)?.focus();
      };
      box.addEventListener('np:tapplay', () => tapPlay());
      // Vigia: vídeo tocando mas parado no mesmo ponto por 20 s = transmissão interrompida
      watch = () => {
        if (box.classList.contains('on-tv')) return watchTV();
        if (hold) return holding();
        if (!api || !started || v.paused || v.ended || v.seeking) { stall = 0; return; }
        if (v.currentTime !== last) { last = v.currentTime; stall = 0; if (++good > 240) { good = 0; retried = false; } checkFrames(); } else if (++stall >= 40) fail({ kind: 'interrompida' });
      };

      // Na TV: o vídeo daqui para, a TV baixa direto da fonte e estes botões viram o controle remoto
      const tvTried = new Set();
      // A TV baixa o vídeo sozinha e não avisa que travou: o sinal é o tempo parado depois de ter andado
      let tvLast = -1, tvStill = 0, tvStalls = 0, tvMoving = false;
      const watchTV = () => {
        if (!tv.playing || tv.paused) { tvStill = 0; return; }
        const d = tv.time - tvLast; tvLast = tv.time;
        if (d) { tvMoving = d > 0 && d < 5; tvStill = 0; return; } // um pulo grande é a pessoa avançando o filme
        if (!tvMoving) return;
        if (++tvStill === 8) { tvStalls++; log(`A TV travou (${tvStalls}ª vez), ${name(cur)}`); }
        if ((tvStill === 8 && tvStalls >= 2) || tvStill === 24) { const o = lighter(tvTried); if (o) { light.set(true); toast(`Servidor do filme lento: mudando para ${o.quality ? o.quality + 'p' : 'uma versão mais leve'} na TV`); playOnTV(o, tv.time); } }
      };
      const tvText = (t, again) => { msg.hidden = false; msg.innerHTML = `<p>${esc(t)}</p>${again ? '<button class="pbtn main" data-a="next"></button>' : ''}`; if (again) { const b = $('[data-a=next]', msg); b.textContent = '▶ ' + meta.next.label; b.focus(); } };
      const attachTV = () => {
        ++gen; hold = null; clearTimeout(noStart); pos = here(); eng?.destroy(); eng = null; v?.remove(); v = null; started = false;
        box.classList.add('on-tv'); $('[data-a=tv] span', box).textContent = 'Na TV: ' + tvName();
        $('#pl-stage', box).style.backgroundImage = meta.poster ? `url("${encodeURI(meta.poster)}")` : '';
        api = {
          source: () => cur, play: tvControl.play, pause: tvControl.pause, paused: () => !tv.playing || tv.paused, time: () => tv.time, duration: () => tv.duration, buffered: () => 0,
          seek: tvControl.seek, vol: (x) => { if (x == null) return tv.volume * 100; tvControl.vol(x / 100); }, mute: tvControl.mute, muted: () => tv.muted,
          qualityItems: () => (files.length > 1 ? files.map((o) => ({ label: o.quality + 'p', on: o.src === cur.src, run: () => { if (o.src !== cur.src) { picked(o); tvTried.clear(); playOnTV(o, tv.time); } } })) : []),
          audioItems: () => [], textItems: () => [], sourceItems: () => [], destroy: () => {},
        };
        refresh();
        offTV(); offTV = tv.on((ev) => {
          if (closed) return;
          if (ev === 'disconnected') { toast('A TV foi desconectada'); return backHere(true); }
          if (ev === 'ended') { watched(true); return tvText(meta.next ? 'Fim do capítulo.' : 'Fim do vídeo.', !!meta.next); }
          if (ev === 'error') return tvFailed();
          if (tv.playing) tvText(`${tv.paused ? 'Pausado' : 'Tocando'} na TV: ${tvName()}`);
        });
      };
      const playOnTV = async (s, at) => {
        cur = s; tvTried.add(s.src); tvLast = -1; tvStill = tvStalls = 0; tvMoving = false; if (!api || !box.classList.contains('on-tv')) attachTV();
        tvText(`Enviando para a TV: ${tvName()}…`); log(`Enviando para a TV: ${name(s)}, ${formatName(formatOf(s))}`);
        try { await sendToTV(s, { id, title: meta.title, poster: meta.poster, href: meta.itemHref, source, cert: meta.cert }, at); if (!closed) { watched(); log('Tocando na TV'); } } catch (e) { log('A TV recusou o vídeo: ' + e.message); if (!closed && box.classList.contains('on-tv')) tvFailed(); }
      };
      // A TV não tocou: tenta as outras fontes autorizadas e, sem nenhuma, volta para este aparelho
      const tvFailed = () => {
        const next = list.find((x) => !tvTried.has(x.src)), at = tv.time || pos;
        if (next) return playOnTV(next, at);
        pos = at; toast('A TV não conseguiu tocar este vídeo'); backHere(false); tvControl.stop();
      };
      const leaveTV = () => { offTV(); offTV = () => {}; box.classList.remove('on-tv'); $('#pl-stage', box).style.backgroundImage = ''; $('[data-a=tv] span', box).textContent = 'Enviar para a TV'; api = null; };
      const backHere = (keepTime) => { if (keepTime && tv.time > 1) pos = tv.time; leaveTV(); tvTried.clear(); tried.clear(); first = null; open(cur, 'Continuando neste aparelho…'); };
      castHere = { go: () => { persist(); playOnTV(cur, here()); }, back: () => { backHere(true); tvControl.stop(); }, leave: leaveTV };
      if (tv.connected && canTV) {
        // Já ligado à TV: se é o mesmo vídeo, só retoma o controle; se é outro, manda o novo
        const same = tv.now?.id === id && list.find((s) => tv.now.src === publicUrl(s.src));
        if (same) { cur = same; attachTV(); tvText(`${tv.paused ? 'Pausado' : 'Tocando'} na TV: ${tvName()}`); } else playOnTV(list[0], start);
      } else { if (canTV) prepare(); open(list[0]); }
    }
  } catch (e) {
    if (closed) return close;
    log('Falha ao iniciar: ' + e.message);
    showMsg(e.message === 'plano' ? 'Este conteúdo faz parte de um plano que ainda não está disponível.' : e.message === 'recusada' ? PROBLEMS.recusada.join('. ') : e.message === 'timeout' ? 'O YouTube não respondeu. Tente de novo ou abra no YouTube.' : e.message === 'noembed' ? 'Este canal só permite assistir no YouTube ou no site oficial.' : e.message === 'offline' || !navigator.onLine ? 'Sem conexão com a internet. Verifique a rede e tente de novo.' : 'Não foi possível iniciar o player.', !['recusada', 'plano'].includes(e.message));
  }
  if (closed) return close;
  timer = setInterval(tick, 500);
  return close;
}

/** O canal do YouTube está ao vivo agora? Pergunta ao player oficial, sem som, dentro da caixa. Devolve true só se a imagem começar. */
export async function liveCheck(box, channel) {
  try {
    const YT = await loadYT(); if (!box.isConnected) return false;
    const el = document.createElement('div'); box.append(el);
    return await new Promise((res) => {
      const done = (on) => { clearTimeout(t); try { p.destroy(); } catch {} res(on); };
      const t = setTimeout(() => done(false), 15000);
      const p = new YT.Player(el, { videoId: 'live_stream', host: 'https://www.youtube.com', width: 256, height: 144, playerVars: { channel, autoplay: 1, mute: 1, controls: 0, playsinline: 1 },
        events: { onReady: () => { try { p.mute(); p.playVideo(); } catch {} }, onError: () => done(false), onStateChange: (e) => { if (e.data === 1) done(true); } } });
    });
  } catch { return false; }
}
