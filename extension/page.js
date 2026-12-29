// Funciones que corren adentro de la página, en un espacio aparte que la página no ve ni puede cambiar.
// Cada una se manda como texto: no pueden usar nada de afuera de su propio cuerpo.

/** El texto de la página, con una referencia en cada elemento que se puede usar. */
export function snapshot() {
  const refs = (globalThis.__kravn ??= { byId: new Map(), ids: new WeakMap(), next: 1 });
  const USABLE = 'a[href],button,input,select,textarea,summary,[contenteditable=""],[contenteditable=true],[onclick],[tabindex]:not([tabindex="-1"]),'
    + ['button', 'link', 'checkbox', 'radio', 'switch', 'tab', 'menuitem', 'option', 'combobox', 'textbox', 'slider', 'treeitem'].map(r => `[role=${r}]`).join();
  // Estos se nombran enteros; en los demás se sigue mirando adentro.
  const WHOLE = /^(a|button|input|select|textarea|summary)$|^(button|link|checkbox|radio|switch|tab|menuitem|option|textbox)$/;
  const CAPTCHA = /recaptcha|hcaptcha|challenges\.cloudflare|arkoselabs|captcha/i;
  const lines = [''];
  const flat = (t, max = 150) => { t = (t ?? '').replace(/\s+/g, ' ').trim(); return t.length > max ? t.slice(0, max) + '…' : t; };
  const add = t => { lines[lines.length - 1] += t; };
  const line = () => { if (lines.at(-1).trim()) lines.push(''); };
  const refOf = el => {
    let id = refs.ids.get(el);
    if (!id) { id = 'e' + refs.next++; refs.ids.set(el, id); refs.byId.set(id, new WeakRef(el)); }
    return id;
  };
  const nameOf = el => {
    const by = (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).map(i => i && el.getRootNode().getElementById?.(i)?.textContent).filter(Boolean).join(' ');
    const isField = /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName);
    return flat(by || el.getAttribute('aria-label') || (isField ? el.labels?.[0]?.innerText : el.innerText) || el.getAttribute('placeholder')
      || el.querySelector?.('img[alt]')?.alt || el.querySelector?.('svg title')?.textContent || el.alt || el.title
      || (/^(submit|button|reset)$/.test(el.type) ? el.value : '') || el.getAttribute('name'));
  };
  const secret = el => el.type === 'password' || /^(cc-|one-time-code|current-password|new-password)/.test(el.autocomplete ?? '');
  const describe = (el, role) => {
    const tag = el.tagName.toLowerCase();
    const type = el.type;
    let kind = role || { a: 'enlace', button: 'botón', select: 'lista', textarea: 'campo', summary: 'desplegable' }[tag] || 'elemento';
    let more = '';
    if (tag === 'input') {
      if (/^(submit|button|reset|image)$/.test(type)) kind = 'botón';
      else if (/^(checkbox|radio)$/.test(type)) { kind = type === 'radio' ? 'opción' : 'casilla'; more = el.checked ? ' (marcada)' : ' (sin marcar)'; }
      else { kind = type === 'text' ? 'campo' : `campo ${type}`; more = secret(el) ? ' (privado: lo completa el usuario)' : ` = "${flat(el.value)}"`; }
    } else if (tag === 'textarea') more = secret(el) ? ' (privado)' : ` = "${flat(el.value, 500)}"`;
    else if (tag === 'select') {
      const all = [...el.options].map(o => flat(o.label, 60));
      more = ` = "${flat([...el.selectedOptions].map(o => o.label).join(', '))}" opciones: ${all.slice(0, 30).join(' | ')}${all.length > 30 ? ' | …' : ''}`;
    } else if (tag === 'a') {
      const href = el.getAttribute('href') ?? '';
      if (href && !/^(#|javascript:)/i.test(href)) more = ` → ${flat(href, 120)}`;
    }
    for (const [k, on, off] of [['aria-checked', 'marcado', 'sin marcar'], ['aria-expanded', 'abierto', 'cerrado'], ['aria-selected', 'elegido', '']]) {
      const v = el.getAttribute(k);
      if (v === 'true') more += ` (${on})`; else if (v === 'false' && off) more += ` (${off})`;
    }
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') more += ' (deshabilitado)';
    return `[${refOf(el)}] ${kind} "${nameOf(el)}"${more}`;
  };
  const kids = el => {
    if (el.shadowRoot) return el.shadowRoot.childNodes;
    if (el.tagName === 'SLOT') { const a = el.assignedNodes(); if (a.length) return a; }
    return el.childNodes;
  };
  const walk = (node, shown) => {
    if (node.nodeType === 3) {
      if (shown && node.data.trim()) add(node.data.replace(/\s+/g, ' '));
      else if (shown && node.data && !lines.at(-1).endsWith(' ')) add(' ');
      return;
    }
    if (node.nodeType !== 1 || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|HEAD)$/.test(node.tagName)) return;
    const el = node;
    const css = el.ownerDocument.defaultView?.getComputedStyle(el);
    if (!css || css.display === 'none') return;
    shown = css.visibility === 'visible';
    const block = !/^(inline|contents)/.test(css.display);
    if (block) line();
    const tag = el.tagName.toLowerCase();
    if (/^(iframe|frame)$/.test(tag)) {
      let inner = null;
      try { inner = el.contentDocument?.body; } catch {}
      line();
      if (inner) walk(inner, true);
      else if (shown && el.getClientRects().length) {
        add(CAPTCHA.test(el.src) ? '(Acá hay un captcha: lo resuelve el usuario)' : `(Acá hay un marco de ${flat(el.src, 80) || 'otro sitio'} que no se puede leer)`);
      }
      line();
      return;
    }
    if (shown && el.matches(USABLE)) {
      const role = el.getAttribute('role');
      if (el.isContentEditable || WHOLE.test(tag) || WHOLE.test(role ?? '')) {
        add(` ${el.isContentEditable && !role ? `[${refOf(el)}] campo "${flat(el.getAttribute('aria-label'))}" = "${flat(el.innerText, 500)}"` : describe(el, WHOLE.test(tag) ? null : role)} `);
        if (block) line();
        return;
      }
      add(`[${refOf(el)}] `);
    }
    if (shown && /^h[1-6]$/.test(tag)) add('#'.repeat(+tag[1]) + ' ');
    if (shown && tag === 'li') add('- ');
    if (shown && tag === 'img' && el.alt) add(` (imagen: ${flat(el.alt)}) `);
    if (tag === 'br') line();
    for (const k of kids(el)) walk(k, shown);
    if (tag === 'td' || tag === 'th') add(' | ');
    if (block && tag !== 'td' && tag !== 'th') line();
  };
  if (document.body) walk(document.body, true);
  for (const [id, el] of refs.byId) if (!el.deref()?.isConnected) refs.byId.delete(id);
  return { origin: location.origin, url: location.href, title: document.title, text: lines.map(l => l.replace(/ {2,}/g, ' ').trim()).filter(Boolean).join('\n') };
}

