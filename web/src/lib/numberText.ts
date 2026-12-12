/** How a number field reads what is typed into it: its range, and whether it takes whole numbers only. */
export interface NumberRange {
  readonly min?: number;
  readonly max?: number;
  readonly whole?: boolean;
}

/**
 * The number a field's text stands for, rounded to a whole one if asked and kept in the range; undefined while the text
 * is no number yet. A number field reads "" for an empty field and for one holding just a minus sign, so while someone
 * clears the field or starts a negative number the value they had stays.
 */
export function readNumber(
  text: string,
  { min = -Infinity, max = Infinity, whole = true }: NumberRange = {},
): number | undefined {
  if (text.trim() === '') return undefined;
  const value = Number(text);
  if (!Number.isFinite(value)) return undefined;
  return Math.min(max, Math.max(min, whole ? Math.round(value) : value));
}
