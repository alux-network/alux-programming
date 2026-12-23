// The reader's addresses and stored preferences (web/magic/prefs.ts), without a browser.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { languages } from '../languages.ts';
import { chooseWorld, loadPrefs, parseUrl, worldUrl } from '../magic/prefs.ts';

function store(value: unknown) {
  const items = new Map([['alux-reader', JSON.stringify(value)]]);
  globalThis.localStorage = { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, text: string) => { items.set(key, text); } } as Storage;
}
const native = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: undefined });
afterEach(() => { if (native) Object.defineProperty(globalThis, 'localStorage', { ...native, configurable: true }); });

test('every page address reads back as its world, edition and page', () => {
  for (const world of ['magic', 'real'] as const) {
    for (const { code: lang } of languages) {
      for (const page of ['index.html', 'rust-dd/laws.html']) assert.deepEqual(parseUrl(worldUrl(world, lang, page)), { world, lang, page });
    }
  }
  assert.deepEqual(parseUrl('/'), { world: 'real', lang: 'en', page: 'index.html' });
  assert.deepEqual(parseUrl('/zh/'), { world: 'real', lang: 'zh', page: 'index.html' });
  assert.deepEqual(parseUrl('/magic/zh/'), { world: 'magic', lang: 'zh', page: '' });
  assert.equal(parseUrl('/magic/xx/index.html').lang, undefined, 'an unknown edition is not guessed');
});

test('choosing a world opens it with its own music', () => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: undefined });
  // Entering the real world used to store music off, which must not silence the magic world.
  store({ world: 'real', music: false, bookmarks: [] });
  chooseWorld(loadPrefs(), 'magic');
  assert.deepEqual([loadPrefs().world, loadPrefs().music], ['magic', true]);
  chooseWorld(loadPrefs(), 'real');
  assert.deepEqual([loadPrefs().world, loadPrefs().music], ['real', false]);
});

test('a page is bookmarked once, whatever was stored', () => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: undefined });
  const home = { page: 'index.html', title: 'ALUX programming' }, laws = { page: 'rust-dd/laws.html', title: 'Laws' };
  store({ bookmarks: [home, laws, { ...home, title: 'English' }, null, { page: 1 }] });
  assert.deepEqual(loadPrefs().bookmarks, [home, laws]);
});
