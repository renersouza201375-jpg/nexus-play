// Central esportiva: classificação, notícias, meus times, página do jogo e página do clube.
// Informação do jogo e transmissão ficam separadas: nada aqui toca vídeo.
import { $, $$, esc, empty, errorBox, loading, toast, fmtDate, fmtTime, storage } from './core.js';
import {
  LEAGUE_GROUPS, NEWS_GROUPS, leagueOf, anyLeague, hasTable, leagueTable, sportsNews, gameDetails, teamInfo, teamNews, teamSquad, tvRights, snapshotUsed, clearSnapshotUsed,
} from './sources.js';
import { gameCard, setLiveTimer } from './pages.js';
import { myTeams, alerts, gameTitle, googleCalendar, icsFile } from './avisos.js';

const color = (c) => (/^[0-9a-f]{6}$/i.test(c || '') ? '#' + c : 'var(--gold)');
const logo = (u, cls = '') => (u ? `<img class="${cls}" loading="lazy" src="${esc(u)}" alt="">` : `<span class="nologo ${cls}"></span>`);
const teamHref = (code, id) => `#/time/${encodeURIComponent(code + ':' + id)}`;
export const snapshotNote = () => (snapshotUsed ? `<p class="stnote warn">A fonte ao vivo não respondeu neste aparelho. Dados salvos em ${fmtDate(snapshotUsed, { day: '2-digit', month: '2-digit' })} às ${fmtTime(snapshotUsed)}, sem placar ao vivo.</p>` : '');
const down = 'A fonte de dados esportivos não respondeu agora. Tente de novo em alguns minutos.';
const split = (arg) => { const v = decodeURIComponent(arg), i = v.lastIndexOf(':'); return [anyLeague(v.slice(0, i)), v.slice(i + 1)]; };

/* ---------- Classificação ---------- */
export function tableHtml(t, lg, only) {
  const groups = only ? t.groups.filter((g) => g.rows.some((r) => r.id === only)) : t.groups;
  if (!groups.length) return empty('A fonte ainda não tem classificação para este campeonato.');
  return groups.map((g) => {
    const notes = [...new Set(g.rows.map((r) => r.note).filter(Boolean))];
    return `<div class="tbl"><h3>${esc(groups.length > 1 ? g.name : t.season || g.name)}</h3><div class="tscroll"><table><thead><tr><th>#</th><th class="tn">${lg.sport === 'racing' ? 'Nome' : 'Time'}</th>${g.cols.map(([, a, full]) => `<th class="k-${a}" title="${esc(full)}">${esc(a)}</th>`).join('')}</tr></thead><tbody>${g.rows.map((r) => {
      const name = `${logo(r.logo)}<span>${esc(r.name)}</span>`;
      return `<tr class="${r.id && r.id === only ? 'me' : ''} ${r.note ? 'n' + notes.indexOf(r.note) : ''}"${r.note ? ` title="${esc(r.note)}"` : ''}><td>${r.rank}</td><td class="tn">${r.id && lg.sport !== 'racing' ? `<a href="${teamHref(lg.code, r.id)}">${name}</a>` : `<span>${name}</span>`}</td>${g.cols.map(([k, a]) => `<td class="k-${a}">${esc(r.v[k])}</td>`).join('')}</tr>`;
    }).join('')}</tbody></table></div>${notes.length ? `<p class="tnotes">${notes.map((n, i) => `<span class="n${i}">${esc(n)}</span>`).join('')}</p>` : ''}</div>`;
  }).join('');
}
async function tables(body, arg) {
  const leagues = LEAGUE_GROUPS.flatMap((g) => g.leagues).filter(hasTable);
  let cur = leagueOf(arg) || leagueOf(storage.get('np:tabela', 'bra.1')) || leagues[0];
  body.innerHTML = `<div class="filters"><div class="chips">${leagues.map((l) => `<button class="chip" data-t="${l.code}">${esc(l.name)}</button>`).join('')}</div></div><div class="sect" id="tb"></div>`;
  const draw = async () => {
    const my = cur; storage.set('np:tabela', cur.code); clearSnapshotUsed();
    $$('[data-t]', body).forEach((c) => c.classList.toggle('on', c.dataset.t === cur.code));
    const box = $('#tb', body); box.innerHTML = loading(1);
    let html; try { const t = await leagueTable(cur); html = snapshotNote() + `<div class="tgrid${t.groups.length > 1 ? '' : ' one'}">${tableHtml(t, cur)}</div><p class="src">Classificação: ESPN. Toque em um time para ver jogos, notícias e elenco.</p>`; } catch { html = errorBox(down); }
    if (my === cur && box.isConnected) box.innerHTML = html;
  };
  $$('[data-t]', body).forEach((b) => b.onclick = () => { cur = leagueOf(b.dataset.t); draw(); });
  await draw();
}

