// Chooses what an address shows. Every address is a page mdBook also wrote, or its magic counterpart,
// so plain browser history and static hosting suffice:
//   /                      the entrance, in the visitor's edition
//   /<lang>/<path>         a chapter in the real world, at mdBook's own address
//   /magic/<lang>/<path>   the same chapter in the magic world
//   /<lang>/               the entrance until this tab has passed it, then the first page
//   /magic/<lang>/         the entrance
// Any other address shows the 404 page a static host serves there, or returns to the root.
import { Navigate, useLocation } from 'react-router';
import { ChooseEdition, Gateway } from './Gateway.tsx';
import { hostPage, LoadPage, pagePath } from './host.ts';
import { hasEntered, loadPrefs, parseUrl, worldUrl } from './prefs.ts';
import { Reader } from './Reader.tsx';
import { searchBound } from './search.ts';

// Back and Forward keep the reader in the world last chosen, whichever world the chapter was read in.
// This runs before the router, which starts listening when it is mounted, so it reads this address.
addEventListener('popstate', () => {
  const { pathname, search, hash } = location;
  const { world, lang, page } = parseUrl(pathname);
  const saved = loadPrefs().world;
  if (!lang || !page || hash === '#worlds' || !saved || saved === world || !pathname.endsWith('.html')) return;
  history.replaceState(history.state, '', worldUrl(saved, lang, page) + search + hash);
});

/** Renders the entrance or the chapter at the current address. */
export function App() {
  const { pathname, hash } = useLocation();
  const { world, lang, page } = parseUrl(pathname);
  if (!lang) {
    // mdBook's root 404 page is the English edition's.
    if (hostPage?.pathname === pagePath(pathname)) return <Reader world={world} lang="en" page={page} />;
    if (pathname !== '/') return <Navigate to="/" replace />;
    return searchBound() ? <LoadPage /> : <ChooseEdition />;
  }
  const entrance = world === 'magic' ? !page : page === 'index.html' && (hash === '#worlds' || !hasEntered());
  // mdBook's search serves one edition's chapters from its first use until the page unloads, so
  // coming back to the entrance, or to another edition through history, is a page load.
  const bound = searchBound();
  if (bound && (entrance || lang !== bound)) return <LoadPage />;
  return entrance ? <Gateway world={world} lang={lang} /> : <Reader world={world} lang={lang} page={page} />;
}
