'use client';

import { useState } from 'react';

import { useI18n } from '@/i18n/useI18n';
import { formatPercent, formatSigned } from '@/lib/format';
import { useAppState } from '@/state/AppState';
import { cardData, type CardData } from '@/state/card';

import { secondaryButton } from '../ui/classes';
import {
  CARD_WIDTH as WIDTH,
  cardFrame,
  cssColour,
  shareCard,
} from './cardCanvas';

/** Draws the card on a canvas in the current theme's colours. */
function drawCard(
  canvas: HTMLCanvasElement,
  data: CardData,
  text: { title: string; lines: string[]; curve: string },
) {
  const context = cardFrame(canvas);
  if (!context) return;
  const foreground = cssColour('--foreground');
  const muted = cssColour('--muted-foreground');
  const accent = cssColour('--accent');

  context.fillStyle = foreground;
  context.font = 'bold 64px system-ui, sans-serif';
  context.fillText(text.title.slice(0, 26), 120, 250);

  // The luck meter: a bar from unlucky to lucky with the session's mark.
  const meterY = 320;
  const gradient = context.createLinearGradient(120, 0, WIDTH - 120, 0);
  gradient.addColorStop(0, cssColour('--series-2'));
  gradient.addColorStop(0.5, cssColour('--muted'));
  gradient.addColorStop(1, cssColour('--series-3'));
  context.fillStyle = gradient;
  context.beginPath();
  context.roundRect(120, meterY, WIDTH - 240, 36, 18);
  context.fill();
  context.fillStyle = foreground;
  const mark = 120 + (WIDTH - 240) * data.luck.percentile;
  context.fillRect(mark - 6, meterY - 14, 12, 64);

  context.font = '40px system-ui, sans-serif';
  text.lines.forEach((line, index) => {
    context.fillStyle = index === 0 ? foreground : muted;
    context.fillText(line, 120, 470 + index * 70);
  });

  // The small luck curve with its ±2σ band.
  const top = 840;
  const height = 360;
  const left = 120;
  const width = WIDTH - 240;
  context.fillStyle = muted;
  context.font = '32px system-ui, sans-serif';
  context.fillText(text.curve, left, top - 20);
  if (data.curve.length > 0) {
    const extremeValue = Math.max(
      1,
      ...data.curve.map(Math.abs),
      ...data.band.map((b) => 2 * b),
    );
    const x = (i: number) =>
      left +
      (data.curve.length === 1
        ? width / 2
        : (i / (data.curve.length - 1)) * width);
    const y = (v: number) =>
      top + height / 2 - (v / extremeValue) * (height / 2);
    context.fillStyle = cssColour('--chart-band-2');
    context.beginPath();
    data.band.forEach((b, i) =>
      i ? context.lineTo(x(i), y(2 * b)) : context.moveTo(x(i), y(2 * b)),
    );
    [...data.band]
      .reverse()
      .forEach((b, i) =>
        context.lineTo(x(data.band.length - 1 - i), y(-2 * b)),
      );
    context.fill();
    context.strokeStyle = muted;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(left, y(0));
    context.lineTo(left + width, y(0));
    context.stroke();
    context.strokeStyle = accent;
    context.lineWidth = 6;
    context.beginPath();
    data.curve.forEach((v, i) =>
      i ? context.lineTo(x(i), y(v)) : context.moveTo(x(i), y(v)),
    );
    context.stroke();
  }
}

/** Renders the session's key figures to a PNG and shares it, or downloads it where sharing files is not supported. */
export function SessionCard() {
  const { t, locale, tCount } = useI18n();
  const app = useAppState();
  const [status, setStatus] = useState('');
  const session = app.session;
  if (!session || app.rolls.length === 0) return null;

  const create = async () => {
    const data = cardData(app.rolls, app.players);
    const lines = [
      tCount('card.rolls', data.rolls),
      t('card.luck', {
        percent: formatPercent(data.luck.percentile, locale),
        deviation: formatSigned(data.luck.averageStandardised, locale),
      }),
      ...(data.luckyOne
        ? [t('card.luckyOne', { name: data.luckyOne.name })]
        : []),
      ...(data.rarest
        ? [
            t('card.rarest', {
              notation: data.rarest.notation,
              total: data.rarest.roll.total ?? '',
              percent: formatPercent(data.rarest.probability, locale),
            }),
          ]
        : []),
    ];
    const canvas = document.createElement('canvas');
    drawCard(canvas, data, {
      title: session.name,
      lines,
      curve: t('curve.title'),
    });
    const shared = await shareCard(canvas, session.name, session.name);
    if (shared)
      setStatus(t(shared === 'shared' ? 'card.shared' : 'card.downloaded'));
  };

  return (
    <div className="space-y-2" data-testid="session-card">
      <p className="text-sm text-muted-foreground">{t('card.help')}</p>
      <button
        type="button"
        className={secondaryButton}
        onClick={() => void create()}
        data-testid="session-card-button"
      >
        {t('card.create')}
      </button>
      <p role="status" className="text-sm">
        {status}
      </p>
    </div>
  );
}
