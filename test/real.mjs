// Prueba con el núcleo real y un modelo local de Ollama, en una carpeta de usuario temporal.
// Con MODE=1, en vez de contestar el permiso, cambia a «Sin permisos».
// Uso: MODEL=qwen3-vl:4b-instruct node test/real.mjs. Con SHOTS=carpeta guarda cómo se ve el panel.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { evaluate, id, ok, openPage, root, run, sleep, targets, temp, until } from './browser.mjs';

const model = process.env.MODEL ?? 'qwen3-vl:4b-instruct';
const home = path.join(temp, 'home');
mkdirSync(home);
writeFileSync(path.join(temp, 'core'), `#!/bin/sh\nHOME='${home}' exec '${path.resolve(root, '../kravn-core/dist/bin/kravn-core')}'\n`, { mode: 0o755 });
const server = http.createServer((q, r) => r.setHeader('content-type', 'text/html; charset=utf-8').end('<title>Tienda</title><h1>Pedido 4817</h1><p>Total: $ 25.300</p><button>Confirmar</button>')).listen(0);

async function shoot(target, name, height) {
  if (!process.env.SHOTS) return;
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise(r => { ws.onopen = r; });
  const send = (n, method, params) => new Promise(r => { ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id === n) r(m.result); }; ws.send(JSON.stringify({ id: n, method, params })); });
  await send(1, 'Emulation.setDeviceMetricsOverride', { width: 400, height, deviceScaleFactor: 1, mobile: false });
  await sleep(400);
  writeFileSync(path.join(process.env.SHOTS, `${name}.png`), Buffer.from((await send(2, 'Page.captureScreenshot', {})).data, 'base64'));
  ws.close();
}

await run(async () => {
  const panel = await openPage(`chrome-extension://${id}/panel.html`);
  const chat = code => evaluate(panel, code);
  await until('extensión', () => chat('!!globalThis.chrome?.storage'));
  await chat(`chrome.storage.local.set(${JSON.stringify({ preferences: { model: `Ollama|${model}` } })}).then(() => location.reload())`).catch(() => {});
  await until('modelo', () => chat(`document.body.innerText.includes(${JSON.stringify(model.split(':')[0])})`).catch(() => false), 10000)
    .catch(async e => { throw new Error(`${e.message}\n${await chat('document.body.innerText')}`); });
  await openPage(`http://localhost:${server.address().port}`);
  await sleep(500);
  await chat(`(() => { const t = document.querySelector('textarea'); t.value = '¿Qué número de pedido y qué total dice esta página?';
    t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); })()`);
  let asked = 0;
  const allow = `[...document.querySelectorAll('button')].find(b => /^(Permitir|Allow)/.test(b.textContent.trim()))`;
  const answer = await until('respuesta', async () => {
    assert(!(await targets()).some(t => t.url.includes('approve.html')), 'no tiene que abrir una ventana');
    if (await chat(`!!document.querySelector('.questions .choices button')`)) {
      asked++;
      if (process.env.MODE) {
        // Sin contestar: elegir «Sin permisos» alcanza para que siga.
        await chat(`document.querySelector('.pill.mode').click()`);
        await until('menú', () => chat(`!!document.querySelectorAll('.menu [role=menuitemradio]')[4]`));
        await chat(`document.querySelectorAll('.menu [role=menuitemradio]')[4].click()`);
        await until('tarjeta cerrada', () => chat(`!document.querySelector('.questions')`));
        return false;
      }
      await shoot(panel, 'permission', 640);
      await chat(`document.querySelector('.questions .choices button').click()`);
      await until('tarjeta cerrada', () => chat(`!document.querySelector('.questions')`));
    }
    await chat(`${allow}?.click()`);
    const text = await chat('document.body.innerText');
    return /25[.,]?300/.test(text) && text;
  }, 40000).catch(async e => { throw new Error(`${e.message}\n${await chat('document.body.innerText')}`); });
  await sleep(1500);
  assert.equal(asked, 1, 'tiene que preguntar una sola vez');
  assert.match(answer, /4817/);
  ok(`${model} leyó la página desde el panel, con permiso`);
  assert(await chat(`!!document.querySelector('.end:not(.failed, .stopped)')`), 'falta el cierre');
  await shoot(panel, 'chat', 640);
  await chat(`document.getElementById('settings').click()`);
  await sleep(300);
  await shoot(panel, 'settings', 300);
});
