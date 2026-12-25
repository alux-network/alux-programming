// Builds the site. mdBook renders every edition into book/html: its pages (theme/index.hbs) and each
// edition's book as JSON (/magic/data/<lang>.json). Vite then adds the reader app that presents
// both worlds, loaded by mdBook's pages as /reader.js and by magic/index.html under /magic/, and
// public/. In dev, Vite serves the app from source and book/html as it is, rebuilding the book
// when its sources change.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { HtmlTagDescriptor, Plugin, ViteDevServer } from 'vite';
import { defineConfig, normalizePath } from 'vite';
import type { MagicItem } from './web/magic-book.ts';
import { editionRoot, languages } from './web/languages.ts';
import { buildBook, replaceDirectory } from './web/mdbook.ts';

// Sources belong to this repository; the book and its output to the working directory, which the
// dev test points at a fixture book.
const project = dirname(fileURLToPath(import.meta.url));
const out = resolve('book/html');
const magicPage = join(project, 'magic/index.html');
const reader = join(project, 'web/reader.ts');
const bookSources = ['src', 'theme', 'book.toml', 'web/localize.ts', 'web/public-assets.ts', 'web/mdbook-assets.ts', 'web/mdbook.ts', 'web/magic-book.ts']
  .map((path) => normalizePath(resolve(path)));
const types: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.ttf': 'font/ttf', '.eot': 'application/vnd.ms-fontobject', '.txt': 'text/plain', '.xml': 'application/xml',
};

/** Copies the app's page to every route a visitor may open directly, so static hosting serves them:
 * the site root (the edition chooser) and every magic route. */
async function writeMagicRoutes(site: string) {
  const page = join(site, 'magic/index.html');
  await copyFile(page, join(site, 'index.html'));
  for (const file of await readdir(join(site, 'magic/data'))) {
    const lang = basename(file, '.json');
    const { items } = JSON.parse(await readFile(join(site, 'magic/data', file), 'utf8')) as { items: MagicItem[] };
    // The entrance (/magic/<lang>/) and every chapter at its mdBook path.
    const routes = ['index.html', ...items.flatMap((item) => 'path' in item ? [item.path] : [])];
    for (const route of new Set(routes)) {
      const target = join(site, 'magic', lang, route);
      await mkdir(dirname(target), { recursive: true });
      await copyFile(page, target);
    }
  }
}

/**
 * Returns mdBook's stylesheets and scripts as its built pages link them (content-hashed names),
 * root-absolute, for the magic world's page: the same CSS, code highlighting and search as the
 * book's own pages, whose template (theme/index.hbs) lists them.
 */
async function mdbookHead(site: string): Promise<HtmlTagDescriptor[]> {
  // mdBook's shared files are identical in every edition; the first edition's pages link them.
  const first = editionRoot(languages[0].code);
  const page = await readFile(join(site, first, 'index.html'), 'utf8');
  const head = page.slice(0, page.indexOf('</head>'));
  const absolute = (url: string) => /^(?:[a-z]+:|\/)/i.test(url) ? url : first + url.replace(/^\.\//, '');
  const tags: HtmlTagDescriptor[] = [];
  for (const [tag] of head.matchAll(/<link rel="stylesheet"[^>]*>/g)) {
    const attrs: Record<string, string> = {};
    for (const [, name, value] of tag.matchAll(/([a-z-]+)="([^"]*)"/g)) attrs[name!] = value!;
    attrs.href = absolute(attrs.href!);
    tags.push({ tag: 'link', attrs, injectTo: 'head-prepend' });
  }
  for (const [, src] of head.matchAll(/<script defer src="([^"]*)"/g)) {
    tags.push({ tag: 'script', attrs: { defer: true, src: absolute(src!) }, injectTo: 'head' });
  }
  return tags;
}

