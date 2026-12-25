// The magic world and the entrance in real browsers, against the built site served by Vite preview.
// The real world is mdBook's own page and is covered by the site test; here it is only the
// destination of the world links. Expectations come from expectedSite() (mdBook's book), never
// from the output. ALUX_BROWSER_PROFILE selects one named profile for diagnosis.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, afterEach, before, describe, test } from 'node:test';
import { chromium, devices, firefox, webkit } from 'playwright';
import type { Browser, BrowserContext, BrowserContextOptions, BrowserType, Page } from 'playwright';
import { preview } from 'vite';
import type { PreviewServer } from 'vite';
import { uiStrings } from '../../i18n.ts';
import { expectedSite } from '../site.ts';

const editions = await expectedSite();
const english = editions.find((e) => e.lang === 'en')!;
const arabic = editions.find((e) => e.rtl)!;
// index.html repeats the first chapter in mdBook's site; the magic world reads chapters in order.
const chapters = english.pages.slice(1);
const longChapter = 'denotational-design/design.html';
// A chapter with display math, found in its English source.
const mathChapter = chapters.find((c) => readFileSync('src/' + c.file.replace(/\.html$/, '.md'), 'utf8').includes('$'))!.file;

const desktop = { width: 1440, height: 1000 };
const profiles: { name: string; engine: BrowserType; options: BrowserContextOptions }[] = [
  { name: 'chromium-desktop', engine: chromium, options: { viewport: desktop } },
  { name: 'firefox-desktop', engine: firefox, options: { viewport: desktop } },
  { name: 'webkit-desktop', engine: webkit, options: { viewport: desktop } },
  { name: 'tablet-webkit', engine: webkit, options: { ...devices['iPad Mini'] } },
  { name: 'android-chromium', engine: chromium, options: { ...devices['Pixel 7'] } },
  { name: 'iphone-webkit', engine: webkit, options: { ...devices['iPhone 13'] } },
];
const selected = profiles.filter((p) => !process.env.ALUX_BROWSER_PROFILE || p.name === process.env.ALUX_BROWSER_PROFILE);
assert.ok(selected.length, 'ALUX_BROWSER_PROFILE must name an existing profile');

let server: PreviewServer;
let base: string;
before(async () => {
  server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false }, logLevel: 'silent' });
  base = server.resolvedUrls!.local[0]!.replace(/\/$/, '');
});
after(async () => { await server?.close(); });

/** Reads the chapter-local folio once no fold is running: first and last page and the page count. */
async function folio(page: Page) {
  await page.waitForFunction(() => /\d+ \/ \d+$/.test(document.getElementById('folio')?.textContent ?? '') &&
    !document.querySelector('.volume[data-paper-turning]'));
  const match = (await page.locator('#folio').innerText()).match(/ · (\d+)(?:–(\d+))? \/ (\d+)$/);
  assert.ok(match);
  return { first: Number(match[1]), last: Number(match[2] ?? match[1]), total: Number(match[3]) };
}

/** Waits until fonts have loaded and the chapter has been placed after them. */
async function settled(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
}

/** Waits for the current chapter to be laid out and placed (chapter.ts names it in data-chapter-ready). */
async function chapterReady(page: Page) {
  await page.waitForFunction(() => document.documentElement.dataset.chapterReady === location.pathname && !document.querySelector('.volume[data-paper-turning]'));
  await settled(page);
}

/** Opens a magic-world route and waits for its chapter. */
async function read(page: Page, path: string) {
  await page.goto(`${base}/magic/${path}`);
  await chapterReady(page);
}

/** Opens the sidebar on narrow screens, where it starts closed. */
async function sidebar(page: Page) {
  if (await page.locator('#sidebar-toggle').getAttribute('aria-expanded') === 'false') await page.click('#sidebar-toggle');
}

