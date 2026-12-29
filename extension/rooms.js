// El chat de cada grupo de pestañas. Chrome le da a cada pestaña su propio panel: acá está lo que comparten,
// el núcleo y la conversación. Fuera del grupo el panel no se ve, y lo que está en curso sigue.

import { HOST } from './ui.js';

const ASIDE = 'aside-';
const GRACE = 2500; // Lo que puede tardar un panel en recargarse.
/** Lo que hace el usuario en un panel y los otros del grupo no se enteran. */
const ACTS = ['send', 'decide', 'answer'];

/** Grupo del navegador → chat. */
const members = new Map();
/** Chat → su última conversación. */
const chats = new Map();
const rooms = new Map();
/** Pestaña → su panel abierto. */
const panels = new Map();
/** Pestañas en las que ya se abrió el panel, y en las que el usuario lo cerró. */
const offered = new Set();
const dismissed = new Set();
/** Pestañas que se están agrupando. */
const grouping = new Map();

const ready = chrome.storage.session.get('rooms').then(({ rooms: r }) => {
  for (const [g, k] of r?.members ?? []) members.set(g, k);
  for (const [k, c] of r?.chats ?? []) chats.set(k, c);
});
const remember = () => chrome.storage.session.set({ rooms: { members: [...members], chats: [...chats] } });

const keyOf = tab => members.get(tab.groupId) ?? `t${tab.id}`;
const show = tab => chrome.sidePanel.setOptions({ tabId: tab, path: `panel.html?tab=${tab}`, enabled: true });
const hide = tab => chrome.sidePanel.setOptions({ tabId: tab, enabled: false }).catch(() => {});

// ---- Pestañas y grupos

// El que se guardó de una versión anterior abría un solo panel para toda la ventana.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
chrome.sidePanel.setOptions({ enabled: false });

chrome.action.onClicked.addListener(tab => {
  dismissed.delete(tab.id);
  if (panels.get(tab.id)?.visible) return void hide(tab.id);
  // Sin esperar nada antes: Chrome solo lo abre en el momento del clic.
  show(tab.id);
  chrome.sidePanel.open({ tabId: tab.id }).catch(() => {});
  const work = gather(tab).catch(() => {}).finally(() => grouping.delete(tab.id));
  grouping.set(tab.id, work);
});

/** Una pestaña suelta estrena grupo. Si ya estaba en uno del usuario, el chat es de ese grupo. */
async function gather(tab) {
  await ready;
  // Agrupar una pestaña fijada la suelta: el chat queda solo en ella.
  if (tab.pinned) return;
  let group = tab.groupId;
  if (group < 0) {
    group = await chrome.tabs.group({ tabIds: [tab.id], createProperties: { windowId: tab.windowId } });
    await chrome.tabGroups.update(group, { title: 'Kravn', color: 'orange' });
  }
  if (!members.has(group)) await join(group, `g${group}`);
}

/** El grupo pasa a ser de ese chat. */
export async function join(group, key) {
  members.set(group, key);
  await remember();
  await refresh(key);
}

/** Pone el panel en las pestañas del chat y avisa en cuáles falta abrirlo. */
async function refresh(key) {
  const tabs = (await chrome.tabs.query({})).filter(t => keyOf(t) === key);
  const missing = tabs.map(t => t.id).filter(t => !panels.has(t) && !offered.has(t) && !dismissed.has(t));
  await Promise.all(missing.map(show));
  for (const p of rooms.get(key)?.panels ?? []) p.port.postMessage({ missing });
}

chrome.tabs.onUpdated.addListener(async (id, change, tab) => {
  if (change.groupId === undefined) return;
  await ready;
  await grouping.get(id);
  const panel = panels.get(id);
  if (members.has(tab.groupId)) {
    if (panel && panel.room.key !== keyOf(tab)) panel.port.postMessage({ reload: true });
    await refresh(keyOf(tab));
  } else if (!tab.pinned) {
    offered.delete(id);
    await hide(id);
  }
});
chrome.tabs.onCreated.addListener(async tab => {
  await ready;
  if (members.has(tab.groupId)) await refresh(keyOf(tab));
});
chrome.tabs.onRemoved.addListener(id => {
  offered.delete(id);
  dismissed.delete(id);
  chats.delete(`t${id}`);
});
chrome.tabGroups.onRemoved.addListener(async g => {
  await ready;
  if (members.delete(g.id)) await remember();
});

/**
 * Muestra una pestaña que abrió Kravn. Chrome solo deja abrir el panel si el usuario tocó algo hace instantes:
 * si no se puede, se queda donde está, con un botón para ir. Sin el panel no vería los permisos.
 * `watching`: el usuario estaba mirando la pestaña en la que trabaja Kravn.
 */
