'use client';

import { useId } from 'react';

/** A labelled on/off switch: a native checkbox with role="switch", so keyboard and screen readers get it for free. */
export function Switch({
  label,
  description,
  checked,
  onChange,
  disabled,
  testId,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  testId?: string;
}) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <label htmlFor={id} className="flex-1 cursor-pointer">
        <span className="block text-sm font-semibold">{label}</span>
        {description && (
          <span
            id={`${id}-description`}
            className="block text-sm text-muted-foreground"
          >
            {description}
          </span>
        )}
      </label>
      <input
        id={id}
        type="checkbox"
        role="switch"
        className="mt-0.5 h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full border border-control-border bg-muted p-[3px] transition-colors before:block before:h-4 before:w-4 before:translate-x-0 before:rounded-full before:bg-control-border before:transition-transform checked:border-accent checked:bg-accent-fill checked:before:translate-x-5 checked:before:bg-accent-fill-foreground disabled:opacity-50"
        checked={checked}
        disabled={disabled}
        aria-describedby={description ? `${id}-description` : undefined}
        onChange={(event) => onChange(event.target.checked)}
        data-testid={testId}
      />
    </div>
  );
}
