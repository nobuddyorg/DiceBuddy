import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { standardDie } from '@/engine/dice';

import {
  DEFAULT_FEATURES,
  DEFAULT_SETTINGS,
  FEATURES,
  MAX_SHEET_POOLS,
  type RollRecord,
  type SessionRecord,
  type Settings,
} from './schema';
import {
  featuresInUse,
  lacksFeatures,
  normalizeGameMaster,
  withDefaults,
  type DataInUse,
} from './settings';

const nothing: DataInUse = {
  pools: [],
  dice: [],
  sets: [],
  players: [],
  sessions: [],
  rolls: [],
};

/** The settings as a version stored them before these keys existed. */
function storedWithout(...keys: (keyof Settings)[]): Partial<Settings> {
  const stored: Partial<Settings> = { ...DEFAULT_SETTINGS };
  for (const key of keys) delete stored[key];
  return stored;
}

const session = (id: string, kind: SessionRecord['kind']): SessionRecord => ({
  id,
  name: id,
  createdAt: 1,
  kind,
  passAndPlay: false,
});

const roll = (
  sessionId: string,
  source: RollRecord['source'],
  hidden = false,
): RollRecord => ({
  id: `${sessionId}-${source}-${hidden}`,
  sessionId,
  time: 1,
  pool: { entries: [{ die: standardDie(6), count: 1 }] },
  dice: [{ dieId: 'd6', faceIndex: 0, face: 1 }],
  total: 1,
  source,
  hidden,
});

describe('default settings', () => {
  it('start with every extra and the fallacy hint off', () => {
    expect(FEATURES.every((feature) => !DEFAULT_FEATURES[feature])).toBe(true);
    expect(DEFAULT_SETTINGS.features).toEqual(DEFAULT_FEATURES);
    expect(DEFAULT_SETTINGS.fallacyHint).toBe(false);
  });

  it('keep sound, vibration, shake and STUN as they were', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({
      sound: true,
      vibration: true,
      shake: false,
      stun: true,
    });
  });

  it('keep the classic clatter and leave the result cues off', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({
      soundPack: 'classic',
      soundVolume: 0.8,
      resultCues: false,
    });
  });
});

describe('withDefaults, sound settings', () => {
  it('gives settings stored before the sound packs the classic sound, the default volume and no cues', () => {
    const settings = withDefaults({ sound: false, vibration: false });
    expect(settings).toMatchObject({
      sound: false,
      vibration: false,
      soundPack: 'classic',
      soundVolume: 0.8,
      resultCues: false,
    });
  });

  it('keeps a stored pack, volume and cue choice', () => {
    expect(
      withDefaults({ soundPack: 'stone', soundVolume: 0.35, resultCues: true }),
    ).toMatchObject({
      soundPack: 'stone',
      soundVolume: 0.35,
      resultCues: true,
    });
  });

  it('falls back for a pack it does not know and values of the wrong kind', () => {
    expect(
      withDefaults({
        soundPack: 'kazoo' as never,
        soundVolume: 'loud' as never,
        resultCues: 'yes' as never,
      }),
    ).toMatchObject({
      soundPack: 'classic',
      soundVolume: 0.8,
      resultCues: false,
    });
    expect(withDefaults({ soundVolume: Number.NaN }).soundVolume).toBe(0.8);
  });

  it('always ends with a volume from 0 to 1', () => {
    fc.assert(
      fc.property(fc.anything(), (volume) => {
        const { soundVolume } = withDefaults({ soundVolume: volume as never });
        expect(soundVolume).toBeGreaterThanOrEqual(0);
        expect(soundVolume).toBeLessThanOrEqual(1);
      }),
    );
    expect(withDefaults({ soundVolume: 4 }).soundVolume).toBe(1);
    expect(withDefaults({ soundVolume: -1 }).soundVolume).toBe(0);
  });
});

