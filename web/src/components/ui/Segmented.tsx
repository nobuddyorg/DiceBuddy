'use client';

/**
 * A row of mutually exclusive options as radio buttons styled as a segmented control. Each option is as wide as its
 * label and the row's spare room is shared out; options that do not fit move to a second row rather than squeezing a
 * label into broken words ("1 / min", "Law of large numb / ers").
 */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  testId,
  large,
}: {
  label: string;
  /** `lang` marks a label written in another language than the page (a language's own name). */
  options: readonly { value: T; label: string; lang?: string }[];
  value: T;
  onChange: (value: T) => void;
  testId?: string;
  /** Bigger text, for a control that stands inside a sentence (the Calculator's question on a wide screen). */
  large?: boolean;
}) {
  return (
    <fieldset data-testid={testId}>
      <legend className="sr-only">{label}</legend>
      <div className="flex flex-wrap gap-1 rounded-lg border border-control-border bg-muted p-1">
        {options.map((option) => (
          <label
            key={option.value}
            lang={option.lang}
            className={`flex ${large ? 'min-h-11 text-lg' : 'min-h-10 text-sm'} flex-auto cursor-pointer items-center justify-center rounded-md px-3 py-1 text-center leading-tight font-semibold text-muted-foreground transition-colors hover:text-foreground has-[:checked]:bg-foreground has-[:checked]:text-background has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent`}
          >
            <input
              type="radio"
              className="sr-only"
              name={label}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
