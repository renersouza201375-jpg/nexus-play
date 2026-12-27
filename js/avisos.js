// Times seguidos e avisos de jogos. Tudo fica só neste aparelho.
// Sem servidor, o aviso aparece enquanto o Nexus Play está aberto (mesmo tocando um vídeo). Com o app fechado, vale o lembrete no calendário.
import { $, esc, storage, fmtTime } from './core.js';
import { anyLeague, teamInfo } from './sources.js';

const T = 'np:times', A = 'np:avisos', BEFORE = 15 * 60e3, HOUR = 3600e3;
export const gameHref = (e) => '#/jogo/' + encodeURIComponent(e.id);
export const gameTitle = (e) => (e.home && e.away && !e.multi ? `${e.home.name} x ${e.away.name}` : e.name);

export const myTeams = {
  all: () => storage.get(T, []),
  has(id) { return this.all().some((t) => t.id === String(id)); },
  toggle(t) {
    const on = !this.has(t.id);
    storage.set(T, on ? [...this.all(), { ...t, id: String(t.id) }] : this.all().filter((x) => x.id !== String(t.id)));
    if (!on) storage.set(A, alerts.all().filter((a) => a.team !== String(t.id)));
    else alerts.refreshTeams(true);
    return on;
  },
};

export const alerts = {
  all: () => storage.get(A, []),
  has(id) { return this.all().some((a) => a.id === id && !a.off); },
  record: (e, team) => ({ id: e.id, title: gameTitle(e), league: e.league?.name || '', at: e.date, ...(team ? { team } : {}) }),
  toggle(e) {
    const on = !this.has(e.id), old = this.all().find((a) => a.id === e.id);
    // Aviso desligado à mão de um time seguido fica marcado, para não voltar sozinho
    storage.set(A, [...this.all().filter((a) => a.id !== e.id), ...(on ? [{ ...this.record(e), ...(old?.team ? { team: old.team } : {}) }] : old?.team ? [{ ...old, off: true }] : [])]);
    if (on) askPermission();
    return on;
  },
  // Horário de jogo muda: sempre que a agenda é lida, o aviso acompanha
  sync(events) {
    const l = this.all(); if (!l.length) return;
    let ch = false;
    for (const e of events) { const a = l.find((x) => x.id === e.id); if (a && a.at !== e.date && e.state === 'pre') { a.at = e.date; delete a.said; ch = true; } }
    if (ch) storage.set(A, l);
  },
  async refreshTeams(force) {
    if (!force && Date.now() - (this.last || 0) < 30 * 60e3) return;
    this.last = Date.now();
    for (const t of myTeams.all()) {
      const info = await teamInfo(anyLeague(t.league), t.id).catch(() => null);
      if (!info || !myTeams.has(t.id)) continue;
      this.sync(info.next);
      const l = this.all();
      for (const e of info.next.slice(0, 5)) if (!e.tbd && e.state === 'pre' && !l.some((a) => a.id === e.id)) l.push(this.record(e, t.id));
      storage.set(A, l);
    }
  },
  check() {
    const now = Date.now(), l = this.all();
    if (!l.length) return;
    let ch = false;
    const keep = l.filter((a) => new Date(a.at) > now - 3 * HOUR);
    for (const a of keep) {
      const left = new Date(a.at) - now;
      if (a.off || left > BEFORE || left < -10 * 60e3) continue;
      const step = left > 60e3 ? 'antes' : 'inicio';
      if (a.said === 'inicio' || a.said === step) continue;
      a.said = step; ch = true;
      show(a, step === 'antes' ? `Começa às ${fmtTime(a.at)}` : 'Está começando agora');
    }
    if (ch || keep.length !== l.length) storage.set(A, keep);
  },
  start() { this.refreshTeams(); this.check(); setInterval(() => { this.refreshTeams(); this.check(); }, 30000); document.addEventListener('visibilitychange', () => { if (!document.hidden) this.check(); }); },
};

function askPermission() { try { if (window.Notification?.permission === 'default') Notification.requestPermission()?.catch?.(() => {}); } catch {} }
function show(a, text) {
  $('.aviso')?.remove();
  const d = document.createElement('div'); d.className = 'aviso'; d.setAttribute('role', 'alert');
  d.innerHTML = `<div><b>${esc(a.title)}</b><small>${esc([a.league, text].filter(Boolean).join(' · '))}</small></div><button class="btn sm gold" data-v>Ver jogo</button><button class="btn sm ghost" data-x>Fechar</button>`;
  d.onclick = (e) => { if (e.target.closest('[data-v]')) { $('.player')?.dispatchEvent(new CustomEvent('np:close')); location.hash = gameHref(a); d.remove(); } else if (e.target.closest('[data-x]')) d.remove(); };
  // Dentro do player quando há vídeo tocando: é onde o controle remoto alcança e aparece em tela cheia
  ($('.player') || document.body).append(d);
  setTimeout(() => d.remove(), 45000);
  // Com o app em segundo plano (outra aba), usa a notificação do sistema, se a pessoa permitiu
  if (document.hidden && window.Notification?.permission === 'granted') { try { new Notification(a.title, { body: text, icon: 'icons/icon-192.png', tag: a.id }).onclick = () => { window.focus(); location.hash = gameHref(a); }; } catch {} }
}

/* ---------- Lembrete no calendário (funciona com o app fechado) ---------- */
const stamp = (d) => new Date(d).toISOString().replace(/[-:]|\.\d{3}/g, '');
const end = (e) => new Date(+new Date(e.date) + 2 * HOUR);
export const googleCalendar = (e) => 'https://calendar.google.com/calendar/render?action=TEMPLATE&' + new URLSearchParams({ text: gameTitle(e), dates: `${stamp(e.date)}/${stamp(end(e))}`, details: `${e.league?.name || 'Jogo'}. Lembrete criado no Nexus Play.`, location: e.venue || '' });
const ics = (t) => String(t || '').replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n');
export const icsFile = (e) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Nexus Play//PT', 'BEGIN:VEVENT', `UID:${e.id}@nexusplay`, `DTSTAMP:${stamp(Date.now())}`, `DTSTART:${stamp(e.date)}`, `DTEND:${stamp(end(e))}`, `SUMMARY:${ics(gameTitle(e))}`, `DESCRIPTION:${ics(e.league?.name)}`, `LOCATION:${ics(e.venue)}`, 'BEGIN:VALARM', 'TRIGGER:-PT15M', 'ACTION:DISPLAY', `DESCRIPTION:${ics(gameTitle(e))}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