describe('withDefaults, how the 3D dice stay', () => {
  it('lets the dice give way by themselves and keeps the table without them by default', () => {
    expect(withDefaults({ sound: false })).toMatchObject({
      diceUntilTap: false,
      tableDice3d: false,
    });
  });

  it('keeps what was chosen', () => {
    expect(
      withDefaults({ diceUntilTap: true, tableDice3d: true }),
    ).toMatchObject({ diceUntilTap: true, tableDice3d: true });
  });

  it('reads values of the wrong kind as off', () => {
    expect(
      withDefaults({
        diceUntilTap: 'yes' as never,
        tableDice3d: 1 as never,
      }),
    ).toMatchObject({ diceUntilTap: false, tableDice3d: false });
  });

  it("throws a world skin's dice on its own table unless that was switched off", () => {
    expect(DEFAULT_SETTINGS.skinTable).toBe(true);
    expect(withDefaults({ sound: false }).skinTable).toBe(true);
    expect(withDefaults({ skinTable: false }).skinTable).toBe(false);
    expect(withDefaults({ skinTable: true }).skinTable).toBe(true);
    // Only a stored "off" turns it off: a value of the wrong kind keeps the table.
    expect(withDefaults({ skinTable: 0 as never }).skinTable).toBe(true);
  });
});

describe('withDefaults, reading aloud', () => {
  it('is off by default, without the dice, with no chosen voice, at the normal speed', () => {
    expect(withDefaults({ sound: false })).toMatchObject({
      readAloud: false,
      readAloudDice: false,
      readAloudVoice: '',
      readAloudRate: 1,
    });
  });

  it('keeps what was chosen', () => {
    expect(
      withDefaults({
        readAloud: true,
        readAloudDice: true,
        readAloudVoice: 'urn:voice:anna',
        readAloudRate: 1.4,
      }),
    ).toMatchObject({
      readAloud: true,
      readAloudDice: true,
      readAloudVoice: 'urn:voice:anna',
      readAloudRate: 1.4,
    });
  });

  it('reads values of the wrong kind as the defaults and keeps the speed in reach', () => {
    expect(
      withDefaults({
        readAloud: 'yes' as never,
        readAloudDice: 1 as never,
        readAloudVoice: 7 as never,
        readAloudRate: 'fast' as never,
      }),
    ).toMatchObject({
      readAloud: false,
      readAloudDice: false,
      readAloudVoice: '',
      readAloudRate: 1,
    });
    expect(withDefaults({ readAloudRate: 9 }).readAloudRate).toBe(2);
    expect(withDefaults({ readAloudRate: 0 }).readAloudRate).toBe(0.5);
  });
});

describe('withDefaults', () => {
  it('gives nothing stored the defaults', () => {
    expect(withDefaults(undefined)).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps what is stored and fills in what is missing, feature by feature', () => {
    const settings = withDefaults({
      sound: false,
      lastPool: '3d6',
      features: { learn: true } as never,
    });
    expect(settings).toMatchObject({
      sound: false,
      lastPool: '3d6',
      vibration: true,
    });
    expect(settings.features).toEqual({ ...DEFAULT_FEATURES, learn: true });
  });

  it('drops features it does not know and values that are not on or off', () => {
    const settings = withDefaults({
      features: { learn: 'yes', teleport: true } as never,
    });
    expect(settings.features).toEqual(DEFAULT_FEATURES);
  });

  it('treats a features value that is not an object as missing', () => {
    expect(withDefaults({ features: null as never }).features).toEqual(
      DEFAULT_FEATURES,
    );
  });

  it('switches on what is in use where nothing is stored, never over a stored choice', () => {
    expect(withDefaults({}, { players: true }).features.players).toBe(true);
    const stored = withDefaults(
      { features: { ...DEFAULT_FEATURES, players: false } },
      { players: true },
    );
    expect(stored.features.players).toBe(false);
  });
});