/** Vite plugin that owns the mdBook part of the site. */
function mdbook(): Plugin {
  let serving = false;
  let destination = out;
  let staged: string | undefined;
  let written = false;
  let building: Promise<void> | null = null;
  let again = false;
  // One book build at a time; changes during a build queue a single further build.
  async function rebuild(server: ViteDevServer, initial = false) {
    if (building) return void (again = true);
    building = buildBook(out);
    try {
      await building;
      server.ws.send({ type: 'full-reload' });
    } catch (error) {
      if (initial) throw error;
      server.config.logger.error(error instanceof Error ? error.message : String(error));
    } finally {
      building = null;
    }
    if (again) {
      again = false;
      await rebuild(server, initial);
    }
  }
  return {
    name: 'mdbook',
    async config(config, { command }) {
      serving = command === 'serve';
      if (serving) return;
      // The output directory may be overridden (the build test builds into temporary ones).
      destination = resolve(config.build?.outDir ?? out);
      await mkdir(dirname(destination), { recursive: true });
      staged = await mkdtemp(join(dirname(destination), `.${basename(destination)}-site-`));
      return { build: { outDir: staged } };
    },
    // The magic world's page links the book's own stylesheets and highlight.js.
    transformIndexHtml: {
      order: 'pre',
      handler: async (html, context) => context.filename.endsWith('magic/index.html') ? { html, tags: await mdbookHead(staged ?? out) } : html,
    },
    // `vite build`: the book first, then Vite bundles the app and copies public/ into it.
    async buildStart() {
      if (serving || this.meta.watchMode) return;
      await buildBook(staged!);
    },
    // Publish only after both the book and Vite's bundle/public files have finished.
    writeBundle() {
      written = true;
    },
    async buildEnd(error) {
      if (error && staged) await rm(staged, { recursive: true, force: true });
    },
    async closeBundle() {
      if (!staged) return;
      try {
        if (written) {
          await writeMagicRoutes(staged);
          await replaceDirectory(staged, destination);
        }
      } finally {
        await rm(staged, { recursive: true, force: true });
      }
    },
    // mdBook's pages load the app by its built name; in dev that is its source.
    resolveId(id) {
      if (serving && id === '/reader.js') return reader;
    },
    // `vite` (npm start): build the book now and again whenever a book source changes.
    async configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const path = decodeURIComponent(new URL(request.url ?? '/', 'http://dev').pathname);
        // The site root and every page of the magic world are the app; React Router reads the path.
        if (path === '/' || path === '/index.html' || path.startsWith('/magic/') && !path.startsWith('/magic/data/') && (!extname(path) || path.endsWith('.html'))) {
          request.url = '/magic/index.html';
          return next();
        }
        // Everything else mdBook wrote is served as it is, its pages with Vite's reload client.
        let file = join(out, path);
        if (!file.startsWith(out) || !existsSync(file)) return next();
        if (statSync(file).isDirectory()) file = join(file, 'index.html');
        if (!existsSync(file)) return next();
        response.setHeader('Content-Type', types[extname(file)] ?? 'application/octet-stream');
        if (extname(file) !== '.html') return void createReadStream(file).pipe(response);
        response.end(await server.transformIndexHtml(path, await readFile(file, 'utf8')));
      });
      server.watcher.add(bookSources);
      server.watcher.on('all', (_, file) => {
        file = normalizePath(file);
        if (bookSources.some((source) => file === source || file.startsWith(source + '/'))) void rebuild(server);
      });
      await rebuild(server, true);
    },
  };
}

export default defineConfig({
  root: project,
  publicDir: join(project, 'public'),
  appType: 'mpa',
  preview: { headers: { 'Cache-Control': 'no-store' } },
  // The book build rewrites book/; the plugin reloads once it has finished instead. Watching the
  // directories it assembles there would lock them on Windows, and the final rename would fail.
  // ALUX_DEV_HOST lets a container listen beyond its loopback (see .devcontainer/devcontainer.json).
  server: { host: process.env.ALUX_DEV_HOST, port: 3478, strictPort: true, watch: { ignored: [dirname(out) + '/**'] } },
  build: {
    outDir: out,
    emptyOutDir: false,
    // The reader's stylesheet ships as written: the minifier merges prefixed declarations
    // (it drops backdrop-filter beside -webkit-backdrop-filter, so Chromium stops blurring).
    cssMinify: false,
    rollupOptions: {
      input: { magic: magicPage, reader },
      output: {
        // reader.js has a fixed name, linked by theme/index.hbs.
        entryFileNames: (chunk) => chunk.name === 'reader' ? 'reader.js' : 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
  plugins: [mdbook()],
});
