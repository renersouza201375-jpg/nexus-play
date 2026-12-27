// Base para monetização futura. Hoje existe só o plano gratuito: nada é cobrado, nenhum anúncio é exibido
// e nenhum link é de afiliado. Cada parte só passa a valer com dado real (contrato, meio de pagamento, código do parceiro).
export const PLANS = {
  gratis: { name: 'Gratuito', active: true },
  premium: { name: 'Premium', active: false }, // depende de meio de pagamento e servidor de contas
};
/** Um conteúdo pode ser assistido no plano atual? Conteúdo sem plano é gratuito. */
export const canWatch = (plan = 'gratis') => PLANS[plan]?.active === true;

/** Códigos de parceria por serviço: { netflix: { param: 'ref', value: '...' } }. Vazio = links normais. */
let partners = {};
export const setPartners = (p) => { partners = p || {}; };
export function partnerUrl(id, url) {
  const p = partners[id];
  if (!p?.param || !p?.value) return url;
  const u = new URL(url); u.searchParams.set(p.param, p.value); return u.toString();
}
/** Anúncio só em conteúdo cujo contrato permite (anuncios: true) e com a origem do anúncio informada. */
export const adFor = (item) => (item?.anuncios === true && /^https:/.test(item.anuncioUrl || '') ? item.anuncioUrl : null);