describe('withDefaults and the cheat sheet', () => {
  it('starts the sheet with 2d6 and keeps a stored list', () => {
    expect(DEFAULT_SETTINGS.sheetPools).toEqual(['2d6']);
    expect(withDefaults({}).sheetPools).toEqual(['2d6']);
    expect(withDefaults({ sheetPools: ['3d6', '1d20'] }).sheetPools).toEqual([
      '3d6',
      '1d20',
    ]);
    expect(withDefaults({ sheetPools: [] }).sheetPools).toEqual([]);
  });

  it('drops what is no text, caps the list and treats anything else as missing', () => {
    expect(
      withDefaults({ sheetPools: ['3d6', 4, null, '1d4'] as never }).sheetPools,
    ).toEqual(['3d6', '1d4']);
    const many = Array.from(
      { length: MAX_SHEET_POOLS + 3 },
      (_, i) => `${i + 1}d6`,
    );
    expect(withDefaults({ sheetPools: many }).sheetPools).toEqual(
      many.slice(0, MAX_SHEET_POOLS),
    );
    expect(withDefaults({ sheetPools: '3d6' as never }).sheetPools).toEqual([
      '2d6',
    ]);
    expect(
      withDefaults({ sheetPools: { 0: '3d6' } as never }).sheetPools,
    ).toEqual(['2d6']);
  });
});

describe('withDefaults and the last pool', () => {
  it('keeps the notation last rolled, and reads anything but text as the default', () => {
    expect(withDefaults({ lastPool: '4d6+1' }).lastPool).toBe('4d6+1');
    expect(withDefaults({ lastPool: '' }).lastPool).toBe('');
    for (const lastPool of [5, null, ['2d6'], { dice: '2d6' }])
      expect(withDefaults({ lastPool } as never).lastPool).toBe(
        DEFAULT_SETTINGS.lastPool,
      );
  });
});

describe('withDefaults and the look', () => {
  it('starts in Graphite with the emerald accent, no grain and the system motion', () => {
    expect(DEFAULT_SETTINGS.appearance).toEqual({
      palette: 'graphite',
      accent: 'emerald',
      grain: false,
      reduceMotion: false,
      skin: 'none',
      extreme: false,
    });
    expect(withDefaults({ sound: false }).appearance).toEqual(
      DEFAULT_SETTINGS.appearance,
    );
  });

  it('keeps a stored look and fills in what is missing', () => {
    expect(
      withDefaults({
        appearance: { palette: 'aurora', grain: true } as never,
      }).appearance,
    ).toEqual({
      palette: 'aurora',
      accent: 'emerald',
      grain: true,
      reduceMotion: false,
      skin: 'none',
      extreme: false,
    });
  });

  it('keeps a skin turned all the way up, on only for a real true', () => {
    expect(
      withDefaults({
        appearance: { skin: 'dragon', extreme: true } as never,
      }).appearance,
    ).toEqual({
      ...DEFAULT_SETTINGS.appearance,
      skin: 'dragon',
      extreme: true,
    });
    for (const extreme of ['true', 1, null])
      expect(
        withDefaults({ appearance: { skin: 'dragon', extreme } as never })
          .appearance.extreme,
      ).toBe(false);
  });

  it('keeps a stored world skin, and reads one this version does not know as none', () => {
    expect(
      withDefaults({
        appearance: { palette: 'mono', skin: 'western' } as never,
      }).appearance,
    ).toEqual({
      ...DEFAULT_SETTINGS.appearance,
      palette: 'mono',
      skin: 'western',
    });
    expect(
      withDefaults({ appearance: { skin: 'cyberpunk' } as never }).appearance
        .skin,
    ).toBe('cyberpunk');
    for (const skin of ['steampunk', 'Dwarf', 3, null])
      expect(
        withDefaults({ appearance: { skin } as never }).appearance.skin,
      ).toBe('none');
  });

  it('falls back on a palette or accent this version does not know', () => {
    expect(
      withDefaults({
        appearance: {
          palette: 'vaporwave',
          accent: 'chartreuse',
          grain: 'yes',
          reduceMotion: 1,
        } as never,
      }).appearance,
    ).toEqual(DEFAULT_SETTINGS.appearance);
    expect(withDefaults({ appearance: null as never }).appearance).toEqual(
      DEFAULT_SETTINGS.appearance,
    );
  });
});

