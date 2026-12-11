import type { Face, Pool } from '@/engine/dice';
import { DEFAULT_SOUND_PACK, type SoundPackId } from '@/feedback/packs';
import { DEFAULT_APPEARANCE, type Appearance } from '@/lib/appearance';
import { DEFAULT_QUIZ, type QuizProgress } from '@/state/quiz';

/** The version of the stored data and of the export format; every change comes with a migration (migrations.ts). */
export const SCHEMA_VERSION = 1;

export type RollSource = 'digital' | 'manual' | 'shared';

/** One die of a roll: the face it showed and the definition of the die it came from. */
export interface DieOutcome {
  readonly dieId: string;
  readonly faceIndex: number;
  readonly face: Face;
}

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
  readonly hidden: boolean;
  /** The roll's number in a provably fair shared session. */
  readonly rollNumber?: number;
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
  'players',
  'sessionCard',
  'stats',
  'share',
  'startPlayer',
  'diceWorkshop',
  'learn',
  'oddsLab',
  'cheatSheets',
  'trophies',
] as const;
export type Feature = (typeof FEATURES)[number];
export type Features = Readonly<Record<Feature, boolean>>;

export const DEFAULT_FEATURES: Features = {
  favourites: false,
  hiddenRolls: false,
  manualEntry: false,
  tableMode: false,
  players: false,
  sessionCard: false,
  stats: false,
  share: false,
  startPlayer: false,
  diceWorkshop: false,
  learn: false,
  oddsLab: false,
  cheatSheets: false,
  trophies: false,
};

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
  readonly diceSkin: DiceSkin;
  readonly diceTable: DiceTable;
  readonly shake: boolean;
  readonly fallacyHint: boolean;
  /** Shared sessions may ask Google's public STUN server for the public address (issue #19). */
  readonly stun: boolean;
  readonly lastPool: string;
  readonly currentSessionId?: string;
  /** Which extras are switched on; settings stored before there were switches have none (see settings.ts). */
  readonly features: Features;
  /** The look: palette, accent, grain and motion (Settings → Appearance); see lib/appearance.ts. */
  readonly appearance: Appearance;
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
  diceSkin: 'auto',
  diceTable: 'mat',
  shake: false,
  fallacyHint: false,
  stun: true,
  lastPool: '2d6',
  sheetPools: ['2d6'],
  features: DEFAULT_FEATURES,
  appearance: DEFAULT_APPEARANCE,
  quiz: DEFAULT_QUIZ,
};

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
}

export const STORE_NAMES = [
  'settings',
  'pools',
  'sessions',
  'rolls',
  'dice',
  'players',
] as const;
export type StoreName = (typeof STORE_NAMES)[number];