/* ---------- Notícias ---------- */
const newsGrid = (l) => `<div class="ngrid">${l.map((a) => `<a class="news" href="${esc(a.url)}" target="_blank" rel="noopener" data-nav>${/^https:/.test(a.img) ? `<img loading="lazy" src="${esc(a.img)}" alt="" onerror="this.remove()">` : ''}<div><b>${esc(a.title)}</b><p>${esc(a.text)}</p><small>ESPN · ${fmtDate(a.at, { day: '2-digit', month: 'short' })}, ${fmtTime(a.at)} ↗</small></div></a>`).join('')}</div>`;
async function news(body) {
  let cur = '';
  body.innerHTML = `<div class="filters"><div class="chips">${NEWS_GROUPS.map(([k, n]) => `<button class="chip" data-n="${k}">${esc(n)}</button>`).join('')}</div></div><div class="sect" id="nw"></div>`;
  const draw = async () => {
    const my = cur; clearSnapshotUsed();
    $$('[data-n]', body).forEach((c) => c.classList.toggle('on', c.dataset.n === cur));
    const box = $('#nw', body); box.innerHTML = loading(1);
    let html; try { const l = await sportsNews(cur); html = snapshotNote().replace(', sem placar ao vivo', '') + (l.length ? newsGrid(l.slice(0, 36)) + '<p class="src">Notícias da ESPN Brasil. A matéria completa abre no site da ESPN.</p>' : empty('Nenhuma notícia agora.')); } catch { html = errorBox(down); }
    if (my === cur && box.isConnected) box.innerHTML = html;
  };
  $$('[data-n]', body).forEach((b) => b.onclick = () => { cur = b.dataset.n; draw(); });
  await draw();
}

/* ---------- Meus times ---------- */
/** Próximos jogos dos times seguidos, por data. null = a fonte não respondeu. */
export async function myGames() {
  const infos = (await Promise.all(myTeams.all().map((t) => teamInfo(anyLeague(t.league), t.id).catch(() => null)))).filter(Boolean);
  if (!infos.length && myTeams.all().length) return null;
  return [...new Map(infos.flatMap((i) => i.next.slice(0, 3)).map((e) => [e.id, e])).values()].sort((a, b) => a.date.localeCompare(b.date));
}
async function teams(body) {
  const list = myTeams.all();
  const lgs = LEAGUE_GROUPS.flatMap((g) => g.leagues).filter((l) => hasTable(l) && l.sport !== 'racing');
  body.innerHTML = `${list.length ? `<section class="sect"><h2>Próximos jogos</h2><p class="muted small">O aviso aparece 15 minutos antes e no começo do jogo, com o Nexus Play aberto. Para ser lembrado com o app fechado, abra o jogo e use "Pôr no calendário".</p><div id="tm-next">${loading(1)}</div></section>` : `<section class="sect">${empty('Escolha seus times abaixo para ver os próximos jogos deles aqui e receber avisos.')}</section>`}
    ${list.length ? `<section class="sect"><h2>Times que você segue</h2><div class="tpick" id="tm-mine">${list.map((t) => `<a class="tchip on" href="${teamHref(t.league, t.id)}">${logo(t.logo)}<span>${esc(t.name)}</span></a>`).join('')}</div></section>` : ''}
    <section class="sect"><h2>${list.length ? 'Adicionar ou tirar times' : 'Escolher times'}</h2><div class="filters flat"><div class="selects"><label>Campeonato<select id="tm-lg">${lgs.map((l) => `<option value="${l.code}">${esc(l.name)}</option>`).join('')}</select></label></div></div><div class="tpick" id="tm-all"></div></section>`;
  const sel = $('#tm-lg', body), all = $('#tm-all', body);
  const pick = async () => {
    const lg = leagueOf(sel.value); all.innerHTML = '<p class="muted">Carregando times…</p>';
    let rows; try { rows = (await leagueTable(lg)).groups.flatMap((g) => g.rows).sort((a, b) => a.name.localeCompare(b.name)); } catch { if (sel.value === lg.code) all.innerHTML = errorBox(down); return; }
    if (sel.value !== lg.code || !all.isConnected) return;
    all.innerHTML = rows.length ? rows.map((r) => `<button class="tchip${myTeams.has(r.id) ? ' on' : ''}" aria-pressed="${myTeams.has(r.id)}" data-tm="${esc(r.id)}">${logo(r.logo)}<span>${esc(r.name)}</span></button>`).join('') : empty('Sem lista de times deste campeonato agora.');
    $$('[data-tm]', all).forEach((b) => b.onclick = async () => {
      const r = rows.find((x) => x.id === b.dataset.tm), on = myTeams.toggle({ id: r.id, name: r.name, logo: r.logo, league: lg.code });
      toast(on ? `Seguindo ${r.name}` : `Você deixou de seguir ${r.name}`);
      await teams(body); const s2 = $('#tm-lg', body); if (s2) { s2.value = lg.code; s2.onchange(); }
    });
  };
  sel.onchange = pick; if (sel.value) pick();
  if (!list.length) return;
  const evs = await myGames();
  const box = $('#tm-next', body); if (!box) return;
  box.innerHTML = !evs ? errorBox(down) : evs.length ? `<div class="ggrid">${evs.map(gameCard).join('')}</div>` : empty('Nenhum jogo marcado ainda.');
}
export const SPORT_PAGES = { tabelas: tables, noticias: news, times: teams };

