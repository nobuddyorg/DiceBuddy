// Writes out/precache.json, what public/sw.js precaches at install; `npm run build` runs it after `next build`.
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const STATIC_ROOT = '_next/static/';

// Pages that exist only as Next's own fallbacks: never navigated to.
const SKIPPED_PAGES = new Set(['404/', '_not-found/']);

/** A page's address for `file`, `session/index.html` → `session/`; undefined for anything that is not a page. */
function pageOf(file) {
  if (!file.endsWith('/index.html') || file.startsWith(STATIC_ROOT))
    return undefined;
  const page = file.slice(0, -'index.html'.length);
  return SKIPPED_PAGES.has(page) ? undefined : page;
}

/**
 * The manifest for `files` (paths relative to the export root), sorted so a build is reproducible:
 * the bundle without its source maps, every route's page and the payloads Next fetches on a client-side navigation,
 * so every area opens offline after the first visit, not only the ones visited.
 */
export function toManifest(files) {
  const bundle = files.filter(
    (file) => file.startsWith(STATIC_ROOT) && !file.endsWith('.map'),
  );
  const pages = files.map(pageOf).filter((page) => page !== undefined);
  const payloads = files.filter(
    (file) =>
      file.endsWith('.txt') &&
      !file.startsWith(STATIC_ROOT) &&
      file !== 'robots.txt' &&
      ![...SKIPPED_PAGES].some((page) => file.startsWith(page)),
  );
  return [...bundle, ...pages, ...payloads].sort();
}

/** Every file under `exportDirectory`, as a `/`-separated path relative to it. */
function listFiles(exportDirectory) {
  return readdirSync(exportDirectory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      relative(exportDirectory, resolve(entry.parentPath, entry.name))
        .split(sep)
        .join('/'),
    );
}

function main() {
  const exportDirectory = resolve(
    fileURLToPath(new URL('../out/', import.meta.url)),
  );
  const manifest = toManifest(listFiles(exportDirectory));
  if (manifest.length === 0) {
    throw new Error(`no ${STATIC_ROOT}** files under ${exportDirectory}`);
  }
  writeFileSync(
    resolve(exportDirectory, 'precache.json'),
    `${JSON.stringify(manifest)}\n`,
  );
  const bytes = manifest.reduce(
    (total, file) => total + statSync(resolve(exportDirectory, file)).size,
    0,
  );
  console.log(
    `precache.json: ${manifest.length} files, ${Math.round(bytes / 1024)} KiB to precache on the first visit`,
  );
}

// Run by `npm run build`; imported, for its test, it only exports.
if (process.argv[1] === fileURLToPath(import.meta.url)) main();
