import type { Die } from '@/engine/dice';
import { dieNotation } from '@/engine/notation';
import { csvField } from '@/storage/csv';
import type { ExportData, RollRecord, SessionRecord } from '@/storage/schema';

import { dieOutcomes } from './evaluation';

/** The standard dice the test bench offers. */
export const BENCH_SIDES = [4, 6, 8, 10, 12, 20] as const;

/** One result a fairness test runs on, in the order it was rolled. */
export interface LabEntry {
  readonly rollId: string;
  readonly sessionId: string;
  readonly time: number;
  readonly faceIndex: number;
  /** Entered on the test bench, one die at a time: such an entry can be undone without touching anything else. */
  readonly bench: boolean;
}

/** The bench session of a die: where tapped results for it are kept. */
export function benchSessionOf(
  dieId: string,
  sessions: readonly SessionRecord[],
): SessionRecord | undefined {
  return sessions.find((s) => s.kind === 'bench' && s.benchDieId === dieId);
}

/**
 * The results a fairness test runs on, oldest first: for a named die every manual result anywhere (bench and table),
 * for a standard die its bench run only – a d6 is every d6, and digital rolls say nothing about a physical one.
 */
export function labEntries(
  die: Die,
  rolls: readonly RollRecord[],
  sessions: readonly SessionRecord[],
): LabEntry[] {
  const bench = benchSessionOf(die.id, sessions);
  const relevant =
    die.name !== undefined
      ? rolls
      : rolls.filter((roll) => roll.sessionId === bench?.id);
  return dieOutcomes(relevant, die.id, 'manual')
    .map(({ roll, outcome }) => ({
      rollId: roll.id,
      sessionId: roll.sessionId,
      time: roll.time,
      faceIndex: outcome.faceIndex,
      bench: roll.sessionId === bench?.id && roll.dice.length === 1,
    }))
    .sort((a, b) => a.time - b.time);
}

/** Face counts of the entries. */
export function entryCounts(
  entries: readonly { readonly faceIndex: number }[],
  faces: number,
): number[] {
  const counts = new Array<number>(faces).fill(0);
  for (const entry of entries) counts[entry.faceIndex]++;
  return counts;
}

/**
 * Everything a die's test rests on, as a DiceBuddy export: the die (if named) with its set and photos, the rolls with
 * its results, their sessions and players. Settings → Import reads it back, so a test moves to another device or
 * survives a reset.
 */
export function dieExport(data: ExportData, die: Die): ExportData {
  const ids = new Set(
    labEntries(die, data.rolls, data.sessions).map((e) => e.rollId),
  );
  const rolls = data.rolls.filter((roll) => ids.has(roll.id));
  const sessionIds = new Set(rolls.map((roll) => roll.sessionId));
  const dice = data.dice.filter((record) => record.id === die.id);
  const owners = new Set<string | undefined>([
    ...dice.map((record) => record.id),
    ...dice.map((record) => record.setId),
  ]);
  return {
    ...data,
    pools: [],
    dice,
    sets: data.sets.filter((set) => owners.has(set.id)),
    ...(data.photos && {
      photos: data.photos.filter((photo) => owners.has(photo.id)),
    }),
    sessions: data.sessions.filter((s) => sessionIds.has(s.id)),
    rolls,
    players: data.players.filter((p) => sessionIds.has(p.sessionId)),
  };
}

const ENTRY_COLUMNS = [
  'entry',
  'time',
  'die',
  'die_id',
  'face',
  'face_index',
  'session',
  'session_id',
];

/** The raw entries of a test, one row per result: what a spreadsheet (or the lab's own CSV import) reads. */
export function entriesCsv(
  die: Die,
  entries: readonly LabEntry[],
  sessions: readonly SessionRecord[],
): string {
  const names = new Map(sessions.map((s) => [s.id, s.name]));
  const rows = entries.map((entry, index) =>
    [
      index + 1,
      new Date(entry.time).toISOString(),
      dieNotation(die),
      die.id,
      die.faces[entry.faceIndex],
      entry.faceIndex,
      names.get(entry.sessionId),
      entry.sessionId,
    ]
      .map(csvField)
      .join(','),
  );
  return [ENTRY_COLUMNS.join(','), ...rows].join('\r\n') + '\r\n';
}

