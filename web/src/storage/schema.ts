import type { Face, Pool } from '@/engine/dice';
import { DEFAULT_SOUND_PACK, type SoundPackId } from '@/feedback/packs';
import { DEFAULT_APPEARANCE, type Appearance } from '@/appearance/appearance';
import type { CustomSkin } from '@/appearance/customSkin';
import { DEFAULT_QUIZ, type QuizProgress } from '@/state/quiz';

/** The version of the stored data and of the export format; every change comes with a migration (migrations.ts). */
export const SCHEMA_VERSION = 3;

export type RollSource = 'digital' | 'manual' | 'shared';

/**
 * How a roll of physical dice (source 'manual') reached the app when nobody tapped it in: from a smart die over
 * Bluetooth, or read by the camera. Such a roll is a manual one in every statistic and fairness test; this only says
 * where it came from.
 */
export type RollInput = 'bluetooth' | 'camera';

/** One die of a roll: the face it showed and the definition of the die it came from. */
export interface DieOutcome {
  readonly dieId: string;
  readonly faceIndex: number;
  readonly face: Face;
}

/**
 * How a game master steered a roll (issue #74): fudged after a hidden roll, forced to set faces, drawn from a loaded
 * die or within a range limit. Such rolls stay out of luck, statistics, fairness tests and long-term figures.
 */
export const CHEATS = ['fudge', 'forced', 'loaded', 'limited'] as const;
export type Cheat = (typeof CHEATS)[number];

export interface RollRecord {
  readonly id: string;
  readonly sessionId: string;
  /** Milliseconds since the epoch. */
  readonly time: number;
  readonly playerId?: string;
  /** The pool as rolled, with every die's definition, so the roll still means the same after a named die is edited. */
  readonly pool: Pool;
  readonly dice: readonly DieOutcome[];
  /**
   * The sum, for numeric pools: the faces plus the pool's modifier (`2d10+1`). Rolls stored before modifiers existed
   * have none in their pool, so their total is still just the faces: they read as they are, with no migration.
   */
  readonly total?: number;
  readonly source: RollSource;
  /** Set for a physical roll that came from a device; absent for those entered by hand (and in data written before). */
  readonly via?: RollInput;
  readonly hidden: boolean;
  /** The roll's number in a provably fair shared session. */
  readonly rollNumber?: number;
  /** Set only on this device's own record of a steered roll; never shared. */
  readonly cheat?: Cheat;
  /** For a fudged roll: the dice as they really fell. */
  readonly fudgedFrom?: readonly DieOutcome[];
}

export type SessionKind = 'play' | 'bench';

export interface SessionRecord {
  readonly id: string;
  readonly name: string;
  readonly createdAt: number;
  readonly kind: SessionKind;
  /** For a test bench run: the die under test. */
  readonly benchDieId?: string;
  /** Pass-and-play: after each roll it is the next player's turn. */
  readonly passAndPlay: boolean;
  readonly activePlayerId?: string;
}

export interface PlayerRecord {
  readonly id: string;
  readonly sessionId: string;
  readonly name: string;
  readonly colour: string;
  readonly order: number;
}

/** A named physical die: "the red d20". Its id is `named:<uuid>`. */
export interface NamedDieRecord {
  readonly id: string;
  readonly name: string;
  readonly colour: string;
  readonly faces: readonly Face[];
  readonly createdAt: number;
  readonly jailed: boolean;
  /** A loaded die: how much each face weighs (engine/steer.ts). Absent for a fair die, and on records from before. */
  readonly weights?: readonly number[];
  /** The collection (schema 3): what it is made of, where it came from, and the set it belongs to, if any. */
  readonly material?: string;
  readonly origin?: string;
  readonly setId?: string;
}

/** A set of physical dice in the collection, grouping named dice (their `setId`). Its id is `set:<uuid>`. */
export interface DiceSetRecord {
  readonly id: string;
  readonly name: string;
  readonly colour: string;
  readonly material?: string;
  readonly origin?: string;
  readonly createdAt: number;
}

/**
 * A photo of a die or a set, keyed by its owner's id: taken or chosen on the device, downscaled there and stored as a
 * Blob in IndexedDB. Never uploaded.
 */
