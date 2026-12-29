export const HOST = 'com.addlayer.kravn_browser';
export const $ = id => document.getElementById(id);
export const say = (key, ...values) => chrome.i18n.getMessage(key, values);
export function translate() {
  document.documentElement.lang = chrome.i18n.getUILanguage();
  for (const el of document.querySelectorAll('[data-text]')) el.textContent = say(el.dataset.text);
}
