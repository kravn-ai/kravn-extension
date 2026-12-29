// Prueba de los grupos: el panel se ve solo en las pestañas de su grupo y todas comparten la conversación.
// Uso: node test/tabs.mjs [ruta de Chromium]. Con SHOTS=carpeta guarda cómo se ve el aviso de una página nueva.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { id, ok, openPage, program, run, sleep, targets, temp, until } from './browser.mjs';

// Con «lento», contesta de a poco. Con «abrí», abre una página como lo haría un modelo.
writeFileSync(path.join(temp, 'core'), `#!${process.execPath}
const { spawn } = require('node:child_process');
const rl = require('node:readline');
const say = v => process.stdout.write(JSON.stringify(v) + '\\n');
rl.createInterface({ input: process.stdin }).on('line', l => {
  const m = JSON.parse(l);
  if (m.type === 'detach') process.exit();
  if (m.type === 'list_models') say({ type: 'provider', status: { provider: 'claude', available: true, reason: null, commands: [], account: { signed: true, expires: null },
    models: [{ provider: 'claude', id: 'falso', label: 'Modelo Falso', tools: true, images: true, efforts: [], default_effort: null, ultracode: false, small: false }] } });
  if (m.type === 'decide') say({ type: 'text', chat: m.chat, delta: 'permiso ' + m.decision });
  if (m.type !== 'send') return;
  const text = delta => say({ type: 'text', chat: m.chat, delta });
  const end = delta => { text(delta); say({ type: 'ended', chat: m.chat, outcome: 'completed', seconds: 3 }); say({ type: 'done', chat: m.chat }); };
  if (m.text === 'lento') { text('uno '); return setTimeout(() => { text('dos '); setTimeout(end, 1500, 'tres'); }, 1500); }
  if (m.text.startsWith('permiso')) return setTimeout(say, m.text === 'permiso' ? 0 : 1500, { type: 'permission', chat: m.chat, id: 'p1', title: 'Ejecutar comando', detail: 'algo', files: [] });
  if (!m.text.startsWith('abrí')) return end('Eco: ' + m.text);
  const p = spawn(${JSON.stringify(program)}, ['mcp', 'panel']);
  rl.createInterface({ input: p.stdout }).on('line', r => { p.kill(); end('Abrí: ' + JSON.parse(r).result.content[0].text.split('\\n')[0]); });
  setTimeout(() => p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'browser_open', arguments: { url: m.text.slice(5) } } }) + '\\n'), m.text.includes('tarde') ? 6500 : 0);
});
`, { mode: 0o755 });
const server = http.createServer((q, r) => r.setHeader('content-type', 'text/html').end(`<title>${q.url}</title>hola`)).listen(0);