export interface PhotoRecord {
  readonly id: string;
  readonly blob: Blob;
  readonly width: number;
  readonly height: number;
}

/** A photo in an export file: the image as base64, so the JSON holds it. */
export interface ExportedPhoto {
  readonly id: string;
  readonly type: string;
  readonly width: number;
  readonly height: number;
  readonly data: string;
}

export interface SavedPoolRecord {
  readonly id: string;
  readonly name: string;
  readonly notation: string;
  readonly createdAt: number;
}

/**
 * The extras a first visit does not show: each one is switched on in Settings. The core – rolling with its odds, the
 * session log and evaluation, the calculator – is always there.
 */
export const FEATURES = [
  'favourites',
  'hiddenRolls',
  'manualEntry',
  'tableMode',
  'rollClips',
  'streamOverlay',
  'players',
  'sessionCard',
  'stats',
  'share',
  'startPlayer',
  'turnTimer',
  'diceWorkshop',
  'learn',
  'oddsLab',
  'gameMaster',
  'cheatSheets',
  'trophies',
  'smartDice',
  'cameraReader',
] as const;
export type Feature = (typeof FEATURES)[number];
export type Features = Readonly<Record<Feature, boolean>>;

export const DEFAULT_FEATURES: Features = {
  favourites: false,
  hiddenRolls: false,
  manualEntry: false,
  tableMode: false,
  rollClips: false,
  streamOverlay: false,
  players: false,
  sessionCard: false,
  stats: false,
  share: false,
  startPlayer: false,
  turnTimer: false,
  diceWorkshop: false,
  learn: false,
  oddsLab: false,
  gameMaster: false,
  cheatSheets: false,
  trophies: false,
  smartDice: false,
  cameraReader: false,
};

/** What a game master set up for one pool: results to force, and a range limit. */
export interface PoolSteering {
  /** Results the next rolls show, oldest first: each the face index of every die, in dice order. */
  readonly next: readonly (readonly number[])[];
  /** Per kind of die (its id), the face indices it may show; absent for a die that may show any. */
  readonly allowed?: Readonly<Record<string, readonly number[]>>;
  readonly min?: number;
  readonly max?: number;
}

/** The game master's set-up, per pool (state/rolls.ts poolKey). */
export interface GameMasterSetup {
  readonly pools: Readonly<Record<string, PoolSteering>>;
}

/** The looks of the 3D dice; 'auto' follows the theme (ivory on light, graphite on dark). */
export const DICE_SKINS = [
  'auto',
  'graphite',
  'ivory',
  'glass',
  'metal',
  'resin',
] as const;
export type DiceSkin = (typeof DICE_SKINS)[number];

/** What the 3D dice land on: nothing but their shadows, a neutral mat or dark slate. */
export const DICE_TABLES = ['none', 'mat', 'slate'] as const;
export type DiceTable = (typeof DICE_TABLES)[number];

