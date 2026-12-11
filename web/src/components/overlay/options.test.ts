import { describe, expect, it } from 'vitest';

import {
  DEFAULT_OVERLAY_OPTIONS,
  HIDDEN_CHOICES,
  LAYOUTS,
  overlayUrl,
  parseOverlayOptions,
  type OverlayOptions,
} from './options';

const BASE = 'http://127.0.0.1:4174/DiceBuddy';

describe('overlay options', () => {
  it('default to a lower third that waits for hidden rolls, in the stored look', () => {
    expect(DEFAULT_OVERLAY_OPTIONS).toEqual({
      layout: 'lower-third',
      hidden: 'wait',
    });
    expect(parseOverlayOptions('')).toEqual(DEFAULT_OVERLAY_OPTIONS);
  });

  it('offer three layouts and two ways with hidden rolls', () => {
    expect(LAYOUTS).toEqual(['lower-third', 'corner', 'centre']);
    expect(HIDDEN_CHOICES).toEqual(['wait', 'placeholder']);
  });

  it('read every option from the query', () => {
    expect(
      parseOverlayOptions(
        '?layout=centre&hidden=placeholder&theme=dark&palette=midnight&accent=rose',
      ),
    ).toEqual({
      layout: 'centre',
      hidden: 'placeholder',
      theme: 'dark',
      palette: 'midnight',
      accent: 'rose',
    });
    expect(parseOverlayOptions('layout=corner&theme=light')).toEqual({
      layout: 'corner',
      hidden: 'wait',
      theme: 'light',
    });
  });

  it('ignore what they do not know', () => {
    expect(
      parseOverlayOptions(
        '?layout=sideways&hidden=show&theme=sepia&palette=neon&accent=gold',
      ),
    ).toEqual(DEFAULT_OVERLAY_OPTIONS);
  });

  it('make an address that reads back the same', () => {
    const all: OverlayOptions = {
      layout: 'corner',
      hidden: 'placeholder',
      theme: 'dark',
      palette: 'aurora',
      accent: 'violet',
    };
    const url = overlayUrl(BASE, all);
    expect(url).toBe(
      `${BASE}/overlay/?layout=corner&hidden=placeholder&theme=dark&palette=aurora&accent=violet`,
    );
    expect(parseOverlayOptions(new URL(url).search)).toEqual(all);
    expect(overlayUrl('', DEFAULT_OVERLAY_OPTIONS)).toBe(
      '/overlay/?layout=lower-third&hidden=wait',
    );
  });
});
