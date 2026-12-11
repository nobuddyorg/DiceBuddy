import { describe, expect, it } from 'vitest';

import { DEFAULT_FEATURES } from '@/storage/schema';

import { AREAS, isInArea, visibleAreas } from './nav';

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
