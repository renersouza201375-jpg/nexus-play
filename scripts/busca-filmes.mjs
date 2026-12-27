import fs from 'node:fs';
const have=new Set(JSON.parse(fs.readFileSync('data/classics.json')).films.map(f=>f.id));
const j=async u=>{for(let i=0;i<3;i++){try{const r=await fetch(u,{signal:AbortSignal.timeout(30000)});if(r.ok)return await r.json()}catch{}}return null};
const srch=async(q,n=300)=>((await j('https://archive.org/advancedsearch.php?q='+encodeURIComponent(q)+'&fl[]=identifier&fl[]=title&fl[]=year&fl[]=downloads&fl[]=uploader&sort[]=downloads+desc&rows='+n+'&output=json'))?.response?.docs)||[];
const pd='mediatype:movies AND licenseurl:*publicdomain*',cc='mediatype:movies AND licenseurl:*creativecommons* AND NOT licenseurl:*nc*';
const up=(await j('https://archive.org/metadata/GangaBrutaHumbertoMauro1933Drama'))?.metadata?.uploader;
const qs={mesmoAcervo:up&&`mediatype:movies AND uploader:"${up}"`,
 ptPD:pd+' AND (language:por OR language:Portuguese OR language:portugues OR language:pt)',
 brPD:pd+' AND (title:brasileiro OR subject:brasil OR subject:brazil OR subject:"cinema brasileiro" OR subject:"filme brasileiro" OR subject:cinedia OR subject:atlantida)',
 legPD:pd+' AND (title:legendado OR title:legendas OR subject:legendado OR description:legendado OR description:"legendas em português")',
 ptCC:cc+' AND (language:por OR language:Portuguese OR language:pt)',
 brCC:cc+' AND (subject:"longa-metragem" OR subject:"filme brasileiro" OR subject:"cinema brasileiro" OR title:"longa metragem" OR description:"longa-metragem")',
 ccFeat:cc+' AND (subject:"feature film" OR title:"feature film" OR collection:feature_films)'};
const ids=new Map();
for(const[k,q]of Object.entries(qs)){if(!q)continue;const d=await srch(q);console.log('CONSULTA',k,d.length);for(const x of d)if(!have.has(x.identifier)&&!ids.has(x.identifier))ids.set(x.identifier,{...x,k})}
const l=[...ids.values()];console.log('TOTAL',l.length);const out=[];
await Promise.all(Array.from({length:12},async()=>{for(let x;(x=l.shift());){const m=await j('https://archive.org/metadata/'+encodeURIComponent(x.identifier));if(!m?.files)continue;
 const v=m.files.filter(f=>/\.mp4$/i.test(f.name)&&+f.length>3000).sort((a,b)=>(+b.height||0)-(+a.height||0));if(!v.length||v.length>6)continue;
 const s=m.files.filter(f=>/\.(srt|vtt)$/i.test(f.name)).map(f=>f.name).slice(0,6);
 out.push(`ITEM ${x.k}|${x.identifier}|${String(m.metadata.title).slice(0,110)}|${m.metadata.year||m.metadata.date||''}|${m.metadata.language||''}|${(m.metadata.licenseurl||'').replace(/https?:\/\/creativecommons.org\//,'')}|${v.slice(0,2).map(f=>`${f.name} ${f.height}p ${Math.round(f.length/60)}m ${Math.round(f.size/1048576)}MB`).join(' ; ')}|${s.join(' ; ').slice(0,200)}`)}}));
out.sort().forEach(x=>console.log(x));
