// In Chrome i fogli piccoli si riusano: le serie che disegnano si rifanno fingendo quel browser.
import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { test, ok, run } from './pdf-base.mjs';
const as = "--import=data:text/javascript,Object.defineProperty(globalThis,'navigator',{value:{userAgent:'Chrome/1'},configurable:true})";
for (const f of ['effetti', 'conformita', 'completo', 'disegno', 'immagini', 'uso', 'strani']) test(f, () => { const r = spawnSync(process.execPath, [as, fileURLToPath(new URL(`pdf-${f}.mjs`, import.meta.url))], { encoding: 'utf8' }), m = /(\d+) prove riuscite su (\d+)/.exec(r.stdout); ok(m && m[1] === m[2], r.stdout.split('\n').filter(l => l.startsWith('NO')).slice(0, 3).join(' | ') || r.stderr.slice(-300)); });
await run('Riuso dei fogli');
