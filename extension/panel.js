// El panel lateral: un chat sobre la página, con el mismo panel y el mismo núcleo que Kravn Code.
// Hace de editor para ese panel, como `extension/main.js` en Kravn Code.
import { HOST, say } from './ui.js';

const ASIDE = 'aside-';
const PREFERENCES = 'preferences';
const read = file => fetch(`kravn/locales/${file}.json`).then(r => r.json());

// ---- Idioma y preferencias

const languages = await read('languages').catch(() => {
  document.body.textContent = say('noPanel');
  throw new Error('Falta la carpeta extension/kravn: se arma con scripts/build.sh');
});
const ui = chrome.i18n.getUILanguage().toLowerCase();
const language = languages.find(l => l.editor.includes(ui)) ?? languages.find(l => l.code === ui.split('-')[0]) ?? languages.find(l => l.code === 'en');
const texts = language.code === 'es' ? {} : await read(language.code);
const kravn = (es, value = '') => (texts[es] ?? es).replace('{}', value);
document.documentElement.lang = language.tag;

const preferences = (await chrome.storage.local.get(PREFERENCES))[PREFERENCES] ?? {};

const save = async (key, value) => {
  preferences[key] = value;
  // Otro grupo pudo haber guardado algo mientras tanto.
  const now = (await chrome.storage.local.get(PREFERENCES))[PREFERENCES];
  await chrome.storage.local.set({ [PREFERENCES]: { ...now, [key]: value } });
};

// ---- El chat del grupo: `rooms.js` tiene el núcleo y la conversación

/** Lo que llega antes de que el panel cargue. */
let early = [];
const toPanel = line => early ? early.push(line) : window.dispatchEvent(new MessageEvent('message', { data: line }));
const problem = (message, chat = null) => toPanel(JSON.stringify({ type: 'error', chat, message }));

/** Pestañas del grupo donde falta abrir el panel, y la que Kravn abrió sin poder mostrarla. */
let missing = [], opened = null;
/** Se hizo algo en otra pestaña del grupo: al volver a esta, se muestra de nuevo. */
let stale = false;

const room = chrome.runtime.connect({ name: 'panel' });
room.postMessage({ visible: !document.hidden });
const chat = await new Promise(first => {
  room.onMessage.addListener(m => {
    if (m.line !== undefined) toPanel(m.line);
    else if ('chat' in m) first(m.chat);
    else if (m.missing) missing = m.missing;
    else if (m.stale) stale = true;
    else if (m.reload) location.reload();
    else if (m.elsewhere) problem(say('chatElsewhere'));
    else if (m.problem) problem(m.problem);
    else if (m.failed) problem(m.failed === 'closed' ? kravn('El núcleo de Kravn se cerró{}. Volvé a enviar el mensaje para reiniciarlo.') : say(m.failed));
    else if (m.follow) chrome.sidePanel.open({ tabId: m.follow }).then(() => true, () => false).then(followed => {
      if (followed) room.postMessage({ offered: m.follow });
      room.postMessage({ followed });
    });
    else if (m.opened) suggest(m.opened);
  });
});
// Si se recargó la extensión, este panel ya no tiene con quién hablar.
room.onDisconnect.addListener(() => { stale = true; });

const gone = () => {
  if (!stale || document.hidden) return;
  sessionStorage.draft = document.querySelector('textarea')?.value ?? '';
  location.reload();
};
document.addEventListener('visibilitychange', () => {
  if (!stale) room.postMessage({ visible: !document.hidden });
  gone();
});

// Chrome abre un panel solo cuando el usuario toca algo: se aprovecha para las otras pestañas del grupo.
for (const type of ['pointerup', 'keydown']) document.addEventListener(type, () => {
  for (const tabId of missing.splice(0)) chrome.sidePanel.open({ tabId }).then(() => room.postMessage({ offered: tabId }), () => missing.push(tabId));
}, true);

// ---- Lo que pide el panel

