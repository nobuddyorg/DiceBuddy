import type { Distribution } from '@/engine/distribution';

import { CARD_WIDTH, cardFrame, cssColour } from '../session/cardCanvas';

export interface MomentCardText {
  /** What kind of moment: "All maximums". */
  readonly kind: string;
  /** The odds, large: "1 in 216". */
  readonly odds: string;
  /** The exact chance: "0.46 %". */
  readonly exact: string;
  /** What happened, then who, when and where. */
  readonly lines: readonly string[];
}

/** The rolled total in its distribution: every total's bar, the tail as extreme as the roll or more in the accent. */
export interface MomentChart {
  readonly distribution: Distribution;
  readonly total: number;
  readonly direction: 'high' | 'low';
}

const LEFT = 120;
const WIDTH = CARD_WIDTH - 2 * LEFT;

/** Splits text into lines that fit the card's width at the context's current font. */
function wrap(
  context: CanvasRenderingContext2D,
  text: string,
  width: number,
): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && context.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** A trophy's card, in the session card's style and the current theme's colours. */
export function drawMomentCard(
  canvas: HTMLCanvasElement,
  text: MomentCardText,
  chart?: MomentChart,
) {
  const context = cardFrame(canvas);
  if (!context) return;
  const foreground = cssColour('--foreground');
  const muted = cssColour('--muted-foreground');
  const accent = cssColour('--accent');

  context.fillStyle = muted;
  context.font = 'bold 40px system-ui, sans-serif';
  context.fillText(text.kind.toUpperCase().slice(0, 40), LEFT, 250);
  context.fillStyle = foreground;
  context.font = 'bold 150px system-ui, sans-serif';
  context.fillText(text.odds, LEFT, 410, WIDTH);
  context.fillStyle = accent;
  context.font = 'bold 48px system-ui, sans-serif';
  context.fillText(text.exact, LEFT, 490);

  context.font = '40px system-ui, sans-serif';
  let y = 590;
  text.lines.forEach((line, index) => {
    context.fillStyle = index === 0 ? foreground : muted;
    for (const part of wrap(context, line, WIDTH).slice(0, 2)) {
      context.fillText(part, LEFT, y);
      y += 58;
    }
    y += 12;
  });

  if (!chart) return;
  // The distribution of the pool, its extreme tail in the accent: where the roll landed, and how far out that is.
  const top = Math.max(y + 40, 900);
  const height = 1200 - top;
  const { probabilities, min } = chart.distribution;
  const peak = Math.max(...probabilities);
  const step = WIDTH / probabilities.length;
  const bar = cssColour('--chart-bar');
  probabilities.forEach((probability, index) => {
    const value = min + index;
    const inTail =
      chart.direction === 'high' ? value >= chart.total : value <= chart.total;
    context.fillStyle = inTail ? accent : bar;
    const barHeight = Math.max(2, (probability / peak) * height);
    context.fillRect(
      LEFT + index * step,
      top + height - barHeight,
      Math.max(1, step * 0.8),
      barHeight,
    );
  });
  // A marker over the rolled total: out in the tail its bar is often too thin to see.
  const at = chart.total - min;
  const x = LEFT + (at + 0.4) * step;
  const markTop =
    top + height - Math.max(2, (probabilities[at] / peak) * height) - 36;
  context.fillStyle = accent;
  context.beginPath();
  context.moveTo(x - 14, markTop - 20);
  context.lineTo(x + 14, markTop - 20);
  context.lineTo(x, markTop);
  context.closePath();
  context.fill();
}