/* ---------- Onde assistir ---------- */
const TYPES = ['TV aberta', 'Grátis no YouTube', 'TV por assinatura', 'Streaming pago'];
async function whereHtml(e) {
  const r = (await tvRights()).ligas[e.league.code], known = e.broadcasts || [];
  const list = r ? TYPES.map((t) => [t, r.canais.filter((c) => c.tipo === t)]).filter(([, l]) => l.length) : [];
  return `<section class="sect where-box"><h2>Onde assistir</h2>
    <p class="stnote">O Nexus Play não transmite este jogo. Estes são os canais oficiais, fora do app.</p>
    ${known.length ? `<p><b>Canal informado para este jogo:</b> ${known.map(esc).join(', ')}</p>` : ''}
    ${list.length ? `<p>${known.length ? '' : 'O canal deste jogo ainda não foi informado. '}Quem tem os direitos no Brasil (${esc(e.league.name)}, ${esc(r.periodo)}):</p>
      ${list.map(([t, l]) => `<div class="wline"><b>${esc(t)}</b><span>${l.map((c) => (c.url ? `<a class="btn sm" href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.nome)} ↗</a>` : `<span class="btn sm flat">${esc(c.nome)}</span>`)).join('')}</span></div>`).join('')}
      ${r.obs ? `<p class="muted small">${esc(r.obs)}</p>` : ''}<p class="muted small">Cada emissora escolhe os jogos que passa. Direitos conferidos em ${fmtDate((await tvRights()).conferido + 'T12:00:00Z')}: ${r.fontes.map((u, i) => `<a href="${esc(u)}" target="_blank" rel="noopener">fonte ${i + 1}</a>`).join(', ')}.</p>`
    : known.length ? '' : '<p>Nenhum canal oficial confirmado para este campeonato até agora.</p>'}
    ${e.league.official ? `<p><a href="${esc(e.league.official)}" target="_blank" rel="noopener">Site oficial do campeonato ↗</a></p>` : ''}</section>`;
}

