import { execSync } from 'node:child_process';
import fs from 'node:fs';
import zlib from 'node:zlib';
execSync('node scripts/check-sources.mjs', { stdio: 'inherit' });
const b = zlib.gzipSync(fs.readFileSync('data/sources.json')).toString('base64');
for (let i = 0; i < b.length; i += 1000) console.log('B64:' + b.slice(i, i + 1000));
