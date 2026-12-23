// The page mdBook wrote at this address (theme/index.hbs), read once before React replaces it.
// It is the content of the pages mdBook adds beside the chapters, 404.html and print.html, and of
// any chapter when the book's JSON cannot be loaded. /magic/ pages have none.

import { useLayoutEffect } from 'react';

/** The page a path names: a directory stands for its index.html. */
export const pagePath = (pathname: string) => pathname.replace(/\/$/, '/index.html');

/** Loads this address as a new page. */
export function LoadPage() {
  useLayoutEffect(() => location.reload(), []);
  return null;
}

const main = document.querySelector('#root > main');

/** The page this document was loaded with, or undefined under /magic/. */
export const hostPage = main ? { pathname: pagePath(location.pathname), title: document.title.replace(/ - [^-]+$/, ''), html: main.innerHTML } : undefined;

/** Whether this document is mdBook's print page, the whole book on one page. */
export const printing = document.documentElement.hasAttribute('data-print');
