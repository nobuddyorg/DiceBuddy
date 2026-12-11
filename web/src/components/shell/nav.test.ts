import { describe, expect, it } from 'vitest';

import en from '@/i18n/en.json';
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
    expect(isInArea('/pick/players/', '/session/')).toBe(true);
    expect(isInArea('/dice/', '/dice/')).toBe(true);
    expect(isInArea('/learn/', '/dice/')).toBe(false);
  });
});

describe('AREAS', () => {
  it('names each area after its icon: route, translated label and test id', () => {
    for (const area of AREAS) {
      expect(area.href).toBe(area.icon === 'roll' ? '/' : `/${area.icon}/`);
      expect(area.label).toBe(`nav.${area.icon}`);
      expect(en).toHaveProperty(area.label.split('.'));
      expect(area.testId).toBe(`nav-${area.icon}`);
    }
    expect(AREAS.map((area) => area.icon)).toEqual([
      'roll',
      'session',
      'calculator',
      'dice',
      'learn',
    ]);
  });
});

describe('isInArea, below and beside an area', () => {
  it('counts the pages below an area as in it', () => {
    expect(isInArea('/table/abc', '/')).toBe(true);
    expect(isInArea('/session/abc/', '/session/')).toBe(true);
    expect(isInArea('/stats/year', '/session/')).toBe(true);
  });

  it('matches from the start of the path only', () => {
    expect(isInArea('/abc/table/', '/')).toBe(false);
    expect(isInArea('/abc/dice/', '/dice/')).toBe(false);
  });

  it('puts statistics under Session only', () => {
    expect(isInArea('/stats/', '/dice/')).toBe(false);
    expect(isInArea('/calculator/', '/session/')).toBe(false);
  });
});
