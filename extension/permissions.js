// Los permisos por sitio. Los da el usuario en la conversación, o en una ventana si el programa no es Kravn.

import { say } from './ui.js';

const ASK_MS = 40_000; // Codex corta cada herramienta a los 60 segundos.
const LEVEL = { read: 1, act: 2 };
const asking = new Map();

/** `https://ejemplo.com`, o `null` si no es una página web. */
export function siteOf(url) {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? u.origin : null;
  } catch {
    return null;
  }
}

const load = async area => (await chrome.storage[area].get('sites')).sites ?? {};
export const remembered = () => load('local');

export async function grant(site, level, forever) {
  const area = forever ? 'local' : 'session';
  const sites = await load(area);
  if (LEVEL[level] > (LEVEL[sites[site]] ?? 0)) await chrome.storage[area].set({ sites: { ...sites, [site]: level } });
}

export async function revoke(site) {
  for (const area of ['local', 'session']) {
    const sites = await load(area);
    delete sites[site];
    await chrome.storage[area].set({ sites });
  }
}

export async function allowed(site, level) {
  const [a, b] = await Promise.all([load('local'), load('session')]);
  return Math.max(LEVEL[a[site]] ?? 0, LEVEL[b[site]] ?? 0) >= LEVEL[level];
}

const refused = (site, level, note) => new Error(`El usuario no autorizó ${level === 'act' ? 'actuar' : 'leer'} en ${site}. ${note ? `Contestó: «${note}».` : 'No insistas ni busques otro camino: preguntale cómo seguir.'}`);

export async function need(site, level, { label, ask }, signal) {
  if (await allowed(site, level)) return;
  if (!ask || !await inChat(site, level, ask, signal)) await inWindow(site, level, label, signal);
}

/** Muestra la pregunta en la conversación y anota lo que eligió. `false` si no se pudo preguntar ahí. */
async function inChat(site, level, ask, signal) {
  const all = ['read', 'act'].filter(l => LEVEL[l] >= LEVEL[level]).flatMap(l => {
    const name = l === 'act' ? 'allowAct' : 'allowRead';
    return [{ label: say(name), description: say('untilClose'), level: l, forever: false }, { label: say(`${name}Always`), level: l, forever: true }];
  });
  const question = { question: `${say(level === 'act' ? 'askAct' : 'askRead')} ${site}`, options: [...all, { label: say('deny') }].map(({ label, description }) => ({ label, description })) };
  let stop;
  const told = await Promise.race([
    ask(question),
    new Promise(r => { stop = () => r('stopped'); signal.addEventListener('abort', stop); if (signal.aborted) stop(); }),
  ]);
  signal.removeEventListener('abort', stop);
  if (told === 'stopped') throw new Error('Se detuvo el pedido');
  if (told.failed) return false;
  // El usuario eligió «Sin permisos»: entra esta vez, sin que el sitio quede autorizado.
  if (told.picked === 'once') return true;
  const text = told.picked?.[0]?.join(', ');
  const picked = all.find(o => o.label === text);
  if (picked) await grant(site, picked.level, picked.forever);
  else throw refused(site, level, text === say('deny') ? '' : text);
  return true;
}

async function inWindow(site, level, who, signal) {
  const key = `${site} ${level}`;
  if (!asking.has(key)) asking.set(key, open(site, level, who));
  const ask = asking.get(key);
  let timer, stop;
  const answer = await Promise.race([
    ask.answer,
    new Promise(r => { timer = setTimeout(r, ASK_MS, 'late'); }),
    new Promise(r => { stop = () => r('stopped'); signal.addEventListener('abort', stop); if (signal.aborted) stop(); }),
  ]);
  clearTimeout(timer);
  signal.removeEventListener('abort', stop);
  if (answer === 'stopped') {
    ask.close();
    throw new Error('Se detuvo el pedido');
  }
  if (answer === 'late') throw new Error(`El usuario todavía no contestó si autoriza ${site}. La pregunta sigue abierta en el navegador: avisale y volvé a intentar.`);
  if (!(await allowed(site, level))) throw refused(site, level);
}

function open(site, level, who) {
  const id = crypto.randomUUID();
  let done;
  const answer = new Promise(r => { done = r; });
  const ask = { id, site, level, who, done, answer, close: () => finish(ask, 'no') };
  ask.window = chrome.windows.create({ url: `approve.html#${id}`, type: 'popup', width: 440, height: 500, focused: true }).then(w => w.id, () => finish(ask, 'no'));
  return ask;
}

async function finish(ask, answer) {
  asking.delete(`${ask.site} ${ask.level}`);
  ask.done(answer);
  const id = await ask.window;
  if (id) chrome.windows.remove(id).catch(() => {});
}

export const closeAll = () => { for (const a of [...asking.values()]) finish(a, 'no'); };

chrome.windows.onRemoved.addListener(async id => {
  for (const a of [...asking.values()]) if (await a.window === id) finish(a, 'no');
});

/** Lo que pide la ventana de permiso. */
export async function fromWindow(m) {
  const ask = [...asking.values()].find(a => a.id === m.id);
  if (!ask) return null;
  if (m.type === 'question') return { site: ask.site, level: ask.level, who: ask.who };
  if (m.level) await grant(ask.site, m.level, m.forever);
  finish(ask, 'answered');
  return true;
}