/** Lleva un elemento a la vista y dice dónde está. Con x e y, dice qué hay en ese lugar. */
export function locate({ ref, x, y }) {
  const CAPTCHA = /recaptcha|hcaptcha|challenges\.cloudflare|arkoselabs|captcha/i;
  const deep = (root, x, y) => {
    let el = root.elementFromPoint(x, y);
    while (el?.shadowRoot) {
      const inner = el.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === el) break;
      el = inner;
    }
    return el;
  };
  const inside = (el, box) => { for (let n = el; n; n = n.parentNode ?? n.host) if (n === box) return true; return false; };
  const label = el => {
    const t = (el.getAttribute('aria-label') || (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) ? el.labels?.[0]?.innerText || el.placeholder || el.name : el.innerText) || '').replace(/\s+/g, ' ').trim();
    return `${el.tagName.toLowerCase()}${t ? ` "${t.slice(0, 80)}"` : ''}`;
  };
  const about = (el, x, y) => ({ x, y, origin: location.origin, label: label(el), file: el.type === 'file', captcha: /^I?FRAME$/.test(el.tagName) && CAPTCHA.test(el.src) });
  if (!ref) {
    let el = deep(document, x, y);
    if (!el) return { error: 'Esa posición está fuera de lo que se ve' };
    let [dx, dy] = [x, y];
    for (let doc; /^I?FRAME$/.test(el.tagName) && (doc = (() => { try { return el.contentDocument; } catch { return null; } })());) {
      const r = el.getBoundingClientRect();
      [dx, dy] = [dx - r.x - el.clientLeft, dy - r.y - el.clientTop];
      const inner = deep(doc, dx, dy);
      if (!inner) break;
      el = inner;
    }
    return about(el, x, y);
  }
  const el = globalThis.__kravn?.byId.get(ref)?.deref();
  if (!el?.isConnected) return { error: `${ref} ya no está en la página. Volvé a leerla` };
  if (el.disabled) return { error: `${label(el)} está deshabilitado` };
  el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
  const box = e => [...e.getClientRects()].find(r => r.width > 1 && r.height > 1);
  // Las casillas dibujadas a mano esconden la verdadera: se usa su etiqueta.
  const target = box(el) ? el : el.labels?.[0] ?? el;
  const r = box(target);
  if (!r) return { error: `${label(el)} no se ve` };
  let [cx, cy] = [r.x + r.width / 2, r.y + r.height / 2];
  const hit = deep(el.ownerDocument, cx, cy);
  if (!hit) return { error: `${label(el)} quedó fuera de la vista` };
  const same = inside(hit, target) || inside(target, hit) || [...(el.labels ?? [])].some(l => inside(hit, l)) || hit.closest?.('label')?.control === el;
  if (!same) return { error: `A ${label(el)} lo tapa ${label(hit)}` };
  for (let w = el.ownerDocument.defaultView; w !== window && w?.frameElement; w = w.parent) {
    const f = w.frameElement.getBoundingClientRect();
    cx += f.x + w.frameElement.clientLeft;
    cy += f.y + w.frameElement.clientTop;
  }
  return about(el, cx, cy);
}

