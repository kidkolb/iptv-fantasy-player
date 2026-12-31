import { onTv, type Key, type TypeRequest } from './native.ts';

// Moves around the app with a remote. Works on the page as it is, so the pages need no TV versions.

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), summary';
const SKIP = '.fantasy-popups, .posters .star, [hidden]';
/** Where to begin on a new page, best first. */
const START = ['[role="alert"] button', '.board [tabindex="0"]', '.channels [aria-current]', '.channels li a', '.posters a', 'main form input[name]', '.episodes button', 'main .actions .primary', 'main a, main button, main input', '.top a'];
const NEARBY = 150; // Lists can hold thousands of rows; only these many either way are always measured.

/** Entries of a long list. */
const ENTRY = '.channels li, .category-list button, .manage-list li';
/** What has taken the place of an entry that was hidden. */
function successor(): Element | null {
  if (!spot || spot.path !== location.pathname) return null;
  const e = document.elementFromPoint(spot.x, spot.y)?.closest(ENTRY);
  return e ? (e.matches(FOCUSABLE) ? e : e.querySelector(FOCUSABLE)) : null;
}

type Handler = (key: Key) => boolean;
let handler: Handler | null = null;
/** Lets the player take the keys first. Return true when a key is used up. */
export function takeKeys(h: Handler) {
  handler = h;
  return () => { if (handler === h) handler = null; };
}

const lastOn = new Map<string, string>(); // The link used last on each page, to return to it.
const scope = () => document.querySelector('.tv-menu') ?? document.querySelector('.context-menu') ?? document.querySelector('.tv-player') ?? document.getElementById('root')!;
const visible = (e: Element) => {
  const r = e.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
};
const current = () => (document.activeElement instanceof HTMLElement && document.activeElement !== document.body && scope().contains(document.activeElement)
  ? document.activeElement : null);

const isText = (e: Element | null): e is HTMLInputElement => e instanceof HTMLInputElement && !['checkbox', 'radio', 'range'].includes(e.type);
let latest: HTMLElement | null = null; // Where the focus was last put.
let spot: { x: number; y: number; path: string } | null = null; // And where that was on screen.

export function focusOn(e: Element | null | undefined) {
  if (!(e instanceof HTMLElement)) return;
  latest = e;
  if (isText(e)) { // The page itself never opens the keyboard: see TextBox.java.
    e.dataset.keys ??= e.inputMode;
    e.inputMode = 'none';
  }
  e.focus({ preventScroll: true });
  if (!e.closest('.top')) e.scrollIntoView({ block: 'center', inline: 'nearest' });
  if (e.closest('.context-menu, .tv-menu')) return; // Those close again, and it is the place behind them that counts.
  const r = e.closest(ENTRY)?.getBoundingClientRect();
  spot = r ? { x: r.left + r.width / 2, y: r.top + r.height / 2, path: location.pathname } : null;
}

/** The menu is only a fallback for a key press: on its own it would win while a page is still loading. */
function start(menu = true) {
  const root = scope();
  if (root.matches('.tv-player')) return;
  const last = lastOn.get(location.pathname);
  const back = last && [...root.querySelectorAll('main a[href]')].find((a) => a.getAttribute('href') === last);
  focusOn(back || START.filter((s) => menu || s !== '.top a').map((s) => [...root.querySelectorAll(s)].find((e) => !e.closest(SKIP) && visible(e))).find(Boolean));
}

const across = (key: Key) => key === 'left' || key === 'right';

/** How far `b` lies beyond `a` in the direction, and how far off to the side. Null when it does not. */
function reach(a: DOMRect, b: DOMRect, key: Key) {
  const [from, to] = key === 'down' ? [a.bottom, b.top] : key === 'up' ? [-a.top, -b.bottom] : key === 'right' ? [a.right, b.left] : [-a.left, -b.right];
  const gap = to - from;
  if (gap < -4) return null;
  const side = across(key)
    ? Math.max(0, b.top - a.bottom, a.top - b.bottom)
    : Math.max(0, b.left - a.right, a.left - b.right);
  const center = across(key) ? Math.abs(a.top + a.bottom - b.top - b.bottom) / 2 : Math.abs(a.left - b.left);
  return { gap, side, score: across(key) ? gap + side * 3 + center * 0.2 : gap * 10 + side + center * 0.2 };
}

