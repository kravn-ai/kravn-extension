import { $, say, translate } from './ui.js';

const send = m => chrome.runtime.sendMessage(m);

async function draw() {
  const s = await send({ type: 'status' });
  $('status').textContent = say(!s.connected ? 'disconnected' : s.paused ? 'paused' : 'connected');
  $('pause').textContent = say(s.paused ? 'resume' : 'pause');
  $('pause').hidden = !s.connected;
  $('pause').onclick = () => send({ type: 'pause', on: !s.paused }).then(draw);
  const sites = Object.entries(s.sites);
  $('known').hidden = !sites.length;
  $('sites').replaceChildren(...sites.map(([site, level]) => {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.textContent = say('revoke');
    button.onclick = () => send({ type: 'revoke', site }).then(draw);
    li.append(`${site} · ${say(level === 'act' ? 'canAct' : 'canRead')}`, button);
    return li;
  }));
}
translate();
draw();
