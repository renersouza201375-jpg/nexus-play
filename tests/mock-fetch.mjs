// Só para testes: troca a rede pelas respostas simuladas de fixtures.mjs (usado com node --import).
import { handler } from './fixtures.mjs';
globalThis.fetch = async (url) => {
  const u = String(url);
  if (/\/find\/tt/.test(u)) return Response.json({ tv_results: [{ id: 500 }] });
  if (/\/tv\/500\?/.test(u)) return Response.json({ id: 500, name: 'Série em português', overview: 'Sinopse em português.', content_ratings: { results: [{ iso_3166_1: 'BR', rating: '12' }] }, videos: { results: [] }, genres: [], 'watch/providers': { results: { BR: { link: 'https://example.org', flatrate: [{ provider_name: 'Netflix' }] } } } });
  if (/archive\.org/.test(u)) throw new Error('acervo fora do ar');
  if (/samba-da-minha-terra/.test(u)) return new Response(`<rss><channel><itunes:image href="http://exemplo.org/capa.jpg"/><description>Samba &amp;amp; choro</description>
    <item><title><![CDATA[Antigo]]></title><enclosure length="1" url="http://exemplo.org/a.mp3" type="audio/mpeg"/><pubDate>Mon, 01 Dec 2025 10:00:00 -0300</pubDate><itunes:duration>01:02:03</itunes:duration></item>
    <item><title>Novo</title><enclosure url="https://exemplo.org/b.mp3?x=1&amp;y=2" type="audio/mpeg"/><pubDate>Tue, 02 Dec 2025 10:00:00 -0300</pubDate><itunes:duration>90</itunes:duration></item>
    <item><title>Vídeo</title><enclosure url="https://exemplo.org/c.mp4" type="video/mp4"/><pubDate>Tue, 02 Dec 2025 10:00:00 -0300</pubDate></item></channel></rss>`);
  if (/exemplo\.org\/b\.mp3/.test(u)) return new Response('ab', { status: 206 });
  if (/capitulo-rock/.test(u)) return new Response('<rss><channel><link>https://exemplo.gov.br/rock</link><item><title>Só lá</title><enclosure url="https://exemplo.gov.br/r.mp3" type="audio/mpeg"/><pubDate>Tue, 02 Dec 2025 10:00:00 -0300</pubDate></item></channel></rss>');
  if (/exemplo\.gov\.br\/r\.mp3/.test(u)) return new Response('ab', { status: 206, headers: { 'cross-origin-resource-policy': 'same-origin' } });
  const h = /^https?:/.test(u) ? handler(u) : null;
  return h?.json ? Response.json(h.json) : new Response('', { status: 404 });
};
