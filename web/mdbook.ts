// Runs mdBook for every edition: each edition's pages at <out>/<lang>, each edition's book for the
// magic world at <out>/magic/data/<lang>.json, and at <out>/<path> a moved page for every page the
// first edition (English) had there before editions moved under /<lang>/.
//
// Editions differ only in mdBook configuration, passed as MDBOOK_* environment overrides of
// book.toml; there is no per-language book.toml and no generated source tree. The translation
// itself happens inside mdBook, in the localize.ts preprocessor.
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { editionRoot, languages, readerName } from './languages.ts';

// The magic world's renderer; mdBook runs renderers in their destination, so the path is absolute.
const magicRenderer = fileURLToPath(new URL('./magic-book.ts', import.meta.url)).replaceAll('\\', '/');

/** Returns the page left at a first-edition page's old address `file`: it moves the visitor to the
 * page under the edition's root, keeping the query and fragment. */
export function movedPage(file: string): string {
  const target = editionRoot(languages[0].code) + file;
  // The script keeps the #fragment, which a refresh drops; the refresh serves visitors without scripts.
  return `<!DOCTYPE html>
<html lang="${languages[0].code}">
<head>
<meta charset="UTF-8">
<title>${target}</title>
<link rel="canonical" href="${target}">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0; url=${target}">
<script>location.replace(${JSON.stringify(target)} + location.search + location.hash)</script>
</head>
<body><a href="${target}">${target}</a></body>
</html>
`;
}

/** Runs `mdbook build` in the repository root with `env` overriding book.toml (MDBOOK_A__B = a.b). */
export function mdbook(env: Record<string, string> = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    const build = spawn('mdbook', ['build'], { stdio: 'inherit', env: { ...process.env, ...env } });
    build.on('error', reject);
    build.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`mdbook build exited with ${code}`))));
  });
}

/** Publishes an assembled sibling directory; a failed swap restores the previous output. */
export async function replaceDirectory(staged: string, out: string): Promise<void> {
  const backup = staged + '.previous';
  let previous = false;
  try {
    await rename(out, backup);
    previous = true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  try {
    await rename(staged, out);
  } catch (error) {
    if (previous) {
      try {
        await rename(backup, out);
      } catch (rollback) {
        // Keep the backup outside staged, so caller cleanup cannot delete the recovery copy.
        throw new AggregateError([error, rollback], `Output replacement failed; previous output retained at ${backup}`);
      }
    }
    throw error;
  }
  if (previous) {
    try {
      await rm(backup, { recursive: true, force: true, maxRetries: 5 });
    } catch (error) {
      // Publication has committed; cleanup must not suppress the dev caller's reload.
      console.warn(`Site published; could not remove previous output at ${backup}`, error);
    }
  }
}

/** Builds and assembles every edition before replacing `out` on the same filesystem. */
export async function buildBook(out = 'book/html'): Promise<void> {
  out = path.resolve(out);
  await mkdir(path.dirname(out), { recursive: true });
  const assembled = await mkdtemp(path.join(path.dirname(out), `.${path.basename(out)}-stage-`));
  const stage = await mkdtemp(path.join(tmpdir(), 'alux-book-'));
  try {
    for (const { code } of languages) {
      await mdbook({
        // Read by localize.ts and written to <html lang> by the template.
        MDBOOK_BOOK__LANGUAGE: code,
        MDBOOK_BOOK__TITLE: readerName(code),
        MDBOOK_BUILD__BUILD_DIR: path.join(stage, code),
        // mdBook's 404 page resolves its links against site-url.
        MDBOOK_OUTPUT__HTML__SITE_URL: editionRoot(code),
        MDBOOK_OUTPUT__MAGIC__COMMAND: `node "${magicRenderer}"`,
      });
    }
    // Finish all copying before touching the live output; the final swap only renames directories.
    for (const { code } of languages) {
      await cp(path.join(stage, code, 'html'), path.join(assembled, code), { recursive: true });
    }
    // Static hosts serve /404.html for any missing address; mdBook's own resolves against site-url.
    await cp(path.join(stage, languages[0].code, 'html', '404.html'), path.join(assembled, '404.html'));
    // Links shared before editions moved under /<lang>/ named the first edition's pages at the root.
    // The root index.html is the entrance and the root 404.html stays mdBook's.
    const first = path.join(stage, languages[0].code, 'html');
    for (const entry of await readdir(first, { recursive: true, withFileTypes: true })) {
      const file = path.relative(first, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/');
      if (!entry.isFile() || !file.endsWith('.html') || file === 'index.html' || file === '404.html') continue;
      await mkdir(path.dirname(path.join(assembled, file)), { recursive: true });
      await writeFile(path.join(assembled, file), movedPage(file));
    }
    // The magic world reads each edition's book from /magic/data/<lang>.json.
    for (const { code } of languages) {
      await cp(path.join(stage, code, 'magic', 'book.json'), path.join(assembled, 'magic', 'data', code + '.json'));
    }
    await replaceDirectory(assembled, out);
  } finally {
    await rm(assembled, { recursive: true, force: true });
    await rm(stage, { recursive: true, force: true });
  }
}
