// Prueba del panel lateral con el panel real de Kravn Code y un núcleo de mentira. Uso: node test/panel.mjs [ruta de Chromium]
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { evaluate, id, ok, openPage, program, run, sleep, temp, until } from './browser.mjs';

// Contesta como el núcleo. Con «mirá», usa el navegador igual que un modelo: con un servidor MCP que arranca él.
writeFileSync(path.join(temp, 'core'), `#!${process.execPath}
const { spawn } = require('node:child_process');
const rl = require('node:readline');
const say = v => process.stdout.write(JSON.stringify(v) + '\\n');
rl.createInterface({ input: process.stdin }).on('line', l => {
  const m = JSON.parse(l);
  if (m.type === 'detach') process.exit();
  if (m.type === 'list_models') say({ type: 'provider', status: { provider: 'claude', available: true, reason: null, commands: [], account: { signed: true, expires: null },
    models: [{ provider: 'claude', id: 'falso', label: 'Modelo Falso', tools: true, images: true, efforts: [], default_effort: null, ultracode: false, small: false }] } });
  if (m.type === 'list_chats') say({ type: 'chats', chats: [] });
  if (m.type !== 'send') return;
  const end = text => { say({ type: 'text', chat: m.chat, delta: text }); say({ type: 'ended', chat: m.chat, outcome: 'completed', seconds: 66 }); say({ type: 'done', chat: m.chat }); };
  if (m.text === 'tareas') {
    const list = status => say({ type: 'tasks', chat: m.chat, tasks: Array.from({ length: 12 }, (_, i) => ({ text: 'Tarea ' + i, status })) });
    say({ type: 'text', chat: m.chat, delta: 'renglón\\n\\n'.repeat(60) });
    setTimeout(() => list('in_progress'), 300);
    setTimeout(() => say({ type: 'text', chat: m.chat, delta: 'más\\n\\n'.repeat(12) }), 600);
    setTimeout(() => { list('completed'); end('RESPUESTA FINAL'); }, 1500);
    return;
  }
  if (m.text === 'agentes') {
    const agent = (n, detail, done) => say({ type: 'tool', chat: m.chat, id: 'agent-' + n, title: 'Agente ' + n + ' · explorar', detail, done, ok: true, about: '', output: '' });
    agent('Ana', 'buscar\\n· Leer uno.rs', false);
    agent('Beto', 'probar', false);
    setTimeout(() => agent('Beto', 'probar', true), 700);
    setTimeout(() => { agent('Ana', 'buscar', true); end('Juntos'); }, 4000);
    return;
  }
  if (m.text === 'largo') return end('ñ"'.repeat(700000) + ' FIN');
  if (m.text !== 'mirá') return end('Carpeta: ' + m.cwd + ' Sitio: ' + m.site + ' [enlace](https://ejemplo.invalid/x)');
  const p = spawn(${JSON.stringify(program)}, ['mcp']);
  rl.createInterface({ input: p.stdout }).on('line', r => { p.kill(); end('Sitio: ' + m.site + ' Veo: ' + JSON.parse(r).result.content[0].text); });
  p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'browser_tabs', arguments: {} } }) + '\\n');
});
`, { mode: 0o755 });
const server = http.createServer((q, r) => r.setHeader('content-type', 'text/html').end('<title>Mirada</title>hola')).listen(0);

