// The reader's preferences in localStorage 'alux-reader', shared by every edition (one origin), in
// the approved reader's format so existing visitors keep their choices:
// world, reading mode, text scale, music on/off, manual language, normalized progress per
// `<lang>:<page>` and bookmarks (an edition, a page path inside it and its title).
import { editionRoot, languages } from '../languages.ts';
import type { Language } from '../languages.ts';

export interface Bookmark {
  // Absent in bookmarks stored before editions were recorded; the first edition shown adopts them.
  lang?: Language;
  page: string;
  title: string;
}
export interface Prefs {
  world?: 'magic' | 'real';
  mode?: 'pages' | 'scroll';
  language?: Language;
  positions?: Record<string, number>;
  scale?: number;
  music?: boolean;
  bookmarks: Bookmark[];
}

/** Returns stored bookmarks as what they mean, at most one per edition and page: malformed entries
 * are dropped and the first bookmark of a page wins. */
export function bookmarksOf(value: unknown): Bookmark[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.filter((b): b is Bookmark => {
    if (!b || typeof b.page !== 'string' || typeof b.title !== 'string') return false;
    if (b.lang !== undefined && !languages.some((l) => l.code === b.lang)) return false;
    const key = (b.lang ?? '') + ':' + b.page;
    return !seen.has(key) && !!seen.add(key);
  });
}

/** Returns the bookmarks with those of no recorded edition assigned to `lang`, still one per page. */
export function adoptBookmarks(bookmarks: Bookmark[], lang: Language): Bookmark[] {
  return bookmarksOf(bookmarks.map((b) => (b.lang ? b : { ...b, lang })));
}

/** Returns the bookmarks of one edition. */
export function editionBookmarks(bookmarks: Bookmark[], lang: Language): Bookmark[] {
  return bookmarks.filter((b) => b.lang === lang);
}

/** Reads the preferences, dropping anything malformed. */
export function loadPrefs(): Prefs {
  try {
    const value = JSON.parse(localStorage.getItem('alux-reader') ?? '{}') as Partial<Prefs> | null;
    if (!value || typeof value !== 'object') return { bookmarks: [] };
    return {
      world: value.world === 'magic' ? 'magic' : 'real',
      mode: value.mode === 'scroll' ? 'scroll' : 'pages',
      language: languages.find((l) => l.code === value.language)?.code,
      scale: typeof value.scale === 'number' && Number.isFinite(value.scale) ? Math.min(1.5, Math.max(.7, value.scale)) : 1,
      music: typeof value.music === 'boolean' ? value.music : undefined,
      positions: Object.fromEntries(Object.entries(value.positions ?? {}).filter(
        ([, ratio]) => typeof ratio === 'number' && Number.isFinite(ratio) && ratio >= 0 && ratio <= 1)),
      bookmarks: bookmarksOf(value.bookmarks),
    };
  } catch {
    return { bookmarks: [] };
  }
}

/** Writes the preferences; storage may be unavailable (private windows), which only loses them. */
export function savePrefs(prefs: Prefs) {
  try { localStorage.setItem('alux-reader', JSON.stringify(prefs)); } catch {}
}

/** Returns whether `code` names an edition. */
export function isLanguage(code: string | undefined): code is Language {
  return languages.some((l) => l.code === code);
}

/** Returns the real world's URL of a page in an edition, at mdBook's own address. */
export function realUrl(lang: Language, page = 'index.html'): string {
  return editionRoot(lang) + page;
}

/** Returns the magic world's URL of a page in an edition. */
export function magicUrl(lang: Language, page = ''): string {
  return `/magic/${lang}/${page}`;
}