/* ---------- Página do jogo ---------- */
const num = (v) => { const [a, b] = String(v).split(':'); return b ? +a * 60 + +b : parseFloat(v) || 0; };
export async function game(el, arg) {
  const [lg, id] = split(arg);
  el.innerHTML = loading(1);
  const draw = async () => {
    const g = await gameDetails(lg, id, 0.5);
    if (!g) { el.innerHTML = empty('Jogo não encontrado.', '<a class="btn" href="#/esportes/hoje">Ver jogos de hoje</a>'); return null; }
    alerts.sync([g]);
    const where = g.state === 'post' ? '' : await whereHtml(g); if (!el.isConnected) return null;
    const keep = document.activeElement?.closest?.('#jogo') && document.activeElement.id;
    const pre = g.state === 'pre', live = g.state === 'in', off = g.state === 'post' && !g.completed;
    const side = (t) => `<a class="gside" href="${teamHref(lg.code, t.id)}">${logo(t.logo, 'big')}<b>${esc(t.name)}</b></a>`;
    const when = g.tbd ? `${fmtDate(g.date)}, horário a definir` : `${fmtDate(g.date, { weekday: 'long', day: '2-digit', month: 'long' })}, ${fmtTime(g.date)} (Brasília)`;
    const on = alerts.has(g.id);
    el.innerHTML = `<div id="jogo"><section class="sect ghead"><p class="orig">${esc(g.league.name)}</p>
      <div class="gmain">${side(g.home)}<div class="gscore">${pre || off ? '<b>x</b>' : `<b>${esc(g.home.score)} - ${esc(g.away.score)}</b>`}<span class="tag${live ? ' live' : g.state === 'post' ? ' done' : ''}">${live ? 'Ao vivo · ' + esc(g.detail) : off ? esc(g.detail || 'Não realizado') : g.state === 'post' ? 'Encerrado' : 'Ainda não começou'}</span></div>${side(g.away)}</div>
      <h1 class="gname">${esc(gameTitle(g))}</h1><p class="facts">${esc(when)}${g.venue ? ' · ' + esc(g.venue) : ''}</p>
      ${pre && !g.tbd ? `<div class="acts"><button class="btn gold" id="g-al" aria-pressed="${on}">${on ? '✓ Aviso ligado' : 'Avisar antes do jogo'}</button><a class="btn" id="g-gc" href="${esc(googleCalendar(g))}" target="_blank" rel="noopener">Pôr no Google Agenda ↗</a>${window.NexusAndroid || document.documentElement.classList.contains('tv') ? '' : '<button class="btn ghost" id="g-ics">Baixar para outro calendário</button>'}</div>
        <p class="muted small">O aviso aparece com o Nexus Play aberto. O calendário lembra mesmo com ele fechado.</p>` : ''}</section>
      ${where}
      ${g.events.length ? `<section class="sect"><h2>Lances</h2><ol class="lances">${(live ? [...g.events].reverse() : g.events).map((k) => `<li class="${k.goal ? 'gol' : ''}"><b>${esc(k.t)}</b><span aria-hidden="true">${k.icon}</span><p>${esc(k.text)}</p></li>`).join('')}</ol></section>` : ''}
      ${g.stats.length ? `<section class="sect"><h2>Estatísticas</h2><div class="stats"><div class="sthead"><b>${esc(g.home.name)}</b><b>${esc(g.away.name)}</b></div>${g.stats.map((s) => { const h = num(s.h), a = num(s.a), p = h + a ? h / (h + a) * 100 : 50; return `<div class="stat"><span>${esc(s.h)}</span><em>${esc(s.label)}</em><span>${esc(s.a)}</span><i><u style="width:${p.toFixed(1)}%"></u></i></div>`; }).join('')}</div></section>` : ''}
      ${g.form.some((f) => f.length) ? `<section class="sect"><h2>Últimos jogos</h2><div class="cols">${g.form.map((f, i) => `<div><h3>${esc([g.home, g.away][i].name)}</h3>${f.map((x) => `<p class="fx"><span class="res r${esc(x.r)}">${esc(x.r)}</span> ${esc(x.score)} contra ${esc(x.vs)} <small>${fmtDate(x.at, { day: '2-digit', month: '2-digit' })}</small></p>`).join('')}</div>`).join('')}</div></section>` : ''}
      ${g.squads.some(Boolean) ? `<section class="sect"><h2>Escalações</h2><div class="cols">${g.squads.map((q, i) => `<div><h3>${esc([g.home, g.away][i].name)}${q?.formation ? ` <small>${esc(q.formation)}</small>` : ''}</h3>${q ? [['Titulares', true], ['Reservas', false]].map(([t, s]) => { const l = q.players.filter((p) => p.starter === s); return l.length ? `<h4>${t}</h4><ul class="squad">${l.map((p) => `<li><b>${esc(p.n)}</b> ${esc(p.name)}</li>`).join('')}</ul>` : ''; }).join('') : '<p class="muted">Ainda não divulgada.</p>'}</div>`).join('')}</div></section>` : ''}
      <p class="src">Dados do jogo: ESPN.</p></div>`;
    const b = $('#g-al', el); if (b) b.onclick = () => { const v = alerts.toggle(g); b.textContent = v ? '✓ Aviso ligado' : 'Avisar antes do jogo'; b.setAttribute('aria-pressed', v); toast(v ? 'Vamos avisar 15 minutos antes, com o app aberto' : 'Aviso desligado'); };
    const c = $('#g-ics', el); if (c) c.onclick = () => { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([icsFile(g)], { type: 'text/calendar' })); a.href = u; a.download = 'jogo-nexus-play.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); };
    if (keep) document.getElementById(keep)?.focus({ preventScroll: true });
    return g;
  };
  let g; try { g = await draw(); } catch { if (el.isConnected) el.innerHTML = errorBox(down); return; }
  if (!g || !el.isConnected || g.state === 'post') return;
  // Ao vivo atualiza a cada minuto; antes do jogo, só quando a hora chega
  setLiveTimer(async () => { if (g.state === 'in' || new Date(g.date) < Date.now() + 60e3) g = await draw().catch(() => g) || g; });
}

