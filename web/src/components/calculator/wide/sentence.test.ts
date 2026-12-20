import { describe, expect, it } from 'vitest';

import { sentenceParts } from './sentence';

describe('sentenceParts', () => {
  it('cuts a sentence into words and places, gluing what follows without a space', () => {
    expect(
      sentenceParts('What’s the chance that {dice} rolls {value}?'),
    ).toEqual([
      { kind: 'word', text: 'What’s', glue: false },
      { kind: 'word', text: 'the', glue: false },
      { kind: 'word', text: 'chance', glue: false },
      { kind: 'word', text: 'that', glue: false },
      { kind: 'slot', name: 'dice', glue: false },
      { kind: 'word', text: 'rolls', glue: false },
      { kind: 'slot', name: 'value', glue: false },
      { kind: 'word', text: '?', glue: true },
    ]);
  });

  it('glues places written next to each other, and keeps a spaced one apart', () => {
    expect(sentenceParts('{a}{b} %')).toEqual([
      { kind: 'slot', name: 'a', glue: false },
      { kind: 'slot', name: 'b', glue: true },
      { kind: 'word', text: '%', glue: false },
    ]);
  });

  it('glues a word to a place that follows it straight away', () => {
    expect(sentenceParts('¿{dice} x')).toEqual([
      { kind: 'word', text: '¿', glue: false },
      { kind: 'slot', name: 'dice', glue: true },
      { kind: 'word', text: 'x', glue: false },
    ]);
  });
});
