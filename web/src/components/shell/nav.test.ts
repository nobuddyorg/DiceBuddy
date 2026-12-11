import { describe, expect, it } from 'vitest';

import { DEFAULT_FEATURES } from '@/storage/schema';

import { AREAS, isInArea, transitionFor, visibleAreas } from './nav';

const hrefs = (features = DEFAULT_FEATURES) =>
  visibleAreas(features).map((area) => area.href);

describe('visibleAreas', () => {
  it('shows only the core areas on a first visit', () => {
    expect(hrefs()).toEqual(['/', '/session/', '/calculator/']);
  });

  it('adds Dice and Learn when their extras are on', () => {
    expect(hrefs({ ...DEFAULT_FEATURES, diceWorkshop: true })).toEqual([
      '/',
      '/session/',
      '/calculator/',
      '/dice/',
    ]);
    expect(
      hrefs({ ...DEFAULT_FEATURES, diceWorkshop: true, learn: true }),
    ).toEqual(AREAS.map((area) => area.href));
  });

  it('ignores extras that have no area', () => {
    expect(hrefs({ ...DEFAULT_FEATURES, stats: true, share: true })).toEqual(
      hrefs(),
    );
  });
});

describe('isInArea', () => {
  it('puts table mode under Roll, statistics and the start player picker under Session', () => {
    expect(isInArea('/', '/')).toBe(true);
    expect(isInArea('/table', '/')).toBe(true);
    expect(isInArea('/session', '/')).toBe(false);
    expect(isInArea('/stats/', '/session/')).toBe(true);
    expect(isInArea('/pick/', '/session/')).toBe(true);
    expect(isInArea('/dice/', '/dice/')).toBe(true);
    expect(isInArea('/learn/', '/dice/')).toBe(false);
  });
});

describe('transitionFor', () => {
  it('slides forward to an area further along the bar and back to one before it', () => {
    expect(transitionFor('/', '/calculator/')).toBe('nav-forward');
    expect(transitionFor('/calculator/', '/session/')).toBe('nav-back');
    expect(transitionFor('/stats/', '/')).toBe('nav-back');
    expect(transitionFor('/table/', '/session/')).toBe('nav-forward');
  });

  it('crossfades to and from pages off the bar, and within an area', () => {
    expect(transitionFor('/settings/', '/session/')).toBe('page-fade');
    expect(transitionFor('/', '/help/')).toBe('page-fade');
    expect(transitionFor('/session/', '/session/')).toBe('page-fade');
  });
});