/** Deja un campo listo para escribir. Si es una lista o una fecha, le pone el valor directamente. */
export function fill({ ref, text }) {
  const el = globalThis.__kravn?.byId.get(ref)?.deref();
  if (!el?.isConnected) return { error: `${ref} ya no está en la página. Volvé a leerla` };
  if (el.type === 'password' || /^(cc-|one-time-code|current-password|new-password)/.test(el.autocomplete ?? '')) return { error: 'Ese dato es privado: pedile al usuario que lo escriba en el navegador y que te avise' };
  if (el.disabled || el.readOnly) return { error: 'Ese campo no se puede cambiar' };
  const origin = location.origin;
  const changed = () => { for (const e of ['input', 'change']) el.dispatchEvent(new Event(e, { bubbles: true, composed: true })); };
  if (el.tagName === 'SELECT') {
    const want = text.trim().toLowerCase();
    const all = [...el.options];
    const o = all.find(o => o.label.trim().toLowerCase() === want) ?? all.find(o => o.value.toLowerCase() === want);
    if (!o) return { error: `No está la opción "${text}". Hay: ${all.slice(0, 50).map(o => o.label.trim()).join(' | ')}` };
    el.focus();
    el.value = o.value;
    changed();
    return { origin, done: true };
  }
  if (el.tagName === 'INPUT' && /^(checkbox|radio|file|submit|button|reset|image)$/.test(el.type)) return { error: 'Ahí no se escribe. Usá browser_click' };
  if (el.tagName === 'INPUT' && /^(date|time|datetime-local|month|week|color|range)$/.test(el.type)) {
    el.focus();
    el.value = text;
    if (el.value !== text) return { error: `El campo no aceptó "${text}". Formato para ${el.type}: el de HTML, por ejemplo 2026-01-31 o 14:30` };
    changed();
    return { origin, done: true };
  }
  if (!el.isContentEditable && !/^(INPUT|TEXTAREA)$/.test(el.tagName)) return { error: 'Ese elemento no es un campo' };
  el.scrollIntoView({ block: 'center', behavior: 'instant' });
  el.focus();
  if (el.isContentEditable) el.ownerDocument.getSelection().selectAllChildren(el);
  else el.select();
  return { origin, empty: !(el.value ?? el.textContent) };
}

/** Si lo que se apriete ahora va a parar a un campo privado. */
export function focused() {
  let el = document.activeElement;
  for (;;) {
    let inner = el?.shadowRoot?.activeElement;
    try { inner ??= el?.contentDocument?.activeElement; } catch {}
    if (!inner) break;
    el = inner;
  }
  return { origin: location.origin, secret: el?.type === 'password' || /^(cc-|one-time-code|current-password|new-password)/.test(el?.autocomplete ?? '') };
}

export function has({ text }) {
  return (document.body?.innerText ?? '').toLowerCase().includes(text.toLowerCase());
}

export function view() {
  const v = visualViewport;
  return { x: v.pageLeft, y: v.pageTop, width: v.width, height: v.height, ratio: devicePixelRatio };
}
