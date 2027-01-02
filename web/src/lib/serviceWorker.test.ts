import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

import { describe, expect, it, vi } from 'vitest';

// public/sw.js, run as a browser would: a script with `self`, `caches` and `fetch` as its globals. The fakes below keep
// what the worker relies on: a cache per name, addAll that stores all or nothing, match by URL with or without the query.
const SOURCE = readFileSync(
  new URL('../../public/sw.js', import.meta.url),
  'utf8',
);
const ORIGIN = 'https://example.test';
const SCOPE = `${ORIGIN}/DiceBuddy/`;

type Handler = (event: unknown) => void;
type Fetch = (request: Request | string) => Promise<Response>;

function urlOf(request: Request | string): string {
  return typeof request === 'string' ? request : request.url;
}

/** The URL a cache files a request under: the Cache API never looks at the fragment. */
function keyOf(request: Request | string): string {
  const url = new URL(urlOf(request));
  url.hash = '';
  return url.href;
}

function withoutQuery(url: string): string {
  const parsed = new URL(url);
  parsed.search = '';
  return parsed.href;
}

class FakeCache {
  readonly entries = new Map<string, Response>();

  constructor(private readonly network: { fetch: Fetch }) {}

  async put(request: Request | string, response: Response) {
    this.entries.set(keyOf(request), response);
  }

  async match(request: Request | string, options?: { ignoreSearch?: boolean }) {
    const url = keyOf(request);
    const hit = this.entries.get(url);
    if (hit || !options?.ignoreSearch) return hit?.clone();
    for (const [key, response] of this.entries)
      if (withoutQuery(key) === withoutQuery(url)) return response.clone();
    return undefined;
  }

  async addAll(urls: string[]) {
    const responses = await Promise.all(
      urls.map((url) => this.network.fetch(url)),
    );
    if (responses.some((response) => !response.ok))
      throw new TypeError('addAll: a response was not ok');
    responses.forEach((response, index) =>
      this.entries.set(urls[index], response),
    );
  }
}

class FakeCacheStorage {
  readonly stores = new Map<string, FakeCache>();

  constructor(private readonly network: { fetch: Fetch }) {}

  async open(name: string) {
    let cache = this.stores.get(name);
    if (!cache) {
      cache = new FakeCache(this.network);
      this.stores.set(name, cache);
    }
    return cache;
  }

  async keys() {
    return [...this.stores.keys()];
  }

  async delete(name: string) {
    return this.stores.delete(name);
  }

  async match(request: Request | string) {
    for (const cache of this.stores.values()) {
      const hit = await cache.match(request);
      if (hit) return hit;
    }
    return undefined;
  }
}

/** A site that answers every path in `files` with its text, and 404 for the rest; `online` false makes every fetch fail. */
function fakeSite(files: Record<string, string>) {
  const site = {
    online: true,
    requests: [] as string[],
    fetch: vi.fn(async (request: Request | string) => {
      const url = urlOf(request);
      site.requests.push(url);
      if (!site.online) throw new TypeError('Failed to fetch');
      const path = new URL(url).pathname.replace('/DiceBuddy/', '');
      const body = files[path];
      return body === undefined
        ? new Response('missing', { status: 404 })
        : new Response(body, { status: 200 });
    }),
  };
  return site;
}

const MANIFEST = [
  '_next/static/chunks/app.js',
  'session/',
  'session/index.txt',
];

const SITE_FILES: Record<string, string> = {
  '': 'start page',
  'site.webmanifest': '{}',
  'logo.svg': '<svg/>',
  'favicon.ico': 'icon',
  'icon-192-v2.png': 'png',
  'precache.json': JSON.stringify(MANIFEST),
  '_next/static/chunks/app.js': 'bundle',
  'session/': 'session page',
  'session/index.txt': 'payload',
};

/** Loads the worker of build `build` against `site`, with `caches` already holding what an earlier build left. */
function loadWorker(
  site: ReturnType<typeof fakeSite>,
  build: string | null = 'b2',
  caches = new FakeCacheStorage(site),
) {
  const handlers = new Map<string, Handler>();
  const self = {
    location: new URL(
      build === null ? `${SCOPE}sw.js` : `${SCOPE}sw.js?build=${build}`,
    ),
    registration: { scope: SCOPE },
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn(async () => undefined) },
    addEventListener: (type: string, handler: Handler) =>
      handlers.set(type, handler),
  };
  const quiet = { ...console, warn: vi.fn() };
  runInNewContext(SOURCE, {
    self,
    caches,
    fetch: site.fetch,
    console: quiet,
    URL,
    URLSearchParams,
    Response,
  });

  /** Fires a lifecycle event; resolves or rejects as the promise the worker handed to waitUntil does. */
  async function lifecycle(type: 'install' | 'activate') {
    let pending: Promise<unknown> = Promise.resolve();
    handlers.get(type)?.({
      waitUntil: (promise: Promise<unknown>) => (pending = promise),
    });
    await pending;
  }

  /** Fires a fetch; the worker's response, or undefined when it leaves the request to the browser. */
  async function request(url: string, init?: RequestInit) {
    let response: Promise<Response> | undefined;
    handlers.get('fetch')?.({
      request: new Request(url, init),
      respondWith: (promise: Promise<Response>) => (response = promise),
    });
    return response;
  }

  return { self, caches, lifecycle, request, warn: quiet.warn };
}