describe('withDefaults and the quiz', () => {
  const answer = { seed: 7, kind: 'total', answer: 0.4, time: 1 } as const;

  it('starts with no answers, and settings from before the quiz get none', () => {
    expect(DEFAULT_SETTINGS.quiz).toEqual({ answers: [] });
    expect(withDefaults({ sound: false }).quiz).toEqual({ answers: [] });
    expect(withDefaults(undefined).quiz).toEqual({ answers: [] });
  });

  it('keeps the answers stored and drops what this version cannot read', () => {
    expect(
      withDefaults({
        quiz: { answers: [answer, { ...answer, kind: 'riddle' }] } as never,
      }).quiz,
    ).toEqual({ answers: [answer] });
    expect(withDefaults({ quiz: 'lots' as never }).quiz).toEqual({
      answers: [],
    });
  });
});

describe('lacksFeatures', () => {
  it('is true for settings stored before the switches, and for none at all', () => {
    expect(lacksFeatures(undefined)).toBe(true);
    expect(lacksFeatures({ sound: true })).toBe(true);
    expect(lacksFeatures({ features: DEFAULT_FEATURES })).toBe(false);
  });
});

describe('featuresInUse', () => {
  it('finds nothing in no data', () => {
    expect(featuresInUse(nothing)).toEqual({});
  });

  it('finds favourites, named dice and players', () => {
    expect(
      featuresInUse({
        ...nothing,
        pools: [{ id: 'p', name: 'Fireball', notation: '8d6', createdAt: 1 }],
        dice: [
          {
            id: 'named:red',
            name: 'Red',
            colour: '#f00',
            faces: [1, 2],
            createdAt: 1,
            jailed: false,
          },
        ],
        players: [
          { id: 'a', sessionId: 's', name: 'Ana', colour: '#000', order: 1 },
        ],
      }),
    ).toEqual({ favourites: true, diceWorkshop: true, players: true });
  });

  it('counts a test bench as the dice workshop, its manual rolls not as real dice', () => {
    expect(
      featuresInUse({
        ...nothing,
        sessions: [session('bench', 'bench')],
        rolls: [roll('bench', 'manual')],
      }),
    ).toEqual({ diceWorkshop: true });
  });

  it('finds a set of the dice collection, even before it holds a die', () => {
    expect(
      featuresInUse({
        ...nothing,
        sets: [{ id: 'set:a', name: 'Ruby', colour: '#f00', createdAt: 1 }],
      }),
    ).toEqual({ diceWorkshop: true });
  });

  it('finds hidden and real-dice rolls in play sessions, not in shared ones', () => {
    expect(
      featuresInUse({
        ...nothing,
        sessions: [session('play', 'play')],
        rolls: [roll('play', 'digital', true), roll('play', 'manual')],
      }),
    ).toEqual({ hiddenRolls: true, manualEntry: true });
    expect(
      featuresInUse({
        ...nothing,
        sessions: [session('play', 'play')],
        rolls: [roll('play', 'shared', true), roll('play', 'digital')],
      }),
    ).toEqual({});
  });
});