/** What holds all the parts of the long list that this is in. */
const whole = (e: Element) => e.closest('[data-rows]')?.parentElement;

/** The best place to go from here in the direction, out of those given. */
function nearest(from: Element, all: Element[], key: Key): { best: Element | null; bestRect: DOMRect | null } {
  const at = all.indexOf(from);
  const a = from.getBoundingClientRect();
  const group = from.closest('ul, ol, nav, .actions');
  let best: Element | null = null;
  let bestScore = Infinity;
  let bestRect: DOMRect | null = null;
  all.forEach((e, i) => {
    if (e === from) return;
    const entry = Math.abs(i - at) > NEARBY && e.closest('li, .category-list');
    if (entry) { // Too many to measure, except what is on screen beside this.
      if (!across(key)) return;
      const r = entry.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) return;
    }
    const b = e.getBoundingClientRect();
    if (!b.width || !b.height) return;
    const r = reach(a, b, key);
    if (!r || !visible(e)) return;
    if (!across(key) && e.closest('.category-list') && !from.closest('.category-list')) return; // Its own column.
    if (!across(key) && from.closest('.category-list') && !e.closest('.category-list, .top')) return;
    if (!across(key) && Boolean(from.closest('.board')) !== Boolean(e.closest('.board')) && !e.closest('.top')) return; // Beside each other.
    if (across(key) && Boolean(from.closest('.top')) !== Boolean(e.closest('.top'))) return; // The menu is a row of its own.
    if (across(key) && r.side > 0 && from.closest('li, .category-list')) {
      // Sideways out of a list goes to the next column, whatever its scroll position.
      if (e.closest('li, .category-list') === null || e.closest('ul, ol, nav') === group || (whole(from) && whole(e) === whole(from))) return;
    }
    let score = r.score;
    if (group?.contains(e)) score -= across(key) ? 0 : 100_000; // Keep to the list while it lasts.
    if (score < bestScore) { best = e; bestScore = score; bestRect = b; }
  });
  return { best, bestRect };
}

// A long list is in several parts, one after another.
const PART = '[data-rows]';
const before = (e: Element) => {
  const b = e.previousElementSibling ?? (e.parentElement!.matches(PART) ? e.parentElement!.previousElementSibling : null);
  return b?.matches(PART) ? b.lastElementChild : b?.matches(FOCUSABLE) || b?.matches('li') ? b : null;
};
const after = (e: Element) => {
  const a = e.nextElementSibling ?? (e.parentElement!.matches(PART) ? e.parentElement!.nextElementSibling : null);
  return a?.matches(PART) ? a.firstElementChild : a?.matches(FOCUSABLE) || a?.matches('li') ? a : null;
};

/** Several entries on at once, as far as they are drawn. False when there is nowhere to go. */
function hop(key: 'up' | 'down', n: number): boolean {
  const from = current()?.closest(ENTRY);
  let to = from;
  for (let i = 0; to && i < n; i++) { const next = (key === 'down' ? after : before)(to); if (!next) break; to = next; }
  if (!to || to === from) return false;
  focusOn(to.matches(FOCUSABLE) ? to : to.querySelector(FOCUSABLE));
  return true;
}

