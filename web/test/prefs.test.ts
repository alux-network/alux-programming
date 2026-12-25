// The reader's addresses and stored preferences (web/magic/prefs.ts), without a browser.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { languages } from '../languages.ts';
import type { Bookmark } from '../magic/prefs.ts';
import { adoptBookmarks, bookmarksOf, chooseWorld, editionBookmarks, loadPrefs, parseUrl, worldUrl } from '../magic/prefs.ts';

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
  assert.deepEqual(parseUrl('/zh/'), { world: 'real', lang: 'zh', page: 'index.html' });
  assert.deepEqual(parseUrl('/magic/zh/'), { world: 'magic', lang: 'zh', page: '' });
  for (const outside of ['/', '/magic/', '/xx/index.html', '/magic/xx/index.html', '/rust-dd/laws.html']) {
    assert.equal(parseUrl(outside).lang, undefined, outside + ' names no edition, and none is guessed');
  }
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

type Normalize = (value: unknown) => Bookmark[];
const [first, second] = [languages[0].code, languages[1].code];

/** Returns the problems of a bookmark normalizer: bookmarks mean a set of (edition, page), so its
 * result keeps one well-formed entry per edition and page, in stored order, and is idempotent. */
function bookmarkLaws(normalize: Normalize): string[] {
  const a = { lang: first, page: 'a.html', title: 'A' }, b = { lang: second, page: 'a.html', title: 'B' };
  const result = normalize([a, null, { page: 1 }, { lang: 'xx', page: 'c.html', title: 'C' }, b, { ...a, title: 'A again' }]);
  const problems: string[] = [];
  if (new Set(result.map((m) => m.lang + ':' + m.page)).size !== result.length) problems.push('a page is bookmarked twice in an edition');
  if (JSON.stringify(result) !== JSON.stringify([a, b])) problems.push('not the first well-formed bookmark of each edition and page');
  if (JSON.stringify(normalize(result)) !== JSON.stringify(result)) problems.push('not idempotent');
  if (normalize('x').length) problems.push('a non-list yields bookmarks');
  return problems;
}

test('stored bookmarks mean one bookmark per edition and page', () => {
  assert.deepEqual(bookmarkLaws(bookmarksOf), []);
});

test('the bookmark law rejects a normalizer that keeps duplicates', () => {
  const wellFormedOnly: Normalize = (value) => (Array.isArray(value) ? value : []).filter(
    (m): m is Bookmark => !!m && typeof m.page === 'string' && typeof m.title === 'string' && languages.some((l) => l.code === m.lang));
  assert.ok(bookmarkLaws(wellFormedOnly).includes('a page is bookmarked twice in an edition'));
});

test('each edition lists only its own bookmarks', () => {
  const stored = [{ lang: first, page: 'a.html', title: 'A' }, { lang: second, page: 'a.html', title: 'B' }];
  for (const lang of [first, second]) assert.deepEqual(editionBookmarks(stored, lang).map((b) => b.lang), [lang]);
  // Counterexample: matching by page alone shows another edition's bookmark too.
  assert.equal(stored.filter((b) => b.page === 'a.html').length, 2);
});

test('bookmarks without an edition are adopted by the edition shown, once per page', () => {
  const legacy = [{ page: 'a.html', title: 'A' }, { page: 'a.html', title: 'A twice' }, { lang: second, page: 'a.html', title: 'B' }];
  assert.deepEqual(adoptBookmarks(legacy, first), [{ lang: first, page: 'a.html', title: 'A' }, { lang: second, page: 'a.html', title: 'B' }]);
});
