// TESTE DO PLAYER: diagnóstico real de reprodução neste aparelho.
// Usa um MP4 próprio do Nexus Play (media/teste-player.mp4, gerado pelo projeto: barras de cor + tom de 440 Hz, 30 s),
// que vem dentro do site e do APK, sem depender de serviço pago ou API externa.
import { $, esc } from './core.js';
import { openPlayer, playerLog, mediaError } from './player.js';
import { PROVIDERS, PROBLEMS, formatName, health, checkSource } from './fontes.js';
import { attach } from './motores.js';

const LOCAL = 'media/teste-player.mp4';
const STREAMS = [['HLS', 'media/teste-stream/teste.m3u8'], ['DASH', 'media/teste-stream/teste.mpd']]; // 12 s, duas qualidades e legenda, também do projeto
const REMOTE = 'https://archive.org/download/superman_1941/superman_1941_512kb.mp4'; // domínio público
const TRAILER = '2Y9Wc_waDNs'; // trailer oficial (canal The Chosen Brasil)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function playerTest(el) {
  const ua = navigator.userAgent;
  const v0 = document.createElement('video');
  const can = (t) => v0.canPlayType(t) || 'não';
  const env = [
    ['Aparelho', /NexusPlayTV/.test(ua) ? 'App Nexus Play (TV)' : window.NexusAndroid ? 'App Nexus Play (Android)' : /; wv\)/.test(ua) ? 'WebView Android' : /Android/.test(ua) ? 'Navegador Android' : /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : 'Computador'],
    ['Navegador', (ua.match(/(Chrome|CriOS|Firefox|Version)\/[\d.]+/) || [''])[0] + (/Android [\d.]+/.exec(ua)?.[0] ? ' · ' + /Android [\d.]+/.exec(ua)[0] : '')],
    ['MP4 H.264 + AAC', can('video/mp4; codecs="avc1.42E01E, mp4a.40.2"')],
    ['HLS (.m3u8) nativo', can('application/vnd.apple.mpegurl')],
    ['WebM', can('video/webm; codecs="vp9, opus"')],
    ['Tela cheia disponível', document.fullscreenEnabled || document.webkitFullscreenEnabled ? 'sim' : 'não'],
    ['Internet', navigator.onLine ? 'conectado' : 'sem conexão'],
  ];
  el.innerHTML = `<div class="phead"><div><h1>Teste do player</h1><p>Confere de verdade se este aparelho reproduz vídeo no Nexus Play.</p></div></div>
    <section class="sect diag">
      <table class="dtab">${env.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>
      <div class="dvid"><video id="dv" controls playsinline preload="metadata" src="${LOCAL}"></video></div>
      <div class="acts"><button class="btn gold" id="d-run">▶ Iniciar teste completo</button>
        <button class="btn" id="d-full">Testar tela cheia</button>
        <button class="btn ghost" id="d-app">Abrir o vídeo de teste no player do app</button></div>
      <p class="muted small">Ligue o som: o vídeo de teste tem um tom contínuo (lá, 440 Hz). Vídeo gerado pelo próprio projeto Nexus Play.</p>
      <div class="acts">${STREAMS.map(([n], i) => `<button class="btn ghost" data-stream="${i}">Abrir teste ${n} no player</button>`).join('')}</div>
      <ol class="dres" id="d-res"></ol>
      <h2>Fontes de vídeo</h2>
      <p class="muted small">O player só toca vídeos destas fontes. Qualquer outro endereço é recusado.</p>
      <div class="fontes">${PROVIDERS.map((p) => `<div class="fonte" data-fonte="${p.id}"><h3>${esc(p.name)} <span class="st"></span></h3><p>${esc(p.content)}</p><p>Formatos: ${esc(p.formats.map(formatName).join(', '))}</p><p>Origem: ${esc(p.origin)}</p><p>Autorização: ${esc(p.auth)}</p></div>`).join('')}</div>
      <div class="acts"><button class="btn" id="d-fontes">Verificar as fontes agora</button></div>
      <h2 class="dlogh">Registro do player</h2><pre class="dlog" id="d-log">${esc(playerLog.join('\n') || 'Nada registrado ainda.')}</pre>
    </section>`;
  const res = $('#d-res', el), v = $('#dv', el);
  const row = (id, txt) => { let li = $('#' + id, res); if (!li) { li = document.createElement('li'); li.id = id; res.append(li); } li.className = 'run'; li.innerHTML = `<b>…</b> ${esc(txt)}`; return (ok, detail) => { li.className = ok ? 'ok' : 'fail'; li.innerHTML = `<b>${ok ? '✓' : '✗'}</b> ${esc(txt)}${detail ? ` <small>${esc(detail)}</small>` : ''}`; return ok; }; };
  const wait = (target, ev, ms) => new Promise((r) => { let t; const f = () => { clearTimeout(t); r(true); }; target.addEventListener(ev, f, { once: true }); t = setTimeout(() => { target.removeEventListener(ev, f); r(false); }, ms); });

  // Situação das fontes: o que este aparelho já viu tocar ou falhar, e a verificação feita na hora
  const setSt = (p, cls, txt) => { const st = $(`[data-fonte=${p.id}] .st`, el); if (st) { st.className = 'st ' + cls; st.textContent = txt; } };
  for (const p of PROVIDERS) { const h = health.ofProvider(p); setSt(p, h ? (h.ok ? 'ok' : 'fail') : '', !h ? 'Ainda não usada neste aparelho' : h.ok ? 'Tocou na última vez' : 'Falhou na última vez: ' + PROBLEMS[h.kind][0].toLowerCase()); }
  $('#d-fontes', el).onclick = () => PROVIDERS.forEach(async (p) => { setSt(p, '', 'Verificando…'); const r = await checkSource(p); setSt(p, r.ok ? 'ok' : 'fail', r.ok ? 'Respondeu agora' : PROBLEMS[r.kind][0] + '. ' + (r.detail || PROBLEMS[r.kind][1])); });
  el.querySelectorAll('[data-stream]').forEach((b) => { const [n, src] = STREAMS[b.dataset.stream]; b.onclick = () => openPlayer({ src }, { title: `Teste ${n} (vídeo do Nexus Play)` }); });
  $('#d-app', el).onclick = () => openPlayer({ src: LOCAL }, { title: 'Teste do player (vídeo do Nexus Play)' });
  $('#d-full', el).onclick = () => {
    const done = row('t-full', '6. Tela cheia');
    const box = $('.dvid', el);
    const req = box.requestFullscreen || box.webkitRequestFullscreen;
    const onch = () => { if (document.fullscreenElement) { done(true, 'entrou em tela cheia; aperte Voltar para sair'); setTimeout(() => document.exitFullscreen?.().catch(() => {}), 3000); } };
    document.addEventListener('fullscreenchange', onch, { once: true });
    try {
      const p = req ? req.call(box) : null;
      if (p?.catch) p.catch((e) => done(false, 'o aparelho recusou: ' + e.message));
      else if (!p && v.webkitEnterFullscreen) { v.webkitEnterFullscreen(); done(true, 'tela cheia do iPhone'); }
      else if (!p) done(false, 'este navegador não tem tela cheia');
    } catch (e) { done(false, e.message); }
  };

  $('#d-run', el).onclick = async () => {
    res.innerHTML = '';
    const results = [];
    // 1 e 2: carregar e PLAY (dentro do clique: é o que os celulares exigem)
    const r1 = row('t-load', '1. O vídeo carrega');
    v.muted = false; v.volume = 1; v.currentTime = 0;
    const playP = v.play();
    const r2 = row('t-play', '2. O botão PLAY funciona');
    let playErr = null;
    try { await playP; } catch (e) { playErr = e; }
    const meta = v.readyState >= 1 || await wait(v, 'loadedmetadata', 15000);
    results.push(r1(meta && !v.error, meta ? `${Math.round(v.duration)} s, ${v.videoWidth}x${v.videoHeight}` : v.error ? mediaError(v.error) : 'não carregou em 15 s'));
    results.push(r2(!playErr, playErr ? `${playErr.name}: ${playErr.message}` : 'play() aceito'));
    // 3: o vídeo começa (tempo avança de verdade)
    const r3 = row('t-start', '3. O vídeo começa e o tempo avança');
    const t0 = v.currentTime; await sleep(3000); const t1 = v.currentTime;
    results.push(r3(t1 - t0 > 1.5 && !v.paused, `avançou ${(t1 - t0).toFixed(1)} s em 3 s`));
    // 4: áudio (decodificação real do som)
    const r4 = row('t-audio', '4. O áudio funciona');
    let audioOk = null, audioInfo = '';
    if (typeof v.webkitAudioDecodedByteCount === 'number') { audioOk = v.webkitAudioDecodedByteCount > 0; audioInfo = `${v.webkitAudioDecodedByteCount} bytes de áudio decodificados`; }
    else if (typeof v.mozHasAudio === 'boolean') { audioOk = v.mozHasAudio; audioInfo = 'faixa de áudio detectada'; }
    else if (v.audioTracks) { audioOk = v.audioTracks.length > 0; audioInfo = v.audioTracks.length + ' faixa(s) de áudio'; }
    results.push(r4(audioOk !== false && !v.muted && v.volume > 0, (audioInfo || 'o aparelho não informa os bytes de áudio') + '. Confira se você ouve o tom.'));
    // 5: barra de progresso (ir para 20 s e continuar tocando)
    const r5 = row('t-seek', '5. A barra de progresso funciona');
    v.currentTime = 20; await wait(v, 'seeked', 8000); await sleep(1500);
    results.push(r5(v.currentTime >= 20 && v.currentTime < 25 && !v.paused, `foi para ${v.currentTime.toFixed(1)} s e continuou tocando`));
    v.pause();
    // 7: Android
    const isAndroid = /Android/.test(navigator.userAgent);
    const r7 = row('t-android', '7. Funciona no Android');
    if (isAndroid) results.push(r7(results.slice(0, 4).every(Boolean), 'teste feito neste aparelho Android'));
    else { const li = $('#t-android', res); li.className = 'skip'; li.innerHTML = '<b>–</b> 7. Funciona no Android <small>Não testado aqui: este aparelho não é Android. Abra esta página na TV ou no celular Android.</small>'; }
    // 8: erros são identificados (arquivo inexistente de propósito)
    const r8 = row('t-err', '8. Os erros são identificados');
    const bad = document.createElement('video'); bad.preload = 'auto'; bad.src = 'media/nao-existe.mp4';
    const got = await wait(bad, 'error', 10000);
    results.push(r8(got && bad.error?.code, got ? mediaError(bad.error) : 'nenhum erro foi informado pelo aparelho'));
    // HLS e DASH, com o mesmo motor do player. Não entram na aprovação: hoje nenhum filme do app depende deles
    for (const [n, src] of STREAMS) {
      const rs = row('t-' + n.toLowerCase(), `Extra: ${n} com troca de qualidade`), sv = document.createElement('video'); sv.muted = true; sv.playsInline = true;
      const r = await new Promise((done) => {
        const t = setTimeout(() => done([false, 'sem resposta em 20 s']), 20000);
        const eng = attach(sv, { src }, { ready: () => sv.play().catch(() => {}), change() {}, error: (e) => done([false, e.detail || PROBLEMS[e.kind]?.[0] || 'falhou']) });
        sv.addEventListener('timeupdate', () => { if (sv.currentTime > 1) { const q = eng.qualities?.() || []; done([true, 'tocando' + (q.length ? ' · qualidades: ' + q.map((x) => x.label).join(', ') : ' pelo próprio aparelho')]); } });
        sv.stop = () => { clearTimeout(t); eng.destroy(); };
      });
      sv.stop(); rs(...r);
    }
    // Extras: fonte de domínio público e trailer oficial
    const r9 = row('t-remote', 'Extra: filme em domínio público (Internet Archive)');
    const rv = document.createElement('video'); rv.muted = true; rv.preload = 'auto'; rv.src = REMOTE;
    rv.play().catch(() => {});
    const remOk = await wait(rv, 'playing', 25000); const rt0 = rv.currentTime; await sleep(2000);
    r9(remOk && rv.currentTime > rt0, remOk ? `tocando (${Math.round(rv.duration / 60)} min)` : rv.error ? mediaError(rv.error) : 'sem resposta em 25 s');
    rv.pause(); rv.removeAttribute('src'); rv.load();
    const r10 = row('t-yt', 'Extra: trailer oficial do YouTube incorporado');
    try {
      const YT = window.YT?.Player ? window.YT : await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; window.onYouTubeIframeAPIReady = () => ok(window.YT); s.onerror = () => no(new Error('YouTube inacessível')); document.head.append(s); setTimeout(() => no(new Error('YouTube não respondeu em 20 s')), 20000); });
      const d = document.createElement('div'); $('.dvid', el).after(d);
      const ok = await new Promise((done) => { const p = new YT.Player(d, { width: 320, height: 180, videoId: TRAILER, playerVars: { autoplay: 1, mute: 1, playsinline: 1 }, events: { onStateChange: (e) => { if (e.data === 1) { done('tocando: ' + p.getVideoData().title); setTimeout(() => p.destroy(), 1500); } }, onError: (e) => done('ERRO ' + e.data) } }); setTimeout(() => done('sem resposta em 30 s'), 30000); });
      r10(/^tocando/.test(ok), ok);
    } catch (e) { r10(false, e.message); }
    const core = results.every(Boolean);
    const sum = document.createElement('li'); sum.className = core ? 'ok total' : 'fail total';
    sum.innerHTML = core ? '<b>✓</b> APROVADO: o vídeo foi reproduzido de verdade neste aparelho.' : '<b>✗</b> REPROVADO: veja acima o item que falhou e o motivo.';
    res.append(sum);
    $('#d-log', el).textContent = playerLog.join('\n') || 'Nada registrado.';
    window.NexusPlayerTest = { approved: core, items: [...res.querySelectorAll('li')].map((li) => li.textContent) };
  };
}