export interface Settings {
  readonly sound: boolean;
  /** Which sound pack a roll is heard in (feedback/packs.ts); an unknown one is read as the default. */
  readonly soundPack: SoundPackId;
  /** 0–1. */
  readonly soundVolume: number;
  /** A short sound after the clatter for the highest, the lowest or a rare result. */
  readonly resultCues: boolean;
  /** Haptics: taps in time with the clatter, where the device can vibrate. */
  readonly vibration: boolean;
  /** Each result read aloud by a voice on this device, after the dice land (feedback/speech.ts); never a hidden one. */
  readonly readAloud: boolean;
  /** Read each die as well as the total. */
  readonly readAloudDice: boolean;
  /** The chosen voice's `voiceURI`; '' lets the app pick an on-device voice for the language. */
  readonly readAloudVoice: string;
  /** How fast the voice reads, 0.5–2 times its normal speed. */
  readonly readAloudRate: number;
  /** Rolls are thrown as 3D dice first (never under reduced motion); the numbers stay the result. */
  readonly dice3d: boolean;
  /** The thrown dice stay on screen until tapped, instead of giving way to the numbers by themselves. */
  readonly diceUntilTap: boolean;
  /** Table mode throws 3D dice too (where they can be thrown at all). */
  readonly tableDice3d: boolean;
  /** A world skin's dice land on its own table; off, they land on the bare background (only shadows). */
  readonly skinTable: boolean;
  readonly diceSkin: DiceSkin;
  readonly diceTable: DiceTable;
  /** Roll clips: how the phone is held tilts the 3D table before a throw (never under reduced motion). */
  readonly trayTilt: boolean;
  readonly shake: boolean;
  readonly fallacyHint: boolean;
  /** Shared sessions may ask Google's public STUN server for the public address (issue #19). */
  readonly stun: boolean;
  readonly lastPool: string;
  readonly currentSessionId?: string;
  /** Which extras are switched on; settings stored before there were switches have none (see settings.ts). */
  readonly features: Features;
  /** The look: palette, accent, grain and motion (Settings → Appearance); see appearance/appearance.ts. */
  readonly appearance: Appearance;
  /** Smart dice linked to named dice: the browser's device id to the named die's id (smartdice/dice.ts). */
  readonly smartDiceLinks: Readonly<Record<string, string>>;
  /** Forced results and range limits; they only apply while the game master extra is on. */
  readonly gameMaster: GameMasterSetup;
  /** The pools on the printable cheat sheet (Calculator → Cheat sheet), as notation, in the order they are printed. */
  readonly sheetPools: readonly string[];
  /** The Roll page's "Save this set? Switch on favourites" hint was waved away: it does not come back. */
  readonly favouritesHintDismissed?: boolean;
  /** Learn → Quiz: the answers given, each as its question's seed (state/quiz.ts); scores are worked out from them. */
  readonly quiz: QuizProgress;
}

/** At most this many pools go on a cheat sheet: a few pages of odds, not a book. */
export const MAX_SHEET_POOLS = 12;

export const DEFAULT_SETTINGS: Settings = {
  sound: true,
  soundPack: DEFAULT_SOUND_PACK,
  soundVolume: 0.8,
  resultCues: false,
  vibration: true,
  readAloud: false,
  readAloudDice: false,
  readAloudVoice: '',
  readAloudRate: 1,
  dice3d: true,
  diceUntilTap: false,
  tableDice3d: false,
  skinTable: true,
  diceSkin: 'auto',
  diceTable: 'mat',
  trayTilt: false,
  shake: false,
  fallacyHint: false,
  stun: true,
  lastPool: '2d6',
  sheetPools: ['2d6'],
  features: DEFAULT_FEATURES,
  appearance: DEFAULT_APPEARANCE,
  smartDiceLinks: {},
  gameMaster: { pools: {} },
  quiz: DEFAULT_QUIZ,
};

/** A skin made on the device (appearance/customSkin.ts), with the background image picked for it, kept only on this device. */
export interface SkinRecord extends CustomSkin {
  readonly createdAt: number;
  /** Downscaled and compressed on the device (appearance/imageFit.ts); never uploaded. */
  readonly image?: Blob;
}

/** A skin as an export carries it: the image, if it was asked for, as a data URL. */
export interface ExportedSkin extends CustomSkin {
  readonly createdAt: number;
  readonly image?: string;
}

/** The complete data, as exported and imported; the field names are the stores'. */
export interface ExportData {
  readonly app: 'DiceBuddy';
  readonly schemaVersion: number;
  readonly exportedAt: number;
  readonly settings: Settings;
  readonly pools: readonly SavedPoolRecord[];
  readonly sessions: readonly SessionRecord[];
  readonly rolls: readonly RollRecord[];
  readonly dice: readonly NamedDieRecord[];
  readonly players: readonly PlayerRecord[];
  /** Skins made on the device; an export from before them has none. */
  readonly skins: readonly ExportedSkin[];
  readonly sets: readonly DiceSetRecord[];
  /** Only when the export was asked to include them. */
  readonly photos?: readonly ExportedPhoto[];
}

export const STORE_NAMES = [
  'settings',
  'pools',
  'sessions',
  'rolls',
  'dice',
  'players',
  'skins',
  'sets',
  'photos',
] as const;
export type StoreName = (typeof STORE_NAMES)[number];
