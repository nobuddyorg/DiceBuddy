import { card } from './classes';

export function Card({
  title,
  children,
  actions,
  testId,
  headingLevel = 2,
  id,
}: {
  title?: React.ReactNode;
  children: React.ReactNode;
  actions?: React.ReactNode;
  testId?: string;
  headingLevel?: 2 | 3;
  /** For a link to this card (`#id`). */
  id?: string;
}) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <section id={id} className={card} data-testid={testId}>
      {(title !== undefined || actions !== undefined) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {title !== undefined && (
            <Heading className="text-base font-semibold">{title}</Heading>
          )}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}
