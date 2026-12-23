// The reader's preferences in localStorage 'alux-reader', shared by every edition (one origin), in
// the approved reader's format so existing visitors keep their choices:
// world, reading mode, text scale, music on/off, manual language, normalized progress per
// `<lang>:<page>` and bookmarks (a page path inside the edition and its title).
import { languages } from '../languages.ts';
import type { Language } from '../languages.ts';

export interface Bookmark {
  page: string;
  title: string;
}
export interface Prefs {
  world?: World;
  mode?: 'pages' | 'scroll';
  language?: Language;
  positions?: Record<string, number>;
  scale?: number;
  music?: boolean;
  bookmarks: Bookmark[];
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
      // One bookmark per page, whatever was stored.
      bookmarks: Array.isArray(value.bookmarks) ? value.bookmarks.filter(
        (b, i, all): b is Bookmark => !!b && typeof b.page === 'string' && typeof b.title === 'string' &&
          all.findIndex((other) => other?.page === b.page) === i) : [],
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

export type World = 'magic' | 'real';

/** Returns the URL of a page in an edition: the real world's pages are at mdBook's own addresses,
 * with English at the root, and the magic world's under /magic/<lang>/. */
export function worldUrl(world: World, lang: Language, page = ''): string {
  return (world === 'magic' ? `/magic/${lang}/` : lang === 'en' ? '/' : `/${lang}/`) + page;
}

/** Reads a URL path back into its world, edition and page; /magic/ without an edition has no lang. */
export function parseUrl(pathname: string): { world: World; lang?: Language; page: string } {
  const [first = '', ...rest] = pathname.slice(1).split('/');
  if (first === 'magic') {
    const [lang, ...page] = rest;
    return { world: 'magic', lang: isLanguage(lang) ? lang : undefined, page: page.join('/') };
  }
  const translated = isLanguage(first) && first !== 'en';
  return { world: 'real', lang: translated ? first : 'en', page: (translated ? rest.join('/') : pathname.slice(1)) || 'index.html' };
}

/** Records an explicit choice of world: it opens with its own music, on in magic and off in real. */
export function chooseWorld(prefs: Prefs, world: World) {
  prefs.world = world;
  prefs.music = world === 'magic';
  savePrefs(prefs);
}

/** Returns whether this tab has passed the entrance; without storage it is never shown. */
export function hasEntered(): boolean {
  try { return !!sessionStorage.getItem('alux-entered'); } catch { return true; }
}

/** Records that this tab has passed the entrance. */
export function enter() {
  try { sessionStorage.setItem('alux-entered', '1'); } catch {}
}
