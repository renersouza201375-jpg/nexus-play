const L='https://renersouza201375-jpg.github.io/nexus-play/data/tmdb/';
const ix=await (await fetch(L+'index.json')).json();
const H={'accept-language':'pt-BR,pt;q=0.9','user-agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'};
const want=/claro|mercado|paramount|pluto|looke|netmovies|oldflix|belas|hbo|globoplay|prime/i, n={};
for (const [kind,cat] of [['movie',ix.movies],['tv',ix.tv]]) for(const id of Object.keys(cat).sort(()=>Math.random()-.5).slice(0,80)){
  const d=await fetch(L+kind+'/'+id+'.json').then(r=>r.json()).catch(()=>null); const br=d?.['watch/providers']?.results?.BR; if(!br)continue;
  const names=[...(br.free||[]),...(br.ads||[]),...(br.flatrate||[])].map(p=>p.provider_name).filter(x=>want.test(x)&&(n[x]||0)<2); if(!names.length)continue;
  const r=await fetch(br.link,{headers:H,signal:AbortSignal.timeout(15000)}).catch(e=>({status:e.message,text:()=>''})); const h=await r.text();
  const links=[...h.matchAll(/<a href="([^"]*click\.justwatch[^"]*)"[^>]*title="([^"]*)"/g)].map(m=>[m[2],decodeURIComponent((/[?&](?:amp;)?r=([^&]*)/.exec(m[1])||[])[1]||'')]);
  console.log('##',d.title||d.name,r.status,br.link,links.length);
  for(const x of names){n[x]=(n[x]||0)+1;console.log('  ',x,'=>',links.filter(l=>l[0].toLowerCase().includes(x.toLowerCase().split(' ')[0])).slice(0,1).join(' | '))}
}
for(const u of ['https://pluto.tv/br/search?q=batman','https://pluto.tv/br/search/details','https://watch.plex.tv/pt-BR/search?q=batman','https://www.looke.com.br/search?q=batman','https://www.looke.com.br/busca?q=batman','https://www.clarotvmais.com.br/busca?q=batman','https://play.mercadolivre.com.br/busca?q=batman','https://play.mercadolivre.com.br/buscar?q=batman','https://www.crunchyroll.com/pt-br/search?q=naruto','https://mubi.com/pt/br/search/films?query=amor','https://www.paramountplus.com/br/search/','https://www.disneyplus.com/browse/search?q=avatar','https://play.hbomax.com/search?q=batman','https://www.netmovies.com.br/busca?q=amor','https://oldflix.com.br/?s=amor']){
 try{const r=await fetch(u,{headers:H,signal:AbortSignal.timeout(15000)});const h=await r.text();console.log('BUSCA',r.status,u,'->',r.url===u?'=':r.url,(h.match(/<title[^>]*>([^<]*)/)||[])[1]?.trim().slice(0,80),'q:',(h.match(/batman|naruto|avatar|amor/gi)||[]).length)}catch(e){console.log('BUSCA ERRO',u,e.message)}}
