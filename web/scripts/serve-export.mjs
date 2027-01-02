// Serves out/ under the base path playwright.config.ts passes (`<port> [basePath] [--gzip]`), as GitHub Pages does; at `/` it 404s.
//
// Its own few lines of node:http rather than `serve`: serve-handler opens a read stream before it checks If-None-Match
// and never closes it on a 304, and pipes without destroying the file when the browser hangs up. A suite that reloads
// and closes pages for a quarter of an hour leaks a descriptor each time, until the server dies with EMFILE and every
// test after it fails to connect. Here a 304 opens nothing, and pipeline() closes the file however the response ends.
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { createGzip } from 'node:zlib';

const TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff2': 'font/woff2',
};

/** What Pages compresses: text, not the images and fonts that already are. */
const COMPRESSED = new Set([
  '.css',
  '.html',
  '.js',
  '.json',
  '.svg',
  '.txt',
  '.webmanifest',
]);

/** The file a request path names under `root`, or undefined when it is outside the base path or escapes the root. */
export function fileFor(root, basePath, pathname) {
  let path;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    return undefined;
  }
  if (basePath) {
    if (path !== basePath && !path.startsWith(`${basePath}/`)) return undefined;
    path = path.slice(basePath.length);
  }
  const file = resolve(root, `.${path}`);
  return file === root || file.startsWith(`${root}${sep}`) ? file : undefined;
}

/** What is at `file`: the file itself, a directory's index.html, or nothing. */
async function lookUp(file) {
  const found = await stat(file).catch(() => undefined);
  if (found?.isFile()) return { file, stats: found };
  if (found?.isDirectory()) {
    const index = resolve(file, 'index.html');
    const indexStats = await stat(index).catch(() => undefined);
    if (indexStats?.isFile())
      return { file: index, stats: indexStats, directory: true };
  }
  return undefined;
}

async function send(request, response, status, file, stats, gzip) {
  const etag = `"${stats.size.toString(16)}-${stats.mtimeMs.toString(16)}"`;
  response.setHeader(
    'Content-Type',
    TYPES[extname(file)] ?? 'application/octet-stream',
  );
  response.setHeader('ETag', etag);
  response.setHeader('Last-Modified', stats.mtime.toUTCString());
  // As Pages: the browser may keep a copy, and asks again before it uses it.
  response.setHeader('Cache-Control', 'no-cache');
  if (status === 200 && request.headers['if-none-match'] === etag) {
    response.writeHead(304).end();
    return;
  }
  const compress =
    gzip &&
    COMPRESSED.has(extname(file)) &&
    /\bgzip\b/.test(request.headers['accept-encoding'] ?? '');
  if (compress) response.setHeader('Content-Encoding', 'gzip');
  else response.setHeader('Content-Length', stats.size);
  response.writeHead(status);
  if (request.method === 'HEAD') {
    response.end();
    return;
  }
  // Closes the file when the response finishes, fails or the browser hangs up.
  const body = createReadStream(file);
  await (
    compress ? pipeline(body, createGzip(), response) : pipeline(body, response)
  ).catch(() => undefined);
}

/**
 * A server for the export at `root`, under `basePath` (`/DiceBuddy`, or empty for the root). `gzip` compresses as Pages
 * does, which Lighthouse needs to judge the download; the e2e suite does without the work.
 */
export function exportServer(root, basePath, { gzip = false } = {}) {
  const notFound = resolve(root, '404.html');
  return createServer(async (request, response) => {
    try {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.writeHead(405, { Allow: 'GET, HEAD' }).end();
        return;
      }
      const url = new URL(request.url ?? '/', 'http://localhost');
      const file = fileFor(root, basePath, url.pathname);
      const found = file === undefined ? undefined : await lookUp(file);
      if (found?.directory && !url.pathname.endsWith('/')) {
        // As Pages: a folder's address without its slash moves to the one with it.
        response
          .writeHead(301, { Location: `${url.pathname}/${url.search}` })
          .end();
        return;
      }
      if (found) {
        await send(request, response, 200, found.file, found.stats, gzip);
        return;
      }
      const notFoundStats = await stat(notFound).catch(() => undefined);
      if (notFoundStats)
        await send(request, response, 404, notFound, notFoundStats, gzip);
      else response.writeHead(404).end();
    } catch {
      if (!response.headersSent) response.writeHead(500);
      response.end();
    }
  });
}

function main() {
  const webDirectory = fileURLToPath(new URL('..', import.meta.url));
  const port = Number(process.argv[2] ?? 4173);
  const basePath = (process.argv[3] ?? '').replace(/\/$/, '');
  const root = resolve(webDirectory, 'out');
  const server = exportServer(
    root,
    basePath ? `/${basePath.replace(/^\//, '')}` : '',
    { gzip: process.argv.includes('--gzip') },
  );
  server.listen(port, '127.0.0.1', () => {
    console.log(`Serving ${root} at http://127.0.0.1:${port}${basePath}/`);
  });
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.on(signal, () => server.close(() => process.exit(0)));
}

// Run by playwright.config.ts; imported, for its test, it only exports.
if (process.argv[1] === fileURLToPath(import.meta.url)) main();