describe('the 3D dice settings', () => {
  it('start on, with the dice of the theme on a mat', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({
      dice3d: true,
      diceSkin: 'auto',
      diceTable: 'mat',
    });
  });

  it('are filled in for settings stored before they existed', () => {
    const stored = storedWithout('dice3d', 'diceSkin', 'diceTable');
    expect(withDefaults(stored)).toMatchObject({
      dice3d: true,
      diceSkin: 'auto',
      diceTable: 'mat',
    });
  });

  it('keep a stored choice and drop one this version does not know', () => {
    expect(
      withDefaults({ dice3d: false, diceSkin: 'glass', diceTable: 'slate' }),
    ).toMatchObject({ dice3d: false, diceSkin: 'glass', diceTable: 'slate' });
    expect(
      withDefaults({
        dice3d: 'yes',
        diceSkin: 'gold',
        diceTable: 'felt',
      } as never),
    ).toMatchObject({ dice3d: true, diceSkin: 'auto', diceTable: 'mat' });
  });
});

describe('tilt the tray', () => {
  it('starts off, and settings stored before it existed get it off', () => {
    expect(DEFAULT_SETTINGS.trayTilt).toBe(false);
    expect(withDefaults(storedWithout('trayTilt')).trayTilt).toBe(false);
  });

  it('keeps a stored choice and drops one that is not a switch', () => {
    expect(withDefaults({ trayTilt: true }).trayTilt).toBe(true);
    expect(withDefaults({ trayTilt: false }).trayTilt).toBe(false);
    expect(withDefaults({ trayTilt: 'yes' } as never).trayTilt).toBe(false);
  });
});

describe('the smart dice links', () => {
  it('start empty, also for settings stored before they existed', () => {
    expect(DEFAULT_SETTINGS.smartDiceLinks).toEqual({});
    expect(
      withDefaults(storedWithout('smartDiceLinks')).smartDiceLinks,
    ).toEqual({});
  });

  it('keep device ids linked to named dice and drop anything else', () => {
    expect(
      withDefaults({
        smartDiceLinks: { abc: 'named:1', def: 2, ghi: null } as never,
      }).smartDiceLinks,
    ).toEqual({ abc: 'named:1' });
    for (const smartDiceLinks of [null, 'abc', ['named:1'], 3])
      expect(withDefaults({ smartDiceLinks } as never).smartDiceLinks).toEqual(
        {},
      );
  });
});

describe('the game master set-up', () => {
  it('starts empty, also for settings stored before it existed', () => {
    expect(DEFAULT_SETTINGS.gameMaster).toEqual({ pools: {} });
    expect(DEFAULT_FEATURES.gameMaster).toBe(false);
    expect(withDefaults({ sound: false }).gameMaster).toEqual({ pools: {} });
  });

  it('keeps a stored set-up', () => {
    const gameMaster = {
      pools: {
        '2×d6': { next: [[5, 5]], allowed: { d6: [1, 2] }, min: 4, max: 9 },
        '1×d20': { next: [], min: 2 },
        '1×d8': { next: [], max: 7 },
        '1×d4': { next: [], allowed: { d4: [3] } },
      },
    };
    expect(withDefaults({ gameMaster }).gameMaster).toEqual(gameMaster);
  });

  it('drops what does not have the stored shape', () => {
    expect(normalizeGameMaster(undefined)).toEqual({ pools: {} });
    expect(normalizeGameMaster('x')).toEqual({ pools: {} });
    expect(normalizeGameMaster({ pools: [] })).toEqual({ pools: {} });
    expect(normalizeGameMaster({ pools: null })).toEqual({ pools: {} });
    expect(
      normalizeGameMaster({
        pools: {
          a: 'nonsense',
          b: null,
          c: { next: 'x' },
          d: { next: [] },
          e: { next: [[1, -1], [1.5], 'x', [2]] },
          f: { allowed: { d6: [0, 1], d8: 'x', d4: [-1] }, min: 1.5, max: 'x' },
          g: { allowed: [], min: 3 },
          h: { allowed: { d6: 'x' } },
          i: { max: -4 },
        },
      }),
    ).toEqual({
      pools: {
        e: { next: [[2]] },
        f: { next: [], allowed: { d6: [0, 1] } },
        g: { next: [], min: 3 },
        i: { next: [], max: -4 },
      },
    });
  });
});