/** The entries around this one in its own list. Nearly every press ends here, however long the list. */
function neighbours(from: Element): Element[] {
  const entry = from.closest('.channels li, .posters li, .category-list button, .manage-list li, .tv-menu button');
  if (!entry) return [];
  const found = [entry], far = entry.closest('.posters') ? 8 : 1; // More than a row of posters.
  for (let e = before(entry), n = 0; e && n < far; e = before(e), n++) found.unshift(e);
  for (let e = after(entry), n = 0; e && n < far; e = after(e), n++) found.push(e);
  return found.flatMap((e) => (e.matches(FOCUSABLE) ? e : [...e.querySelectorAll(FOCUSABLE)]));
}

function move(key: Key) {
  const from = current();
  if (!from || (key === 'down' && from.closest('.top'))) return start();
  if (key === 'up' && from.closest('.top')) return; // Nothing is above it but rows that have scrolled away.
  const near = nearest(from, neighbours(from), key).best;
  if (near) return focusOn(near);
  const { best, bestRect } = nearest(from, [...scope().querySelectorAll(FOCUSABLE)].filter((e) => !e.closest(SKIP)), key);
  const group = from.closest('ul, ol, nav, .actions');
  const H = innerHeight;
  if (!across(key) && !from.closest('.channels, .category-list, .top')) {
    // Long text between two buttons: scroll through it first.
    const far = bestRect === null || (key === 'down' ? bestRect.top > H * 1.2 : bestRect.bottom < -H * 0.2);
    const page = document.scrollingElement!;
    const room = key === 'down' ? page.scrollTop + H < page.scrollHeight - 2 : page.scrollTop > 2;
    if (far && room) return window.scrollBy({ top: (key === 'down' ? 1 : -1) * H * 0.6 });
  }
  let target = best;
  const list = target?.closest('.category-list');
  if (list && list !== group) target = list.querySelector('[aria-pressed="true"]') ?? target;
  if (target?.closest('.top') && !from.closest('.top')) target = document.querySelector('.top .active') ?? target;
  focusOn(target);
}

