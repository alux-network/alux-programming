// The built site (`npm run build`) against the site expected from mdBook, and the verifier against
// deliberately broken copies of it.
//
// Needs a built site: run `npm run build` first. Every check in verifySite has a negative test
// here, so a verifier that silently stops checking fails.
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { languages } from '../languages.ts';
import type { Edition } from './site.ts';
import { expectedSite, verifySite } from './site.ts';

const site = 'book/html';
const editions = await expectedSite();
const english = editions.find((e) => e.lang === 'en')!;

test('the built site matches the book in every edition', () => {
  assert.deepEqual(verifySite(site, editions), []);
});

test('every edition has the canonical chapters and parts', () => {
  for (const edition of editions) {
    assert.deepEqual(edition.pages.map((p) => p.file), english.pages.map((p) => p.file), edition.lang);
    assert.equal(edition.parts.length, english.parts.length, edition.lang);
  }
});

describe('the verifier reports', () => {
  // A copy of the English edition alone, broken in one way per test.
  const others = new Set<string>(languages.map((l) => l.code).filter((c) => c !== 'en'));
  const copies: string[] = [];
  const copy = () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'alux-site-'));
    cpSync(site, dir, { recursive: true, filter: (src) => !others.has(path.relative(site, src).split(path.sep)[0]!) });
    copies.push(dir);
    return dir;
  };
  const chapter = english.pages[2]!.file;
  const verify = (dir: string, edition: Edition = english) => verifySite(dir, [edition]);
  after(() => copies.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

  test('nothing for an intact copy', () => {
    assert.deepEqual(verify(copy()), []);
  });
  test('a wrong HTML language', () => {
    const dir = copy();
    const file = path.join(dir, 'en', chapter);
    writeFileSync(file, readFileSync(file, 'utf8').replace('<html lang="en"', '<html lang="zh"'));
    assert.ok(verify(dir).includes(`en/${chapter}: lang is zh, expected en`));
  });
  test('a wrong HTML direction', () => {
    const dir = copy();
    const file = path.join(dir, 'en', chapter);
    writeFileSync(file, readFileSync(file, 'utf8').replace('dir="ltr"', 'dir="rtl"'));
    assert.ok(verify(dir).includes(`en/${chapter}: dir is rtl`));
  });
  test('a missing edition', () => {
    const dir = copy();
    const arabic = editions.find((edition) => edition.lang === 'ar')!;
    cpSync(path.join(site, 'ar'), path.join(dir, 'ar'), { recursive: true });
    assert.deepEqual(verify(dir, arabic), [], 'edition is valid before removal');
    rmSync(path.join(dir, 'ar'), { recursive: true });
    assert.deepEqual(verify(dir, arabic), ['ar: edition is missing']);
  });
  test('a removed chapter page', () => {
    const dir = copy();
    rmSync(path.join(dir, 'en', chapter));
    assert.ok(verify(dir).includes(`en: missing page ${chapter}`));
  });
  test('an unexpected page', () => {
    const dir = copy();
    writeFileSync(path.join(dir, 'en', 'stray.html'), '<html></html>');
    assert.ok(verify(dir).includes('en: unexpected page stray.html'));
  });
  test('a renamed source chapter', () => {
    const renamed = { ...english, pages: english.pages.map((p) => (p.file === chapter ? { ...p, file: 'renamed.html' } : p)) };
    const problems = verify(copy(), renamed);
    assert.ok(problems.includes('en: missing page renamed.html'));
    assert.ok(problems.includes(`en: unexpected page ${chapter}`));
  });
  test('a broken anchor', () => {
    const dir = copy();
    const file = path.join(dir, 'en', 'index.html');
    writeFileSync(file, readFileSync(file, 'utf8').replace('</main>', '<a href="#no-such-heading">x</a></main>'));
    assert.ok(verify(dir).some((p) => p.includes('broken anchor #no-such-heading')));
  });
  test('a page without the reader', () => {
    const dir = copy();
    const file = path.join(dir, 'en', chapter);
    writeFileSync(file, readFileSync(file, 'utf8').replace('src="/reader.js"', 'src="/favicon.svg"'));
    assert.ok(verify(dir).includes(`en/${chapter}: does not load the reader`));
  });
  test('a missing asset', () => {
    const dir = copy();
    rmSync(path.join(dir, 'reader.js'));
    assert.ok(verify(dir).some((p) => p.includes('broken link /reader.js')));
  });
  test('a missing magic book', () => {
    const dir = copy();
    rmSync(path.join(dir, 'magic/data/en.json'));
    assert.ok(verify(dir).includes('en: missing magic book'));
  });
  test('a removed magic route', () => {
    const dir = copy();
    rmSync(path.join(dir, 'magic/en', chapter));
    assert.ok(verify(dir).includes(`en: missing magic route ${chapter}`));
  });
  test("a magic chapter whose HTML differs from mdBook's page", () => {
    const dir = copy();
    const file = path.join(dir, 'magic/data/en.json');
    const book = JSON.parse(readFileSync(file, 'utf8'));
    const item = book.items.find((i: { path?: string }) => i.path === chapter);
    item.html = item.html.replace('</h1>', '</h1><p>stray</p>');
    writeFileSync(file, JSON.stringify(book));
    assert.ok(verify(dir).includes(`en: magic chapter ${chapter} differs from mdBook's page`));
  });
  test('an unexpected magic route', () => {
    const dir = copy();
    writeFileSync(path.join(dir, 'magic/en/stray.html'), '<html></html>');
    assert.ok(verify(dir).includes('en: unexpected magic route stray.html'));
  });
  for (const generated of ['404.html', 'print.html', 'toc.html']) {
    test('broken links, assets and anchors in ' + generated, () => {
      const dir = copy();
      const file = path.join(dir, 'en', generated);
      const broken = '<a href="missing-generated.html">x</a><img src="missing-generated.png"><a href="#missing-generated-heading">x</a>';
      writeFileSync(file, readFileSync(file, 'utf8').replace('</body>', broken + '</body>'));
      const problems = verify(dir);
      for (const suffix of ['broken link missing-generated.html', 'broken link missing-generated.png', 'broken anchor #missing-generated-heading']) {
        assert.ok(problems.includes(`en/${generated}: ${suffix}`), suffix);
      }
    });
  }
  test('a domain substituted for the entrance bookmark name', () => {
    const dir = copy();
    const file = path.join(dir, 'en', 'index.html');
    writeFileSync(file, readFileSync(file, 'utf8').replace(/<title>[^<]*<\/title>/, '<title>programming.alux.network</title>'));
    assert.ok(verify(dir).some((p) => p.startsWith('en/index.html: title')));
  });
  test('a site root that is not the entrance', () => {
    const dir = copy();
    writeFileSync(path.join(dir, 'index.html'), readFileSync(path.join(dir, 'en', 'index.html')));
    assert.ok(verify(dir).includes('index.html: the site root is not the entrance (the magic app page)'));
  });
  test('a site without a root 404 page', () => {
    const dir = copy();
    rmSync(path.join(dir, '404.html'));
    assert.ok(verify(dir).includes('404.html: missing at the site root'));
  });
  test('a wrong title', () => {
    const retitled = { ...english, pages: english.pages.map((p) => (p.file === chapter ? { ...p, title: 'Another title' } : p)) };
    assert.ok(verify(copy(), retitled).some((p) => p.startsWith(`en/${chapter}: title`)));
  });
});
