'use client';

import { useId, useState } from 'react';

import { useI18n } from '@/i18n/useI18n';

import { input, primaryButton, secondaryButton } from '../ui/classes';
import { QrCode } from './QrCode';
import { QrScanner } from './QrScanner';

/** A code to hand to the other device: as a QR code, and as text to copy where the camera cannot help. */
export function ShowCode({
  code,
  title,
  testId,
}: {
  code: string;
  title: string;
  testId: string;
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-2" data-testid={testId}>
      <p className="font-semibold">{title}</p>
      <QrCode text={code} label={title} />
      <details>
        <summary className="cursor-pointer text-sm font-semibold text-accent">
          {t('share.asText')}
        </summary>
        <textarea
          readOnly
          className={`${input} mt-2 h-24 font-mono text-xs`}
          value={code}
          aria-label={title}
          data-testid={`${testId}-text`}
        />
        <button
          type="button"
          className={secondaryButton}
          onClick={() =>
            void navigator.clipboard?.writeText(code).then(
              () => setCopied(true),
              () => setCopied(false),
            )
          }
        >
          {copied ? t('share.copied') : t('share.copy')}
        </button>
      </details>
    </div>
  );
}

/** Takes a code from the other device: scanned with the camera, or pasted as text. */
export function ReadCode({
  title,
  onCode,
  testId,
}: {
  title: string;
  onCode: (code: string) => void;
  testId: string;
}) {
  const { t } = useI18n();
  const [text, setText] = useState('');
  const id = useId();
  return (
    <div className="space-y-2" data-testid={testId}>
      <p className="font-semibold">{title}</p>
      <QrScanner onCode={onCode} />
      <form
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (text.trim()) onCode(text.trim());
          setText('');
        }}
      >
        <label htmlFor={id} className="text-sm font-semibold">
          {t('share.paste')}
        </label>
        <textarea
          id={id}
          className={`${input} h-20 font-mono text-xs`}
          value={text}
          onChange={(event) => setText(event.target.value)}
          data-testid={`${testId}-input`}
        />
        <button
          type="submit"
          className={primaryButton}
          disabled={!text.trim()}
          data-testid={`${testId}-submit`}
        >
          {t('share.useCode')}
        </button>
      </form>
    </div>
  );
}
