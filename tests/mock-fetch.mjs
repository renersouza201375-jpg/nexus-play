// Só para testes: troca a rede pelas respostas simuladas de fixtures.mjs (usado com node --import).
import { handler } from './fixtures.mjs';
globalThis.fetch = async (url) => {
  const u = String(url);
  if (/\/find\/tt/.test(u)) return Response.json({ tv_results: [{ id: 500 }] });
  if (/\/tv\/500\?/.test(u)) return Response.json({ id: 500, name: 'Série em português', overview: 'Sinopse em português.', content_ratings: { results: [{ iso_3166_1: 'BR', rating: '12' }] }, videos: { results: [] }, genres: [], 'watch/providers': { results: { BR: { link: 'https://example.org', flatrate: [{ provider_name: 'Netflix' }] } } } });
  if (/archive\.org/.test(u)) throw new Error('acervo fora do ar');
  const h = /^https?:/.test(u) ? handler(u) : null;
  return h?.json ? Response.json(h.json) : new Response('', { status: 404 });
};
