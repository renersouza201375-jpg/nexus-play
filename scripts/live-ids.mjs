// Descobre qual vídeo está AO VIVO agora em cada canal oficial do YouTube (data/channels.json)
// e grava data/live.json. O app usa esse arquivo para abrir a transmissão dentro do player.
// Roda no GitHub Actions (.github/workflows/live-ids.yml) a cada 30 minutos.
import fs from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const file = (f) => path.join(root, 'data', f);
const { channels } = JSON.parse(await fs.readFile(file('channels.json'), 'utf8'));
const extra = [{ id: 'cazetv', youtube: 'UCZiYbVptd3PVPf4f6eR6UaQ' }];
const list = [...channels.filter((c) => c.youtube), ...extra].filter((c, i, a) => a.findIndex((x) => x.youtube === c.youtube) === i);

const headers = {
  'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  'accept-language': 'pt-BR,pt;q=0.9',
  cookie: 'CONSENT=YES+cb; SOCS=CAI',
};

async function liveOf(channelId) {
  const r = await fetch(`https://www.youtube.com/channel/${channelId}/live`, { headers, redirect: 'follow' });
  if (!r.ok) return { error: 'http ' + r.status };
  const html = await r.text();
  const pick = (re) => (html.match(re) || [])[1];
  // 1) link canônico (página normal)  2) videoDetails do player (quando o YouTube responde de forma reduzida)
  const video = pick(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/)
    || pick(/"videoDetails":\{"videoId":"([\w-]{11})"/)
    || pick(/<meta property="og:url" content="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/)
    || pick(/"currentVideoEndpoint":\{[^}]*?"videoId":"([\w-]{11})"/);
  const live = /"videoDetails":\{[^]*?"isLive":true/.test(html) || /"isLiveNow":true/.test(html); // isLiveContent vale também para gravações antigas: não serve
  if (process.env.DEBUG_LIVE) console.log('  ', r.url, html.length, 'video=' + video, 'live=' + live, 'status=' + pick(/"playabilityStatus":\{"status":"(\w+)"/), 'reason=' + (pick(/"playabilityStatus":\{"status":"\w+","reason":"([^"]{0,80})/) || ''));
  const status = pick(/"playabilityStatus":\{"status":"(\w+)"/);
  if (!video || !live || status === 'LIVE_STREAM_OFFLINE') return null; // canal sem transmissão no momento
  const m = [null, video];
  if (/"playableInEmbed":false/.test(html)) return { video: m[1], embed: false };
  const title = (html.match(/<meta name="title" content="([^"]*)"/) || [])[1] || '';
  return { video: m[1], embed: true, title: title.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").slice(0, 140) };
}

let old = {};
try { old = JSON.parse(await fs.readFile(file('live.json'), 'utf8')).channels || {}; } catch {}
const out = {};
let ok = 0, fails = 0;
for (const c of list) {
  try {
    const v = await liveOf(c.youtube);
    if (v && v.error) { fails++; if (old[c.youtube]) out[c.youtube] = old[c.youtube]; console.warn(c.id, v.error); }
    else if (v) { out[c.youtube] = v; ok++; console.log(c.id, v.video, v.embed ? 'pode tocar no app' : 'canal não permite tocar fora do YouTube'); }
    else console.log(c.id, 'sem transmissão agora');
  } catch (e) { fails++; if (old[c.youtube]) out[c.youtube] = old[c.youtube]; console.warn(c.id, String(e)); }
  await new Promise((r) => setTimeout(r, 800));
}
if (fails === list.length) { console.warn('YouTube não respondeu; mantendo o arquivo atual.'); process.exit(0); }
const prev = JSON.stringify(old);
if (prev === JSON.stringify(out)) { console.log('Sem mudança.'); process.exit(0); }
await fs.writeFile(file('live.json'), JSON.stringify({ updated: new Date().toISOString(), channels: out }, null, 2) + '\n');
console.log(`live.json: ${ok} canais ao vivo.`);
