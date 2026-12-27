import { directIds } from './links-diretos.mjs';
import { connectorOf, titlePage } from '../js/conectores.js';
const L='https://renersouza201375-jpg.github.io/nexus-play/data/tmdb/';
const ix=await (await fetch(L+'index.json')).json();
for (const kind of ['movie','tv']) {
  const cat=kind==='movie'?ix.movies:ix.tv, ids=Object.keys(cat), {links,failed}=await directIds(kind,ids);
  console.log(kind,ids.length,'com link',Object.keys(links).length,'falhas',failed);
  const st={}, sample={};
  const q=[...ids];
  await Promise.all(Array.from({length:12},async()=>{while(q.length){const id=q.shift();const d=await fetch(L+kind+'/'+id+'.json').then(r=>r.json()).catch(()=>null);if(!d)continue;
    const br=d['watch/providers']?.results?.BR||{};const cons=new Set([...(br.free||[]),...(br.ads||[]),...(br.flatrate||[]),...(br.rent||[]),...(br.buy||[])].filter(p=>!/channel$/i.test(p.provider_name)).map(p=>connectorOf(p.provider_name)?.id).filter(Boolean));
    for(const c of cons){(st[c]||=[0,0])[1]++;const u=links[id]?.[c];if(u){st[c][0]++;(sample[c]||=[]).push([cat[id].title||cat[id].name,titlePage(c,u,kind)])}}}}));
  console.log(JSON.stringify(st));
  for(const [c,l] of Object.entries(sample)) for(const [t,u] of l.sort(()=>Math.random()-.5).slice(0,7)){
    try{const r=await fetch(u,{signal:AbortSignal.timeout(20000),headers:{'accept-language':'pt-BR,pt;q=0.9','user-agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'}});const h=await r.text();
    console.log(kind,c,r.status,'|',t,'|',u,'->',r.url===u?'=':r.url,'|',(h.match(/<title[^>]*>([^<]*)/)||[])[1]?.trim().slice(0,90),'|',(h.match(/og:title"[^>]*content="([^"]*)/)||[])[1]?.slice(0,70))}catch(e){console.log(kind,c,'ERRO',t,u,e.message)}}
}
const {links:v}=await directIds('movie',[299536]);console.log(JSON.stringify(v));