export async function follow(key, tab, watching = true) {
  const all = [...rooms.get(key)?.panels ?? []];
  const seen = watching && all.find(p => p.visible);
  // Si el usuario se fue a otra cosa, no se lo trae de vuelta.
  if (!seen) return void all.forEach(p => p.port.postMessage({ opened: tab }));
  if (!panels.has(tab) && !offered.has(tab)) {
    await show(tab);
    const ok = await new Promise(done => {
      seen.followed = done;
      setTimeout(done, 1000, false);
      seen.port.postMessage({ follow: tab });
    });
    if (!ok) return void seen.port.postMessage({ opened: tab });
  }
  await chrome.tabs.update(tab, { active: true });
}

/** El chat que arrancó a un modelo, por los procesos que tiene arriba. */
export function asking(parents) {
  for (const r of rooms.values()) if (r.info && parents.includes(r.info.core) && r.looking) return { ...r.looking, key: r.key };
}
export const groupOf = key => [...members].findLast(([, k]) => k === key)?.[0] ?? null;

// ---- Paneles

chrome.runtime.onConnect.addListener(port => {
  if (port.name !== 'panel' || port.sender.id !== chrome.runtime.id || !port.sender.url?.startsWith(chrome.runtime.getURL('panel.html'))) return;
  const panel = { port, tab: null, visible: true, room: null };
  let turn = enter(panel);
  port.onMessage.addListener(m => {
    if ('visible' in m) {
      panel.visible = m.visible;
      if (m.visible) badge(false);
    }
    else if ('followed' in m) panel.followed?.(m.followed);
    else if (m.offered) offered.add(m.offered);
    // De a uno y en orden: abrir una conversación y escribirle no se pueden cruzar.
    else turn = turn.then(() => m.restart ? restart(panel.room) : receive(panel, m.message)).catch(e => port.postMessage({ problem: e.message }));
  });
  port.onDisconnect.addListener(async () => {
    await turn;
    const { room, tab } = panel;
    room.panels.delete(panel);
    if (panels.get(tab) === panel) panels.delete(tab);
    setTimeout(() => {
      if (tab != null && !panels.has(tab)) {
        offered.delete(tab);
        dismissed.add(tab);
      }
      if (room.panels.size || rooms.get(room.key) !== room) return;
      // Lo que está en curso termina solo, en segundo plano.
      rooms.delete(room.key);
      room.core?.port.disconnect();
    }, GRACE);
  });
});

async function enter(panel) {
  await ready;
  const id = +new URL(panel.port.sender.url).searchParams.get('tab') || null;
  await grouping.get(id);
  const tab = id && await chrome.tabs.get(id).catch(() => null);
  const key = tab ? keyOf(tab) : 'solo';
  let room = rooms.get(key);
  if (!room) rooms.set(key, room = { key, panels: new Set(), chat: chats.get(key) ?? '', entries: null, about: {}, busy: new Set(), open: new Set(), core: null, info: null, looking: null, asker: null });
  Object.assign(panel, { room, tab: id });
  room.panels.add(panel);
  if (id) {
    panels.set(id, panel);
    dismissed.delete(id);
    offered.add(id);
  }
  panel.port.postMessage({ chat: room.chat });
  await refresh(key);
}

function choose(room, chat) {
  room.chat = chat;
  chats.set(room.key, chat);
  remember();
}
const stale = (room, but) => { for (const p of room.panels) if (p !== but) p.port.postMessage({ stale: true }); };

/** Un `!` en el ícono si Kravn espera una respuesta y el usuario está en otra pestaña. */
async function badge(on) {
  const now = await chrome.action.getBadgeText({});
  if (now === (on ? '' : '!')) await chrome.action.setBadgeText({ text: on ? '!' : '' });
}

// ---- Conversación

async function receive(panel, m) {
  const { room, port } = panel;
  if (m.type === 'title') return void (room.about.title = m.text);
  if (m.type === 'save') {
    // Lo que se guarda para todos los chats lo escribe el panel.
    if (m.key !== 'chat') return stale(room, panel);
    if (m.value === room.chat) return;
    choose(room, m.value);
    room.entries = m.value ? [] : null;
    return stale(room, panel);
  }
  if (m.type === 'open_chat') {
    // Dos grupos con la misma conversación la mezclarían.
    if ([...rooms.values()].some(r => r !== room && r.chat === m.chat && r.panels.size)) return void port.postMessage({ elsewhere: true });
    if (m.chat === room.chat && room.entries && room.about.provider) return void port.postMessage({ line: whole(room) });
    room.asker = panel;
  }
  if (m.type === 'send') {
    room.open.add(m.chat);
    if (!m.chat.startsWith(ASIDE)) {
      room.busy.add(m.chat);
      room.asker = null;
      if (m.chat !== room.chat) choose(room, m.chat);
      (room.entries ??= []).push({ kind: 'user', text: m.text, at: Math.floor(Date.now() / 1000), attachments: m.attachments?.filter(a => !a.open) });
      Object.assign(room.about, { provider: m.provider, model: m.model });
      // Así «esta página» es la que está mirando ahora.
      const tab = panel.tab ?? (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0]?.id;
      if (tab) room.looking = { tab, at: Date.now() };
      // Solo el nombre del sitio: el resto de la dirección lo da `browser_read`, con su permiso.
      const { url = '' } = (tab && await chrome.tabs.get(tab).catch(() => null)) || {};
      m.site = /^https?:/.test(url) ? new URL(url).host : null;
    }
  } else if (m.type === 'aside') room.open.add(m.id);
  else if (m.type === 'close') {
    room.open.delete(m.chat);
    room.busy.delete(m.chat);
  } else if (m.type === 'decide' || m.type === 'answer') {
    if (m.chat === room.chat) note(room, { type: 'settled', chat: m.chat, id: m.permission ?? m.question });
  }
  if (ACTS.includes(m.type) && !m.chat?.startsWith(ASIDE)) stale(room, panel);
  const core = room.core ??= start(room);
  const info = await core.started;
  if (!info) return; // Ya se avisó por qué.
  if ('cwd' in m) m.cwd = info.cwd;
  core.port.postMessage({ line: JSON.stringify(m) });
}