const buildCache = (caches: FakeCacheStorage, build = 'b2') =>
  caches.stores.get(`dicebuddy-${build}`);

describe('installing', () => {
  it('precaches the start page, the icons and every file the manifest names, under the scope, in its build’s cache', async () => {
    const site = fakeSite(SITE_FILES);
    const worker = loadWorker(site);
    await worker.lifecycle('install');
    expect(worker.self.skipWaiting).toHaveBeenCalled();
    expect(site.requests).toContain(`${SCOPE}precache.json?build=b2`);
    expect(
      [...(buildCache(worker.caches)?.entries.keys() ?? [])].sort(),
    ).toEqual(
      [
        SCOPE,
        `${SCOPE}_next/static/chunks/app.js`,
        `${SCOPE}favicon.ico`,
        `${SCOPE}icon-192-v2.png`,
        `${SCOPE}logo.svg`,
        `${SCOPE}session/`,
        `${SCOPE}session/index.txt`,
        `${SCOPE}site.webmanifest`,
      ].sort(),
    );
  });

  it('fails when a file it must precache does not come, so the build before keeps its cache and its control', async () => {
    const files = { ...SITE_FILES };
    delete files['session/index.txt'];
    const worker = loadWorker(fakeSite(files));
    await expect(worker.lifecycle('install')).rejects.toThrow();
  });

  it('fails when the network drops in the middle of an update', async () => {
    const site = fakeSite(SITE_FILES);
    const worker = loadWorker(site);
    // The manifest comes, then the connection goes.
    site.fetch.mockImplementation(async (request) => {
      if (urlOf(request).includes('precache.json'))
        return new Response(JSON.stringify(MANIFEST));
      throw new TypeError('Failed to fetch');
    });
    await expect(worker.lifecycle('install')).rejects.toThrow(
      'Failed to fetch',
    );
  });

  it('fails when the manifest itself cannot be fetched', async () => {
    const site = fakeSite(SITE_FILES);
    site.online = false;
    await expect(loadWorker(site).lifecycle('install')).rejects.toThrow(
      'Failed to fetch',
    );
  });

  it('fails on a manifest that is not a list', async () => {
    const site = fakeSite({ ...SITE_FILES, 'precache.json': '{"a":1}' });
    await expect(loadWorker(site).lifecycle('install')).rejects.toThrow(
      'is not a list',
    );
  });

  it('installs without precaching where no manifest is served (`next dev`), and caches as the app is used', async () => {
    const files = { ...SITE_FILES };
    delete files['precache.json'];
    const worker = loadWorker(fakeSite(files));
    await worker.lifecycle('install');
    expect(worker.warn).toHaveBeenCalled();
    expect(buildCache(worker.caches)?.entries.size ?? 0).toBe(0);
  });

  it('names an old page’s plain sw.js cache after no build', async () => {
    const worker = loadWorker(fakeSite(SITE_FILES), null);
    await worker.lifecycle('install');
    expect([...worker.caches.stores.keys()]).toEqual(['dicebuddy-unversioned']);
  });
});

