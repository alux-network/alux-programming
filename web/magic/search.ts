// Search is mdBook's own: its searcher.js, elasticlunr and the edition's search index (linked by
// the edition's pages, theme/index.hbs), bound to the search markup Reader.tsx renders. The searcher
// binds once per page load, so App.tsx loads the page again for the entrance or another edition.
// Its result links carry ?highlight=; it marks those words when a
// chapter opens (markSearchTerms) as it does on a page load.
//
// Additions, also the approved reader's: CJK queries match by substring (elasticlunr's tokenizer
// does not segment them), Ctrl+K and the sidebar button open search, input that does not raise
// keyup (paste, voice, IME) still searches, the header counts results, and a click on the modal's
// backdrop closes it.
import type { Language } from '../languages.ts';
import { parseUrl, worldUrl } from './prefs.ts';
import type { World } from './prefs.ts';
import { t as translate } from './t.ts';

interface SearchDocument { title?: string; body?: string; breadcrumbs?: string }
interface SearchIndex {
  documentStore: { docs: Record<string, SearchDocument> };
  search(query: string, options?: unknown): { ref: string; score: number; doc: SearchDocument }[];
}
declare global {
  interface Window {
    elasticlunr?: { Index: { prototype: SearchIndex } };
    path_to_root?: string;
    path_to_searchindex_js?: string;
  }
}

let loaded: Language | undefined;
let loading = Promise.resolve();

/** The edition mdBook's search is bound to since this page loaded, if any. */
export const searchBound = () => loaded;

/** Loads mdBook's searcher for the edition once the search markup is in the page. */
async function loadSearcher(lang: Language) {
  loaded = lang;
  // The files' names carry content hashes, which the edition's own first page links.
  const first = new URL(worldUrl('real', lang), location.href);
  const response = await fetch(first).catch(() => undefined);
  if (!response?.ok || !window.elasticlunr) { loaded = undefined; return; }
  const page = new DOMParser().parseFromString(await response.text(), 'text/html');
  const asset = (id: string) =>
    new URL(page.querySelector('template')?.content.getElementById(id)?.getAttribute('src') ?? '', first).pathname;
  // mdBook's search delegates matching to elasticlunr; extend that one operation for CJK substrings
  // so its result rendering, cache, keyboard handling and history stay native.
  const cjkQuery = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
  const nativeSearch = window.elasticlunr.Index.prototype.search;
  window.elasticlunr.Index.prototype.search = function (query, options) {
    if (!cjkQuery.test(query)) return nativeSearch.call(this, query, options);
    const tokens = query.normalize('NFKC').toLocaleLowerCase().trim().split(/\s+/u);
    return Object.entries(this.documentStore.docs).flatMap(([ref, doc]) => {
      const title = (doc.title ?? '').normalize('NFKC').toLocaleLowerCase();
      const text = (title + ' ' + (doc.body ?? '') + ' ' + (doc.breadcrumbs ?? '')).normalize('NFKC').toLocaleLowerCase();
      return tokens.every((token) => text.includes(token))
        ? [{ ref, doc, score: tokens.every((token) => title.includes(token)) ? 2 : 1 }] : [];
    }).sort((a, b) => b.score - a.score);
  };
  window.path_to_searchindex_js = asset('mdbook-searchindex');
  const script = document.createElement('script');
  script.src = asset('mdbook-searcher');
  document.head.append(script);
  await new Promise((resolve) => { script.onload = script.onerror = resolve; });
}

/** Marks a search result's words in the chapter, as mdBook's searcher does on a page load. A new
 * chapter also retries a searcher that could not be loaded. */
export function markSearchTerms(lang: Language) {
  if (!loaded) loading = loadSearcher(lang);
  if (new URL(location.href).searchParams.has('highlight')) (window.onpopstate as (() => void) | null)?.();
}

/** Binds the approved additions to mdBook's search; returns the teardown. */
export function bindSearch(lang: Language): () => void {
  const controller = new AbortController();
  const signal = controller.signal;
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const sidebarSearch = $('sidebar-search');
  sidebarSearch.addEventListener('click', async () => {
    // Asked for while the page is still loading, search opens as soon as it can.
    await loading;
    if (signal.aborted) return;
    if ($('search-toggle').getAttribute('aria-expanded') !== 'true') $('search-toggle').click();
    $<HTMLInputElement>('searchbar').focus();
  }, { signal });
  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      sidebarSearch.click();
    }
  }, { capture: true, signal });
  /** Localizes the search count after mdBook has rendered its results. */
  const searchCount = () => {
    const input = $<HTMLInputElement>('searchbar');
    if (input.value.trim()) $('searchresults-header').textContent = translate(lang, 'Search the book') + ' · ' + $('searchresults').children.length;
  };
  const searchChanged = () => setTimeout(searchCount, 0);
  const searchbar = $('searchbar');
  // mdBook searches on keyup; paste, voice input and IME completion use that same path.
  searchbar.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) searchbar.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
  }, { signal });
  searchbar.addEventListener('compositionend', () => searchbar.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })), { signal });
  // Escape's keydown already closes search; a later keyup must not start the old query again.
  searchbar.addEventListener('keyup', (event) => {
    if (event.key === 'Escape') { event.stopImmediatePropagation(); searchChanged(); }
  }, { capture: true, signal });
  searchbar.addEventListener('keyup', searchChanged, { signal });
  document.addEventListener('load', (event) => {
    if ((event.target as HTMLElement)?.id === 'search-index') searchChanged();
  }, { capture: true, signal });
  $('search-wrapper').addEventListener('click', (e) => { if (e.target === e.currentTarget) $('search-toggle').click(); }, { signal });
  return () => controller.abort();
}

/** Opens search results in `world`: the searcher prefixes their links with path_to_root. */
export function searchIn(world: World, lang: Language) {
  window.path_to_root = worldUrl(world, lang);
  for (const link of document.querySelectorAll<HTMLAnchorElement>('#searchresults a')) {
    link.href = worldUrl(world, lang, parseUrl(link.pathname).page) + link.search + link.hash;
  }
}
