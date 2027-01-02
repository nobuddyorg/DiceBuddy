import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { request as httpRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { exportServer, fileFor } from './serve-export.mjs';

let root: string;
let server: Server;
let origin: string;

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'serve-export-'));
  writeFileSync(join(root, 'index.html'), '<p>start</p>');
  writeFileSync(join(root, '404.html'), '<p>not here</p>');
  mkdirSync(join(root, 'session'));
  writeFileSync(join(root, 'session', 'index.html'), '<p>session</p>');
  // Big enough that a response cannot leave in one write, so a hang-up comes while the file is still open.
  writeFileSync(join(root, 'big.js'), 'x'.repeat(4 * 1024 * 1024));
  writeFileSync(join(root, 'dot.png'), 'not really');
  server = exportServer(root, '/Base');
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
  rmSync(root, { recursive: true, force: true });
});

function get(path: string, headers: Record<string, string> = {}) {
  return fetch(`${origin}${path}`, { headers, redirect: 'manual' });
}

/** Open descriptors of this process, where the system lists them. */
function openFiles(): number {
  return readdirSync('/proc/self/fd').length;
}

describe('fileFor', () => {
  it('maps a path under the base path into the root, and nothing else', () => {
    expect(fileFor('/srv', '/Base', '/Base/a/b.js')).toBe('/srv/a/b.js');
    expect(fileFor('/srv', '/Base', '/Base')).toBe('/srv');
    expect(fileFor('/srv', '/Base', '/Based/a.js')).toBeUndefined();
    expect(fileFor('/srv', '/Base', '/a.js')).toBeUndefined();
    expect(fileFor('/srv', '/Base', '/Base/%2e%2e/etc/passwd')).toBeUndefined();
    expect(fileFor('/srv', '/Base', '/Base/%E0%A4%A')).toBeUndefined();
    expect(fileFor('/srv', '', '/a.js')).toBe('/srv/a.js');
  });
});

describe('exportServer', () => {
  it('serves pages and files under the base path with their types', async () => {
    const start = await get('/Base/');
    expect(start.status).toBe(200);
    expect(start.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(await start.text()).toBe('<p>start</p>');
    const page = await get('/Base/session/');
    expect(await page.text()).toBe('<p>session</p>');
    const script = await get('/Base/big.js');
    expect(script.headers.get('content-type')).toBe(
      'text/javascript; charset=utf-8',
    );
    expect(script.headers.get('content-length')).toBe(String(4 * 1024 * 1024));
    expect((await script.text()).length).toBe(4 * 1024 * 1024);
  });

  it('moves a folder without its slash to the one with it, keeping the query', async () => {
    const moved = await get('/Base/session?x=1');
    expect(moved.status).toBe(301);
    expect(moved.headers.get('location')).toBe('/Base/session/?x=1');
    expect((await get('/Base')).headers.get('location')).toBe('/Base/');
  });

  it('answers what is not there, or outside the base path, with the 404 page', async () => {
    for (const path of [
      '/',
      '/Base/nothing.js',
      '/index.html',
      '/Base/%2e%2e/',
    ]) {
      const missing = await get(path);
      expect(missing.status, path).toBe(404);
      expect(await missing.text()).toBe('<p>not here</p>');
    }
  });

  it('answers a copy the browser still has with 304, and only methods that read', async () => {
    const first = await get('/Base/');
    await first.text();
    const etag = first.headers.get('etag') ?? '';
    expect(etag).toMatch(/^".+"$/);
    const again = await get('/Base/', { 'If-None-Match': etag });
    expect(again.status).toBe(304);
    expect(await again.text()).toBe('');
    expect((await get('/Base/', { 'If-None-Match': '"other"' })).status).toBe(
      200,
    );
    const head = await fetch(`${origin}/Base/`, { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(head.headers.get('content-length')).toBe('12');
    expect((await fetch(`${origin}/Base/`, { method: 'POST' })).status).toBe(
      405,
    );
  });

  it('compresses text when asked to, as Pages does, and nothing else', async () => {
    const zipping = exportServer(root, '/Base', { gzip: true });
    await new Promise<void>((done) => zipping.listen(0, '127.0.0.1', done));
    const base = `http://127.0.0.1:${(zipping.address() as AddressInfo).port}/Base`;
    try {
      const script = await fetch(`${base}/big.js`);
      expect(script.headers.get('content-encoding')).toBe('gzip');
      expect((await script.text()).length).toBe(4 * 1024 * 1024);
      const image = await fetch(`${base}/dot.png`);
      expect(image.headers.get('content-encoding')).toBeNull();
      await image.arrayBuffer();
      const plain = await fetch(`${base}/`, {
        headers: { 'Accept-Encoding': 'identity' },
      });
      expect(plain.headers.get('content-encoding')).toBeNull();
      expect(await plain.text()).toBe('<p>start</p>');
    } finally {
      zipping.closeAllConnections();
      await new Promise((done) => zipping.close(done));
    }
  });

  // `serve` leaked a descriptor on each of these, and a long e2e run died of EMFILE.
  it.runIf(existsSync('/proc/self/fd'))(
    'leaves no file open after revalidations and hang-ups',
    async () => {
      const whole = await get('/Base/big.js');
      await whole.arrayBuffer();
      const etag = whole.headers.get('etag') ?? '';
      const before = openFiles();
      for (let round = 0; round < 50; round++) {
        const unchanged = await get('/Base/big.js', { 'If-None-Match': etag });
        expect(unchanged.status).toBe(304);
        await new Promise<void>((done) => {
          const hungUp = httpRequest(`${origin}/Base/big.js`, (response) => {
            response.once('data', () => {
              hungUp.destroy();
              done();
            });
          });
          hungUp.end();
        });
      }
      // The server notices a hang-up a moment later.
      await expect
        .poll(openFiles, { timeout: 5_000 })
        .toBeLessThanOrEqual(before + 5);
    },
  );
});
