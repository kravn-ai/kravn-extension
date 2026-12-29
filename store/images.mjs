// Las imágenes de la ficha de la tienda: el panel real, con respuestas de ejemplo, al lado de una página inventada.
// Uso: node store/images.mjs. Las deja en store/images.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { evaluate, id, openPage, root, run, sleep, temp, until } from '../test/browser.mjs';

const say = JSON.parse(readFileSync(path.join(root, 'extension/_locales/en/messages.json'), 'utf8'));
const site = 'https://northwind.example';
const permission = { header: 'Browser', text: `${say.askRead.message} ${site}`, multiple: false, options: [
  { label: say.allowRead.message, description: say.untilClose.message }, { label: say.allowReadAlways.message, description: '' },
  { label: say.allowAct.message, description: say.untilClose.message }, { label: say.allowActAlways.message, description: '' }, { label: say.deny.message, description: '' }] };
const answer = `**Two of these trips fit your dates and stay under $900:**

| Trip | Nights | Price |
|---|---|---|
| Lisbon, old town | 5 | $740 |
| Oaxaca, with a guide | 6 | $865 |

Kyoto is the best rated, but it costs $1,980. **Lisbon can be cancelled for free**; Oaxaca has no refunds.`;
const model = (provider, id, label) => ({ provider, id, label, tools: true, images: true, efforts: [], default_effort: null, ultracode: false, small: false });
const providers = [['claude', [model('claude', 'opus', 'Claude Opus'), model('claude', 'sonnet', 'Claude Sonnet')]], ['codex', [model('codex', 'gpt', 'GPT')]], ['ollama', [model('ollama', 'qwen', 'Qwen, on this computer')]]];
writeFileSync(path.join(temp, 'core'), `#!${process.execPath}
const say = v => process.stdout.write(JSON.stringify(v) + '\\n');
require('node:readline').createInterface({ input: process.stdin }).on('line', l => {
  const m = JSON.parse(l);
  if (m.type === 'detach') process.exit();
  if (m.type === 'list_models') for (const [provider, models] of ${JSON.stringify(providers)}) say({ type: 'provider', status: { provider, available: true, reason: null, commands: [], account: { signed: true, expires: null }, models } });
  if (m.type === 'list_chats') say({ type: 'chats', chats: [] });
  if (m.type !== 'send') return;
  if (m.text.startsWith('Which')) return say({ type: 'question', chat: m.chat, id: 'q', questions: [${JSON.stringify(permission)}] });
  say({ type: 'text', chat: m.chat, delta: ${JSON.stringify(answer)} });
  say({ type: 'ended', chat: m.chat, outcome: 'completed', seconds: 9 });
  say({ type: 'done', chat: m.chat });
});
`, { mode: 0o755 });

