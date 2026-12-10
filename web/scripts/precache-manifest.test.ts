import { describe, expect, it } from 'vitest';

import { toManifest } from './precache-manifest.mjs';

describe('toManifest', () => {
  it('keeps the hashed bundle, every page and its navigation payloads, and nothing else the export ships', () => {
    expect(
      toManifest([
        'index.html',
        'index.txt',
        'sw.js',
        'robots.txt',
        'site.webmanifest',
        'logo.svg',
        '404.html',
        '404/index.html',
        '_not-found/index.html',
        '_not-found/index.txt',
        'session/index.html',
        'session/index.txt',
        'session/__next.session.__PAGE__.txt',
        '_next/static/chunks/abc123.js',
        '_next/static/chunks/ghi789.css',
        '_next/static/media/font.woff2',
      ]),
    ).toEqual([
      '_next/static/chunks/abc123.js',
      '_next/static/chunks/ghi789.css',
      '_next/static/media/font.woff2',
      'index.txt',
      'session/',
      'session/__next.session.__PAGE__.txt',
      'session/index.txt',
    ]);
  });

  // A coverage build ships source maps beside every chunk; they would double what the first visit downloads.
  it('never lists a source map', () => {
    expect(
      toManifest([
        '_next/static/chunks/abc123.js',
        '_next/static/chunks/abc123.js.map',
      ]),
    ).toEqual(['_next/static/chunks/abc123.js']);
  });

  it('sorts, so the same export always gives the same manifest', () => {
    expect(
      toManifest(['_next/static/chunks/b.js', '_next/static/chunks/a.js']),
    ).toEqual(['_next/static/chunks/a.js', '_next/static/chunks/b.js']);
  });
});
