import { Fragment } from 'react';

import { sentenceParts } from './sentence';

/**
 * A question asked as one sentence with its controls in it, on a wide screen. It flows as text: words wrap as words
 * do, each control sits in the line like a word, and a control with what is glued to it ("15?") stays on one line.
 */
export function Sentence({
  template,
  slots,
  testId,
}: {
  template: string;
  slots: Record<string, React.ReactNode>;
  testId?: string;
}) {
  const groups: { node: React.ReactNode; control: boolean }[][] = [];
  for (const part of sentenceParts(template)) {
    const item =
      part.kind === 'word'
        ? { node: part.text, control: false }
        : { node: slots[part.name] ?? null, control: true };
    if (item.node === null) continue;
    if (part.glue && groups.length > 0) groups[groups.length - 1].push(item);
    else groups.push([item]);
  }
  return (
    <div
      className="text-2xl leading-[3.75rem] font-bold tracking-tight"
      data-testid={testId}
    >
      {groups.map((group, index) => (
        <Fragment key={index}>
          {index > 0 && ' '}
          <span className="whitespace-nowrap">
            {group.map(({ node, control }, inner) =>
              control ? (
                <span
                  key={inner}
                  className="mx-1 inline-block align-middle whitespace-normal first:ml-0"
                >
                  {node}
                </span>
              ) : (
                <Fragment key={inner}>{node}</Fragment>
              ),
            )}
          </span>
        </Fragment>
      ))}
    </div>
  );
}
