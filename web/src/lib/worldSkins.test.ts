import { afterEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_SETTINGS } from '@/storage/schema';

import { isSafeArt } from './skinCss';
import {
  CUSTOM_SKIN_PREFIX,
  FONT_FILES,
  isCustomSkinId,
  isSkinChoice,
  listCustomSkins,
  NO_SKIN,
  setCustomSkins,
  SKIN_CHOICES,
  SKIN_IDS,
  SKIN_MOTIONS,
  skinFeedback,
  subscribeCustomSkins,
  WORLD_SKINS,
  worldSkin,
} from './worldSkins';

describe('the world skins', () => {
  it('are dwarf, elven, dragon, cosmic horror, western, ocean, desert, cyberpunk and arcane, with none first among the choices', () => {
    // And no skin made on the device before the app has set any.
    expect(listCustomSkins()).toEqual([]);
    expect(SKIN_IDS).toEqual([
      'dwarf',
      'elven',
      'dragon',
      'cosmic-horror',
      'western',
      'ocean',
      'desert',
      'cyberpunk',
      'arcane',
    ]);
    expect(NO_SKIN).toBe('none');
    expect(SKIN_CHOICES).toEqual(['none', ...SKIN_IDS]);
    expect(SKIN_MOTIONS).toEqual([
      'forge',
      'moon',
      'embers',
      'abyss',
      'dust',
      'tide',
      'heat',
      'rain',
      'stars',
    ]);
  });

  it('each bring their dice, table, sound, firing effect and motion', () => {
    expect(
      Object.fromEntries(
        WORLD_SKINS.map((skin) => [
          skin.id,
          [
            skin.dice.material,
            skin.dice.table,
            skin.sound,
            skin.effect,
            skin.motion,
          ],
        ]),
      ),
    ).toEqual({
      dwarf: ['runestone', 'slate', 'stone', 'forge', 'forge'],
      elven: ['moonstone', 'mat', 'glass', 'leaves', 'moon'],
      dragon: ['dragonscale', 'slate', 'bone', 'dragonfire', 'embers'],
      'cosmic-horror': ['abyssal', 'none', 'abyss', 'rift', 'abyss'],
      western: ['oak', 'wood', 'wood', 'gunsmoke', 'dust'],
      ocean: ['nacre', 'sand', 'surf', 'splash', 'tide'],
      desert: ['lapis', 'sandstone', 'clay', 'sandstorm', 'heat'],
      cyberpunk: ['neon', 'circuit', 'chrome', 'glitch', 'rain'],
      arcane: ['amethyst', 'starcloth', 'crystal', 'sigil', 'stars'],
    });
  });

  it('each lay a land of their own along the foot of the page, for going all the way', () => {
    for (const skin of WORLD_SKINS) {
      expect(skin.scenery).toMatchObject({ width: 480, height: 120 });
      expect(isSafeArt(skin.scenery.markup)).toBe(true);
    }
    expect(new Set(WORLD_SKINS.map((skin) => skin.scenery.markup)).size).toBe(
      WORLD_SKINS.length,
    );
  });

  it('are plain data that survive a JSON round trip, ready to be copied and stored as a skin of ones own', () => {
    expect(JSON.parse(JSON.stringify(WORLD_SKINS))).toEqual(WORLD_SKINS);
  });

  it('are found by id; none and an unknown id find nothing', () => {
    for (const skin of WORLD_SKINS) expect(worldSkin(skin.id)).toBe(skin);
    expect(worldSkin('none')).toBeUndefined();
    expect(worldSkin('pirate')).toBeUndefined();
  });

  it('know their own choices and nothing else', () => {
    for (const choice of SKIN_CHOICES) expect(isSkinChoice(choice)).toBe(true);
    for (const value of ['pirate', 'Dwarf', '', null, undefined, 0])
      expect(isSkinChoice(value)).toBe(false);
  });
});

