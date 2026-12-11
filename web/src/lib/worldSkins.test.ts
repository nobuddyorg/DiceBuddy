import { describe, expect, it } from 'vitest';

import { DEFAULT_SETTINGS } from '@/storage/schema';

import {
  isSkinChoice,
  NO_SKIN,
  SKIN_CHOICES,
  SKIN_IDS,
  SKIN_MOTIONS,
  skinFeedback,
  WORLD_SKINS,
  worldSkin,
} from './worldSkins';

describe('the world skins', () => {
  it('are dwarf, elven, dragon, cosmic horror and western, with none first among the choices', () => {
    expect(SKIN_IDS).toEqual([
      'dwarf',
      'elven',
      'dragon',
      'cosmic-horror',
      'western',
    ]);
    expect(NO_SKIN).toBe('none');
    expect(SKIN_CHOICES).toEqual(['none', ...SKIN_IDS]);
    expect(SKIN_MOTIONS).toEqual(['forge', 'moon', 'embers', 'abyss', 'dust']);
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
    });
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
});
