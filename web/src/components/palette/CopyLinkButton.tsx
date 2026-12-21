'use client';

import { useI18n } from '@/i18n/useI18n';
import type { CalculatorLink } from '@/lib/deepLink';

import { quietButton } from '../ui/classes';
import { calculatorUrl, copyLink, rollUrl } from './links';
import { PowerIcon } from './PowerIcon';

/**
 * Copies a link that opens these dice (or this Calculator question) on any device with the app; L does the same.
 * `compact` shows the link icon alone, its words as its name and tooltip, where a row has no room for them.
 */
export function CopyLinkButton({
  dice,
  calculator,
  compact = false,
}: {
  dice?: string;
  calculator?: CalculatorLink;
  compact?: boolean;
}) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      className={`${quietButton} -my-2 ${compact ? 'px-2.5' : '-mr-2 px-3'} text-muted-foreground hover:text-foreground`}
      aria-label={compact ? t('link.copy') : undefined}
      title={compact ? t('link.copy') : undefined}
      onClick={() =>
        void copyLink(
          calculator ? calculatorUrl(calculator) : rollUrl(dice ?? ''),
          t,
        )
      }
      data-testid="copy-link"
    >
      <PowerIcon name="link" className="h-4 w-4" />
      {!compact && t('link.copy')}
    </button>
  );
}
