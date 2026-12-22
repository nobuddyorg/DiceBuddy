'use client';

import { standardDie, type Face } from '@/engine/dice';
import { compareWithStandard, faceGroups, faceStats } from '@/engine/forge';
import { useI18n } from '@/i18n/useI18n';
import { formatNumber, formatPercent } from '@/lib/format';

import { DieTile } from '../roll/DieTile';
import { Figure, Inputs } from '../ui/Info';

/** A die's faces as tiles, a repeated one once with how often it is on the die; a die with symbols says each chance. */
export function FaceTiles({ faces }: { faces: readonly Face[] }) {
  const { t, locale } = useI18n();
  const chances = faceStats(faces) === undefined;
  return (
    <ul
      className="flex flex-wrap items-center gap-x-3 gap-y-2"
      aria-label={t('dice.faces')}
      data-testid="face-tiles"
    >
      {faceGroups(faces).map(({ face, count }) => (
        <li key={`${typeof face}:${face}`} className="flex items-center gap-1">
          <DieTile face={face} small />
          {(count > 1 || chances) && (
            <span className="text-sm text-muted-foreground tabular">
              {chances
                ? formatPercent(count / faces.length, locale)
                : `×${count}`}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** A numeric die's average and spread, and how both compare with the standard die of its size; nothing for symbols. */
export function FaceFigures({
  name,
  faces,
}: {
  name: string;
  faces: readonly Face[];
}) {
  const { t, locale } = useI18n();
  const stats = faceStats(faces);
  if (!stats) return null;
  const { standard, average, risk } = compareWithStandard(stats, faces.length);
  const die = standardDie(faces.length).id;
  const number = (value: number) => formatNumber(value, locale);
  // On the narrowest phone the label takes a second line, never the number.
  const figure = (text: string) => (
    <span className="whitespace-nowrap">{text}</span>
  );
  return (
    <div className="space-y-2">
      <div className="@container/figures">
        <div className="grid grid-cols-2 gap-3 @max-md/figures:grid-cols-1">
          <Figure
            label={t('calculator.mean')}
            value={figure(number(stats.mean))}
            infoTitle={`${t('calculator.mean')}: ${name}`}
            info={
              <>
                <p>{t('explain.mean')}</p>
                <Inputs
                  rows={[
                    [name, number(stats.mean)],
                    [die, number(standard.mean)],
                  ]}
                />
              </>
            }
            testId="forge-mean"
          />
          <Figure
            label={t('calculator.sd')}
            value={figure(`±${number(stats.standardDeviation)}`)}
            infoTitle={`${t('calculator.sd')}: ${name}`}
            info={
              <>
                <p>{t('explain.sd')}</p>
                <Inputs
                  rows={[
                    [name, `±${number(stats.standardDeviation)}`],
                    [die, `±${number(standard.standardDeviation)}`],
                  ]}
                />
              </>
            }
            testId="forge-sd"
          />
        </div>
      </div>
      <p
        className="text-sm text-muted-foreground"
        data-testid="forge-comparison"
      >
        {t(`forge.average.${average}`, { die })} · {t(`forge.risk.${risk}`)}
      </p>
    </div>
  );
}
