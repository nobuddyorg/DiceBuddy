/** A piece of a question's sentence: a word, or the place a control stands. */
export type SentencePart =
  | { readonly kind: 'word'; readonly text: string; readonly glue: boolean }
  | { readonly kind: 'slot'; readonly name: string; readonly glue: boolean };

/**
 * A translated sentence with `{name}` places for its controls ("What’s the chance that {dice} rolls a sum of
 * {comparison} {value}?"), cut into words and places, so each language keeps its own word order. A piece written
 * straight after the one before it, with no space between ("{value}?", "{target} %" has one, "{target}%" none), is
 * glued to it: the "?" never starts a line of its own.
 */
export function sentenceParts(template: string): SentencePart[] {
  const parts: SentencePart[] = [];
  let pendingGlue = false;
  for (const piece of template.split(/(\{\w+\})/)) {
    const slot = /^\{(\w+)\}$/.exec(piece);
    if (slot) {
      parts.push({ kind: 'slot', name: slot[1], glue: pendingGlue });
      pendingGlue = true;
      continue;
    }
    if (piece === '') continue;
    let glue = pendingGlue && !/^\s/.test(piece);
    for (const word of piece.split(/\s+/)) {
      if (word === '') {
        glue = false;
        continue;
      }
      parts.push({ kind: 'word', text: word, glue });
      glue = false;
    }
    pendingGlue = !/\s$/.test(piece);
  }
  return parts;
}
