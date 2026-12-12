import { describe, expect, it } from 'vitest';

import { revealDelta } from './reveal';

// A phone: header to 56 px, bottom bar from 830 px.
const view = { top: 56, bottom: 830 };

describe('revealDelta', () => {
  it('leaves a result that already shows where it is', () => {
    expect(
      revealDelta({ top: 500, bottom: 800 }, { top: 400, bottom: 460 }, view),
    ).toBe(0);
    expect(
      revealDelta({ top: 500, bottom: 830 }, { top: 400, bottom: 460 }, view),
    ).toBe(0);
  });

  it('brings a result below the fold up until its bottom shows', () => {
    expect(
      revealDelta({ top: 700, bottom: 1100 }, { top: 600, bottom: 660 }, view),
    ).toBe(270);
  });

  it('never scrolls the roll button off the top', () => {
    expect(
      revealDelta({ top: 700, bottom: 1500 }, { top: 600, bottom: 660 }, view),
    ).toBe(544);
    // The button exactly at the top already: nothing more can come into view.
    expect(
      revealDelta({ top: 120, bottom: 1300 }, { top: 56, bottom: 116 }, view),
    ).toBe(0);
  });

  it('does not scroll up for controls already above the top', () => {
    expect(
      revealDelta({ top: 60, bottom: 1300 }, { top: 0, bottom: 50 }, view),
    ).toBe(0);
  });

  it('scrolls back to a result above the visible part', () => {
    expect(
      revealDelta(
        { top: -300, bottom: 100 },
        { top: -400, bottom: -340 },
        view,
      ),
    ).toBe(-356);
    expect(
      revealDelta({ top: 55, bottom: 400 }, { top: 0, bottom: 50 }, view),
    ).toBe(-1);
  });
});
