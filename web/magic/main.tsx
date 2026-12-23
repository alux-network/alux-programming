// Entry of the reader, a React app that presents mdBook's book in two worlds. mdBook's own pages load
// it through /reader.js (theme/index.hbs) and /magic/ through magic/index.html; it reads the book as
// JSON (magic-book.ts) and styles it with mdBook's stylesheets, linked by both pages, and reader.css.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App.tsx';
import { applyTheme, storedTheme } from './chrome.ts';
// The KaTeX version mdbook-katex renders the book's math with (package.json pins it exactly).
import 'katex/dist/katex.min.css';
import './reader.css';

// The reader is read by day or by night only, before the first paint.
applyTheme(storedTheme());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter><App /></BrowserRouter>
  </StrictMode>,
);
