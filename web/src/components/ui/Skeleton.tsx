/**
 * Placeholders for what waits on the saved data: muted blocks with a sweep of light, in the shape of what is coming,
 * instead of blank space. They fade in only if loading takes a moment, so a quick start never flashes them, and they
 * are hidden from assistive technology: there is nothing to read yet.
 */
export function Skeleton({ className = '' }: { className?: string }) {
  return <span aria-hidden="true" className={`skeleton block ${className}`} />;
}

/** A card-shaped placeholder: a title line and a few lines of content. */
export function SkeletonCard({
  lines = 3,
  testId,
}: {
  lines?: number;
  testId?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className="skeleton-group surface card space-y-3 p-4 sm:p-5"
      data-testid={testId}
    >
      <Skeleton className="h-4 w-1/3" />
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton
          key={index}
          className={`h-3 ${index === lines - 1 ? 'w-2/3' : 'w-full'}`}
        />
      ))}
    </div>
  );
}

/** A whole page waiting on its data: a heading and two cards. */
export function SkeletonPage() {
  return (
    <div aria-hidden="true" className="space-y-4" data-testid="page-skeleton">
      <Skeleton className="skeleton-group h-7 w-40" />
      <SkeletonCard lines={4} />
      <SkeletonCard lines={2} />
    </div>
  );
}
