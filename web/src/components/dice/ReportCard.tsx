'use client';

import { useEffect, useId, useState } from 'react';

import { faceList, type Die } from '@/engine/dice';
import type { SequentialReport } from '@/engine/sequential';
import { useI18n } from '@/i18n/useI18n';
import {
  formatNumber,
  formatPValue,
  formatPercent,
  formatWholePercent,
} from '@/lib/format';
import { useAppState } from '@/state/AppState';
import {
  dieExport,
  entriesCsv,
  parseEntries,
  type LabEntry,
} from '@/state/fairness';

import { Card } from '../ui/Card';
import { input, label, primaryButton, secondaryButton } from '../ui/classes';
import { drawCertificate } from './certificate';
import { biasText, formatEvidence } from './LabFrame';

function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const fileName = (name: string) => name.replace(/[^\p{L}\p{N}]+/gu, '-');

/** The die's report card as an image made on this device, and its raw entries as CSV or JSON – out and back in. */
export function ReportCard({
  die,
  colour,
  report,
  entries,
  sentence,
}: {
  die: Die;
  colour: string | undefined;
  report: SequentialReport;
  entries: readonly LabEntry[];
  sentence: string;
}) {
  const { t, locale, tCount } = useI18n();
  const app = useAppState();
  const importId = useId();
  const [image, setImage] = useState<{ url: string; blob: Blob }>();
  const [status, setStatus] = useState('');
  const [pasted, setPasted] = useState('');
  const name = die.name ?? die.id;

  useEffect(
    () => () => {
      if (image) URL.revokeObjectURL(image.url);
    },
    [image],
  );

  const create = async () => {
    const canvas = document.createElement('canvas');
    drawCertificate(canvas, report, colour, {
      heading: t('lab.card.heading'),
      date: new Date().toLocaleDateString(locale, { dateStyle: 'long' }),
      name,
      faces: faceList(die.faces),
      verdict: t(`lab.verdict.${report.verdict}`),
      sentence,
      stats: [
        [t('dice.rolls'), formatNumber(report.rolls, locale)],
        [t('lab.evidence'), formatEvidence(report.peakLogEvidence, locale)],
        [t('lab.card.bound'), biasText(report, locale, t)],
        [t('lab.pValue'), formatPValue(report.pValue, locale, 3)],
      ],
      chart: t('lab.card.chart'),
      faceLabels: die.faces.map(String),
      footer: t('lab.card.footer', {
        alpha: formatPercent(report.alpha, locale),
        tolerance: formatWholePercent(report.tolerance, locale),
      }),
    });
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/png'),
    );
    if (!blob) return;
    setImage({ url: URL.createObjectURL(blob), blob });
    setStatus(t('lab.card.ready'));
  };

  const share = async () => {
    if (!image) return;
    const file = new File(
      [image.blob],
      `dicebuddy-${fileName(name)}-report.png`,
      {
        type: 'image/png',
      },
    );
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: name });
        setStatus(t('card.shared'));
        return;
      } catch {
        // Cancelled or refused: save it instead.
      }
    }
    download(file.name, image.blob);
    setStatus(t('card.downloaded'));
  };

  const exportCsv = () => {
    download(
      `dicebuddy-${fileName(name)}-entries.csv`,
      new Blob([entriesCsv(die, entries, app.sessions)], { type: 'text/csv' }),
    );
    setStatus(t('lab.export.done'));
  };
  const exportJson = async () => {
    if (!app.store) return;
    const data = dieExport(await app.store.exportAll(Date.now()), die);
    download(
      `dicebuddy-${fileName(name)}-test.json`,
      new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
    );
    setStatus(t('lab.export.done'));
  };
  const importText = async (text: string) => {
    const parsed = parseEntries(text, die.faces);
    if (!parsed.ok) {
      setStatus(
        t(`lab.import.error.${parsed.reason}`, { value: parsed.value ?? '' }),
      );
      return;
    }
    await app.addBenchRolls(die, parsed.entries);
    setPasted('');
    setStatus(tCount('lab.import.done', parsed.entries.length));
  };

  return (
    <Card title={t('lab.card.title')} headingLevel={3} testId="lab-report">
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">{t('lab.card.help')}</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={primaryButton}
            onClick={() => void create()}
            disabled={report.rolls === 0}
            data-testid="lab-card-create"
          >
            {t('lab.card.create')}
          </button>
          {image && (
            <button
              type="button"
              className={secondaryButton}
              onClick={() => void share()}
              data-testid="lab-card-share"
            >
              {t('lab.card.share')}
            </button>
          )}
        </div>
        {image && (
          // eslint-disable-next-line @next/next/no-img-element -- a blob made on the device; nothing to optimise.
          <img
            src={image.url}
            alt={t('lab.card.alt', {
              name,
              verdict: t(`lab.verdict.${report.verdict}`),
            })}
            className="mx-auto w-full max-w-sm rounded-xl border border-border shadow-lg fade-up"
            data-testid="lab-card-preview"
          />
        )}
        <div className="space-y-2 border-t border-border pt-4">
          <h4 className="text-sm font-semibold">{t('lab.export.title')}</h4>
          <p className="text-sm text-muted-foreground">
            {t('lab.export.help')}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={secondaryButton}
              onClick={exportCsv}
              disabled={entries.length === 0}
              data-testid="lab-export-csv"
            >
              {t('lab.export.csv')}
            </button>
            <button
              type="button"
              className={secondaryButton}
              onClick={() => void exportJson()}
              disabled={entries.length === 0}
              data-testid="lab-export-json"
            >
              {t('lab.export.json')}
            </button>
          </div>
        </div>
        <div className="space-y-2 border-t border-border pt-4">
          <label htmlFor={importId} className={label}>
            {t('lab.import.title')}
          </label>
          <textarea
            id={importId}
            className={`${input} min-h-20 py-2 font-mono text-sm`}
            value={pasted}
            onChange={(event) => setPasted(event.target.value)}
            placeholder={t('lab.import.placeholder')}
            data-testid="lab-import-text"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={secondaryButton}
              onClick={() => void importText(pasted)}
              disabled={pasted.trim() === ''}
              data-testid="lab-import-add"
            >
              {t('lab.import.add')}
            </button>
            <label className={`${secondaryButton} cursor-pointer`}>
              {t('lab.import.file')}
              <input
                type="file"
                accept=".csv,.txt,text/csv,text/plain"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void file.text().then(importText);
                  event.target.value = '';
                }}
                data-testid="lab-import-file"
              />
            </label>
          </div>
          <p className="text-xs text-muted-foreground">
            {t('lab.import.note')}
          </p>
        </div>
        <p
          role="status"
          className="min-h-5 text-sm"
          data-testid="lab-report-status"
        >
          {status}
        </p>
      </div>
    </Card>
  );
}