/** React listens for the event, not the property. */
function setValue(e: HTMLInputElement | HTMLSelectElement, value: string) {
  const proto = e instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(e, value);
  e.dispatchEvent(new Event(e instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
}

/** The built-in drop-down needs a pointer, so choices are shown as a list. */
function openMenu(select: HTMLSelectElement) {
  const menu = document.createElement('div');
  menu.className = 'tv-menu';
  menu.setAttribute('role', 'dialog');
  const box = document.createElement('div');
  menu.append(box);
  for (const o of select.options) {
    if (o.disabled) continue;
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = o.textContent;
    b.setAttribute('aria-pressed', String(o.selected));
    b.onclick = () => { closeMenu(); setValue(select, o.value); };
    box.append(b);
  }
  const closeMenu = () => { menu.remove(); focusOn(select); };
  menu.addEventListener('close', closeMenu);
  document.body.append(menu);
  focusOn(box.querySelector('[aria-pressed="true"]') ?? box.querySelector('button'));
}

/** A message with an OK button. */
export function say(text: string) {
  const before = current();
  document.querySelector('.tv-menu')?.dispatchEvent(new Event('close'));
  const menu = document.createElement('div');
  menu.className = 'tv-menu';
  menu.setAttribute('role', 'alertdialog');
  const box = document.createElement('div');
  const p = document.createElement('p');
  p.textContent = text;
  const ok = document.createElement('button');
  ok.type = 'button';
  ok.textContent = 'OK';
  box.append(p, ok);
  menu.append(box);
  const close = () => { menu.remove(); focusOn(before); };
  ok.onclick = close;
  menu.addEventListener('close', close);
  document.body.append(menu);
  focusOn(ok);
}

let typing: HTMLInputElement | null = null;
function typeInto(e: HTMLInputElement) {
  const keys = e.dataset.keys;
  const kind = e.type === 'password' ? 'password' : keys === 'url' ? 'url' : keys === 'numeric' ? 'number' : e.autocapitalize === 'none' ? 'exact' : 'text';
  const label = e.getAttribute('aria-label') ?? e.labels?.[0]?.firstChild?.textContent ?? e.placeholder;
  typing = e;
  window.Tv.type(JSON.stringify({ label: label.trim(), value: e.value, max: Math.max(0, e.maxLength), kind } satisfies TypeRequest));
}

function press() {
  const e = current();
  if (!e) return start();
  if (e instanceof HTMLSelectElement) return openMenu(e);
  if (isText(e)) return typeInto(e);
  if (e instanceof HTMLAnchorElement) lastOn.set(location.pathname, e.getAttribute('href')!);
  e.click();
}

function back() {
  const menu = document.querySelector('.tv-menu');
  if (menu) return void menu.dispatchEvent(new Event('close'));
  if (document.querySelector('.context-menu')) return void current()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  const top = /^\/(a\/[^/]+\/(live|movies|series)|settings|chess|fantasy)?\/?$/.test(location.pathname);
  if (!top) return history.back();
  if (current()?.closest('.top')) return window.Tv.exit();
  focusOn(document.querySelector('.top .active') ?? document.querySelector('.top a'));
  if (!current()?.closest('.top')) window.Tv.exit(); // No menu yet, on the first screen.
}

const KEYS: Partial<Record<Key, string>> = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', ok: 'Enter', back: 'Escape' };
/** The chess board has keys of its own. Whether it used this one. */
function onBoard(key: Key): boolean {
  const square = current();
  if (!KEYS[key] || !square?.closest('.board') || document.querySelector('.tv-menu')) return false;
  const used = !square.dispatchEvent(new KeyboardEvent('keydown', { key: KEYS[key], bubbles: true, cancelable: true }));
  if (used) latest = current() ?? latest;
  return used;
}

/** Call when something other than a press decides which link was used last. */
export const remember = (href: string) => { latest = null; lastOn.set(location.pathname, href); };

export function startRemote() {
  let drawing = false, held = 0;
  onTv((e) => {
    if (e.type === 'text') {
      const box = typing;
      typing = null;
      if (!box?.isConnected) return;
      if (box.value !== e.value) setValue(box, e.value);
      return focusOn(box);
    }
    if (e.type !== 'key') return;
    const { key } = e;
    // A button held down repeats faster than some TVs draw. What cannot be shown is left out, or it would run on after.
    if (e.repeat && drawing) return;
    if (!drawing) { drawing = true; requestAnimationFrame(() => { drawing = false; }); }
    dispatchEvent(new Event('remote'));
    if (!document.querySelector('.tv-menu') && handler?.(key)) return;
    if (onBoard(key)) return;
    const slider = current();
    if (across(key) && slider instanceof HTMLInputElement && slider.type === 'range') {
      const next = Number(slider.value) + (key === 'right' ? 10 : -10);
      return setValue(slider, String(Math.min(Number(slider.max), Math.max(Number(slider.min), next))));
    }
    // The longer a button is held, the faster it goes. The skip buttons go ten at a time.
    held = e.repeat ? held + 1 : 0;
    if ((key === 'up' || key === 'down') && held > 8 && hop(key, held > 24 ? 8 : 3)) return;
    if (key === 'forward' || key === 'channeldown') return void hop('down', 10);
    if (key === 'rewind' || key === 'channelup') return void hop('up', 10);
    if (key === 'menu') return void current()?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    if (key === 'up' || key === 'down' || across(key)) move(key);
    else if (key === 'ok') press();
    else if (key === 'back') back();
  });
  // New pages and lists arrive without focus.
  setInterval(() => {
    if (current() || document.querySelector('.tv-player') || document.querySelector('.notice .spinner')) return;
    // A button that is busy loses the focus. Wait for it, instead of jumping elsewhere.
    if (latest?.isConnected && scope().contains(latest) && visible(latest)) {
      if (!latest.matches(':disabled')) focusOn(latest);
    } else if (latest && !latest.isConnected && successor()) focusOn(successor());
    else start(false);
  }, 250);
}
export { move, press };