describe('activating', () => {
  it('deletes the caches of older builds but the last, keeps the skins’ fonts and other sites’ caches, and takes over open pages', async () => {
    const site = fakeSite(SITE_FILES);
    const caches = new FakeCacheStorage(site);
    for (const name of [
      'dicebuddy-unversioned',
      'dicebuddy-skins-v1',
      'dicebuddy-b0',
      'other-site-cache',
      'dicebuddy-b1',
    ])
      await caches.open(name);
    const worker = loadWorker(site, 'b2', caches);
    await worker.lifecycle('install');
    await worker.lifecycle('activate');
    expect([...caches.stores.keys()].sort()).toEqual([
      'dicebuddy-b1',
      'dicebuddy-b2',
      'dicebuddy-skins-v1',
      'other-site-cache',
    ]);
    expect(worker.self.clients.claim).toHaveBeenCalled();
  });

  it('keeps every cache on a first install, when there is no build before', async () => {
    const site = fakeSite(SITE_FILES);
    const caches = new FakeCacheStorage(site);
    await caches.open('dicebuddy-skins-v1');
    const worker = loadWorker(site, 'b1', caches);
    await worker.lifecycle('install');
    await worker.lifecycle('activate');
    expect([...caches.stores.keys()].sort()).toEqual([
      'dicebuddy-b1',
      'dicebuddy-skins-v1',
    ]);
  });

  it('after a deploy, still serves a page of the build before the chunks it loads late, which the site no longer has', async () => {
    const oldSite = fakeSite({
      ...SITE_FILES,
      'precache.json': JSON.stringify([
        ...MANIFEST,
        '_next/static/chunks/old-stage.js',
      ]),
      '_next/static/chunks/old-stage.js': 'old three.js chunk',
    });
    const caches = new FakeCacheStorage(oldSite);
    const before = loadWorker(oldSite, 'b1', caches);
    await before.lifecycle('install');
    await before.lifecycle('activate');

    // The deploy: the site now serves only build b2, whose worker takes over the open page of b1.
    const newSite = fakeSite(SITE_FILES);
    const after = loadWorker(newSite, 'b2', caches);
    await after.lifecycle('install');
    await after.lifecycle('activate');
    const late = await after.request(
      `${SCOPE}_next/static/chunks/old-stage.js`,
    );
    expect(late?.status).toBe(200);
    expect(await late?.text()).toBe('old three.js chunk');

    // The deploy after that lets the build before last go.
    const third = loadWorker(newSite, 'b3', caches);
    await third.lifecycle('install');
    await third.lifecycle('activate');
    expect(caches.stores.has('dicebuddy-b1')).toBe(false);
    expect(caches.stores.has('dicebuddy-b2')).toBe(true);
  });
});

describe('fetching', () => {
  async function installed() {
    const site = fakeSite({
      ...SITE_FILES,
      'skins/fonts/ocean.woff2': 'font',
      '_next/static/chunks/late.js': 'late chunk',
    });
    const worker = loadWorker(site);
    await worker.lifecycle('install');
    site.requests.length = 0;
    return { site, worker };
  }

  it('serves the hashed bundle from the cache without asking the network', async () => {
    const { site, worker } = await installed();
    const response = await worker.request(
      `${SCOPE}_next/static/chunks/app.js#boot`,
    );
    expect(await response?.text()).toBe('bundle');
    expect(site.requests).toEqual([]);
  });

  it('fetches a hashed file it does not have, and keeps it', async () => {
    const { site, worker } = await installed();
    const url = `${SCOPE}_next/static/chunks/late.js`;
    expect(await (await worker.request(url))?.text()).toBe('late chunk');
    site.online = false;
    expect(await (await worker.request(url))?.text()).toBe('late chunk');
  });

  it('keeps a skin’s font in the skins’ cache, which outlives builds', async () => {
    const { site, worker } = await installed();
    const url = `${SCOPE}skins/fonts/ocean.woff2`;
    expect(await (await worker.request(url))?.text()).toBe('font');
    await Promise.resolve();
    expect(
      worker.caches.stores.get('dicebuddy-skins-v1')?.entries.has(url),
    ).toBe(true);
    site.online = false;
    expect(await (await worker.request(url))?.text()).toBe('font');
  });

  it('asks the network first for pages, and keeps what it got for offline', async () => {
    const { site, worker } = await installed();
    const page = await worker.request(SCOPE);
    expect(await page?.text()).toBe('start page');
    expect(site.requests).toEqual([SCOPE]);
    site.online = false;
    expect(await (await worker.request(SCOPE))?.text()).toBe('start page');
  });

  it('offline, answers a page asked with a query (a shared link, a client-side navigation) with the one it has', async () => {
    const { site, worker } = await installed();
    site.online = false;
    const page = await worker.request(`${SCOPE}session/?_rsc=abc`);
    expect(await page?.text()).toBe('session page');
  });

  it('offline, fails a page it never had as the network would', async () => {
    const { site, worker } = await installed();
    site.online = false;
    await expect(worker.request(`${SCOPE}nowhere/`)).rejects.toThrow(
      'Failed to fetch',
    );
  });

  it('does not keep an error page', async () => {
    const { worker } = await installed();
    const gone = await worker.request(`${SCOPE}gone/`);
    expect(gone?.status).toBe(404);
    expect(buildCache(worker.caches)?.entries.has(`${SCOPE}gone/`)).toBe(false);
  });

  it('leaves other methods and other origins to the browser', async () => {
    const { site, worker } = await installed();
    expect(
      await worker.request(SCOPE, { method: 'POST', body: 'x' }),
    ).toBeUndefined();
    expect(await worker.request('https://elsewhere.test/a.js')).toBeUndefined();
    expect(site.requests).toEqual([]);
  });
});