async function cdp(target, method, params = {}) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((yes, no) => { ws.onopen = yes; ws.onerror = no; });
  const r = await new Promise(done => { ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id === 1) done(m.result ?? m); }; ws.send(JSON.stringify({ id: 1, method, params })); });
  ws.close();
  return r;
}
const js = async (target, expression, userGesture = false) => {
  const r = await cdp(target, 'Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result?.value;
};

await run(async () => {
  const site = `http://localhost:${server.address().port}`;
  const worker = await until('servicio', async () => (await targets()).find(t => t.url === `chrome-extension://${id}/background.js`));
  const sw = (code, gesture) => js(worker, `(async () => { ${code} })()`, gesture);
  await sw(`await chrome.storage.local.set({ sites: { '${site}': 'act' } })`);
  const create = url => sw(`return (await chrome.tabs.create({ url: '${site}${url}', active: false })).id`);
  const go = tab => sw(`await chrome.tabs.update(${tab}, { active: true })`);
  const active = () => sw(`return (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].id`);
  const group = tab => sw(`return (await chrome.tabs.get(${tab})).groupId`);
  // Como tocar el ícono. Un clic simulado ahí no le alcanza a Chrome para abrir el panel: eso se pide desde otra página.
  const helper = await openPage(`chrome-extension://${id}/settings.html`);
  const icon = async tab => {
    const open = await shown(tab);
    await sw(`chrome.action.onClicked.dispatch(await chrome.tabs.get(${tab}))`);
    if (!open) await js(helper, `chrome.sidePanel.open({ tabId: ${tab} })`, true);
  };
  const panel = async tab => (await targets()).find(t => t.url.endsWith(`panel.html?tab=${tab}`));
  const shown = async tab => { const p = await panel(tab); return !!p && await js(p, `!document.hidden && !!document.querySelector('textarea') && document.body.innerText.includes('Falso')`).catch(() => false); };
  const text = async tab => js(await panel(tab), 'document.body.innerText').catch(() => '');
  // La página mide menos cuando el panel está a la vista.
  const width = async url => js((await targets()).find(t => t.url === site + url), 'innerWidth');
  const send = async (tab, words) => {
    const p = await panel(tab);
    await js(p, `(() => { const t = document.querySelector('textarea'); t.focus(); t.value = ${JSON.stringify(words)}; t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    for (const type of ['keyDown', 'keyUp']) await cdp(p, 'Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: type === 'keyDown' ? '\r' : undefined });
  };

  const [a, b, c] = [await create('/a'), await create('/b'), await create('/c')];
  await go(a);
  await sleep(500);
  const wide = await width('/a');
  await icon(a);
  await until('panel en A', () => shown(a));
  await until('grupo', async () => await group(a) >= 0);
  assert(await width('/a') < wide);
  await send(a, 'hola');
  await until('respuesta', async () => (await text(a)).includes('Eco: hola'));
  ok('el ícono abre el panel y pone la pestaña en un grupo');

  await go(c);
  await sleep(600);
  assert.equal(await width('/c'), wide);
  assert(!await panel(c));
  await go(a);
  await until('vuelve en A', () => shown(a));
  ok('en otra pestaña no se ve, y al volver sigue ahí');

  await sw(`await chrome.tabs.group({ groupId: ${await group(a)}, tabIds: [${b}] })`);
  await sleep(500);
  // Un toque cualquiera en el panel alcanza para abrirlo en las demás del grupo.
  await send(a, 'lento');
  await until('empieza', async () => (await text(a)).includes('uno'));
  await go(b);
  await until('panel en B', () => shown(b));
  await until('misma conversación', async () => /hola[^]*lento[^]*uno/.test(await text(b)));
  await until('sigue en vivo', async () => /uno dos tres/.test(await text(b)));
  assert.equal((await text(b)).match(/lento/g).length, 1);
  ok('las pestañas del grupo comparten la conversación, también a mitad de una respuesta');

  await js(await panel(a), `(() => { const t = document.querySelector('textarea'); t.value = 'borrador'; t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await send(b, 'permiso');
  await until('permiso', async () => (await text(b)).includes('algo'));
  await go(a);
  await until('permiso en A', async () => await shown(a) && (await text(a)).includes('algo'));
  assert.equal(await js(await panel(a), `document.querySelector('textarea').value`), 'borrador');
  await js(await panel(a), `document.querySelector('.ask button').click()`);
  await until('contestado', async () => (await text(a)).includes('permiso allow'));
  await go(b);
  await until('B al día', async () => await shown(b) && (await text(b)).includes('permiso allow') && !await js(await panel(b), `!!document.querySelector('.ask')`));
  await js(await panel(a), `(() => { const t = document.querySelector('textarea'); t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await send(b, 'permiso lejos');
  await go(c);
  await until('marca', () => sw(`return await chrome.action.getBadgeText({}) === '!'`));
  await go(b);
  await until('sin marca', () => sw(`return await chrome.action.getBadgeText({}) === ''`));
  await js(await panel(b), `document.querySelector('.ask button').click()`);
  ok('un permiso se contesta desde cualquiera, sin perder lo que se estaba escribiendo');

  await go(c);
  await icon(c);
  await until('panel en C', () => shown(c));
  assert.notEqual(await group(c), await group(a));
  assert(!(await text(c)).includes('hola'));
  await send(c, 'otra');
  await until('respuesta en C', async () => (await text(c)).includes('Eco: otra'));
  assert(!(await text(a)).includes('Eco: otra'));
  ok('otro grupo es otra conversación');

  await send(c, `abrí ${site}/nueva`);
  const fresh = await until('página nueva adelante', async () => { const t = await active(); return t !== c && t; });
  await until('panel en la nueva', () => shown(fresh));
  assert.equal(await group(fresh), await group(c));
  await until('misma conversación', async () => /otra[^]*Abrí: /.test(await text(fresh)));
  ok('la página que abre Kravn queda en el grupo, a la vista y con el panel');

  // Pasados unos segundos desde el último toque, Chrome no deja abrir el panel.
  await go(a);
  await until('panel en A', () => shown(a));
  await send(a, `abrí ${site}/tarde`);
  await until('aviso', async () => js(await panel(a), `!!document.getElementById('opened')`), 20000);
  assert.equal(await active(), a);
  if (process.env.SHOTS) writeFileSync(path.join(process.env.SHOTS, 'aviso.png'), Buffer.from((await cdp(await panel(a), 'Page.captureScreenshot')).data, 'base64'));
  await js(await panel(a), `document.getElementById('opened').click()`, true);
  const late = await until('ir', async () => { const t = await active(); return t !== a && t; });
  await until('panel ahí', () => shown(late));
  ok('si Chrome no deja mostrarla, el chat queda a la vista con un botón para ir');

  // En otra pestaña del mismo grupo, con el panel a la vista: tampoco se lo lleva.
  await go(a);
  await until('panel en A', () => shown(a));
  await send(a, `abrí ${site}/aparte-tarde`);
  await go(b);
  await until('página aparte', async () => (await targets()).some(t => t.url === `${site}/aparte-tarde`), 20000);
  await until('aviso en B', async () => js(await panel(b), `!!document.getElementById('opened')`));
  assert.equal(await active(), b);
  ok('si el usuario pasó a otra pestaña del grupo, la página nueva no lo mueve');

  await sw(`await chrome.tabs.ungroup([${b}])`);
  await go(b);
  await sleep(600);
  assert.equal(await width('/b'), wide);
  await go(a);
  await until('panel en A', () => shown(a));
  await icon(a);
  await until('cerrado', async () => await width('/a') === wide);
  await sleep(300);
  await icon(a);
  await until('abierto', () => shown(a));
  assert((await text(a)).includes('hola'));
  ok('al sacar una pestaña del grupo se va el panel, y el ícono lo cierra y lo abre');
});
