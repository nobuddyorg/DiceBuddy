/**
 * The ring colours, one per finger, chosen to stay apart on the dark stage; each has a name, because the result is
 * announced as "Player in red starts". Ten, as many fingers as the picker takes.
 */
export const RING_COLOURS = [
  { name: 'red', hex: '#ff5a5f' },
  { name: 'blue', hex: '#4d8dff' },
  { name: 'yellow', hex: '#ffd60a' },
  { name: 'green', hex: '#3ddc84' },
  { name: 'pink', hex: '#ff6fcf' },
  { name: 'orange', hex: '#ff9f1c' },
  { name: 'turquoise', hex: '#2ee6d6' },
  { name: 'violet', hex: '#a77bff' },
  { name: 'white', hex: '#f4f4f5' },
  { name: 'brown', hex: '#c08457' },
] as const;

export type ColourName = (typeof RING_COLOURS)[number]['name'];

/** Teams take the first colours, and a letter each, so they are told apart without colour too: A red, B blue, … */
export const TEAM_COLOURS = RING_COLOURS.slice(0, 4);
export const TEAM_LETTERS = ['A', 'B', 'C', 'D'] as const;

export function ringColour(index: number): (typeof RING_COLOURS)[number] {
  return RING_COLOURS[
    ((index % RING_COLOURS.length) + RING_COLOURS.length) % RING_COLOURS.length
  ];
}
