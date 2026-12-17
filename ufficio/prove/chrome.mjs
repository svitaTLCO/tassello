// Apre Tassello Ufficio costruito in un Chrome vero senza finestra e lo comanda. Non entra nella build e non è una prova.
// Serve alle prove dell'interfaccia: const U = await ufficio(); const a = await U.app(); await a.open(byte, 'nome.pdf').
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const LUOGHI = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', 'C:/Program Files/Google/Chrome/Application/chrome.exe'];
export const chrome = LUOGHI.find(p => p && fs.existsSync(p));
const KEYS = { Enter: 13, Escape: 27, Tab: 9, PageDown: 34, PageUp: 33, Home: 36, End: 35, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39, F6: 117, F7: 118, F3: 114, ' ': 32, Backspace: 8 };
export const wait = ms => new Promise(r => setTimeout(r, ms));

// Costruisce una copia di prova. I nomi del programma stanno dentro una funzione: qui diventano leggibili da window.T.
export function build(dir) {
  execFileSync('python3', [fileURLToPath(new URL('../build.py', import.meta.url)), '--prova', dir], { stdio: ['ignore', 'ignore', 'inherit'] });
  const name = fs.readdirSync(dir).find(n => n.endsWith('.html')), file = path.join(dir, name), html = fs.readFileSync(file, 'utf8');
  const a = html.lastIndexOf("<script>\n(()=>{'use strict';"), end = html.lastIndexOf('})();\n</script>'); if (a < 0 || end < 0) throw Error('la pagina costruita ha un’altra forma');
  const ids = [...new Set([...html.slice(a, end).matchAll(/^(?:async\s+)?(?:(function)\*?|(const)|(let)|(class))\s+([\w$]+)/gm)].map(m => m[5]))];
  const lets = [...html.slice(a, end).matchAll(/^let ([\w$]+)/gm)].map(m => m[1]);
  const peek = `\nwindow.T={${ids.map(n => `get ${n}(){return ${n}}`).join(',')},${lets.map(n => `set ${n}(v){${n}=v}`).join(',')}};\n`;
  const to = path.join(dir, 'prova.html'); fs.writeFileSync(to, html.slice(0, end) + peek + html.slice(end)); return to;
}

