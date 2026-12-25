# ALUX programming repository guide

This file is the compact engineering authority for humans and coding agents working on the ALUX programming book. Apply it to the whole repository.

## Product

The ALUX programming guidelines: one mdBook, published in 11 languages, read in two worlds that one React app presents: the real world (each chapter as one scrolling page, at mdBook's own address) and the magic world (a facing-page book or continuous reading), with an entrance to choose between them, text size, bookmarks and reading music.

mdBook defines the book. Application configuration defines additional pages. Everything else is a derivation of those two, verification included. Do not turn this repository into a web application, a static-site generator or a second book model beside mdBook.

## Design by Meaning, applied here

This book teaches Conal Elliott's Denotational Design; the repository follows it too. Ask what the site means before choosing scripts, markup or tools.

Meaning:

```text
Book    = mdBook's book: ordered parts and chapters (path, name, content)
Edition = Language -> Book          (localize: swap content and names, keep paths)
Site    = Edition per language, rendered to pages at /<lang>/<path>.html
Reader  = Edition -> book JSON -> React app: World -> page, real at the site's addresses,
          magic (spreads or continuous) at /magic/<lang>/<path>
Root    = the entrance (/), in the visitor's edition, offering both worlds
```

The primitives are `SUMMARY.md` with the English chapters, `languages.ts`, and the translations. Everything else is an interpretation of them:

- the HTML site (mdBook html renderer + template + Vite)
- the book JSON (`web/test/book-json.ts` renderer), the denotation the tests compare against
- the reader's book JSON (`magic-book.ts` renderer) and the React app in `web/magic/` that reads it

The tests are laws over that meaning, not samples of output:

- every interpretation agrees: each chapter of the book JSON is a page of the site, with its name as title, and nothing else is
- localization preserves structure: every edition has the same paths and parts as English
- translation preserves technical content: code, math, link targets, media, heading levels
- links are closed: every link and anchor resolves inside the site
- building is a function: equal sources give byte-identical sites

Add a primitive only when new meaning is required (a new kind of page, a new edition property). Prefer a new interpretation or law over new machinery. When code and meaning disagree, fix the meaning first, then derive the code.

Reference examples (compare a change against these when unsure of direction):

- **Editions** (`languages.ts` → `mdbook.ts`, `localize.ts`): one primitive list, every edition derived by configuration and one preprocessor; no copied sources.
- **Expected site** (`book-json.ts` → `site.ts` → `site.test.ts`): the denotation taken from mdBook itself, laws checked against the HTML interpretation, each law with a broken-copy negative test.

Refactoring rule: when a part grows weak or mixed, the next step is

```text
identify the meaning -> find its single source -> derive the rest from it -> add one law with its negative test
```

not a bigger script, a second list, a post-processing pass over HTML, or an explanation in prose only.

## Approved reader experience

Preserve the reader's product intent through architecture changes:

- Worlds and modes: magic offers facing pages on wide screens, one leaf on narrow screens and continuous reading; real shows the chapter as one scrolling page. Both have the same sidebar, toolbar, search, bookmarks and text size, and retain chapter progress. The world is a preference: a real-world address opens in the world last chosen, and so does every step back.
- Themes and typography: magic pairs ivory daylight with muted forest-green night paper and brass details; real pairs light neutral daylight with charcoal night. mdBook's own white and link blue show in none of them, menus and scrollbars included. Prose, contents, bookmarks and search share the edition's reading scale.
- Code: a labeled copy button that acknowledges the copy, listings that leave room for prose, and runs that keep the listing's height.
- Turns: paper folds visibly while the cover, binding, gutter and ribbon stay fixed. Text, selection, links, controls and media keep their native actions. Reduced motion reveals the destination directly.
- Music: one reading track continues across chapters and worlds, with direct play/pause and volume. Choosing magic turns it on and choosing real turns it off; the toggle then holds until the next choice of world. Welcome narration starts by itself on the entrance, or with the first interaction where the browser blocks autoplay, and stops when a world is entered.
- Entrance and identity: the site root `/` is always the entrance; an edition's own address (`/<lang>/`) opens with it once per tab. Balanced world choices, localized welcome, country/browser-language fallback and a remembered manual edition. The logo returns to the entrance; page identity comes from each edition's `readerName`.
- Content: mdBook's chapters, after its preprocessors (localize, admonish, katex), are the reader's content, rendered to the same HTML mdBook's page holds (a site-test law); links between chapters are app routes with plain browser history. Pagination describes only the current chapter, with local scrolling for code, tables and math.

## Layout

```text
src/            the book: SUMMARY.md and English chapters (canonical)
src/**/*.<lang>.md  translations, next to their English chapter
theme/          index.hbs (a thin page: the chapter and what the reader needs from the build), head.hbs, index.css, favicons
web/            TypeScript, run by Node directly (type stripping) or bundled by Vite
web/magic/      the reader: React app for both worlds (App.tsx addresses, Gateway.tsx entrance, Reader.tsx markup), chapter.ts (paging, folds, controls), chrome.ts (mdBook's page behavior), music.ts, search.ts, reader.css
magic/index.html  the app's own page; the build copies it to the site root and every /magic/<lang>/<path>
web/test/       node:test suites
public/         static files served at the site root: images, fonts, audio, social cards
vite.config.ts  builds the book, then the reader app, /reader.js and public/ into book/html
```

Data flows one way:

```text
book.toml + src/ + languages.ts
    -> mdBook per edition (localize.ts swaps in translations; native admonish and katex expand content)
    -> mdbook-assets.ts normalizes parsed image destinations for the HTML renderer only
    -> html renderer: theme/index.hbs writes each chapter's page, readable without scripts, which
       loads the reader (/reader.js)
    -> magic renderer (magic-book.ts): the edition's book as /magic/data/<lang>.json
    -> Vite adds the reader (/reader.js, /assets/) and its /magic/ pages, linking mdBook's CSS and
       scripts from the build, and public/
    -> book/html
```

## Authority

Read authority in this order:

1. `src/SUMMARY.md`, `book.toml` and the English chapters define the book.
2. `web/languages.ts` defines the editions.
3. `web/magic/` defines both worlds' page, reading the book JSON; `theme/index.hbs` only hosts it.
4. The tests in `web/test/` witness the meaning, with expectations derived from 1 and 2.
5. `book/html` is output. Never edit it and never derive an expectation from it.
6. Prose (README, this file) summarizes the artifacts above.

If these disagree, state the mismatch and fix the smallest authoritative layer that is wrong.

## Read order

1. `README.md`
2. `book.toml`, `src/SUMMARY.md`
3. `web/languages.ts`, `web/mdbook.ts`, `web/localize.ts`
4. `vite.config.ts`
5. `theme/index.hbs`, `web/reader.ts`, `web/magic-book.ts`, then `web/magic/`
6. `web/test/site.ts` and the tests

## Commands

```sh
npm install     # once
npm start       # dev server on http://localhost:3478, rebuilds the book on change
npm run check   # tsc, no emit
npm run build   # every edition into book/html
npm test        # needs a build; non-browser tests, also run in CI
npm run test:browser # optional browser tests; needs Playwright engines and a build
```

Automatic CI runs `npm ci`, `npm run check`, `npm run build`, `npm test`, in that order, without installing or launching browsers. Run them before finishing. Run one build at a time: stop `npm start` before `npm run build`, they write the same directory. Run `npm test` after `npm run build`, not after a dev rebuild: in dev, Vite serves `/reader.js` and `public/` itself, so `book/html` lacks them and the site test reports broken links. mdBook and its preprocessors (mdbook-admonish, mdbook-katex, mdbook-linkcheck) must be on `PATH`.

## Rules

- Use mdBook's own mechanisms first: `book.toml`, `MDBOOK_*` environment overrides, a preprocessor, a renderer, the template. Add code only where none of these states the meaning.
- One source per fact. Languages live only in `languages.ts`; UI labels only in `i18n.ts`; chapter structure only in `SUMMARY.md`. Everything else reads them.
- Every edition has the same chapter paths. A translation changes text, never URLs, code, math, link targets, media or heading levels.
- Static files go in `public/` and are linked root-absolute (`/concepts.png`). Nothing static lives in `src/`. The HTML-only asset preprocessor runs after native admonish and katex, using parser source positions to change actual image destinations. Do not rewrite Markdown with line/fence heuristics or serialize whole chapters; preserve literal code, image labels, titles and shared link definitions.
- TypeScript only, ESM, imports with `.ts` extensions. No Python, no shell scripts in the build.
- The reader is one React app with React Router, and its markup exists only in Reader.tsx: worlds differ by `<html data-world>` and reader.css, never by a second page or template. It reads mdBook's book JSON and uses mdBook's built stylesheets and scripts (highlight.js, search). Reader.tsx renders mdBook's page structure so mdBook's CSS and reader.css apply as written; keep its ids and classes.
- `theme/index.hbs` holds no reader markup and no inline scripts.
- The magic world defaults to a paged book and also offers a persistent continuous-reading toggle. Both presentations keep the same mdBook chapter. On a computer both worlds keep one proportion in every window: `web/magic/reader.css` measures everything above a hairline in rem, and the root size follows the window from the size drawn for 1920 by 950, so the toolbar, the sidebar, the type and the whole spread with its page turns are seen together. Body text stops shrinking at 19px, and the sidebar reads one step smaller than the text. Give new rules rem lengths, not px. Touch and narrow screens keep the drawn size, and so does the entrance, whose rules stay in px.
- The magic world's sidebar has a fixed width: no resize handle there. The real world keeps mdBook's resizable sidebar.
- Builds are deterministic and atomic: the same sources give byte-identical output, and a failed build leaves the previous site untouched. Once the replacement succeeds, backup cleanup is best effort: report any retained backup without treating publication as failed or suppressing the dev reload.

Reject these shapes:

- a second list of languages, chapters or pages anywhere (templates, tests, scripts)
- a test expectation read from the output it validates
- generated source trees or per-language `book.toml` copies
- post-processing rendered HTML to fix what the template or a preprocessor should produce
- a check without a negative test proving it can fail

## TypeScript conventions

Every file is a template for the next change, so comments carry the reasoning a reader cannot recover from the code:

- A file header says what the file is, who calls it and with what (protocol, input, output), and how to extend it.
- A doc comment (`/** … */`) on each exported or non-trivial function says what it returns or does, in one sentence beginning with a third-person verb.
- A line comment explains why: a browser or mdBook quirk, an ordering constraint, a non-obvious unit. Do not restate the code.
- Keep comments true when editing; update or delete them with the code they describe.
- Strict `tsc`; type external JSON (mdBook's book, context) with minimal interfaces of the fields used.
- US English. No em dashes.

## Tests

The **📚 Extended browser tests** GitHub workflow runs only through `workflow_dispatch` (Actions → 📚 Extended browser tests → Run workflow), using the development container and `npm run test:browser`. Push and pull-request checks run only the non-browser suite.

- `dev.test.ts`: startup waits for a complete initial edition build; a real watched edit triggers a rebuild, including Windows paths.
- `public-assets.test.ts`: chapter-relative image paths for native print rendering, literal code preservation, exact HTML source attributes and reference images; a native preprocessor fixture checks admonitions in chapter and print pages.
- `site.test.ts`: the built site against the editions derived from mdBook's book JSON (`book-json.ts` renderer): the root as the entrance with a root 404 page, pages, `lang`/`dir`, titles, links, assets and anchors, that every page loads the reader, the magic world's book and routes, and each magic chapter's HTML equal to mdBook's page content, plus broken-copy negative tests.
- `translations.test.ts`: each translation keeps its English chapter's code, math, link targets, media and heading levels.
- `build.test.ts`: two complete mdBook + Vite builds are identical; a failed app bundle preserves the previous site. `mdbook.test.ts` checks directory replacement and rollback. `stpageflip-adapter.test.ts` checks the pinned dependency version without a browser; `browser/stpageflip-adapter.test.ts` checks the installed HTML engine and broken-hook counterexamples in the extended suite.
- `browser/reader.test.ts` (extended suite): both worlds and the entrance in Chromium, Firefox and WebKit, plus Android/iPhone simulations, against `vite preview`. `prefs.test.ts` checks addresses, the music of a chosen world and stored bookmarks (one per edition and page, each edition listing its own) without a browser. Routes come from `expectedSite()`; no copied page list. `npm run test:browser` requires all three pinned Playwright engines (`npx playwright install chromium firefox webkit`); missing engines fail instead of skipping. `ALUX_BROWSER_PROFILE` optionally selects one named profile for diagnosis. Media playback is stubbed in the page, so no audio device is needed. Visual design and physical-device acceptance are not asserted.

A new check goes into `verifySite` or `protectedContent` together with a negative test. Derive expected routes from `expectedSite()`; never hardcode a page list.

## Change recipes

- **Chapter:** add it to `src/SUMMARY.md` and `src/`. Tests pick it up.
- **Translation:** `chapter.<lang>.md` next to the English file, with `<!-- reader: {"title", "sourceHash"} -->`; `localize.ts` reports the current hash when stale.
- **Language:** see the header of `web/languages.ts`.
- **UI label:** `t(lang, '…')` with the English text in `web/magic/`, then every language in `i18n.ts`.
- **Reader feature:** markup in `web/magic/Reader.tsx`, behavior in `web/magic/chapter.ts` (per chapter) or a visit-long module like `music.ts`, style in `web/magic/reader.css`, state in `web/magic/prefs.ts`. Both worlds get it unless reader.css or `world` in chapter.ts says otherwise.

## Gotchas

- **mdBook on `PATH`:** the build spawns `mdbook`; preprocessors warn about being built against another mdBook version, which is harmless.
- **Dev vs build output:** `npm start` serves the app from source; `book/html` then lacks the app's bundle, `/reader.js` and `public/`. Test only after `npm run build`.
- **mdbook-linkcheck sees only `src/`:** root-absolute links into `public/` are excluded in `book.toml` and checked by the site test instead.
- **Custom renderers run with the destination as cwd:** give them an absolute command path (see `site.ts`).
- **mdBook's search script cancels every form submit and Escape:** use buttons, not `<form method="dialog">`, and stop key propagation inside dialogs.
- **mdBook turns every rendered `<h1>`–`<h6>` into an anchor link,** template headings too; use non-heading elements for UI titles.
- **mdbook-admonish renders HTML only for renderers configured with `render_mode = "html"`** (`[preprocessor.admonish.renderer.magic]` in book.toml); others get the fenced source.

## Change workflow

1. State the change in one sentence.
2. Find the authoritative layer it belongs to (see Authority) and change that one.
3. Derive everything else; do not copy.
4. Add or extend a test with its negative case.
5. Update README and this file when a concept or command changes.
6. Run the CI commands.

## Commits and PR descriptions

- Use Conventional Commits 1.0.0: `<type>(<scope>): <imperative summary>`.
- A PR description says what changed and why, one short paragraph per topic. No verification sections (local test counts, build output) and no narration of mistakes fixed along the way: CI passing is the verification. Keep only reviewer-actionable notes.

## Reader continuity

The alux-reader preferences (`web/magic/prefs.ts`) retain the manual language, the reading mode, the last world, text size, and bookmarks and normalized progress, both keyed by edition and chapter. Explicit fragments and bookmarks take precedence on entry; changing size, mode or world keeps the current progress. The print page uses the real layout without changing the saved world. Sidebar chapter selections always open the chapter at its beginning, including the current chapter. Folios are chapter-local. Responsive relayout preserves normalized progress. Search is mdBook's, with the edition's own index; do not create a second content index.

## Attribution

The book author is Tomislav Grospić (@tgrospic); preserve the Croatian ć. README's Contributors distinguishes book and architecture authorship from Shixi Lin's interface and reader contributions. Preserve each contributor's existing Git authorship.

## Localized repository introductions

The root English README links to `docs/README.<lang>.md` for every non-English edition in `web/languages.ts`. Keep introductions, edition links, chapter-local pagination descriptions and contributor credits consistent across all eleven languages. Build and maintenance instructions stay canonical in the English README; localized introductions link to them rather than copy commands.

Localized share cards are rendered from `web/social-cards.ts` into `public/social/` at 1200 × 630. Preserve the full author name, original artwork and matching language copy; regenerate from the source rather than editing baked text.
