'use client';

import { useState, type InputHTMLAttributes } from 'react';

import { readNumber, type NumberRange } from '@/lib/numberText';

type NumberFieldProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'value' | 'onChange' | 'min' | 'max'
> &
  NumberRange & {
    readonly value: number;
    readonly onChange: (value: number) => void;
  };

/**
 * A number field that can be cleared and typed into. A field that turns its text into a number on every key cannot be
 * emptied (it shows 0 again at once, and the next digit lands after it) and cannot start a negative number (a lone
 * minus reads as nothing). Here the text is the person's while they type; only a text that reads as a number changes
 * the value, kept in its range, and leaving the field shows the value it holds.
 */
export function NumberField({
  value,
  onChange,
  min,
  max,
  whole,
  onBlur,
  ...rest
}: NumberFieldProps) {
  const [text, setText] = useState(String(value));
  const [held, setHeld] = useState(value);
  // The value changed from outside (a link opened, a reset): the field shows it, unless its text already says it.
  if (held !== value) {
    setHeld(value);
    if (readNumber(text, { min, max, whole }) !== value) setText(String(value));
  }
  return (
    <input
      {...rest}
      type="number"
      min={min}
      max={max}
      value={text}
      onChange={(event) => {
        setText(event.target.value);
        const next = readNumber(event.target.value, { min, max, whole });
        if (next !== undefined && next !== value) {
          setHeld(next);
          onChange(next);
        }
      }}
      onBlur={(event) => {
        setText(String(value));
        onBlur?.(event);
      }}
    />
  );
}