export async function ufficio({ width = 1280, height = 860, scale = 1 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ufficio-prova-')), page = build(dir);
  const proc = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + path.join(dir, 'profilo'), '--no-first-run', '--no-default-browser-check', '--disable-extensions', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const close = () => { try { proc.kill('SIGKILL'); } catch { } try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); } catch { } };
  process.on('exit', close);
  const url = await new Promise((ok, no) => { let s = ''; proc.stderr.on('data', d => { s += d; const m = /ws:\/\/\S+/.exec(s); if (m) ok(m[0]); }); setTimeout(() => no(Error('Chrome non parte')), 20000); });
  const ws = new WebSocket(url), calls = new Map(), ears = new Map(); let id = 0; await new Promise(r => ws.onopen = r);
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { const [ok, no] = calls.get(m.id); calls.delete(m.id); m.error ? no(Error(m.error.message)) : ok(m.result); } else ears.get(m.sessionId)?.(m); };
  const call = (method, params = {}, sessionId) => new Promise((ok, no) => { calls.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params, sessionId })); });

  // Una scheda nuova con il suo archivio vuoto.
  async function app({ width: w = width, height: h = height, scale: s = scale, touch = false, before = '' } = {}) {
    const { browserContextId } = await call('Target.createBrowserContext'), { targetId } = await call('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true }), send = (m, p) => call(m, p, sessionId), errors = [], waits = []; let crashed = false;
    ears.set(sessionId, m => {
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.description || a.value).join(' '));
      if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(m.params.entry.text);
      if (m.method === 'Inspector.targetCrashed') { crashed = true; errors.push('la scheda si è chiusa'); }
      for (const w of waits.splice(0)) w.method === m.method ? w.ok(m.params) : waits.push(w);
    });
    const event = method => new Promise(ok => waits.push({ method, ok }));
    for (const d of ['Page', 'Runtime', 'Log', 'DOM', 'Inspector']) await send(d + '.enable');
    await send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: s, mobile: touch });
    // Esegue del codice fra i nomi del programma e ne restituisce il valore.
    const evaluate = async (code, arg) => {
      const r = await send('Runtime.evaluate', { expression: `(async arg=>{with(window.T){return await (async()=>{${/\breturn\b/.test(code) ? code : 'return (' + code + ')'}})()}})(${JSON.stringify(arg) ?? ''})`, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value;
    };
    const until = async (code, ms = 8000, arg) => { const t = Date.now(); for (;;) { const v = await evaluate(code, arg); if (v) return v; if (Date.now() - t > ms) throw Error('non succede mai: ' + code); await wait(25); } };
    const ready = async () => { for (let i = 0; ; i++) { const r = await send('Runtime.evaluate', { expression: "!!window.T&&/Pronto/.test(document.getElementById('statusText').textContent)", returnByValue: true }); if (r.result.value) break; if (i > 400) throw Error('Ufficio non parte'); await wait(25); }
      await evaluate(`window.detti=[];for(const id of ['srLive','toast'])new MutationObserver(()=>{const t=document.getElementById(id).textContent;if(t)window.detti.push(t)}).observe(document.getElementById(id),{childList:true,characterData:true,subtree:true});return 1`); };
    const go = async () => { const l = event('Page.loadEventFired'); await send('Page.navigate', { url: pathToFileURL(page).href }); await l; await ready(); };
    const put = async (selector, files) => { const { root } = await send('DOM.getDocument'), { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector }); await send('DOM.setFileInputFiles', { nodeId, files }); };
    let count = 0; const save = (b, name) => { const d = path.join(dir, 'file' + process.hrtime.bigint() + count++); fs.mkdirSync(d); const f = path.join(d, name); fs.writeFileSync(f, b); return f; };
    const me = {
      send, eval: evaluate, until, errors, event, dir, get crashed() { return crashed; },
      // Sceglie il file come farebbe una persona, con «Apri file». Non aspetta che si apra.
      pick: (b, name = 'prova.pdf') => put('#fileInput', [save(b, name)]),
      async open(b, name = 'prova.pdf') { await this.pick(b, name); await until(`state.mode==='pdf'&&Pv.name===arg&&Pv.ready`, 15000, name.replace(/\.pdf$/i, '')); },
      async drop(list) { await evaluate(`const d=new DataTransfer();for(const [n,b] of arg)d.items.add(new File([Uint8Array.from(atob(b),c=>c.charCodeAt(0))],n));document.getElementById('docRegion').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:d}));return 1`, list.map(([n, b]) => [n, Buffer.from(b).toString('base64')])); },
      // Un tasto con i modificatori: key('PageDown'), key('Ctrl+Alt+p'), key('Maiusc+F6').
      async key(spec) { const parts = spec.split('+'), k = parts.pop() || '+', mod = { Alt: 1, Ctrl: 2, Meta: 4, Maiusc: 8 }, modifiers = parts.reduce((s, p) => s | mod[p], 0), one = k.length === 1; const p = { key: k, code: one && /[a-z]/i.test(k) ? 'Key' + k.toUpperCase() : one && /\d/.test(k) ? 'Digit' + k : k === ' ' ? 'Space' : k, windowsVirtualKeyCode: KEYS[k] ?? k.toUpperCase().charCodeAt(0), modifiers };
        await send('Input.dispatchKeyEvent', { type: one && !(modifiers & 7) || k === 'Enter' ? 'keyDown' : 'rawKeyDown', ...p, ...(one && !(modifiers & 7) ? { text: k } : k === 'Enter' ? { text: '\r' } : {}) }); await send('Input.dispatchKeyEvent', { type: 'keyUp', ...p }); },
      async type(t) { await send('Input.insertText', { text: t }); },
      async click(x, y, n = 1) { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: n }); },
      async wheel(x, y, dx, dy, modifiers = 0) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: dx, deltaY: dy, modifiers }); },
      async resize(width, height, scale = s) { await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: touch }); await wait(80); },
      // Ciò che lo screen reader ha sentito finora, e poi si ricomincia da capo.
      async said(ms = 160) { await wait(ms); return evaluate(`return window.detti.splice(0)`); },
      shot: async to => fs.writeFileSync(to, Buffer.from((await send('Page.captureScreenshot')).data, 'base64')),
      reload: async () => { const l = event('Page.loadEventFired'); await send('Page.reload'); await l; await ready(); },
      // Nessun errore in console e nessuna violazione della regola di sicurezza.
      clean() { if (errors.length) throw Error('errori in console: ' + errors.join(' | ').slice(0, 400)); },
      close: () => call('Target.disposeBrowserContext', { browserContextId }).catch(() => { }),
    };
    // before: codice che parte prima dello script della pagina, come farebbe chi ospita Tassello.
    if (before) await send('Page.addScriptToEvaluateOnNewDocument', { source: before });
    await go(); return me;
  }
  return { app, close, page, dir };
}