await run(async () => {
  const panel = await openPage(`chrome-extension://${id}/panel.html`);
  const chat = code => evaluate(panel, code);
  await until('panel de Kravn Code', () => chat(`!!document.querySelector('textarea') && document.body.innerText.includes('Falso')`).catch(() => false));
  ok('abre directo en el chat, con los modelos de Kravn Code y sin pedir una carpeta');

  const send = text => chat(`(() => { const t = document.querySelector('textarea'); t.value = ${JSON.stringify(text)};
    t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); })()`);
  await send('hola');
  const place = path.join(temp, 's/chat');
  await until('respuesta', () => chat(`document.body.innerText.includes(${JSON.stringify(`Carpeta: ${place}`)})`));
  const denied = JSON.parse(readFileSync(path.join(place, '.claude/settings.json'), 'utf8')).permissions.deny;
  assert(['Bash', 'Edit', 'Write'].every(t => denied.includes(t)));
  await until('cierre', () => chat(`document.querySelectorAll('.end:not(.failed, .stopped)').length === 1`));
  ok('contesta desde su lugar propio, sin terminal ni edición, y avisa que terminó');

  // Cuánto falta bajar para ver el final.
  const below = () => chat(`(() => { const l = document.querySelector('.log'); return Math.round(l.scrollHeight - l.scrollTop - l.clientHeight); })()`);
  await send('tareas');
  await until('lista de tareas', () => chat(`document.querySelectorAll('.tasks li').length === 12 && document.querySelector('.tasks').open`));
  await until('texto después de la lista', () => chat(`document.querySelector('.log').textContent.includes('más')`));
  await sleep(200);
  assert.equal(await below(), 0, 'la lista de tareas tapa la respuesta');
  await until('respuesta final', () => chat(`document.querySelector('.log').textContent.includes('RESPUESTA FINAL')`));
  await until('lista plegada', () => chat(`!document.querySelector('.tasks').open`));
  await sleep(200);
  assert.equal(await below(), 0, 'la respuesta final queda tapada');
  await chat(`document.querySelector('.tasks').open = true`);
  await sleep(200);
  assert.equal(await below(), 0, 'abrir la lista tapa la respuesta');
  await chat(`document.querySelector('.log').scrollTop = 100`);
  await sleep(200);
  await chat(`document.querySelector('.tasks').open = false`);
  await sleep(200);
  assert.equal(await chat(`document.querySelector('.log').scrollTop`), 100, 'baja aunque el usuario haya subido a leer');
  ok('la lista de tareas no tapa la respuesta, y se pliega al terminar');

  const count = `document.querySelector('.composer .pill.working')?.innerText.trim()`;
  await send('agentes');
  await until('dos agentes', () => chat(`${count} === '2'`));
  await chat(`document.querySelector('.composer .pill.working').click()`);
  await until('uno sigue y el otro terminó', () => chat(`(() => { const m = document.querySelector('.menu.agents'); return !!m && m.querySelectorAll('.dot.on').length === 1 && m.querySelectorAll('.dot.ok').length === 1 && m.innerText.includes('Leer uno.rs'); })()`));
  assert(await chat(`document.querySelectorAll('.menu.agents h2').length === 1`), 'en el navegador no hay otras sesiones');
  await chat(`[...document.querySelectorAll('.menu.agents button')].find(b => b.innerText.includes('Ana')).click()`);
  await until('se abre su línea', () => chat(`!document.querySelector('.menu.agents') && [...document.querySelectorAll('details.tool[open]')].some(d => d.textContent.includes('Ana'))`));
  await until('terminan todos', () => chat(`document.querySelector('.log').textContent.includes('Juntos') && !document.querySelector('.composer .pill.working')`));
  ok('el botón de agentes dice quién trabaja y lleva a su línea');

  // Un cuadrado de un píxel, pegado como una captura de pantalla.
  const paste = () => chat(`(() => { const bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));
    const d = new DataTransfer(); d.items.add(new File([bytes], 'captura.png', { type: 'image/png' }));
    document.querySelector('textarea').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); })()`);
  await paste();
  await until('captura en lo que se escribe', () => chat(`!!document.querySelector('.composer .thumb img')`));
  // Alcanza con la captura: no hace falta escribir.
  const messages = () => chat(`document.querySelectorAll('.user').length`);
  const sent = await messages();
  await until('se puede enviar sin texto', () => chat(`!document.querySelector('.send').disabled`));
  await chat(`document.querySelector('.send').click()`);
  await until('mensaje con la captura sola', async () => await messages() === sent + 1 && chat(`!!document.querySelector('.log .user:last-of-type .thumb img, .log .user .thumb img')`));
  await until('contesta', () => chat(`document.querySelectorAll('.end:not(.failed, .stopped)').length === ${sent + 1}`));
  assert(await chat(`document.querySelector('.send').disabled`), 'sin texto ni adjunto no se envía');
  ok('manda una captura sin escribir nada');
  await paste();
  await until('otra captura', () => chat(`!!document.querySelector('.composer .thumb img')`));
  await send('mirá esto');
  const pasted = `[...document.querySelectorAll('.user')].find(u => u.textContent.includes('mirá esto'))?.querySelector('.thumb img')`;
  await until('captura en el mensaje', () => chat(`${pasted}?.naturalWidth === 1 && !document.querySelector('.composer .thumb')`));
  await chat(`${pasted}.closest('button').click()`);
  await until('captura agrandada', () => chat(`!!document.querySelector('dialog.zoom[open] img')`));
  await chat(`document.querySelector('dialog.zoom').click()`);
  await sleep(200);
  await chat(`location.reload()`);
  await until('captura al reabrir el panel', () => chat(`${pasted}?.naturalWidth === 1`).catch(() => false));
  ok('la captura adjunta queda en el mensaje, se agranda y sigue ahí al reabrir');

  await send('largo');
  await until('baja con el mensaje nuevo', async () => await below() === 0);
  await until('respuesta larga', () => chat(`document.body.textContent.includes('ñ" FIN')`));
  ok('recibe respuestas de más de 1 MB');

  const site = `http://localhost:${server.address().port}`;
  const seen = await openPage(site);
  await until('página', () => evaluate(seen, 'document.title === "Mirada"'));
  await send('mirá');
  await until('pestaña', () => chat(`document.body.innerText.includes('Veo: ')`));
  const text = await chat(`document.body.innerText.split('Veo: ')[1].slice(0, 120)`);
  assert(text.includes('(en uso)') && text.includes(site) && !text.includes('Mirada'), text);
  assert(await chat(`document.body.innerText.includes(${JSON.stringify(`Sitio: ${new URL(site).host} Veo`)})`));
  // En el propio panel no hay un sitio.
  assert(await chat(`document.body.innerText.includes('Sitio: null')`));
  ok('el chat empieza por la página que se está mirando, sin leerla');

  await chat(`document.getElementById('settings').click()`);
  await until('ajustes', () => chat(`!!document.getElementById('browser').contentDocument.getElementById('status')?.textContent`));
  await chat(`document.getElementById('settings').click()`);
  assert.equal(await chat(`document.getElementById('browser').hidden`), true);
  ok('muestra y oculta los ajustes');
});
