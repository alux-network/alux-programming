// Laws of the stored reader preferences (web/magic/prefs.ts), checked without a browser.
import assert from 'node:assert/strict';
import test from 'node:test';
import { languages } from '../languages.ts';
import type { Bookmark } from '../magic/prefs.ts';
import { adoptBookmarks, bookmarksOf, editionBookmarks } from '../magic/prefs.ts';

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