const trip = (name, about, price, color) => `<article><div class="photo" style="background:${color}"></div><h2>${name}</h2><p>${about}</p><b>${price}</b><span>View trip</span></article>`;
const page = panel => `<!doctype html><meta charset="utf-8"><style>
* { box-sizing: border-box; margin: 0 } body { width: 1280px; height: 800px; display: flex; background: #dfe3e8; font: 15px -apple-system, sans-serif; color: #1f2933; overflow: hidden }
main { flex: 1; background: #fff; } nav { display: flex; gap: 26px; align-items: center; height: 62px; padding: 0 34px; border-bottom: 1px solid #e4e7eb; color: #52606d } nav b { font-size: 19px; color: #102a43; margin-right: auto }
h1 { font-size: 32px; margin: 32px 34px 6px; color: #102a43 } main > p { margin: 0 34px 24px; color: #627d98 } section { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; padding: 0 34px }
article { border: 1px solid #e4e7eb; border-radius: 12px; overflow: hidden; padding-bottom: 14px } .photo { height: 118px } h2 { font-size: 17px; margin: 12px 16px 4px } article p { margin: 0 16px 10px; color: #627d98; font-size: 14px } article b { margin-left: 16px } article span { float: right; margin-right: 16px; color: #0b69a3 }
aside { width: 430px; border-left: 1px solid #b8c0c8 } img { display: block; width: 430px; height: 800px }</style>
<main><nav><b>Northwind Trips</b><span>Destinations</span><span>Offers</span><span>Help</span></nav><h1>Trips for this March</h1><p>4 trips, sorted by rating</p><section>
${trip('Kyoto in bloom', '8 nights · Free cancellation', '$1,980', 'linear-gradient(135deg,#f8b4c4,#b5838d)')}${trip('Lisbon, old town', '5 nights · Free cancellation', '$740', 'linear-gradient(135deg,#ffd29d,#e07a5f)')}
${trip('Oaxaca, with a guide', '6 nights · No refunds', '$865', 'linear-gradient(135deg,#a3d9a5,#3d8b7d)')}${trip('Reykjavik lights', '4 nights · Free cancellation', '$1,240', 'linear-gradient(135deg,#9ec9f0,#33508a)')}</section></main>
<aside><img src="data:image/png;base64,${panel}"></aside>`;
const promo = `<!doctype html><meta charset="utf-8"><style>* { margin: 0 } body { width: 440px; height: 280px; background: #17181a; display: grid; place-content: center; justify-items: center; font-family: -apple-system, sans-serif; color: #f3f1ec } svg { width: 104px; height: 104px } h1 { font-size: 40px; margin: 8px 0 6px } p { font-size: 18px; color: #c9892c }</style>${readFileSync(path.join(root, 'extension/icons/kravn.svg'), 'utf8')}<h1>Kravn</h1><p>Let AI in. Stay in charge.</p>`;

/** Una captura de la pestaña con ese tamaño exacto. */
async function capture(target, width, height, scale) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise(ok => { ws.onopen = ok; });
  let n = 0;
  const cmd = (method, params = {}) => new Promise(ok => { const i = ++n; ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id === i) ok(m.result); }); ws.send(JSON.stringify({ id: i, method, params })); });
  await cmd('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
  await sleep(500);
  const { data } = await cmd('Page.captureScreenshot', { format: 'png' });
  ws.close();
  return data;
}

await run(async () => {
  const panel = await openPage(`chrome-extension://${id}/panel.html`);
  const canvas = await openPage('about:blank');
  const chat = code => evaluate(panel, code);
  const draw = async (name, html, w, h) => {
    await evaluate(canvas, `document.open(); document.write(${JSON.stringify(html)}); document.close()`);
    await sleep(300);
    writeFileSync(path.join(root, `store/images/${name}.png`), Buffer.from(await capture(canvas, w, h, 1), 'base64'));
    console.log(name);
  };
  const shot = async name => draw(name, page(await capture(panel, 430, 800, 2)), 1280, 800);
  const send = text => chat(`(() => { const t = document.querySelector('textarea'); t.value = ${JSON.stringify(text)};
    t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); })()`);
  await until('panel', () => chat(`!!document.querySelector('textarea') && document.body.innerText.includes('Claude Opus')`).catch(() => false));
  await send('I can travel 5 or 6 nights in March and spend up to $900. What fits?');
  await until('respuesta', () => chat(`!!document.querySelector('.end')`));
  await shot('1-ask-about-the-page');
  await chat(`[...document.querySelectorAll('.composer .pill')].find(b => b.innerText.includes('Claude Opus')).click()`);
  await until('modelos', () => chat(`!!document.querySelector('.menu')`));
  await shot('3-choose-the-model');
  await chat(`[...document.querySelectorAll('.composer .pill')].find(b => b.innerText.includes('Claude Opus')).click()`);
  await send('Which one has the best reviews?');
  await until('permiso', () => chat(`document.body.innerText.includes(${JSON.stringify(say.deny.message)})`));
  await shot('2-you-decide-on-each-site');
  await draw('promo-440x280', promo, 440, 280);
});