/** Anota lo que pasa en la conversación, para mostrarla en el panel de otra pestaña. */
function note(room, event) {
  const last = room.entries?.at(-1)?.event;
  if ((event.type === 'text' || event.type === 'thinking') && last?.type === event.type) last.delta += event.delta;
  else (room.entries ??= []).push({ kind: 'event', event });
}

const whole = room => JSON.stringify({ type: 'history', chat: room.chat, ...room.about, title: room.about.title ?? '', entries: room.entries, running: room.busy.has(room.chat), isolated: false });

function fromCore(room, line) {
  const toAll = () => { for (const p of room.panels) p.port.postMessage({ line }); };
  if (line.includes(`"chat":"${ASIDE}`)) return toAll();
  const e = JSON.parse(line);
  if (e.type === 'history') {
    const asker = room.asker;
    if (!asker && e.chat !== room.chat) return;
    room.asker = null;
    if (e.chat !== room.chat) choose(room, e.chat);
    room.entries = e.entries;
    room.about = { provider: e.provider, model: e.model, title: e.title };
    room.busy[e.running ? 'add' : 'delete'](e.chat);
    if (!asker) return toAll();
    asker.port.postMessage({ line });
    return stale(room, asker);
  }
  if (e.type === 'imported') {
    // En el editor se abre en otra pestaña; acá hay un solo chat por grupo.
    choose(room, e.chat);
    room.entries = null;
    for (const p of room.panels) p.port.postMessage({ reload: true });
    return;
  }
  if ((e.type === 'permission' || e.type === 'question') && ![...room.panels].some(p => p.visible)) badge(true);
  if (e.type === 'started' || e.type === 'asked') room.busy.add(e.chat);
  if (e.type === 'done') {
    room.busy.delete(e.chat);
    badge(false);
  }
  if (e.chat === room.chat && e.type === 'asked') {
    // Lo escribió desde la app o el editor.
    (room.entries ??= []).push({ kind: 'user', text: e.text, at: Math.floor(Date.now() / 1000), attachments: e.attachments });
    Object.assign(room.about, { provider: e.provider, model: e.model });
  } else if (e.chat && e.chat === room.chat && !['suggestion', 'moded'].includes(e.type)) note(room, e);
  toAll();
}

function start(room) {
  const port = chrome.runtime.connectNative(HOST);
  const self = { port, buffer: '' };
  let tell;
  self.started = new Promise(r => { tell = r; });
  port.onMessage.addListener(m => {
    if (m.core) {
      if (room.core === self) room.info = m;
      tell(m);
    } else if (m.missing) self.reason = 'noCore';
    else if (m.more) self.buffer += m.more;
    else if (m.line !== undefined) {
      const line = self.buffer + m.line;
      self.buffer = '';
      if (room.core === self) fromCore(room, line);
    }
  });
  port.onDisconnect.addListener(() => {
    const failed = chrome.runtime.lastError?.message;
    tell(null);
    if (room.core !== self) return;
    room.core = room.info = null;
    // Sin el programa instalado, el navegador lo dice con este error.
    if (/not found|forbidden/i.test(failed ?? '')) self.reason = 'disconnected';
    for (const p of room.panels) p.port.postMessage({ failed: self.reason ?? 'closed' });
    for (const chat of room.open) fromCore(room, JSON.stringify({ type: 'done', chat }));
    room.open.clear();
    room.busy.clear();
  });
  port.postMessage({ hello: 'chat' });
  return self;
}

function restart(room) {
  if (!room.core || room.busy.size) return;
  const { port } = room.core;
  room.core = room.info = null;
  for (const chat of room.open) port.postMessage({ line: JSON.stringify({ type: 'close', chat }) });
  room.open.clear();
  port.disconnect();
}
