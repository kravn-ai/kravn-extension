// Un Chromium aparte y sin ventana, con la extensión cargada: no toca el navegador ni la configuración del usuario.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import readline from 'node:readline';

export const root = path.resolve(import.meta.dirname, '..');
const chromium = process.argv[2] ?? globSync(`${homedir()}/Library/Caches/ms-playwright/chromium-*/chrome-mac*/*.app/Contents/MacOS/*`).sort().at(-1);
assert(chromium, 'Falta Chromium: npx playwright install chromium');
export const program = path.join(root, 'target/debug/kravn-browser');
export const id = readFileSync(path.join(root, 'src/install.rs'), 'utf8').match(/EXTENSION: &str = "(\w+)"/)[1];
// Corta: la ruta de un socket no puede pasar los 104 caracteres.
export const temp = mkdtempSync('/tmp/kb-');
const profile = path.join(temp, 'p');
const { KRAVN_HOST, ...rest } = process.env;
export const env = { ...rest, KRAVN_BROWSER_DIR: path.join(temp, 's'), KRAVN_CORE: path.join(temp, 'core') };
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function until(what, fn, ms = 15000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) { const r = await fn(); if (r) return r; }
  throw new Error(`No pasó: ${what}`);
}

mkdirSync(path.join(profile, 'NativeMessagingHosts'), { recursive: true });
writeFileSync(path.join(profile, 'NativeMessagingHosts/com.addlayer.kravn_browser.json'), JSON.stringify({ name: 'com.addlayer.kravn_browser', description: 'x', path: program, type: 'stdio', allowed_origins: [`chrome-extension://${id}/`] }));
export const extension = path.join(root, 'extension');
export const browser = spawn(chromium, ['--headless=new', `--user-data-dir=${profile}`, `--load-extension=${extension}`, `--disable-extensions-except=${extension}`, '--remote-debugging-port=0', '--no-first-run', 'about:blank'], { env, stdio: 'ignore' });

export function client(more = {}) {
  const p = spawn(program, ['mcp'], { env: { ...env, ...more }, cwd: root, stdio: ['pipe', 'pipe', 'inherit'] });
  const waiting = new Map();
  let n = 0;
  readline.createInterface({ input: p.stdout }).on('line', l => { const v = JSON.parse(l); waiting.get(v.id)?.(v.result); });
  const send = (method, params) => new Promise(r => { waiting.set(++n, r); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n'); });
  return {
    p, send,
    call: async (name, args = {}) => { const r = await send('tools/call', { name: `browser_${name}`, arguments: args }); return { text: r.content[0].text, image: r.content[1], failed: r.isError }; },
    cancel: () => p.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: n } }) + '\n'),
  };
}

let port;
export const targets = async () => (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
export async function evaluate(target, expression) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  const r = await new Promise(ok => { ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id === 1) ok(m.result); }; ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
  ws.close();
  return r.result?.value;
}
/** Contesta la ventana de permiso como lo haría el usuario. */
export async function decide(button) {
  const t = await until('ventana de permiso', async () => (await targets()).find(t => t.url.includes('approve.html')));
  await until('botón', () => evaluate(t, `!!document.getElementById('site')?.textContent && !document.getElementById('${button}').disabled`));
  const text = await evaluate(t, 'document.body.innerText');
  await evaluate(t, `document.getElementById('${button}').click()`).catch(() => {});
  await until('cierre', async () => !(await targets()).some(x => x.id === t.id));
  return text;
}
export const refOf = (text, name) => text.match(new RegExp(`\\[(e\\d+)\\] [^\\n\\[]*"${name}"`))?.[1] ?? assert.fail(`No está ${name} en:\n${text}`);
// En Mac, Chromium usa el idioma del sistema: vale el texto en cualquiera.
export const says = (key, text) => assert(globSync(path.join(extension, '_locales/*/messages.json')).some(f => text.includes(JSON.parse(readFileSync(f, 'utf8'))[key].message)), `${key}: ${text}`);
let passed = 0;
export const ok = name => { passed++; console.log(`✓ ${name}`); };

/** Espera al navegador, corre la prueba y limpia. */
export async function run(test) {
  try {
    port = await until('navegador', () => existsSync(path.join(profile, 'DevToolsActivePort')) && readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]);
    await until('conexión', () => globSync(path.join(temp, 's/*.sock')).length);
    await test();
    console.log(`\n${passed} pruebas bien`);
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    browser.kill();
    await sleep(500);
    rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
  }
  process.exit();
}
export const openPage = async url => (await fetch(`http://127.0.0.1:${port}/json/new?${url}`, { method: 'PUT' })).json();
