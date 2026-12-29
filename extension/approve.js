import { $, say, translate } from './ui.js';

translate();
const id = location.hash.slice(1);
const q = await chrome.runtime.sendMessage({ type: 'question', id });
if (!q) window.close();
$('title').textContent = say(q.level === 'act' ? 'askAct' : 'askRead');
$('who').textContent = q.who ? say('from', q.who) : '';
$('site').textContent = q.site;
$('read').hidden = q.level === 'act';
$(q.level).className = 'main';
const answer = level => chrome.runtime.sendMessage({ type: 'answer', id, level, forever: $('forever').checked });
$('read').onclick = () => answer('read');
$('act').onclick = () => answer('act');
$('no').onclick = () => answer(null);
// La ventana aparece sola: sin esta espera, un Enter o un clic para otra cosa daría el permiso.
setTimeout(() => { $('read').disabled = $('act').disabled = false; }, 700);