/** Splits CSV text into rows of fields (RFC 4180 quoting; CRLF or LF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      // CRLF ends a row and then an empty one, which is dropped below.
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += char;
  }
  // The last row; an empty one (after a final line end) is dropped with the others.
  row.push(field);
  rows.push(row);
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

export interface ImportedEntry {
  readonly faceIndex: number;
  readonly time?: number;
}

export type EntriesImport =
  | { readonly ok: true; readonly entries: readonly ImportedEntry[] }
  | {
      readonly ok: false;
      readonly reason: 'empty' | 'unknownFace' | 'ambiguous';
      readonly value?: string;
    };

/** Undoes the CSV export's defusing of a leading = + − @: `'-1` is the face −1. */
function undefuse(value: string): string {
  return /^'[=+\-@\t\r]/.test(value) ? value.slice(1) : value;
}

/**
 * Reads results for a die: the lab's own CSV (a `face_index` or `face` column, `time` if present) or a plain list of
 * faces separated by commas, spaces or lines. Faces are matched by their label; a die with two faces of the same
 * label needs the face_index column, as a label alone cannot say which of them came up.
 */
export function parseEntries(
  text: string,
  faces: readonly (number | string)[],
): EntriesImport {
  // Blank rows are dropped and every cell read is trimmed, so the text needs no trimming of its own.
  const rows = parseCsv(text);
  // Stryker disable next-line ArrayDeclaration: with no rows there is nothing to read, whatever the header.
  const header = rows[0]?.map((cell) => cell.trim().toLowerCase()) ?? [];
  const indexColumn = header.indexOf('face_index');
  const faceColumn = header.indexOf('face');
  const timeColumn = header.indexOf('time');
  const labels = faces.map(String);
  const fromLabel = (value: string): number | 'unknown' | 'ambiguous' => {
    const index = labels.indexOf(undefuse(value.trim()));
    if (index < 0) return 'unknown';
    return labels.lastIndexOf(labels[index]) !== index ? 'ambiguous' : index;
  };
  const entries: ImportedEntry[] = [];
  if (indexColumn >= 0 || faceColumn >= 0) {
    for (const row of rows.slice(1)) {
      let faceIndex: number;
      if (indexColumn >= 0) {
        const value = row[indexColumn]?.trim() ?? '';
        faceIndex = Number(value);
        if (
          value === '' ||
          !Number.isInteger(faceIndex) ||
          faceIndex < 0 ||
          faceIndex >= faces.length
        )
          return { ok: false, reason: 'unknownFace', value };
      } else {
        const value = row[faceColumn] ?? '';
        const found = fromLabel(value);
        if (found === 'unknown')
          return { ok: false, reason: 'unknownFace', value };
        if (found === 'ambiguous')
          return { ok: false, reason: 'ambiguous', value };
        faceIndex = found;
      }
      // Without a time column row[−1] is undefined: no date, like a cell that is none.
      // Stryker disable next-line StringLiteral: Date.parse of anything that is no date is NaN.
      const time = Date.parse(row[timeColumn] ?? '');
      entries.push(Number.isNaN(time) ? { faceIndex } : { faceIndex, time });
    }
  } else {
    for (const token of text.split(/[\s,;]/).filter(Boolean)) {
      const found = fromLabel(token);
      if (found === 'unknown')
        return { ok: false, reason: 'unknownFace', value: token };
      if (found === 'ambiguous')
        return { ok: false, reason: 'ambiguous', value: token };
      entries.push({ faceIndex: found });
    }
  }
  return entries.length === 0
    ? { ok: false, reason: 'empty' }
    : { ok: true, entries };
}