for (const profile of selected) {
  describe(profile.name, { concurrency: false }, () => {
    let browser: Browser;
    let context: BrowserContext;
    let page: Page;
    const problems: string[] = [];
    before(async () => { browser = await profile.engine.launch({ headless: true }); });
    after(async () => { await browser?.close(); });
    afterEach(async () => {
      await context?.close();
      assert.deepEqual(problems.splice(0), [], 'no page errors');
    });

    /** A fresh visitor; the country lookup answers `country` and media playback is recorded. */
    async function visit(country = 'US') {
      context = await browser.newContext(profile.options);
      await context.route('https://api.country.is/**', (route) => route.fulfill({ json: { country } }));
      // Embedded videos are not under test, and their own scripts log errors.
      await context.route('https://www.youtube.com/**', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
      await context.addInitScript(() => {
        const plays: string[] = [];
        (window as any).plays = plays;
        HTMLMediaElement.prototype.play = function () {
          plays.push(this.src);
          Object.defineProperty(this, 'paused', { configurable: true, value: false });
          this.dispatchEvent(new Event('play'));
          return Promise.resolve();
        };
        HTMLMediaElement.prototype.pause = function () {
          Object.defineProperty(this, 'paused', { configurable: true, value: true });
          this.dispatchEvent(new Event('pause'));
        };
      });
      page = await context.newPage();
      page.on('pageerror', (error) => problems.push('error: ' + error.message));
      page.on('console', (message) => { if (message.type() === 'error') problems.push('console: ' + message.text()); });
      return page;
    }
    const plays = () => page.evaluate(() => (window as any).plays as string[]);

    test('/magic/ returns to the root, the entrance of the visitor country edition', async () => {
      await visit('DE');
      await page.goto(base + '/magic/');
      await page.waitForURL(base + '/');
      await page.waitForFunction(() => document.documentElement.lang === 'de');
      assert.equal(await page.locator('.world-choice.magic strong').innerText(), uiStrings.de!['Magic world']);
      await page.locator('.language-picker').selectOption('ja');
      await page.waitForFunction(() => document.documentElement.lang === 'ja');
      assert.equal(page.url(), base + '/', 'another edition keeps the entrance at the root');
    });

    /** Opens an entrance, lets a reader touch it, and returns every sound that started or would start by itself. */
    async function soundBeforeChoice(entrance: string) {
      await page.goto(base + entrance);
      await page.locator('#gateway').waitFor();
      await page.mouse.click(5, 5);
      await page.keyboard.press('Shift');
      await settled(page);
      return [...await plays(), ...await page.locator('audio[autoplay]').evaluateAll((audios) => audios.map((audio) => (audio as HTMLAudioElement).src))];
    }

    test('no sound starts before the magic world is chosen', async () => {
      await visit();
      for (const entrance of ['/', '/magic/en/']) {
        assert.deepEqual(await soundBeforeChoice(entrance), [], entrance + ' is silent');
        await page.locator('.world-choice.real').click();
        await page.waitForURL(base + '/en/index.html');
        await page.mouse.click(5, 5);
        assert.deepEqual(await plays(), [], 'so is the real world');
      }
      assert.deepEqual(await soundBeforeChoice('/'), []);
      await page.locator('.world-choice.magic').click();
      await page.waitForURL(base + '/magic/en/index.html');
      await chapterReady(page);
      assert.deepEqual([...new Set(await plays())], [base + '/audio/forest-breath.mp3'], 'the choice starts the music, and never the welcome');
    });

    test('the silence check reports a welcome that starts with the first interaction', async () => {
      await visit();
      await context.addInitScript(() => addEventListener('pointerdown', () => { void document.querySelector<HTMLAudioElement>('#welcome-audio')?.play(); }));
      assert.deepEqual(await soundBeforeChoice('/magic/en/'), [base + '/audio/welcome/en.mp3']);
    });

    test('the entrance plays the welcome only when asked and enters either world', async () => {
      await visit();
      await page.goto(base + '/magic/en/');
      await page.locator('#gateway').waitFor();
      await page.mouse.click(5, 5);
      await page.keyboard.press('Shift');
      assert.deepEqual(await plays(), [], 'neither loading nor interaction starts the welcome');
      await page.click('#welcome-play');
      assert.ok((await plays()).some((src) => src.endsWith('/audio/welcome/en.mp3')), 'its button plays the welcome');
      await page.locator('[data-world="magic"]').click();
      await page.waitForURL(base + '/magic/en/index.html');
      await chapterReady(page);
      assert.equal(await page.locator('#welcome-audio').count(), 0, 'the narration leaves with the entrance');
      assert.ok((await plays()).some((src) => src.endsWith('/audio/forest-breath.mp3')), 'magic entry starts the reading music');

      await page.goto(base + '/magic/en/');
      await page.locator('[data-world="real"]').click();
      await page.waitForURL(base + '/en/index.html');
      assert.equal(await page.locator('.menu-title a').getAttribute('href'), '/magic/en/', 'the real title leads back to the entrance');
    });

    test('every edition lists its chapters in mdBook order with its language and direction', async () => {
      await visit();
      for (const edition of editions) {
        await read(page, `${edition.lang}/${edition.pages[1]!.file}`);
        assert.equal(await page.evaluate(() => document.documentElement.lang), edition.lang);
        assert.equal(await page.evaluate(() => document.documentElement.dir), edition.rtl ? 'rtl' : 'ltr');
        const toc = await page.locator('#sidebar .chapter a').allTextContents();
        assert.deepEqual(toc.map((s) => s.trim()), edition.pages.slice(1).map((p) => p.title));
        assert.deepEqual((await page.locator('#sidebar .part-title').allTextContents()).map((s) => s.trim()), edition.parts);
      }
    });

    test('turning pages moves through the chapter and on into the next one', async () => {
      await visit();
      const at = chapters.findIndex((c) => c.file === longChapter);
      await read(page, 'en/' + longChapter);
      const start = await folio(page);
      assert.equal(start.first, 1);
      assert.ok(start.total > start.last, 'the chapter is longer than one spread');
      await page.click('#page-next');
      await page.waitForFunction((last) => document.getElementById('folio')!.textContent!.includes(' ' + (last + 1)), start.last);
      assert.equal((await folio(page)).first, start.last + 1);
      await page.click('#page-prev');
      assert.deepEqual(await folio(page), start);
      for (let i = 0; i < 100 && page.url().endsWith(longChapter); i++) { await folio(page); await page.click('#page-next'); }
      await page.waitForURL(`${base}/magic/en/${chapters[at + 1]!.file}`);
      await chapterReady(page);
      await page.click('#page-prev');
      await page.waitForURL(`${base}/magic/en/${longChapter}#last-page`);
      await chapterReady(page);
      const end = await folio(page);
      assert.equal(end.last, end.total, 'turning back opens the previous chapter at its end');
    });

    test('the book and its page turns fit the window, with everything on the leaves', async () => {
      await visit();
      if (profile.options.viewport!.width < 900) return;
      for (const viewport of [{ width: 1707, height: 792 }, { width: 1366, height: 650 }, desktop]) {
        await page.setViewportSize(viewport);
        await read(page, 'en/' + longChapter);
        const at = await page.evaluate(() => ({
          page: document.documentElement.scrollHeight,
          type: parseFloat(getComputedStyle(document.querySelector('main.leaves')!).fontSize),
          cut: [...document.querySelectorAll('main.leaves :is(pre,img,.table-wrapper)')].filter((block) =>
            block.getBoundingClientRect().height > document.querySelector('main.leaves')!.clientHeight + 1).length,
        }));
        assert.ok(at.page <= viewport.height, `${viewport.width}x${viewport.height}: the page is ${at.page} high`);
        const drawn = 24 * Math.min(viewport.width / 1920, viewport.height / 950);
        assert.ok(Math.abs(at.type - Math.max(19.2, drawn)) < 0.1, `${viewport.width}x${viewport.height}: ${at.type}px type`);
        assert.equal(at.cut, 0, 'no listing, image or table is taller than a leaf');
      }
    });

    test('arrow keys turn forward in reading direction', async () => {
      await visit();
      await read(page, 'en/' + longChapter);
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(() => !/ · 1–/.test(document.getElementById('folio')!.textContent!));
      assert.ok((await folio(page)).first > 1);
      await read(page, `${arabic.lang}/${longChapter}`);
      await page.keyboard.press('ArrowLeft');
      await page.waitForFunction(() => !/ · 1–/.test(document.getElementById('folio')!.textContent!));
      assert.ok((await folio(page)).first > 1, 'right-to-left books turn forward with the left arrow');
    });

    test('the position, text size and reading mode are remembered', async () => {
      await visit();
      await read(page, 'en/' + longChapter);
      await page.click('#page-next');
      await folio(page);
      await page.click('#page-next');
      const before = await folio(page);
      await read(page, 'en/' + longChapter);
      assert.deepEqual(await folio(page), before, 'reopening the chapter restores its spread');

      const size = () => page.locator('main.leaves p').first().evaluate((p) => parseFloat(getComputedStyle(p).fontSize));
      const normal = await size();
      await page.click('#text-larger');
      assert.ok(await size() > normal);
      await page.click('#reading-mode');
      assert.equal(await page.evaluate(() => document.documentElement.dataset.reading), 'scroll');
      await read(page, 'en/' + longChapter);
      assert.ok(await size() > normal);
      assert.equal(await page.evaluate(() => document.documentElement.dataset.reading), 'scroll', 'continuous reading is remembered');
    });

    test('sidebar selections open the chapter beginning despite saved progress', async () => {
      await visit();
      await read(page, 'en/' + longChapter);
      await page.click('#page-next');
      await page.waitForFunction(() => / · (\d+)/.exec(document.getElementById('folio')!.textContent!)![1] !== '1');
      assert.ok((await folio(page)).first > 1, 'starts with progress to reset');
      await sidebar(page);
      const chapterLink = page.locator(`#sidebar .chapter a[href="/magic/en/${longChapter}"]`);
      await chapterLink.click();
      await chapterReady(page);
      assert.equal((await folio(page)).first, 1, 'selecting the current chapter resets it');

      await page.click('#page-next');
      await page.waitForFunction(() => / · (\d+)/.exec(document.getElementById('folio')!.textContent!)![1] !== '1');
      assert.ok((await folio(page)).first > 1);
      await sidebar(page);
      // The introductory affix is hidden because the logo already names the book.
      const otherChapter = page.locator('#sidebar .chapter a:not(.active):visible').first();
      const otherUrl = await otherChapter.getAttribute('href');
      await otherChapter.click();
      await page.waitForURL(base + otherUrl);
      await chapterReady(page);
      await sidebar(page);
      await chapterLink.click();
      await page.waitForURL(`${base}/magic/en/${longChapter}`);
      await chapterReady(page);
      assert.equal((await folio(page)).first, 1, 'returning through the sidebar ignores saved progress');

      await page.click('#reading-mode');
      await settled(page);
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForFunction(() => scrollY > 0);
      await sidebar(page);
      await chapterLink.click();
      await page.waitForFunction(() => scrollY === 0);
    });

    test('chapter links are app routes with plain browser history', async () => {
      await visit();
      await read(page, 'en/index.html');
      const link = page.locator('main.leaves a[href$=".html"]:not([href*=":"])').first();
      const href = new URL(await link.evaluate((a: HTMLAnchorElement) => a.href)).pathname;
      await page.evaluate(() => { (window as any).same = true; });
      await link.evaluate((a: HTMLAnchorElement) => a.click());
      await page.waitForURL(base + href);
      await chapterReady(page);
      assert.equal(await page.evaluate(() => (window as any).same), true, 'no page load');
      await page.goBack();
      await page.waitForURL(base + '/magic/en/index.html');
      await page.goForward();
      await page.waitForURL(base + href);
      assert.equal(await page.evaluate(() => (window as any).same), true, 'history stays in the app');
    });

    test('a fragment opens the spread that shows its target', async () => {
      await visit();
      await read(page, 'en/' + longChapter);
      const id = await page.locator('main.leaves h2[id]').last().getAttribute('id');
      await read(page, 'en/index.html');
      await read(page, `en/${longChapter}#${id}`);
      assert.ok((await folio(page)).first > 1);
      assert.ok(await page.locator('#' + id).evaluate((heading) => {
        const view = document.querySelector('main.leaves')!.getBoundingClientRect(), box = heading.getBoundingClientRect();
        return box.left >= view.left - 1 && box.right <= view.right + 1;
      }), 'the target is on the visible spread');
    });

    test('math and callouts arrive rendered by mdBook preprocessors', async () => {
      await visit();
      await read(page, 'en/' + longChapter);
      assert.ok(await page.locator('main.leaves .admonition').count() > 0);
      assert.ok(await page.locator('main.leaves pre code.hljs').count() > 0, 'code is highlighted by mdBook\'s highlight.js');
      await read(page, 'en/' + mathChapter);
      assert.ok(await page.locator('main.leaves .katex').count() > 0);
    });

    test('code keeps its labeled copy row and Rust examples run without copying their output', async () => {
      await visit();
      const example = chapters.find(c => readFileSync('src/' + c.file.replace(/\.html$/, '.md'), 'utf8').includes('enum Free<A>'))!;
      const requests: { code: string; edition: string; version: string }[] = [];
      let response = 'stack: [5, 5]\nstorage: {1: 5}\n';
      await page.route('https://play.rust-lang.org/evaluate.json', async route => {
        requests.push(route.request().postDataJSON());
        await route.fulfill({ json: { result: response } });
      });
      await read(page, 'en/' + example.file);
      await page.click('#reading-mode');
      // Open the authored disclosures without making their long listings part of another page turn.
      await page.locator('main.leaves details').evaluateAll(nodes => nodes.forEach(node => { (node as HTMLDetailsElement).open = true; }));
      await settled(page);
      const listing = page.locator('pre.playground').first();
      const source = await listing.locator(':scope > code:not(.result)').textContent();
      const geometry = await listing.evaluate(pre => {
        const controls = pre.querySelector<HTMLElement>(':scope > .buttons')!;
        const code = pre.querySelector('code')!;
        return { position: getComputedStyle(controls).position, clear: code.getBoundingClientRect().top + parseFloat(getComputedStyle(code).paddingTop)
          - controls.getBoundingClientRect().bottom };
      });
      assert.equal(geometry.position, 'absolute', 'controls stay outside text flow');
      assert.ok(geometry.clear >= 0, `the controls have their own row and never cover code (${geometry.clear}px)`);
      assert.equal(await page.locator('pre:not(.playground) > .buttons .play-button').count(), 0, 'ordinary blocks cannot run');
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => { (window as any).copiedCode = text; } } });
      });
      await listing.hover();
      await listing.locator('.play-button').click();
      await page.waitForFunction(() => document.querySelector('pre.playground > .result')?.textContent?.startsWith('stack:'));
      assert.deepEqual(requests, [{ version: 'stable', optimize: '0', code: source, edition: '2015' }]);
      await listing.hover();
      await listing.locator('.clip-button').click();
      assert.equal(await page.evaluate(() => (window as any).copiedCode), source, 'copy excludes execution results');
      await page.waitForFunction(() => document.querySelector<HTMLElement>('pre.playground .clip-button')!.dataset.copyLabel === 'Copied');
      assert.notEqual(await listing.locator('.clip-button').evaluate((button) => getComputedStyle(button, '::after').content), 'none', 'the button itself shows the acknowledgement');
      await page.waitForFunction(() => document.querySelector<HTMLElement>('pre.playground .clip-button')!.dataset.copyLabel === 'Copy code');
      response = '';
      await listing.locator('.play-button').click();
      await page.waitForFunction(() => document.querySelector('pre.playground > .result')?.textContent === 'No output');
      // An invalid response exercises failure feedback without an intentional network console error.
      await page.route('https://play.rust-lang.org/evaluate.json', route => route.fulfill({ contentType: 'application/json', body: 'invalid JSON' }));
      await listing.locator('.play-button').click();
      await page.waitForFunction(() => document.querySelector('pre.playground > .result')?.textContent?.startsWith('Playground Communication:'));
    });

    test('long paged listings leave room for prose and keep their height when code runs', async () => {
      await visit();
      const example = chapters.find(c => readFileSync('src/' + c.file.replace(/\.html$/, '.md'), 'utf8').includes('enum Free<A>'))!;
      let complete!: () => void;
      const pending = new Promise<void>(resolve => { complete = resolve; });
      await page.route('https://play.rust-lang.org/evaluate.json', async route => {
        await pending;
        await route.fulfill({ json: { result: 'stack: [5, 5]\n'.repeat(100) } });
      });
      await read(page, 'en/' + example.file);
      await page.locator('main.leaves details summary').first().click();
      await settled(page);
      const listing = page.locator('pre.playground').first();
      const before = await listing.evaluate(pre => ({ height: pre.getBoundingClientRect().height, leaf: pre.closest('main')!.clientHeight }));
      const wide = profile.options.viewport!.width >= 900;
      assert.ok(wide ? Math.abs(before.height - before.leaf * .7) <= 2 : before.height < before.leaf, 'a long listing keeps the approved height: ' + JSON.stringify(before));
      await listing.locator('.play-button').evaluate((button: HTMLButtonElement) => button.click());
      assert.ok(Math.abs(await listing.evaluate(pre => pre.getBoundingClientRect().height) - before.height) <= 2, 'pending execution keeps the listing height');
      assert.ok(await listing.locator(':scope > .result').evaluate(result => result.clientHeight < result.parentElement!.clientHeight * .25), 'a one-line status does not reserve a fixed share of the listing');
      complete();
      await page.waitForFunction(() => document.querySelector('pre.playground > .result')?.textContent?.startsWith('stack:'));
      assert.ok(Math.abs(await listing.evaluate(pre => pre.getBoundingClientRect().height) - before.height) <= 2, 'long output scrolls within the original footprint');
      assert.ok(await listing.locator(':scope > .result').evaluate(result => result.scrollHeight > result.clientHeight), 'output has its own scroll area');
      assert.ok(await listing.locator(':scope > .result').evaluate(result => result.getBoundingClientRect().height <= parseFloat(getComputedStyle(result).lineHeight) * 4 + 13), 'long output stays within four lines plus padding');
    });

    test('search finds chapters by substring, also in CJK', async () => {
      await visit();
      for (const [lang, query] of [['en', 'compositional'], ['zh', '语义'], ['ja', '意味']] as const) {
        await read(page, `${lang}/index.html`);
        await sidebar(page);
        await page.click('#sidebar-search');
        await page.fill('#searchbar', query);
        const hit = page.locator('#searchresults a').first();
        await hit.waitFor();
        assert.ok(await page.locator('#searchresults li').count() > 0);
        await hit.click();
        await page.waitForURL(new RegExp(`/magic/${lang}/[^?#]+\\.html\\?highlight=`));
        await chapterReady(page);
        // mdBook's searcher marks the query's words in the opened chapter (elasticlunr also returns
        // stemmed matches, whose chapter may not contain the literal query).
        if ((await page.locator('main.leaves').innerText()).toLocaleLowerCase().includes(query)) await page.locator('main.leaves mark').first().waitFor();
      }
    });

    for (const reading of ['pages', 'scroll']) {
      test(`a search result in the open chapter moves to its heading (${reading})`, async () => {
        await visit();
        await read(page, 'en/' + longChapter);
        if (reading === 'scroll') { await page.click('#reading-mode'); await settled(page); }
        await page.keyboard.press('Control+k');
        await page.fill('#searchbar', 'denotational');
        await page.locator('#searchresults li').first().waitFor();
        const result = await page.locator('#searchresults a').evaluateAll((links) => links.findIndex((link) => {
          const { pathname, hash } = link as HTMLAnchorElement;
          const heading = pathname === location.pathname && hash && document.getElementById(decodeURIComponent(hash.slice(1)));
          if (!heading) return false;
          const box = heading.getBoundingClientRect(), view = document.querySelector('main.leaves')!.getBoundingClientRect();
          return box.left > view.right || box.top > 2 * innerHeight;
        }));
        assert.ok(result >= 0, 'the open chapter has a result further on');
        await page.locator('#searchresults a').nth(result).click();
        await page.waitForFunction((paged) => {
          const box = document.getElementById(decodeURIComponent(location.hash.slice(1)))?.getBoundingClientRect();
          const view = document.querySelector('main.leaves')!.getBoundingClientRect();
          return box && box.left >= view.left - 1 && box.right <= view.right + 1 && (paged || box.top > -2 && box.top < innerHeight);
        }, reading === 'pages');
      });
    }

    test('returning to a scrolled chapter restores its progress', async () => {
      await visit();
      await read(page, 'en/' + longChapter);
      await page.click('#reading-mode');
      await settled(page);
      const position = await page.evaluate(() => { (document.activeElement as HTMLElement).blur(); scrollTo(0, 2000); return scrollY; });
      await page.waitForFunction(() => scrollY > 0);
      await settled(page);
      await page.keyboard.press('ArrowRight');
      await page.waitForURL(`${base}/magic/en/${chapters[chapters.findIndex((c) => c.file === longChapter) + 1]!.file}`);
      await chapterReady(page);
      assert.equal(await page.evaluate(() => scrollY), 0, 'a new chapter opens at its beginning');
      await page.goBack();
      await page.waitForURL(`${base}/magic/en/${longChapter}`);
      await chapterReady(page);
      const restored = await page.evaluate(() => scrollY);
      assert.ok(Math.abs(restored - position) < 60, `${restored} for ${position}`);
    });

    test('a narrow first visit leaves the contents open on wide screens', async () => {
      await visit();
      await page.setViewportSize({ width: 700, height: 900 });
      await read(page, 'en/' + longChapter);
      assert.equal(await page.locator('#sidebar-toggle').getAttribute('aria-expanded'), 'false');
      await page.setViewportSize(desktop);
      await read(page, 'en/' + longChapter);
      assert.equal(await page.locator('#sidebar-toggle').getAttribute('aria-expanded'), 'true');
      await page.click('#sidebar-toggle');
      await read(page, 'en/' + longChapter);
      assert.equal(await page.locator('#sidebar-toggle').getAttribute('aria-expanded'), 'false', "the reader's own choice is kept");
    });

    test('printing shows the whole chapter', async () => {
      await visit();
      await read(page, 'en/' + longChapter);
      await page.emulateMedia({ media: 'print' });
      assert.ok(await page.locator('main.leaves').evaluate((main) => {
        const box = main.getBoundingClientRect(), last = main.lastElementChild!.getBoundingClientRect();
        return getComputedStyle(main).overflowY === 'visible' && box.height > 2 * innerHeight && last.bottom <= box.bottom + 40 && last.left < box.right;
      }), 'one continuous document');
      assert.ok(!await page.locator('#menu-bar').isVisible() && !await page.locator('.folio-bar').isVisible());
    });

    test('bookmarks keep a chapter position across visits', async () => {
      await visit();
      await read(page, 'en/' + longChapter);
      await page.click('#page-next');
      const marked = await folio(page);
      await page.click('#bookmark-toggle');
      assert.equal(await page.locator('#bookmark-toggle').getAttribute('aria-pressed'), 'true');
      await read(page, 'en/index.html');
      await sidebar(page);
      assert.equal(await page.locator('#bookmark-count').innerText(), '1');
      await page.click('#bookmarks-open');
      await page.locator('#bookmark-list a').click();
      await page.waitForURL(`${base}/magic/en/${longChapter}`);
      await chapterReady(page);
      assert.deepEqual(await folio(page), marked);
      await page.click('#bookmark-toggle');
      assert.equal(await page.locator('#bookmark-toggle').getAttribute('aria-pressed'), 'false');
    });

    test('the language picker keeps the chapter and the world link leads to its real page', async () => {
      await visit();
      await read(page, 'en/' + longChapter);
      await page.click('#language-toggle');
      await page.click('#language-list a[lang="de"]');
      await page.waitForURL(`${base}/magic/de/${longChapter}`);
      await chapterReady(page);
      assert.equal(await page.evaluate(() => document.documentElement.lang), 'de');
      await page.click('#world-toggle');
      await page.waitForURL(`${base}/de/${longChapter}`);
    });

    test('world choices preserve both music preferences across visits', async () => {
      await visit();
      await read(page, 'en/index.html');
      assert.equal(await page.locator('#music-toggle').getAttribute('aria-pressed'), 'true', 'music defaults to on');
      for (const enabled of [false, true]) {
        await page.click('#music-toggle');
        assert.equal(await page.locator('#music-toggle').getAttribute('aria-pressed'), String(enabled));
        await page.goto(base + '/magic/en/');
        await page.locator('[data-world="real"]').click();
        await page.waitForURL(base + '/en/index.html');
        assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('alux-reader')!).music), enabled, 'real entry preserves the music preference');
        await page.goto(base + '/magic/en/');
        await page.locator('[data-world="magic"]').click();
        await chapterReady(page);
        await page.waitForFunction(expected => document.getElementById('music-toggle')?.getAttribute('aria-pressed') === String(expected), enabled);
        await read(page, 'en/index.html');
        assert.equal(await page.locator('#music-toggle').getAttribute('aria-pressed'), String(enabled), 'a reload retains the preference');
      }
    });

    test('music toggles and continues across chapters', async () => {
      await visit();
      await read(page, 'en/index.html');
      await page.click('#music-toggle');
      assert.equal(await page.locator('#music-toggle').getAttribute('aria-pressed'), 'false', 'the toggle pauses the playing music');
      await page.click('#music-toggle');
      assert.equal(await page.locator('#music-toggle').getAttribute('aria-pressed'), 'true');
      await page.evaluate(() => { (window as any).audio = document.getElementById('music'); });
      for (let i = 0; i < 50 && page.url().endsWith('/index.html'); i++) { await folio(page); await page.click('#page-next'); }
      await page.waitForURL(`${base}/magic/en/${chapters[1]!.file}`);
      await chapterReady(page);
      assert.equal(await page.evaluate(() => (window as any).audio === document.getElementById('music')), true, 'one audio element for the visit');
      assert.equal(await page.locator('#music-toggle').getAttribute('aria-pressed'), 'true', 'the music plays on');
    });
  });
}