/* ---------- Página do clube ---------- */
export async function team(el, arg) {
  const [lg, id] = split(arg);
  el.innerHTML = loading(1);
  let d; try { d = await teamInfo(lg, id); } catch { if (el.isConnected) el.innerHTML = errorBox(down); return; }
  if (!d.team) { el.innerHTML = empty('Time não encontrado.'); return; }
  if (!el.isConnected) return;
  const t = d.team, label = lg.sport === 'soccer' ? 'vitórias, empates e derrotas' : 'vitórias e derrotas';
  alerts.sync(d.next);
  el.innerHTML = `<section class="sect thead" style="--c:${color(t.color)}">${logo(t.logo, 'big')}<div><h1>${esc(t.name)}</h1><p class="facts">${esc([t.summary, t.record && `${t.record} (${label}${t.season ? ', ' + t.season : ''})`].filter(Boolean).join(' · '))}</p>
    <div class="acts"><button class="btn gold" id="t-f"></button>${/^https:/.test(t.url) ? `<a class="btn ghost" href="${esc(t.url)}" target="_blank" rel="noopener">Mais na ESPN ↗</a>` : ''}</div></div></section>
    <section class="sect"><h2>Próximos jogos</h2>${d.next.length ? `<div class="ggrid">${d.next.slice(0, 6).map(gameCard).join('')}</div>` : empty('Nenhum jogo marcado ainda.')}</section>
    ${d.done.length ? `<section class="sect"><h2>Últimos resultados</h2><div class="ggrid">${d.done.slice(0, 6).map(gameCard).join('')}</div></section>` : ''}
    <div id="t-tab"></div><div id="t-news"></div><div id="t-sq"></div>`;
  const b = $('#t-f', el), paint = () => { const on = myTeams.has(id); b.textContent = on ? '✓ Seguindo' : '+ Seguir time'; b.setAttribute('aria-pressed', on); };
  paint(); b.onclick = () => { const on = myTeams.toggle({ id, name: t.name, logo: t.logo, league: lg.code }); paint(); toast(on ? 'Os jogos deste time vão ter aviso' : `Você deixou de seguir ${t.name}`); };
  // As partes abaixo são extras: se uma falhar, o resto da página continua
  if (hasTable(lg) && leagueOf(lg.code)) leagueTable(lg).then((x) => { if (x.groups.some((g) => g.rows.some((r) => r.id === id))) $('#t-tab', el).innerHTML = `<section class="sect"><h2>${esc(lg.name)}</h2><div class="tgrid one">${tableHtml(x, lg, id)}</div></section>`; }).catch(() => {});
  teamNews(lg, id).then((l) => { if (l.length) $('#t-news', el).innerHTML = `<section class="sect"><h2>Notícias</h2>${newsGrid(l.slice(0, 6))}</section>`; }).catch(() => {});
  teamSquad(lg, id).then((l) => { if (l.length) $('#t-sq', el).innerHTML = `<section class="sect"><h2>Elenco</h2><ul class="squad wide">${l.map((p) => `<li><b>${esc(p.n)}</b> ${esc(p.name)} <small>${esc([p.pos, p.age && p.age + ' anos'].filter(Boolean).join(', '))}</small></li>`).join('')}</ul></section>`; }).catch(() => {});
}