describe('skins made on the device', () => {
  afterEach(() => setCustomSkins([]));

  const mine = { ...WORLD_SKINS[1], id: 'my-moon', name: 'Moon' };

  it('have ids of the prefix and up to 24 lower-case letters and digits', () => {
    expect(CUSTOM_SKIN_PREFIX).toBe('my-');
    for (const id of ['my-a', 'my-0', `my-${'z9'.repeat(12)}`])
      expect(isCustomSkinId(id)).toBe(true);
    for (const id of [
      'my-',
      'my-A',
      'my-a b',
      'my-a-b',
      'my-a"',
      `my-${'a'.repeat(25)}`,
      ' my-a',
      'my-a\n',
      'dwarf',
      'xmy-a',
      42,
      null,
      // Not a string, though it reads as one.
      ['my-a'],
    ])
      expect(isCustomSkinId(id)).toBe(false);
  });

  it('are choices too, even before they are loaded', () => {
    expect(isSkinChoice('my-moon')).toBe(true);
    expect(isSkinChoice('my-')).toBe(false);
    expect(SKIN_CHOICES).not.toContain('my-moon');
  });

  it('are found by id once set, after the built-ins, and are gone once set without them', () => {
    expect(worldSkin('my-moon')).toBeUndefined();
    expect(listCustomSkins()).toEqual([]);
    const listener = vi.fn();
    const stop = subscribeCustomSkins(listener);
    setCustomSkins([mine, { ...mine, id: 'dwarf' }]);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(worldSkin('my-moon')).toBe(mine);
    expect(worldSkin('my-other')).toBeUndefined();
    expect(worldSkin('dwarf')).toBe(WORLD_SKINS[0]);
    expect(listCustomSkins()).toEqual([mine, { ...mine, id: 'dwarf' }]);
    stop();
    setCustomSkins([]);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(worldSkin('my-moon')).toBeUndefined();
  });

  it('are set only in the bundled fonts', () => {
    expect(Object.keys(FONT_FILES)).toEqual([
      'cinzel',
      'cormorant',
      'grenze',
      'fell',
      'rye',
      'marcellus',
      'messiri',
      'oxanium',
      'metamorphous',
    ]);
  });

  it('draw the faces with a small lower case larger, so a title is never smaller than the text beside it', () => {
    expect(
      Object.fromEntries(
        Object.entries(FONT_FILES).map(([id, font]) => [
          id,
          (font as { size?: number }).size,
        ]),
      ),
    ).toEqual({
      cinzel: undefined,
      cormorant: 112,
      grenze: 110,
      fell: 106,
      rye: undefined,
      marcellus: undefined,
      messiri: undefined,
      oxanium: undefined,
      metamorphous: undefined,
    });
  });
});

describe('skinFeedback', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    soundPack: 'felt',
    diceSkin: 'glass',
    diceTable: 'slate',
  } as const;

  it("uses the visitor's sound and dice with no skin on", () => {
    expect(skinFeedback(settings)).toEqual({
      soundPack: 'felt',
      diceSkin: 'glass',
      diceTable: 'slate',
    });
  });

  it("uses the skin's own while one is on, and leaves the visitor's choices as they were", () => {
    const skinned = {
      ...settings,
      appearance: { ...settings.appearance, skin: 'western' },
    } as const;
    expect(skinFeedback(skinned)).toEqual({
      soundPack: 'wood',
      diceSkin: 'oak',
      diceTable: 'wood',
    });
    expect(skinned.soundPack).toBe('felt');
  });

  it("lets the skin's dice land on the bare background when its table is switched off", () => {
    const bare = {
      ...settings,
      skinTable: false,
      appearance: { ...settings.appearance, skin: 'western' },
    } as const;
    expect(skinFeedback(bare)).toEqual({
      soundPack: 'wood',
      diceSkin: 'oak',
      diceTable: 'none',
    });
    // With no skin on, the visitor's own surface stays whatever the switch says.
    expect(skinFeedback({ ...settings, skinTable: false }).diceTable).toBe(
      'slate',
    );
  });
});