const HERE = {
  async pick_files() {
    const { paths } = await chrome.runtime.sendNativeMessage(HOST, { hello: 'pick' });
    if (paths.length) toPanel(JSON.stringify({ type: 'attach', paths }));
  },
  restart: () => room.postMessage({ restart: true }),
  async save({ key, value }) {
    if (key !== 'chat') {
      if (preferences[key] === value) return;
      await save(key, value);
    }
    room.postMessage({ message: { type: 'save', key, value } });
  },
  // Comparan archivos en el editor. Acá no se editan archivos.
  compare() {},
  preview() {},
};

async function onMessage(message) {
  if (HERE[message.type]) return HERE[message.type](message);
  if (message.type === 'list_models') {
    const waiting = early ?? [];
    early = undefined;
    waiting.forEach(toPanel);
  }
  room.postMessage({ message });
}

// De a uno y en orden: abrir una conversación y escribirle no se pueden cruzar.
let turn = Promise.resolve();
globalThis.acquireVsCodeApi = () => ({
  postMessage: json => {
    const message = JSON.parse(json);
    const act = () => onMessage(message);
    // Elegir archivos puede tardar: no frena lo demás.
    if (message.type === 'pick_files') act().catch(e => problem(e.message));
    else turn = turn.then(act).catch(e => problem(e.message));
  },
  getState: () => ({}),
  setState() {},
});

// Un enlace de una respuesta se abre en otra pestaña, no adentro del panel.
document.addEventListener('click', e => {
  const link = e.target.closest?.('a[href]');
  if (!link) return;
  e.preventDefault();
  if (/^https?:/.test(link.href)) chrome.tabs.create({ url: link.href });
}, true);

document.body.dataset.preferences = JSON.stringify({
  ...preferences,
  chat,
  settings: { language: language.tag, texts: JSON.stringify(texts), enter: 'enter', timestamps: 'si', suggestions: 'si', folderless: 'si' },
});
await import('./kravn/boot.js');

// ---- Ajustes del navegador, con un botón más en la barra de Kravn

const bar = await new Promise(found => {
  const look = () => { const h = document.querySelector('body > header'); h ? found(h) : setTimeout(look, 50); };
  look();
});
const button = document.createElement('button');
button.className = 'icon';
button.id = 'settings';
button.title = say('settings');
button.setAttribute('aria-label', say('settings'));
button.setAttribute('aria-expanded', 'false');
button.innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" aria-hidden="true"><path d="M2 5h6M12 5h2M2 11h2M8 11h6"/><circle cx="10" cy="5" r="2"/><circle cx="6" cy="11" r="2"/></svg>';
const frame = document.createElement('iframe');
frame.id = 'browser';
frame.title = say('settings');
frame.hidden = true;
button.onclick = () => {
  frame.hidden = !frame.hidden;
  button.setAttribute('aria-expanded', !frame.hidden);
  if (frame.hidden) return;
  frame.style.height = `${innerHeight - bar.getBoundingClientRect().bottom}px`;
  frame.src = 'settings.html';
};
bar.append(button);
document.body.append(frame);

// Lo que se estaba escribiendo antes de recargar.
if (sessionStorage.draft) {
  const text = await new Promise(found => { const look = () => { const t = document.querySelector('textarea'); t ? found(t) : setTimeout(look, 50); }; look(); });
  text.value = sessionStorage.draft;
  text.dispatchEvent(new Event('input', { bubbles: true }));
}
delete sessionStorage.draft;

// ---- La página que abrió Kravn en otra pestaña

function suggest(tab) {
  opened = tab;
  document.getElementById('opened')?.remove();
  const see = document.createElement('button');
  see.id = 'opened';
  see.textContent = say('seePage');
  see.onclick = () => {
    see.remove();
    // Primero el panel, que necesita este clic.
    chrome.sidePanel.open({ tabId: opened }).then(() => room.postMessage({ offered: opened }), () => {});
    chrome.tabs.update(opened, { active: true }).catch(() => {});
  };
  bar.after(see);
}
chrome.tabs.onActivated.addListener(({ tabId }) => { if (tabId === opened) document.getElementById('opened')?.remove(); });
chrome.tabs.onRemoved.addListener(tab => { if (tab === opened) document.getElementById('opened')?.remove(); });
