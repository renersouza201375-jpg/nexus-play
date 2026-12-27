// FORA DE USO desde 12/2026: gravar a chave em js/config.js a deixava pública. O site agora usa scripts/build-catalog.mjs.
// Mantido só como referência. Antes: grava a chave do TMDB (segredo TMDB_KEY do GitHub) em js/config.js,
// para que todos os visitantes vejam o catálogo de filmes. A chave não fica no histórico do Git.
import fs from 'node:fs';
const key = (process.env.TMDB_KEY || '').trim();
if (!key) { console.log('Segredo TMDB_KEY não cadastrado: filmes do TMDB ficam desativados para os visitantes.'); process.exit(0); }
if (!/^[\w.-]+$/.test(key)) { console.error('TMDB_KEY com caracteres inesperados.'); process.exit(1); }
const p = 'js/config.js';
const s = fs.readFileSync(p, 'utf8');
const out = s.replace(/tmdbKey: '[^']*'/, `tmdbKey: '${key}'`);
if (out === s) { console.error('Não encontrei tmdbKey em js/config.js'); process.exit(1); }
fs.writeFileSync(p, out);
console.log('Chave do TMDB aplicada ao site.');
